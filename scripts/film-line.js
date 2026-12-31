/**
 * THE LINE WALKERS — one brush stroke, never lifted. The trail comes along the
 * ground, turns up a leg, crosses at the hips, goes up the chest, round the head,
 * down the back and the pack, crosses again, comes down the other leg and is the
 * trail once more. Copied from the version Danny approved in December 2026, line
 * for line; it is not to be redesigned.
 *
 * Everything is a list of points run through one smooth curve and inked with a
 * soft brush whose pressure is real: heavy on the leg that carries the weight, a
 * hair where a foot has left the ground. Because every shape is only a line,
 * arriving and leaving are the line gathering slack and being pulled straight.
 *
 * Three things decide how somebody looks: their body (BODY, theirs for good),
 * their kit (the day's, from film-day.js), and how the moment feels (S.N, which
 * bends the walk). Body points are measured from the hips in standard-person
 * heights, x forward, y up: [x, y, pressure, 1 = a corner].
 *
 * draw(c, S) is handed the party, the ground and the hour by film-people.js.
 */
const FilmLine = (() => {
'use strict';
const { TAU, clamp, lerp, smooth } = TrailprintWind;
const { hash, rgb, css, mix } = FilmInk;

const CREAM = [251, 245, 230],
    SOOT = [34, 28, 24],
    fr = x => x - Math.floor(x),
    io = u => {u = clamp(u); return u*u*(3 - 2*u);},
    io5 = u => {u = clamp(u); return u*u*u*(u*(u*6 - 15) + 10);},
    bell = (u, a = .24, b = .26) => io5(u/a)*(1 - io5((u - 1 + b)/b));
const rot = (x, y, a, cx = 0, cy = 0) => {
    const s = Math.sin(a), k = Math.cos(a);
    x -= cx;
    y -= cy;
    return [cx + x*k - y*s, cy + x*s + y*k];
};

/* ---- a smooth curve through points, laid down in even steps ---- */
const MAX = 1500,
    line = () => ({x: new Float32Array(MAX), y: new Float32Array(MAX), w: new Float32Array(MAX), n: 0});
function run(P, o, step, close) {
    const m = P.length;
    let n = 0;
    const tx = [], ty = [], L = [];
    for (let i = 0; i < m - 1; i++) L.push(Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) || 1e-4);
    for (let i = 0; i < m; i++) {
        const a = i ? L[i - 1] : 0, b = i < m - 1 ? L[i] : 0;
        let x = 0, y = 0;
        if (i && i < m - 1) {
            const u = b/(a*(a + b)), v = a/(b*(a + b));
            x = (P[i][0] - P[i - 1][0])*u + (P[i + 1][0] - P[i][0])*v;
            y = (P[i][1] - P[i - 1][1])*u + (P[i + 1][1] - P[i][1])*v;
        } else if (i) {x = P[i][0] - P[i - 1][0]; y = P[i][1] - P[i - 1][1];} else {x = P[1][0] - P[0][0]; y = P[1][1] - P[0][1];}
        const q = Math.hypot(x, y) || 1;
        tx.push(x/q);
        ty.push(y/q);
    }
    for (let i = 0; i < m - 1; i++) {
        const A = P[i], B = P[i + 1], l = L[i], h = l*.36, k = Math.max(1, Math.min(60, Math.ceil(l/step)));
        let ax = tx[i], ay = ty[i], bx = tx[i + 1], by = ty[i + 1];
        const cx = (B[0] - A[0])/l, cy = (B[1] - A[1])/l;
        if (A[3]) {ax = cx; ay = cy;}
        if (B[3]) {bx = cx; by = cy;}
        const x1 = A[0] + ax*h, y1 = A[1] + ay*h, x2 = B[0] - bx*h, y2 = B[1] - by*h, w0 = A[2] ?? 1, w1 = B[2] ?? 1;
        for (let j = i ? 1 : 0; j <= k && n < MAX; j++) {
            const t = j/k, s = 1 - t, a = s*s*s, b = 3*s*s*t, c = 3*s*t*t, d = t*t*t;
            o.x[n] = a*A[0] + b*x1 + c*x2 + d*B[0];
            o.y[n] = a*A[1] + b*y1 + c*y2 + d*B[1];
            o.w[n] = w0 + (w1 - w0)*(t*t*(3 - 2*t));
            n++;
        }
    }
    o.n = n;
    return o;
}

/* ---- the brush: one path, the width of the pressure, plus e all round ---- */
function brush(c, o, a, b, wb, e = 0, taper = 0) {
    const X = o.x, Y = o.y, W = o.w;
    b = Math.min(b, o.n - 1);
    if (b - a < 1) return;
    let s = a;
    const RX = brush.x, RY = brush.y;
    const hw = i => {
        let r = .5*wb*W[i];
        if (e) {
            let k = e;
            if (taper) k *= clamp(Math.min(i - a, b - i)/taper);
            r += k;
        }
        return r;
    };
    const strip = (s, f) => {
        if (f <= s) return;
        let m = 0;
        for (let i = s; i <= f; i++) {
            const p = i > s ? i - 1 : i, q = i < f ? i + 1 : i;
            let dx = X[q] - X[p], dy = Y[q] - Y[p];
            const l = Math.hypot(dx, dy) || 1, r = hw(i)/l;
            dx *= r;
            dy *= r;
            const x = X[i] + dy, y = Y[i] - dx;
            i > s ? c.lineTo(x, y) : c.moveTo(x, y);
            RX[m] = X[i] - dy;
            RY[m] = Y[i] + dx;
            m++;
        }
        while (m--) c.lineTo(RX[m], RY[m]);
        c.closePath();
    };
    const dot = i => {
        const r = hw(i);
        if (r > .3) {c.moveTo(X[i] + r, Y[i]); c.arc(X[i], Y[i], r, 0, TAU);}
    };
    for (let i = a + 1; i < b; i++) {
        const ax = X[i] - X[i - 1],
            ay = Y[i] - Y[i - 1],
            bx = X[i + 1] - X[i],
            by = Y[i + 1] - Y[i],
            la = Math.hypot(ax, ay) || 1e-3,
            lb = Math.hypot(bx, by) || 1e-3,
            dt = (ax*bx + ay*by)/(la*lb);
        if (dt < .82) {
            strip(s, i);
            dot(i);
            s = i;
        } else if (dt < .985 && Math.min(la, lb) < hw(i)*1.1) dot(i);
    }
    strip(s, b);
    if (!taper) {dot(a); dot(b);}
}
brush.x = new Float32Array(MAX);
brush.y = new Float32Array(MAX);

/* ================= the people =================
   Two rules. A person is only ever told apart by their body: hair, height, build and gait, which never change. (Those
   are invented: change a row of BODY to correct one.) And whatever they wear or carry comes only from the day's kit (kit()
   in film-day.js), never from who they are. Everything carried is a detour the line takes on its way round. Pulled tight,
   every detour lies flat on the bare body, so changing a pack between two days is the line being drawn in and let out
   again: at no moment does anything appear. */
const HX = -.002,
    HY = .392,
    onHead = (P, e) => e > .999 ? P : P.map(([x, y, w, f]) => {
        const a = Math.atan2((y - HY)/.068, (x - HX)/.060);
        return [lerp(HX + Math.cos(a)*.060, x, e), lerp(HY + Math.sin(a)*.068, y, e), lerp(.9, w, e), f];
    });
const spX = y => y < .13 ? lerp(-.030, -.056, clamp((y - .05)/.08)) : y < .225 ? lerp(-.056, -.058,
    (y - .13)/.095) : lerp(-.058, -.040, clamp((y - .225)/.067)),
    onBack = (P, e) => e > .999 ? P : P.map(([x, y, w, f]) => {
        const v = clamp(y, .055, .290);
        return [lerp(spX(v), x, e), lerp(v, y, e), lerp(.85, w, e), f];
    });
/* hair on top: from the brow, over, to the back of the skull */
const CROWN = {
    crop: [[.050, .430, .75], [.018, .462, .9], [-.026, .456, 1], [-.056, .418, 1]],
    quiff: [[.052, .422, .75], [.062, .448, .85], [.070, .478, .85], [.044, .498, 1], [.004, .488, 1.05],
        [-.036, .466, 1], [-.060, .420, .95]],
    curls: [[.056, .416, .8], [.082, .430, .8], [.066, .462, .75], [.060, .500, .8], [.020, .488, .75],
        [-.012, .520, .8], [-.036, .484, .75], [-.080, .488, .8], [-.070, .446, .75], [-.098, .420, .8],
        [-.066, .402, .85]],
    flat: [[.054, .422, .8], [.060, .456, .85], [.054, .486, .95], [.006, .494, 1.1], [-.044, .488, 1.05],
        [-.062, .458, .95], [-.058, .418, .9]],
    spikes: [[.054, .420, .8], [.057, .454, .85], [.026, .480, .9], [-.022, .502, .5, 1], [-.022, .476, .9],
        [-.074, .486, .5, 1], [-.056, .450, .9], [-.102, .434, .5, 1], [-.062, .408, .9]],
    knot: [[.048, .432, .75], [.016, .460, .9], [-.012, .464, .8], [.012, .492, .8], [-.004, .528, .85],
        [-.044, .530, .85], [-.060, .500, .85], [-.040, .468, .8], [-.056, .418, .95]],
    sweep: [[.056, .414, .75], [.054, .456, .85], [.008, .488, 1], [-.052, .480, 1], [-.100, .440, .85],
        [-.122, .398, .55, 1], [-.078, .406, .85]],
    tuft: [[.050, .430, .75], [.026, .460, .9], [-.008, .468, .9], [-.034, .486, .8], [-.072, .492, .5, 1],
        [-.052, .462, .85], [-.058, .418, 1]]};
/* hair behind: from the back of the skull to the nape. s swings with the step, k shortens it over a pack */
const NAPE = {
    short: () => [[-.050, .368, .85], [-.026, .322, .75]],
    shag: s => [[-.080, .384, .9], [-.104 + s*.4, .322, .6, 1], [-.066, .344, .8], [-.030, .322, .75]],
    bob: (s, k, m) => [[-.080, .396, 1.1], [-.096 + s*.3, lerp(.336, .356, m), 1.25], [-.088 + s*.6, lerp(.284, .322, m),
        1.0, 1], [-.054, lerp(.304, .332, m), .8], [-.034, .324, .75]],
    pony: (s, k) => {
        const P = [[-.062, .424, .9], [-.098, .432, 1.15], [-.132 + s*.3, .404, 1.5], [-.146 + s*.8, lerp(.356, .374, k),
            1.4], [-.158 + s*1.5, lerp(.292, .340, k), .5, 1]];
        return [...P, ...P.slice(0, -1).reverse(), [-.052, .366, .85], [-.026, .322, .75]];
    },
    braid: (s, k, m) => {
        const P = [[-.080, .396, .9], [-.092, .356, 1.15], [-.084 + s*.3, lerp(.316, .334, m), .75],
            [-.106 + s*.5, lerp(.280, .316, m), 1.2], [-.098 + s*.8, lerp(.238, .300, m), .75], [-.120 + s*1.1, lerp(.200, .282, m),
                1.15], [-.122 + s*1.5, lerp(.148, .258, m), .5, 1]];
        return [...P, ...P.slice(0, -1).reverse(), [-.050, .360, .8], [-.026, .322, .75]];
    },
    bun: () => [[-.066, .410, .8], [-.100, .424, .85], [-.130, .398, .85], [-.122, .360, .85], [-.088, .352, .85],
        [-.062, .374, .8], [-.046, .350, .8], [-.026, .322, .75]],
    curl: () => [[-.090, .396, .8], [-.066, .374, .75], [-.092, .352, .8], [-.064, .334, .75], [-.026, .322, .75]]};
/* hats, from the same brow to the same back of the skull. Each kind has two or three cuts, and a person always reaches
   for their own */
const HAT = {
    brim: [[[.054, .392, .65], [.100, .390, .65], [.166, .398, .55, 1], [.102, .414, .8], [.055, .422, .7],
        [.050, .468, .85], [.028, .500, .9], [-.014, .507, 1], [-.048, .488, 1], [-.058, .428, .75],
        [-.098, .412, .8], [-.158, .390, .55, 1], [-.094, .390, .65], [-.050, .386, .7]],
        [[.058, .388, .7], [.086, .392, .7], [.122, .366, .7, 1], [.102, .412, .9], [.060, .452, .95],
            [.008, .478, 1], [-.048, .464, 1.05], [-.094, .420, 1], [-.130, .358, .7, 1], [-.088, .386, .7],
            [-.050, .384, .7]],
        [[.055, .394, .65], [.086, .394, .7], [.128, .402, .6, 1], [.084, .416, .8], [.054, .422, .75],
            [.052, .456, .85], [.042, .488, .95], [.000, .486, 1], [-.044, .490, 1], [-.056, .456, .95],
            [-.058, .420, .8], [-.086, .410, .85], [-.124, .390, .6, 1], [-.080, .388, .7], [-.050, .386, .7]]],
    cap: [[[.062, .404, .8], [.104, .404, .85], [.142, .394, .6, 1], [.098, .424, .95], [.052, .430, .8],
        [.042, .466, .9], [.006, .482, 1], [-.036, .470, 1], [-.058, .430, .95], [-.056, .414, .85]],
        [[.062, .404, .8], [.104, .410, .85], [.140, .418, .6, 1], [.096, .428, .95], [.052, .432, .8],
            [.046, .474, .9], [.006, .488, 1], [-.040, .472, 1], [-.060, .430, .95], [-.056, .414, .85]]],
    beanie: [[[.064, .402, 1], [.070, .424, 1], [.052, .464, .9], [.006, .492, 1], [-.046, .470, 1],
        [-.072, .426, 1], [-.070, .402, 1], [-.004, .412, .6], [.054, .414, .55, 1], [-.004, .412, .6],
        [-.060, .404, .7]],
        [[.064, .402, 1], [.070, .424, 1], [.050, .464, .9], [.020, .484, .8], [.000, .500, .7], [.022, .520, .85],
            [.002, .544, .9], [-.028, .538, .9], [-.030, .508, .8], [-.018, .490, .7], [-.050, .468, 1],
            [-.072, .426, 1], [-.070, .402, 1], [-.004, .412, .6], [.054, .414, .55, 1], [-.004, .412, .6],
            [-.060, .404, .7]]]};
/* a hood: up over everything to a small peak, its edge coming down beside the cheek and back, then down behind to the
   shoulders */
const HOOD = [[.058, .414, .75], [.084, .440, .75, 1], [.034, .440, .55], [.002, .404, .55], [-.002, .352, .55],
    [.010, .322, .5, 1], [-.002, .352, .55], [.002, .404, .55], [.034, .440, .55], [.084, .440, .75, 1],
    [.064, .482, .95], [.012, .506, 1.05], [-.048, .492, 1.05], [-.092, .440, 1.05], [-.104, .376, 1],
    [-.090, .322, .9], [-.052, .300, .85]];
/* the same hood when it is part of a poncho runs straight on into it */
const HOOD_ = HOOD.slice(0, -2);

const swing = (P, x, y, a, k) => {
    const s = Math.sin(a), c = Math.cos(a);
    return P.map(v => [x + (v[0]*c - v[1]*s)*k, y + (v[0]*s + v[1]*c)*k, v[2], v[3]]);
};
const CUP = [[0, -.034, .45], [.044, -.036, .65, 1], [.040, -.118, .75, 1], [-.040, -.118, .75, 1],
    [-.042, -.062, .6], [-.076, -.060, .55], [-.080, -.082, .55], [-.074, -.100, .55], [-.041, -.100, .55],
    [-.042, -.062, .6], [-.044, -.036, .65, 1], [0, -.034, .45]];
const load = loop => [[-.040, .292, .8], [-.057, .225, .8], [-.057, .120, .8], ...loop, [-.046, .290, .8],
    [-.060, .225, .8], [-.056, .130, .85], [-.030, .050, .95]];
/* a rolled mat seen from the end, as it is when it is strapped across a pack: the line winds in to the middle and back
   out */
const ROLL = (() => {
    const A = [];
    for (let i = 0; i <= 22; i++) {
        const u = i/22, a = -Math.PI/2 + u*TAU*1.9, r = .080*(1 - .86*Math.pow(u, 1.12));
        A.push([Math.cos(a)*r, Math.sin(a)*r + .080, lerp(.92, .56, u)]);
    }
    return [...A, ...A.slice(0, -1).reverse()];
})();
const packOf = (k, q) => {
    const d = q.up;
    if (k[0] === 's') return load([[-.075, .088 + d, .85], [-.124, .074 + d, 1.05], ...(q.mug > .01 ? [[-.150, .090 + d, .45, 1],
        ...swing(CUP, -.152, .092 + d, q.lean + q.z*.20 + .04*Math.sin(q.t*3.1), 1.06*q.mug), [-.150, .090 + d, .45, 1]] : []),
        [-.172, .125 + d, 1.1], [-.176, .220 + d, 1], [-.142, .288 + d, .85], [-.085, .308 + d, .75]]);
    if (k[0] === 'b') return load([[-.066, .030 + d, .9], ...(k.includes('t') ? [[-.110, .000 + d, .9],
        [-.100, -.034 + d, .8], [-.128, -.060 + d, .85], [-.196, -.060 + d, .85], [-.222, -.034 + d, .8],
        [-.206, -.004 + d, .8], [-.112, -.002 + d, .9, 1]] : [[-.110, .002 + d, 1.1]]), [-.200, .006 + d, 1.15],
        [-.240, .050 + d, 1.2], [-.252, .190 + d, 1.05], [-.248, .330 + d, .95], [-.226, .384 + d, .85], ...(k.includes('m') ? ROLL.map(v => [v[0] -
            .166, v[1] + .386 + d, v[2], v[3]]) : []), [-.118, .388 + d, .85], [-.080, .350 + d, .8]]);
    return [[-.040, .292, .8], [-.058, .225, .85], [-.056, .130, .85], [-.030, .050, .95]];
};
/* a poncho hangs over whatever is on the back */
const bell_ = (w, tall, s, lean) => [[-.060 - .30*tall*w, .306 + .050*tall, .85], [-.100 - .72*w, .262 + .095*tall, .9],
    [-.128 - w, .140 + .05*tall, 1], [-.148 - w*.92 + s*.4, .010, 1], [-.172 - w*.84 + s, -.092 - .20*lean, .95, 1]];

/* size: height. deep: how far the chest comes forward. lean, step, bob, arm: how they walk */
const BODY = {
    me: {size: 1.05, deep: 1.00, lean: .08, step: 1.00, bob: 1.0, arm: 1.0, top: 'quiff', back: 'short', hat: 0},
    'Will R.': {size: .99, deep: 1.05, lean: .08, step: .97, bob: 1.2, arm: 1.1, top: 'curls', back: 'curl', hat: 2},
    'Luke R.': {size: 1.02, deep: .92, lean: .04, step: 1.04, bob: .8, arm: 1.2, top: 'sweep', back: 'shag', hat: 1},
    'Colm D.': {size: 1.07, deep: .90, lean: .13, step: 1.06, bob: .7, arm: .8, top: 'crop', back: 'short', hat: 2},
    'Marcos L.': {size: .97, deep: 1.24, lean: .06, step: .93, bob: .9, arm: .9, top: 'flat', back: 'short', hat: 0},
    'Max M.': {size: .96, deep: 1.00, lean: .05, step: .95, bob: 1.4, arm: 1.3, top: 'spikes', back: 'short', hat: 1},
    'Robby G.': {size: 1.03, deep: 1.06, lean: .05, step: 1.02, bob: .9, arm: .9, top: 'knot', back: 'short', hat: 2},
    'Hannah M.': {size: .96, deep: .94, lean: .05, step: .96, bob: 1.0, arm: 1.0, top: 'crop', back: 'bob', hat: 1},
    'Mila R.': {size: .95, deep: .90, lean: .06, step: .94, bob: 1.3, arm: 1.1, top: 'crop', back: 'pony', hat: 2},
    'Shawna K.': {size: .94, deep: 1.06, lean: .07, step: .93, bob: 1.0, arm: .9, top: 'crop', back: 'bun', hat: 1},
    'Ryan F.': {size: 1.00, deep: 1.12, lean: .10, step: 1.03, bob: 1.0, arm: 1.2, top: 'tuft', back: 'short', hat: 0},
    'Rachel G.': {size: .97, deep: .92, lean: .06, step: .98, bob: .9, arm: 1.0, top: 'crop', back: 'braid', hat: 0}};
/* everybody else takes the next pairing of hair that nobody has yet, in the order they first came along, so two
   newcomers never match and nobody's changes later */
const NEW_T = ['sweep', 'flat', 'curls', 'tuft', 'quiff', 'knot', 'spikes', 'crop'],
    NEW_B = ['bob', 'pony', 'bun', 'shag', 'braid', 'curl', 'short'];
const cast_ = people => {
    const taken = new Set(Object.values(BODY).map(b => b.top + b.back)), first = p => p.since + p.id, out = {};
    let n = 0;
    for (const p of Object.values(people).sort((a, b) => first(a) < first(b) ? -1 : 1)) {
        if (BODY[p.id]) {out[p.id] = BODY[p.id]; continue;}
        const r = k => hash((p.seed % 997)*.73 + k*3.3);
        let top, back;
        do {
            top = NEW_T[n % 8];
            back = NEW_B[(n + (n/8 | 0)) % 7];
            n++;
        } while (taken.has(top + back) && n < 56);
        taken.add(top + back);
        out[p.id] = {size: .93 + .13*r(1), deep: .90 + .32*r(2), lean: .03 + .09*r(3), step: .93 + .12*r(4),
            bob: .7 + .7*r(5), arm: .8 + .5*r(6), top, back, hat: r(7)*3 | 0};
    }
    return out;
};

/* ================= the small moments =================
   when(F): 0 unless the day itself gives the reason, at that hour (F is facts() in film-day.js). go(u, b, M): what the
   body does, u 0..1 through it, b the same as one swell. Hands: arm/hx/hy the near one, arm2 the far one, arm3 the one
   thrown up behind. Nobody ever stops walking. */
const TRICKS = [
    {k: 'hood', t: 'The hood pulled up against the rain', T: 2.4, when: F => !F.rain ? 0 : F.rainBegan ? 2.2 : F.wet > .5 ? 1.2 :
        .6, go: (u, b, M) => {
            M.arm = bell(u, .26, .30);
            M.hx = lerp(.098, .090, b);
            M.hy = .418;
            M.tilt = -.16*bell(u, .36, .30);
            M.lean = .05*b;
        }},
    {k: 'palm', t: 'A palm held out to feel the rain', T: 2.6, when: F => F.rain && F.wet < .6 ? 1.3 : 0, go: (u, b, M) => {
        M.arm = bell(u, .28, .28);
        M.hx = .245;
        M.hy = .212 + .006*Math.sin(u*TAU*2);
        M.palm = b;
        M.tilt = .24*bell(u, .34, .30);
    }},
    {k: 'shake', t: 'Shaking the rain off', T: 2.0, when: F => F.wasRain ? 2 : 0, go: (u, b, M) => {
        const s = bell(clamp((u - .12)/.62), .30, .55), a = Math.sin(u*TAU*7);
        M.lean = .075*a*s + .05*b;
        M.tilt = -.17*Math.sin(u*TAU*7 - 1.1)*s;
        M.shrug = .012*b;
        M.still = b;
    },
        fx: (c, z, u, S) => {
            const s = clamp((u - .18)/.7);
            if (s <= 0 || s >= 1) return;
            c.strokeStyle = css([238, 243, 247], .85*bell(s, .2, .5));
            c.lineCap = 'round';
            c.lineWidth = 1.7*S.k;
            c.beginPath();
            for (let i = 0; i < 9; i++) {
                const q = clamp((s - i % 3*.09)/.7);
                if (q <= 0 || q >= 1) continue;
                const a = .35 + i/8*2.5,
                    r = z.h*(.11 + .27*io(q)),
                    x = z.head[0] + Math.cos(a)*r,
                    y = z.head[1] - Math.sin(a)*r*.8 + z.h*.16*q*q,
                    l = z.h*.034*Math.sin(Math.PI*q);
                c.moveTo(x, y);
                c.lineTo(x + Math.cos(a)*l, y - Math.sin(a)*l*.6 + l*.5);
            }
            c.stroke();
        }},
    {k: 'pin', t: 'Head down and a hand up as a gust goes by', T: 2.6, when: F => F.mph >= 12 && !F.night ? 1 + F.blow : 0, go: (u,
        b, M) => {
            M.arm = bell(u, .24, .28);
            M.hx = .074;
            M.hy = .446;
            M.lean = .17*bell(u, .30, .34);
            M.tilt = -.15*b;
            M.gust = b;
        }},
    {k: 'shade', t: 'A hand up against the high sun', T: 2.5, when: F => F.glare > .5 && F.T >= 76 ? 1 + .7*F.hot : 0, go: (u, b,
        M) => {
            M.arm = bell(u, .28, .28);
            M.hx = .104;
            M.hy = .420;
            M.tilt = .08*b;
            M.lean = -.04*b;
        }},
    {k: 'drink', t: 'A long drink in the heat', T: 2.9, when: F => F.hotday ? 1.3 + .6*F.hot : 0, go: (u, b, M) => {
        M.arm = bell(u, .27, .27);
        M.hx = .140;
        M.hy = .374;
        M.tilt = .26*bell(u, .36, .30);
        M.lean = -.05*b;
        M.held = 'bottle';
        M.tip = bell(u, .32, .30);
    }},
    {k: 'hands', t: 'Warm breath on cold hands', T: 2.8, when: F => F.T < 46 && !F.rain ? 1.5 + .5*F.cold : 0, go: (u, b, M) => {
        M.arm = bell(u, .24, .26);
        M.hx = .104;
        M.hy = .352;
        M.arm2 = bell(u, .28, .24);
        M.hx2 = .096;
        M.hy2 = .336;
        M.tilt = -.14*b;
        M.shrug = .018*b;
        M.lean = .03*b;
    },
        fx: (c, z, u, S) => {
            for (let i = 0; i < 3; i++) {
                const q = clamp((u - .30 - i*.15)/.34);
                if (q <= 0 || q >= 1) continue;
                const r = z.h*(.030 + .075*q), x = z.mouth[0] + z.h*(.05 + .17*q), y = z.mouth[1] - z.h*.05*q;
                c.globalAlpha = .60*Math.sin(Math.PI*Math.sqrt(q));
                c.drawImage(PUFF, x - r, y - r, r*2, r*2);
            }
            c.globalAlpha = 1;
        }},
    {k: 'snow', t: 'High steps through the snow', T: 3.0, when: F => F.snowy > .3 ? 2.2 : 0, go: (u, b, M) => {
        M.high = b;
        M.lean = -.03*b;
        M.tilt = -.10*b;
        M.arm = .55*b;
        M.hx = .160;
        M.hy = .170;
        M.arm2 = .75*b;
        M.hx2 = .150;
        M.hy2 = .215;
    }},
    {k: 'yawn', t: 'An early start, and a long stretch', T: 3.0, when: F => F.hour < 8.4 && F.f < .4 && !F.rain ? 1.7 : 0, go: (u,
        b, M) => {
            M.arm = bell(u, .30, .26);
            M.hx = .088;
            M.hy = .362;
            M.arm3 = bell(u, .38, .30);
            M.hx3 = -.172;
            M.hy3 = .470;
            M.tilt = .20*bell(u, .40, .30);
            M.lean = -.09*b;
            M.up = .018*b;
        }},
    {k: 'lunch', t: 'A bite of lunch without stopping', T: 3.0, when: F => F.lunch && !F.rain ? 1.3 : 0, go: (u, b, M) => {
        const c = bell(clamp((u - .18)/.62), .3, .3)*(.72 + .28*Math.cos(u*TAU*2.5));
        M.arm = b;
        M.hx = lerp(.150, .106, c);
        M.hy = lerp(.250, .352, c);
        M.held = 'bite';
        M.tilt = -.05*c;
    }},
    {k: 'lamp', t: 'The headlamp clicked on', T: 2.4, when: F => F.lampDay && F.dark > .12 && F.dark < .92 ? 2.3 : 0, go: (u, b, M) => {
        M.arm = bell(u, .27, .30);
        M.hx = .106;
        M.hy = .434;
        M.tilt = -.06*b;
        M.lampOff = io(u/.20)*(1 - io((u - .44)/.18));
        M.lampUp = bell(clamp((u - .44)/.5), .35, .6);
    }},
    {k: 'star', t: 'Pointing up at the first stars', T: 2.9, when: F => F.height < -5 && F.hour > 12 && F.cloud < .45 ? 2 : 0, go: (u,
        b, M) => {
            M.arm = bell(u, .28, .28);
            M.hx = .178;
            M.hy = .478;
            M.tilt = .32*bell(u, .32, .30);
            M.lean = -.05*b;
        }},
    {k: 'hitch', t: 'A full pack hitched higher', T: 2.1, when: F => F.pack && (F.climbing || F.tired > .15 || F.f > .4) ? 1.6 + .5*F.tired :
        0, go: (u, b, M) => {
            const a = Math.sin(Math.PI*clamp((u - .24)/.40));
            M.arm = bell(u, .24, .30);
            M.hx = .070;
            M.hy = .232;
            M.up = .020*a*a;
            M.packUp = .052*a*a - .010*Math.sin(Math.PI*clamp((u - .62)/.2));
            M.lean = .10*bell(u, .24, .40);
            M.tilt = -.06*b;
        }},
    {k: 'mug', t: 'A sip from the tin mug', T: 3.0, when: F => F.camp && !F.rain && (F.hour < 10.6 || F.T < 57 || F.hour > 16.5) ?
        1.6 : 0, go: (u, b, M) => {
            const c = bell(clamp((u - .20)/.62), .3, .3);
            M.arm = b;
            M.hx = lerp(.205, .196, c);
            M.hy = lerp(.215, .345, c);
            M.held = 'mug';
            M.tip = c;
            M.tilt = .13*c;
        }},
    {k: 'photo', t: 'A photograph of the view', T: 3.0, me: true, when: F => (F.lodge || F.trip) && !F.rain && F.dark < .35 && (F.atTop ||
        F.gold > .35 || F.glare > .35 || F.coast) ? 1.1 + (F.atTop ? .7 : 0) + .5*F.gold : 0, go: (u, b, M) => {
            M.cam = bell(u, .26, .26);
            M.arm = bell(u, .26, .26);
            M.hx = .118;
            M.hy = .352;
            M.tilt = .03*b;
            M.still = b;
        }},
    {k: 'summit', t: 'Both arms up at the top', T: 2.8, when: F => F.atTop && F.summit ? 2.6 : 0, go: (u, b, M) => {
        const a = bell(u, .26, .28), w = .010*Math.sin(u*TAU*2.5)*b;
        M.arm2 = a;
        M.hx2 = .190 + w;
        M.hy2 = .458;
        M.arm3 = a;
        M.hx3 = -.176 - w;
        M.hy3 = .470;
        M.hide = a;
        M.tilt = .16*b;
        M.lean = -.07*b;
        M.up = .014*b;
    }},
    {k: 'push', t: 'A hand on the knee up the steep part', T: 3.0, when: F => F.climbing && F.steep && F.f > .15 ? 1.3 + .5*F.tired :
        0, go: (u, b, M) => {
            M.arm = bell(u, .24, .26);
            M.knee = 1;
            M.lean = .17*b;
            M.tilt = -.02*b;
        }},
    {k: 'hello', t: 'A wave hello on a first hike together', T: 2.6, when: F => F.first.length && F.f < .65 ? 4 - 3*F.f : 0, go: (u,
        b, M) => {
            const a = bell(u, .24, .26);
            M.arm = a;
            M.hx = .128 + .026*Math.sin(u*TAU*2.5)*a;
            M.hy = .474;
            M.tilt = .05*b;
        }, reply: (u, b, M) => {
            const v = clamp((u - .16)/.80), a = bell(v, .28, .28);
            M.turn = lerp(1, -1, bell(v, .22, .26));
            M.arm3 = a;
            M.hx3 = -.150 - .022*Math.sin(v*TAU*2)*a;
            M.hy3 = .440;
        }},
    {k: 'again', t: 'A trail walked before: this way', T: 2.7, when: F => F.again && F.f < .6 ? 1.5 : 0, go: (u, b, M) => {
        M.arm = bell(u, .26, .30);
        M.hx = .282;
        M.hy = .300 + .010*Math.sin(u*TAU*2);
        M.tilt = .05*b - .07*Math.max(0, Math.sin(u*TAU*2))*b;
        M.lean = .03*b;
    }},
    {k: 'listen', t: 'Alone, and listening', T: 3.2, me: true, when: F => F.solo && !F.rain && F.blow < .35 && (F.forest || F.meadow ||
        F.water) ? 1.2 : 0, go: (u, b, M) => {
            M.arm3 = bell(u, .26, .28);
            M.hx3 = -.074;
            M.hy3 = .398;
            M.tilt = .05*b;
            M.still = b;
            M.lean = .05*b;
        }},
    {k: 'newyear', t: 'The stick goes up and the sand gathers into the year', T: 3.2, when: () => 0, me: true, go: (u, b, M) => {
        const a = bell(u, .25, .25);
        M.raise = a;
        M.arm = a;
        M.hx = .196;
        M.hy = .330;
        M.tilt = .12*a;
    }}];
const TR = {};
for (const g of TRICKS) TR[g.k] = g;
/* two soft pictures made once and only ever placed: a breath, and the light of a headlamp */
const soft_ = (w, h, f) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    f(c.getContext('2d'), w, h);
    return c;
};
const PUFF = soft_(64, 64, (c, w) => {
    const g = c.createRadialGradient(w/2, w/2, 0, w/2, w/2, w/2);
    g.addColorStop(0, 'rgba(250,250,248,.95)');
    g.addColorStop(.5, 'rgba(250,250,248,.45)');
    g.addColorStop(1, 'rgba(250,250,248,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, w);
});
const CONE = soft_(320, 200, (c, w, h) => {
    const I = c.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const u = (x + .5)/w,
            v = (y + .5 - h/2)/(h/2),
            r = Math.abs(v)/(.07 + .86*u),
            a = Math.exp(-r*r*3.2)*Math.pow(1 - u, 1.1)*clamp(u*5)*.72*clamp((1 - Math.abs(v))*5),
            i = (y*w + x)*4;
        I.data[i] = 255;
        I.data[i + 1] = 228;
        I.data[i + 2] = 168;
        I.data[i + 3] = 255*a;
    }
    c.putImageData(I, 0, 0);
});

