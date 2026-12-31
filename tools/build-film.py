#!/usr/bin/env python3
"""
build-film.py: makes data/film.json, the one file The Film needs that the site
did not already have.

The Film is the page where the whole trail is walked as one line. It is not the
opening film on the home page: that one is render-intro.py and intro-film.json.

WHAT IT STORES, AND WHAT IT DOES NOT
------------------------------------
Names, dates, miles, climbs, company, sunrise, weather and trip stars are already
on the site, so The Film reads them where they are (the list is in CLAUDE.md, in
the row for data/film.json). Only six things had no home:

    stops            the hikes The Film stops for, in the order walked
    hikes.<id>.sky   the skyline behind that trail: four ranges, far to near, 64
                     heights each from west to east, in metres above the lowest
                     ground in view. `rise` is the highest ground in view
    hikes.<id>.photo the one photograph it shows, as a Cloudinary public ID.
                     Left out when a hike has none
    hikes.<id>.hours [when the walk began, how many hours], on the trail's clock,
                     read from the photographs. Only for a hike whose recording
                     carries no believable clock. 0 hours means a single moment
    hikes.<id>.beside what really grows beside that trail, as the shapes The Film
                     can draw and how much of each: see film_plants.py. {"house": 1}
                     among them means houses stand along it
    hikes.<id>.named the one of those shapes that the hike's own flora note names

A HIKE IS IN THE FILM WHEN IT HAS A ROW HERE. One that is still owed its skyline
has none, so the page leaves it out until the next run, and nothing breaks.

WHICH HIKES IT STOPS FOR
------------------------
Danny's rule (30 December 2026), worked out afresh from the records on every run:

    the first hike, the latest, the first of each year, the hike behind each
    trip's opening photograph (TRIP_STARS in scripts/config.js), the longest, the
    most climbing and the highest,
    plus enough hikes that every friend appears,
    plus and minus whatever he names in data/film-stops.txt.

Past five minutes, older years give up stops, the earliest first: the trip
photographs, and when those are not enough, the hikes that only open a year. Never
a friend's only one, never the first hike, the latest or a record, and never one he
named. Far enough ahead that cannot be enough, because every other hike still takes
its half second (tried with made-up hikes: at about twice today's number, some four
years on). The run says so when it happens. The cure then is a quicker walk between
stops, on the page.

USAGE
-----
    python3 tools/build-film.py                # whatever is owed. Safe to run always
    python3 tools/build-film.py --only tta_60  # make these again (commas between)
    python3 tools/build-film.py --check        # is it up to date? Writes nothing

Run it after build-trails.py and build-almanac.py, whose files it reads. A new
hike takes a few seconds. When nothing is owed it needs no internet.
"""
import argparse
import json
import math
import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

import film_plants
from gpx_track import fingerprint, segments
from safe_files import read_json, write_bytes

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "data", "film.json")
LIST = os.path.join(ROOT, "data", "film-stops.txt")
FACES = os.path.join(ROOT, "mockups", "face-scan.json")
CREDS = os.path.join(HERE, "cloudinary-credentials.json")
MONTHS = ("January February March April May June July August September October "
          "November December").split()


def data(name, **how):
    return read_json(os.path.join(ROOT, "data", name), **how)


def number(trail_id):
    return int(trail_id[4:])


def nice_date(hike):
    y, m, d = hike["date_completed"].split("-")
    return f"{MONTHS[int(m) - 1]} {int(d)}, {y}"


def called(hike):
    return f"{hike['trail_name']} ({nice_date(hike)})"


# ----------------------------------------------------------------------------
# The skyline behind a trail
# ----------------------------------------------------------------------------
# The ground comes from the AWS Terrain Tiles, which cover the whole world, so a
# hike abroad needs nothing special. Not from data/lands: a land is turned so its
# trail faces the reader and framed close, while The Film always looks north.

ACROSS, DEEP = 512, 256         # how finely the ground is read
WORLD = 40075016.686            # metres round the equator


def pixel(lon, lat, zoom):
    n, s = 256 * 2 ** zoom, math.sin(math.radians(lat))
    return (lon + 180) / 360 * n, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n


