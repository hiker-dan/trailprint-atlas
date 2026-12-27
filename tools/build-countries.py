#!/usr/bin/env python3
"""
build-countries.py — the national silhouettes for the Observatory's Territories.

The US is collected state by state (assets/blank-us-map.svg has every state's
outline). Everywhere else is collected as a WHOLE COUNTRY (decided July 2026):
there will always be far fewer hikes abroad, and a lone province tile beside
fifty states reads as an accident rather than a collection.

So each country the Atlas has actually walked needs one silhouette. This fetches
world country geometry once, keeps only the countries present in hikes.json,
projects and simplifies each, and writes assets/countries.json — a committed
asset, like data/trails.json. Nothing here runs in a visitor's browser.

Projection: Lambert azimuthal equal-area, centred on each country's OWN centre.
Web Mercator would do for a tile, but it stretches high-latitude countries badly
and Canada is the first customer — LAEA gives every country an honest,
undistorted shape whatever its latitude, which is what a silhouette is for.

Run it after adding a hike in a new country:  python3 tools/build-countries.py
  --force   re-fetch and rebuild every country, not just the missing ones
  --wide    draw the shared map even when the walked countries span more than
            half the globe (look at the home page before keeping it)
"""

import json
import math
import os
import subprocess
import sys

from safe_files import read_json, write_json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HIKES = os.path.join(ROOT, 'data', 'hikes.json')
OUT = os.path.join(ROOT, 'assets', 'countries.json')
# The home page's index diagram — every walked country in ONE shared frame.
# Its own file rather than a key inside countries.json, because countries.json
# has a consumer (the Observatory's Territories) whose contract shouldn't move.
FRAME_OUT = os.path.join(ROOT, 'assets', 'atlas-frame.json')

# Plain GeoJSON (not TopoJSON) so this stays stdlib-only — one feature per
# country, with a readable `name` in its properties.
# Pinned to one commit, so a stranger's edit can never redraw the Atlas's countries.
SOURCE = ('https://raw.githubusercontent.com/johan/world.geo.json/'
          '0cd701afcecfaeaf95113d742c7c8c09bd9556a4/countries.geo.json')

# The Atlas's country names vs. the source's. Only the ones that differ.
ALIASES = {
    'United States': 'United States of America',
}

VIEW = 100.0        # every silhouette is normalised into a 100-unit box
TOLERANCE = 0.22    # Douglas-Peucker, in normalised units (~0.2% of the box)
MAX_SPAN = 180.0    # degrees of longitude one flat map can hold and still read


def fetch(url):
    """curl, not urllib: the system cert store is the one that works here."""
    r = subprocess.run(['curl', '-fsSL', url], capture_output=True, timeout=120)
    if r.returncode != 0:
        print('  ! fetch failed:', r.stderr.decode()[:200])
        return None
    return json.loads(r.stdout)


def rings_of(geometry):
    polys = [geometry['coordinates']] if geometry['type'] == 'Polygon' else geometry['coordinates']
    return [ring for poly in polys for ring in poly]


def laea(lon, lat, lon0, lat0):
    """Lambert azimuthal equal-area about (lon0, lat0). Returns (x, y), y up."""
    p, p0 = math.radians(lat), math.radians(lat0)
    dl = math.radians(lon - lon0)
    denom = 1 + math.sin(p0) * math.sin(p) + math.cos(p0) * math.cos(p) * math.cos(dl)
    if denom <= 1e-9:
        return None                      # the antipode: unprojectable, drop it
    k = math.sqrt(2.0 / denom)
    return (k * math.cos(p) * math.sin(dl),
            k * (math.cos(p0) * math.sin(p) - math.sin(p0) * math.cos(p) * math.cos(dl)))


def middle_longitude(lons):
    """(centre, width) of the narrowest arc of the globe holding every longitude.

    The plain middle of the smallest and largest number is wrong once the arc
    crosses the date line: with New Zealand beside the United States it fell near
    Africa and squashed America into a sliver."""
    ring = sorted({lon % 360 for lon in lons})
    gaps = [(b - a, b) for a, b in zip(ring, ring[1:] + [ring[0] + 360])]
    empty, start = max(gaps)             # the widest empty stretch; the land starts after it
    span = 360 - empty
    centre = (start + span / 2.0) % 360
    return (centre - 360 if centre > 180 else centre), span


