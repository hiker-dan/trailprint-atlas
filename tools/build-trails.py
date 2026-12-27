#!/usr/bin/env python3
"""Build everything the site draws a trail from, out of the raw GPX archive:
data/trails.json (and .geojson), data/elevations.json and data/tracks/<trail_id>.json.

The map page draws every trail, but raw GPX records a point every few
seconds — far more detail than any screen can show. This script reads
data/hikes.json, parses each hike's GPX from data/trails/, simplifies the
geometry (Douglas-Peucker), and bundles all trails into one file the site
fetches in a single request. It is written twice, the same points both times:
trails.json packed small, which every page reads (through fetchTrailGeometries
in scripts/atlas-data.js), and trails.geojson spelled out, for the workshop's
mockups and the film's cutting room. It also distills each
track's elevation readings into a small, smoothed profile (feet above sea
level) so pages can draw the true shape of a climb without ever fetching
raw GPX — the homepage's True Ascents panorama reads elevations.json.

The hike page draws ONE trail as large as the sheet allows, where the shared
file is too coarse, and it used to download the raw GPX to do it (up to 694 KB,
which GitHub Pages does not compress). data/tracks/ gives it a small file of its
own: the line to within a metre, broken wherever the recording paused, the true
miles, the heights, the named waypoints and the day's clock.

Run it from the repo root whenever a GPX file is added or changed:

    python3 tools/build-trails.py

The raw GPX files remain the archival source of truth and never ship to
visitors. Uses only the Python standard library — nothing to install.
"""

import importlib.util
import math
import os
import re
import sys
import xml.etree.ElementTree as ET

from gpx_track import segments as read_segments
from safe_files import read_json, write_json

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HIKES_PATH = os.path.join(REPO_ROOT, "data", "hikes.json")
TRAILS_DIR = os.path.join(REPO_ROOT, "data", "trails")
OUTPUT_PATH = os.path.join(REPO_ROOT, "data", "trails.geojson")
COMPACT_PATH = os.path.join(REPO_ROOT, "data", "trails.json")
ELEV_OUTPUT_PATH = os.path.join(REPO_ROOT, "data", "elevations.json")
TRACKS_DIR = os.path.join(REPO_ROOT, "data", "tracks")
GROUND_PATH = os.path.join(REPO_ROOT, "data", "ground-elevations.json")

# Profile resolution: enough points to keep every ridge and dip readable at
# panorama size, few enough that a hundred hikes stay a few tens of KB.
ELEV_POINTS = 120

# Max distance (in degrees, ~5.5 m) a dropped point may sit from the simplified
# line. Raised from 0.00002 in July 2026 after an A/B at z17 — past the zoom the
# map ever frames a trail at — showed no discernible difference, while halving
# the wire payload (139 KB -> 77 KB gzipped across 113 trails). Going further
# (~9 m) does start to round off switchbacks; this is the sweet spot.
TOLERANCE_DEG = 0.00005

# ~1.1 m precision; more decimals is GPS noise, not information.
COORD_DECIMALS = 5

GPX_NS = "{http://www.topografix.com/GPX/1/1}"


# The boots-on/boots-off window, and the test for a clock nobody walked, belong to
# build-almanac.py. Imported rather than repeated, so the two cannot disagree.
_spec = importlib.util.spec_from_file_location(
    "build_almanac", os.path.join(REPO_ROOT, "tools", "build-almanac.py"))
_almanac = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_almanac)

TRACK_TOLERANCE_M = 1.0     # closer than the GPS itself could tell
M_PER_DEG = 111320.0


def track_file(hike, tree, segments, heights):
    """What the hike page needs to draw one trail, and nothing else.

    The miles are measured on the RAW points, before any are dropped: a
    simplified line is always a little shorter. A pause adds none."""
    kx = M_PER_DEG * math.cos(math.radians(segments[0][0][1]))
    miles, line = 0.0, []
    for seg in segments:
        metres = [(lon * kx, lat * M_PER_DEG) for lon, lat in seg]
        miles += sum(haversine_mi(a, b) for a, b in zip(seg, seg[1:]))
        line.append([[round(y / M_PER_DEG, COORD_DECIMALS), round(x / kx, COORD_DECIMALS)]
                     for x, y in simplify(metres, TRACK_TOLERANCE_M)])
    waypoints = [[round(float(w.get("lat")), COORD_DECIMALS), round(float(w.get("lon")), COORD_DECIMALS),
                  (w.findtext(f"{GPX_NS}name") or "").strip()]
                 for w in tree.getroot().iter(f"{GPX_NS}wpt")]
    return {"miles": round(miles, 3), "line": line, "heights": heights,
            "waypoints": waypoints, "clock": _almanac.on_trail_window(hike)}


