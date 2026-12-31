---
name: rebuild-data
description: Rebuild the Atlas's generated data files (elevations, trails.geojson, almanac, country silhouettes, the land files, The Film's file) in the one order that produces correct output. Use after adding or changing a hike, after replacing a GPX, or whenever a generated file is suspected stale. Also use when asked to "rebuild the data", "re-run the generators", or "regenerate trails/elevations/almanac", "make the land for this hike", "rebuild the film's file", "add or drop a stop in The Film".
---

# Rebuilding the Atlas's derived data

These files are **generated**. None may be hand-edited; all are committed.

| File | Written by | Rebuild when |
|---|---|---|
| `data/ground-elevations.json` | `correct-elevations.py` | a GPX **or a viewpoint** is added or replaced, or a hike gains a `gpx_skip` |
| `data/trails.json` and `data/trails.geojson` | `build-trails.py` | a GPX is added or replaced |
| `data/elevations.json` | `build-trails.py` | (same run) |
| `data/tracks/<trail_id>.json` | `build-trails.py` | (same run) what each hike page draws from |
| `data/almanac.json` | `build-almanac.py` | a hike is added, its GPX is replaced, or its date changes (**moved coordinates need flags, see below**) |
| `data/skies.json` | `build-almanac.py` | (same run) that day's weather hour by hour, for the light on a standing land and the sky in The Film |
| `data/film.json` | `build-film.py` | a hike with a GPX is added, a GPX is replaced, a trip star changes in `config.js`, or Danny edits `data/film-stops.txt` |
| `data/lands/NN.land` | `build-lands.py` | a hike with a GPX is added; a GPX is **replaced**, or a hike gains a `gpx_skip` |
| `data/lands.json` | `build-lands.py`, `check-lands.py` | (same run) which hikes may stand up, and why the others may not |
| `assets/countries.json` | `build-countries.py` | a hike lands in a **new country** |
| `assets/atlas-frame.json` | `build-countries.py` | (same run) |

`data/intro-film.json` is also generated, but by the film pipeline — see "The film" below. It is
not part of a routine rebuild. Do not mix the two up: `film.json` is **The Film**, the page where the whole trail is one line;
`intro-film.json` is the opening film on the home page.

`data/film-stops.txt` is **Danny's own list**, never generated: a hike to add as a stop, one to drop, or another photograph for one.
The tool only reads it. Change it when he asks for a stop by name, then run `build-film.py`.

## A replaced GPX is noticed on its own

Each row in `ground-elevations.json` keeps a short fingerprint of the recording it was measured from.
Swap a GPX, or add a `gpx_skip` to a hike, and the plain command asks for that trail's heights again.
`build-almanac.py` re-reads every hike's walking hours on every run, and asks for the weather again
when a hike's date has changed. `build-lands.py` takes the STANDING tab off that hike at once and makes its land
again, and `build-film.py` draws its skyline again and asks again what grows there. The one thing none of them can see is a moved position on the record:
`--only tta_NN --force`, on the first two tools for a viewpoint, on the almanac for a trailhead.

If the hike is a summit, copy the new `high_ft` into `summit_elevation` afterwards. No tool does.

## The order is load-bearing

Run these **in this order**, from the repo root. The first four are stdlib-only Python; the last two
share a private one, which builds itself the first time.

```
python3 tools/correct-elevations.py     # 1. ask USGS what the ground truly is
python3 tools/build-trails.py           # 2. GPX -> trails.json/.geojson + elevations.json + tracks/
python3 tools/build-almanac.py          # 3. one Open-Meteo call per new hike
python3 tools/build-countries.py        # 4. no-op unless a new country appeared
python3 tools/build-film.py             # 5. under a minute a new hike; reads what 2 and 3 wrote
python3 tools/build-lands.py            # 6. no-op unless a hike is owed a land; about 2 minutes each, 9 at worst
```

**Why 1 must precede 2:** a GPX's coordinates are accurate, but its `<ele>` is GPS altitude and
reads 15–130 ft high. `correct-elevations.py` asks USGS 3DEP what the ground actually is and
writes `ground-elevations.json`; `build-trails.py` then *prefers* that file when writing the
profiles. Run them the other way round and the build succeeds, says nothing alarming, and ships
raw GPS altitude into `elevations.json` — which is what the home page's True Ascents and the hike
page's acetate both read. `build-trails.py` names any trail still riding on raw GPS altitude in
its output; read that list, don't skip past it.

**Step 3 is independent** of 1 and 2. It reads the GPX files themselves for the walking hours,
never the elevations. (No page reads a GPX: the hours are baked here, and again in each track file
for a hike this step has not seen yet.) Order it last
only for tidiness.

**Run `build-countries.py` every time — it guards itself.** It is tempting to run it only when
you know a hike landed somewhere new, but that puts a judgement call in a human's hands that the
script already makes correctly and for free. It reads `hikes.json`, works out the set of
countries actually walked, compares that against `assets/countries.json` and the shared map, and **only touches the
network if something is genuinely missing**. When nothing is, it prints "Every country already
has a silhouette" and exits. Cost of a needless run: reading two small local files.

So it belongs in the standard sequence, not in a footnote a future session has to remember to
read. The failure it prevents is quiet — a hike in a new country with no silhouette to sit on.

