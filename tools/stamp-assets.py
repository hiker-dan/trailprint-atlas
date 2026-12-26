#!/usr/bin/env python3
"""Stamp every local script and stylesheet link with the version it wants.

    python3 tools/stamp-assets.py            set the stamps
    python3 tools/stamp-assets.py --check    change nothing, say what is stale

WHY. GitHub Pages lets a browser keep each file for ten minutes without asking
again. A page is its own script plus shared ones, so just after a push a recent
visitor could be handed the NEW map.js beside the OLD config.js: "cartoTileUrl
is not defined", bare parchment, and in Chrome a refresh gave the same dead
page. With `config.js?v=ab12cd34` a changed file has a new address, so an old
copy can never stand in for it. The stamp is the first 8 characters of the
file's own SHA-1, so an unchanged file keeps its stamp and stays cached.

This is NOT a build step. It edits text inside the HTML in place, the way the
hike wizard edits files; the site runs the same with or without it.

Run it LAST, after every script or style edit and before the commit.
tools/hooks/pre-commit runs `--check --staged` and refuses a stale commit. It
refuses rather than repairs, so nothing enters a commit unseen. Git does not
carry that setting to a new clone; there, once:

    git config core.hooksPath tools/hooks

Left alone on purpose: 404.html (self-contained), mockups/ (workshop), and the
data files (they ride along with scripts that cope with either version).
Standard library only.
"""

import glob
import hashlib
import os
import re
import subprocess
import sys

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP = {"404.html"}
FIX = "python3 tools/stamp-assets.py"

# A <script src> or <link href> into scripts/ or styles/, with or without an
# existing stamp. Preload lines for data/ do not match, and must not: they have
# to ask for exactly the address the fetch does, or the file downloads twice.
LINK = re.compile(
    r"""(<(?:script|link)\b[^>]*?\s(?:src|href)=)(["'])"""
    r"""((?:\./)?(?:scripts|styles)/[^"'?#]+)(?:\?v=\w*)?\2""")


def git(*args):
    return subprocess.run(["git", "-C", REPO_ROOT, *args],
                          capture_output=True, check=True).stdout


def disk_files():
    """The pages and a reader, as they are in the folder."""
    pages = [os.path.basename(p) for p in glob.glob(os.path.join(REPO_ROOT, "*.html"))]

    def read(path):
        with open(os.path.join(REPO_ROOT, path), "rb") as f:
            return f.read()
    return pages, read


def staged_files():
    """The same, as they are about to be COMMITTED. Checking the folder instead
    would pass a commit whose stamped page was never added to it."""
    listed = git("ls-files", "-z").decode("utf-8").split("\0")
    pages = [p for p in listed if p.endswith(".html") and "/" not in p]
    return pages, lambda path: git("show", ":" + path)


def stamped(html, read, problems, page):
    """The page's text with every stamp set, and how many links it holds."""
    count = 0

    def set_one(m):
        nonlocal count
        count += 1
        head, quote, path = m.groups()
        try:
            digest = hashlib.sha1(read(os.path.normpath(path))).hexdigest()[:8]
        except (OSError, subprocess.CalledProcessError):
            problems.append(f"{page} asks for {path}, which does not exist")
            return m.group(0)
        return f"{head}{quote}{path}?v={digest}{quote}"

    return LINK.sub(set_one, html), count


def main():
    args = set(sys.argv[1:])
    if args - {"--check", "--staged"} or args == {"--staged"}:
        sys.exit(__doc__)
    pages, read = staged_files() if "--staged" in args else disk_files()

    problems, stale, links = [], [], 0
    for page in sorted(set(pages) - SKIP):
        before = read(page).decode("utf-8")
        after, count = stamped(before, read, problems, page)
        links += count
        if after == before:
            continue
        stale.append(page)
        if "--check" not in args:
            with open(os.path.join(REPO_ROOT, page), "wb") as f:   # bytes: line endings stay put
                f.write(after.encode("utf-8"))

    for p in problems:
        print(f"  [!!] {p}")
    if "--check" in args:
        if stale:
            print("  Version stamps are out of date in: " + ", ".join(stale))
            print(f"  Run  {FIX}  then add those pages and commit again.")
        elif not problems:
            print(f"  Version stamps are right ({links} links).")
    else:
        print(f"  {links} links stamped, {len(stale)} page(s) changed"
              + (": " + ", ".join(stale) if stale else ""))
    sys.exit(1 if problems or (stale and "--check" in args) else 0)


if __name__ == "__main__":
    main()
