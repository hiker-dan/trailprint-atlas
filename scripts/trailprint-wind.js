/**
 * THE WINDING — the arithmetic of the trailprint, and nothing else. No page, no
 * canvas, no data file: hikes go in, curves come out. scripts/trailprint.js
 * draws what this works out, and so does The Film (scripts/film.js), whose
 * opening print is this same one.
 *
 * Every hike is laid end to end as one line, and the line is wound round a
 * spool from the middle out, in the order walked. A mile is always the same
 * length (UPM) and a climb makes the line thicker, so each ridge pushes the
 * ones outside it outward, which is what makes the shape a fingerprint and not
 * a set of circles. It was approved by eye (Danny, December 2026), so treat the
 * numbers below as drawn, not derived.
 *
 * A hike here is { mi, T, y, v }: miles, T(f) the line's thickness at a fraction
 * f of the way along, the year, and which visit to that trail this was.
 */
const TrailprintWind = (() => {
    'use strict';

    const TAU = Math.PI * 2;
    const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
    const lerp = (a, b, t) => a + (b - a) * t;
    const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

    const NP = 128;                 // points kept per ridge
    const UPM = 7.2;                // units of line per mile
    const GAP = 0.50;               // the paper between one ridge and the next
    const TMIN = 0.36;              // how thick a perfectly flat walk is
    const TK = 1.85 / 2200;         // thickness added per foot climbed
    const Q = 1.27;                 // the print is this much taller than it is wide
    const YEAR_GAP = 3.2;           // the paper a New Year leaves

    // ---- a trail walked again opens into strands ------------------------------
    // Two on the second visit, three on the third, never more than four. HOLE is
    // the paper between strands, STR the ink each one adds. A stroll under half a
    // mile is too short to split and still read as a ridge.
    const HOLE = 0.34, STR = 0.17;
    const strands = (visit, len) => Math.max(1, Math.min(visit || 1, 4, 1 + Math.floor(len / 3)));

    /** How far open gap k of v strands is, u along a ridge of this length. The
        shader in trailprint.js holds the same sum; change them together. */
    function opening(k, v, u, len) {
        const taper = Math.min(2.3, len * 0.34), e = Math.min(0.35, len * 0.06);
        const from = (0.03 + 0.055 * (k - 1)) * len + e;
        const to = len - (0.03 + 0.055 * (v - 1 - k)) * len - e;
        if (u <= from || u >= to) return 0;
        const n = Math.max(1, Math.round((to - from) / 13)), each = (to - from) / n;
        const x = clamp((u - from) / each, 0, n), cell = Math.floor(Math.min(x, n - 1e-4));
        return Math.pow(smooth(0, taper, Math.min(x - cell, cell + 1 - x) * each), 0.7);
    }
    const swell = (v, u, len) => {
        let s = 0;
        for (let k = 1; k < v; k++) s += opening(k, v, u, len);
        return s * (HOLE + STR);
    };

    // ---- the spool ------------------------------------------------------------
    // An oval at the core that leans and turns egg-shaped as it grows. The radius
    // is r(1 + k(r) g(angle)), so every ridge still circles the middle once a lap.
    const NB = 720;
    const lean = p => 0.085 * Math.cos(2 * (p - 1.02)) - 0.05 * Math.sin(p + 0.3) + 0.016 * Math.cos(3 * p + 0.5);
    const LEAN = new Float32Array(NB + 1), LEAN_D = new Float32Array(NB + 1);
    for (let i = 0; i <= NB; i++) {
        const p = i / NB * TAU;
        LEAN[i] = lean(p);
        LEAN_D[i] = (lean(p + 1e-3) - lean(p - 1e-3)) / 2e-3;
    }
    const KERNEL = [];              // the hand that smooths one lap's outline for the next
    for (let k = -12; k <= 12; k++) KERNEL.push(Math.exp(-k * k / 40));
    const KERNEL_SUM = KERNEL.reduce((a, b) => a + b);

    /**
     * Winds hikes one after another round the spool. Returns { out, rmax }: for
     * each hike its inner edge as { X, Y }, y upward.
     */
    function wind(hikes, { r0 = 0.7, end = 0.62, phi0 = 1.9 } = {}) {
        const now = new Float32Array(NB).fill(r0);      // the outline as this lap leaves it
        const before = new Float32Array(NB).fill(r0);   // and as the last lap left it
        const out = [], ds = 0.12;
        let psi = 0, rmax = r0, r = null, last = -1;
        let g = 0, kd = 0, C = 0, S = 0, T = 1;
        const at = () => {
            const ph = phi0 - psi, v = ((ph / TAU % 1) + 1) % 1 * NB, i = v | 0, f = v - i;
            g = LEAN[i] + (LEAN[i + 1] - LEAN[i]) * f;
            const gd = LEAN_D[i] + (LEAN_D[i + 1] - LEAN_D[i]) * f;
            const R = r ?? r0, kr = R / (R + 8);
            kd = 8 / (R + 8) / (R + 8);
            C = Math.cos(ph); S = Math.sin(ph);
            const q = 1 + kr * g, dq = kr * gd / q;
            T = Math.hypot(dq * C - S, Q * (dq * S + C));
            return q;
        };
        const wrap = b => ((b % NB) + NB) % NB;
        const edge = p => {
            let s = 0;
            const c = Math.round(p / TAU * NB);
            for (let k = -12; k <= 12; k++) {
                let m = 0;
                for (let d = -3; d <= 3; d += 3) {
                    const b = c + k + d, i = wrap(b);
                    m = Math.max(m, b <= last ? before[i] : now[i]);
                }
                s += m * KERNEL[k + 12];
            }
            return s / KERNEL_SUM;
        };
        const put = (p, v) => {
            const c = Math.round(p / TAU * NB);
            for (let b = last + 1; b <= c; b++) { const i = wrap(b); before[i] = now[i]; now[i] = v; }
            last = Math.max(last, c);
        };
        const go = (d, t) => {
            const q = at(), st = Math.sqrt((q + r * kd * g) * Q / T);
            put(psi, r + t / st);
            psi += d / Math.max(r * q * T, 0.25);
        };
        const seat = () => {
            const q = edge(psi) + GAP;
            r = r == null ? q : r + (q - r) * clamp(0.75 / r, 0.22, 0.6);
        };
        hikes.forEach((h, hi) => {
            const len = h.mi * UPM, n = Math.max(8, Math.round(len / ds)), v = strands(h.v, len);
            const X = [], Y = [];
            for (let i = 0; i <= n; i++) {
                const t = h.T(i / n) + (v > 1 ? swell(v, i / n * len, len) : 0);
                seat();
                const q = at() * r;
                X.push(q * C); Y.push(Q * q * S);
                rmax = Math.max(rmax, r + t);
                go(i < n ? len / n : 0, t);
            }
            out.push({ X, Y });
            const next = hikes[hi + 1], newYear = h.y && next && next.y !== h.y;
            const gap = newYear ? Math.max(end, YEAR_GAP * Math.min(1, r / 6)) : end;
            for (let s = 0; s < gap; s += 0.05) { seat(); go(0.05, TMIN * 0.5); }
        });
        return { out, rmax };
    }

    /** A line re-measured into n points evenly spaced along it. */
    function resample(X, Y, n) {
        const m = X.length, D = [0], x = new Float32Array(n), y = new Float32Array(n);
        for (let i = 1; i < m; i++) D.push(D[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]));
        for (let j = 0, k = 0; j < n; j++) {
            const s = j / (n - 1) * D[m - 1];
            while (k < m - 2 && D[k + 1] < s) k++;
            const t = (s - D[k]) / ((D[k + 1] - D[k]) || 1);
            x[j] = lerp(X[k], X[k + 1], t); y[j] = lerp(Y[k], Y[k + 1], t);
        }
        return [x, y];
    }

    /** An angle brought to within half a turn of the one before it. */
    const unwrap = (a, near) => {
        while (a - near > Math.PI) a -= TAU;
        while (a - near < -Math.PI) a += TAU;
        return a;
    };

    /** A curve as headings and step lengths, so it can unbend and re-bend like wire. */
    function wire(x, y) {
        const n = x.length, a = new Float32Array(n), l = new Float32Array(n);
        let cx = 0, cy = 0, mean = 0;
        for (let j = 1; j < n; j++) {
            const t = Math.atan2(y[j] - y[j - 1], x[j] - x[j - 1]);
            a[j] = j > 1 ? unwrap(t, a[j - 1]) : t;
            l[j] = Math.hypot(x[j] - x[j - 1], y[j] - y[j - 1]);
            mean += a[j];
        }
        a[0] = a[1];
        const turns = Math.round(mean / (n - 1) / TAU) * TAU;
        for (let j = 0; j < n; j++) { a[j] -= turns; cx += x[j] / n; cy += y[j] / n; }
        return { a, l, cx, cy };
    }

    return { NP, UPM, GAP, TMIN, TK, Q, TAU, YEAR_GAP, HOLE, STR,
             clamp, lerp, smooth, unwrap, strands, opening, swell, wind, resample, wire };
})();
