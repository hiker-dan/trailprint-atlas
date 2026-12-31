#!/usr/bin/env python3
"""
build-almanac.py — bakes each hike's weather into data/almanac.json, and the
same day hour by hour into data/skies.json.

WHY THIS EXISTS
---------------
The Hike Almanac used to be fetched from Open-Meteo while the visitor watched.
It took five to ten seconds, so the page landed without it and the card dropped
in afterwards, shoving four cards down the sheet as it arrived.

But the weather on a day in the past NEVER CHANGES. It is exactly the kind of
thing this project already bakes: trails.geojson, elevations.json,
ground-elevations.json, countries.json, intro-film.json. So it is baked here
too, and the card is simply present when the page paints.

It also takes a third-party API out of every visitor's page load, which is a
robustness win on a site whose whole architecture is "no runtime dependencies
we don't control".

WHAT IT STORES
--------------
Only the values the pages actually show, already resolved — not the raw
hourly arrays. Picking the right hour out of a 24-hour array is display logic,
and doing it here means the page has nothing left to work out:

    sunrise / sunset       local wall-clock, from the trailhead's own timezone
    sunrise_f / _code      temperature and conditions at first light
    apex_f / apex_code     the day's high, and the conditions at 1 PM
    low_f                  the day's coldest hour (the Specimen Sheets' range)
    sunset_f / _code       temperature and conditions at last light
    utc_offset             seconds, so the GPX's UTC clock can be read locally
    tz                     the trailhead's zone name, so the offset can be checked

data/skies.json is the day hour by hour. Two things read it: the light on a hike
page's standing land, with the words beside its sun, and The Film, which takes a
day's sky and what the walkers wear from it. Twenty-four values each, one for
every hour of the day on the TRAIL's clock:

    cloud   how much of the sky is covered, in percent, low cloud counting most
    f, mph  temperature and wind
    mm      rain, and `snow` (0 to 1, falling or lying). Left out of a dry day
    fall    snow in the air (0 to 1), and `fog` (0 to 1): damp air under low
            cloud. Only The Film draws these two. Left out of a day without them

It is a file of its own because every hike page waits for almanac.json, and only
the land and The Film need this. Viewpoints have no trail, so they are not in it.

USAGE
-----
    python3 tools/build-almanac.py            # new hikes, and any whose date changed
    python3 tools/build-almanac.py --force    # re-fetch everything
    python3 tools/build-almanac.py --only tta_123,tta_45
    python3 tools/build-almanac.py --only tta_123 --force   # just that one, again

No option can lose a row. The saved file is always loaded first and a row is
only ever replaced by a good answer, so --force means "ask again", never
"start again".

Every run also re-reads every hike's walking hours from its GPX, whatever the
options. That is local and takes about a second, and it means a recording
swapped for a better one is picked up without anyone having to remember.
Moved coordinates are the one change a plain run cannot see: use --only with
--force for those.

Run it after adding a hike, alongside build-trails.py. A hike missing from the
bake still works: the page falls back to the live API exactly as before.

Stdlib only, like the rest of tools/ — runs locally, never ships.
"""

import argparse
import datetime
import importlib.util
import json
import os
import subprocess
import sys
import time
from zoneinfo import ZoneInfo

from safe_files import read_json, write_json

# The clock test is imported, never re-implemented. check-track-clock.py owns
# the arithmetic and the thresholds; if they are ever retuned there, this and
# the page's own fallback guard follow automatically rather than drifting.
_spec = importlib.util.spec_from_file_location(
    'check_track_clock',
    os.path.join(os.path.dirname(os.path.abspath(__file__)), 'check-track-clock.py'))
_ctc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_ctc)

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HIKES = os.path.join(REPO, 'data', 'hikes.json')
OUT = os.path.join(REPO, 'data', 'almanac.json')
SKIES = os.path.join(REPO, 'data', 'skies.json')

