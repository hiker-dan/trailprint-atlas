#!/usr/bin/env python3
"""check-lands.py — opens every hike's page in a real browser, stands its land up, and measures it.

    python3 tools/check-lands.py                  # all of them, about a minute
    python3 tools/check-lands.py --only tta_60    # just these (commas between them)

First it lays the trail in each file over the recorded line in data/tracks/. This is the
strictest test: it is what catches a pause drawn as a straight line, and a GPX replaced
without its land being made again. Then it opens hike.html and asks the page itself:
  - is the whole trail on the ground;
  - how much of it can be seen from where the view opens;
  - do the heights under it agree with data/elevations.json (what the climb chart draws);
  - lying down, does the land's trail fall on the very dots the flat map draws it on;
  - is the window full of map at every moment of lying down;
  - did anything go wrong while it loaded;
  - does a trail walked twice stand on the same rock both times.
THE ANSWER DECIDES WHAT VISITORS SEE. A land that passes is written into data/lands.json
as one that may stand; one that fails is written there with the reason, and its page stays
flat, without the STANDING tab. A land the browser never managed to open is left as it was.

Any hike that fails is named in one plain sentence, and the run exits 1. It leaves
two photographs of each (map and block) and the numbers in tools/land/.work/check/.

Map tiles and photographs are stand-ins, one flat colour each: where they go is what is
measured, not what is on them, and 113 pages of real ones is a lot to ask of a free
service. Needs Google Chrome, and no network.
"""
import argparse
import base64
import functools
import gzip
import http.server
import json
import os
import subprocess
import sys
import threading
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "land"))
import env  # noqa: E402

env.ensure(__file__)
import numpy as np  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

from common import (COVERED, HK, IDS, LANDS, ROOT, Frame, book, head,  # noqa: E402
                    made_from, note, recording)
from safe_files import read_json, write_bytes, write_json  # noqa: E402

PAGE = "hike.html"
OUT = os.path.join(HERE, "land", ".work", "check", "")
BROWSERS = 4        # at once; more only makes them wait for the same graphics chip

# Each limit sits just past the worst of the 113 lands Danny approved in December 2026,
# leaving out four that had false lines. Those four are what the first limit is for:
# they strayed 65 to 343 m, and the worst honest one 10.
STRAY_M = 20        # furthest the drawn trail may ever get from the recorded line
SEEN = 0.80         # share of the trail visible when the view opens
HEIGHT_FT = 15      # middle gap to the climb chart...
TENTH_FT = 60       # ...the gap that only a tenth of the trail goes past...
PEAK_FT = 100       # ...and how far its highest point may stand above the chart's
FIT_PX = 3          # furthest the land's trail may lie from the flat map's own, in dots of the screen
BARE = 0.002        # share of the window that may show bare paper while the land lies down

# Looked at, understood, and not a fault of the land. Always printed, never a failure.
KNOWN = {"tta_87": "deep in the Zion Narrows the phone's position drifted onto the canyon wall in about "
                   "eleven places, so the trail touches the wall there. The climb chart leaves those out. "
                   "Making this land again would not change it"}

