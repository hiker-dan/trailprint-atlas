#!/usr/bin/env python3
"""build-lands.py — makes the land that stands up on a hike page, and has it checked.

One hike in, one file out (data/lands/NN.land, about 0.3 MB), and nothing is ever
set by hand. A plain run is all that is ever needed: it makes the land of every hike
that has a trail and no land, or whose GPX was replaced since, and then hands each
one to tools/check-lands.py. When nothing is owed it says so and touches nothing.

    python3 tools/build-lands.py                      # whatever is owed
    python3 tools/build-lands.py --only tta_60        # these again (commas between them)
    python3 tools/build-lands.py --only tta_60 --force   # and download their ground afresh

About two minutes a hike, nine at worst, nearly all of it waiting for downloads.
Run it after build-trails.py and build-almanac.py: the check needs what they write.

A HIKE NEVER WAITS FOR ITS LAND. Its page shows the STANDING tab only once
data/lands.json says the land was made from today's GPX and passed the check. Until
then it is the page with two flat maps. So whatever goes wrong here, the hike is
safe: this says in one sentence what is still owed, exits 1, and can be run again.
What did arrive is kept.
Works for the United States and Canada only; a hike anywhere else is named and skipped.

The recipe itself is in tools/land/, and its README explains every part.
"""
import argparse
import glob
import os
import signal
import socket
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "land"))
import env  # noqa: E402

env.ensure(__file__)
from common import (COVERED, CA, HK, IDS, RAW, book, made_from, note,  # noqa: E402
                    recording)
from safe_files import read_json  # noqa: E402

NEEDED = {"frame.json": "the choice of country", "h.tif": "the heights", "n.png": "the aerial photo",
          "c.npy": "the trees", "w.npy": "the land cover", "o.json": "the roads and names",
          "g.json": "the rock"}                                     # what pack.py packs
ROUNDS = 3                                                          # these servers have bad minutes
PATIENCE = 9 * 60       # seconds of downloading per hike; the slowest of the first 113 took nine minutes


def command(script, *args):
    return [sys.executable, os.path.join(HERE, "land", script), *args]


def start(script, *args):
    # in a group of its own, so that stopping it stops the downloads it began as well
    return subprocess.Popen(command(script, *args), start_new_session=True)


def missing(hike):
    return [x for x in NEEDED if not os.path.exists(f"{RAW}{hike}_{x}")]


def called(hike):
    return f"{hike} {HK[hike]['trail_name']}"


def clear(hike):
    for old in glob.glob(f"{RAW}{hike}_*"):
        os.remove(old)


def wait(jobs, until):
    """Let them finish, but not for ever. A download that is cut off leaves nothing behind."""
    try:
        for job in jobs:
            job.wait(timeout=max(0.1, until - time.time()))
    except subprocess.TimeoutExpired:
        print("That took too long, so the downloads were stopped.", flush=True)
    finally:                                    # Ctrl-C as well
        for job in jobs:
            if job.poll() is None:
                os.killpg(job.pid, signal.SIGTERM)
                job.wait()


def download(ids):
    """First each hike's piece of country, then six kinds of ground from six different
    places, so all at once; but only ever one request at a time to each, because the
    height server turns away a crowd."""
    until = time.time() + PATIENCE * len(ids)
    for i in ids:
        wait([start("frame.py", i)], until)
    ids = [i for i in ids if "frame.json" not in missing(i)]
    for n in range(ROUNDS):
        owed = [i for i in ids if missing(i)]
        if not owed or time.time() > until:
            return
        if n:
            print(f"\nAsking again for {', '.join(owed)}...", flush=True)
            time.sleep(20)
        jobs = [start("hi.py", what, ",".join(owed)) for what in "hncwog"]
        canada = [i for i in owed if CA(i)]
        if canada:
            jobs.append(start("ca.py", ",".join(canada)))
        wait(jobs, until)


def offline():
    """Nothing can begin without the height server, so do not spend a minute finding out."""
    try:
        socket.create_connection(("elevation.nationalmap.gov", 443), timeout=10).close()
        return False
    except OSError:
        return True


def main():
    ap = argparse.ArgumentParser(description="Make the land each hike is still owed, and check it.")
    ap.add_argument("--only", help="these hikes, made again: tta_60 or tta_60,tta_67")
    ap.add_argument("--force", action="store_true", help="with --only: download the ground afresh")
    args = ap.parse_args()
    if args.force and not args.only:
        ap.error("--force needs --only, because downloading the ground of every hike takes hours")

    known = book()
    if args.only:
        ids = [i.strip() for i in args.only.split(",") if i.strip()]
        wrong = [i for i in ids if i not in IDS]
        if wrong:
            sys.exit(f"STOPPED: no trail to stand on for {', '.join(wrong)}. Nothing was written.")
        ids.sort(key=IDS.index)
    else:
        ids = [i for i in IDS if made_from(i, known) != recording(i)]

    for i in ids:
        if HK[i]["country"] not in COVERED:
            print(f"{called(i)}: there is no recipe yet for {HK[i]['country']}, "
                  "so its page stays flat, without the STANDING tab.")
    ids = [i for i in ids if HK[i]["country"] in COVERED]

    # The old ground of a replaced GPX must not stand for another minute, whatever happens next.
    for i in ids:
        if i in known["stands"] and known["stands"][i] != recording(i):
            print(f"{called(i)}: its recording was replaced, so its land has to be made again.")
            note(i, known["stands"][i], "its recording was replaced, so its land has to be made again")
        if args.force or read_json(f"{RAW}{i}_frame.json", missing={}).get("gpx") != recording(i):
            clear(i)        # chosen and downloaded for another line, or asked for afresh

    began = time.time()
    if any(missing(i) for i in ids):
        if offline():
            print("The ground cannot be downloaded now: this computer is offline, or the height server is down.")
        else:
            download(ids)
    owed = {i: missing(i) for i in ids if missing(i)}
    ready = [i for i in ids if i not in owed]
    if ready and subprocess.call(command("pack.py", ",".join(ready))):
        for i in ready:
            if made_from(i, book()) != recording(i):
                owed[i] = []
    if ids:
        print(f"\n{len(ids) - len(owed)} of {len(ids)} lands made in "
              f"{round((time.time() - began) / 60, 1)} minutes.", flush=True)

    # The new ones, and every other hike that lies flat: whatever was wrong may have been put right since.
    flat = [i for i, row in book()["flat"].items() if row["gpx"] == recording(i)]
    failed = bool(flat) and subprocess.call(
        [sys.executable, os.path.join(HERE, "check-lands.py"), "--only", ",".join(flat)]) != 0

    for i, what in owed.items():
        if not what:
            why = "it could not be packed (see above)"
        elif "frame.json" in what:
            why = "its ground could not be downloaded"
        else:
            why = f"{', '.join(NEEDED[x] for x in what)} did not arrive"
        after = "The land it had still stands." if i in book()["stands"] else \
                "Its page opens on its two flat maps, without the STANDING tab, until then."
        print(f"STILL OWED: the land of {called(i)}, because {why}. Run this again later. {after}")
    if not ids and not flat:
        print("Nothing to make: every hike the recipe covers has its land.")
    return 1 if owed or failed else 0


if __name__ == "__main__":
    sys.exit(main())