def haversine_mi(a, b):
    """Miles between two (lon, lat) points."""
    dlat, dlon = math.radians(b[1] - a[1]), math.radians(b[0] - a[0])
    s = (math.sin(dlat / 2) ** 2 + math.cos(math.radians(a[1]))
         * math.cos(math.radians(b[1])) * math.sin(dlon / 2) ** 2)
    return 2 * 3958.8 * math.asin(math.sqrt(s))


def elevation_profile(tree):
    """Distill a track's <ele> readings (metres) into ELEV_POINTS smoothed
    integer feet. Index-based sampling is fine here: the profile conveys the
    shape of the day, not a distance axis. Returns None when the GPX carries
    no usable elevation data."""
    els = [
        float(e.text) * 3.28084
        for e in tree.getroot().iter(f"{GPX_NS}ele")
        if e.text
    ]
    if len(els) < 20:
        return None
    n = ELEV_POINTS
    pts = [els[int(i * (len(els) - 1) / (n - 1))] for i in range(n)]
    # ±4-point mean smooths GPS altimeter jitter without flattening real ridges
    return [
        round(sum(pts[max(0, i - 4):min(n, i + 5)]) / (min(n, i + 5) - max(0, i - 4)))
        for i in range(n)
    ]


def distance_to_piece(point, start, end):
    """Distance from a point to the PIECE of line between start and end (planar,
    fine at trail scale). The position along it is held between the two ends:
    measured to the endless line instead, a hairpin tip that overshoots the end
    looks close, and up to 14 m of switchback used to be thrown away."""
    dx, dy = end[0] - start[0], end[1] - start[1]
    length2 = dx * dx + dy * dy
    t = 0.0
    if length2:
        t = max(0.0, min(1.0, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / length2))
    return math.hypot(point[0] - start[0] - t * dx, point[1] - start[1] - t * dy)


def simplify(points, tolerance):
    """Iterative Douglas-Peucker (recursion would overflow on 5k+ points)."""
    if len(points) < 3:
        return list(points)
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        max_dist, index = 0.0, 0
        for i in range(first + 1, last):
            d = distance_to_piece(points[i], points[first], points[last])
            if d > max_dist:
                max_dist, index = d, i
        if max_dist > tolerance:
            keep[index] = True
            stack.append((first, index))
            stack.append((index, last))
    return [p for p, k in zip(points, keep) if k]


def pack(points):
    """One line as text, in the standard "encoded polyline" form: each point as a
    whole-number step from the one before, latitude first. Exact to the last kept
    decimal, and a third of the size. Unpacked by unpackLine() in atlas-data.js."""
    out, last = [], (0, 0)
    for lon, lat in points:
        now = (round(lat * 10 ** COORD_DECIMALS), round(lon * 10 ** COORD_DECIMALS))
        for a, b in zip(now, last):
            v = (a - b) << 1
            v = ~v if v < 0 else v
            while v >= 0x20:
                out.append(chr((0x20 | (v & 0x1F)) + 63))
                v >>= 5
            out.append(chr(v + 63))
        last = now
    return "".join(out)


def round_coords(points):
    return [[round(lon, COORD_DECIMALS), round(lat, COORD_DECIMALS)] for lon, lat in points]


