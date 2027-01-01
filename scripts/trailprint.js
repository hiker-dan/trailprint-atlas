/**
 * THE TRAILPRINT — the opening spread of the volume (Danny, December 2026).
 *
 * Every hike joined into one line, in the order walked, and wound round itself
 * from the middle out: "a unique record of all my hikes visualized in a single
 * trailprint, like a fingerprint". The arithmetic is scripts/trailprint-wind.js;
 * this file is the page it lies on.
 *
 * THERE IS NO SECOND FILM. The home page already opens with one, and a visitor
 * asked to sit through two would leave. So the film's own landed sheet is the
 * first frame of this: its dots lift off, open into the trails they stand for,
 * join into the line and wind, while the sheet trims itself to the width of the
 * volume and becomes its first page, and the title lets go of the word "Atlas"
 * and becomes the heading. One number, S, is the whole picture:
 *
 *   0  the film's finished map      1  every hike in one line      2  the print
 *
 * A scroll starts it and it plays itself through in under four seconds;
 * scrolling on hurries it, scrolling back to the top runs it backwards. While
 * the film is still playing it takes a bigger scroll (FILM_ENDS_AT) to end it,
 * so a brushed trackpad cannot throw the film away.
 *
 * THE SPREAD'S LAW HOLDS HERE TOO: you act on the right page and the left page
 * answers, in one fixed place, and nothing follows the pointer. The flat line
 * along the foot is the year key, the way to any day and the way back through
 * the years, all at once. The tabs are the index tabs' own paper slips, on the
 * page's outer edge, clear of the menu bar, which never leaves the window.
 *
 * IT MAKES ITSELF FROM data/hikes.json, elevations.json and trails.json, so a
 * new hike appears by itself, viewpoints excepted (they have no line to wind).
 *
 * IT WAITS ITS TURN. Nothing is worked out until the film's picture is moving,
 * or has landed, and only if the page is near; the work is cut into short pieces;
 * and the first draw of everything is rehearsed unseen, because first draws are
 * the slow ones (that was a 41 ms stumble at the start of the move). Off the
 * screen it draws nothing.
 *
 * Without WebGL2 the page simply is not there, and the home page is the film and
 * the volume, as it was.
 */
