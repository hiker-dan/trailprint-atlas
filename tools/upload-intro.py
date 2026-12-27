#!/usr/bin/env python3
"""Publish the opening film (or another video), and point the page at it.

WHERE THE VIDEOS LIVE. In their own small public GitHub project,
https://github.com/hiker-dan/trailprint-film, served by GitHub Pages at
https://hiker-dan.github.io/trailprint-film/<video>/<date>/<width>.mp4. Its README
is the guide: what is there, the rules, how to add another. Cloudinary makes the
files and keeps a backup copy, and the page only asks it if GitHub fails.

Two reasons they are not in this project: git keeps every old cut for ever, and
the 1920 film is 9 MB per first visit, which would spend the Cloudinary allowance
the photographs need. renders/ stays git-ignored for the first of those.

    python3 tools/upload-intro.py              # publish the film that
                                               # tools/render-intro.py last baked
    python3 tools/upload-intro.py --dry-run    # say what that would do, do nothing
    python3 tools/upload-intro.py --check      # is every address serving?
    python3 tools/upload-intro.py --name flyover --file x.mp4
                                               # publish some OTHER video

What publishing does, in order, stopping at the first thing that goes wrong:

  1. refuses unless the master is the very file data/intro-film.json was written
     for. The record and the video describe one flight; the wrong pair draws the
     trails in the wrong place, and nothing on the page would say so.
  2. sends the master to Cloudinary under a NEW name for this cut, so the backup
     the live page is using today is never overwritten.
  3. has Cloudinary make the three h.264 widths, and brings them down once.
  4. adds them to trailprint-film in a NEW dated folder, and pushes it.
  5. waits until GitHub is really serving all three.
  6. rewrites INTRO_CUT and INTRO_BACKUP in scripts/intro-film.js.

It never saves anything in THIS project. That is left for after the film has been
watched: the page and data/intro-film.json must be committed TOGETHER.

The addresses are read out of scripts/intro-film.js, never kept here as well.

Needs tools/cloudinary-credentials.json (git-ignored; copy the .example file) and
a git that can push to the film project (`gh auth login`). Stdlib only.
"""
import argparse
import hashlib
import json
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CLOUD_NAME = "dgdniwosl"
CREDS_FILE = ROOT / "tools" / "cloudinary-credentials.json"
PAGE = ROOT / "scripts" / "intro-film.js"
RECORD_FILE = ROOT / "data" / "intro-film.json"
RENDERS = ROOT / "renders"

# The film project's own folder sits beside this one, and is fetched if missing.
FILM_REPO = "https://github.com/hiker-dan/trailprint-film.git"
FILM_DIR = ROOT.parent / "trailprint-film"

# The Media Library folder is cosmetic: it is how the assets are organised for a
# human, and it is NOT part of the delivery address.
ASSET_FOLDER = "trailprint-atlas/intro"

GITHUB_FILE_LIMIT = 100_000_000      # GitHub refuses a bigger file
CLOUDINARY_VIDEO_LIMIT = 104_857_600  # and so does Cloudinary's free plan
SITE_WARNING = 700_000_000           # GitHub Pages stops at 1 GB


# ---------------------------------------------------------------------------
# the page's own four lines
# ---------------------------------------------------------------------------
def page_settings():
    text = PAGE.read_text(encoding="utf-8")

    def one(name, pattern):
        found = re.findall(rf"^const {name} = {pattern};$", text, re.M)
        if len(found) != 1:
            sys.exit(f"STOPPED: expected one `const {name}` line in {PAGE.relative_to(ROOT)}, "
                     f"found {len(found)}.")
        return found[0]
    return {
        "home": one("FILM_HOME", r"'([^']+)'"),
        "cut": one("INTRO_CUT", r"'([^']+)'"),
        "backup": one("INTRO_BACKUP", r"'([^']+)'"),
        "widths": [int(w) for w in one("INTRO_WIDTHS", r"\[([\d, ]+)\]").split(",")],
    }


