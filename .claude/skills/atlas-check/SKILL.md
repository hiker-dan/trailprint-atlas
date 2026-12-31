---
name: atlas-check
description: Verify a change to the Atlas in a real browser — console errors across pages, wide-screen width sweeps, clipping assertions, tile-request counts, and the film's WebGL/dropped-frame instrumentation. Use when a change needs checking that Danny cannot see cheaply in one refresh. Also use for "check the pages", "sweep the widths", "any console errors", "measure the film", "count tile requests".
---

# Checking the Atlas in a browser

## First: is this check even wanted?

**Danny reviews visual work himself, in the app's preview pane or Zen, in one refresh.** That is his standing
call (1 Aug 2026) and it is not laziness on our part — it is faster and he is better at it.

Do **not** run this harness to prove a fix he can see. No screenshot of a nudged margin, no
before/after of a colour, no "confirming the button moved."

Run it only for what a human cannot see cheaply:

| Worth checking | Not worth checking |
|---|---|
| Console errors across every page at once | "Does the new panel look right" |
| Horizontal overflow at 6 viewport widths | A spacing or colour tweak |
| An element clipped out of its container | Whether text wrapped nicely |
| Data counts (123 hikes rendered, 0 clipped) | Anything on one page he already has open |
| Tile requests / network payload | |
| Dropped video frames, long animation frames | |

And when you do run it: **once**, then hand over. No exhaustive re-sweeps.

## The server

Every page fetches local `.json` and `.gpx`, which fails from `file://`. Danny looks at
**http://localhost:8765**, the app's `atlas` preview (`preview_start {name: "atlas"}`). Use it for
looking, and leave it running: it is his window too. `sweep.mjs` serves its own copy on a spare
port, so it never gets in his way.

## Two ways to check, in this order

**1. The app's browser pane**, for one page or one question: open the preview, read the console,
look at the page. It can stall CSS fades and page turns, so do not judge an animation there.

**2. The scripted sweep**, for every page at once:

```bash
node .claude/skills/atlas-check/sweep.mjs          # Chrome
node .claude/skills/atlas-check/sweep.mjs --zen    # Danny's own browser, a different engine
```

Nine pages at six widths in about half a minute: console errors and warnings, missing files, and
anything too wide. It names what failed and exits 1. Nothing to install: it drives the Chrome and
Zen already on the Mac, each with a throwaway profile, and needs only Node 22+. Pass page names or
`--widths` to narrow it. It skips the film's video on purpose (9 MB a load, from a free allowance).

What it cannot tell you: smoothness (headless frame timings are meaningless, never report them),
how scrolling FEELS, and anything about Safari or a phone. Scrolling, sticky panels and fixed
shells still go to Danny to try in Zen: which page, which element, what to do.

Two traps that have fooled a review here. Pages in background tabs pause their animations, so a
crew book can look shut when it is not. And a test tool may switch off the browser's Back freeze or
its cache: test Back with the freeze ON, and anything about caching with the cache ON.

**Playwright** is there for what the sweep cannot do: clicking, typing and waiting through a real
sequence of steps. It lives in the main checkout at `tools/.render-venv/bin/python` (git-ignored, so
a worktree or a fresh clone does not have it; `tools/render-intro.py` builds it on first run). Launch
with `channel="chrome"` to drive the Chrome on the Mac, and block both of the film's
homes (`**/trailprint-film/**`, and `**/video/**` on `res.cloudinary.com`) when a test opens the home page. The sweep itself does not need it.

## The page inventory

A full console sweep means all of these, not just the one that changed:

```
/index.html                          the volume + the film
/map.html                            the land        (?state=CA, ?country=Canada, ?trip=<tag>)
/film.html                           The Film        (?day=tta_47 walks into that day and waits)
/hike.html?id=tta_47                 the day
/trip.html?tag=<trip_tag>            the chapter
/echoes.html                         the present tense
/crew.html                           the muster roll (?open=Will%20R.)
/crew-member.html?name=Will%20R.     the service record
/credits.html                        the overlook
/404.html                            self-contained by design
```

