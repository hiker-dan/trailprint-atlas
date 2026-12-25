/* =============================================================================
   THE WAY BACK — a reader who opens a hike and comes back finds the volume
   exactly as they left it.
   -----------------------------------------------------------------------------
   Browsers usually do this for nothing: they freeze the page on the way out and
   thaw it on the way back. When they decline (memory, an extension, a refresh),
   the page is built again from empty, and that is where it went wrong. The
   front matter is filled in from hikes.json AFTER the page exists, so the
   browser restored its scroll position into a page half its real height, ran
   out of page, and stopped wherever the end happened to be. Someone who left
   from the Specimen Sheets came back to the Triangulation Network.

   So the page remembers for itself. On the way out it writes down what the
   reader was looking at, measured from the nearest PANEL rather than from the
   top of the page, plus whatever each section says it had open. On the way back
   the sections open to the same place and the scroll is held on that panel
   while the page fills in around it. Any input from the reader lets go at once.

   A FRESH VISIT IS NEVER TOUCHED. The record is filed under this history entry
   (history.state), so only Back, Forward and Refresh can find it. A link to the
   home page starts at the top, as it always has.

   Loads first in <body>, before anything paints. Sections use two calls:
     AtlasReturn.keep(name, read)   what to write down on the way out
     AtlasReturn.was(name)          what it said last time, or undefined
   ============================================================================= */
window.AtlasReturn = (function () {
    'use strict';

    const root = document.documentElement;
    const PANELS = '.volume .plate, .volume .obs-panel, .volume .rb-block';
    const HIDE_MAX_MS = 1500;     // never keep a reader waiting on a blank page
    const FOLLOW_MS = 5000;       // late photographs and fonts can still move it

    let id = history.state && history.state.atlasHome;
    let left = null;
    try { left = id ? JSON.parse(sessionStorage.getItem('atlasHome:' + id)) : null; } catch (e) { /* private mode */ }
    if (!id) {
        id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        try { history.replaceState({ ...history.state, atlasHome: id }, ''); } catch (e) { /* the browser's own restore still applies */ }
    }

    const readers = {};
    const keep = (name, read) => { readers[name] = read; };
    const was = name => (left && left.kept ? left.kept[name] : undefined);

    // layout position, ignoring transforms: a panel still waiting to be revealed
    // is nudged down a few pixels, and measuring that would land us off by them
    const topOf = el => { let y = 0; for (let n = el; n; n = n.offsetParent) y += n.offsetTop; return y; };

    // ---- on the way out ----
    addEventListener('pagehide', () => {
        const panels = [...document.querySelectorAll(PANELS)];
        const line = scrollY + innerHeight * 0.35;
        let at = -1;
        panels.forEach((p, i) => { if (topOf(p) <= line) at = i; });
        const kept = {};
        Object.entries(readers).forEach(([name, read]) => {
            try { kept[name] = read(); } catch (e) { /* one section must not cost the rest */ }
        });
        const record = {
            y: scrollY, h: root.scrollHeight, at, kept,
            dy: at < 0 ? 0 : topOf(panels[at]) - scrollY
        };
        try { sessionStorage.setItem('atlasHome:' + id, JSON.stringify(record)); } catch (e) { /* private mode */ }
    });

    // ---- on the way back ----
    // Someone who left from the hero has nothing to be put back to.
    const returning = !!(left && left.at >= 0);
    if (returning) {
        history.scrollRestoration = 'manual';     // one of us does this, not both
        root.classList.add('is-returning');       // home.css: hidden, and unanimated

        let following = true, hidden = true, put = null;
        const show = () => { if (hidden) { hidden = false; root.classList.remove('is-returning'); } };
        const letGo = () => { following = false; show(); };
        const place = () => {
            if (!following) return;
            const p = document.querySelectorAll(PANELS)[left.at];
            if (!p) return;
            scrollTo({ top: topOf(p) - left.dy, left: 0, behavior: 'instant' });
            put = { y: scrollY, top: topOf(p), h: root.scrollHeight, p };
            // as tall as it was when they left means every section has arrived;
            // two frames lets the reveals run while they still cost no motion
            if (hidden && Math.abs(root.scrollHeight - left.h) < 8) {
                requestAnimationFrame(() => requestAnimationFrame(show));
            }
        };

        ['wheel', 'touchstart', 'mousedown', 'keydown'].forEach(type =>
            addEventListener(type, letGo, { once: true, passive: true, capture: true }));
        // A dragged scrollbar sends none of those, but it does leave the page
        // somewhere we did not put it. So does the BROWSER: on a page's FIRST
        // return its own restore can still land partway through the fill, and
        // mistaking that for the reader let go 3,000 px short (10 times in 11
        // on a slowed machine, never on a fast one). The tell is the layout: a
        // reader moves the page and nothing else.
        addEventListener('scroll', () => {
            if (hidden || !put || Math.abs(scrollY - put.y) <= 4) return;
            if (topOf(put.p) === put.top && root.scrollHeight === put.h) letGo();
            else place();
        }, { passive: true });
        setTimeout(show, HIDE_MAX_MS);
        document.addEventListener('DOMContentLoaded', () => {
            place();
            const watch = new ResizeObserver(place);      // runs before the paint
            watch.observe(document.querySelector('.volume'));
            setTimeout(() => { following = false; watch.disconnect(); }, FOLLOW_MS);
        });
    }

    return { keep, was, returning };
})();