def simplify(pts, tol):
    """Douglas-Peucker, same idea as build-trails.py's."""
    if len(pts) < 3:
        return pts
    ax, ay = pts[0]
    bx, by = pts[-1]
    dx, dy = bx - ax, by - ay
    length2 = dx * dx + dy * dy
    worst, wi = -1.0, 0
    for i in range(1, len(pts) - 1):
        px, py = pts[i]
        # to the nearest place on the PIECE, not on an endless line through it
        t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length2)) if length2 else 0.0
        d = math.hypot(px - ax - t * dx, py - ay - t * dy)
        if d > worst:
            worst, wi = d, i
    if worst <= tol:
        return [pts[0], pts[-1]]
    return simplify(pts[:wi + 1], tol)[:-1] + simplify(pts[wi:], tol)


def build(name, feature):
    rings = rings_of(feature['geometry'])
    lons = [c[0] for r in rings for c in r]
    lats = [c[1] for r in rings for c in r]

    # Centre the projection on the country's own middle.
    lon0, _ = middle_longitude(lons)
    lat0 = (min(lats) + max(lats)) / 2.0

    projected = []
    for r in rings:
        pts = [laea(c[0], c[1], lon0, lat0) for c in r]
        pts = [p for p in pts if p]
        if len(pts) >= 3:
            projected.append(pts)
    if not projected:
        return None

    xs = [p[0] for r in projected for p in r]
    ys = [p[1] for r in projected for p in r]
    w, h = max(xs) - min(xs), max(ys) - min(ys)
    scale = VIEW / max(w, h, 1e-9)
    ox, oy = min(xs), max(ys)            # y flips: SVG counts downward

    # Drop specks: an islet under ~0.35% of the box is a smudge at tile size,
    # not a landmass. The mainland always survives; this is what keeps the
    # asset small and the silhouette readable.
    keep = []
    for r in projected:
        rw = (max(p[0] for p in r) - min(p[0] for p in r)) * scale
        rh = (max(p[1] for p in r) - min(p[1] for p in r)) * scale
        if max(rw, rh) >= VIEW * 0.035:
            keep.append(r)
    if not keep:
        keep = [max(projected, key=len)]

    raw = sum(len(r) for r in keep)
    d, pts_out = '', 0
    for r in keep:
        norm = [((p[0] - ox) * scale, (oy - p[1]) * scale) for p in r]
        norm = simplify(norm, TOLERANCE)
        if len(norm) < 3:
            continue
        pts_out += len(norm)
        for i, (x, y) in enumerate(norm):
            d += ('M' if i == 0 else 'L') + f'{x:.2f},{y:.2f} '
        d += 'Z '

    print(f'  {name}: {len(rings)} rings -> {len(keep)} kept, {raw} -> {pts_out} points')
    return {
        'name': name,
        'viewBox': f'0 0 {VIEW * (w / max(w, h)):.2f} {VIEW * (h / max(w, h)):.2f}',
        'd': d.strip(),
    }


def build_frame(features):
    """
    THE ATLAS FRAME — the home page's index diagram.

    Every silhouette above is normalised into its own box, which is right for a
    Territories tile (each country drawn at its own best size) and useless for a
    locator, where Canada and the United States must sit in ONE frame at ONE
    scale or a dot cannot be placed on them.

    So this projects every walked country through a SINGLE Lambert azimuthal
    equal-area centred on the middle of all of them together, and — the part
    that makes it a locator rather than a picture — writes the projection's own
    parameters out alongside the paths. scripts/keymap.js replays exactly this
    maths on a hike's latitude/longitude to plant its dot. Without `proj` the
    silhouette would be a shape nobody could point at.

    Islets are dropped much harder here than in a tile (2.2% of the box against
    0.35%). A tile silhouette is printed a few hundred pixels wide; this one is
    about a hundred, and at that size an Aleutian island or a Hawaiian one is a
    single speck of grit floating in the ocean, which reads as a printing fault
    rather than as land. Vancouver Island and Newfoundland clear the bar and
    survive.
    """
    rings = [r for f in features for r in rings_of(f['geometry'])]
    lons = [c[0] for r in rings for c in r]
    lats = [c[1] for r in rings for c in r]
    lon0, _ = middle_longitude(lons)
    lat0 = (min(lats) + max(lats)) / 2.0

    projected = []
    for r in rings:
        pts = [laea(c[0], c[1], lon0, lat0) for c in r]
        pts = [p for p in pts if p]
        if len(pts) >= 3:
            projected.append(pts)

    xs = [p[0] for r in projected for p in r]
    ys = [p[1] for r in projected for p in r]
    w, h = max(xs) - min(xs), max(ys) - min(ys)
    scale = VIEW / max(w, h, 1e-9)
    ox, oy = min(xs), max(ys)            # y flips: SVG counts downward

    d, kept, pts_out = '', 0, 0
    for r in projected:
        rw = (max(p[0] for p in r) - min(p[0] for p in r)) * scale
        rh = (max(p[1] for p in r) - min(p[1] for p in r)) * scale
        if max(rw, rh) < VIEW * 0.022:
            continue
        norm = [((p[0] - ox) * scale, (oy - p[1]) * scale) for p in r]
        norm = simplify(norm, TOLERANCE)
        if len(norm) < 3:
            continue
        kept += 1
        pts_out += len(norm)
        for i, (x, y) in enumerate(norm):
            d += ('M' if i == 0 else 'L') + f'{x:.2f},{y:.2f} '
        d += 'Z '

    print(f'  atlas frame: {len(projected)} rings -> {kept} kept, {pts_out} points')
    return {
        'countries': sorted(f['properties'].get('name') for f in features),
        'viewBox': f'0 0 {VIEW * (w / max(w, h)):.2f} {VIEW * (h / max(w, h)):.2f}',
        'd': d.strip(),
        # everything scripts/keymap.js needs to place a dot:
        #   (x, y) = laea(lon, lat, lon0, lat0) -> ((x-ox)*scale, (oy-y)*scale)
        'proj': {'lon0': round(lon0, 6), 'lat0': round(lat0, 6),
                 'scale': round(scale, 6), 'ox': round(ox, 9), 'oy': round(oy, 9)},
    }