def view(points):
    """The piece of country behind a trail: its middle, how wide to look, and the
    width to use instead if the ground turns out flat."""
    lat = sum(p[0] for p in points) / len(points)
    xs, ys = zip(*(pixel(p[1], p[0], 20) for p in points))
    metre = WORLD * math.cos(math.radians(lat)) / (256 * 2 ** 20)
    wide, tall = (max(xs) - min(xs)) * metre, (max(ys) - min(ys)) * metre
    return {"lat": lat, "metre": metre, "x": (min(xs) + max(xs)) / 2, "y": (min(ys) + max(ys)) / 2,
            "width": max(wide * 1.42, tall * 2.72, 900.0), "close": max(wide * 1.55, tall * 2.90, 560.0),
            "limit": max(min(max(wide, tall * 2) * 6, 5200.0), 1800.0)}


def ground(v, width, across, zoom):
    """Heights over the view, in metres, row 0 the far (north) side. Twice as wide as deep."""
    import numpy as np
    from PIL import Image
    from scipy import ndimage

    scale, half = 2.0 ** (zoom - 20), width / v["metre"] / 2
    X, Y = np.meshgrid(np.linspace(v["x"] - half, v["x"] + half, across) * scale,
                       np.linspace(v["y"] - half / 2, v["y"] + half / 2, across // 2) * scale)
    x0, y0 = int((X.min() - 2) // 256), int((Y.min() - 2) // 256)
    x1, y1 = int((X.max() + 3) // 256), int((Y.max() + 3) // 256)
    sheet = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
    with tempfile.TemporaryDirectory() as folder:
        want = [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
        config = "".join(f'url="https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{x}/{y}.png"\n'
                         f'output="{folder}/{x}_{y}.png"\n' for x, y in want)
        # curl, not urllib, for the reason correct-elevations.py gives
        subprocess.run(["curl", "-sfZ", "--parallel-max", "8", "--retry", "3", "-m", "60", "-K", "-"],
                       input=config, text=True)
        for x, y in want:
            tile = f"{folder}/{x}_{y}.png"
            if not os.path.exists(tile):
                raise OSError("the ground did not arrive")      # never saved as empty country
            a = np.asarray(Image.open(tile).convert("RGB")).astype(np.float32)
            sheet[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = \
                a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    return ndimage.map_coordinates(sheet, [Y - y0 * 256 - .5, X - x0 * 256 - .5], order=1, mode="nearest")


def skyline(points):
    import numpy as np
    from scipy import ndimage

    v = view(points)
    around = WORLD * math.cos(math.radians(v["lat"])) / 256     # metres across one tile at zoom 0
    width, narrowed = v["width"], False
    rough = np.maximum(ground(v, width, 96, min(13, max(9, round(math.log2(around / (width / 160)))))), 0)
    low, high = np.percentile(rough, [1, 99.5])
    flat = (high - low) / width < .085 and width * 1.18 <= max(width, v["limit"])
    if flat or width <= 900 and v["close"] < width * .95:
        width, narrowed = v["close"], True      # flat country, or a very short walk, is framed by the trail alone
    zoom = int(min(15, max(10, math.ceil(math.log2(around / (width / ACROSS * 1.15))))))
    H, metre = ground(v, width, ACROSS, zoom), width / ACROSS
    # these heights carry a little grain, and in the far north a lot
    H = ndimage.gaussian_filter(H, max(1.2, 7 / metre) if narrowed else
                                max(.8, (62 if v["lat"] > 60 else 9) / metre * .55))
    # The tiles go on down under the sea, and a seabed is not a skyline. Dry land can lie below the sea
    # as well, in Death Valley, so ask the ground under the trail. Not elevations.json: on the wizard's
    # first run a new hike's heights are still the phone's, and those can read well below a beach.
    x, y = np.array([pixel(p[1], p[0], 20) for p in points]).T * (v["metre"] / width)
    column = (x - v["x"] * v["metre"] / width + .5) * (ACROSS - 1)
    row = ((y - v["y"] * v["metre"] / width) * 2 + .5) * (DEEP - 1)
    under = H[row.astype(int), column.astype(int)].min()
    H = np.maximum(H, under if under < -10 else 0)
    H -= H.min()
    ranges = []
    for k in range(4):
        top = H[k * 64:(k + 1) * 64].max(0).reshape(64, 8).max(1)
        top = np.convolve(np.pad(top, 1, "edge"), [.2, .6, .2], "valid")
        ranges.append([int(round(float(h))) for h in top])
    return {"rise": int(round(float(H.max()))), "sky": ranges}


# ----------------------------------------------------------------------------
# The photograph, and the hours it can tell
# ----------------------------------------------------------------------------

def trip_stars():
    """trail_id -> the trip's opening photograph, picked by Danny."""
    text = open(os.path.join(ROOT, "scripts", "config.js"), encoding="utf-8").read()
    block = re.search(r"\bTRIP_STARS:\s*\{(.*?)\n\s*\}", text, re.S)
    if not block:
        sys.exit("STOPPED: TRIP_STARS was not found in scripts/config.js. Nothing was written.")
    return {re.match(r"tta_\d+", p)[0]: p for p in re.findall(r":\s*'(tta_\d+-[a-z0-9-]+)'", block[1])}


def photograph(hike, stars, faces, chosen):
    """Danny's own pick, or the trip's star, or the first frame with nobody in it,
    because walkers cross in front of it. A frame nobody has scanned comes after those."""
    images = hike.get("images") or []
    if hike["trail_id"] in chosen:
        return chosen[hike["trail_id"]]
    if stars.get(hike["trail_id"]) in images:
        return stars[hike["trail_id"]]
    return min(images, key=lambda p: (faces.get(p, .5) > 0, images.index(p)), default=None)


def photo_times(hike, cloud):
    """The hours the photographs of that day can vouch for: [began, how long], or None."""
    key, secret = cloud
    taken = []
    for photo in hike.get("images") or []:
        # the secret goes in by the back door, so it never shows in the list of running programs
        answer = subprocess.run(["curl", "-s", "-m", "30", "-K", "-"], capture_output=True, text=True, input=(
            f'user="{key}:{secret}"\nurl="https://api.cloudinary.com/v1_1/dgdniwosl/resources/image/upload/'
            f'{photo}?media_metadata=true"\n')).stdout
        found = json.loads(answer or "{}")
        if "public_id" not in found:
            raise OSError("Cloudinary did not answer")
        when = (found.get("media_metadata") or {}).get("DateTimeOriginal") or ""
        if when[:10].replace(":", "-") == hike["date_completed"]:
            h, m, s = when[11:19].split(":")
            taken.append(int(h) + int(m) / 60 + int(s) / 3600)
    if not taken:
        return None
    long = max(taken) - min(taken)
    return [round(min(taken), 2), round(long, 2) if long > .1 else 0]


# ----------------------------------------------------------------------------
# Danny's own list
# ----------------------------------------------------------------------------

def his_list(hikes):
    """data/film-stops.txt -> (added, dropped, {trail_id: photo}), and what could not be understood."""
    added, dropped, photos, puzzles = [], [], {}, []
    lines = open(LIST, encoding="utf-8").read().splitlines() if os.path.exists(LIST) else []
    for line in lines:
        line = line.split("#")[0].strip()
        if not line:
            continue
        word, _, rest = line.partition(" ")
        word, (name, _, photo) = word.lower().rstrip(":"), rest.partition(" photo ")
        name, photo = name.strip(), photo.strip()
        if word not in ("add", "drop", "use") or not name or (word == "use") != bool(photo):
            puzzles.append(f'"{line}" does not start with add, drop or use')
            continue
        fits = [h for h in hikes if h["trail_id"] == name] or matching(name, hikes)
        if len(fits) != 1:
            puzzles.append(f'"{name}" fits no hike with a trail' if not fits else
                           f'"{name}" fits {len(fits)} hikes, so say which: '
                           + "; ".join(f"{h['trail_name']}, {nice_date(h)}" for h in fits[:8]))
        elif word == "use":
            images = fits[0].get("images") or []
            if photo.isdigit() and 1 <= int(photo) <= len(images):
                photos[fits[0]["trail_id"]] = images[int(photo) - 1]
            else:
                puzzles.append(f'"{line}": that hike has {len(images)} photos')
        else:
            (added if word == "add" else dropped).append(fits[0]["trail_id"])
    return added, dropped, photos, puzzles


def matching(text, hikes):
    """Hikes a line could mean: the name, or the name and a date, "Tee Pee Trail, March 2026"."""
    def plain(s):
        return " ".join(re.sub(r"[^a-z0-9]+", " ", s.lower()).split())

    def names(h):
        y, m, d = h["date_completed"].split("-")
        month = MONTHS[int(m) - 1]
        return [plain(f"{h['trail_name']} {tail}") for tail in ("", y, f"{month} {y}", f"{month} {int(d)} {y}")]

    wanted = plain(text)
    return ([h for h in hikes if wanted in names(h)]
            or [h for h in hikes if wanted and wanted in names(h)[0]])


# ----------------------------------------------------------------------------
# The stops
# ----------------------------------------------------------------------------

LONGEST = 300       # seconds. Danny: near five minutes


def running_time(hikes, stops, heights):
    """How long The Film runs, in seconds, stopping for these hikes.

    THE SAME ARITHMETIC AS THE FILM'S OWN, on purpose: everyone walks at one speed,
    a stop is five to seven seconds of ground, longer for a longer hike, and any
    other day is under half a second. If the page's lay() is ever retuned, this has
    to follow, or The Film will drift from five minutes without anybody noticing."""
    SPEED, NEW_YEAR = 122, 5.4
    days = []
    for h in hikes:
        e = heights[h["trail_id"]]
        low, rel = min(e), max(e) - min(e)
        e = [(v - low) / (rel or 1) for v in e]
        for _ in range(2):
            e = [(e[max(0, k - 1)] + 2 * v + e[min(len(e) - 1, k + 1)]) / 4 for k, v in enumerate(e)]
        steps = sorted(abs(b - a) for a, b in zip(e, e[1:]))
        steep = steps[int(len(e) * .94)]
        on = h["trail_id"] in stops
        seconds = min(7, max(4.9, 4.7 + .22 * h["miles"])) if on else .42
        wide = SPEED * seconds * (.84 if on else .72)
        tall = min(560 * (rel / 3000) ** .55, wide * (.42 if on else .34),
                   .62 * wide / (len(e) - 1) / steep if steep else math.inf)
        days.append((wide, SPEED * seconds * (.16 if on else .28), tall * e[0], tall * e[-1], h["date_completed"][:4]))
    ground_covered = 0
    for (wide, gap, _, end, year), after in zip(days, days[1:] + [None]):
        ground_covered += wide
        if after:
            gap += SPEED * NEW_YEAR if after[4] != year else 0
            ground_covered += max(gap, abs(end - after[2]) * 1.9)
    return 10.2 + .5 + ground_covered / SPEED + 3.8 + 2.4 + 1.6 + 12


def choose_stops(hikes, stars, heights, added, dropped):
    """{trail_id: [why, ...]} in the order walked, how long that runs, and what gave way."""
    can = [h for h in hikes if h["trail_id"] not in dropped]
    why = {}

    def stop(hike, reason):
        why.setdefault(hike["trail_id"], []).append(reason)

    stop(can[0], "the first hike")
    stop(can[-1], "the latest")
    years, opens_year = set(), set()
    for h in can:
        year = h["date_completed"][:4]
        if year not in years:
            years.add(year)
            opens_year.add(h["trail_id"])
            stop(h, f"the first of {year}")
    stop(max(can, key=lambda h: h["miles"]), "the longest")
    stop(max(can, key=lambda h: h["elevation_gain"]), "the most climbing")
    stop(max(can, key=lambda h: max(heights[h["trail_id"]])), "the highest")
    for h in can:
        if h["trail_id"] in added:
            stop(h, "you added it")
    # everything so far stays, whatever the length, except a hike that is here only to open its year
    keep = {i for i in why if i not in opens_year or len(why[i]) > 1}
    for h in can:
        if h["trail_id"] in stars:
            stop(h, "opens " + (h.get("trip_tag") or "a trip").rsplit(" - ", 1)[0])

    # then, until every friend has been seen, whichever hike brings in the most of those still
    # missing. One with a photograph first, and the earliest of equals, so a stop does not
    # change its hike every time the same people go out again
    def missing():
        seen = {n for h in can if h["trail_id"] in why for n in h["hiked_with"]}
        return {n for h in can for n in h["hiked_with"]} - seen

    while missing():
        lost = missing()
        best = max(can, key=lambda h: (bool(lost & set(h["hiked_with"])) and bool(h.get("images")),
                                       len(lost & set(h["hiked_with"]))))
        stop(best, "brings in " + ", ".join(sorted(lost & set(best["hiked_with"]))))

    gave_way = []
    for h in [h for h in can if h["trail_id"] not in opens_year] + [h for h in can if h["trail_id"] in opens_year]:
        i = h["trail_id"]
        if running_time(hikes, why, heights) <= LONGEST:
            break
        if i not in why or i in keep:
            continue
        others = {n for o in can if o["trail_id"] in why and o is not h for n in o["hiked_with"]}
        if set(h["hiked_with"]) <= others:
            del why[i]
            gave_way.append(i)
    ordered = {h["trail_id"]: why[h["trail_id"]] for h in can if h["trail_id"] in why}
    return ordered, running_time(hikes, ordered, heights), gave_way


# ----------------------------------------------------------------------------

def as_text(film):
    """One hike to a line, always in the same order, so a change to one hike is one changed line."""
    def line(row):
        return json.dumps({k: row[k] for k in ("gpx", "rise", "photo", "hours", "beside", "named", "sky") if k in row},
                          separators=(",", ":"))

    rows = ",\n".join(f'"{i}":{line(film["hikes"][i])}' for i in sorted(film["hikes"], key=number))
    return f'{{"stops":{json.dumps(film["stops"], separators=(",", ":"))},\n"hikes":{{\n{rows}\n}}}}\n'


def clock(seconds):
    return f"{round(seconds) // 60} minutes {round(seconds) % 60} seconds"


def main():
    ap = argparse.ArgumentParser(description="Make what The Film needs, and work out its stops.")
    ap.add_argument("--only", help="make these again: tta_60 or tta_60,tta_67")
    ap.add_argument("--check", action="store_true", help="say whether data/film.json is up to date; write nothing")
    args = ap.parse_args()

    hikes = sorted((h for h in data("hikes.json") if h.get("gpx_file")),
                   key=lambda h: (h["date_completed"], number(h["trail_id"])))
    by_id = {h["trail_id"]: h for h in hikes}
    film = read_json(OUT, missing={"stops": [], "hikes": {}})
    rows = {i: row for i, row in film["hikes"].items() if i in by_id}
    heights = {i: row for i, row in data("elevations.json").items() if i in by_id}
    almanac, skies = data("almanac.json"), data("skies.json")
    again = set((args.only or "").split(",")) - {""}
    if again - set(by_id):
        sys.exit(f"STOPPED: no trail for {', '.join(sorted(again - set(by_id)))}. Nothing was written.")

    owed = []                                               # sentences, for the end
    unmeasured = [h for h in hikes if h["trail_id"] not in heights]
    for h in unmeasured:
        owed.append(f"{called(h)} has no heights yet. Run tools/build-trails.py, then this again.")
        rows.pop(h["trail_id"], None)

    recording = {h["trail_id"]: fingerprint(os.path.join(ROOT, "data", "trails", h["gpx_file"]), h) for h in hikes}
    todo = [h for h in hikes if h["trail_id"] in heights
            and (h["trail_id"] in again or rows.get(h["trail_id"], {}).get("gpx") != recording[h["trail_id"]])]
    if todo and not args.check:
        # Only drawing a skyline needs more than plain Python, so only then is the land recipe's
        # private one used. This starts the tool again inside it; nothing has been written yet.
        sys.path.insert(0, os.path.join(HERE, "land"))
        import env
        env.ensure(__file__)

        def draw(h):
            path = os.path.join(ROOT, "data", "trails", h["gpx_file"])
            return skyline([p for piece in segments(path, h) for p in piece])

        with ThreadPoolExecutor(4) as pool:                 # nearly all of it is waiting for downloads
            for h, job in [(h, pool.submit(draw, h)) for h in todo]:
                i = h["trail_id"]
                try:
                    drawn = job.result()
                except OSError as exc:
                    owed.append(f"{called(h)} has no skyline yet, because {exc}. Run this again later."
                                + (" It keeps the one it had." if i in rows else " The Film leaves it out until then."))
                    continue
                rows[i] = {"gpx": recording[i], **drawn}
                print(f"  {i}  {h['trail_name'][:44]:44}  skyline drawn, {drawn['rise']} m of country", flush=True)

    # --- what grows there -------------------------------------------------------
    # Asked once a hike, slowly, because the service asks for that. Danny, December 2026: it must be true,
    # so a hike nobody could be asked about shows shrubs, grass and rock and no tree at all.
    for i, row in rows.items():
        if "beside" in row or args.check:
            continue
        h, was = by_id[i], film["hikes"].get(i, {}).get("beside")
        points = [p for piece in segments(os.path.join(ROOT, "data", "trails", h["gpx_file"]), h) for p in piece]
        try:
            found = film_plants.beside(points, h)
            if h["primary_geography"] == "Urban Edge" and film_plants.houses(points):
                found["house"] = 1
            row["beside"] = found
            print(f"  {i}  {h['trail_name'][:44]:44}  beside it: {', '.join(found) or 'nothing taller than a shrub'}", flush=True)
        except (OSError, KeyError, IndexError) as exc:
            if was is not None:
                row["beside"] = was
            owed.append(f"{called(h)}: could not ask what grows there, because {exc}. Run this again later."
                        + ("" if was is None else " It keeps the plants it had."))

    for i, row in rows.items():                             # every time, because a flora note is often written later
        shape = film_plants.noted(by_id[i])
        row.pop("named", None)
        if shape in row.get("beside", {}):
            row["named"] = shape

    # --- the photograph -------------------------------------------------------
    added, dropped, chosen, puzzles = his_list(hikes)
    owed += [f"data/film-stops.txt: {p}." for p in puzzles]
    stars, faces = trip_stars(), read_json(FACES, missing={})
    unseen = [p for i in rows for p in by_id[i].get("images") or [] if p not in faces]
    if unseen and not args.check:
        print("Asking Cloudinary which new photographs have people in them...", flush=True)
        subprocess.run([sys.executable, os.path.join(HERE, "scan-faces.py")], stdout=subprocess.DEVNULL)
        faces = read_json(FACES, missing={})
        if any(p not in faces for p in unseen):
            owed.append(f"{len([p for p in unseen if p not in faces])} photographs could not be looked at, so a face "
                        "may stand behind the walkers. Run this again later.")
    for i, row in rows.items():
        photo = photograph(by_id[i], stars, faces, chosen)
        row.pop("photo", None)
        if photo:
            row["photo"] = photo

    # --- the hours, for a hike whose recording has no clock ---------------------
    cloud = None
    if os.path.exists(CREDS):
        cloud = tuple(read_json(CREDS).get(k) for k in ("api_key", "api_secret"))
    for i, row in rows.items():
        h, day = by_id[i], almanac.get(i)
        if not day or i not in skies:
            owed.append(f"{called(h)} has no weather yet. Run tools/build-almanac.py, then this again.")
        elif day.get("on_trail") or h.get("recorded_times"):
            row.pop("hours", None)
        elif not args.check and "hours" not in row and h.get("images"):
            try:
                if not cloud:
                    raise OSError("tools/cloudinary-credentials.json is not here")
                row["hours"] = photo_times(h, cloud)
            except (OSError, ValueError) as exc:
                owed.append(f"{called(h)} has no recorded clock, and its photographs could not be asked: {exc}.")

    # --- the stops --------------------------------------------------------------
    cast = [h for h in hikes if h["trail_id"] in rows]
    if not cast:
        sys.exit("STOPPED: no hike is ready for The Film. Nothing was written.\n" + "\n".join(owed))
    why, seconds, gave_way = choose_stops(cast, stars, heights, set(added), set(dropped))
    text = as_text({"stops": list(why), "hikes": rows})
    same = os.path.exists(OUT) and open(OUT, encoding="utf-8").read() == text

    if args.check:
        if same and not todo:
            return 0
        print("The Film's file is out of date: a hike, a trip star or data/film-stops.txt changed since it was made.\n"
              "    python3 tools/build-film.py\nthen commit data/film.json with the rest.")
        return 1

    if not same:
        write_bytes(OUT, text.encode())
    for i in why:
        new = "" if i in film["stops"] or not film["stops"] else "  NEW"
        print(f"  {nice_date(by_id[i]):18}  {by_id[i]['trail_name'][:46]:46}  {'; '.join(why[i])}{new}")
    for i in [i for i in film["stops"] if i not in why]:
        name = called(by_id[i]) if i in by_id else i
        print(f"  no longer a stop: {name}" + (", to stay near five minutes" if i in gave_way else ""))
    friends = {n for h in cast for n in h["hiked_with"]}
    shown = {n for i in why for n in by_id[i]["hiked_with"]}
    print(f"\n{len(why)} stops, {len(shown)} of {len(friends)} friends, {clock(seconds)}. "
          f"{len(cast)} hikes, {len(text.encode()) / 1000:.0f} KB. " + ("Nothing had changed." if same else "Written."))
    if gave_way:
        print(f"{len(gave_way)} stops in older years gave way to stay near five minutes.")
    if seconds > LONGEST:
        print("That is past five minutes, and no stop is left that may give way. The Film's page now needs a quicker "
              "walk between stops.")
    for i in why:
        if "photo" not in rows[i]:
            print(f"  no photograph: {called(by_id[i])}")
    if friends - shown:
        owed.append(f"Not in The Film: {', '.join(sorted(friends - shown))}. Every hike with them was dropped by name.")
    for sentence in owed:
        print(f"STILL OWED: {sentence}")
    return 1 if owed else 0


if __name__ == "__main__":
    sys.exit(main())
