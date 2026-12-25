#!/usr/bin/env python3
"""
Ask Cloudinary which photographs have people in them.

WHY THIS EXISTS. The geography star is evidence of what a kind of country looks
like, so it must be a picture of the COUNTRY and not of the company — a group
portrait filed under "Desert" was the single worst thing the old Specimen Drawer
did. mockups/geography-star-picker.html therefore hides any frame with a face in
it, and this is what tells it which those are.

WHY THE ADMIN API AND NOT A URL TRICK. The obvious cheap test — ask the CDN for
`c_crop,g_faces` and see whether it errors — does not work: Cloudinary falls back
silently and returns 200 for a photograph with no face in it at all (measured on
three known cases). The Admin API's `faces=true` genuinely reports coordinates,
and returns `[]` when there is nobody there.

It is INCREMENTAL and writes a cache, because the Admin API is rate limited
(500/hour on the free tier) and the Atlas holds 403 photographs across its ten
geographies. A second run costs nothing; only new public IDs are fetched.

    python3 tools/scan-faces.py            # scan what isn't cached yet
    python3 tools/scan-faces.py --force    # re-scan everything
    python3 tools/scan-faces.py --only Desert
"""

import argparse
import json
import os
import subprocess
import sys
import time

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HIKES_PATH = os.path.join(REPO_ROOT, "data", "hikes.json")
CREDS_PATH = os.path.join(REPO_ROOT, "tools", "cloudinary-credentials.json")
CACHE_PATH = os.path.join(REPO_ROOT, "mockups", "face-scan.json")
CLOUD_NAME = "dgdniwosl"          # the cloud lives in config.js, not the credentials file


def load_creds():
    try:
        c = json.load(open(CREDS_PATH, encoding="utf-8"))
        return c["api_key"], c["api_secret"]
    except (OSError, KeyError):
        sys.exit(f"Need {CREDS_PATH} with api_key + api_secret (copy the .example file).")


def faces_for(public_id, key, secret):
    """[] for nobody, a list of boxes for a photograph with people in it,
    or None if the request itself failed (so it is retried next run)."""
    url = (f"https://{key}:{secret}@api.cloudinary.com/v1_1/{CLOUD_NAME}"
           f"/resources/image/upload/{public_id}?faces=true")
    # curl, not urllib: the system Python on macOS has no usable certificate
    # bundle — correct-elevations.py and build-almanac.py made the same call.
    out = subprocess.run(["curl", "-s", url], capture_output=True, text=True).stdout
    try:
        data = json.loads(out)
    except ValueError:
        return None
    if "error" in data:
        return None
    return data.get("faces") or []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="re-scan photographs already cached")
    ap.add_argument("--only", help="one geography, e.g. Desert")
    args = ap.parse_args()

    key, secret = load_creds()
    hikes = json.load(open(HIKES_PATH, encoding="utf-8"))

    cache = {}
    if os.path.exists(CACHE_PATH) and not args.force:
        cache = json.load(open(CACHE_PATH, encoding="utf-8"))

    wanted = []
    for h in hikes:
        if args.only and h.get("primary_geography") != args.only:
            continue
        for pid in (h.get("images") or []):
            if pid not in cache:
                wanted.append(pid)

    if not wanted:
        print(f"Nothing to scan — {len(cache)} photographs already cached.")
        return

    print(f"Scanning {len(wanted)} photographs "
          f"({len(cache)} already cached) …\n")
    failed = []
    for i, pid in enumerate(wanted, 1):
        faces = faces_for(pid, key, secret)
        if faces is None:
            failed.append(pid)
        else:
            cache[pid] = len(faces)
        if i % 25 == 0 or i == len(wanted):
            print(f"  {i}/{len(wanted)}")
            # written as we go, so an interrupted run keeps what it got
            with open(CACHE_PATH, "w", encoding="utf-8") as fh:
                json.dump(cache, fh, indent=0, sort_keys=True)
        time.sleep(0.06)          # gentle on the rate limit

    with open(CACHE_PATH, "w", encoding="utf-8") as fh:
        json.dump(cache, fh, indent=0, sort_keys=True)

    people = sum(1 for v in cache.values() if v)
    print(f"\n{len(cache)} photographs known · {people} with people in them · "
          f"{len(cache) - people} pure landscape")
    print(f"written to {os.path.relpath(CACHE_PATH, REPO_ROOT)}")
    if failed:
        print(f"\n{len(failed)} could not be read (they'll be retried next run):")
        for pid in failed[:10]:
            print(f"  {pid}")


if __name__ == "__main__":
    main()