def main():
    force = '--force' in sys.argv
    hikes = read_json(HIKES)
    walked = sorted({h.get('country') or 'United States' for h in hikes})
    # The US is drawn state by state from assets/blank-us-map.svg — it never
    # needs a whole-country TILE silhouette, and shipping one would be dead
    # weight. It does belong in the atlas frame below, which is a locator: a
    # dot in California has to land on something.
    wanted = [c for c in walked if c != 'United States']

    # Always loaded, --force included: a country that fails keeps its old shape.
    existing = read_json(OUT, missing={})

    missing = [c for c in wanted if force or c not in existing]
    # The shared map is stale the moment a new country is walked, not only when it
    # is absent: the outline used to arrive while the new hike's dot sat off the map.
    in_frame = sorted(ALIASES.get(c, c) for c in walked)
    need_frame = force or read_json(FRAME_OUT, missing={}).get('countries') != in_frame
    if not missing and not need_frame:
        print(f'Every country already has a silhouette ({", ".join(wanted) or "none needed"}), '
              'and the atlas frame is built. Use --force to rebuild.')
        return

    todo = ', '.join(missing) if missing else '(silhouettes up to date)'
    print(f'Fetching world outlines for: {todo}'
          + (f' + the atlas frame ({", ".join(walked)})' if need_frame else ''))
    world = fetch(SOURCE)
    if not world:
        print('! could not fetch country geometry — nothing written')
        sys.exit(1)

    by_name = {f['properties'].get('name'): f for f in world['features']}
    out = dict(existing)
    failed = []
    for c in missing:
        feat = by_name.get(ALIASES.get(c, c))
        if not feat:
            print(f'  ! no geometry found for "{c}" — skipped')
            failed.append(c)
            continue
        built = build(c, feat)
        if built:
            out[c] = built
        else:
            failed.append(c)

    # keep only countries the Atlas still walks, so retired ones don't linger
    out = {k: v for k, v in out.items() if k in wanted}
    write_json(OUT, out, newline=True, indent=1, sort_keys=True)
    size = os.path.getsize(OUT)
    print(f'\nWrote {OUT} — {len(out)} countr{"y" if len(out) == 1 else "ies"}, {size / 1024:.1f} KB')

    if need_frame:
        feats = [by_name.get(ALIASES.get(c, c)) for c in walked]
        feats = [f for f in feats if f]
        if not feats:
            print('! no geometry for the atlas frame — not written')
            return 1
        _, span = middle_longitude([c[0] for f in feats for r in rings_of(f['geometry']) for c in r])
        if span > MAX_SPAN and '--wide' not in sys.argv:
            print(f'STOPPED before the shared map: {", ".join(in_frame)} span {span:.0f} degrees, '
                  'more than half the globe.\nOne flat map that wide bends its edges badly, so how it '
                  'should look is a choice for Danny.\nThe old map was kept. To see it drawn anyway: '
                  'python3 tools/build-countries.py --wide')
            return 1
        frame = build_frame(feats)
        write_json(FRAME_OUT, frame, newline=True, indent=1, sort_keys=True)
        print(f'Wrote {FRAME_OUT} — {", ".join(frame["countries"])}, '
              f'{os.path.getsize(FRAME_OUT) / 1024:.1f} KB')
    if failed:
        print(f'FAILED: {", ".join(failed)} (any older shape was kept)')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