Assert **zero** `error` and zero `warn` messages. The Atlas ran clean on 5 Aug 2026 — a warning
is a regression, not background noise.

## The width sweep

Desktop-first, so sweep **1280 / 1600 / 1920 / 2560 / 3440 / 3840**. Mobile widths are out of
scope by decision; do not add them.

The assertion, at every width and on every page:

```js
document.documentElement.scrollWidth <= document.documentElement.clientWidth
```

A failure means something exceeded its box and a horizontal scrollbar appeared. The usual
culprit in this codebase is **a padded element given `width: 100%`** — there is no global
`box-sizing: border-box` here, so the padding is added *outside* the declared width. `flex`
already fills its container; that is the fix, not a width.

Also watch for clipping, which does not trip the overflow assertion:

```js
// an element wider or taller than the box that is supposed to hold it
const r = el.getBoundingClientRect(), p = el.parentElement.getBoundingClientRect();
r.right > p.right + 1 || r.bottom > p.bottom + 1
```

## The film: WebGL draws and dropped frames

The instrumentation below counts draw calls **per canvas**, which is how the hidden-globe
problem was found (75–78% of all draws were going to a `visibility: hidden` canvas; fixed August
2026). It has to run before any page script, so inject it with Chrome's
`Page.addScriptToEvaluateOnNewDocument`, the way `sweep.mjs` does, in a VISIBLE Chrome window on the
real GPU.

```js
window.__M = {draws:0, frames:0, longFrames:0, worst:0, byCanvas:{}};
const P2 = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype;
for (const P of [WebGLRenderingContext.prototype, P2].filter(Boolean))
  for (const fn of ['drawElements','drawArrays']) {
    const o = P[fn];
    P[fn] = function(){
      window.__M.draws++;
      const id = (this.canvas && this.canvas.__tag) || 'untagged';
      window.__M.byCanvas[id] = (window.__M.byCanvas[id]||0)+1;
      return o.apply(this, arguments);
    };
  }
let last = performance.now();
const tick = (now) => { const d = now-last; last = now; window.__M.frames++;
  if (d > 25) window.__M.longFrames++;
  if (d > window.__M.worst) window.__M.worst = Math.round(d);
  requestAnimationFrame(tick); };
requestAnimationFrame(tick);
```

Tag the canvases once the film exists, then let it settle ~6 s into the video half, zero the
counters, sample 5 s, and read `window.__M` plus:

```js
const v = document.querySelector('#hero-film video');
const q = v.getVideoPlaybackQuality();
({ w: v.videoWidth, dropped: q.droppedVideoFrames, total: q.totalVideoFrames })
```

**The old numbers, 31 July 2026, from BEFORE the hidden-globe fix.** They show the fault, not a
target: a healthy film draws far less to GLOBE. No baseline has been measured since.

```
1920x1080 dpr1    frames=577  draws=830,776   {GLOBE: 625,364, ATLAS: 205,412}  video 1920, dropped 0
2560x1440 dpr1.5  frames=584  draws=1,286,326 {GLOBE: 1,002,502, ATLAS: 283,824} video 2560, dropped 0
```

`dropped` must stay at 0. A non-zero count means the decoder is behind — check the codec is
still pinned to h.264 before anything else, because VP9 on Apple Silicon has
no hardware decoder and that alone reproduces the symptom.

## The map: tile requests

map.html's efficiency was measured, not estimated, and the number is a regression test. A fixed
session — load, 3 zoom steps in, a pan, 2 steps out — costs **674 tile requests** (down from
1,916). Count them by filtering network requests to the tile hosts.

If that number climbs, the three cuts that earned it are the first suspects: predictive
neighbour-zoom warming (removed), `keepBuffer` (8 → 2), and dropping the two full-screen
`multiply` blends during a zoom via `.is-zooming`. None should be undone.

## Reporting

State what was measured, the number, and whether it passed. If something failed, give the page,
the width, and the element. Plain English, no code dumps — and per the standing rule, say
plainly whether the issue is closed or still open.
