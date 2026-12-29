#!/usr/bin/env python3
"""check-lands.py — opens every hike's land in a real browser and measures it.

    python3 tools/check-lands.py                  # all of them, about a minute
    python3 tools/check-lands.py --only tta_60    # just these (commas between them)

First it lays the trail in each file over the recorded line in data/tracks/. This is the
strictest test: it is what catches a pause drawn as a straight line, and a GPX replaced
without its land being made again. Then it asks the page that draws the land:
  - is the whole trail on the ground;
  - how much of it can be seen from where the view opens;
  - do the heights under it agree with data/elevations.json (what the climb chart draws);
  - did anything go wrong while it loaded;
  - does a trail walked twice stand on the same rock both times.
Any hike that fails is named in one plain sentence, and the run exits 1. It leaves
two photographs of each (map and block) and the numbers in tools/land/.work/check/.

THE PAGE IS STILL THE WORKSHOP'S, mockups/three-pitches/, because no page of the site
draws the land yet. That folder is on Danny's laptop only, and it knows only the hikes
it was made with. When hike.html can stand its map up, point PAGE at it and delete the
two stand-ins in `serve()`. Needs Google Chrome.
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

from common import HK, IDS, LANDS, ROOT, Frame, head  # noqa: E402
from safe_files import read_json, write_bytes, write_json  # noqa: E402

PAGE = "mockups/three-pitches/"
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

# Looked at, understood, and not a fault of the land. Always printed, never a failure.
KNOWN = {"tta_87": "deep in the Zion Narrows the phone's position drifted onto the canyon wall in about "
                   "eleven places, so the trail touches the wall there. The climb chart leaves those out. "
                   "Making this land again would not change it"}

MEASURE = """async([id,looks])=>{const L=PITCH.land,cv=document.querySelector('#land canvas.gl'),t0=performance.now();
await L.go(id);const w=()=>new Promise(r=>setTimeout(r,30));let g=0;while(L.s.i!==id&&g++<200)await w();
if(L.s.i!==id)return{fault:L.s.err||'did not load'};const ms=Math.round(performance.now()-t0),pictures={};
for(const l of looks){L.set({look:l,t:99,hold:1});pictures[l]=cv.toDataURL('image/png')}return{ms,pictures,found:L.check()}}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve(page):
    """The workshop page keeps its own older copies of two things. Hand it the real ones."""
    metas = read_json(f"{ROOT}{PAGE}land/meta.json")
    heights = read_json(f"{ROOT}data/elevations.json")
    for m in metas:
        m["e"] = heights[m["i"]]

    def land(route):
        with open(LANDS + route.request.url.rsplit("/", 1)[1].split("?")[0], "rb") as fh:
            route.fulfill(body=fh.read(), content_type="application/octet-stream")
    page.route("**/lands/*.land", land)
    page.route("**/land/meta.json", lambda route: route.fulfill(json=metas))


def measure(ids):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True, args=[
            "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
        page = browser.new_page(viewport={"width": 1100, "height": 700}, device_scale_factor=1)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        serve(page)
        page.add_init_script("window.THUMB=1")       # the land alone, without the page around it
        page.goto(f"http://127.0.0.1:{server.server_port}/{PAGE}index.html?land={ids[0]}", wait_until="load")
        page.add_style_tag(content="#land canvas.gl{width:480px!important;height:300px!important;inset:0 auto auto 0!important}")
        page.evaluate("document.getElementById('land').scrollIntoView({behavior:'instant'})")
        page.wait_for_function("typeof PITCH==='object'&&PITCH.land&&PITCH.land.s.i", timeout=30000)
        for i in ids:
            errors.clear()
            got = page.evaluate(MEASURE, [i, ["map", "block"]])
            for look, picture in got.pop("pictures", {}).items():
                write_bytes(f"{OUT}{i}-{look}.png", base64.b64decode(picture.split(",")[1]))
            write_json(f"{OUT}{i}.json", {**got.pop("found", {}), **got, "err": errors[:3]})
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


def verdict(i, r):
    """What is wrong with one land, in words. An empty list is a pass."""
    if r.get("fault"):
        return [f"it did not load ({r['fault']})"]
    out = []
    far = stray(i)
    if far > STRAY_M:
        out.append(f"its trail strays {round(far)} m from the recorded line")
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

    if not os.path.exists(f"{ROOT}{PAGE}index.html"):
        sys.exit(f"STOPPED: the page that draws the land ({PAGE}) is not on this computer. Nothing was checked.")
    ids = args.only.split(",") if args.only else IDS
    known = {m["i"] for m in read_json(f"{ROOT}{PAGE}land/meta.json")}
    none = [i for i in ids if not os.path.exists(f"{LANDS}{i[4:]}.land")]
    strange = [i for i in ids if i not in none and i not in known]
    ids = [i for i in ids if i not in none and i not in strange]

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

    results = {i: {"fault": "the file is damaged; git restore brings back the last saved copy"} if i in damaged
               else read_json(f"{OUT}{i}.json", missing={"fault": "the browser never got to it"}) for i in ids}
    wrong = {i: verdict(i, r) for i, r in results.items()}
    for i, why in wrong.items():
        if why:
            print(f"LOOK AT {i} {HK[i]['trail_name']}: {'; '.join(why)}.")
    for i in KNOWN:
        if i in results:
            print(f"KNOWN: {i} {HK[i]['trail_name']}: {KNOWN[i]}.")
    for i in none:
        print(f"NO LAND: {i} {HK[i]['trail_name']}. Make it with tools/build-lands.py.")
    for i in strange:
        print(f"NOT CHECKED: {i} {HK[i]['trail_name']}. The workshop page does not know this hike.")
    good = [r for i, r in results.items() if not wrong[i]]
    if good:
        gaps = sorted(r["near"] for r in good)
        print(f"{len(good)} of {len(results)} lands pass. Middle gap to the climb chart: {gaps[len(gaps) // 2]} ft, "
              f"worst {gaps[-1]} ft. Least trail seen: {round(min(r['seen'] for r in good) * 100)}%.")
    return 0 if len(good) == len(results) and not none and not strange else 1


if __name__ == "__main__":
    sys.exit(main())