(() => {
'use strict';

const { NP, UPM, GAP, TMIN, TK, Q, TAU, YEAR_GAP, HOLE, STR,
        clamp, lerp, smooth, unwrap, strands, swell, wind, resample, wire } = TrailprintWind;
const ease = u => u * u * (3 - 2 * u);
const toward = (dt, rate) => 1 - Math.exp(-dt * rate);      // the same glide at 60 or 120 frames a second

const root = document.getElementById('opening');
const pin = root.querySelector('.op-pin'), hero = document.getElementById('hero-film');
const q = s => root.querySelector(s), qa = s => [...root.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const cv = q('.op-gl'), ov = q('.op-ov'), cx = ov.getContext('2d');
const gl = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
if (!gl || !gl.getExtension('EXT_color_buffer_float')) { root.classList.add('no-print'); return; }

/* =============================================================================
   THE PAGE: where everything stands, for the window as it is.
   Worked out at once, before any data, so a reader who comes back finds a page.
   ============================================================================= */
let WW = 0, HH = 0, DPR = 1, G = null, top0 = 0, travel = 1;
function layout() {
    WW = pin.clientWidth; HH = pin.clientHeight;
    // Sharp, but never more than about nine million dots however big the screen
    DPR = Math.min(devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(9e6 / (WW * HH))));
    const v = document.querySelector('.volume').getBoundingClientRect();
    const L = v.left - pin.getBoundingClientRect().left, R = L + v.width;
    const narrow = WW < 820;                                  // one page wide: the print goes under the words
    const gutter = narrow ? R : L + v.width * 0.44;           // keymap.css's own 0.88fr / 1.12fr
    const pad = clamp(v.width * 0.034, 18, 74);
    const top = clamp(HH * 0.026, 14, 26);                    // a strip of desk between the menu bar and the book
    const slips = WW <= 1180 ? 34 : 0;                        // no desk beside the page: the tabs lie on it
    const lineH = clamp(HH * 0.088, 54, 92), lineY = HH - 50 - lineH;
    const px = narrow ? L + pad : gutter + pad * 0.7;
    G = {
        L, R, gutter, pad, top, lineY, lineH, narrow,
        rows: { x: L + v.width * 0.07, y: HH * 0.20, w: v.width * 0.86, h: HH * 0.66 },
        print: { x: px, y: top + 20, w: R - Math.max(pad, slips) - px, h: lineY - 24 - top - 20 }
    };
    const vars = { left: L, width: v.width, gutter, pad, top, 'line-y': lineY, 'line-h': lineH, 'right-x': px };
    for (const [name, value] of Object.entries(vars)) pin.style.setProperty('--op-' + name, value + 'px');
    root.classList.toggle('is-narrow', narrow);
    if (narrow) {                                             // between the words above and the answer below
        const words = q('.op-words');
        G.print.y = words.offsetTop + words.offsetHeight + 34;
        G.print.h = lineY - 130 - G.print.y;
    }
    for (const c of [cv, ov]) { c.width = Math.round(WW * DPR); c.height = Math.round(HH * DPR); }
    let y = 0;
    for (let n = root; n; n = n.offsetParent) y += n.offsetTop;
    top0 = y - parseFloat(getComputedStyle(pin).top);         // it stops moving under the menu bar
    travel = Math.max(1, root.offsetHeight - pin.offsetHeight);
}
const progress = () => (scrollY - top0) / travel;

/* ---- the film's sheet turns into the book's page, and its name into the heading ---- */
const live = qa('.op-read, .op-tabs, .op-line-flat');
const title = q('.op-title'), heroTitle = document.getElementById('hero-title');
let S = 0, drawnS = null;
function stagecraft() {
    if (drawnS === S) return;
    drawnS = S;
    const trim = 1 - Math.pow(1 - clamp(S / 0.34), 3), moving = S > 0;
    const sheet = 1 - smooth(0.20, 0.74, S), chrome = 1 - smooth(0, 0.14, S);
    hero.style.clipPath = moving ? `inset(${G.top * trim}px ${(WW - G.R) * trim}px 0 ${G.L * trim}px)` : '';
    hero.style.opacity = moving ? sheet : '';
    hero.style.visibility = sheet <= 0 ? 'hidden' : '';
    hero.style.pointerEvents = S > 0.05 ? 'none' : '';
    hero.querySelectorAll('.scroll-hint, .terrain-credit, .film-btn').forEach(el => {
        el.style.transition = moving ? 'none' : '';
        el.style.opacity = moving ? chrome * (el.classList.contains('film-btn') ? 1 : 0.75) : '';
    });
    root.classList.toggle('is-afoot', moving);                // the canvases are hidden until then
    root.classList.toggle('is-inking', S >= 1.1);             // the flat line starts to fill
    root.classList.toggle('is-worded', S >= 1.62);
    root.classList.toggle('is-set', S >= 2);
    cv.tabIndex = S >= 2 ? 0 : -1;
    for (const el of live) el.inert = S < 2;                  // nothing invisible may take the Tab key
    heroTitle.style.visibility = moving ? 'hidden' : '';
    title.style.visibility = moving ? 'visible' : '';
    if (!moving) return;
    const h1 = heroTitle.querySelector('h1'), from = h1.querySelector('span').getBoundingClientRect();
    const box = pin.getBoundingClientRect(), size = parseFloat(getComputedStyle(h1).fontSize);
    const t = ease(clamp((S - 0.06) / 0.8)), k = clamp(WW * 0.0372, G.narrow ? 28 : 36, 74) / size;
    const x = lerp(from.left - box.left, G.L + G.pad - size * 0.085 * k, t);   // less the first letter's tracking
    const y = lerp(from.top - box.top, G.top + clamp(HH * 0.036, 18, 44), t);
    title.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) scale(${lerp(1, k, t).toFixed(4)})`;
    title.querySelector('i').style.opacity = 1 - smooth(0.10, 0.42, S);
    title.style.setProperty('--halo', (1 - smooth(0.2, 0.6, S)).toFixed(3));
}

/* ---- what the film is doing ---- */
const landed = () => heroTitle.classList.contains('show') || hero.classList.contains('film-failed');
const STARTS_AT = 0.07, FILM_ENDS_AT = 0.3;   // of the way through the scroll: about 40 and 170 px on a laptop
function finishFilm() {
    if (typeof AtlasIntro !== 'undefined' && !AtlasIntro.skipped) AtlasIntro.skip();
    else if (window.AtlasFilm) AtlasFilm.finish();          // a Replay: the nav is long since in
}

layout();
/* Someone coming back to this page, or to anywhere below it, finds it finished:
   the heading and the words at once, the print as soon as it is wound. */
const kept = window.AtlasReturn && AtlasReturn.was('print');
const finished = !!((kept && kept.done) || (window.AtlasReturn && AtlasReturn.returning));
if (finished) { S = 2; stagecraft(); }

/* =============================================================================
   WAITING ITS TURN
   ============================================================================= */
const breathe = () => new Promise(r => setTimeout(r, 6));
const near = new Promise(r => {
    const eye = new IntersectionObserver(seen => {
        if (seen.some(e => e.isIntersecting)) { eye.disconnect(); r(); }
    }, { rootMargin: '60% 0px' });
    eye.observe(root);
});
const underWay = finished || landed() ? null : new Promise(r => {
    hero.addEventListener('playing', () => setTimeout(r, 1200), { capture: true, once: true });
    const eye = new MutationObserver(() => { if (landed()) { eye.disconnect(); r(); } });
    for (const el of [hero, heroTitle]) eye.observe(el, { attributes: true, attributeFilter: ['class'] });
    addEventListener('scroll', () => { if (progress() > STARTS_AT) r(); }, { passive: true });   // they are not waiting for it
});
/* What to write down on the way out. Until the print is up, whatever was written last time. */
let report = () => kept;
if (window.AtlasReturn) AtlasReturn.keep('print', () => report());

(async () => {
await near;
await underWay;
const [all, tracks, heights] = await Promise.all([fetchHikes(), fetchTrailGeometries(), fetchRecord('data/elevations.json')]);
await document.fonts.ready;
await breathe();

const BODY = '"Alegreya Sans", sans-serif';
const INK = { deep: '#24401f', paper: '#f7f0dd', card: '#fffdf6', brass: '#7d6231' };   // base.css's own
const yearInk = y => ATLAS_CONFIG.COLOR_MAP[String(y)] || ATLAS_CONFIG.DEFAULT_COLOR;
const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/* =============================================================================
   THE HIKES, in the order they were walked
   ============================================================================= */
const visits = {}, PER_METER = UPM / 1609.34;
const HK = all.filter(h => tracks[h.trail_id] && heights[h.trail_id]).sort(compareHikesChrono).map((h, i) => {
    const e = heights[h.trail_id], lo = Math.min(...e), hi = Math.max(...e), n = e.length - 1;
    const T = f => {
        const v = clamp(f) * n, k = Math.min(n - 1, v | 0);
        return TMIN + (lerp(e[k], e[k + 1], v - k) - lo) * TK;
    };
    // the trail on flat paper, north up. `breaks` is where a recording paused: never drawn across.
    const pieces = tracks[h.trail_id], [la0, lo0] = pieces[0][0], kx = Math.cos(la0 * Math.PI / 180) * 111320;
    const sx = [], sy = [], breaks = new Set();
    pieces.forEach(piece => {
        breaks.add(sx.length);
        piece.forEach(p => { sx.push((p[1] - lo0) * kx * PER_METER); sy.push((p[0] - la0) * 110540 * PER_METER); });
    });
    const len = h.miles * UPM, v = visits[h.trail_name] = (visits[h.trail_name] || 0) + 1;
    return { i, h, mi: h.miles, T, e, lo, hi, y: hikeYear(h), v, len, vs: strands(v, len), sx, sy, breaks,
             box: [Math.min(...sx), Math.max(...sx), Math.min(...sy), Math.max(...sy)] };
});
const N = HK.length, MILES = HK.reduce((s, h) => s + h.mi, 0);
if (N < 2) throw new Error('not enough hikes to wind');
const spool = wind(HK);
const PRINT = [1e9, -1e9, 1e9, -1e9];
for (const o of spool.out) for (let j = 0; j < o.X.length; j += 5) {
    PRINT[0] = Math.min(PRINT[0], o.X[j]); PRINT[1] = Math.max(PRINT[1], o.X[j]);
    PRINT[2] = Math.min(PRINT[2], o.Y[j]); PRINT[3] = Math.max(PRINT[3], o.Y[j]);
}
PRINT[0] -= 0.6; PRINT[1] += 0.6; PRINT[2] -= 0.6; PRINT[3] += 0.6;
const RX = Math.max(PRINT[1], -PRINT[0]), RY = Math.max(PRINT[3], -PRINT[2]);
await breathe();

/* ---- laps --------------------------------------------------------------------
   The print is one line, so cut it at the foot of every turn and each lap is a
   row of writing. PIECES are the parts a hike is cut into, one drawn ridge each. */
const LAPS = [], PIECES = [];
HK.forEach((h, i) => {
    const o = spool.out[i], n = o.X.length, last = n - 1, turn = [], lap = [];
    let p = null;
    for (let j = 0; j < n; j++) {
        const t = Math.PI / 2 - Math.atan2(o.Y[j] / Q, o.X[j]);
        p = unwrap(t, p == null ? (i ? HK[i - 1].turned : 0) : p);
        turn.push(p); lap.push(Math.floor((p + Math.PI) / TAU));
    }
    h.turned = p;
    const cuts = [];
    let a = 0;
    for (let j = 1; j < n; j++) {
        const roomy = j * h.len / last > 0.7 && (last - j) * h.len / last > 0.7 && j - a > 6;
        if (lap[j] !== lap[j - 1] && roomy) { cuts.push([a, j]); a = j; }
    }
    cuts.push([a, last]);
    h.pieces = cuts.map(([ja, jb]) => {
        const at = lap[(ja + jb) >> 1], fa = ja / last, fb = jb / last;
        const [x, y] = resample(o.X.slice(ja, jb + 1), o.Y.slice(ja, jb + 1), NP);
        const w = new Float32Array(NP), climb = new Float32Array(NP);
        for (let j = 0; j < NP; j++) {
            const f = lerp(fa, fb, j / (NP - 1));
            climb[j] = h.T(f);
            w[j] = climb[j] + (h.vs > 1 ? swell(h.vs, f * h.len, h.len) : 0);
        }
        const piece = { i, h, lap: at, fa, fb, x, y, w, climb, row: PIECES.length, len: h.len * (fb - fa), t0: turn[ja] - at * TAU };
        PIECES.push(piece); (LAPS[at] = LAPS[at] || []).push(piece);
        return piece;
    });
});
const NP_ = PIECES.length, NL = LAPS.length, lastJ = NP - 1;
LAPS.forEach(L => {
    let px = null, py = 0, heading = 0, ref = null;
    for (const c of L) {
        c.a = new Float32Array(NP); c.l = new Float32Array(NP); c.am = new Float32Array(NP);
        if (px != null) {
            c.gap = Math.hypot(c.x[0] - px, c.y[0] - py);
            c.gapA = heading = unwrap(Math.atan2(c.y[0] - py, c.x[0] - px), heading);
        } else heading = -c.t0;
        for (let j = 1; j < NP; j++) {
            c.a[j] = heading = unwrap(Math.atan2(c.y[j] - c.y[j - 1], c.x[j] - c.x[j - 1]), heading);
            c.l[j] = Math.hypot(c.x[j] - c.x[j - 1], c.y[j] - c.y[j - 1]);
            if (!ref && heading <= 0) ref = [c, j];           // the crown of the lap, which it unbends about
        }
        c.a[0] = c.a[1];
        for (let j = 0; j < NP; j++) c.am[j] = j < lastJ && j ? (c.a[j] + c.a[j + 1]) / 2 : c.a[j];
        px = c.x[lastJ]; py = c.y[lastJ];
    }
    L.ref = ref || [L[L.length - 1], lastJ];
    const [c, j] = L.ref;
    L.rx = c.x[j]; L.ry = c.y[j];
    L.fx = ref ? 0 : -Math.abs(c.a[j]) * Math.hypot(c.x[j], c.y[j] / Q);
});
for (let i = 1; i < NP_; i++) {                               // where a lap hands over, both ends share a heading
    const a = PIECES[i - 1], b = PIECES[i];
    if (a.i !== b.i) continue;
    const d = b.a[1] + TAU * Math.round((a.a[lastJ] - b.a[1]) / TAU) - a.a[lastJ];
    a.am[lastJ] = a.a[lastJ] + d / 2; b.am[0] = b.a[1] - d / 2;
}
const lapLength = L => L.reduce((s, c) => s + (c.gap || 0) + c.l.reduce((a, b) => a + b, 0), 0);
const ROW = clamp(0.56 * Math.max(...LAPS.map(lapLength)) / NL, 3.4, 6);
LAPS.forEach((L, k) => {
    L.Y = (k - (NL - 1) / 2) * ROW + ROW * 0.5;
    let x = 0;
    for (const c of L) {
        x += c.gap || 0; c.fx = new Float32Array(NP);
        for (let j = 0; j < NP; j++) { if (j) x += c.l[j]; c.fx[j] = x; }
    }
    const shift = L.fx - L.ref[0].fx[L.ref[1]];
    for (const c of L) for (let j = 0; j < NP; j++) c.fx[j] += shift;
});
await breathe();

/* ---- every trail as it was walked, about its own middle, cut where the laps cut it ---- */
HK.forEach((h, i) => {
    const D = [0], m = h.sx.length, ox = (h.box[0] + h.box[1]) / 2, oy = (h.box[2] + h.box[3]) / 2;
    for (let k = 1; k < m; k++) D.push(D[k - 1] + Math.hypot(h.sx[k] - h.sx[k - 1], h.sy[k] - h.sy[k - 1]));
    const total = D[m - 1] || 1;
    const at = v => {
        let a = 0, b = m - 1;
        while (b - a > 1) { const c = (a + b) >> 1; if (D[c] <= v) a = c; else b = c; }
        const t = (v - D[a]) / ((D[b] - D[a]) || 1);
        return [lerp(h.sx[a], h.sx[b], t) - ox, lerp(h.sy[a], h.sy[b], t) - oy];
    };
    h.rx = h.ry = 0;                                          // the middle of its place in the line
    for (const c of h.pieces) {
        const X = [], Y = [], n = Math.max(NP, m);
        for (let k = 0; k <= n; k++) { const p = at(lerp(c.fa, c.fb, k / n) * total); X.push(p[0]); Y.push(p[1]); }
        [c.ax, c.ay] = resample(X, Y, NP);
        h.rx += (c.fx[0] + c.fx[lastJ]) / 2 / h.pieces.length;
        h.ry += LAPS[c.lap].Y / h.pieces.length;
    }
    const o = spool.out[i];
    h.wound = wire(...resample(o.X, o.Y, NP));
    const [sx, sy] = resample(h.sx, h.sy, NP), s = h.walked = wire(sx, sy);
    h.walkedBox = [Math.min(...sx) - s.cx, Math.max(...sx) - s.cx, Math.min(...sy) - s.cy, Math.max(...sy) - s.cy];
    h.w = Float32Array.from({ length: NP }, (_, j) => h.T(j / lastJ) + swell(h.vs, j / lastJ * h.len, h.len));
});
await breathe();

/* =============================================================================
   MY FRIENDS: each one's own print, wound only from the days we shared
   ============================================================================= */
const shared = {};
HK.forEach((k, i) => k.h.hiked_with.forEach(w => (shared[w] = shared[w] || []).push(i)));
const FR = Object.entries(shared).map(([name, ids]) => {
    const seen = {};
    const days = ids.map(i => ({ ...HK[i], v: seen[HK[i].h.trail_name] = (seen[HK[i].h.trail_name] || 0) + 1 }));
    const w = wind(days, { r0: 0.45 });
    return { name, ids, days, w, R: w.rmax, x: 0, y: 0 };
}).sort((a, b) => b.ids.length - a.ids.length);
await breathe();
// They stand round mine, and nobody overlaps
const around = [RX + 2, RY + 2], FRIENDS = PRINT.slice();
FR.forEach((f, i) => {
    const a = i * 2.39996 + 0.35;
    f.r = f.R * 1.14 + 5.4;
    f.x = Math.cos(a) * (around[0] + f.r + 4) * 1.2; f.y = Math.sin(a) * (around[1] + f.r);
});
for (let k = 0; k < 900; k++) {
    for (const f of FR) {
        f.x *= 0.990; f.y *= 0.992;
        const e = Math.hypot(f.x / (around[0] + f.r), f.y / (around[1] + f.r));
        if (e < 1) { f.x /= e ** 0.5; f.y /= e ** 0.5; }
    }
    for (let i = 0; i < FR.length; i++) for (let j = 0; j < i; j++) {
        const a = FR[i], b = FR[j], dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy) || 1, m = Math.max(a.r + b.r, 9);
        if (d < m) { const p = (m - d) / 2 / d; a.x += dx * p; a.y += dy * p; b.x -= dx * p; b.y -= dy * p; }
    }
}
for (const f of FR) {
    FRIENDS[0] = Math.min(FRIENDS[0], f.x - f.r); FRIENDS[1] = Math.max(FRIENDS[1], f.x + f.r);
    FRIENDS[2] = Math.min(FRIENDS[2], f.y - f.R * Q - 1); FRIENDS[3] = Math.max(FRIENDS[3], f.y + f.R * Q + 1);
}
FRIENDS[2] -= 2;                                              // the lowest name
const COPIES = FR.flatMap((f, fi) => f.ids.map((i, k) => {
    const o = f.w.out[k], d = f.days[k], w = wire(...resample(o.X, o.Y, NP)), vs = strands(d.v, d.len);
    return { i, fi, wound: w, vs, x: f.x + w.cx, y: f.y + w.cy,
             w: Float32Array.from({ length: NP }, (_, j) => d.T(j / lastJ) + swell(vs, j / lastJ * d.len, d.len)) };
}));
const pairs = {};                                             // who has walked with whom, and how often
HK.forEach(k => {
    const w = k.h.hiked_with.map(n => FR.findIndex(f => f.name === n));
    w.forEach((a, i) => w.slice(0, i).forEach(b => {
        const key = Math.min(a, b) + ',' + Math.max(a, b);
        pairs[key] = (pairs[key] || 0) + 1;
    }));
});
const WEB = Object.entries(pairs).map(([k, n]) => [...k.split(',').map(Number), n]);
await breathe();

/* =============================================================================
   WHAT THE GRAPHICS CARD IS GIVEN: one row of points per ridge
   -----------------------------------------------------------------------------
   Rows: my own ridges, then the friends' copies, then two for each open day
   (its trail, its climb). P is x, y, heading, thickness for every point; INF is
   what is true of the whole ridge.
   ============================================================================= */
const DAYS = 3;                       // one opening while two others wind back in
const COPY0 = NP_, DAY0 = COPY0 + COPIES.length, ROWS = DAY0 + DAYS * 2, IW = 4;
const P = new Float32Array(ROWS * NP * 4), INF = new Float32Array(ROWS * IW * 4);
const setInfo = (r, h, u0, vs, len, ends = [0, 0, 0, 0]) => {
    const o = r * IW * 4;
    INF[o] = h.y - 2022; INF[o + 1] = len; INF[o + 2] = 1;    // year, its own length, how much is wound
    INF[o + 4] = u0; INF[o + 5] = h.len; INF[o + 6] = vs; INF[o + 7] = 1;
    INF[o + 9] = ends[0]; INF[o + 10] = ends[1];              // standing: the height it hands on at each end
    INF[o + 12] = ends[2]; INF[o + 13] = ends[3];             // and how far it reaches to meet its neighbour
};
const handOn = k => (k < 0 || k >= N - 1 ? 0 : (HK[k].T(1) + HK[k + 1].T(0)) / 2 - TMIN);
const reach = k => (k < 0 || k >= N - 1 ? 0 : (HK[k].y !== HK[k + 1].y ? YEAR_GAP : 0.62) / 2 + 0.12);
for (const c of PIECES) setInfo(c.row, c.h, c.fa * c.h.len, c.h.vs, c.len, [handOn(c.i - 1), handOn(c.i), reach(c.i - 1), reach(c.i)]);
COPIES.forEach((p, k) => setInfo(COPY0 + k, HK[p.i], 0, p.vs, HK[p.i].len));

const texture = (w, h, data) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, data);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
};
const texP = texture(NP, ROWS, P), texI = texture(IW, ROWS, INF);
const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };

/* ---- the ink ----
   `opened` below is trailprint-wind.js's opening(), sum for sum. */
const F = v => v.toFixed(3);
const LIGHT = `
uniform vec3 sunD,sunC,skyC,gndC;uniform mat4 SM;uniform highp sampler2DShadow shT;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float shadow(vec3 w,vec3 n){vec4 q=SM*vec4(w+n*.0032,1.);vec3 c=q.xyz*.5+.5;
 if(c.z>1.||c.x<0.||c.y<0.||c.x>1.||c.y>1.)return 1.;
 float a=h21(gl_FragCoord.xy)*6.283,s=0.;mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a));
 vec2 k[8]=vec2[8](vec2(-.33,.94),vec2(.79,.36),vec2(-.88,-.22),vec2(.21,-.72),vec2(.12,.31),vec2(-.42,-.71),vec2(.55,.8),vec2(.7,-.45));
 for(int i=0;i<8;i++)s+=texture(shT,vec3(c.xy+R*k[i]*.0016,c.z-.0011));return s/8.;}
