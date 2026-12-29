"""safe_files.py — how every Atlas tool reads and writes its data files.

WHY THIS EXISTS
---------------
The tools used to write straight over the real file, and to treat a file they
could not read as an empty one. Both are quiet on a good day. On a bad one, a
`build-almanac.py --force` with the internet down replaced 123 days of weather
with `{}` and reported success, and a half-written ground-elevations.json made
build-trails.py ship the old GPS heights without stopping.

Two rules, kept here once so no tool can drift from them:

  1. A MISSING file is a normal first run. An UNREADABLE one is a fault, and
     the tool stops with a plain message. It never carries on as if empty.
  2. A file is written to one side and then swapped into place in a single
     step, so the real file is always either the whole old one or the whole
     new one, whatever happens halfway through.

Stdlib only, so the plain tools can use it too.
"""

import json
import os
import shutil
import sys

_REQUIRED = object()


def read_json(path, missing=_REQUIRED):
    """The parsed file. `missing` is what a file that does not exist yet means;
    leave it out for an input the tool cannot work without."""
    name = os.path.basename(path)
    try:
        with open(path, encoding='utf-8') as fh:
            return json.load(fh)
    except FileNotFoundError:
        if missing is not _REQUIRED:
            return missing
        sys.exit(f"STOPPED: {name} is missing ({path}). Nothing was written.")
    except (OSError, ValueError) as exc:
        sys.exit(f"STOPPED: {name} exists but cannot be read, so it may be damaged "
                 f"({exc}).\nThis run stopped rather than treat it as empty. To put back "
                 f"the last saved copy:\n    git restore {os.path.relpath(path)}")


def write_json(path, data, newline=False, **dump_options):
    """Write `data` beside `path`, then swap it into place in one step."""
    def fill(fh):
        json.dump(data, fh, **dump_options)
        if newline:
            fh.write('\n')
    _swap_in(path, fill, 'w', encoding='utf-8')


def write_bytes(path, data):
    """The same for a file that is not text, such as data/lands/NN.land."""
    _swap_in(path, lambda fh: fh.write(data), 'wb')


def _swap_in(path, fill, mode, **how):
    tmp = f'{path}.tmp'
    try:
        with open(tmp, mode, **how) as fh:
            fill(fh)
            fh.flush()
            os.fsync(fh.fileno())       # on the disk before it becomes the real file
        if os.path.exists(path):
            shutil.copymode(path, tmp)  # a swap must not change who may read it
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):         # only still here if something went wrong
            os.remove(tmp)
