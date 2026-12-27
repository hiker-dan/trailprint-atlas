#!/usr/bin/env python3
"""Ground-truth the Atlas's elevation data.

A GPX holds two different qualities of information: WHERE you were (lat/lon,
accurate to a few metres) and HOW HIGH you were (barometric/GPS altitude, which
routinely reads 15-130 ft high and is the reason summit numbers never matched
the elevation graph). This tool throws away the bad half and keeps the good
half: it asks USGS's 10-metre 3DEP elevation model what the ground truly is at
each recorded coordinate.

Benchmarked July 2026 against surveyed peaks: mean error 16.6 ft for raw
single points, and within 1-3 ft of the published height wherever a track
actually crosses the summit. Open-Meteo's global model was ~99 ft off and was
rejected for this job.

Output: data/ground-elevations.json — one distance-sampled corrected profile
per trail, plus the true high point. build-trails.py and the hike page's
acetate both read it, so the graph's flag and the summit vitals can never
disagree again.

A viewpoint has no track, so it gets one number instead of a profile
({"ground_ft": 28}): the height of the ground at its own coordinates. The trip
page draws it standing there, where it used to borrow the height of whichever
hikes were beside it and put a seaside stop at 2,677 ft.

Two things the model gets wrong on its own, both put right here (December
2026). In a narrow canyon a point a few metres off lands on the wall or down the
slot, so the profile grew cliffs nobody climbed: see despike(). And 120 evenly
spaced points usually step over the exact top of a mountain, so summit figures
read up to 22 ft low: see find_summit().

Runs locally, never ships. Network is only touched for trails not already in
the file, or whose GPX has been REPLACED since (each row keeps a short
fingerprint of its recording), so a normal rebuild is offline and instant.
Re-run after adding or swapping a hike; pass --force to re-query everything.

    python3 tools/correct-elevations.py [--force] [--only tta_34,tta_38]
"""
import argparse
import json
import math
import os
import statistics
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

from gpx_track import fingerprint, segments
from safe_files import read_json, write_json

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HIKES_PATH = os.path.join(REPO_ROOT, "data", "hikes.json")
TRAILS_DIR = os.path.join(REPO_ROOT, "data", "trails")
OUTPUT_PATH = os.path.join(REPO_ROOT, "data", "ground-elevations.json")

M2FT = 3.28084
PROFILE_POINTS = 120        # matches elevations.json; the shape of the day
BATCH = 100                 # opentopodata's per-request ceiling
THROTTLE_S = 1.1            # public API allows 1 call/sec
# USGS 3DEP at 10 m is the sharpest thing going, but it stops at the US border
# (it reaches Vancouver, not Whistler). Anything it can't answer falls back to
# mapzen, a coarser global composite — still far better than GPS altitude.
API = "https://api.opentopodata.org/v1/ned10m"
API_GLOBAL = "https://api.opentopodata.org/v1/mapzen"
EARTH_MI = 3958.8
SPIKE_FT = 60               # a false sample stands at least this far off...
SPIKE_GRADE = 0.6           # ...and further than this share of the ground between samples


def haversine_mi(a, b):
    dlat = math.radians(b[0] - a[0])
    dlon = math.radians(b[1] - a[1])
    s = (math.sin(dlat / 2) ** 2 + math.cos(math.radians(a[0]))
         * math.cos(math.radians(b[0])) * math.sin(dlon / 2) ** 2)
    return 2 * EARTH_MI * math.asin(math.sqrt(s))


def track_points(path, hike=None):
    """Every recorded point as (lat, lon, cumulative miles, GPS altitude or None).

    Where the recorder was paused the miles stand still: nobody recorded that
    ground, so it is not counted, and no height is asked for along it. The GPS
    altitude is only ever a hint about WHERE the top was, never a height."""
    try:
        pieces = segments(path, hike)
    except ET.ParseError as exc:
        print(f"    ! unreadable GPX: {exc}")
        return []
    out, dist = [], 0.0
    for piece in pieces:
        for i, (lat, lon, ele) in enumerate(piece):
            if i:
                dist += haversine_mi(piece[i - 1], (lat, lon))
            out.append((lat, lon, dist, ele))
    return out if dist > 0 else []


def spacing_ft(pts, n=PROFILE_POINTS):
    return pts[-1][2] * 5280 / (n - 1)


def spikes(heights, spacing):
    """Which samples stand on a wall or in a slot the walker never touched: too
    far from the middle value of their own five-sample neighbourhood for the
    ground covered.

    GPS altitude is deliberately not consulted. On the two worst cases (Canyon
    Overlook's pit, the Zion Narrows' wall) it AGREES with the false height.
    Tried over all 113 profiles, this touches seven samples on three hikes and
    leaves real steep ground, such as Walter's Wiggles, alone."""
    limit = max(SPIKE_FT, SPIKE_GRADE * spacing)
    return {i for i in range(1, len(heights) - 1)
            if abs(heights[i] - statistics.median(heights[max(0, i - 2):i + 3])) > limit}