function make({people, year}) {
    const TH2 = line(), pool = [], pool2 = [], BOD = cast_(people), bodyOf = p => BOD[p.id];
    /* how the moment feels, followed a little behind so that a hood never snaps up. It jumps only when the reader does
       */
    const E = {}, FEEL = ['wet', 'blow', 'glare', 'hot', 'cold', 'dark', 'gold', 'snowy', 'tired'], gait = {};
    let was = null;
    function feel(S) {
        const {N, F} = S, cut = was == null || Math.abs(S.film - was) > .4, k = cut ? 1 : 1 - Math.exp(-S.dt*3.2);
        was = S.film;
        for (const n of FEEL) E[n] = lerp(E[n] || 0, clamp(N[n]), k);
        E.fresh = lerp(E.fresh || 0, F.hour < 10.5 && F.f < .45 && !F.rain ? 1 - clamp((F.f - .2)/.25) : 0, k);
    }
    /* one foot at phase f: where the toe and heel are, measured forward of the hips; load is how much weight it carries.
       LN is one full stride in heights */
    const FL = .118,
        foot = (f, wk, stand, sh, LN, high, fall) => {
            let hx, hy = 0, tx, ty = 0, r = 0, load = 0;
            const dn = clamp(fall*2.6),
                ST = .60 - .10*dn /* going down, the foot behind is picked up sooner */ ,
                X0 = .225*LN,
                o = (f < ST ? sh(X0 - LN*f) : lerp(sh(X0 - LN*f), sh(X0 + LN*(1 - f)), io((f - ST)/(1 - ST))))*wk,
                lift = 1.02*(1 - .80*dn);
            if (f < ST) {
                hx = X0 - LN*f;
                tx = hx + FL;
                if (f < .075) {
                    r = -.24*(1 - io(f/.075));
                    tx = hx + FL*Math.cos(r);
                    ty = -FL*Math.sin(r);
                } else if (f > ST - .26) {
                    r = lift*Math.pow((f - ST + .26)/.26, 1.7);
                    hx = tx - FL*Math.cos(r);
                    hy = FL*Math.sin(r);
                }
                load = io(f/.10)*(1 - io((f - ST + .16)/.16));
            } else {
                const s0 = (f - ST)/(1 - ST),
                    s = lerp(s0, 1 - Math.pow(1 - s0, 1.6), dn),
                    p0 = X0 - LN*ST + FL,
                    p1 = X0 + FL*Math.cos(.24),
                    m0 = -LN*(1 - ST)*.55*(1 - dn),
                    m1 = -LN*(1 - ST)*.75,
                    s2 = s*s,
                    s3 = s2*s;
                tx = (2*s3 - 3*s2 + 1)*p0 + (s3 - 2*s2 + s)*m0 + (-2*s3 + 3*s2)*p1 + (s3 - s2)*m1;
                ty = (.030 - .016*dn + high)*Math.sin(Math.PI*Math.pow(s, .8)) + FL*Math.sin(.24)*s3;
                r = s < .72 ? lerp(lift, 0, io(s/.72)) + .10*(lift/1.02)*Math.sin(Math.PI*clamp(s/.5)) : -.24*io((s - .72)/.28);
                hx = tx - FL*Math.cos(r);
                hy = ty + FL*Math.sin(r);
            }
            if (wk < 1) {
                const sx = stand;
                tx = lerp(sx + FL, tx, wk);
                hx = lerp(sx, hx, wk);
                ty *= wk;
                hy *= wk;
                load = lerp(.6, load, wk);
            } /* going down, feet land closer and leave later; going up, the other way about. The shift belongs to the spot
               of ground, so a planted foot stays put */
            return {tx: tx + o, ty, hx: hx + o, hy, load, r};
        };

    /* what is worn and carried right now, between the day that was and the day that comes. Each friend changes a beat
       after the last */
    function wear(p) {
        const k = p.kit,
            u = k.u <= 0 ? 0 : k.u >= 1 ? 1 : clamp(k.u*1.35 - .35*hash(p.seed + 9)),
            num = f => lerp(+f(k.a) || 0, +f(k.b) || 0, u),
            pick = f => {
                const a = f(k.a), b = f(k.b);
                return a === b ? [b, 1] : u < .5 ? [a, 1 - io(u*2)] : [b, io(u*2 - 1)];
            };
        return {pack: pick(K => K.pack === 'big' ? 'b' + (K.mat ? 'm' : '') + (K.tent ? 't' : '') : K.pack[0]),
            hat: pick(K => K.hat), mug: num(K => K.mug), cam: num(K => K.camera), bottle: num(K => K.bottle),
            p1: num(K => K.poles > 0), p2: num(K => K.poles > 1), jacket: num(K => K.shell === 'jacket'),
            poncho: num(K => K.shell === 'poncho')*smooth(.02, .24, E.wet), hood: num(K => K.shell !== 'none')*smooth(.02, .24, E.wet),
            puffy: num(K => K.warm === 'puffy'), long: num(K => K.warm !== 'none'), scarf: num(K => K.scarf),
            shades: num(K => K.shades)*smooth(.15, .45, E.glare), lamp: num(K => K.lamp)*smooth(.04, .30, E.dark),
            load: num(K => K.pack === 'big' ? 1 : K.pack === 'small' ? .3 : 0)};
    }

    /* ---- one person: the points of the line from one toe to the other, on the page ---- */
    const frontX = y => y < .095 ? lerp(.022, .046, clamp((y - .04)/.055)) : y < .150 ? lerp(.046, .056,
        (y - .095)/.055) : y < .205 ? .056 : lerp(.056, .040, clamp((y - .205)/.063)),
        capeX = y => y < .19 ? lerp(.160, .066, Math.pow(clamp((y + .09)/.28), .85)) : lerp(.066, .040, clamp((y - .19)/.078));
    function pose(p, S, tr) {
        const F = bodyOf(p),
            h = S.h*F.size,
            t = S.t,
            wk = S.walk,
            sd = hash(p.seed),
            K = wear(p),
            M = {turn: 1, tilt: 0, arm: 0, hx: 0, hy: 0, arm2: 0, hx2: 0, hy2: 0, arm3: 0, hx3: -.1, hy3: .4, hide: 0, up: 0, packUp: 0,
                lean: 0, raise: 0, cam: 0, tip: 0, palm: 0, high: 0, shrug: 0, still: 0, gust: 0, lampOff: 0, lampUp: 0, ...tr};
        const sl = clamp(S.slope(p.x), -.9, .9),
            big = clamp((K.load - .3)/.7),
            wet = E.wet,
            cold = Math.max(E.cold, .35*E.snowy)*(1 - .45*K.puffy),
            fresh = E.fresh;
        /* the stride: short and quick in rain and cold, careful in the dark and on steep ground, long and slow under a
           full pack. It is counted off the ground covered, so a foot never slides */
        const LN = F.step*clamp(1 - .17*wet - .07*cold - .06*E.tired - .07*E.dark + .05*big - .05*E.snowy + .03*E.hot - (sl > 0 ?
            .78 : .52)*Math.abs(sl), .58, 1.12);
        let G_ = gait[p.id];
        const ph = p.ph || 0;
        if (!G_ || Math.abs(ph - G_.ph) > .6) G_ = gait[p.id] = {ph, phi: fr(ph*.8/(F.step*F.size))}; else {G_.phi = fr(G_.phi + (ph -
            G_.ph)*.8/(LN*F.size)); G_.ph = ph;}
        const phi = G_.phi,
            br = Math.sin(t*(1.5 + .7*E.tired) + sd*6),
            x0 = p.x,
            y0 = S.gy(p.x),
            P = [],
            q = {s: Math.sin(TAU*(phi + .02))*wk, z: Math.sin(TAU*(phi - .12))*wk, b: Math.cos(2*TAU*(phi - .30))*wk*F.bob*(1 - .35*big -
                .3*E.tired), br, t, up: M.packUp, mug: K.mug*(1 - io(M.held === 'mug' ? M.arm*2.2 : 0))};
        const shf = v => -.13*clamp(S.slope(x0 + v*h), -.7, .7),
            hi = .055*E.snowy*(1 - E.dark*.5) + .13*M.high,
            L = [foot(phi, wk, -.090, shf, LN, hi, sl), foot(fr(phi + .5), wk, .035, shf, LN, hi, sl)];
        const hipY = .491 + .014*(1 - wk) + .012*q.b - Math.abs(sl)*.020*wk - (.006 + .016*E.tired + .010*big + .008*E.dark)*wk +
            wk*lerp(.62, .44, clamp(sl*4))*L.reduce((a, l) => a + (l.load + .12)*(y0 - S.gy(x0 + (l.hx + .04)*h))/h, 0)/(L[0].load +
                L[1].load + .24);
        /* the back: into the wind and under the load, bent by a long day, upright in the morning */
        const gust = .80 + .20*Math.sin(t*1.7 + x0*.004)*Math.sin(t*.63 + 1),
            lean = F.lean*lerp(.45, 1, wk) - clamp(sl, -.6, .6)*.26 + M.lean + q.b*.008 + wk*(.06*wet + .28*E.blow*gust + .15*E.tired +
                .04*E.dark + .03*cold + .12*big - .05*fresh);
        q.lean = lean;
        const nod = M.tilt - (.15*wet + .09*E.blow + .11*E.tired + .12*E.dark + .05*cold + .07*E.hot - .06*fresh - .05*E.gold)*(1 -
            clamp(Math.max(0, M.tilt)*4))*lerp(.6, 1, wk),
            shrug = M.shrug + .016*cold + .012*wet + .008*E.blow - .004*E.hot;
        const G = (x, y) => [x0 + x*h, S.gy(x0 + x*h) - y*h]; /* a point near the ground */
        const hx = x0 + .004*h;
        let hy = y0 - hipY*h;
        if (sl > .02 && wk > 0) { /* going down, stand as tall as the lower leg allows, or the leg left behind folds up like a chair */
            const f = L.map(l => {
                const up = [Math.sin(l.r), Math.cos(l.r)],
                    a = G(l.hx, l.hy + .002),
                    dx = Math.abs(a[0] + (.020*up[1] + .030*up[0])*h - hx)/h;
                return (a[1] - y0)/h - .034*up[1] + .012*up[0] - Math.sqrt(Math.max(.02, .2200 + .030*clamp(sl*2.6) - dx*dx));
            }),
                m = Math.max(f[0], f[1]),
                d = clamp(1 - Math.abs(f[0] - f[1])/.06);
            hy = lerp(hy, y0 + (m + .015*d*d + .003)*h, io(clamp(sl*4.5))*wk);
        }
        const B = v => {
            const r = rot(v[0], v[1] + M.up*clamp(v[1]*4), -lean);
            return [hx + r[0]*h, hy - r[1]*h*(1 + .004*br), v[2], v[3]];
        };
        const mid = l => (l.tx + l.hx)/2, [R, A] = mid(L[0]) <= mid(L[1]) ? [L[0], L[1]] : [L[1], L[0]];
        const leg = l => {
            const toe = G(l.tx, l.ty),
                heel = G(l.hx, l.hy + .002),
                up = [Math.sin(l.r), Math.cos(l.r)],
                an = [heel[0] + (.020*up[1] + .030*up[0])*h, heel[1] - (.034*up[1] - .012*up[0])*h],
                dx = an[0] - hx,
                dy = an[1] - hy,
                d0 = Math.hypot(dx, dy), /* a leg folded tight on a steep slope is drawn a little foreshortened, or it reads as a chair */
                sc_ = 1 - .20*io(clamp((.445 - d0/h)/.15))*clamp(Math.abs(sl)*3),
                L1 = .240*h*sc_,
                L2 = .231*h*sc_,
                d = Math.min(d0, (L1 + L2)*.9985),
                a = Math.atan2(dy, dx),
                ca = clamp((L1*L1 + d*d - L2*L2)/(2*L1*d), -1, 1),
                k = a - Math.acos(ca),
                kn = [hx + Math.cos(k)*L1*(d0 > d ? d0/d : 1), hy + Math.sin(k)*L1*(d0 > d ? d0/d : 1)];
            const w = lerp(.86, 1.34, l.load),
                nx = (an[1] - kn[1])/L2,
                ny = -(an[0] - kn[0])/L2,
                calf = [lerp(kn[0], an[0], .36) - nx*.012*h, lerp(kn[1], an[1], .36) - ny*.012*h],
                tx = (kn[1] - hy)/L1,
                ty = -(kn[0] - hx)/L1,
                at = lerp(.52, .44, cape),
                th = [lerp(hx, kn[0], at) + tx*.007*h, lerp(hy, kn[1], at) + ty*.007*h];
            return {toe, heel, kn, pts: [[toe[0], toe[1], lerp(1.17, .5, io(l.ty/.03))], [lerp(toe[0], heel[0],
                .45), lerp(toe[1], heel[1], .45), lerp(1.17, .95, io(l.ty/.03))], [heel[0] + (.022*up[1])*h, heel[1] + .022*up[0]*h,
                    lerp(.86, 1.12, l.load)], [heel[0] + (.004*up[1] + .012*up[0])*h, heel[1] - (.014*up[1] - .004*up[0])*h, w*.84],
                [an[0], an[1], w*.80], [calf[0], calf[1], w*1.0], [kn[0], kn[1], w*.98], [th[0], th[1], w*1.22]],
                l};
        };
        /* a poncho opens only once the pack beneath it has been drawn in, and the other way about */
        const cape = io(clamp(K.poncho*2 - 1)),
            tuck = 1 - io(clamp(K.poncho*2)),
            coat = Math.max(K.jacket, .55*K.puffy)*(1 - cape),
            hood = io(clamp(K.hood*2 - 1)),
            flat = 1 - io(clamp(K.hood*2)),
            near = L[0],
            lr = leg(R),
            lf = leg(A);
        /* the arm hangs from the front of the shoulder; the hand can be sent anywhere */
        const reach = (to, s = [.030, .272], way = -1) => {
            const a = .132,
                b = .122,
                dx = to[0] - s[0],
                dy = to[1] - s[1],
                d = clamp(Math.hypot(dx, dy), .05, (a + b)*.998),
                an = Math.atan2(dy, dx),
                k = an + way*Math.acos(clamp((a*a + d*d - b*b)/(2*a*d), -1, 1));
            return [[s[0] + Math.cos(k)*a, s[1] + Math.sin(k)*a], [s[0] + Math.cos(an)*d, s[1] + Math.sin(an)*d]];
        };
        const fx = y => lerp(frontX(y)*F.deep, capeX(y), cape),
            sw = F.arm*(1 - .30*E.hot - .25*big + .25*fresh)*(1 - .8*M.still),
            pocket = clamp(Math.max(cold, .55*wet)*1.15)*(1 - Math.max(K.p2, K.bottle)),
            k = clamp(M.arm),
            k2 = clamp(M.arm2),
            k3 = clamp(M.arm3);
        let hand = [lerp(.118 + .050*q.z*sw, .086, pocket), lerp(.052 + .030*Math.abs(q.z)*sw - .006*E.hot, .060, pocket)];
        if (wk < 1) hand = [lerp(.080, hand[0], wk), lerp(.030, hand[1], wk)];
        hand = [lerp(hand[0], .176 + .018*q.z, K.p2), lerp(hand[1], .120 + .012*q.z, K.p2)];
        let ax = M.hx, ay = M.hy;
        if (M.knee) { /* whichever knee leads, passing smoothly from one to the other */
            const w = 1/(1 + Math.exp((lr.kn[0] - lf.kn[0])/h*26)),
                v = rot((lerp(lr.kn[0], lf.kn[0], w) - hx)/h, (hy - lerp(lr.kn[1], lf.kn[1], w))/h, lean);
            ax = v[0] - .006;
            ay = v[1] + .030;
        }
        if (k > 0) hand = [lerp(hand[0], ax, k), lerp(hand[1], ay, k)];
        const [el, hd] = reach(hand);
        /* the front of the body doubles as the upper arm, so there is never a second line beside it: only the forearm
           leaves the outline. When an arm is raised its root climbs to the shoulder */
        const cover = lerp(1 - cape, 1, clamp(k*1.6))*(1 - clamp(M.hide)),
            pf = K.puffy*(1 - cape),
            rx = fx(.150) + .026*pf*(1 - k),
            rt = [lerp(rx, .036, k), lerp(.150, .260, k)],
            kb = M.knee ? 0 : k,
            e0 = [lerp(rt[0] + .010, el[0], Math.max(kb, M.knee ? k : 0)), lerp(rt[1] - .010, el[1], Math.max(kb, M.knee ? k : 0))],
            d0 = k >= 1 ? hd : [lerp(hand[0], hd[0], k), lerp(hand[1], hd[1], k)],
            e = [lerp(rt[0], e0[0], cover), lerp(rt[1], e0[1], cover)],
            d = [lerp(rt[0], d0[0], cover), lerp(rt[1], d0[1], cover)],
            aw = .88 + .10*K.long + .22*pf;
        let tip = null;
        /* a pole: planted, left behind by the walker, swung forward again. a = how much of it is drawn out of the hand;
           hang = let go to dangle from the wrist */
        const pole = (at, phase, a, w, hang, raise) => {
            const Ls = .665/F.size, fs = fr(phi + phase), pl = .52;
            let sx, sy = 0;
            const s0 = .110 + .225*LN;
            if (fs < pl) sx = s0 - LN*fs; else {
                const s = (fs - pl)/(1 - pl);
                sx = lerp(s0 - LN*pl, s0, io(s));
                sy = .055*Math.sin(Math.PI*s);
            }
            sx = lerp(.235, sx, wk) - .17*clamp(sl, -.7, .7)*.5;
            sy *= wk;
            let T = G(sx, sy);
            const Hd = B(at);
            if (hang > 0) T = [lerp(T[0], Hd[0] - .03*h, hang), lerp(T[1], Hd[1] + .52*h, hang)];
            if (raise > 0) {
                const an = lerp(Math.atan2(T[1] - Hd[1], T[0] - Hd[0]), -.92, raise),
                    r = lerp(Math.hypot(T[0] - Hd[0], T[1] - Hd[1]), .50*h, raise);
                T = [Hd[0] + Math.cos(an)*r, Hd[1] + Math.sin(an)*r];
            }
            const dx = Hd[0] - T[0],
                dy = Hd[1] - T[1],
                l = Math.hypot(dx, dy) || 1,
                ex = clamp(Ls - l/h, .040, .13)*h*(1 - .65*raise)*a,
                top = [Hd[0] + dx/l*ex, Hd[1] + dy/l*ex],
                T2 = [lerp(Hd[0], T[0], a), lerp(Hd[1], T[1], a)];
            return {T: T2, pts: [{px: [Hd[0], Hd[1], w, 1]}, {px: [top[0], top[1], w*.8, 1]}, {px: [Hd[0],
                Hd[1], w, 1]}, {px: [T2[0], T2[1], w*.72, 1]}, {px: [Hd[0], Hd[1], w, 1]}]};
        };
        for (const [y, v] of [[.045, .004], [.082, .034], [.115, .010]]) {
            const g = (y - .045)/.105, s = y < .05 ? 1 : 0;
            let yy = lerp(y, lerp(-.034 + .03*K.puffy, .135, g), coat);
            yy = lerp(yy, lerp(-.092, .13, g) + .16*(1 - g)*lean, cape);
            P.push([fx(y) + v*pf + coat*(1 - g)*.044, yy, .90, s && cape + coat > .02 ? 1 : 0]);
            /* a warm jacket is quilted: the line runs across and back at every seam */
            if (y > .1 && pf > .02) P.push([lerp(fx(y), -.046, pf), y - .004, .42, 1], [fx(y) + v*pf, y, .7, 1]);
        }
        if (cover > .02) {
            let m = [[d[0], d[1], aw, 1]]; /* what the hand holds is let go before the next thing is taken up */
            const drop = M.held || M.knee || M.palm > 0,
                has = Math.max(K.p2, M.held === 'bottle' ? 0 : K.bottle),
                got = M.held ? io(has > .01 ? k*2.2 - 1.15 : k*1.4) : 0,
                bot = M.held === 'bottle' ? Math.max(K.bottle, got) : K.bottle*(1 - io(k*2.2));
            const stick = Math.max(K.p2*(drop ? 1 - io(k*2.2) : 1), io(M.raise*2.2));
            if (stick > .01) {
                const s = pole(d, .56, stick, .80, clamp(k)*(1 - M.raise), M.raise);
                tip = s.T;
                m = s.pts;
            } else if (bot > .01) { /* a bottle hangs from the hand by its neck, and is tipped up to drink */
                const a = lerp(-Math.PI/2 + lean - .10 + .22*q.z, .72, M.tip),
                    g = .070*M.tip,
                    o = .030*M.tip,
                    c = Math.cos(a),
                    s = Math.sin(a),
                    n = [d[0] - c*g - s*o, d[1] - s*g + c*o],
                    f = (u, v, w, o) => [n[0] + (c*u - s*v)*bot, n[1] + (s*u + c*v)*bot, w, o];
                m = [[d[0], d[1], .8, 1], f(.004, -.013, .7, 1), f(.026, -.013, .7, 1), f(.040, -.029, .7),
                    f(.060, -.031, .75), f(.128, -.030, .8), f(.144, -.016, .8), f(.144, .016, .8), f(.128, .030, .8),
                    f(.060, .031, .75), f(.040, .029, .7), f(.026, .013, .7, 1), f(.004, .013, .7, 1),
                    [d[0], d[1], .8, 1]];
            } else if (M.held === 'mug') {
                const a = got, v = swing(CUP, 0, 0, .42*M.tip, 1); /* held by the ear, so the cup stands between the hand and the mouth */
                m = [[d[0], d[1], .8, 1], ...v.map(q => [d[0] + (-q[0] - .068)*a, d[1] + (q[1] + .066)*a, q[2],
                    q[3]]), [d[0], d[1], .8, 1]];
            } else if (M.held === 'bite') {
                const a = got;
                m = [[d[0], d[1], .8, 1], ...[[-.046, .014], [-.030, .048], [.030, .040], [.024, -.008]].map(v => [d[0] + v[0]*a,
                    d[1] + v[1]*a, .8, 1]), [d[0], d[1], .8, 1]];
            } else if (M.palm > .01) {
                const a = M.palm;
                m = [[d[0], d[1], aw, 1], [d[0] + .052*a, d[1] + .012*a, .7, 1], [d[0], d[1], aw, 1]];
            }
            P.push([rt[0], rt[1] - .004, aw, 1], [e[0], e[1], aw], ...m, [e[0], e[1], aw], [rt[0], rt[1],
                aw, 1]);
        }
        P.push([fx(.185) + .010*pf, .190, .8]);
        if (pf*(1 - K.cam) > .02) P.push([lerp(fx(.19), -.050, pf*(1 - K.cam)), .196, .42, 1], [fx(.19) + .010*pf, .192, .7, 1]);
        /* a camera rides on the chest and comes up to the eye, its strap with it */
        const cam = K.cam*tuck;
        if (cam > .01) {
            const a = M.cam,
                s = .66,
                C = [lerp(fx(.18) + .040*cam, .124, a), lerp(.186 + .004*q.b, .398 - shrug, a)],
                r = .043*cam,
                u = .031*cam;
            P.push([fx(.205), .212, s, 1], [C[0] - r, C[1] + u, s, 1], [C[0] - .5*r, C[1] + u, s, 1],
                [C[0] - .4*r, C[1] + u*1.5, s, 1], [C[0] + .4*r, C[1] + u*1.5, s, 1], [C[0] + .5*r, C[1] + u, s, 1],
                [C[0] + r, C[1] + u, s, 1], [C[0] + r, C[1] - u, s, 1], [C[0], C[1] - u, s, 1], [C[0], C[1] - .05*u, 1.0*cam, 1],
                [C[0], C[1] - u, s, 1], [C[0] - r, C[1] - u, s, 1], [C[0] - r, C[1] + u, s, 1], [fx(.205),
                    .212, s, 1]);
        }
        /* the far arm shows only when it has something to do: a pole, or a part in a gesture */
        const far = Math.max(K.p1, k2);
        if (far > .01) {
            let h2 = [.170 - .018*q.z, .132 - .012*q.z + .010*E.tired];
            h2 = [lerp(h2[0], M.hx2, k2), lerp(h2[1], M.hy2, k2)];
            const [e2, g2] = reach(h2, [.036, .268]),
                r2 = [lerp(fx(.19), .038, k2), lerp(.190, .262, k2)],
                w2 = .74,
                d2 = [lerp(h2[0], g2[0], k2), lerp(h2[1], g2[1], k2)],
                ee = [lerp(r2[0], lerp(r2[0] + .012, e2[0], k2), far), lerp(r2[1], lerp(r2[1] - .012, e2[1],
                    k2), far)],
                dd = [lerp(r2[0], d2[0], far), lerp(r2[1], d2[1], far)];
            let m = [[dd[0], dd[1], w2, 1]];
            if (K.p1 > .01) m = pole(dd, .06, K.p1, .72, k2, 0).pts;
            P.push([r2[0], r2[1], w2, 1], [ee[0], ee[1], w2], ...m, [ee[0], ee[1], w2], [r2[0], r2[1], w2, 1]);
        }
        if (Math.max(k, k2) < .6) P.push([fx(.222) + .030*pf, .226, .75]);
        P.push([fx(.262) + .008*pf, .264, .74]);

        /* the head: the face, then whatever is on it, then the hair behind */
        const nape = NAPE[F.back](q.z*.010 + .004*br - .05*E.blow*gust, clamp((K.load - .3)/.4), clamp(K.load*3.3)),
            hb = flat,
            H0 = [[.022, .320, .75], [.044, .334, .75], [.067, .374, .85]];
        if (K.shades > .01) {
            const s = K.shades;
            H0.push([.060, .396, lerp(.8, 1.25, s)], [lerp(.060, .030, s), .398, lerp(.8, 1.2, s)],
                [lerp(.060, .020, s), .402, .4], [lerp(.060, -.030, s), .408, .36], [lerp(.060, .020, s),
                    .402, .4], [lerp(.060, .030, s), .398, lerp(.8, 1.2, s)], [.060, .396, lerp(.8, 1.25, s)]);
        }
        H0.push([.055, .404, .72]);
        if (K.lamp > .01) {
            const s = K.lamp, y = K.hat[0] === 'none' ? 0 : .004;
            H0.push([.056, .420 + y, .75], [.056 + .034*s, .416 + y, .95, 1], [.056 + .036*s, .446 + y, .95, 1],
                [.052, .446 + y, .75]);
        }
        const crown = K.hat[0] === 'none' ? CROWN[F.top] : (HAT[K.hat[0]][F.hat % HAT[K.hat[0]].length]),
            H1 = K.hood > .5 ? onHead(K.poncho > .5 ? HOOD_ : HOOD, hood) : [...onHead(crown, K.hat[1]*flat),
                ...onHead(nape, hb)];
        const H = face2([...H0, ...H1], clamp((1 - M.turn)/2)),
            tl = nod + lean*.55 + q.b*.010,
            tilt = (x, y) => {
                const k = clamp((y - .30)/.03), r = rot(x, y - shrug*k, tl*k, -.005, .315);
                return [r[0] + shrug*.4*k, r[1]];
            };
        for (const v of H) {
            const z = v[1] < .302 ? [v[0], v[1]] : tilt(v[0], v[1]);
            P.push([z[0], z[1], v[2], v[3]]);
        }
        /* a hood that is down lies in a fold behind the neck */
        const fold = K.jacket*(1 - hood)*(1 - clamp(K.load*4));
        if (fold > .01) P.push([-.046 - .030*fold, .330, .85], [-.050 - .050*fold, .306, 1], [-.046 - .020*fold, .288, .85]);
        if (K.scarf > .01) {
            const s = K.scarf*(1 - .6*hood), rs = clamp(.16 + 1.05*E.blow*gust + .42*clamp(K.load*3)*tuck + .3*M.gust),
                T = [];
            let x = -.046, y = .312;
            for (let j = 1; j <= 5; j++) {
                const a = lerp(-1.70, -3.10, rs) + Math.sin(t*(3.2 + 7*E.blow) - j*1.25)*(.10 + .46*E.blow)*(.35 + .65*j/5) - lean*.5;
                x += Math.cos(a)*.050*s;
                y += Math.sin(a)*.050*s;
                T.push([x, y, j < 5 ? 1.35 : 1.1, j === 5 ? 1 : 0]);
            }
            P.push([lerp(-.044, -.040, s), .316, 1.1], [lerp(-.044, .000, s), .302, 1.25], [lerp(-.044, .040, s),
                .309, 1.1], [lerp(-.044, .000, s), .302, 1.25], [-.046, .312, 1.15], ...T, ...T.slice(0, -1).reverse(),
                [-.046, .308, 1]);
        }
        const iB = P.length;
        if (k3 > .01) {
            const s = [-.034, .280],
                [e3, g3] = reach([lerp(-.060, M.hx3, k3), lerp(.200, M.hy3, k3)], s, 1),
                w = .84,
                ee = [lerp(s[0], e3[0], k3), lerp(s[1], e3[1], k3)],
                dd = [lerp(s[0], g3[0], k3), lerp(s[1], g3[1], k3)];
            P.push([s[0], s[1], w, 1], [ee[0], ee[1], w], [dd[0], dd[1], w, 1], [ee[0], ee[1], w], [s[0],
                s[1], w, 1]);
        }
        if (K.poncho > .5) P.push(...onBack(bell_(.035 + .075*big, big, q.z*.008 - .02*E.blow*gust, lean),
            cape)); else {
                const b = onBack(packOf(K.pack[0], q), K.pack[1]*tuck);
                if (K.pack[0] === 'n' || K.pack[1]*tuck < .02) b.forEach(v => {v[0] -= .014*pf*(1 - Math.cos((v[1] - .045)*90))*.5;});
                const z = b[b.length - 1];
                b[b.length - 1] = [z[0] - .040*coat, lerp(z[1], -.034 + .03*K.puffy - .06*lean, coat), z[2],
                    coat > .02 ? 1 : 0];
                P.push(...b);
            }
        /* under a poncho the legs begin at the hem */
        const hem = Math.max(cape*.27, coat*.12),
            hm = Math.max(cape, coat),
            top = (l, s) => [lerp(hx + s*h, lerp(hx, l.kn[0], hem), hm), lerp(hy + .010*h, lerp(hy, l.kn[1],
                hem), hm), 1.05, hm > .02 ? 1 : 0];
        const pts = [...lr.pts, top(lr, -.006)];
        const i0 = pts.length;
        for (const v of P) pts.push(v.px ? v.px : B(v));
        pts.push(top(lf, .006), ...lf.pts.reverse());
        /* the drips of line that keep a lifted foot joined to the trail */
        const rL = Math.max(0, R.ty),
            fL = Math.max(0, A.ty),
            xs = lr.toe[0] - (.05 + Math.min(rL, .05 + rL*.2)*3.2)*h*(rL > .004 ? 1 : 0),
            xe = lf.toe[0] + (.05 + Math.min(fL, .05 + fL*.2)*3.0)*h*(fL > .004 ? 1 : 0),
            at = (x, y) => {const v = tilt(x, y); return B(v);};
        if (M.raise > 0 && tip) {
            const s = io(M.raise*3);
            tip = [lerp(lf.toe[0], tip[0], s), lerp(lf.toe[1], tip[1], s)];
        } else tip = null;
        return {F, h, pts, iBack: i0 + iB, xs, xe, rL, fL, tip, toeR: lr.toe, toeF: lf.toe, hip: [hx, hy],
            head: at(0, .40), mouth: at(.070, .350), lampAt: at(.092, .430), aim: -tl + lean + .30, lamp: K.lamp*(1 - M.lampOff)*(1 +
                .7*M.lampUp)};
    }

    /* turning the head: the drawing slides round to its own mirror image, so the skull keeps its width and only the face
       and the brim travel */
    const HL = line();
    function face2(H, a) {
        if (a <= .001) return H;
        run(H, HL, .012);
        const m = 46, n = HL.n - 1, A = [];
        for (let i = 0; i <= m; i++) {
            const u = i/m*n, p = Math.floor(u), q = Math.min(n, p + 1), f = u - p;
            const s = (1 - i/m)*n, p2 = Math.floor(s), q2 = Math.min(n, p2 + 1), f2 = s - p2;
            A.push([lerp(lerp(HL.x[p], HL.x[q], f), .006 - lerp(HL.x[p2], HL.x[q2], f2), a), lerp(lerp(HL.y[p],
                HL.y[q], f), lerp(HL.y[p2], HL.y[q2], f2), a), lerp(lerp(HL.w[p], HL.w[q], f), lerp(HL.w[p2],
                    HL.w[q2], f2), a)]);
        }
        return A;
    }
    /* slack: the drawn person relaxed toward a thread lying on the ground. e = 1 is the person, 0 the bare trail */
    const PA = new Float32Array(MAX + 1), PB = new Float32Array(MAX + 1), PW = new Float32Array(MAX + 1);
    function slack(o, S, e, out, cx) {
        const n = o.n, v = 1 - e, r0 = n*.30*Math.pow(v, 1.15), rise = io5(clamp(e/.86)), H = slack.h;
        for (let i = 0; i < n; i++) H[i] = S.gy(o.x[i]) - o.y[i];
        for (let pass = 0; pass < 3; pass++) {
            PA[0] = PB[0] = PW[0] = 0;
            for (let i = 0; i < n; i++) {
                PA[i + 1] = PA[i] + o.x[i];
                PB[i + 1] = PB[i] + H[i];
                PW[i + 1] = PW[i] + o.w[i];
            }
            for (let i = 0; i < n; i++) {
                const r = Math.min(r0, i, n - 1 - i), a = Math.floor(i - r), b = Math.ceil(i + r), m = b - a + 1;
                o.x[i] = (PA[b + 1] - PA[a])/m;
                H[i] = (PB[b + 1] - PB[a])/m;
                o.w[i] = (PW[b + 1] - PW[a])/m;
            }
        }
        const xs = o.x[0], xe = o.x[n - 1], pull = io(clamp(1 - e*1.5));
        for (let i = 0; i < n; i++) {
            const u = i/(n - 1),
                x = lerp(o.x[i], lerp(xs, xe, u), pull),
                wv = out ? 0 : (.5 - .5*Math.cos(u*TAU*2))*Math.sin(Math.PI*u)*.050*S.h*Math.sin(Math.PI*clamp(e/.55)); /* loose thread lies wider than a person stands */
            o.x[i] = cx + (x - cx)*(1 + (out ? .9 : 1.5)*io(v)*Math.sin(Math.PI*u));
            o.y[i] = S.gy(o.x[i]) - H[i]*rise - Math.max(-.004*S.h, wv);
            o.w[i] = lerp(1.2, o.w[i], io(e*1.4));
        }
    }
    slack.h = new Float32Array(MAX);

    return {draw(c, S) {
        const h = S.h,
            W = S.W,
            t = S.t,
            ng = clamp(S.night),
            g = S.gag,
            k = S.k,
            Y = S.year,
            wT = S.lineW*.82 /* the trail */ ,
            wB = .0350*h /* the body */ ,
            u = g ? g.u : 0,
            K = g ? g.k : '',
            step = Math.max(1.4, h*.0125);
        const party = [...S.party].sort((a, b) => a.x - b.x), lead = party[party.length - 1];
        /* ---- the year: the stick goes up and the sand gathers behind it into the numerals, the stick comes down and
           the wind takes them (the sand itself belongs to the film) ---- */
        let yr = null;
        if (Y) {
            const q = Y.T/5.4, v = Y.t/q;
            yr = {v, raise: io5((v - .10)/.95)*(1 - io5((v - 3.75)/.95)), ink: rgb(year(+Y.y)), old: rgb(year(+Y.y - 1)),
                d: Y.box.x - (W*.52 - Y.box.w/2)};
        }
        const gy = S.gy;

        /* ---- colour: this year on the ground, each person's own ink above it ---- */
        const nt = smooth(.44, .56, ng),
            lit = (c_) => mix(c_, CREAM, .34*nt),
            lineAt = x => {
                if (!yr || Y.first) return S.line;
                const xb = S.x0 + yr.d*5,
                    w = 145*k/.8,
                    a = mix(yr.old, yr.ink, io((yr.v - 5.4)/1.1)),
                    b = mix(yr.old, yr.ink, io((yr.v + .05)/.5));
                return mix(a, b, smooth(-w, w, x - xb));
            };
        let gInk;
        if (yr && !Y.first) {
            gInk = c.createLinearGradient(0, 0, W, 0);
            for (let i = 0; i <= 16; i++) gInk.addColorStop(i/16, css(lit(lineAt(W*i/16))));
        } else gInk = css(lit(S.line));
        const DK = [26, 28, 44],
            halo = css(mix(CREAM, DK, nt), lerp(.86, .60, nt)),
            soft = css(mix(CREAM, DK, nt), lerp(.085, .08, nt)),
            hE = 1.35*Math.max(.85, k);

        /* ---- pose everybody ---- */
        feel(S);
        const out = [], now = g && TR[K], doer = now && S.party[g.who];
        party.forEach((p, i) => {
            const tr = {};
            if (doer && doer.id === p.id) now.go(u, bell(u), tr); else if (now && now.reply && p.me) now.reply(u, bell(u),
                tr);
            if (yr) {
                const lk = bell(clamp((yr.v - .5)/4.2), .2, .2);
                tr.tilt = (tr.tilt || 0) + .16*lk;
                if (p.me) {
                    tr.raise = yr.raise;
                    tr.arm = yr.raise;
                    tr.hx = .196;
                    tr.hy = .330;
                }
            }
            const z = pose(p, S, tr), o = run(z.pts, pool[i] || (pool[i] = line()), step);
            z.o = o;
            z.p = p;
            /* where the back and pack begin, in steps, so that half can be laid over the other */
            {
                const v = z.pts[z.iBack];
                let bi = 0, bd = 1e9;
                for (let j = o.n*.3 | 0; j < o.n; j++) {
                    const d = Math.abs(o.x[j] - v[0]) + Math.abs(o.y[j] - v[1]);
                    if (d < bd - 1e-3) {bd = d; bi = j;}
                    if (bd < .6) break;
                }
                z.cut = bi;
                z.knee = Math.round(lerp(bi, o.n, .80));
            }
            z.e = 1;
            const ar = clamp(p.arr), dp = clamp(p.dep);
            if (ar < 1 || dp > 0) {
                const e = dp > 0 ? 1 - io(dp/.94) : io((ar - .04)/.92);
                z.e = e; /* slide the ends down to the ground first */
                const xs = z.toeR[0], xe = z.toeF[0];
                z.xs = lerp(xs, z.xs, e);
                z.xe = lerp(xe, z.xe, e);
                slack(o, S, e, dp > 0, p.x);
            }
            out.push(z);
        });

        /* ---- the light. The film sends it (S.pass 0..1) and it is only ever a place on the stroke: up from the trail
           behind, through each person in turn, out at the front toe. The line under it is repainted whole, brighter and a
           little fuller, so the ink never goes hollow ---- */
        const ps = clamp(S.pass), LIT = [255, 204, 92], lights = [], SG = TH2;
        const roads = [];
        const trail = (a, b, wa, wb_, la, lb) => { /* from a to b along the ground; where a foot has lifted, la or lb is the lifted toe and the line thins as it
           follows it up */
            if (b - a < .5 && !la && !lb) return;
            const o = pool2[roads.length] || (pool2[roads.length] = line());
            let n = 0;
            const thin = la || lb ? clamp((b - a)/(h*.34), .42, 1) : 1;
            wa = la ? Math.min(wa, thin) : wa;
            wb_ = lb ? Math.min(wb_, thin) : wb_;
            const N = Math.max(2, Math.min(700, Math.ceil((b - a)/Math.max(3, h*.045))));
            if (la) {
                for (let i = 0; i < 10; i++) {
                    const v = i/10, s = 1 - v, x = lerp(la[0], a, v);
                    o.x[n] = x;
                    o.y[n] = lerp(la[1], gy(x), io(v));
                    o.w[n] = lerp(la[2], wa, v*v);
                    n++;
                }
            }
            for (let i = 0; i <= N; i++) {
                const x = lerp(a, b, i/N);
                o.x[n] = x;
                o.y[n] = gy(x);
                o.w[n] = (1 + (.09*Math.sin((x + S.X)*.0131) + .05*Math.sin((x + S.X)*.031 + 2))*clamp(Math.min(x - a, b - x)/(h*.35)))*lerp(wa,
                    wb_, i/N);
                n++;
            }
            if (lb) {
                for (let i = 1; i <= 10; i++) {
                    const v = i/10, x = lerp(b, lb[0], v);
                    o.x[n] = x;
                    o.y[n] = lerp(gy(x), lb[1], io(v));
                    o.w[n] = lerp(wb_, lb[2], 1 - (1 - v)*(1 - v));
                    n++;
                }
            }
            o.n = n;
            o.slot = slot;
            roads.push(o);
        };
        let slot = 0;
        const hair = (l, p, e) => [p[0], p[1], lerp(1, .24, io(l/.030))];
        let x = -30;
        for (let i = 0; i < out.length; i++) {
            const z = out[i];
            slot = i;
            let to = z.rL > .004 ? z.xs : z.toeR[0];
            if (to < x) x = to = (x + to)/2; /* two feet close together share the ground between them */
            trail(x, to, 1, 1, i ? (out[i - 1].fL > .004 ? hair(out[i - 1].fL, out[i - 1].toeF, 1) : null) : null, z.rL > .004 ? hair(z.rL,
                z.toeR, 1) : null);
            x = z.fL > .004 ? z.xe : z.toeF[0];
        }
        slot = out.length;
        const last = out[out.length - 1], Lz = last, Lh = Lz.fL > .004 ? hair(Lz.fL, Lz.toeF, 1) : null;
        trail(x, W + 30, 1, 1, Lh);

        /* ---- headlamps: a soft fan of light on the way ahead, under everybody ---- */
        for (const z of out) if (z.lamp > .01) {
            const a = clamp(z.lamp*smooth(.10, .75, E.dark)*io(z.e*z.e)*.80, 0, .95), l = h*1.55;
            if (a < .01) continue;
            c.save();
            c.globalAlpha = a;
            c.translate(z.lampAt[0], z.lampAt[1]);
            c.rotate(clamp(z.aim, .12, .75));
            c.drawImage(CONE, 0, -l*.34, l, l*.68);
            c.restore();
        }
        /* ---- ink. First the paper round everything, then the line, so nothing ever cuts it ---- */
        const under = (o, n, w) => {
            c.fillStyle = soft;
            c.beginPath();
            brush(c, o, 0, n, w, hE*2.2);
            c.fill();
            c.beginPath();
            brush(c, o, 0, n, w, hE*3.6);
            c.fill();
            if (w < wT) {
                c.beginPath();
                brush(c, o, 0, n, w, hE*5.4);
                c.fill();
            }
        },
            edge = (o, n, w) => {
                c.fillStyle = halo;
                c.beginPath();
                brush(c, o, 0, n, w, hE);
                c.fill();
            };
        if (ps > 0) { /* measure the stroke in the order a finger would follow it */
            const Q_ = [];
            for (let i = 0; i <= out.length; i++) {
                for (const o of roads) if (o.slot === i) Q_.push([o, wT]);
                if (out[i]) Q_.push([out[i].o, wB]);
            }
            let at = 0, toe = 0, tail = 0;
            const D = [];
            for (const [o, w] of Q_) {
                const d = o.d || (o.d = new Float32Array(MAX));
                d[0] = at;
                for (let i = 1; i < o.n; i++) {
                    d[i] = d[i - 1] + Math.hypot(o.x[i] - o.x[i - 1], o.y[i] - o.y[i - 1]);
                    if (!D.length && o.x[i] < 0) tail = d[i];
                }
                at = d[o.n - 1];
                D.push(o);
                if (o === last.o) toe = at;
            }
            const ctr = lerp(tail, toe, ps), fade = io(ps/.10), lb = h*lerp(1.7, .35, io((ps - .86)/.14)),
                lf = h*.42;
            for (const [o, w] of Q_) {
                const d = o.d;
                if (d[o.n - 1] < ctr - lb || d[0] > ctr + lf) continue;
                const v = o.v || (o.v = new Float32Array(MAX));
                let a = -1, b = -1;
                for (let i = 0; i < o.n; i++) {
                    const e = d[i] - ctr;
                    v[i] = fade*io(1.45*(e > 0 ? io(1 - e/lf) : io(1 + e/lb)));
                    if (v[i] > .01) {if (a < 0) a = i; b = i;}
                }
                if (b > a) lights.push({o, w, a, b});
            }
        }
        const lamp = (o, i0, i1, ink) => {
            const l = lights.find(l => l.o === o);
            if (!l) return;
            const a = Math.max(l.a, i0), b = Math.min(l.b, i1);
            for (let i = a; i < b; i++) SG.x[i] = o.x[i], SG.y[i] = o.y[i], SG.w[i] = o.w[i]*(1 + .30*o.v[i]) + .10*o.v[i];
            SG.x[b] = o.x[b];
            SG.y[b] = o.y[b];
            SG.w[b] = o.w[b]*(1 + .30*o.v[b]) + .10*o.v[b];
            SG.n = b + 1;
            const m3 = l.w === wT ? 1 : 3;
            for (let i = a; i < b; i += m3) {
                const j = Math.min(b, i + m3), m = (i + j) >> 1;
                c.fillStyle = css(mix(ink(o.x[m], o.y[m]), LIT, .88*o.v[m]));
                c.beginPath();
                brush(c, SG, i, j, l.w);
                c.fill();
            }
        };
        for (const o of roads) under(o, o.n - 1, wT);
        for (const z of out) {
            const o = z.o, n = o.n - 1;
            c.fillStyle = css(mix(CREAM, DK, nt), lerp(.34, .22, nt)*io(z.e*1.2));
            c.beginPath();
            for (let j = 0; j <= n; j++) j ? c.lineTo(o.x[j], o.y[j]) : c.moveTo(o.x[j], o.y[j]);
            c.fill();
            under(o, n, wB);
        }
        for (const o of roads) edge(o, o.n - 1, wT);
        for (const z of out) edge(z.o, z.o.n - 1, wB);
        for (const [e, al] of [[11, .055], [9, .06], [7, .07], [5, .08], [3, .10]]) for (const l of lights) {
            const o = l.o;
            for (let i = l.a; i <= l.b; i++) {
                SG.x[i] = o.x[i];
                SG.y[i] = o.y[i];
                SG.w[i] = o.w[i] + 2*e*k*o.v[i]/l.w;
            }
            SG.n = l.b + 1;
            c.fillStyle = `rgba(255,190,84,${al})`;
            c.beginPath();
            brush(c, SG, l.a, l.b, l.w);
            c.fill();
        }
        c.fillStyle = gInk;
        for (const o of roads) {
            c.beginPath();
            brush(c, o, 0, o.n - 1, wT);
            c.fill();
        }
        for (const o of roads) lamp(o, 0, o.n - 1, x => lit(lineAt(x)));
        out.forEach((z, i) => {
            const o = z.o,
                p = z.p,
                n = o.n - 1,
                gyp = gy(p.x),
                own = mix(mix(p.ink, SOOT, .20), [255, 240, 212], .62*nt),
                gd = c.createLinearGradient(0, gyp - h*.03, 0, gyp - h*.36),
                lc = lit(lineAt(p.x));
            gd.addColorStop(0, css(lc));
            gd.addColorStop(.35, css(mix(lc, own, .38)));
            gd.addColorStop(1, css(own));
            const inkAt = (x, y) => {
                const v = clamp((gyp - h*.03 - y)/(h*.33));
                return v < .35 ? mix(lc, own, .38*v/.35) : mix(lc, own, lerp(.38, 1, (v - .35)/.65));
            };
            c.fillStyle = gd;
            c.beginPath();
            brush(c, o, 0, z.cut, wB);
            c.fill();
            lamp(o, 0, z.cut, inkAt);
            /* the small deliberate gap, where the line passes behind itself */
            if (z.e > .9) {
                c.fillStyle = css(mix(CREAM, DK, nt), lerp(.96, .85, nt));
                c.beginPath();
                brush(c, o, z.cut, z.knee, wB, Math.max(.9, k*1.05), 10);
                c.fill();
            }
            c.fillStyle = gd;
            c.beginPath();
            brush(c, o, z.cut, n, wB);
            c.fill();
            lamp(o, z.cut, n, inkAt);
        });
        if (now && now.fx) {
            const z = out.find(z => z.p.id === doer?.id);
            if (z && z.e > .98) {
                c.save();
                now.fx(c, z, u, S);
                c.restore();
            }
        }
    }};
}

/* gap: how much room each takes on the trail. yearBox: the sand year stands behind people, who are taller than animals
   */
return {gap: 1.16, yearBox: [.84, .10], topOf: () => 1.17, moments: TRICKS, make};
})();
