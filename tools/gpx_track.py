"""gpx_track.py — how every Atlas tool reads the line in a GPX.

One reader, so the map line, the elevation chart and the miles can never be
worked out from different versions of the same walk. Two rules live here:

  1. A PAUSE IS NOT A WALK. Each <trkseg> comes back as its own list. Joining
     them drew a ruler-straight stroke across ground nobody recorded.
  2. A BAD FIX IS LEFT OUT, NEVER EDITED. The GPX is the archive and is not
     touched. Where a phone lost the sky and guessed, the hike's record carries
     `gpx_skip`: a list of [first, last] UTC times whose points are ignored. It
     goes by time so that it falls silent by itself if the recording is ever
     replaced. Only Danny can say he was not there, so it is added by hand.

Stdlib only, like the rest of tools/.
"""
import hashlib
import json
import xml.etree.ElementTree as ET

NS = "{http://www.topografix.com/GPX/1/1}"


def segments(path, hike=None):
    """[[(lat, lon, GPS altitude in metres or None), ...], ...] as recorded.
    Pieces too short to be a line are dropped."""
    skip = (hike or {}).get("gpx_skip") or []
    out = []
    for seg in ET.parse(path).getroot().iter(f"{NS}trkseg"):
        points = []
        for p in seg.iter(f"{NS}trkpt"):
            when = (p.findtext(f"{NS}time") or "")[:19]      # to the second, always UTC
            if when and any(a[:19] <= when <= b[:19] for a, b in skip):
                continue
            ele = p.findtext(f"{NS}ele")
            points.append((float(p.get("lat")), float(p.get("lon")),
                           float(ele) if ele else None))
        if len(points) >= 2:
            out.append(points)
    return out


def fingerprint(path, hike=None):
    """A short name for exactly this recording as the Atlas reads it, so a
    swapped GPX, or a newly skipped stretch, is noticed."""
    with open(path, "rb") as fh:
        h = hashlib.sha256(fh.read())
    skip = (hike or {}).get("gpx_skip")
    if skip:
        h.update(json.dumps(skip).encode())
    return h.hexdigest()[:12]