def despike(profile, spacing):
    """The profile with each false sample redrawn between its honest neighbours."""
    bad = spikes(profile, spacing)
    out = list(profile)
    for i in bad:
        a = next(j for j in range(i - 1, -1, -1) if j not in bad)
        b = next(j for j in range(i + 1, len(profile)) if j not in bad)
        out[i] = round(profile[a] + (profile[b] - profile[a]) * (i - a) / (b - a))
    return out, len(bad)


def measure(row, coords):
    """Everything that follows from a profile, worked out in one place."""
    profile = row["profile"]
    hi = max(range(len(profile)), key=lambda i: profile[i])
    row.update(high_ft=profile[hi], low_ft=min(profile),
               high_at=[round(coords[hi][0], 5), round(coords[hi][1], 5)],
               high_frac=round(hi / (len(profile) - 1), 4))
    return row


def find_summit(row, pts):
    """Look closely around the top, because the evenly spaced samples step over
    it. Asks for up to one batch of RECORDED points within one spacing of the
    profile's high point and of the GPS's own highest point.

    The answer goes INTO the profile, at its nearest sample, because the hike
    page takes the chart's flag from the profile's maximum and the two must
    agree. Only for summit hikes: asked of every trail, a search for the highest
    answer nearby would go looking for canyon walls. False if nobody answered."""
    total, n = pts[-1][2], len(row["profile"])
    gap = total / (n - 1)
    tops = [row["high_frac"] * total]
    heard = [p for p in pts if p[3] is not None]
    if heard:
        tops.append(max(heard, key=lambda p: p[3])[2])
    near = [p for p in pts if any(abs(p[2] - t) <= gap for t in tops)]
    if len(near) > BATCH:       # thin evenly, keeping both ends
        near = [near[round(i * (len(near) - 1) / (BATCH - 1))] for i in range(BATCH)]
    metres = query_dem([(p[0], p[1]) for p in near])
    if metres is None:
        return False
    found = [(m * M2FT, p) for m, p in zip(metres, near) if m is not None]
    wild = spikes([f for f, _ in found], 0)
    found = [f for i, f in enumerate(found) if i not in wild]
    if found:
        best, p = max(found, key=lambda f: f[0])
        if round(best) > row["high_ft"]:
            i = round(p[2] / gap)
            row["profile"][i] = round(best)
            row.update(high_ft=round(best), high_frac=round(i / (n - 1), 4),
                       high_at=[round(p[0], 5), round(p[1], 5)])
    row["summit_checked"] = True
    return True


def sample_by_distance(pts, n=PROFILE_POINTS):
    """Evenly spaced along the ground walked — the axis the graph draws."""
    total = pts[-1][2]
    sampled, k = [], 0
    for i in range(n):
        target = total * i / (n - 1)
        while k < len(pts) - 2 and pts[k + 1][2] < target:
            k += 1
        a, b = pts[k], pts[k + 1]
        t = (target - a[2]) / (b[2] - a[2]) if b[2] > a[2] else 0.0
        sampled.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return sampled


def query_dem(coords):
    """Ground elevation in metres for each coordinate, USGS first and the
    global model for whatever falls outside its footprint.

    Two different silences, and they must not be confused. A single None in the
    list is a point both models honestly have no ground for; the caller lets it
    borrow its neighbour, or that trail could never finish. None for the WHOLE
    answer means a model never replied, so the trail has failed and is asked
    again next run. The backup going quiet used to be treated as the first kind,
    which saved 70 invented flat points on one trail as finished work."""
    out = query_one(coords, API)
    if out is None:
        return None
    gaps = [i for i, m in enumerate(out) if m is None]
    if gaps:
        print(f"    ({len(gaps)} pts outside USGS coverage -> global model)")
        filled = query_one([coords[i] for i in gaps], API_GLOBAL)
        if filled is None:
            return None
        for i, m in zip(gaps, filled):
            out[i] = m
    return out


def query_one(coords, endpoint):
    """Batched lookup against a single dataset. Returns metres, None per point
    where that dataset has no coverage; None entirely if the API never answers."""
    out = []
    for i in range(0, len(coords), BATCH):
        chunk = coords[i:i + BATCH]
        locs = "|".join(f"{a:.6f},{b:.6f}" for a, b in chunk)
        body = None
        for attempt in range(3):
            proc = subprocess.run(
                ["curl", "-s", "--max-time", "60", "-X", "POST",
                 "--data-urlencode", f"locations={locs}", endpoint],
                capture_output=True, text=True)
            try:
                body = json.loads(proc.stdout)
                if body.get("status") == "OK":
                    break
                print(f"    ! API said: {body.get('error', body)[:90]}")
            except Exception:
                print(f"    ! bad response (attempt {attempt + 1})")
            body = None
            time.sleep(3 * (attempt + 1))
        if body is None:
            return None
        out.extend(r["elevation"] for r in body["results"])
        time.sleep(THROTTLE_S)
    return out