# TWO days requested, not one, and that fixes a real bug rather than padding the
# data. Above the Arctic-ish latitudes this Atlas now reaches, a midsummer sun
# sets AFTER MIDNIGHT: Savage Alpine on 18 June has its sunset stamped
# 2026-06-19T00:21. Asked for a single day, the hourly array stops at 23:00 of
# the 18th, so reading "hour 0" returned midnight at the START of the hike day —
# roughly twenty hours before the sunset it was meant to describe. Two days of
# hours means the sunset always has its own hour to point at.
API = ('https://archive-api.open-meteo.com/v1/archive'
       '?latitude={lat}&longitude={lon}&start_date={d}&end_date={d2}'
       '&daily=temperature_2m_max,sunrise,sunset'
       '&hourly=weathercode,temperature_2m,cloudcover_low,cloudcover_mid,cloudcover_high'
       ',precipitation,windspeed_10m,snowfall,snow_depth,relativehumidity_2m'
       '&temperature_unit=fahrenheit&windspeed_unit=mph&timezone=auto')


def fetch(lat, lon, date, tries=3):
    """Via curl, not urllib — the same choice correct-elevations.py makes, and
    for the same reason: the system Python on macOS ships without a usable
    certificate bundle, so urllib fails SSL verification on a machine where
    every other tool works fine. curl carries its own trust store."""
    nxt = (datetime.date.fromisoformat(date) + datetime.timedelta(days=1)).isoformat()
    url = API.format(lat=lat, lon=lon, d=date, d2=nxt)
    for attempt in range(tries):
        proc = subprocess.run(['curl', '-s', '--max-time', '30', url],
                              capture_output=True, text=True)
        try:
            body = json.loads(proc.stdout)
            if 'error' not in body:
                return body
            reason = str(body.get('reason', body))[:70]
        except Exception:
            reason = 'unparseable response'
        if attempt == tries - 1:
            raise RuntimeError(reason)
        time.sleep(2 * (attempt + 1))     # a burst gets throttled; back off
    return None


def true_offset(zone, date):
    """Seconds from UTC at this trailhead on the day of the HIKE.

    Open-Meteo cannot be trusted for this. It applies whatever offset is in
    force on the day you ASK, to every date you ask about, and naming the zone
    instead of `auto` changes nothing. Baked in July, all 35 hikes from November
    to February came out an hour late; baked in December, every summer hike
    would come out an hour early. The zone NAME it returns is right, so the
    offset is worked out from that. Read at noon, clear of the 2 AM changeover.
    """
    noon = datetime.datetime.fromisoformat(date + 'T12:00').replace(tzinfo=ZoneInfo(zone))
    return int(noon.utcoffset().total_seconds())


def shift(stamp, seconds):
    moved = datetime.datetime.fromisoformat(stamp) + datetime.timedelta(seconds=seconds)
    return moved.isoformat(timespec='minutes')


def wrong_clocks(cache, hikes):
    """Rows whose stored offset is not the one in force that day, and rows that
    carry no zone to test. The hour was wrong for five months because nothing
    ever asked, so every run asks now. Offline, and instant."""
    wrong, untested = [], []
    for h in hikes:
        row = cache.get(h.get('trail_id'))
        if not row:
            continue
        if not row.get('tz'):
            untested.append(h['trail_id'])
        elif row['utc_offset'] != true_offset(row['tz'], h['date_completed']):
            wrong.append(h['trail_id'])
    return wrong, untested


def check_clocks(cache, hikes):
    """Print what wrong_clocks found. True when every row passes."""
    wrong, untested = wrong_clocks(cache, hikes)
    if wrong:
        print(f"  WRONG HOUR: {', '.join(wrong)}\n"
              f"  -> run: python3 tools/build-almanac.py --force --only {','.join(wrong)}")
    if untested:
        print(f"  hour not checked, no time zone stored: {', '.join(untested)}")
    if not wrong and not untested:
        print(f"  clocks checked: all {len(cache)} right for their own date")
    return not wrong and not untested


