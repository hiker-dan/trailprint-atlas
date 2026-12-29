#!/usr/bin/env python3
"""build-lands.py — makes the land that stands up on a hike page: data/lands/NN.land.

One hike in, one file out, about 0.3 MB, and nothing is ever set by hand. A plain
run makes a land for every hike that has a trail and no land yet, so it is safe to
run always; when nothing is missing it says so and touches nothing.

    python3 tools/build-lands.py                      # whatever is missing
    python3 tools/build-lands.py --only tta_60        # these again (commas between them)
    python3 tools/build-lands.py --only tta_60 --force   # and download their ground afresh

About two minutes a hike, nine at worst, nearly all of it waiting for downloads.
AFTER A GPX IS REPLACED USE --force: the piece of country was chosen for the old line.
Then run tools/check-lands.py on the same hikes.

A land already made is never lost: the new file is swapped in whole at the very end,
and a server that does not answer leaves the old one where it is. Any failure exits 1.
Works for the United States and Canada only; a hike anywhere else is named and skipped.

The recipe itself is in tools/land/, and its README explains every part.
"""
import argparse
import glob
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "land"))
import env  # noqa: E402

env.ensure(__file__)
from common import COVERED, CA, HK, IDS, LANDS, RAW  # noqa: E402

NEEDED = ("h.tif", "n.png", "c.npy", "w.npy", "o.json", "g.json")   # what pack.py packs
ROUNDS = 3                                                          # these servers have bad minutes


def start(script, *args):
    return subprocess.Popen([sys.executable, os.path.join(HERE, "land", script), *args])


def missing(hike):
    return [x for x in NEEDED if not os.path.exists(f"{RAW}{hike}_{x}")]


def download(ids):
    """Six kinds of ground from six different places, so all at once; but only ever
    one request at a time to each, because the height server turns away a crowd."""
    for n in range(ROUNDS):
        owed = [i for i in ids if missing(i)]
        if not owed:
            return
        if n:
            print(f"\nAsking again for {', '.join(owed)}...", flush=True)
            time.sleep(20)
        jobs = [start("hi.py", what, ",".join(owed)) for what in "hncwog"]
        canada = [i for i in owed if CA(i)]
        if canada:
            jobs.append(start("ca.py", ",".join(canada)))
        for job in jobs:
            job.wait()


def main():
    ap = argparse.ArgumentParser(description="Make the land for each hike that has none yet.")
    ap.add_argument("--only", help="these hikes, made again: tta_60 or tta_60,tta_67")
    ap.add_argument("--force", action="store_true", help="with --only: download the ground afresh")
    args = ap.parse_args()
    if args.force and not args.only:
        ap.error("--force needs --only, because downloading the ground of every hike takes hours")

    if args.only:
        ids = [i.strip() for i in args.only.split(",") if i.strip()]
        wrong = [i for i in ids if i not in IDS]
        if wrong:
            sys.exit(f"STOPPED: no trail to stand on for {', '.join(wrong)}. Nothing was written.")
        ids.sort(key=IDS.index)     # the first walk of a trail before the next: they share its rock
    else:
        ids = [i for i in IDS if not os.path.exists(f"{LANDS}{i[4:]}.land")]

    abroad = [i for i in ids if HK[i]["country"] not in COVERED]
    for i in abroad:
        print(f"{i} {HK[i]['trail_name']}: no recipe yet for {HK[i]['country']}, so it has no land.")
    ids = [i for i in ids if i not in abroad]
    if not ids:
        print("Nothing to make: every hike the recipe covers has its land.")
        return 0

    if args.force:
        for i in ids:
            for old in glob.glob(f"{RAW}{i}_*"):
                os.remove(old)

    began = time.time()
    if start("frame.py", ",".join(ids)).wait():
        sys.exit("STOPPED: could not choose the piece of country (see above). No land was changed.")
    download(ids)
    owed = {i: missing(i) for i in ids if missing(i)}
    ready = [i for i in ids if i not in owed]
    failed = bool(ready) and start("pack.py", ",".join(ready)).wait() != 0

    print(f"\n{len(ready)} of {len(ids)} hikes packed in {round((time.time() - began) / 60, 1)} minutes.")
    for i, what in owed.items():
        print(f"NOT MADE: {i} {HK[i]['trail_name']}, still waiting for {', '.join(what)}. "
              "Run this again later; what did arrive is kept.")
    if ready and not failed:
        print(f"Now check them: python3 tools/check-lands.py --only {','.join(ready)}")
    return 1 if owed or failed else 0


if __name__ == "__main__":
    sys.exit(main())