def save(store):
    write_json(OUTPUT_PATH, store, separators=(",", ":"), sort_keys=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true",
                    help="re-query trails already corrected")
    ap.add_argument("--only", help="comma-separated trail_ids")
    args = ap.parse_args()

    hikes = read_json(HIKES_PATH)
    store = read_json(OUTPUT_PATH, missing={})

    only = set(args.only.split(",")) if args.only else None
    queue = []
    summits = []                # profile in hand, exact top still to be found
    tidied = 0
    spots = []                  # no track, only somewhere to stand
    for h in hikes:
        tid, gpx = h["trail_id"], h.get("gpx_file")
        if not gpx:
            if (only and tid not in only) or (tid in store and not args.force):
                continue
            if h.get("latitude") is not None and h.get("longitude") is not None:
                spots.append((tid, (h["latitude"], h["longitude"]), h["trail_name"]))
            continue
        if only and tid not in only:
            continue
        path = os.path.join(TRAILS_DIR, gpx)
        if not os.path.exists(path):
            print(f"  ! {tid}: {gpx} missing from data/trails/")
            continue
        job = (h, path)
        row = store.get(tid)
        if args.force or not row or "profile" not in row:
            queue.append(job)
            continue
        mark = fingerprint(path, h)
        if "gpx" not in row:
            # A row from before December 2026. Its heights were never checked for
            # canyon walls; that needs no network, so bring it up to date in place.
            pts = track_points(path, h)
            row["profile"], n = despike(row["profile"], spacing_ft(pts))
            if n:
                measure(row, sample_by_distance(pts))
                print(f"  {tid:8} {n} false height{'s' if n > 1 else ''} removed   {h['trail_name']}")
            row["gpx"] = mark
            tidied += 1
        elif row["gpx"] != mark:
            print(f"  {tid:8} its recording changed, asking again   {h['trail_name']}")
            queue.append(job)
            continue
        if h.get("summit_trail") and not row.get("summit_checked"):
            summits.append(job)

    failures = []
    corrected = 0
    if spots:
        print(f"Asking the height of {len(spots)} places without a track...")
        metres = query_dem([at for _, at, _ in spots])
        for i, (tid, _, name) in enumerate(spots):
            if metres is None or metres[i] is None:
                print(f"  {tid:8} DEM lookup failed")
                failures.append(tid)
                continue
            store[tid] = {"ground_ft": round(metres[i] * M2FT)}
            corrected += 1
            print(f"  {tid:8} {store[tid]['ground_ft']:>6,} ft   {name}")

    if not queue and not spots and not summits and not tidied:
        print(f"Nothing to do — {len(store)} trails already corrected.")
        return 0

    est = sum(math.ceil(PROFILE_POINTS / BATCH) for _ in queue) * THROTTLE_S
    if queue:
        print(f"Correcting {len(queue)} trails against USGS 3DEP "
              f"(~{est / 60:.1f} min)...\n")

    for n, (h, path) in enumerate(queue, 1):
        tid, name = h["trail_id"], h["trail_name"]
        pts = track_points(path, h)
        if not pts:
            print(f"  {n:3}/{len(queue)}  {tid:8} no usable track")
            failures.append(tid)
            continue
        coords = sample_by_distance(pts)
        metres = query_dem(coords)
        if metres is None or all(m is None for m in metres):
            print(f"  {n:3}/{len(queue)}  {tid:8} DEM lookup failed")
            failures.append(tid)
            continue

        # Uncovered points (rare, outside 3DEP) borrow their nearest neighbour
        # so the profile stays continuous rather than punching a hole.
        filled = list(metres)
        for i, m in enumerate(filled):
            if m is None:
                near = next((filled[j] for j in range(i - 1, -1, -1)
                             if filled[j] is not None), None)
                if near is None:
                    near = next((m2 for m2 in filled[i + 1:] if m2 is not None), 0)
                filled[i] = near

        profile, false = despike([round(m * M2FT) for m in filled], spacing_ft(pts))
        row = measure({"profile": profile, "gpx": fingerprint(path, h)}, coords)
        if h.get("summit_trail") and not find_summit(row, pts):
            print(f"  {n:3}/{len(queue)}  {tid:8} DEM lookup failed at the summit")
            failures.append(tid)
            continue
        store[tid] = row
        corrected += 1
        if corrected % 10 == 0:
            save(store)          # a run cut short keeps what it already has
        print(f"  {n:3}/{len(queue)}  {tid:8} high {row['high_ft']:>6,} ft   {name}"
              f"{f'  (false heights removed: {false})' if false else ''}")

    for h, path in summits:
        tid, name = h["trail_id"], h["trail_name"]
        was = store[tid]["high_ft"]
        if not find_summit(store[tid], track_points(path, h)):
            print(f"  {tid:8} DEM lookup failed at the summit")
            failures.append(tid)
            continue
        corrected += 1
        print(f"  {tid:8} summit {was:>6,} -> {store[tid]['high_ft']:>6,} ft   {name}")

    if corrected or tidied:
        save(store)
        size = os.path.getsize(OUTPUT_PATH) / 1e3
        print(f"\nground-elevations.json: {len(store)} places ({size:.0f} KB)")
    else:
        print(f"\nground-elevations.json: left exactly as it was ({len(store)} trails)")
    if failures:
        print(f"FAILED: {', '.join(failures)} — anything already saved for them "
              f"is untouched; re-run the same command to retry")
    print("Next: python3 tools/build-trails.py")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