def condense(data):
    """The values the pages show, resolved. Returns None if the day is thin."""
    daily, hourly = data.get('daily'), data.get('hourly')
    if not daily or not hourly or not daily.get('time'):
        return None
    sunrise, sunset = daily['sunrise'][0], daily['sunset'][0]
    if not sunrise or not sunset:
        return None

    codes, temps = hourly['weathercode'], hourly['temperature_2m']
    times = hourly['time']

    # Matched by TIMESTAMP, never by hour arithmetic. "hour 5 of the array" and
    # "5 AM on the day the sun rose" are the same thing right up until a sunset
    # lands after midnight, which is exactly what happens in a Denali June.
    # Looking the stamp up cannot make that mistake.
    index = {t[:13]: i for i, t in enumerate(times)}

    def slot(stamp):
        return index.get(stamp[:13])

    def at(i, series):
        if i is None or i >= len(series) or series[i] is None:
            return None
        return series[i]

    # Every lookup below uses the service's OWN clock, because that is how its
    # hours are stamped. Only then are the times moved onto the trail's clock.
    sr, ss = slot(sunrise), slot(sunset)
    day = daily['time'][0]
    offset = true_offset(data['timezone'], day)
    slip = offset - data['utc_offset_seconds']
    tmax = daily['temperature_2m_max'][0]
    # Only the hike's own date, on the trail's clock: two days were asked for.
    day_temps = [v for t, v in zip(times, temps)
                 if v is not None and shift(t, slip)[:10] == day]
    out = {
        'sunrise': shift(sunrise, slip),
        'sunset': shift(sunset, slip),
        'sunrise_f': round(at(sr, temps)) if at(sr, temps) is not None else None,
        'sunrise_code': at(sr, codes),
        # 1 PM, which is where the old page read the day's conditions from
        'apex_f': round(tmax) if tmax is not None else None,
        'apex_code': at(slot(shift(day + 'T13:00', -slip)), codes),
        'low_f': round(min(day_temps)) if day_temps else None,
        'sunset_f': round(at(ss, temps)) if at(ss, temps) is not None else None,
        'sunset_code': at(ss, codes),
        'utc_offset': offset,
        'tz': data['timezone'],
    }
    # A row with no temperature and no code is not worth baking.
    if out['sunrise_f'] is None and out['apex_f'] is None:
        return None
    return out


def share(v):
    return min(1, max(0, v))


def condense_sky(data):
    """The day hour by hour, on the trail's own clock. None if the day is thin.

    The hours are looked up by their stamp and moved by the same `slip` as every
    time in condense(). Taken straight from the array instead, a summer day asked
    for in winter comes out an hour early.
    """
    hourly = data['hourly']
    index = {t[:13]: i for i, t in enumerate(hourly['time'])}
    day = data['daily']['time'][0]
    slip = true_offset(data['timezone'], day) - data['utc_offset_seconds']
    rows = []
    for h in range(24):
        i = index.get(shift(f'{day}T{h:02d}:00', -slip)[:13])
        rows.append(None if i is None or hourly['temperature_2m'][i] is None
                    else {k: v[i] or 0 for k, v in hourly.items() if k != 'time'})
    known = [r for r in rows if r]
    if len(known) < 20:
        return None
    # the first hour or two can fall outside what was asked for: nobody is on a trail then
    rows = [r or known[0] for r in rows]
    sky = {
        'date': day,
        'cloud': [round(min(100, r['cloudcover_low'] * .95 + r['cloudcover_mid'] * .7
                            + r['cloudcover_high'] * .25)) for r in rows],
        'f': [round(r['temperature_2m']) for r in rows],
        'mph': [round(r['windspeed_10m']) for r in rows],
        'mm': [round(r['precipitation'], 1) for r in rows],
        'snow': [round(min(1, r['snowfall'] / .3 + (.6 if r['snow_depth'] > .03 else 0)), 1) for r in rows],
        'fall': [round(min(1, r['snowfall'] / .5), 1) for r in rows],
        'fog': [round(share((r['relativehumidity_2m'] - 74) / 16)
                      * share((r['cloudcover_low'] / 100 - .35) / .5), 2) for r in rows],
    }
    return {k: v for k, v in sky.items() if k not in ('mm', 'snow', 'fall', 'fog') or any(v)}