vec3 light(vec3 alb,vec3 n,float ao,float s){
 vec3 L=skyC*ao*(.62+.38*n.y)+gndC*(.5-.5*n.y)*ao+sunC*max(dot(n,sunD),0.)*s;
 return pow(clamp(alb*L,0.,1.4),vec3(1./2.2));}
`;
const OPENED = `
float opened(float k,float v,float u,float L){
 float f=min(2.3,L*.34),e=min(.35,L*.06),a=(.03+.055*(k-1.))*L+e,b=L-(.03+.055*(v-1.-k))*L-e;
 if(u<=a||u>=b)return 0.;
 float n=max(1.,floor((b-a)/13.+.5)),q=(b-a)/n,x=fract((u-a)/q);
 return pow(smoothstep(0.,f,min(x,1.-x)*q),.7);}
`;
/* A ridge is a ribbon with a top and two sides. Lying flat (Z 0) only the top
   shows; standing (Z up) the climb is its height. a = point, side, part. */
const RIDGE_V = `layout(location=0) in vec3 a;uniform highp sampler2D tP,tI;uniform mat4 VP;uniform float Z,U,Rl;uniform int first;
out vec3 w,n;out float u,y,top,tt;flat out vec4 i0,i1;flat out float deep,sq;
${OPENED}
void main(){
 int id=first+gl_InstanceID,j=int(a.x);vec4 p=texelFetch(tP,ivec2(j,id),0);
 i0=texelFetch(tI,ivec2(0,id),0);i1=texelFetch(tI,ivec2(1,id),0);
 vec4 i2=texelFetch(tI,ivec2(2,id),0),i3=texelFetch(tI,ivec2(3,id),0);deep=i2.x;sq=i3.z;
 float s=a.x/${NP - 1}.,L=i1.y;u=i1.x+s*i0.y;
 vec2 N=vec2(-sin(p.z),cos(p.z)),T=vec2(cos(p.z),sin(p.z));
 float lo=-${F(GAP * 1.35)}*Rl,hi=p.w,sw=0.;tt=p.w;
 for(float k=1.;k<i1.z;k+=1.)sw+=opened(k,i1.z,u,L);
 float c=max(p.w-i1.w*sw*${F(HOLE + STR)}-${F(TMIN)},0.);
 c=mix(mix(c,i2.y,1.-smoothstep(0.,2.4,u)),i2.z,1.-smoothstep(0.,2.4,L-u));
 float z=(c+.34)*Z;y=a.z<.5?mix(lo,hi,a.y):a.z<1.5?lo:hi;top=a.z<.5?1.:a.y;
 vec2 q=p.xy+N*y;if(u<.001)q-=T*i3.x*Rl;if(u>L-.001)q+=T*i3.y*Rl;
 w=vec3(q.x,a.z<.5?z:a.y*z,-q.y)*U;
 n=a.z<.5?vec3(0,1,0):a.z<1.5?vec3(N.x,0.,-N.y)*-1.:vec3(N.x,0.,-N.y);
 if(i0.w<=0.||i0.z<=0.)w=vec3(0,-9,0);
 gl_Position=VP*vec4(w,1.);}`;
const RIDGE_F = LIGHT + OPENED + `in vec3 w,n;in float u,y,top,tt;flat in vec4 i0,i1;flat in float deep,sq;
uniform float solid,U;uniform vec3 pal[36];out vec4 o;
void main(){
 float L=i1.y,v=i1.z;if(u/L>i0.z)discard;vec3 ink=pal[int(i0.x)];vec2 q=w.xz/U;
 /* where the trail was walked before, paper shows between the strands */
 float aa=max(fwidth(y)*.62,.004),hole=0.;
 for(float k=1.;k<v;k+=1.){float hw=${F(HOLE * 0.5)}*opened(k,v,u,L)*i1.w,d=abs(y-tt*k/v);
  hole=max(hole,(1.-smoothstep(hw-aa,hw+aa,d))*smoothstep(0.,aa*.9,hw));}
 /* ink on paper: pressed unevenly, dry in places, pooled at the ridge's edge */
 float pr=.82+.26*vn(q*.16+3.)-.14*vn(q*.9),fz=smoothstep(.035,.012,fwidth(q.x)+fwidth(q.y));
 float gr=mix(vn(q*7.)*.6+vn(q*19.)*.4,vn(q*11.)*.42+vn(q*31.)*.33+vn(q*83.)*.25+.02,fz);
 float a=clamp(pr-smoothstep(.62,.95,gr)*.42*(1.-deep*.8)+deep*.16,0.,1.),e=min(y,tt-y);a*=mix(1.,.86,smoothstep(0.,.35,e));
 /* one pore a mile, on the outer strand */
 float mi=u/${F(UPM)},md=abs(fract(mi+.5)-.5)*${F(UPM)},sd=max(tt/v*.62,.2);
 float po=smoothstep(.10-aa*.5,.16+aa*.5,length(vec2(md,y-(tt-tt/v+min(sd,tt/v*.62)))));
 if(mi>.5&&mi<L/${F(UPM)}-.12)a*=mix(1.,po,(1.-solid)*i1.w);
 a*=1.-hole*(1.-solid);
 /* only a hike's own two ends are rounded; where a lap hands over to the next it is cut clean */
 float rr=min(tt*.5,.8),en=(rr-min(u,L-u))/rr;
 if(en>0.&&sq<.5&&solid<1.){float d=length(vec2(en,abs(y/tt-.5)*2.)),da=aa/(tt*.5)+.02;a*=mix(1.-smoothstep(1.-da,1.+da,d),1.,solid);}
 vec3 fl=pow(ink,vec3(1./2.2))*(.94+.12*vn(q*3.))*(1.-.18*deep);
 if(solid>0.){
  vec3 N=normalize(n);float s=shadow(w,N),groove=top>.999?smoothstep(-.02,-.16,y)*.62+hole*.55:0.,gy=dot(ink,vec3(.3,.5,.2));
  vec3 b=mix(mix(ink,vec3(gy)*vec3(1.06,1.,.88),.30)*.80+vec3(.070,.062,.046),mix(ink,vec3(gy),.2)*.52+.012,(1.-top)*.85);
  b*=(1.-groove)*(.88+.24*vn(q*5.+n.xz*3.+top*4.));
  b=mix(b,vec3(.62,.55,.42)*(1.-groove*.35),(1.-clamp(i0.w,0.,1.))*.80);
  fl=mix(fl,light(b,N,mix(.5,1.,top),s),solid);a=mix(a*clamp(i0.w,0.,1.),1.,solid);
 }else a*=clamp(i0.w,0.,1.);
 o=vec4(fl*a,a);}`;
const SHADOW_F = 'in float u;flat in vec4 i0,i1;void main(){if(u/i1.y>i0.z)discard;}';
const FLOOR_V = `layout(location=0) in vec4 a;uniform mat4 VP;uniform float Z,U;out vec3 w,n;
void main(){w=vec3(a.x,a.z*Z,-a.y)*U;n=a.w<0.?vec3(0,1,0):vec3(cos(a.w),0.,-sin(a.w));gl_Position=VP*vec4(w,1.);}`;
const FLOOR_F = LIGHT + `in vec3 w,n;uniform float al,desk;uniform vec3 pl;out vec4 o;
void main(){float s=shadow(w,n);
 if(desk>.5){o=vec4(0.,0.,0.,(1.-s)*.34*al*smoothstep(1.9,1.1,length(w.xz)));return;}
 o=vec4(light(pl,n,.9,mix(1.,s,.6))*al,al);}`;

/* Asked for together and collected later, so the page is not held while they build */
const waiting = [[RIDGE_V, RIDGE_F], [RIDGE_V, SHADOW_F], [FLOOR_V, FLOOR_F]].map(([v, f]) => {
    const p = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([type, src]) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, '#version 300 es\nprecision highp float;precision highp int;\n' + src);
        gl.compileShader(s); gl.attachShader(p, s);
        return s;
    });
    gl.linkProgram(p);
    return { p, shaders };
});
const parallel = gl.getExtension('KHR_parallel_shader_compile');
const linkedBy = performance.now() + 4000;
for (const { p } of waiting) while (parallel && !gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR) && performance.now() < linkedBy) await breathe();
const [ridge, shade, floor] = waiting.map(({ p, shaders }) => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(shaders.map(s => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p));
    const U = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) {
        const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
        U[name] = gl.getUniformLocation(p, name);
    }
    return { p, U };
});
await breathe();

const mesh = (size, data) => {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, size, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return { v, n: data.length / size };
};
const strip = [];
for (let part = 0; part < 3; part++) for (let j = 0; j < lastJ; j++)
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) strip.push(j + a, b, part);
const ribbon = mesh(3, strip), TOP_ONLY = ribbon.n / 3;
const desk = mesh(4, [[-140, -140], [140, -140], [-140, 140], [140, 140]].flatMap(p => [...p, 0, -1]));
/* the block the standing print is cut from, its outline taken from the outermost ridge */
const block = (() => {
    const n = 180, R = new Float32Array(n), T = [];
    for (const c of PIECES) for (let j = 0; j < NP; j++) {
        const x = c.x[j] - Math.sin(c.am[j]) * c.w[j], y = c.y[j] + Math.cos(c.am[j]) * c.w[j];
        const b = ((Math.round(Math.atan2(y, x) / TAU * n) % n) + n) % n;
        R[b] = Math.max(R[b], Math.hypot(x, y));
    }
    const edge = R.map((_, i) => { let s = 0; for (let k = -3; k <= 3; k++) s += R[(i + k + n) % n]; return s / 7 - 0.35; });
    const p = (i, z, side) => { const a = i / n * TAU, r = edge[i % n]; return [Math.cos(a) * r, Math.sin(a) * r, z, side ? a % TAU + 1e-4 : -1]; };
    for (let i = 0; i < n; i++) T.push(0, 0, 0.2, -1, ...p(i, 0.2), ...p(i + 1, 0.2),
        ...p(i, 0, 1), ...p(i + 1, 0, 1), ...p(i, 0.2, 1), ...p(i, 0.2, 1), ...p(i + 1, 0, 1), ...p(i + 1, 0.2, 1));
    return mesh(4, T);
})();
const SHADOW = 2048, texS = gl.createTexture(), shadowBuffer = gl.createFramebuffer();
gl.bindTexture(gl.TEXTURE_2D, texS);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuffer);
gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texS, 0);
gl.drawBuffers([gl.NONE]);
gl.bindFramebuffer(gl.FRAMEBUFFER, null);
const linear = c => [1, 3, 5].map(i => Math.pow(parseInt(c.slice(i, i + 2), 16) / 255, 2.2));
const pal = new Float32Array(36 * 3);                         // 2022 to 2057, as many as the shader holds
for (let i = 0; i < 36; i++) pal.set(linear(ATLAS_CONFIG.COLOR_MAP[2022 + i] || '#2f5c40'), i * 3);
await breathe();

/* =============================================================================
   THE MOVE. 0 to 1: a hike leaves its dot, opens into the trail it was, and
   straightens into its place in the line. 1 to 2: the line winds, lap by lap.
   ============================================================================= */
const TURN = 2.3, LAG = 2.5, yc0 = LAPS[0].Y - 6, THIN = 0.34;
const life = (h, s) => {
    const u = clamp((s - 0.5 * h.i / (N - 1)) / 0.5);
    return { u, go: ease(u), grow: ease(clamp(u / 0.44)), straight: ease(clamp((u - 0.40) / 0.60)), thick: ease(clamp((u - 0.62) / 0.38)) };
};
function shapeLine(s) {
    for (const h of HK) {
        const f = h.f = life(h, s), from = h.dot || [0, 0];
        const X = lerp(from[0], h.rx, f.go), Y = lerp(from[1], h.ry, f.go) + Math.sin(Math.PI * f.u) * 9;
        h.at = [X, Y];
        for (const c of h.pieces) {
            const o = c.row * NP * 4, y = LAPS[c.lap].Y;
            for (let j = 0; j < NP; j++) {
                P[o + j * 4] = lerp(X + c.ax[j] * f.grow, c.fx[j], f.straight);
                P[o + j * 4 + 1] = lerp(Y + c.ay[j] * f.grow, y, f.straight);
                P[o + j * 4 + 3] = lerp(THIN * f.grow, c.w[j], f.thick);
            }
            for (let j = 0; j < NP; j++) {
                const a = o + Math.max(0, j - 1) * 4, b = o + Math.min(lastJ, j + 1) * 4;
                P[o + j * 4 + 2] = f.straight >= 1 ? 0 : Math.atan2(P[b + 1] - P[a + 1], P[b] - P[a]);
            }
            INF[c.row * IW * 4 + 7] = f.thick;
        }
    }
}
function shapeWinding(w) {
    const spin = -TURN * (1 - w) * (1 - w) * (1 - w * 0.4), k0 = (w * (1 + LAG) - 1) / LAG;
    const yc = lerp(yc0, 0, k0 <= -0.1 ? 0 : k0 >= 1 ? 1 : k0 < 0.1 ? (k0 + 0.1) ** 2 / 0.4 : k0);
    LAPS.forEach((L, k) => {
        const e = ease(clamp(w * (1 + LAG) - LAG * k / Math.max(1, NL - 1))), t = e * spin, ct = Math.cos(t), st = Math.sin(t);
        for (const c of L) INF[c.row * IW * 4 + 7] = 1;
        if (e >= 1) {                                         // home already, only turning
            for (const c of L) for (let j = 0, o = c.row * NP * 4; j < NP; j++, o += 4) {
                P[o] = c.x[j] * ct - c.y[j] * st; P[o + 1] = c.x[j] * st + c.y[j] * ct + yc;
                P[o + 2] = c.am[j] + t; P[o + 3] = c.w[j];
            }
            return;
        }
        let x = 0, y = 0, rx = 0, ry = 0;                     // walked out from its left end, then set on its crown
        const [refC, refJ] = L.ref;
        for (const c of L) {
            if (c.gap) { x += Math.cos(e * c.gapA) * c.gap; y += Math.sin(e * c.gapA) * c.gap; }
            for (let j = 0, o = c.row * NP * 4; j < NP; j++, o += 4) {
                if (j) { x += Math.cos(e * c.a[j]) * c.l[j]; y += Math.sin(e * c.a[j]) * c.l[j]; }
                P[o] = x; P[o + 1] = y; P[o + 2] = e * c.am[j] + t; P[o + 3] = c.w[j];
                if (c === refC && j === refJ) { rx = x; ry = y; }
            }
        }
        const dx = lerp(L.fx, L.rx, e) - rx, dy = lerp(L.Y - yc, L.ry, e) - ry;
        for (const c of L) for (let j = 0, o = c.row * NP * 4; j < NP; j++, o += 4) {
            const X = P[o] + dx, Y = P[o + 1] + dy;
            P[o] = X * ct - Y * st; P[o + 1] = X * st + Y * ct + yc;
        }
    });
}
const shape = s => (s < 1 ? shapeLine(s) : shapeWinding(s - 1));
/* the frame through the winding, measured once so the camera never hunts */
const PATH = 24;
let path = [];
for (let i = 0; i <= PATH; i++) {
    shape(1 + i / PATH);
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
    for (let r = 0; r < NP_; r++) for (let j = 0; j < NP; j += 9) {
        const k = (r * NP + j) * 4;
        a = Math.min(a, P[k]); b = Math.max(b, P[k]); c = Math.min(c, P[k + 1]); d = Math.max(d, P[k + 1]);
    }
    path.push([a - 1.2, b + 1.2, c - 1.2, d + 2]);
    if (i % 8 === 7) await breathe();
}
path[PATH] = PRINT;
for (let z = 0; z < 3; z++) path = path.map((v, i) => (i === 0 || i === PATH ? v : v.map((k, m) => (path[i - 1][m] + 2 * k + path[i + 1][m]) / 4)));
const framed = s => {
    const v = clamp(s - 1) * PATH, i = Math.min(PATH - 1, v | 0);
    return path[i].map((z, k) => lerp(z, path[i + 1][k], v - i));
};
await breathe();

/* =============================================================================
   WHERE THE READER IS
   ============================================================================= */
const UNIT = 1 / 46, FOV = 0.5;
let goal = S;                         // where S is heading: 0 or 2
let mode = 'print';                   // 'print', 'side' (standing), 'friends'
let friendly = 0, standing = 0;       // how far into each, 0 to 1
let wound = N, windTo = N, winding = false;   // the brass handle: how many hikes are wound
let hov = -1, hovF = 0, hovRow = 0, hovJ = 0; // the ridge under the pointer, and where on it
let key = -1, open = -1, year = 0, yearHeld = 0, friend = -1, friendHeld = -1;
let idle = -1, idleT = 0, still = 0;  // left alone, the print reads itself out
let mouse = null, looked = true, drag = null, far = 0;
let yaw = 0, spinV = 0, pitch = 0.62, drift = true, time = 0;
let bead = 0, dayShown = 0, cam = null, VP = null, tinted = true, posed = '', shown = '', seen = false, raf = 0, last = 0;
const slots = Array.from({ length: DAYS }, () => ({ i: -1, u: 0, to: 0 }));

/* ---- matrices ---- */
const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
};
const lens = (aspect, n, f, ox, oy) => {
    const t = 1 / Math.tan(FOV / 2);
    return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, -ox, -oy, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
};
const orbit = (turn, tilt, dist) => {
    const cy = Math.cos(turn), sy = Math.sin(turn), cp = Math.cos(tilt), sp = Math.sin(tilt);
    return new Float32Array([cy, sp * sy, -cp * sy, 0, 0, cp, sp, 0, sy, -sp * cy, cp * cy, 0, 0, 0, -dist, 1]);
};
/* the turntable stands under the middle of the print, not under the middle of the window */
const viewOf = (c, e) => {
    const mx = WW / 2 - c.x * c.s, my = HH / 2 + c.y * c.s, dist = HH / (2 * Math.tan(FOV / 2) * c.s / UNIT);
    return mul(lens(WW / HH, dist * 0.02, dist * 6 + 40, mx / WW * 2 - 1, 1 - my / HH * 2),
               orbit(yaw * e, lerp(Math.PI / 2 - 1e-4, pitch, e), dist * lerp(1, 0.97, e)));
};
const SUN = (() => { const v = [-0.62, 0.66, -0.44], l = Math.hypot(...v); return v.map(k => k / l); })();
const SUN_VIEW = (() => {
    const r = (RY + 4) * UNIT, w = r * 1.06, n = 2, f = 6;
    const ortho = new Float32Array([1 / w, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1]);
    const l = Math.hypot(SUN[2], SUN[0]), z = SUN, x = [z[2] / l, 0, -z[0] / l];
    const y = [z[1] * x[2], z[2] * x[0] - z[0] * x[2], -z[1] * x[0]];
    return mul(ortho, new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, 0, 0, -4, 1]));
})();

/* ---- paper to window, and back ---- */
const frameOf = (b, A) => {
    const s = Math.min(A.w / (b[1] - b[0]), A.h / (b[3] - b[2]));
    return { s, x: (b[0] + b[1]) / 2 + (WW / 2 - A.x - A.w / 2) / s, y: (b[2] + b[3]) / 2 - (HH / 2 - A.y - A.h / 2) / s };
};
const between = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) });
const wanted = () => {
    if (S < 2) return frameOf(framed(S), between(G.rows, G.print, ease(clamp((S - 1) / 0.92))));
    if (mode === 'friends') return frameOf(FRIENDS, G.print);
    const f = frameOf(PRINT, G.print);
    f.s *= 1 + 0.04 * standing;
    return f;
};
const toPaper = (mx, my) => [cam.x + (mx - WW / 2) / cam.s, cam.y - (my - HH / 2) / cam.s];
const toScreen = (x, y, h = 0) => {
    const p = [x * UNIT, h * UNIT, -y * UNIT], m = VP, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * 0.5 + 0.5) * WW,
            (0.5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * 0.5) * HH, w];
};

/* ---- where the film left its dots ---- */
const LOOKOUTS = all.filter(h => !tracks[h.trail_id]);        // the viewpoints: they fade where they stand
let seats = null;
function takeSeats() {
    seats = window.AtlasFilm ? AtlasFilm.stations() : {};
    const c = frameOf(framed(0), G.rows);
    for (const h of HK) {
        // with no map to lift them from, they come from roughly where they lie in the country
        const p = seats[h.h.trail_id] || [(h.h.longitude + 128) / 62 * WW, (52 - h.h.latitude) / 28 * HH];
        h.seat = p;
        h.dot = [c.x + (p[0] - WW / 2) / c.s, c.y - (p[1] - HH / 2) / c.s];
    }
}

/* =============================================================================
   AN OPEN DAY lies on the left page: its trail in one box, its climb in the other
   ============================================================================= */
const day = q('.op-day'), CLIMB = Math.max(...HK.map(h => h.hi - h.lo));
let BOX = null;
const measureDay = () => {
    const o = pin.getBoundingClientRect();
    const of = s => { const b = q(s).getBoundingClientRect(); return { x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height }; };
    BOX = { trail: of('.d-trail'), climb: of('.d-climb') };
};
/* one ridge between two bends of the same wire, set with its middle at x, y */
function bend(r, c, d, e, x, y, k = 1) {
    const o = r * NP * 4;
    let px = 0, py = 0, mx = 0, my = 0;
    for (let j = 0; j < NP; j++) {
        const a = lerp(c.a[j], d.a[j], e), l = lerp(c.l[j], d.l[j], e) * k;
        if (j) { px += Math.cos(a) * l; py += Math.sin(a) * l; }
        P[o + j * 4] = px; P[o + j * 4 + 1] = py; P[o + j * 4 + 2] = a;
        mx += px / NP; my += py / NP;
    }
    for (let j = 0; j < NP; j++) { P[o + j * 4] += x - mx; P[o + j * 4 + 1] += y - my; }
    for (let j = 1; j < lastJ; j++) P[o + j * 4 + 2] = (P[o + j * 4 + 2] + lerp(c.a[j + 1], d.a[j + 1], e)) / 2;
}
const level = { a: new Float32Array(NP), l: new Float32Array(NP).fill(1) };
function poseDays() {
    const v = wanted(), wx = x => v.x + (x - WW / 2) / v.s, wy = y => v.y - (y - HH / 2) / v.s;
    slots.forEach((s, n) => {
        if (s.i < 0 || s.u <= 0 || !BOX) return;
        const h = HK[s.i], b = h.walkedBox, T = BOX.trail, C = BOX.climb, r = DAY0 + n * 2;
        const k = Math.min((T.w - 20) / (b[1] - b[0] || 1), (T.h - 20) / (b[3] - b[2] || 1)) / v.s;
        const e = ease(clamp(s.u / 0.66)), go = ease(clamp(s.u / 0.74)), grow = ease(clamp((s.u - 0.14) / 0.62)), line = 4.6 / v.s;
        s.x = wx(T.x + T.w / 2) - (b[0] + b[1]) / 2 * k; s.y = wy(T.y + T.h / 2) - (b[2] + b[3]) / 2 * k; s.k = k;
        bend(r, h.wound, h.walked, e, lerp(h.wound.cx, s.x, go), lerp(h.wound.cy, s.y, go), lerp(1, k, grow));
        for (let j = 0; j < NP; j++) {                        // from a ridge's thickness to a pen's, about its middle
            const o = (r * NP + j) * 4, t = lerp(h.w[j], line, ease(clamp(s.u * 1.4)));
            P[o + 3] = t; P[o] += Math.sin(P[o + 2]) * t / 2 * e; P[o + 1] -= Math.cos(P[o + 2]) * t / 2 * e;
        }
        bend(r + 1, level, level, 0, wx(C.x + C.w / 2), wy(C.y + C.h), C.w / v.s / lastJ);
        const span = Math.max(h.hi - h.lo, 60), tall = (C.h - 24) / v.s * Math.min(1, Math.sqrt((h.hi - h.lo) / CLIMB)), m = h.e.length - 1;
        for (let j = 0; j < NP; j++) {
            const f = j / lastJ * m, z = Math.min(m - 1, f | 0);
            P[((r + 1) * NP + j) * 4 + 3] = (lerp(h.e[z], h.e[z + 1], f - z) - h.lo) / span * tall + 2.5 / v.s;
        }
        setInfo(r, h, 0, h.vs, h.len); setInfo(r + 1, h, 0, 1, h.len);
        INF[r * IW * 4 + 7] = 1 - ease(clamp(s.u * 1.8));     // its strands close as it straightens
        INF[(r + 1) * IW * 4 + 7] = 0; INF[(r + 1) * IW * 4 + 14] = 1;
        s.drawn = ease(clamp((s.u - 0.60) / 0.40)); s.fine = smooth(0.86, 1, s.u);
    });
}

/* Only what has changed is worked out again and sent */
const was = {};
function pose() {
    const k = [S.toFixed(4), friendly.toFixed(4), slots.map(s => s.i + ':' + s.u.toFixed(4)), WW, HH].join();
    if (k === posed) return;
    posed = k; looked = tinted = true;
    bind(1, texP);
    const send = (from, n) => gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, from, NP, n, gl.RGBA, gl.FLOAT, P, from * NP * 4);
    if (was.S !== S) { was.S = S; shape(S); send(0, NP_); }
    if (was.friendly !== friendly) {
        was.friendly = friendly;
        COPIES.forEach((p, k) => {
            const e = ease(clamp(friendly * 1.9 - 0.9 * (k / COPIES.length))), h = HK[p.i], r = COPY0 + k;
            bend(r, h.wound, p.wound, e, lerp(h.wound.cx, p.x, e), lerp(h.wound.cy, p.y, e) + Math.sin(Math.PI * e) * 4);
            for (let j = 0; j < NP; j++) P[(r * NP + j) * 4 + 3] = lerp(h.w[j], p.w[j], e);
        });
        if (COPIES.length) send(COPY0, COPIES.length);
    }
    poseDays(); send(DAY0, DAYS * 2);
}

/* ---- who is lit and who steps back ---- */
const lit = () => (hov >= 0 ? hov : key);
function tint(dt) {
    const f = mode === 'friends' && friend >= 0 ? FR[friend] : null, theirs = f && new Set(f.ids);
    const L = mode === 'friends' ? -1 : lit(), out = new Set(slots.filter(s => s.u > 0).map(s => s.i));
    const near_ = (a, b, k) => (Math.abs(b - a) < 0.003 ? b : lerp(a, b, k));
    const set = (r, alpha, part, deep, now) => {
        const o = r * IW * 4, A = INF[o + 3], B = INF[o + 2], C = INF[o + 8];
        INF[o + 3] = alpha <= 0 || now ? alpha : near_(A || alpha, alpha, toward(dt, 11));
        INF[o + 2] = part; INF[o + 8] = now ? deep : near_(C, deep, toward(dt, 6.6));
        if (A !== INF[o + 3] || B !== INF[o + 2] || C !== INF[o + 8]) tinted = true;
    };
    for (const c of PIECES) {
        const i = c.i;
        if (S < 1) { set(c.row, c.h.f && c.h.f.grow > 0.02 ? 1 : 0, 1, 0, true); continue; }
        const alpha = out.has(i) ? 0 : open >= 0 ? (G.narrow ? 0.05 : 0.30) : theirs ? (theirs.has(i) ? 1 : 0.13)
            : L >= 0 ? (L === i ? 1 : 0.36) : year ? (c.h.y === year ? 1 : 0.2) : 1;
        set(c.row, alpha, clamp(wound - i), L === i || i === idle ? 0.8 : 0);
    }
    COPIES.forEach((p, k) => {
        const here = friendly > 0.004 ? smooth(0, 0.12, friendly * 1.9 - 0.9 * (k / COPIES.length) + 0.02) : 0;
        set(COPY0 + k, (f && p.fi !== friend ? (theirs.has(p.i) ? 0.5 : 0.12) : 1) * here, 1, 0);
    });
    slots.forEach((s, n) => {
        const on = s.u > 0;
        set(DAY0 + n * 2, on ? 1 - s.fine * 0.999 : 0, 1, 0, true);
        set(DAY0 + n * 2 + 1, on ? 1 : 0, on ? s.drawn : 0, 0, true);
    });
    if (!tinted) return;
    bind(2, texI);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, IW, ROWS, gl.RGBA, gl.FLOAT, INF);
}

/* ---- what the pointer is on ---- */
const wallTop = (r, j) => (r < NP_ ? (PIECES[r].climb[j] - TMIN + 0.34) * standing * 4.1 : 0);
const spot = (r, j) => {
    const k = (r * NP + j) * 4, t = P[k + 3] / 2, a = P[k + 2];
    return toScreen(P[k] - Math.sin(a) * t, P[k + 1] + Math.cos(a) * t, wallTop(r, j));
};
const rowOf = (i, f) => {
    const c = HK[i].pieces.reduce((a, p) => (f >= p.fa - 1e-6 ? p : a));
    return [c.row, Math.round(clamp((f - c.fa) / (c.fb - c.fa || 1)) * lastJ)];
};
function find(mx, my) {
    let best = null;
    if (standing > 0.1) {                                     // the nearest wall that covers the point
        let nearest = 1e9;
        for (let r = 0; r < NP_; r++) for (let j = 0; j < NP; j += 2) {
            const k = (r * NP + j) * 4, a = P[k + 2], t = P[k + 3], h = wallTop(r, j);
            let x = 0, lo = 1e9, hi = -1e9, w = 0;
            for (const [o, z] of [[0, 0], [1, 0], [0, h], [1, h]]) {
                const s = toScreen(P[k] - Math.sin(a) * t * o, P[k + 1] + Math.cos(a) * t * o, z);
                x += s[0] / 4; w = s[2]; lo = Math.min(lo, s[1]); hi = Math.max(hi, s[1]);
            }
            if (Math.abs(x - mx) < 7 && my > lo - 2 && my < hi + 2 && w < nearest) { nearest = w; best = [PIECES[r].i, r, j]; }
        }
        return best;
    }
    const [x, y] = toPaper(mx, my);
    let d0 = Math.max(0.5, 9 / cam.s);
    for (const c of PIECES) {
        if (c.i >= wound) continue;
        for (let j = 0, k = c.row * NP * 4; j < NP; j++, k += 4) {
            const t = P[k + 3] / 2, dx = P[k] - Math.sin(P[k + 2]) * t - x, dy = P[k + 1] + Math.cos(P[k + 2]) * t - y;
            if (dx > 9 || dx < -9) continue;
            const d = Math.hypot(dx, dy) - t * 0.8;
            if (d < d0) { d0 = d; best = [c.i, c.row, j]; }
        }
    }
    return best;
}

/* =============================================================================
   THE LEFT PAGE ANSWERS. One fixed place, never a label chasing the pointer.
   ============================================================================= */
const read = q('.op-read'), rTrail = q('.r-trail'), rDoor = q('.r-door'), sayEl = q('.op-say');
const company = w => (!w.length ? 'alone' : 'with ' + (w.length > 1 ? w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1] : w[0]));
const dateLine = k => `${formatHikeDate(k.h.date_completed)}, ${company(k.h.hiked_with)}`;
const factLine = k => `<b>${k.mi} mi</b><b>${k.h.elevation_gain.toLocaleString()} ft climbed</b>${k.v > 1 ? `<i>My ${nth(k.v)} time here</i>` : ''}`;
const drawing = (k, w, h) => {
    const b = k.box, s = Math.min(w / (b[1] - b[0] || 1), h / (b[3] - b[2] || 1)), oy = (h - (b[3] - b[2]) * s) / 2;
    return k.sx.map((x, j) => `${k.breaks.has(j) ? 'M' : 'L'}${(3 + (x - b[0]) * s).toFixed(1)} ${(oy + (b[3] - k.sy[j]) * s).toFixed(1)}`).join('');
};
let saying = '';
function say(what) {
    if (what.key === saying) return;
    saying = what.key;
    const k = what.hike === undefined ? null : HK[what.hike];
    q('.r-name').textContent = k ? k.h.trail_name : what.name;
    q('.r-date').textContent = k ? dateLine(k) : what.date;
    q('.r-more').innerHTML = k ? factLine(k) : what.more || '';
    read.style.setProperty('--ink-y', k ? yearInk(k.y) : INK.brass);
    if (k) rTrail.firstElementChild.setAttribute('d', drawing(k, rTrail.clientWidth - 6, rTrail.clientHeight));
    rTrail.style.visibility = k ? '' : 'hidden';
    rDoor.hidden = !what.door;
    if (what.door) rDoor.href = 'crew-member.html?name=' + encodeURIComponent(what.door);
}
function show(i) {
    if (i < 0 || i >= N || S < 2 || open === i) return;
    if (mode !== 'print') setMode('print');
    const k = HK[i];
    root.classList.add('is-open', 'has-opened');
    day.inert = false;
    day.style.setProperty('--ink-y', yearInk(k.y));
    q('.d-name').textContent = k.h.trail_name; q('.d-date').textContent = dateLine(k); q('.d-more').innerHTML = factLine(k);
    q('.d-log').href = 'hike.html?id=' + k.h.trail_id;
    q('.d-film').href = 'film.html?day=' + k.h.trail_id;     // it walks up to this day and waits
    measureDay();
    open = key = i; idle = -1; bead = 0;
    if (!slots.some(s => s.i === i && s.u > 0)) {
        const s = slots.reduce((a, b) => (b.u < a.u ? b : a));
        s.i = i; s.u = calm ? 1 : 1e-4;
    }
    for (const s of slots) s.to = s.i === i ? 1 : 0;
    sayEl.textContent = `Open: ${k.h.trail_name}, ${dateLine(k)}, ${k.mi} miles.`;
    wake();
}
function shut() {
    if (open < 0) return;
    open = key = hov = -1; mouse = null; still = 0;
    for (const s of slots) s.to = 0;
    root.classList.remove('is-open'); day.inert = true;
    wake();
}

/* ---- what is drawn over the print: the pointer's line, the open day, the friends ---- */
const dot = (p, r = 5) => {
    cx.fillStyle = INK.deep; cx.strokeStyle = INK.card; cx.lineWidth = 2;
    cx.beginPath(); cx.arc(p[0], p[1], r, 0, TAU); cx.fill(); cx.stroke();
};
const label = (text, x, y) => {
    cx.font = `700 14px ${BODY}`; cx.textAlign = 'center'; cx.fillStyle = INK.deep;
    cx.lineWidth = 5; cx.lineJoin = 'round'; cx.strokeStyle = INK.paper;
    cx.strokeText(text, x, y); cx.fillText(text, x, y);
};
const leader = { a: 0, p: null };
function answer(dt) {
    const free = open < 0 && dayShown < 0.02, resting = mode === 'print' && idle >= 0 && !winding && wound >= N;
    let i = mode === 'friends' || !free ? -1 : lit(), self = false;
    if (i < 0 && free && resting) { i = idle; self = true; }
    leader.a = i < 0 ? lerp(leader.a, 0, toward(dt, 9))
        : self ? smooth(0, 0.7, idleT) * (1 - smooth(5.6, 6.3, idleT)) : lerp(leader.a, 1, toward(dt, 14));
    if (mode === 'friends') {
        const f = FR[friend];
        if (f) say({ key: 'f' + friend + (friend === friendHeld), name: f.name, door: friend === friendHeld ? f.name : '',
            date: `${f.ids.length} of these ridges, walked with me`,
            more: `<b>${Math.round(f.ids.reduce((s, k) => s + HK[k].mi, 0))} mi together</b>` });
        else say({ key: 'friends', name: 'Everyone I’ve hiked with', date: 'A print each, wound only from the days we shared.',
            more: '<i>Point at one and those days light up in mine.</i>' });
    } else if (i >= 0 && !winding) say({ key: 'h' + i, hike: i });
    else if (year && mode === 'print' && wound >= N) say(YEAR_SAYS[year]);
    else if (winding || wound < N || /^[ny]/.test(saying)) {  // and still true once it is wound all the way again
        const n = Math.max(1, Math.round(wound));
        say({ key: 'n' + n, name: n === 1 ? 'My first hike' : `My first ${n} hikes`, date: `By ${formatHikeDate(HK[n - 1].h.date_completed)}`,
            more: `<b>${Math.round(HK.slice(0, n).reduce((s, h) => s + h.mi, 0))} mi</b>` });
    } else if (mode === 'side') say({ key: 'side', name: 'Every climb, standing', date: 'The higher the wall, the more that hike climbed.', more: '<i>Drag to turn it.</i>' });
    read.style.opacity = open >= 0 ? 0 : self ? 0.35 + 0.65 * leader.a : 1;
    read.style.visibility = open >= 0 ? 'hidden' : '';
    if (leader.a < 0.01 || G.narrow) return;
    if (i >= 0 && i < wound) leader.p = spot(...(hov >= 0 ? [hovRow, hovJ] : rowOf(i, self ? clamp(0.12 + idleT * 0.13) : hovF)));
    if (!leader.p || mode === 'friends') return;
    const [x, y] = leader.p, ax = G.gutter - G.pad, ay = q('.r-rule').getBoundingClientRect().top - pin.getBoundingClientRect().top;
    const turn = ax + Math.min(Math.abs(ay - y), Math.max(0, x - ax - 20)) * 0.9;
    cx.globalAlpha = leader.a; cx.lineCap = cx.lineJoin = 'round';
    for (const [color, width] of [[INK.paper, 4.5], [INK.brass, 1.2]]) {
        cx.strokeStyle = color; cx.lineWidth = width;
        cx.beginPath(); cx.moveTo(x, y); cx.lineTo(turn, y); cx.lineTo(ax, ay); cx.stroke();
    }
    dot(leader.p);
    cx.globalAlpha = 1;
}
/* how far along the open day the pointer is, on its climb or on its trail */
const onDay = m => {
    const n = slots.findIndex(s => s.i === open), c = BOX && BOX.climb;
    if (n < 0 || !c) return -1;
    if (m[1] > c.y - 14 && m[1] < c.y + c.h + 10 && m[0] > c.x - 6 && m[0] < c.x + c.w + 6) return clamp((m[0] - c.x) / c.w);
    let near_ = 50, f = -1;
    for (let j = 0; j < NP; j++) {
        const k = ((DAY0 + n * 2) * NP + j) * 4, p = toScreen(P[k], P[k + 1]), d = Math.hypot(p[0] - m[0], p[1] - m[1]);
        if (d < near_) { near_ = d; f = j / lastJ; }
    }
    return f;
};
function drawDay(dt) {
    for (const s of slots) if (s.fine > 0.01 && s.i >= 0 && s.u > 0) {      // every bend the record has, once it lies still
        const h = HK[s.i];
        cx.globalAlpha = s.fine * 0.95; cx.strokeStyle = yearInk(h.y); cx.lineWidth = 4.6; cx.lineJoin = cx.lineCap = 'round';
        cx.beginPath();
        h.sx.forEach((x, j) => {
            const p = toScreen(s.x + (x - h.walked.cx) * s.k, s.y + (h.sy[j] - h.walked.cy) * s.k);
            cx[h.breaks.has(j) ? 'moveTo' : 'lineTo'](p[0], p[1]);
        });
        cx.stroke();
    }
    cx.globalAlpha = 1;
    const s = slots.find(k => k.i === open), a = s ? smooth(0.86, 1, s.u) : 0;
    if (open < 0 || a < 0.01) return;
    const r = DAY0 + slots.indexOf(s) * 2, e = HK[open].e, c = BOX.climb;
    const at = (row, f, up) => {
        const v = clamp(f) * lastJ, j = Math.min(NP - 2, v | 0), k = (row * NP + j) * 4, t = v - j;
        return toScreen(lerp(P[k], P[k + 4], t), lerp(P[k + 1], P[k + 5], t) + (up ? lerp(P[k + 3], P[k + 7], t) : 0));
    };
    const held = mouse ? onDay(mouse) : -1;
    if (held >= 0) bead = lerp(bead, held, toward(dt, 16));
    else if (!calm) bead = (bead + dt / 14) % 1;
    cx.globalAlpha = a;
    const start = at(r, 0), v = bead * (e.length - 1), z = Math.min(e.length - 2, v | 0), crest = at(r + 1, bead, true);
    cx.lineWidth = 2; cx.strokeStyle = INK.deep; cx.fillStyle = INK.paper;
    cx.beginPath(); cx.arc(start[0], start[1], 4.5, 0, TAU); cx.fill(); cx.stroke();
    cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(...at(r + 1, bead).slice(0, 2)); cx.lineTo(crest[0], crest[1]); cx.stroke();
    dot(at(r, bead)); dot(crest, 4);
    cx.textBaseline = 'alphabetic';
    label(`${Math.round(lerp(e[z], e[z + 1], v - z)).toLocaleString()} ft`, clamp(crest[0], c.x + 26, c.x + c.w - 26), crest[1] - 10);
    cx.globalAlpha = 1;
}
function drawFriends() {
    if (friendly < 0.02) return;
    const a = smooth(0.55, 1, friendly), o = toScreen(0, 0);
    cx.lineCap = 'round';
    for (const [i, j, n] of WEB) {
        const on = friend === i || friend === j, p = toScreen(FR[i].x, FR[i].y), r = toScreen(FR[j].x, FR[j].y);
        const mx = (p[0] + r[0]) / 2, my = (p[1] + r[1]) / 2;
        cx.strokeStyle = on ? '#8a6a2c' : '#a5854a'; cx.globalAlpha = a * (friend < 0 ? 0.20 : on ? 0.9 : 0.04);
        cx.lineWidth = 0.8 + Math.sqrt(n) * 0.6;
        cx.beginPath(); cx.moveTo(p[0], p[1]);
        cx.quadraticCurveTo(mx + (mx - o[0]) * 0.42, my + (my - o[1]) * 0.42, r[0], r[1]); cx.stroke();
    }
    // the lines pass behind the prints
    cx.save(); cx.globalCompositeOperation = 'destination-out'; cx.globalAlpha = 1;
    const hole = (x, y, rx, ry) => { const c = toScreen(x, y); cx.beginPath(); cx.ellipse(c[0], c[1], rx * cam.s, ry * cam.s, 0, 0, TAU); cx.fill(); };
    hole((PRINT[0] + PRINT[1]) / 2, (PRINT[2] + PRINT[3]) / 2, (PRINT[1] - PRINT[0]) / 2 + 0.6, (PRINT[3] - PRINT[2]) / 2 + 0.6);
    for (const f of FR) hole(f.x, f.y, f.R + 0.5, f.R * Q + 0.5);
    cx.restore();
    cx.textBaseline = 'top';
    FR.forEach((f, i) => {
        const p = toScreen(f.x, f.y - f.R * Q - 0.8), knows = friend >= 0 && WEB.some(l => (l[0] === friend && l[1] === i) || (l[1] === friend && l[0] === i));
        cx.globalAlpha = a * (friend < 0 || friend === i ? 1 : knows ? 0.9 : 0.3);
        label(f.name, p[0], p[1]);
    });
    cx.globalAlpha = 1;
}
function drawFlight() {
    if (S >= 1 || !seats) return;
    const put = (p, color, r) => {
        cx.fillStyle = color; cx.strokeStyle = INK.card; cx.lineWidth = 1.5 * Math.min(1, r / 5);
        cx.beginPath(); cx.arc(p[0], p[1], r + 0.75, 0, TAU); cx.fill(); cx.stroke();
    };
    cx.globalAlpha = 1 - smooth(0.10, 0.5, S);
    if (cx.globalAlpha > 0) for (const h of LOOKOUTS) if (seats[h.trail_id]) put(seats[h.trail_id], yearInk(hikeYear(h)), 5);
    cx.globalAlpha = 1;
    for (const h of HK) {
        const f = life(h, S), r = 5 * (1 - ease(clamp(f.u / 0.34)));
        if (r > 0.1) put(f.u <= 0 ? h.seat : toScreen(...h.at), yearInk(h.y), r);
    }
}

/* =============================================================================
   THE LINE, LYING FLAT. The same miles before they were wound: the key to the
   colors, the way to any day, and the way back through the years.
   ============================================================================= */
const lineEl = q('.op-line-flat canvas'), lx = lineEl.getContext('2d'), knob = q('.op-knob'), yearsEl = q('.op-years');
const THICKEST = Math.max(...HK.map(h => TMIN + (h.hi - h.lo) * TK)), YEARS = [...new Set(HK.map(h => h.y))], YEAR_SAYS = {};
let X = [], lineWas = '';
knob.setAttribute('aria-valuemax', N);
for (const y of YEARS) {
    const walked = HK.filter(h => h.y === y), n = walked.length, sum = f => walked.reduce((s, h) => s + f(h), 0);
    const b = document.createElement('button');
    YEAR_SAYS[y] = { key: 'y' + y, name: String(y), date: `${n} ${n === 1 ? 'hike' : 'hikes'}`,
        more: `<b>${Math.round(sum(h => h.mi))} mi</b><b>${sum(h => h.h.elevation_gain).toLocaleString()} ft climbed</b>` };
    b.type = 'button'; b.style.setProperty('--ink-y', yearInk(y));
    b.innerHTML = `<b>${y}</b><span>${n} ${n === 1 ? 'hike' : 'hikes'}</span>`;
    const on = v => () => { year = v || yearHeld; hov = key = -1; wake(); };
    b.addEventListener('pointerenter', on(y)); b.addEventListener('focus', on(y));
    b.addEventListener('pointerleave', on(0)); b.addEventListener('blur', on(0));
    b.addEventListener('click', () => {                       // a press keeps the year lit, a second lets it go
        yearHeld = yearHeld === y ? 0 : y;
        [...yearsEl.children].forEach((c, i) => c.setAttribute('aria-pressed', YEARS[i] === yearHeld));
        shut(); if (mode !== 'print') setMode('print');
        year = yearHeld || y; wake();
    });
    b.setAttribute('aria-pressed', 'false');
    yearsEl.append(b);
}
function layLine() {
    const w = lineEl.clientWidth, h = lineEl.clientHeight, yearGap = 13, gap = 1.1;
    lineEl.width = w * DPR; lineEl.height = h * DPR;
    const k = (w - yearGap * (YEARS.length - 1) - gap * (N - YEARS.length)) / MILES;
    let x = 0;
    X = HK.map((q_, i) => {
        if (i) x += q_.y !== HK[i - 1].y ? yearGap : gap;
        const a = x;
        x += q_.mi * k;
        return [a, x];
    });
    const starts = YEARS.map(y => X[HK.findIndex(h_ => h_.y === y)][0]);
    [...yearsEl.children].forEach((b, i) => {
        b.style.left = starts[i] + 'px';
        b.classList.toggle('is-tight', (starts[i + 1] ?? w) - starts[i] < 118);   // room for the count, or only the year
    });
    lineWas = '';
}
function drawLine() {
    const L = open >= 0 ? open : mode === 'friends' ? -1 : lit(), self = L < 0 && mode === 'print' ? idle : -1;
    const theirs = mode === 'friends' && friend >= 0 ? new Set(FR[friend].ids) : null;
    const k = [L, self, year, wound.toFixed(2), friend, mode, lineEl.width, S.toFixed(3)].join();
    if (k === lineWas) return;
    lineWas = k;
    const w = lineEl.clientWidth, h = lineEl.clientHeight, inked = clamp((S - 1.1) / 0.8) * w, tall = (h - 3) / THICKEST;
    lx.setTransform(DPR, 0, 0, DPR, 0, 0); lx.clearRect(0, 0, w, h);
    lx.save(); lx.beginPath(); lx.rect(0, 0, inked, h); lx.clip();      // it inks itself while the print winds
    HK.forEach((d, i) => {
        const [a, b] = X[i], n = Math.max(2, Math.ceil((b - a) / 1.5));
        lx.globalAlpha = i >= wound ? 0.16 : L >= 0 ? (L === i ? 1 : 0.3) : theirs ? (theirs.has(i) ? 1 : 0.16) : year ? (d.y === year ? 1 : 0.2) : 0.92;
        lx.fillStyle = yearInk(d.y);
        lx.beginPath(); lx.moveTo(a, h);
        for (let j = 0; j <= n; j++) lx.lineTo(lerp(a, b, j / n), h - d.T(j / n) * tall);
        lx.lineTo(b, h); lx.fill();
        if (i === L || i === self) { lx.globalAlpha = 1; lx.fillStyle = INK.deep; lx.fillRect(a, h - 2, Math.max(2, b - a), 2); }
    });
    lx.restore();
    const n = clamp(Math.ceil(wound) - 1, 0, N - 1), count = Math.max(1, Math.round(wound));
    knob.style.transform = `translateX(${Math.min(lerp(X[n][0], X[n][1], clamp(wound - n)), inked).toFixed(1)}px)`;
    knob.setAttribute('aria-valuenow', count);
    knob.setAttribute('aria-valuetext', `${count} hikes, by ${formatHikeDate(HK[count - 1].h.date_completed)}`);
}
const lineAt = e => {
    const x = e.clientX - lineEl.getBoundingClientRect().left;
    let d0 = 1e9, i = 0;
    X.forEach(([a, b], k) => { const d = x < a ? a - x : x > b ? x - b : 0; if (d < d0) { d0 = d; i = k; } });
    return [i, x];
};
lineEl.addEventListener('pointermove', e => {
    if (S < 2 || winding || mode === 'friends') return;
    const [i, x] = lineAt(e);
    if (open >= 0) return;
    mouse = null; hov = -1; key = i; hovF = clamp((x - X[i][0]) / (X[i][1] - X[i][0] || 1));
    wake();
});
lineEl.addEventListener('pointerleave', () => { if (open < 0) { key = -1; wake(); } });
lineEl.addEventListener('click', e => { const [i] = lineAt(e); if (i < wound) show(i); });
const windBackTo = n => { shut(); if (mode !== 'print') setMode('print'); windTo = clamp(Math.round(n), 1, N); wake(); };
knob.addEventListener('pointerdown', e => {
    knob.setPointerCapture(e.pointerId); winding = true; windBackTo(windTo);
    e.preventDefault(); knob.focus({ preventScroll: true });
});
knob.addEventListener('pointermove', e => { if (winding) { const [i, x] = lineAt(e); windBackTo(x < X[i][0] ? i : i + 1); } });
for (const k of ['pointerup', 'pointercancel']) knob.addEventListener(k, () => { winding = false; wake(); });
knob.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10, Home: -N, End: N }[e.key];
    if (d) { e.preventDefault(); windBackTo(windTo + d); }
});

/* =============================================================================
   DRAWING
   ============================================================================= */
function draw() {
    const e = ease(standing);
    VP = viewOf(cam, e);
    const k = [cam.s, cam.x, cam.y, yaw * e, pitch * e, e, friendly, WW, HH].join();
    if (!tinted && k === shown) return;                       // nothing moved: the picture stands
    tinted = false; shown = k;
    const Z = e * 4.1, solid = e > 0.01;
    const rows = p => {
        bind(1, texP); gl.uniform1i(p.U.tP, 1); bind(2, texI); gl.uniform1i(p.U.tI, 2);
        gl.uniform1f(p.U.Z, Z); gl.uniform1f(p.U.U, UNIT); gl.uniform1f(p.U.Rl, smooth(0.15, 0.7, e));
    };
    const lights = p => {
        gl.useProgram(p.p);
        gl.uniformMatrix4fv(p.U.VP, false, VP); gl.uniformMatrix4fv(p.U.SM, false, SUN_VIEW); gl.uniform3fv(p.U.sunD, SUN);
        gl.uniform3f(p.U.sunC, 1.22, 1.14, 0.98); gl.uniform3f(p.U.skyC, 0.46, 0.48, 0.52); gl.uniform3f(p.U.gndC, 0.22, 0.18, 0.12);
        bind(4, texS); gl.uniform1i(p.U.shT, 4);
    };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    if (solid) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuffer); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
        gl.useProgram(shade.p); rows(shade); gl.uniformMatrix4fv(shade.U.VP, false, SUN_VIEW); gl.uniform1i(shade.U.first, 0);
        gl.bindVertexArray(ribbon.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, ribbon.n, NP_);
        gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (solid) {                                              // its shadow on the page, then the block it is cut from
        lights(floor); gl.uniform1f(floor.U.U, UNIT); gl.uniform1f(floor.U.Z, Z);
        gl.uniform1f(floor.U.al, e); gl.uniform1f(floor.U.desk, 1);
        gl.depthMask(false); gl.bindVertexArray(desk.v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthMask(true);
        const y = (HK[N - 1].y - 2022) * 3, dim = clamp(1 - Math.max(INF[3], INF[(NP_ - 1) * IW * 4 + 3])) * 0.8;
        gl.uniform1f(floor.U.desk, 0); gl.uniform1f(floor.U.al, smooth(0.2, 0.8, e));
        gl.uniform3fv(floor.U.pl, [0.34, 0.29, 0.22].map((v, i) => lerp(pal[y + i] * 0.30 + 0.035, v, dim)));
        gl.bindVertexArray(block.v); gl.drawArrays(gl.TRIANGLES, 0, block.n);
    } else gl.disable(gl.DEPTH_TEST);
    lights(ridge); rows(ridge);
    gl.uniform1f(ridge.U.solid, smooth(0, 0.4, e)); gl.uniform3fv(ridge.U.pal, pal); gl.bindVertexArray(ribbon.v);
    const put = (first, n) => { gl.uniform1i(ridge.U.first, first); gl.drawArraysInstanced(gl.TRIANGLES, 0, solid ? ribbon.n : TOP_ONLY, n); };
    put(0, NP_);
    if (friendly > 0.004 && COPIES.length) put(COPY0, COPIES.length);
    if (slots.some(s => s.u > 0)) { gl.disable(gl.DEPTH_TEST); put(DAY0, DAYS * 2); }
    gl.disable(gl.BLEND);
}
const wipe = () => {
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); shown = posed = '';
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, ov.width, ov.height);
};

/* =============================================================================
   ONE FRAME
   ============================================================================= */
const FIRST = 1.5, SECOND = 2.3;      // seconds for each half, when nobody hurries it
const unset = () => { shut(); if (mode !== 'print') setMode('print'); wound = windTo = N; };
const setGoal = to => {               // with motion turned off it is simply one or the other
    goal = to;
    if (!calm || !landed()) return;
    if (S > to) unset();
    S = to;
};
let parked = false;
function heed() {                     // the reader scrolled
    if (parked) { wake(); return; }
    const p = progress();
    if (p < 0.015) setGoal(0);
    else if (landed()) { if (p > STARTS_AT) setGoal(2); } else if (p > FILM_ENDS_AT) { finishFilm(); setGoal(2); }
    wake();
}
function travelOn(dt) {
    if (S < goal && landed()) {
        const p = progress(), hurry = 1 + 2.2 * clamp((p - 0.45) / 0.55);
        if (!seats) takeSeats();
        S = p > 1.6 ? 2 : Math.min(goal, S + dt * hurry / (S < 1 ? FIRST : SECOND));
    } else if (S > goal) {
        unset();
        S = Math.max(goal, S - dt * 2.1 / (S <= 1 ? FIRST : SECOND));
        if (S < 1 && !seats) { takeSeats(); was.S = null; }
    }
}
const slide = (v, up, dt, secs) => clamp(v + (up ? dt : -dt) / secs);
function look(dt) {
    if (!mouse) { hov = -1; friend = friendHeld; return; }
    if (drag || S < 2 || !(looked || mode === 'side')) return;
    looked = false;
    if (open >= 0) { hov = -1; return; }
    if (mode === 'friends') {
        const [x, y] = toPaper(...mouse);
        let d0 = 1e9;
        hov = -1; friend = friendHeld;
        FR.forEach((f, n) => { const d = Math.hypot(f.x - x, f.y - y - 0.8); if (d < f.r + 0.4 && d < d0) { d0 = d; friend = n; } });
        return;
    }
    const f = find(...mouse);
    hov = f ? f[0] : -1;
    if (!f) return;
    [, hovRow, hovJ] = f; key = -1;
    hovF = lerp(PIECES[hovRow].fa, PIECES[hovRow].fb, hovJ / lastJ);
}
function readItself(dt) {
    const quiet = !calm && S >= 2 && mode === 'print' && open < 0 && !mouse && key < 0 && !year && !winding && wound >= N && !q(':focus-visible');
    if (!quiet) { still = 0; idle = -1; return; }
    still += dt;
    if (still < 1.2) return;
    if (idle < 0) { idle = Math.floor(N * 0.93) % N; idleT = 0; }
    idleT += dt;
    if (idleT > 6.4) { idle = (idle + 37) % N; idleT = 0; }
}
function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now; time += dt;
    travelOn(dt);
    const set = S >= 2, here = open < 0 && set;
    friendly = slide(friendly, mode === 'friends' && here, dt, calm ? 0.01 : mode === 'friends' ? 2.4 : 1.0);
    standing = slide(standing, mode === 'side' && here, dt, calm ? 0.01 : 1.4);
    wound = Math.abs(windTo - wound) < 0.02 ? windTo : lerp(wound, windTo, toward(dt, 9));
    for (const s of slots) if (s.i >= 0) { s.u = slide(s.u, s.to, dt, calm ? 0.01 : s.to ? 1.35 : 1.0); if (s.u <= 0 && !s.to) s.i = -1; }
    dayShown = slide(dayShown, open >= 0 && slots.some(s => s.i === open && s.u > 0.55), dt, 0.35);
    day.style.opacity = dayShown; day.style.visibility = dayShown > 0 ? 'visible' : 'hidden';
    const v = wanted();
    if (!cam || !set || calm) cam = { ...v };
    else {
        const k = toward(dt, 5.5);
        cam.s = Math.exp(lerp(Math.log(cam.s), Math.log(v.s), k)); cam.x = lerp(cam.x, v.x, k); cam.y = lerp(cam.y, v.y, k);
        if (Math.abs(cam.s - v.s) > 0.002) looked = true; else cam = { ...v };
    }
    if (!drag) { yaw += spinV * dt; spinV *= Math.exp(-dt * 2.4); }
    if (drift && !calm) yaw = lerp(yaw, 0.55 * Math.sin(time * 0.11), toward(dt, 0.8));
    VP = viewOf(cam, ease(standing));
    look(dt); readItself(dt);
    cv.style.cursor = drag ? 'grabbing' : open >= 0 ? '' : hov >= 0 || (mode === 'friends' && mouse && friend >= 0) ? 'pointer' : mode === 'side' ? 'grab' : '';
    if (window.AtlasFilm) AtlasFilm.lift(S > 0);              // its dots are on this page now
    stagecraft();
    if (S > 0) {
        pose(); tint(dt); draw();
        cx.setTransform(DPR, 0, 0, DPR, 0, 0); cx.clearRect(0, 0, WW, HH);
        drawFriends(); drawFlight();
        if (set) { answer(dt); drawDay(dt); }
        drawLine();
    } else { wipe(); seats = null; }
    if ((S > 0 || goal > 0) && seen) raf = requestAnimationFrame(frame);
}
function wake() { if (!raf && seen) { last = performance.now(); raf = requestAnimationFrame(frame); } }

/* =============================================================================
   THE TABS, THE POINTER AND THE KEYS
   ============================================================================= */
function setMode(m) {
    if (mode === m) return;
    shut();
    mode = m; root.dataset.mode = m;
    drift = true; pitch = 0.62; spinV = 0; friendHeld = friend = key = idle = -1; year = m === 'print' ? yearHeld : 0;
    if (m !== 'print') windTo = N;
    for (const b of qa('.op-tabs button')) {
        const on = b.dataset.view === m || (b.dataset.view === 'print' && (b.dataset.of === 'lie' ? m !== 'side' : m !== 'friends'));
        b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on);
    }
    wake();
}
qa('.op-tabs button').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.view !== 'print') setMode(b.dataset.view);
    else if (mode === (b.dataset.of === 'lie' ? 'side' : 'friends')) setMode('print');
}));
const pointAt = e => { const r = pin.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
cv.addEventListener('pointermove', e => {
    const p = pointAt(e);
    if (drag) {
        far = Math.max(far, Math.hypot(p[0] - drag.x, p[1] - drag.y));
        if (far > 4) {
            const y = drag.yaw + (p[0] - drag.x) * 0.005;
            spinV = clamp((y - yaw) / 0.016, -2, 2) * 0.5 + spinV * 0.5;
            yaw = y; pitch = clamp(drag.pitch + (p[1] - drag.y) * 0.004, 0.24, 1.3); drift = false;
        }
    }
    mouse = p; looked = true;
    if (open < 0) key = -1;
    wake();
});
cv.addEventListener('pointerleave', () => { if (!drag) { mouse = null; wake(); } });
cv.addEventListener('pointerdown', e => {
    mouse = pointAt(e); looked = true; far = 0;
    drag = mode === 'side' && open < 0 ? { x: mouse[0], y: mouse[1], yaw, pitch } : null;
    if (drag) { spinV = 0; cv.setPointerCapture(e.pointerId); }
    wake();
});
for (const k of ['pointerup', 'pointercancel']) cv.addEventListener(k, () => { drag = null; });
cv.addEventListener('click', e => {
    if (far > 4 || S < 2) return;
    const m = mouse = pointAt(e);
    if (open >= 0) {                                          // another ridge opens instead; bare paper closes
        if (onDay(m) >= 0) return;
        const f = m[0] > G.gutter ? find(...m) : null;
        if (f && f[0] !== open) show(f[0]); else if (m[0] > G.gutter) shut();
        return;
    }
    looked = true; look(0);
    if (mode === 'friends') { friendHeld = friend === friendHeld ? -1 : friend; wake(); return; }
    if (hov >= 0) show(hov);
});
/* one Tab stop, and the arrows walk from hike to hike, or from friend to friend */
function step(d) {
    if (S < 2) return;
    mouse = null; hov = -1;
    if (mode === 'friends') {
        friendHeld = friend = clamp((friendHeld < 0 ? (d > 0 ? -1 : FR.length) : friendHeld) + d, 0, FR.length - 1);
        sayEl.textContent = `${FR[friend].name}, ${FR[friend].ids.length} of these hikes together.`;
        wake(); return;
    }
    const from = open >= 0 ? open : key >= 0 ? key : d > 0 ? -1 : Math.round(wound);
    key = clamp(from + d, 0, Math.round(wound) - 1); hovF = 0.5;
    if (open >= 0) show(key);
    else sayEl.textContent = `${HK[key].h.trail_name}, ${formatHikeDate(HK[key].h.date_completed)}, ${HK[key].mi} miles. Hike ${key + 1} of ${N}.`;
    wake();
}
root.addEventListener('keydown', e => {
    if (e.target !== cv && !day.contains(e.target)) return;
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, PageDown: 10, PageUp: -10, Home: -N, End: N }[e.key];
    if (d) { e.preventDefault(); step(d); }
    else if ((e.key === 'Enter' || e.key === ' ') && e.target === cv) {
        e.preventDefault();
        if (open >= 0) shut(); else if (mode !== 'friends' && lit() >= 0) show(lit());
    }
});
/* heard from anywhere, because Zen on a Mac does not focus a button that is clicked */
document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !seen || S < 2) return;
    if (open >= 0) { const had = root.contains(document.activeElement); shut(); if (had) cv.focus({ preventScroll: true }); }
    else if (mode !== 'print') setMode('print');
});
cv.addEventListener('blur', () => { if (open < 0) key = -1; });
q('.d-shut').addEventListener('click', shut);
q('.d-prev').addEventListener('click', () => step(-1));
q('.d-next').addEventListener('click', () => step(1));

/* =============================================================================
   READY
   ============================================================================= */
q('.op-count').innerHTML = `<span>${N} hikes</span><span>${Math.round(MILES)} miles</span><span>one line</span>`;
layout(); layLine();
{   /* The rehearsal: everything drawn once, unseen, because the film is playing
       behind it. Unseen twice over: the stylesheet hides both canvases until the
       move begins, and each drawing is wiped before the browser gets a turn. */
    const real = S;
    for (const [s, up] of [[2, 0], [2, 1], [1, 0], [2, 0]]) {
        S = s; standing = up; cam = { ...wanted() }; tinted = true;
        pose(); tint(1); draw(); gl.flush(); wipe();
        await breathe();
    }
    S = real; standing = 0; cam = null; was.S = null;
}
let fitting = 0;
new ResizeObserver(() => {
    clearTimeout(fitting);
    fitting = setTimeout(() => {
        layout(); layLine(); cam = null; seats = null; drawnS = null; posed = shown = ''; saying = '';
        if (S > 0 && S < 1) { takeSeats(); was.S = null; }
        if (open >= 0) measureDay();
        wake();
    }, 60);
}).observe(pin);
cv.addEventListener('webglcontextlost', () => {               // rare, and the page must not be left blank
    S = goal = 0; stagecraft(); root.classList.add('no-print');
});

if (finished) {                                               // unless the browser put them back at the very top
    S = goal = progress() > 0.015 ? 2 : 0;
    drawnS = null; stagecraft();
    root.classList.remove('is-back');
} else heed();
if (S === 2 && kept) {                                        // the same day still open, or the same friends still out
    const i = HK.findIndex(k => k.h.trail_id === kept.open);
    if (i >= 0) { show(i); for (const s of slots) if (s.i === i) s.u = 1; dayShown = 1; }
    else if (kept.mode && kept.mode !== 'print') {
        setMode(kept.mode);
        if (mode === 'friends') { friendly = 1; friendHeld = friend = FR.findIndex(f => f.name === kept.friend); } else standing = 1;
    }
}
report = () => ({ done: S >= 2, mode, open: open >= 0 ? HK[open].h.trail_id : null, friend: friendHeld >= 0 ? FR[friendHeld].name : null });
new IntersectionObserver(list => { seen = list[list.length - 1].isIntersecting; if (seen) heed(); }).observe(pin);
addEventListener('scroll', () => { if (seen) heed(); }, { passive: true });
root.classList.add('is-ready');
/* The measuring scripts' way in, as the film keeps ?q= and the map keeps ?leg=.
   park(0.5) holds the move at that moment; park(null) lets it go. */
window.AtlasTrailprint = {
    get at() { return { S, goal, mode, open, hov, friend, wound, standing, friendly, ridges: NP_, G }; },
    show, setMode,
    park(s) { parked = s !== null; if (parked) { if (s < 1 && !seats) takeSeats(); S = goal = s; } heed(); }
};
})().catch(e => {
    // A page that cannot be made is left out, as it is without WebGL2
    console.error('the trailprint could not be drawn:', e);
    S = 0; stagecraft();
    root.classList.remove('is-back');
    root.classList.add('no-print');
});
})();