def point_page_at(cut, backup):
    text = PAGE.read_text(encoding="utf-8")
    for name, value in (("INTRO_CUT", cut), ("INTRO_BACKUP", backup)):
        text = re.sub(rf"^const {name} = '[^']+';$", f"const {name} = '{value}';", text, flags=re.M)
    PAGE.write_text(text, encoding="utf-8")


def home_url(home, name, cut, width):
    return f"{home}{name}/{cut}/{width}.mp4"


def backup_url(public_id, width):
    """h.264, pinned — NOT f_auto:video. f_auto sends VP9 to Chrome and Firefox,
    and Apple Silicon has no VP9 decoder, so the film juddered on every Mac
    outside Safari. The long version is in scripts/intro-film.js.

    q_auto picks the bitrate from the content. A hardware encode at 3.9 to 6.8 MB
    was compared by eye against its 9.4 MB in December 2026, and the hillsides
    went visibly soft. c_limit never upscales."""
    return (f"https://res.cloudinary.com/{CLOUD_NAME}/video/upload/"
            f"f_mp4,vc_h264,q_auto,w_{width},c_limit/{public_id}.mp4")


# ---------------------------------------------------------------------------
# small helpers
# ---------------------------------------------------------------------------
def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def head(url, max_time=60):
    """(status, bytes) without downloading the film. A query keeps GitHub's CDN
    from answering with a 'not found' it remembered from a minute ago."""
    r = subprocess.run(["curl", "-s", "-I", "-L", "--max-time", str(max_time), url],
                       capture_output=True, text=True)
    status, length = "no answer", 0
    for line in r.stdout.splitlines():
        if line.startswith("HTTP/"):
            status, length = line.split()[1], 0
        elif line.lower().startswith("content-length:"):
            length = int(line.split(":", 1)[1].strip() or 0)
    return status, length


def git(*args, quiet=False):
    r = subprocess.run(["git", "-C", str(FILM_DIR), *args], capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"STOPPED: git {' '.join(args)} failed in {FILM_DIR.name}:\n{r.stderr.strip()}")
    return r.stdout.strip()


def load_creds():
    if not CREDS_FILE.exists():
        sys.exit(f"No credentials at {CREDS_FILE.relative_to(ROOT)} — copy the .example file.")
    return json.loads(CREDS_FILE.read_text())


# ---------------------------------------------------------------------------
# the steps
# ---------------------------------------------------------------------------
def recorded_master(file_arg, dry=False):
    """The film data/intro-film.json was written for, or stop."""
    if not RECORD_FILE.exists():
        sys.exit("STOPPED: data/intro-film.json is missing. Bake the film first: "
                 "python3 tools/render-intro.py --quality ship")
    master = json.loads(RECORD_FILE.read_text()).get("master")
    if not master:
        sys.exit("STOPPED: data/intro-film.json does not say which file it was written for. "
                 "That is the July 2026 film, which is already published.\n"
                 "To publish a new one, bake it first: python3 tools/render-intro.py --quality ship")
    src = Path(file_arg) if file_arg else RENDERS / master["file"]
    if not src.exists():
        sys.exit(f"STOPPED: no such file: {src}")
    if sha256(src) != master["sha256"]:
        sys.exit(f"STOPPED: {src.name} is not the film data/intro-film.json was written for "
                 f"({master['file']}).\nPublishing it would pair the wrong film with the wrong record.")
    if master["size"][0] < 2560:
        sys.exit(f"STOPPED: {src.name} is only {master['size'][0]} wide, so it is a draft. "
                 "Bake the real one: python3 tools/render-intro.py --quality ship")
    return src


def ready_film_project():
    if not FILM_DIR.exists():
        print(f"Fetching the film project into {FILM_DIR.name}/ beside this one ...")
        subprocess.check_call(["git", "clone", "-q", FILM_REPO, str(FILM_DIR)])
        # A fresh copy signs its saves the way this project does.
        for key in ("user.name", "user.email"):
            r = subprocess.run(["git", "-C", str(ROOT), "config", key], capture_output=True, text=True)
            if r.stdout.strip():
                git("config", key, r.stdout.strip())
    if git("status", "--porcelain"):
        sys.exit(f"STOPPED: {FILM_DIR} has changes nobody has saved. Look at those first.")
    git("pull", "-q", "--ff-only")