def on_trail_window(hike):
    """The day's boots-on/boots-off window, in UTC, or None.

    BAKED HERE so the almanac card owes nothing to the GPX. The track is the
    biggest file the hike page loads (some are over 400 KB), and making a small
    weather card wait on it meant that on a slow connection the card arrived
    long after everything around it — which is the whole fault this bake exists
    to fix. The window is two timestamps; there is no reason to download a
    quarter-megabyte of coordinates to learn them.

    A track whose timestamps describe a pace nobody walks yields None, so the
    card shows no clock rather than a wrong one. `recorded_times` is not
    consulted here — the page applies that itself, because a hand-verified
    window must win over anything derived.

    A recording that is missing or damaged is NOT the same as one with no clock.
    It raises, so refresh_windows can leave a good stored window alone.
    """
    gpx = hike.get('gpx_file')
    if not gpx:
        return None
    path = os.path.join(REPO, 'data', 'trails', gpx)
    if not os.path.exists(path):
        raise ValueError(f'{gpx} is missing from data/trails/')
    verdict = _ctc.assess(path)
    if 'error' in verdict or not verdict.get('points'):
        raise ValueError(f'{gpx} cannot be read')
    if verdict.get('verdict') != 'PLAUSIBLE':
        return None
    _, pts = _ctc.read_track(path)
    stamps = sorted(t for _, t in pts if t is not None)
    return {'start': stamps[0].isoformat().replace('+00:00', 'Z'),
            'end': stamps[-1].isoformat().replace('+00:00', 'Z')}


def refresh_windows(cache, hikes):
    """Re-read every hike's walking hours. Returns (changed, unreadable) ids.

    Every row, every run, because nothing in the file says which recording a
    window came from: a GPX swapped for a better one used to keep the old
    recording's hours for good. Reading all of them is quicker than tracking
    which moved, and adds nothing to a file visitors download."""
    changed, unreadable = [], []
    for h in hikes:
        row = cache.get(h.get('trail_id'))
        if not row:
            continue
        try:
            window = on_trail_window(h)
        except ValueError as exc:
            print(f"  ! {h['trail_id']}: {exc}; its walking hours were left as they were")
            unreadable.append(h['trail_id'])
            continue
        if row.get('on_trail') != window:
            row['on_trail'] = window
            changed.append(h['trail_id'])
    return changed, unreadable