```
python3 tools/build-countries.py          # self-guarding; safe to run always
python3 tools/build-countries.py --force  # re-fetch and rebuild every country
```

The US is deliberately excluded from the silhouettes (it is drawn state by state from
`assets/blank-us-map.svg`), but it *is* included in the atlas frame, because a dot in California
has to land on something.

**Step 5 follows 2 and 3** because it reads the heights, the walking hours and the weather. It makes only what is owed, prints
every stop with the reason for it, and ends with what is still owed. Run too early, it says which tool to run first. A hike with
no skyline yet is simply not in The Film, so nothing here holds a hike up either.

**Step 6 comes last.** The recipe reads the GPX itself, but the check it ends with stands each new land up on the real
hike page, beside what steps 1 to 3 wrote. If one of those is missing it names the tool to run and leaves the hike flat.

## The land

The plain command is all it needs. It makes the land of every hike that has none, or whose GPX was replaced or gained a
`gpx_skip`, checks each one, and only then lets the hike page show its STANDING tab, through `data/lands.json`. A hike whose
land is owed or failed is the flat page, with no tab, so nothing here ever holds a hike up. What each of its sentences
means is in the new-hike skill, step 5.

`python3 tools/check-lands.py` alone looks at all of them again, in about a minute. Run it after changing the recipe or how
the land is drawn, then read `git diff data/lands.json`: a hike that fails loses its tab. `tta_87` is always printed as KNOWN
and is not a failure.

Traps already paid for, in full in `tools/land/README.md`:

- Read a trail only through `track()` in `tools/land/common.py`. Any other reader joins pauses into false straight trails.
- Never send the height server many requests at once: eight are refused, three or four pass, the tool sends one.
- A trail walked twice takes its rock from the walk that already has a land, so remaking one never moves the others.
- A rock's age may only be borrowed from an entry with the same name.
- Alaska, and frames wider than 1,500 m, use the USGS picture tiles, not NAIP. Canada has its own sources (`ca.py`).
- Outside the United States and Canada there is no recipe. The tool says so; do not guess one.
- Do not loosen the versions pinned in `tools/land/env.py`: an older Pillow packs visibly different photos.
- If a service is down, the run says what is owed and exits 1. Run it again later; what arrived is kept.

## Flags

- `correct-elevations.py` — incremental by default (only queries trails it hasn't seen, or whose recording changed).
  `--force` re-queries everything; `--only tta_34` (comma-separated) targets specific trails.
  Falls back to the global `mapzen` model outside US 3DEP coverage.
- `build-almanac.py` — same shape: incremental, `--force`, `--only tta_123`. Every run ends by
  checking each hike's clock against its own date and names any that are wrong. Open-Meteo applies
  the offset of the day you *ask*, so never store its `utc_offset_seconds` as it comes.
- `build-trails.py` — takes no arguments; always rebuilds all its outputs, and leaves a track file alone when nothing in it changed.
- `build-lands.py` — makes what is owed; `--only tta_NN` makes one again from the downloads already here, and adding
  `--force` asks the map services afresh. A replaced GPX needs neither. `check-lands.py` takes `--only` too.
- `build-film.py` — makes what is owed; `--only tta_NN` draws one again; `--check` says whether the file is up to date and
  writes nothing. The stops are worked out afresh on every run, so none is ever set by hand in the file.
- `build-countries.py` — `--force`, and `--wide`. The first hike in a new country redraws the home
  page's small shared map too, re-centred and smaller, so **look at the home page after one**. It stops
  and says so when the walked countries span more than half the globe: how that should look is Danny's
  choice, and `--wide` draws it anyway.

No flag can lose a row: the old file is always loaded first, a failed request keeps what was there,
and `--force` means "ask again". Any failure exits 1. A file that exists but cannot be read stops
the run. All of that lives in `tools/safe_files.py`; use it for any new generated file.

`correct-elevations.py` and `build-almanac.py` both use `curl` rather than urllib, because the
system Python on macOS has no usable certificate bundle. That is deliberate — don't "fix" it.

## After the run

1. `build-trails.py` warns if `hikes.json` and `data/trails/` disagree. Read the warning.
2. `git status` should show only the generated files above. If a source file changed, something
   went wrong.
3. `git diff --stat` on the generated files — a rebuild that touches every trail when you added
   one hike means an input changed underneath you.

## The film

`data/intro-film.json` records the handful of facts true of the *baked video* that can never be
re-derived from today's data — the zoom ramp the flight was cut with, the ground its last frame
shows, and the trail ids it actually draws. It is rewritten by `tools/render-intro.py`, and a
**full** bake writes it while a partial one (`--from`/`--to`) deliberately does not.

Do not rebuild it as part of a data refresh. Re-render only after a change to the flight itself
or to `atlasEnd`, and read the `data/intro-film.json` row in CLAUDE.md first — a new hike inside
the flight's gate, or one that widens the Atlas bounds, breaks the film in two ways that are
silent at build time.

## Never

- Hand-edit any file in the table above. Change the source (`hikes.json`, a GPX, `film-stops.txt`) and rebuild.
- Run `build-trails.py` before `correct-elevations.py`.
- Commit a rebuild without checking `git diff --stat` first.