def new_cut(name):
    """Today's date, or today's date and a number. Never a folder that exists:
    a published file is never replaced in place."""
    day = time.strftime("%Y-%m-%d")
    cut, n = day, 2
    while (FILM_DIR / name / cut).exists():
        cut, n = f"{day}-{n}", n + 1
    return cut


def upload(path, public_id, creds):
    """Signed upload of resource_type=video. curl rather than urllib for the same
    reason new-hike.py uses it: macOS system Python has no CA bundle of its own."""
    params = {
        "asset_folder": ASSET_FOLDER,
        "display_name": public_id,
        "overwrite": "false",       # a cut's backup is never replaced either
        "public_id": public_id,
        "timestamp": str(int(time.time())),
    }
    to_sign = "&".join(f"{k}={v}" for k, v in sorted(params.items())) + creds["api_secret"]
    cmd = ["curl", "-s", "--max-time", "1800", "-F", f"file=@{path}",
           "--form-string", f"api_key={creds['api_key']}",
           "--form-string", f"signature={hashlib.sha1(to_sign.encode()).hexdigest()}"]
    for k, v in params.items():
        cmd += ["--form-string", f"{k}={v}"]
    cmd.append(f"https://api.cloudinary.com/v1_1/{CLOUD_NAME}/video/upload")
    print(f"Sending {path.name} ({path.stat().st_size/1e6:.1f} MB) to Cloudinary ...", flush=True)
    r = subprocess.run(cmd, capture_output=True, text=True)
    try:
        res = json.loads(r.stdout)
    except json.JSONDecodeError:
        sys.exit(f"STOPPED: Cloudinary said something unexpected:\n{r.stdout[:400] or r.stderr[:400]}")
    if res.get("public_id") != public_id:
        sys.exit(f"STOPPED: the upload failed: {res.get('error', res)}")
    print(f"  stored as {public_id}  {res.get('width')}x{res.get('height')}  "
          f"{res.get('duration', 0):.2f}s")


def bring_down(public_id, widths, folder):
    """The finished files. The first request for a width is what makes Cloudinary
    build it, so this can take a few minutes, and an answer of 'not yet' is normal."""
    for w in widths:
        out = folder / f"{w}.mp4"
        for attempt in range(20):
            r = subprocess.run(["curl", "-s", "-L", "--max-time", "600", "-o", str(out),
                                "-w", "%{http_code}", backup_url(public_id, w)],
                               capture_output=True, text=True)
            if r.returncode == 0 and r.stdout == "200":
                break
            print(f"  {w}: not ready yet ({r.stdout}), asking again in 15 s ...", flush=True)
            time.sleep(15)
        else:
            sys.exit(f"STOPPED: Cloudinary never delivered the {w} width. Nothing was published.")
        data = out.read_bytes()
        if data[4:8] != b"ftyp" or b"avc1" not in data:
            sys.exit(f"STOPPED: the {w} file is not an h.264 mp4. Nothing was published.")
        if len(data) > GITHUB_FILE_LIMIT:
            sys.exit(f"STOPPED: the {w} file is {len(data)/1e6:.0f} MB and GitHub's limit is 100 MB.")
        print(f"  {w}: {len(data)/1e6:.1f} MB", flush=True)


def publish(folder, name, cut, widths, home):
    dest = FILM_DIR / name / cut
    dest.mkdir(parents=True)
    sizes = {}
    for w in widths:
        data = (folder / f"{w}.mp4").read_bytes()
        (dest / f"{w}.mp4").write_bytes(data)
        sizes[w] = len(data)
    git("add", f"{name}/{cut}")
    git("commit", "-q", "-m", f"{name}: the cut of {cut}")
    print(f"Publishing {name}/{cut} ...", flush=True)
    git("push", "-q", "origin", "HEAD")
    for _ in range(60):
        if all(head(f"{home_url(home, name, cut, w)}?t={int(time.time())}") == ("200", sizes[w])
               for w in widths):
            print("  GitHub is serving all of them.")
            break
        time.sleep(10)
    else:
        sys.exit("STOPPED: pushed, but GitHub was not serving the files after ten minutes. The page "
                 "was left on the old film.\nLook at https://github.com/hiker-dan/trailprint-film/actions")
    total = sum(f.stat().st_size for f in FILM_DIR.rglob("*.mp4"))
    if total > SITE_WARNING:
        print(f"  ! the film project now holds {total/1e6:.0f} MB and GitHub Pages stops at 1 GB. "
              "Its README says what to do.")