MEASURE = """async chart => {
  const L = AtlasLand.shown, { land, maps, camera } = L.parts, { walk, heights, runs } = land;
  const gl = document.querySelector('.land-gl').getContext('webgl2'), n = walk.length / 4, out = {};
  const feet = k => (walk[k * 4 + 1] * land.metresPerUnit + land.low) * 3.28084;
  const picture = () => gl.canvas.toDataURL('image/png');
  await maps.ready(async () => {});

  // the opening view: how much of the trail is on the ground, and how much of it the eye can see
  L.hold({ v: 1, rail: 1 });
  out.pictures = { map: picture() };
  L.hold({ v: 1, rail: 0 });
  out.pictures.block = picture();
  const eye = camera().at;
  let on = 0, seen = 0, all = 0;
  for (let k = 0; k < n; k += 4, all++) {
    const p = [walk[k * 4], walk[k * 4 + 1] + 0.004, walk[k * 4 + 2]], d = p.map((c, i) => eye[i] - c);
    if (Math.abs(p[0]) < 0.992 && Math.abs(p[2]) < 0.496) on++;
    let clear = 1;
    for (let i = 1; i < 160 && clear; i++) {
      const f = i / 160 * 0.75, [x, y, z] = p.map((c, j) => c + d[j] * f);
      if (Math.abs(x) >= 1 || Math.abs(z) >= 0.5) break;
      if (heights[Math.floor((z + 0.5) * 1024) * 2048 + Math.floor((x * 0.5 + 0.5) * 2048)] > y + 0.001) clear = 0;
    }
    seen += clear;
  }
  out.inside = +(on / all).toFixed(3);
  out.seen = +(seen / all).toFixed(3);

  // its heights against the climb chart's, letting the two slip along the trail by up to 3%
  const gaps = chart.map((ft, i) => {
    let least = 1e9;
    for (let k = 0; k < n; k++) {
      if (Math.abs(walk[k * 4 + 3] - i / (chart.length - 1)) <= 0.03) least = Math.min(least, Math.abs(feet(k) - ft));
    }
    return least;
  }).sort((a, b) => a - b);
  out.near = Math.round(gaps[gaps.length >> 1]);
  out.near90 = Math.round(gaps[Math.floor(gaps.length * 0.9)]);
  let top = -1e9;
  for (let k = 0; k < n; k++) top = Math.max(top, feet(k));
  out.top = Math.round(top - Math.max(...chart));

  // lying flat: every spot of the land's trail, against the line the page's own map draws
  const m = camera(0).matrix, { W, H } = L.state, legs = [];
  maps.map.eachLayer(layer => {
    if (!(layer instanceof L_.Polyline)) return;
    const q = layer.getLatLngs().map(at => maps.map.latLngToContainerPoint(at));
    for (let i = 1; i < q.length; i++) legs.push([q[i - 1].x, q[i - 1].y, q[i].x - q[i - 1].x, q[i].y - q[i - 1].y]);
  });
  let worst = 0;
  for (const [first, last] of runs) {
    for (let k = first; k <= last; k++) {
      const x = walk[k * 4], z = walk[k * 4 + 2], w = m[3] * x + m[11] * z + m[15];
      const px = ((m[0] * x + m[8] * z + m[12]) / w * 0.5 + 0.5) * W, py = (0.5 - (m[1] * x + m[9] * z + m[13]) / w * 0.5) * H;
      let near = 1e9;
      for (const [a, b, dx, dy] of legs) {
        const f = Math.min(1, Math.max(0, ((px - a) * dx + (py - b) * dy) / (dx * dx + dy * dy || 1)));
        near = Math.min(near, Math.hypot(px - a - dx * f, py - b - dy * f));
      }
      worst = Math.max(worst, near);
    }
  }
  out.fit = +worst.toFixed(2);

  // on the way down: how much of the window is bare paper, on either side of the rail
  const dots = new Uint8Array(gl.canvas.width * gl.canvas.height * 4), like = (i, c) => c.every((v, j) => Math.abs(dots[i + j] - v) < 3);
  out.bare = [0.5, 0.4, 0.3, 0.2, 0.1, 0.04].map(v => {
    L.hold({ v, rail: 0.5 });
    gl.readPixels(0, 0, gl.canvas.width, gl.canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, dots);
    let bare = 0;
    for (let i = 0; i < dots.length; i += 4) if (like(i, [251, 246, 232]) || like(i, [236, 227, 206])) bare++;
    return +(bare / dots.length * 4).toFixed(4);
  });
  return out;
}""".replace("L_.", "window.L.")

