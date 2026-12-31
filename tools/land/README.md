# The land recipe

One hike in, one file out: `data/lands/NN.land`, about 0.3 MB. It holds the real ground of that day, for the hike
page to stand up. Nothing is ever set by hand for any hike. Two commands, run from the project folder:

```
python3 tools/build-lands.py      # makes the land of every hike that is owed one, and checks what it made
python3 tools/check-lands.py      # opens every land in a real browser and measures it
```

A hike is owed a land when it has a trail and no land, or when its GPX was replaced since. The first command notices both.

The first run builds a private Python in `tools/.land-venv` (about a minute). Downloads and the checker's photographs
go to `tools/land/.work/`. Git ignores both, and both can be deleted at any time.

## The steps

| File | What it does |
|---|---|
| `frame.py` | Chooses the piece of country: a 2:1 rectangle, turned so the trail faces the viewer, scored on how much of the trail can be seen, how the ground tilts and how tightly it fits. |
| `hi.py` | Downloads the ground, gently: `h` heights (USGS 3DEP), `n` aerial photo (USGS NAIP), `c` tree heights (Meta/WRI), `w` land cover (ESA WorldCover), `o` roads, water and names (OpenStreetMap), `g` rock kind, name and age (Macrostrat). |
| `ca.py` | Heights and photo for Canada (NRCan, Sentinel-2). Nowhere else has a recipe yet, and `build-lands.py` says so. |
| `geo.py` | Works out which rock the trail stands on from what Macrostrat answered. |
| `pack.py` | Packs it all into the `.land` file. |
| `common.py` | The paths, the trail reader and the frame, shared by all of them. |
| `env.py` | The private Python, with its versions pinned. |

## Who may stand up: data/lands.json

The hike page shows its STANDING tab for the hikes under `stands` and for no others, so a hike whose land is late, bad or
impossible is simply the flat page. Each hike there carries `fingerprint()` of the GPX its land was made from.

| What happened | What the file says | What `build-lands.py` does next time |
|---|---|---|
| Made and passed the check | `stands` | nothing |
| Made, but failed the check | `flat`, with the reason in words | checks it again, in case it was put right |
| Made, but the check never finished | `flat`, "nobody has checked it yet" | checks it |
| The GPX was replaced, or gained a `gpx_skip` | `flat`, from the moment the run starts | makes it again, from fresh downloads |
| A download did not arrive | nothing, or what it said before | asks for what is missing |
| Outside the United States and Canada | nothing | says there is no recipe |

Only `note()` in `common.py` writes it. `pack.py` strikes a hike off just before it writes the land, so a land nobody has
looked at can never stand, not even after a crash.

## What is in a .land file

`LAND`, the length of the header, the header (JSON, gzipped), then four parts whose lengths are in `n`: heights (a wavelet,
gzipped), the photo (AVIF), tree heights over water (AVIF), land cover (WebP). Header fields that are easy to get wrong:

- `t`: the trail, as steps from point to point, in 1/16384 of the frame.
- `b`: **where a new piece of trail begins**, counted in points. It is there only when the recorder was paused. Whatever draws
  the trail must not join a piece to the one before it, must count no distance across the gap, and must not smooth across it.
  `scripts/land-unpack.js` turns it into `runs`, a list of `[first, last]` pieces, and the page draws them one at a time.
  Eleven of the first lands were packed before this existed. On December 29, 2026 their trails were written again by
  `walk()` in `pack.py`, and nothing else in those files was touched.
- `g`: the rock. `cut`: 1 when the finest level of height was left out, because a small walk has no finer survey than that.

## Traps already paid for

- **Read a trail only through `track()` in `common.py`**, which goes through `tools/gpx_track.py`. The recipe once had its own
  reader. It joined pauses into ruler-straight trails, one of them 958 m long, and walked up a cliff that `gpx_skip` leaves out.
- **The frame and the downloads belong to one recording.** The frame carries its fingerprint, and `build-lands.py` throws
  them away when the GPX is another one. `--force` is only for asking the map services afresh.
- **The height server refuses eight requests at once.** `build-lands.py` sends it one at a time. Use no more than three or four.
- **A trail walked twice takes its rock from the walk that already has a land**, or one trail stands on two rocks. `pack.py`
  reads it out of that file, whether that walk came before or after, and the checker compares them. So remaking one walk
  never moves the others.
- **A rock's age may only be borrowed from an entry with the same name.**
- **Alaska, and frames wider than 1,500 m, use the USGS picture tiles** instead of NAIP.
- **A server that is down must never look like empty ground.** A lost tree file, photo tile or rock answer is asked for again
  and never saved as "none", so it cannot become a land with no trees or a black square in the photo.
- **Keep the versions pinned in `env.py`.** An older Pillow packs a visibly different photo. With these, the first 113 lands
  come out the same bit for bit.
- **OpenStreetMap lists the same roads in a different order from day to day**, so two honest builds can differ in `r` alone.

## The checker

It asks the page that draws the land, not the recipe: it opens each hike page, stands the land up, and measures it. Is the whole
trail on the ground, how much of it can be seen from the opening view, do its heights agree with `data/elevations.json`, does the
trail fall on the flat map's own line when it lies down, is the window full of map on the way, did anything fail, and do two walks
of one trail share a rock. The limits are the worst of the 113 lands approved in December 2026, with a little room.

Its answer goes into `data/lands.json`, so a full run can take the STANDING tab off a hike that had it. It tells the page that
everything it opens may stand, or it could never look at a new one. It judges against `data/tracks/`, `data/elevations.json`
and `data/almanac.json`, and names the tool to run first when one of those is not ready for a hike.