def main():
    hikes = read_json(HIKES_PATH)

    # USGS-corrected ground elevations, if correct-elevations.py has been run.
    # These beat the GPX's own <ele> readings, which are GPS altitude and run
    # 15-130 ft high. Trails missing from the file fall back to the raw track.
    # A file that is THERE but unreadable stops the run instead: treating it as
    # "no corrections" put all 113 trails back on GPS altitude and exited 0.
    ground = read_json(GROUND_PATH, missing={})

    features = []
    packed = {}
    warnings = []
    elevations = {}
    uncorrected = []
    spots = {}
    unmeasured = []
    points_before = points_after = 0

    os.makedirs(TRACKS_DIR, exist_ok=True)
    track_bytes = []
    referenced = set()
    for hike in hikes:
        gpx_name = hike.get("gpx_file")
        if not gpx_name:
            # viewpoints / missing tracks render as dots, not lines. The height of
            # the ground there is ONE number, not a profile, so it is filed apart
            # from the climbs, where nothing that draws a climb can pick it up.
            spot = ground.get(hike["trail_id"], {}).get("ground_ft")
            if spot is not None:
                spots[hike["trail_id"]] = spot
            elif hike.get("latitude") is not None:
                unmeasured.append(hike["trail_id"])
            continue
        referenced.add(gpx_name)
        gpx_path = os.path.join(TRAILS_DIR, gpx_name)
        if not os.path.exists(gpx_path):
            warnings.append(f"{hike['trail_id']}: gpx_file '{gpx_name}' not found in data/trails/")
            continue

        tree = ET.parse(gpx_path)
        segments = [[(lon, lat) for lat, lon, _ in seg] for seg in read_segments(gpx_path, hike)]
        if not segments:
            warnings.append(f"{hike['trail_id']}: no track points in '{gpx_name}'")
            continue

        corrected = ground.get(hike["trail_id"], {}).get("profile")
        if corrected:
            elevations[hike["trail_id"]] = corrected
        else:
            profile = elevation_profile(tree)
            if profile:
                elevations[hike["trail_id"]] = profile
                uncorrected.append(hike["trail_id"])

        track_path = os.path.join(TRACKS_DIR, f"{hike['trail_id']}.json")
        track = track_file(hike, tree, segments, elevations.get(hike["trail_id"]))
        if read_json(track_path, missing=None) != track:    # leave the other 112 alone
            write_json(track_path, track, separators=(",", ":"), ensure_ascii=False)
        track_bytes.append(os.path.getsize(track_path))

        simplified = []
        for seg in segments:
            points_before += len(seg)
            slim = simplify(seg, TOLERANCE_DEG)
            points_after += len(slim)
            simplified.append(round_coords(slim))

        packed[hike["trail_id"]] = [pack(line) for line in simplified]
        geometry = (
            {"type": "LineString", "coordinates": simplified[0]}
            if len(simplified) == 1
            else {"type": "MultiLineString", "coordinates": simplified}
        )
        features.append({
            "type": "Feature",
            "properties": {"trail_id": hike["trail_id"]},
            "geometry": geometry,
        })

    # A GPX nobody references is usually a new hike missing from hikes.json.
    for name in sorted(set(os.listdir(TRAILS_DIR)) - referenced):
        if name.endswith(".gpx"):
            warnings.append(f"data/trails/{name} is not referenced by any hike in hikes.json")

    # A track file whose hike is gone would sit on the site for ever.
    drawn = {f["properties"]["trail_id"] for f in features}
    for name in os.listdir(TRACKS_DIR):
        if re.fullmatch(r"tta_\d+\.json", name) and name[:-5] not in drawn:
            os.remove(os.path.join(TRACKS_DIR, name))

    collection = {"type": "FeatureCollection", "features": features}
    write_json(OUTPUT_PATH, collection, separators=(",", ":"))
    write_json(COMPACT_PATH, packed, separators=(",", ":"))
    write_json(ELEV_OUTPUT_PATH, {**elevations, "viewpoints": spots}, separators=(",", ":"))

    raw_bytes = sum(
        os.path.getsize(os.path.join(TRAILS_DIR, n))
        for n in os.listdir(TRAILS_DIR) if n.endswith(".gpx")
    )
    out_bytes = os.path.getsize(OUTPUT_PATH)
    print(f"trails.geojson: {len(features)} trails, and trails.json, the same "
          f"packed to {os.path.getsize(COMPACT_PATH) / 1e3:.0f} KB")
    print(f"elevations.json: {len(elevations)} profiles "
          f"({os.path.getsize(ELEV_OUTPUT_PATH) / 1e3:.0f} KB), "
          f"{len(elevations) - len(uncorrected)} USGS-corrected, "
          f"and the height of {len(spots)} viewpoints")
    print(f"tracks/:         {len(track_bytes)} files, "
          f"{sum(track_bytes) / 1e3:.0f} KB in all, largest {max(track_bytes) / 1e3:.0f} KB")
    if unmeasured:
        print(f"  viewpoints with no height yet: {', '.join(unmeasured)}\n"
              f"  -> run: python3 tools/correct-elevations.py")
    if uncorrected:
        print(f"  still on raw GPS altitude: {', '.join(uncorrected)}\n"
              f"  -> run: python3 tools/correct-elevations.py")
    print(f"track points:   {points_before:,} -> {points_after:,} "
          f"({100 - 100 * points_after / points_before:.0f}% removed)")
    print(f"payload:        {raw_bytes / 1e6:.1f} MB of GPX -> {out_bytes / 1e3:.0f} KB "
          f"({100 - 100 * out_bytes / raw_bytes:.0f}% smaller)")

    if warnings:
        print("\nWARNINGS:", file=sys.stderr)
        for w in warnings:
            print(f"  - {w}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