def save(cache, skies):
    """In trail_id order, so the files diff cleanly when one hike is re-fetched."""
    def in_order(rows):
        return {k: rows[k] for k in sorted(rows, key=lambda s: int(s.split('_')[1]))}
    write_json(OUT, in_order(cache), newline=True, indent=1)
    write_json(SKIES, in_order(skies), newline=True, separators=(',', ':'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--force', action='store_true',
                    help='ask again for hikes already cached (a failed ask keeps the old row)')
    ap.add_argument('--only', help='comma-separated trail_ids')
    args = ap.parse_args()

    hikes = read_json(HIKES)

    # Always the whole saved file, --force included. --force used to start from
    # nothing, so `--only X --force` wrote a file holding X alone, and a --force
    # with the network down wrote `{}` and exited happily.
    saved = read_json(OUT, missing={})
    # A hike taken out of hikes.json takes its weather with it.
    logged = {h.get('trail_id') for h in hikes}
    cache = {tid: row for tid, row in saved.items() if tid in logged}
    retired = [tid for tid in saved if tid not in logged]
    if retired:
        print(f"  dropping {', '.join(retired)}: no longer in hikes.json")

    skies = {tid: sky for tid, sky in read_json(SKIES, missing={}).items() if tid in logged}

    wanted = set(args.only.split(',')) if args.only else None

    todo = []
    for h in hikes:
        tid = h.get('trail_id')
        if wanted and tid not in wanted:
            continue
        if not h.get('latitude') or not h.get('longitude') or not h.get('date_completed'):
            continue
        # A row for a different day than the hike's is stale, not cached.
        row_good = tid in cache and cache[tid]['sunrise'][:10] == h['date_completed']
        sky_good = not h.get('gpx_file') or skies.get(tid, {}).get('date') == h['date_completed']
        if row_good and sky_good and not args.force:
            continue
        if tid in cache and not row_good:
            print(f"  {tid}: its date is now {h['date_completed']}, asking again")
        todo.append(h)

    if not todo:
        rewound, unreadable = refresh_windows(cache, hikes)
        if retired or rewound:
            save(cache, skies)
        if rewound:
            print(f"  walking hours updated: {', '.join(rewound)}")
        print(f"almanac.json: no weather to fetch ({len(cache)} already cached)")
        return 0 if check_clocks(cache, hikes) and not unreadable else 1

    print(f"Fetching {len(todo)} day{'s' if len(todo) != 1 else ''} from Open-Meteo "
          f"(~{len(todo) * 0.5 / 60:.1f} min)...\n")

    failed = []
    fetched = 0
    for i, h in enumerate(todo, 1):
        tid = h['trail_id']
        row = sky = None
        try:
            day = fetch(h['latitude'], h['longitude'], h['date_completed'])
            row = condense(day)
            sky = condense_sky(day) if row and h.get('gpx_file') else None
        except Exception as exc:
            row = None
            print(f"  {i:3d}/{len(todo)}  {tid}  FAILED  {str(exc)[:60]}")
        if sky:
            skies[tid] = sky
        # A hike asked about only for its sky keeps the row it has: the archive is
        # revised now and then, and a page should not change because of that.
        if row and not args.force and cache.get(tid, {}).get('sunrise', '')[:10] == h['date_completed']:
            row = cache[tid]
        if row:
            # Carried over, then re-read with every other hike's at the end.
            row['on_trail'] = cache.get(tid, {}).get('on_trail')
            cache[tid] = row
            fetched += 1
            if fetched % 10 == 0:
                save(cache, skies)      # a run cut short keeps what it already has
            print(f"  {i:3d}/{len(todo)}  {tid}  {h['date_completed']}  "
                  f"{row['apex_f']}°F  sunrise {row['sunrise'].split('T')[1]}")
        else:
            failed.append(tid)
        time.sleep(0.4)          # polite on a free tier

    rewound, unreadable = refresh_windows(cache, hikes)
    if fetched or retired or rewound:
        save(cache, skies)
        print(f"\nalmanac.json: {len(cache)} days ({os.path.getsize(OUT) / 1024:.0f} KB), "
              f"skies.json: {len(skies)} ({os.path.getsize(SKIES) / 1024:.0f} KB)")
    else:
        print(f"\nalmanac.json: left exactly as it was ({len(cache)} days)")

    if rewound:
        print(f"  walking hours updated: {', '.join(rewound)}")
    kept = [tid for tid in failed if tid in cache]
    absent = [tid for tid in failed if tid not in cache]
    if kept:
        print(f"  FAILED, old row kept: {', '.join(kept)}")
    if absent:
        print(f"  FAILED, no row yet: {', '.join(absent)}  (the page falls back to the live API)")
    skyless = [h['trail_id'] for h in hikes if h.get('gpx_file') and h['trail_id'] not in skies]
    if skyless:
        print(f"  no hourly sky: {', '.join(skyless)}  (their land stands under a clear one)")
    if failed:
        print("  Re-run the same command to retry.")
    clocks_right = check_clocks(cache, hikes)
    return 1 if failed or unreadable or not clocks_right else 0


if __name__ == '__main__':
    sys.exit(main())
