"""env.py — the land recipe's own private Python, built the first time it is needed.

The recipe needs add-ons the rest of tools/ does not (maps, wavelets, AVIF
pictures), so they live in tools/.land-venv and touch nothing else on the
computer. Same idea as tools/render-intro.py. Git ignores the folder; deleting
it only costs the minute it takes to build again.

THE VERSIONS ARE PINNED, unlike the film's. With these, the recipe makes the
first 113 lands again bit for bit, photo included (checked December 2026). With
the Python that ships on a Mac, and the older Pillow it can hold, every height
was the same but every photo came out a little different. They need Python 3.12,
which `uv` fetches by itself without touching the computer's own.
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

VENV = Path(__file__).resolve().parent.parent / ".land-venv"
PYTHON = "3.12"
NEEDS = ["numpy==2.5.5", "scipy==1.18.1", "rasterio==1.5.2", "numba==0.68.1", "pillow==13.0.0",
         "certifi", "playwright"]
# Asked of the finished environment, not of the folder: an install that was cut
# short leaves the folder behind. AVIF is asked by name because the photo in
# every .land file is one, and Pillow has not always carried it.
TEST = ("import numpy, scipy, rasterio, numba, certifi, playwright; from PIL import features; "
        "raise SystemExit(0 if features.check('avif') else 1)")


def _ready(python):
    return subprocess.run([str(python), "-c", TEST], capture_output=True).returncode == 0


def ensure(script):
    """Carry on if this Python has everything; otherwise start `script` again
    inside the private one, building it first if need be."""
    if Path(sys.prefix).resolve() == VENV.resolve():
        return
    python = VENV / "bin" / "python"
    if not python.exists() or not _ready(python):
        uv = shutil.which("uv") or shutil.which("uv", path="/opt/homebrew/bin:/usr/local/bin")
        if not uv:
            sys.exit("STOPPED: the land recipe needs a small helper called uv, which is not on this "
                     "computer. Install it with:\n    brew install uv\nthen run this again.")
        print("Building tools/.land-venv (about a minute, once)...", flush=True)
        subprocess.check_call([uv, "venv", "-q", "--clear", "--python", PYTHON, str(VENV)])
        subprocess.check_call([uv, "pip", "install", "-q", "--python", str(python), *NEEDS])
        if not _ready(python):
            sys.exit("STOPPED: tools/.land-venv was built but still does not work. "
                     "Delete that folder and run this again.")
    os.execv(str(python), [str(python), str(Path(script).resolve()), *sys.argv[1:]])