def check(s):
    """Every address the page can ask for. HEAD only, so it costs no allowance."""
    ok = True
    for w in s["widths"]:
        sizes = []
        for label, url in (("GitHub", home_url(s["home"], "intro", s["cut"], w)),
                           ("backup", backup_url(s["backup"], w))):
            status, length = head(url)
            ok &= status == "200"
            sizes.append(length)
            print(f"  {w:<5} {label:<7} {status}  {length/1e6:6.2f} MB"
                  f"{'' if status == '200' else '   <- NOT SERVING'}")
        if sizes[0] != sizes[1]:
            ok = False
            print(f"  {w:<5} ! the two copies are not the same file")
    return ok


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--file", help="the master (default: the one data/intro-film.json names)")
    p.add_argument("--name", help="publish some other video, under this short name")
    p.add_argument("--check", action="store_true", help="is every address serving? changes nothing")
    p.add_argument("--dry-run", action="store_true", help="say what would happen, publish nothing")
    a = p.parse_args()
    s = page_settings()

    if a.check:
        sys.exit(0 if check(s) else 1)

    name = a.name or "intro"
    if a.name:
        if a.name == "intro" or not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", a.name):
            sys.exit("STOPPED: --name wants a short lower-case name such as trail-flyover "
                     "(and `intro` is the opening film, which is published without --name).")
        if not a.file:
            sys.exit("STOPPED: say which video with --file.")
        src = Path(a.file)
        if not src.exists():
            sys.exit(f"STOPPED: no such file: {src}")
    else:
        src = recorded_master(a.file)
    if src.stat().st_size > CLOUDINARY_VIDEO_LIMIT:
        sys.exit(f"STOPPED: {src.name} is over Cloudinary's 100 MB limit for a video.")

    if a.dry_run and not FILM_DIR.exists():
        print(f"(the film project is not on this computer yet; it would go in {FILM_DIR.name}/)")
    elif not a.dry_run:
        ready_film_project()
    cut = new_cut(name)
    public_id = f"atlas-intro-film-{cut}" if name == "intro" else f"atlas-video-{name}-{cut}"
    print(f"{src.name}  ->  {home_url(s['home'], name, cut, s['widths'][0])}  (and "
          f"{', '.join(map(str, s['widths'][1:]))})\n  backup on Cloudinary: {public_id}")
    if a.dry_run:
        print("Dry run: nothing was sent and nothing was changed.")
        return

    upload(src, public_id, load_creds())
    with tempfile.TemporaryDirectory() as tmp:
        print("Asking for the finished widths (the first request is the slow one):")
        bring_down(public_id, s["widths"], Path(tmp))
        publish(Path(tmp), name, cut, s["widths"], s["home"])

    if name == "intro":
        point_page_at(cut, public_id)
        print("\nscripts/intro-film.js now asks for this cut. Nothing in this project is saved yet.\n"
              "  1. Watch it through on the home page.\n"
              "  2. python3 tools/stamp-assets.py\n"
              "  3. Commit scripts/intro-film.js, data/intro-film.json and the stamped pages TOGETHER.")
    else:
        print("\nThe page that uses it should ask the first address and fall back to the second:")
        for w in s["widths"]:
            print(f"  {home_url(s['home'], name, cut, w)}\n  {backup_url(public_id, w)}")
    print(f"Then add it to the table in {FILM_DIR.name}/README.md, and commit and push that project.")


if __name__ == "__main__":
    main()