# one flat colour that is nowhere near the page's paper
TILE = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAIAAADTED8xAAACAElEQVR42u3TQQ0AAAjEsJOKDJSglzcaaFIFS5bqgbciAQYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABMIAKGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAbAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAGUAEDgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAABgADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwAFwLmjwVcy1pXX4AAAAASUVORK5CYII=")


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def measure(ids):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    charts = read_json(f"{ROOT}data/elevations.json")
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True, args=[
            "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
        # less motion: the page is then ready without waiting for the trail to draw itself
        page = browser.new_page(viewport={"width": 1512, "height": 900}, device_scale_factor=1, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type in ("error", "warning") else None)
        page.route(lambda url: "://127.0.0.1" not in url, lambda route: route.fulfill(
            body=TILE, content_type="image/png", headers={"Access-Control-Allow-Origin": "*"}))
        # the page only stands up what has passed, so tell it that everything here has
        page.route("**/data/lands.json", lambda route: route.fulfill(json={"stands": dict.fromkeys(ids, True)}))
        for i in ids:
            errors.clear()
            page.goto(f"http://127.0.0.1:{server.server_port}/{PAGE}?id={i}", wait_until="load")
            found = {}
            for _ in range(200):
                if page.evaluate("typeof AtlasLand === 'object' && !!AtlasLand.shown"):
                    found = page.evaluate(MEASURE, charts[i])
                    break
                flat = [e for e in errors if e.startswith("The map stays flat")]
                if flat:
                    found = {"fault": f"it did not load ({flat[0]})"}
                    break
                page.wait_for_timeout(100)
            for look, picture in found.pop("pictures", {}).items():
                write_bytes(f"{OUT}{i}-{look}.png", base64.b64decode(picture.split(",")[1]))
            write_json(f"{OUT}{i}.json", {**(found or {"fault": "it was never ready to stand up"}), "err": errors[:3]})
        browser.close()


def whole(path):
    """Is the file all there? Its header says how long each part should be."""
    with open(path, "rb") as fh:
        data = fh.read()
    if data[:4] != b"LAND":
        return False
    size = int.from_bytes(data[4:8], "little")
    try:
        parts = json.loads(gzip.decompress(data[8:8 + size]))["n"]
    except (OSError, EOFError, ValueError, KeyError, zlib.error):
        return False
    return len(data) == 8 + size + sum(parts)


def stray(i):
    """The furthest the trail in the file ever gets from the recorded line, in metres."""
    h = head(f"{LANDS}{i[4:]}.land")
    frame, size = Frame({k: h[k] for k in ("a", "W", "lat", "lon")}), np.array([h["W"], h["W"] / 2])
    drawn = np.cumsum(np.array(h["t"]).reshape(-1, 2), axis=0) / 16384 * size
    legs = []
    for piece in read_json(f"{ROOT}data/tracks/{i}.json")["line"]:
        lat, lon = np.array(piece).T
        q = np.column_stack(frame.uv(lon, lat)) * size
        legs.append(np.hstack([q[:-1], q[1:] - q[:-1]]))
    start, step = np.hsplit(np.vstack(legs), 2)
    length2 = np.maximum((step ** 2).sum(1), 1e-9)
    worst = 0
    for some in np.array_split(drawn, len(drawn) // 100 + 1):       # a few at a time, to spare the memory
        away = some[:, None] - start[None]
        along = np.clip((away * step).sum(2) / length2, 0, 1)
        worst = max(worst, np.linalg.norm(away - along[..., None] * step, axis=2).min(1).max())
    return float(worst)


def pieces(i):
    """How many pieces the recorded line comes in, and how many the land draws."""
    line = [p for p in read_json(f"{ROOT}data/tracks/{i}.json")["line"] if any(q != p[0] for q in p)]
    return len(line), len(head(f"{LANDS}{i[4:]}.land").get("b", [])) + 1


def unbuilt(i, ground, charts, days):
    """The tools that must run first. Judged against the phone's own heights, or on a page with
    no weather for its light, a good land would be called a bad one."""
    out = []
    if ground.get(i, {}).get("gpx") != recording(i):
        out += ["correct-elevations.py", "build-trails.py"]
    elif i not in charts or not os.path.exists(f"{ROOT}data/tracks/{i}.json"):
        out += ["build-trails.py"]
    return out + ([] if i in days else ["build-almanac.py"])


def verdict(i, r):
    """What is wrong with one land, in words. An empty list is a pass."""
    out = []
    far = stray(i)
    if far > STRAY_M:
        out.append(f"its trail strays {round(far)} m from the recorded line")
    want, has = pieces(i)
    if want != has:
        out.append(f"the recording comes in {want} pieces and the land draws {has}, so a pause is drawn as walked")
    if r["inside"] < 1:
        out.append(f"{round((1 - r['inside']) * 100, 1)}% of the trail runs off the edge of the ground")
    if r["seen"] < SEEN:
        out.append(f"only {round(r['seen'] * 100)}% of the trail can be seen when it opens")
    if r["near"] > HEIGHT_FT:
        out.append(f"its heights are {r['near']} ft away from the climb chart")
    if r["near90"] > TENTH_FT:
        out.append(f"a tenth of its heights are more than {r['near90']} ft away from the climb chart")
    if r["top"] > PEAK_FT and i not in KNOWN:
        out.append(f"its trail climbs {r['top']} ft higher than the climb chart")
    if r["fit"] > FIT_PX:
        out.append(f"lying down, its trail misses the flat map's by {r['fit']} dots")
    if max(r["bare"]) > BARE:
        out.append(f"{round(max(r['bare']) * 100, 1)}% of the window is bare paper while it lies down")
    if r["err"]:
        out.append(f"the page reported an error: {r['err'][0]}")
    first = next(j for j in IDS if HK[j]["trail_name"] == HK[i]["trail_name"])
    if first != i and os.path.exists(f"{LANDS}{first[4:]}.land") \
            and head(f"{LANDS}{first[4:]}.land")["g"] != head(f"{LANDS}{i[4:]}.land")["g"]:
        out.append(f"it stands on a different rock from the first walk of the same trail ({first})")
    return out


def main():
    ap = argparse.ArgumentParser(description="Open every land in a browser and measure it.")
    ap.add_argument("--only", help="just these hikes: tta_60 or tta_60,tta_67")
    ap.add_argument("--part", help=argparse.SUPPRESS)       # one browser's share, started by this script
    args = ap.parse_args()
    if args.part:
        measure(args.part.split(","))
        return 0

    ids = [i.strip() for i in args.only.split(",") if i.strip()] if args.only else IDS
    if any(i not in IDS for i in ids):
        sys.exit(f"STOPPED: no trail to stand on for {', '.join(i for i in ids if i not in IDS)}.")
    ids = [i for i in ids if HK[i]["country"] in COVERED]     # nowhere else has a recipe; build-lands.py says so
    known, made = book(), [read_json(f"{ROOT}data/{name}.json") for name in ("ground-elevations", "elevations", "almanac")]
    # nothing to look at, or not the ground of today's recording: these are for the recipe, not for a browser
    owed = [i for i in ids if made_from(i, known) != recording(i)]
    early = {i: unbuilt(i, *made) for i in ids if i not in owed and unbuilt(i, *made)}
    ids = [i for i in ids if i not in owed and i not in early]

    os.makedirs(OUT, exist_ok=True)
    for i in ids:                                           # last time's numbers must not pass for today's
        if os.path.exists(f"{OUT}{i}.json"):
            os.remove(f"{OUT}{i}.json")
    damaged = [i for i in ids if not whole(f"{LANDS}{i[4:]}.land")]     # one of these would stop its browser
    sound = [i for i in ids if i not in damaged]
    n = min(BROWSERS, len(sound))
    for job in [subprocess.Popen([sys.executable, os.path.abspath(__file__), "--part", ",".join(sound[k::n])])
                for k in range(n)]:
        job.wait()

    results = {i: read_json(f"{OUT}{i}.json", missing={"fault": "the browser never got to it"}) for i in sound}
    unseen = {i: r["fault"] for i, r in results.items() if r.get("fault")}
    results = {i: r for i, r in results.items() if i not in unseen}
    wrong = {i: verdict(i, r) for i, r in results.items()}
    wrong.update((i, ["its file is damaged (git restore brings back the last saved copy)"]) for i in damaged)
    for i, why in wrong.items():
        note(i, recording(i), "; ".join(why) or None)
        if why:
            print(f"LOOK AT {i} {HK[i]['trail_name']}: {'; '.join(why)}, "
                  "so its page stays flat, without the STANDING tab.")
    for i, why in unseen.items():
        print(f"NOT CHECKED: {i} {HK[i]['trail_name']}, because {why}. "
              f"Its page {'still stands up' if i in known['stands'] else 'stays flat, without the STANDING tab'}. "
              "Run this again.")
    for i, tools in early.items():
        print(f"NOT CHECKED: {i} {HK[i]['trail_name']}. First run {', then '.join('tools/' + t for t in tools)}, then this again.")
    for i in KNOWN:
        if i in results:
            print(f"KNOWN: {i} {HK[i]['trail_name']}: {KNOWN[i]}.")
    for i in owed:
        print(f"NO LAND YET for today's recording: {i} {HK[i]['trail_name']}. Make it with tools/build-lands.py.")
    good = [r for i, r in results.items() if not wrong[i]]
    if good:
        gaps = sorted(r["near"] for r in good)
        print(f"{len(good)} of {len(wrong) + len(unseen)} lands pass and can stand up. Middle gap to the climb chart: {gaps[len(gaps) // 2]} ft, "
              f"worst {gaps[-1]} ft. Least trail seen: {round(min(r['seen'] for r in good) * 100)}%. "
              f"Lying down, the trail falls within {max(r['fit'] for r in good)} dots of the flat map's.")
    return 0 if len(good) == len(wrong) and not (unseen or early or owed) else 1


if __name__ == "__main__":
    sys.exit(main())
