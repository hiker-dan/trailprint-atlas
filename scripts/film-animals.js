/**
 * THE ANIMALS — every friend as an animal that really was the wildlife note on a
 * hike we walked together, drawn as a nineteenth-century wood engraving that got
 * up and walked. Copied from the version Danny approved in December 2026, line for
 * line; it is not to be redesigned. Asked for only when somebody chooses them.
 *
 * Nothing here is a picture file: each animal is a set of outlines. Once, before
 * it is first needed, each outline is (1) swollen into a rounded form, (2) lit
 * from the upper left, (3) cut into lines that run with the coat, thick in shadow
 * and gone in light. A second plate is cut at the same time for the night, where
 * the lines are the light instead of the shadow (Bewick's white-line engraving).
 * The plates then bend on real joints, so there are no seams.
 *
 * Drawing units: 100 = a standing person. x runs forward, the second number is
 * HEIGHT above the ground.
 *
 * NEVER CLAIM THAT ANYBODY MET AN ANIMAL (Danny). Each is only the hike's own
 * wildlife note, and does only what that animal does in that weather.
 */
const FilmAnimals = (() => {
'use strict';
const { TAU, clamp, lerp, smooth } = TrailprintWind;
const { hash, seedOf, mix } = FilmInk;

const TAU_ = TAU,
    sin = Math.sin,
    cos = Math.cos,
    abs = Math.abs,
    hyp = (a, b) => Math.sqrt(a*a + b*b),
    min = Math.min,
    max = Math.max,
    PI = Math.PI,
    fr = x => x - Math.floor(x),
    ez = x => {x = clamp(x); return x*x*(3 - 2*x);},
    bump = (a, b, c, d, x) => smooth(a, b, x)*(1 - smooth(c, d, x)),
    DEG = PI/180;

/* ---------------------------------------------------------------- the drawing hand
   ---------------------------------------------------------------- */
/* a soft curve through points; a third number marks a sharp corner. y is flipped here, once: heights above become screen
   y */
const curve = (P, closed = true, n = 7) => {
    const N = P.length,
        o = [],
        g = i => closed ? P[(i % N + N) % N] : P[clamp(i, 0, N - 1)],
        tan = i => {
            const a = g(i - 1), b = g(i), c = g(i + 1);
            if (b[2]) return [0, 0];
            const x = c[0] - a[0], y = c[1] - a[1], l = hyp(x, y) || 1;
            return [x/l, y/l];
        };
    for (let i = 0; i < (closed ? N : N - 1); i++) {
        const b = g(i),
            c = g(i + 1),
            l = hyp(c[0] - b[0], c[1] - b[1])*.36,
            t0 = tan(i),
            t1 = tan(i + 1),
            x1 = b[0] + t0[0]*l,
            y1 = b[1] + t0[1]*l,
            x2 = c[0] - t1[0]*l,
            y2 = c[1] - t1[1]*l;
        for (let k = 0; k < n; k++) {
            const t = k/n, q = 1 - t, A = q*q*q, B = 3*q*q*t, C = 3*q*t*t, D = t*t*t;
            o.push([A*b[0] + B*x1 + C*x2 + D*c[0], -(A*b[1] + B*y1 + C*y2 + D*c[1])]);
        }
    }
    if (!closed) o.push([P[N - 1][0], -P[N - 1][1]]);
    return o;
};
const box3 = (F, w, h, r, p = 3) => {
    r = max(1, Math.round(r));
    const T = new Float32Array(max(w, h));
    for (let q = 0; q < p; q++) {
        for (let y = 0; y < h; y++) {
            let a = 0;
            const o = y*w;
            for (let k = -r; k <= r; k++) a += F[o + clamp(k, 0, w - 1)];
            for (let x = 0; x < w; x++) {T[x] = a/(2*r + 1); a += F[o + min(w - 1, x + r + 1)] - F[o + max(0, x - r)];}
            for (let x = 0; x < w; x++) F[o + x] = T[x];
        }
        for (let x = 0; x < w; x++) {
            let a = 0;
            for (let k = -r; k <= r; k++) a += F[clamp(k, 0, h - 1)*w + x];
            for (let y = 0; y < h; y++) {T[y] = a/(2*r + 1); a += F[min(h - 1, y + r + 1)*w + x] - F[max(0, y - r)*w + x];}
            for (let y = 0; y < h; y++) F[y*w + x] = T[y];
        }
    }
    return F;
};
/* exact distance to the edge, both ways of the grid */
const edt = (M, w, h) => {
    const I = 1e9,
        D = new Float32Array(w*h),
        n = max(w, h),
        f = new Float32Array(n),
        v = new Int32Array(n),
        z = new Float32Array(n + 1),
        d = new Float32Array(n);
    const one = m => {
        let k = 0;
        v[0] = 0;
        z[0] = -I;
        z[1] = I;
        for (let q = 1; q < m; q++) {
            let s = ((f[q] + q*q) - (f[v[k]] + v[k]*v[k]))/(2*q - 2*v[k]);
            while (s <= z[k]) {k--; s = ((f[q] + q*q) - (f[v[k]] + v[k]*v[k]))/(2*q - 2*v[k]);}
            k++;
            v[k] = q;
            z[k] = s;
            z[k + 1] = I;
        }
        k = 0;
        for (let q = 0; q < m; q++) {while (z[k + 1] < q) k++; d[q] = (q - v[k])*(q - v[k]) + f[v[k]];}
    };
    for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) f[y] = M[y*w + x] ? 1e7 : 0;
        one(h);
        for (let y = 0; y < h; y++) D[y*w + x] = d[y];
    }
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) f[x] = D[y*w + x];
        one(w);
        for (let x = 0; x < w; x++) D[y*w + x] = Math.sqrt(d[x]);
    }
    return D;
};

let SEED = 1;
const rnd = () => hash(SEED++*1.3171),
    rr = (a, b) => a + (b - a)*rnd(),
    wob = (x, s) => {
        const i = Math.floor(x), f = x - i, u = f*f*(3 - 2*f);
        return lerp(hash(i*1.7 + s), hash(i*1.7 + 1.7 + s), u);
    };
const LX = -.52, LY = -.70, LZ = .49; /* the lamp: upper left, as on every engraver's bench */

/* one outline becomes one engraved plate. R day line, G night line, B the order it is cut in, A paper */
function engrave(Q, o) {
    const {ppu, gap, s} = o, pad = 7/s, O = curve(Q.P), N = O.length;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of O) {
        x0 = min(x0, p[0]);
        x1 = max(x1, p[0]);
        y0 = min(y0, p[1]);
        y1 = max(y1, p[1]);
    }
    x0 -= pad;
    y0 -= pad;
    x1 += pad;
    y1 += pad;
    const w = Math.ceil((x1 - x0)*ppu), h = Math.ceil((y1 - y0)*ppu), cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const c = cv.getContext('2d', {willReadFrequently: true});
    /* the form */
    const fq = 2.5*s,
        fw = Math.ceil((x1 - x0)*fq) + 1,
        fh = Math.ceil((y1 - y0)*fq) + 1,
        fc = document.createElement('canvas');
    fc.width = fw;
    fc.height = fh;
    const fx = fc.getContext('2d', {willReadFrequently: true}),
        path = (g, P, k) => {
            g.beginPath();
            P.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] - x0)*k, (p[1] - y0)*k));
            g.closePath();
        };
    const ras = P => {
        fx.clearRect(0, 0, fw, fh);
        fx.fillStyle = '#fff';
        path(fx, P, fq);
        fx.fill();
        const d = fx.getImageData(0, 0, fw, fh).data, M = new Float32Array(fw*fh);
        for (let i = 0; i < M.length; i++) M[i] = d[i*4 + 3]/255;
        return M;
    };
    const M = ras(O), D = edt(M.map(v => v > .5 ? 1 : 0), fw, fh), R = Q.R || 9, H = new Float32Array(fw*fh);
    for (let i = 0; i < H.length; i++) {
        const d = min(1, D[i]/fq/R);
        H[i] = Math.sqrt(max(0, 1 - (1 - d)*(1 - d)))*R*(Q.deep || .8);
    }
    box3(H, fw, fh, fq*(Q.soft || 1)*.8/s**.5, 3);
    for (const b of Q.bumps || []) {
        const [bx, by, rx, ry, am, ro = 0] = b, ca = cos(-ro*DEG), sa = sin(-ro*DEG);
        for (let y = 0, i = 0; y < fh; y++) for (let x = 0; x < fw; x++, i++) {
            const dx = x/fq + x0 - bx, dy = y/fq + y0 + by, a = (dx*ca - dy*sa)/rx, q = (dx*sa + dy*ca)/ry, e = a*a + q*q;
            if (e < 4) H[i] += am*Math.exp(-e*1.6);
        }
    }
    const A = new Float32Array(fw*fh).fill(Q.tone ?? .35);
    for (const m of Q.marks || []) {
        if (m.P) {
            const K = box3(ras(curve(m.P)), fw, fh, fq*(m.soft ?? .8), 2);
            for (let i = 0; i < A.length; i++) A[i] = lerp(A[i], m.v, K[i]*(m.a ?? 1));
        } else {
            const [mx, my, rx, ry, v, ro = 0, am = 1] = m, ca = cos(-ro*DEG), sa = sin(-ro*DEG);
            for (let y = 0, i = 0; y < fh; y++) for (let x = 0; x < fw; x++, i++) {
                const dx = x/fq + x0 - mx, dy = y/fq + y0 + my, a = (dx*ca - dy*sa)/rx, q = (dx*sa + dy*ca)/ry, e = a*a + q*q;
                if (e < 5) A[i] = lerp(A[i], v, min(1, 1.25*Math.exp(-e*e*.9))*am);
            }
        }
    }
    const DK = new Float32Array(fw*fh), LT = new Float32Array(fw*fh);
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
        const i = y*fw + x, xm = max(0, x - 1), xp = min(fw - 1, x + 1), ym = max(0, y - 1), yp = min(fh - 1, y + 1);
        let nx = -(H[y*fw + xp] - H[y*fw + xm])*fq/2, ny = -(H[yp*fw + x] - H[ym*fw + x])*fq/2;
        const l = Math.sqrt(nx*nx + ny*ny + 1),
            lam = max(0, (nx*LX + ny*LY + LZ)/l),
            sh = 1 - min(1, lam*1.12),
            t = A[i],
            ed = 1 - min(1, D[i]/fq/(2.4/s)); /* a breath of light along the shadowed edge */
        DK[i] = clamp(t*(.76 + .55*sh) + (sh - .30)*(.92 - .72*t) - (sh > .6 ? ed*.22 : 0));
        LT[i] = clamp((1 - sh)*1.15*(1 - .35*t) + .02 + (ed*.25));
    }
    const fd = Q.fade, FV = fd ? (x, y) => 1 - smooth(fd[1], fd[0], -y + (fd[2] || 0)*(x - (fd[3] || 0))) : null;
    if (fd) for (let y = 0, i = 0; y < fh; y++) for (let x = 0; x < fw; x++, i++) {
        const v = FV(x/fq + x0, y/fq + y0), q = smooth(.10, .55, v);
        DK[i] *= q;
        LT[i] = LT[i]*(.35 + .65*q);
    }
    const at = (F, x, y) => {
        const u = clamp((x - x0)*fq, 0, fw - 1.01), v = clamp((y - y0)*fq, 0, fh - 1.01), i = u | 0, j = v | 0, a = u - i, b = v -
            j, k = j*fw + i;
        return (F[k]*(1 - a) + F[k + 1]*a)*(1 - b) + (F[k + fw]*(1 - a) + F[k + fw + 1]*a)*b;
    },
        inside = (x, y) => at(M, x, y) > .5;
    /* which way the coat lies */
    const G = (Q.flow || [[0, 0, 180]]).map(([a, b, t]) => [a, -b, cos(t*DEG), -sin(t*DEG)]),
        dir = (x, y, o2) => {
            let u = 0, v = 0;
            for (const q of G) {
                const dx = x - q[0], dy = y - q[1], k = 1/(dx*dx + dy*dy + 3);
                u += q[2]*k;
                v += q[3]*k;
            }
            const l = hyp(u, v) || 1;
            o2[0] = u/l;
            o2[1] = v/l;
        };
    /* evenly spaced lines that never touch */
    const lines = (sep, rot, minD) => {
        const cw = Math.ceil((x1 - x0)/sep) + 2,
            ch = Math.ceil((y1 - y0)/sep) + 2,
            cell = Array.from({length: cw*ch}, () => []),
            near = (x, y, r, id) => {
                const i = ((x - x0)/sep | 0), j = ((y - y0)/sep | 0);
                for (let b = max(0, j - 1); b <= min(ch - 1, j + 1); b++) for (let a = max(0, i - 1); a <= min(cw - 1, i + 1); a++) for (const p of cell[b*cw +
                    a]) if (p[2] !== id && (p[0] - x)**2 + (p[1] - y)**2 < r*r) return true;
                return false;
            },
            cr = cos(rot),
            sr = sin(rot),
            out = [],
            v = [0, 0],
            st = .75/s;
        let id = 0;
        const S = [];
        for (let y = y0; y < y1; y += sep*.8) for (let x = x0; x < x1; x += sep*2.2) S.push([x + rnd()*sep*2, y + rnd()*sep*.5]);
        for (const [sx, sy] of S) {
            if (!inside(sx, sy) || near(sx, sy, sep*.94, -1) || minD && at(DK, sx, sy) < minD) continue;
            id++;
            const L = [[sx, sy, id]];
            for (const dn of [1, -1]) {
                let x = sx, y = sy;
                for (let k = 0; k < 160; k++) {
                    dir(x, y, v);
                    x += (v[0]*cr - v[1]*sr)*st*dn;
                    y += (v[0]*sr + v[1]*cr)*st*dn;
                    if (!inside(x, y) || near(x, y, sep*.60, id) || minD && at(DK, x, y) < minD) break;
                    const p = [x, y, id];
                    dn > 0 ? L.push(p) : L.unshift(p);
                }
            }
            if (L.length < 4) continue;
            for (const p of L) cell[((p[1] - y0)/sep | 0)*cw + ((p[0] - x0)/sep | 0)].push(p);
            out.push(L);
        }
        return out;
    };
    const rib = (L, W) => { /* a line that swells and tapers; it simply is not there where it is too thin */
        const n = L.length;
        let a = -1;
        for (let i = 0; i <= n; i++) {
            const on = i < n && W[i] > .13/s;
            if (on && a < 0) a = i;
            if (!on && a >= 0) {
                if (i - a > 2) {
                    const U = [], V = [];
                    for (let k = a; k < i; k++) {
                        const p = L[max(a, k - 1)],
                            q = L[min(i - 1, k + 1)],
                            dx = q[0] - p[0],
                            dy = q[1] - p[1],
                            l = hyp(dx, dy) || 1,
                            tp = min(1, (k - a + .4)/3, (i - k - .6)/3),
                            z = W[k]*tp/2;
                        U.push([L[k][0] - dy/l*z, L[k][1] + dx/l*z]);
                        V.push([L[k][0] + dy/l*z, L[k][1] - dx/l*z]);
                    }
                    U.concat(V.reverse()).forEach((p, k) => c[k ? 'lineTo' : 'moveTo'](p[0], p[1]));
                }
                a = -1;
            }
        }
    };
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    const op = (m, col) => {c.globalCompositeOperation = m; c.fillStyle = c.strokeStyle = col;};
    c.setTransform(ppu, 0, 0, ppu, -x0*ppu, -y0*ppu);
    c.lineJoin = c.lineCap = 'round';
    const DAY = '#f00',
        NIT = '#0f0',
        PAP = '#00f',
        shape = P => {
            c.beginPath();
            P.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0], p[1]));
            c.closePath();
        };
    op('lighter', PAP);
    shape(O);
    c.fill();
    /* shade */
    const T1 = lines(gap*(Q.gap || 1), 0), fur = Q.fur ?? 1;
    for (const night of [0, 1]) {
        op('lighter', night ? NIT : DAY);
        c.beginPath();
        T1.forEach((L, j) => {
            const ph = hash(j*3.3), dl = (Q.dash || 11)/s*(.7 + .7*hash(j*1.9));
            rib(L, L.map((p, k) => {
                const v = at(night ? LT : DK, p[0], p[1]), n = .80 + .42*wob(k*.31, j*7.7);
                let q = night ? max(0, v - .10)*1.0 : max(0, v - .09)*1.06;
                const e = fr(k*.75/s/dl + ph), brk = sin(PI*e);
                q *= lerp(1, min(1, brk*1.7), fur*(1 - smooth(.45, .85, v)));
                return gap*(Q.gap || 1)*min(.96, q*(Q.press || 1))*n;
            }));
        });
        c.fill();
    }
    /* cross-hatching, only in the deepest shade */
    const T2 = lines(gap*(Q.gap || 1)*1.12, (Q.cross || 52)*DEG, .60);
    op('lighter', DAY);
    c.beginPath();
    T2.forEach((L, j) => rib(L, L.map((p, k) => gap*min(.62, max(0, at(DK, p[0], p[1]) - .55)*1.15)*(.8 + .4*wob(k*.3, j)))));
    c.fill();
    /* hairs: dark on light, and pale ones cut back out of the dark */
    const hair = Q.hair ?? 1;
    if (hair > 0) {
        const v = [0, 0], area = (x1 - x0)*(y1 - y0), n = area*s*s*.34*hair/(gap*s) | 0, set = [[],
            [], []];
        for (let i = 0; i < n; i++) {
            const x = rr(x0, x1), y = rr(y0, y1);
            if (!inside(x, y)) continue;
            const dk = at(DK, x, y);
            dir(x, y, v);
            const a = rr(-.32, .32), L = [], l = (Q.hl || 4.2)/s*rr(.6, 1.3), m = 6;
            let X = x, Y = y, a0 = a;
            for (let k = 0; k <= m; k++) {
                L.push([X, Y]);
                const cr = cos(a0), sr = sin(a0);
                X += (v[0]*cr - v[1]*sr)*l/m;
                Y += (v[0]*sr + v[1]*cr)*l/m;
                a0 *= .8;
            }
            if (!inside(X, Y)) continue;
            const W = q => L.map((p, k) => q*sin(PI*min(1, (k + .6)/m*.9 + .08)));
            if (dk > .52 && rnd() < (Q.cutback ?? .62)) set[1].push([L, W(gap*rr(.34, .62))]); else if (rnd() < dk*1.5) set[0].push([L,
                W(gap*rr(.28, .5))]);
            if (at(LT, x, y) > .35 && rnd() < .5) set[2].push([L, W(gap*rr(.25, .5))]);
        }
        op('multiply', '#0ff');
        c.beginPath();
        for (const [L, W] of set[1]) rib(L, W);
        c.fill();
        op('lighter', DAY);
        c.beginPath();
        for (const [L, W] of set[0]) rib(L, W);
        c.fill();
        op('lighter', NIT);
        c.beginPath();
        for (const [L, W] of set[2]) rib(L, W);
        c.fill();
    }
    /* the edge: a hand's line, heavier on the side away from the lamp, and ragged where the coat is long */
    const ew = (Q.edge ?? 1)*gap*s*.50/s, cut = o.cut;
    {
        const L = [], W = [], WN = [];
        let ar = 0;
        for (let i = 0; i <= N; i++) {
            const a = O[(i - 1 + N) % N], b = O[i % N], q = O[(i + 1) % N], dx = q[0] - a[0], dy = q[1] - a[1],
                l = hyp(dx, dy) || 1;
            let nx = dy/l, ny = -dx/l;
            if (inside(b[0] + nx*1.2/s, b[1] + ny*1.2/s) && !inside(b[0] - nx*1.2/s, b[1] - ny*1.2/s)) {nx = -nx; ny = -ny;}
            const dk = -(nx*LX + ny*LY);
            ar += hyp(b[0] - a[0], b[1] - a[1]);
            const n = .72 + .6*wob(ar*.42*s, 3.1);
            const fo = fd ? smooth(.35, .8, FV(b[0], b[1])) : 1;
            L.push([b[0], b[1], nx, ny]);
            W.push(fo*ew*(1.0 + .95*max(0, dk) + .12*dk)*n);
            WN.push(fo*ew*(1.15 - .55*dk)*n);
        }
        op('lighter', DAY);
        c.beginPath();
        rib(L, W);
        c.fill();
        op('lighter', NIT);
        c.beginPath();
        rib(L, WN);
        c.fill();
        op('lighter', PAP);
        c.lineWidth = ew*1.5;
        shape(O);
        c.stroke();
        const fz = Q.fuzz ?? .5;
        if (fz > 0) {
            const v = [0, 0], E = [];
            let acc = 0;
            for (let i = 1; i <= N; i++) {
                const p = L[i - 1], q = L[i], l = hyp(q[0] - p[0], q[1] - p[1]);
                acc += l;
                while (acc > gap*.8) {
                    acc -= gap*.8;
                    const t = 1 - acc/(l || 1), x = lerp(p[0], q[0], clamp(t)), y = lerp(p[1], q[1], clamp(t));
                    if (rnd() > .55 + fz*.4) continue;
                    dir(x, y, v);
                    let a = v[0] + q[2]*.42, b = v[1] + q[3]*.42;
                    const m = hyp(a, b) || 1;
                    a /= m;
                    b /= m;
                    const z = fz*rr(1.6, 4.2)/s, P = [];
                    for (let k = 0; k <= 5; k++) {
                        const u = k/5;
                        P.push([x - q[2]*.5/s + a*z*u, y - q[3]*.5/s + b*z*u + u*u*z*.12]);
                    }
                    E.push([P, P.map((_, k) => ew*(1.05 - k*.17)*(.8 + .5*rnd()))]);
                }
            }
            op('lighter', '#ff0');
            c.beginPath();
            for (const [P, W2] of E) rib([P[0], ...P], [W2[0], ...W2]);
            c.fill();
            op('lighter', PAP);
            c.beginPath();
            for (const [P, W2] of E) rib([P[0], ...P], [W2[0]*1.8, ...W2.map(q => q*1.8)]);
            c.fill();
        }
    }
    /* the details only this animal has */
    if (Q.X) {
        const I = P => P.map(p => [p[0], -p[1]]),
            E = {gap, s, rnd, rr, DK, at, inside,
                line(P, w0, w1 = w0*.3, n = 1) {
                    const L = P.length > 2 ? curve(P, false, 8) : [I(P)[0], [(P[0][0] + P[1][0])/2, -(P[0][1] + P[1][1])/2],
                        I(P)[1]];
                    const W = L.map((_, i) => lerp(w0, w1, i/(L.length - 1))/s);
                    const z = (o2, col) => {
                        op(o2, col);
                        c.beginPath();
                        rib([L[0], ...L, L[L.length - 1]], [W[0], ...W, W[W.length - 1]].map(v => max(v, .14/s)));
                        c.fill();
                    };
                    z('lighter', n ? '#ff0' : DAY);
                    if (!n) z('multiply', '#f0f');
                    if (E.out) z('lighter', PAP);
                },
                white(P, w0, w1 = w0*.3) {
                    const L = curve(P, false, 8), W = L.map((_, i) => max(.14, lerp(w0, w1, i/(L.length - 1)))/s);
                    op('multiply', '#0ff');
                    c.beginPath();
                    rib([L[0], ...L], [W[0], ...W]);
                    c.fill();
                    op('lighter', NIT);
                    c.beginPath();
                    rib([L[0], ...L], [W[0], ...W.map(v => v*.7)]);
                    c.fill();
                },
                dark(P, cl = 1) {
                    shape(curve(P, true, 6));
                    op('lighter', DAY);
                    c.fill();
                    op('multiply', '#f0f');
                    c.fill();
                    if (E.out) {op('lighter', PAP); c.fill();}
                },
                pale(P) {
                    shape(curve(P, true, 6));
                    op('multiply', '#0ff');
                    c.fill();
                    op('lighter', NIT);
                    c.fill();
                },
                clear(P) {
                    shape(curve(P, true, 6));
                    op('multiply', '#00f');
                    c.fill();
                },
                dot(x, y, r, k = 'dark') {
                    const P = [];
                    for (let i = 0; i < 8; i++) P.push([x + cos(i/8*TAU_)*r, y + sin(i/8*TAU_)*r]);
                    E[k](P);
                },
                eye(x, y, r = 1.1, ring = 1) { /* an almond, not a button */
                    Q.eyeAt = [x, y, r];
                    const q = ring*.5*r;
                    E.pale([[x - r*1.5 - q, y - .1*r, 1], [x - r*.2, y + r*1.05 + q], [x + r*1.5 + q, y - .35*r, 1],
                        [x + r*.1, y - r*.95 - q]]);
                    E.dark([[x - r*1.25, y, 1], [x - r*.2, y + r*.95], [x + r*1.2, y - .2*r, 1], [x + r*.1, y - r*.85]]);
                    E.dot(x - r*.28, y + r*.34, r*.26, 'pale');
                },
                clip(P, f) {
                    c.save();
                    shape(curve(P, true, 6));
                    c.clip();
                    f();
                    c.restore();
                }, paper(P) {
                    shape(curve(P, true, 6));
                    op('lighter', PAP);
                    c.fill();
                }};
        E.out = Q.out;
        Q.X(E);
    }
    /* gather the plate */
    const d = c.getImageData(0, 0, w, h).data, T = new Uint8Array(w*h*4);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
        const X = x/ppu + x0, Y = y/ppu + y0;
        let a = d[i + 2]/255;
        if (fd) {
            const q = X*1.7*s + Y*.35*s, n = wob(q, 2.2)*.6 + wob(q*2.7, 9.1)*.4;
            a *= smooth(-.05, .05, FV(X, Y) - .24 - n*.42);
        }
        const ka = d[i + 2] ? a*255/d[i + 2] : fd ? 0 : 1;
        const eg = at(D, X, Y)/fq*s < 1.5 ? 1 : 0;
        T[i] = d[i]*ka;
        T[i + 1] = d[i + 1]*ka;
        T[i + 2] = 255*clamp(eg ? .04 + .30*fr(Math.atan2(Y - (y0 + y1)/2, X - (x0 + x1)/2)/TAU_ + .6) : .36 + .52*clamp(((x1 - X)/(x1 -
            x0)*.5 + (Y - y0)/(y1 - y0)*.5)) + .08*wob(X*1.3 + Y*.7, 5));
        T[i + 3] = 255*a*(Q.sheer ?? 1);
    }
    return {w, h, x0, y0, T, x1, y1, has: (a, b, q, r) => { /* is anything drawn in this square */
        const A0 = max(0, (a - x0)*ppu | 0),
            B0 = max(0, (b - y0)*ppu | 0),
            A1 = min(w - 1, (q - x0)*ppu | 0),
            B1 = min(h - 1, (r - y0)*ppu | 0);
        for (let y = B0; y <= B1; y += 2) for (let x = A0; x <= A1; x += 2) if (T[(y*w + x)*4 + 3] > 3) return true;
        return false;
    }};
}
/* ---------------------------------------------------------------- the press
   ---------------------------------------------------------------- */
const mk = (ox, oy, nx, ny, a, sx = 1, sy = 1) => {
    const c = cos(a), s = sin(a);
    return [c*sx, s*sx, -s*sy, c*sy, nx - c*sx*ox + s*sy*oy, ny - s*sx*ox - c*sy*oy];
},
    ap = (m, x, y) => [m[0]*x + m[2]*y + m[4], m[1]*x + m[3]*y + m[5]],
    cat = (a, b) => [a[0]*b[0] + a[2]*b[1], a[1]*b[0] + a[3]*b[1], a[0]*b[2] + a[2]*b[3], a[1]*b[2] + a[3]*b[3],
        a[0]*b[4] + a[2]*b[5] + a[4], a[1]*b[4] + a[3]*b[5] + a[5]];
let PR = null;
/* the press is set up in two halves, so that the graphics card can build its program between them while the film walks on */
const setUp = () => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const gl = cv.getContext('webgl2', {alpha: true, premultipliedAlpha: true, antialias: false});
    if (!gl) return null;
    const sh = (t, s) => {
        const o = gl.createShader(t);
        gl.shaderSource(o, s);
        gl.compileShader(o);
        return o;
    },
        p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
layout(location=0)in vec2 p;layout(location=1)in vec4 q;layout(location=2)in float e;layout(location=3)in vec4 bi;layout(location=4)in vec4 bw;uniform vec4 V;uniform vec3 Bo[64];out vec2 u;out float dp;flat out float f,fu;void main(){u=q.xy;f=q.z;fu=q.w;dp=e;vec3 a=vec3(p,1);vec2 z=vec2(0);for(int i=0;i<4;i++){int k=int(bi[i]+.5)*2;z+=bw[i]*vec2(dot(Bo[k],a),dot(Bo[k+1],a));}gl_Position=vec4(z*V.xy+V.zw,0,1);}`));
    /* the day is printed into the coat itself. Q = how wet, how snowed on, how cold, how windy (0..1); L = this animal's
       own lantern (where, how far, how bright). u is a place on the plate, fu how much coat grows there (none on shell,
       horn or wing), dp how far below the animal's top edge, in hundredths of a person */
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;in vec2 u;in float dp;flat in float f,fu;uniform sampler2D T;uniform float N,rev,lod,mode,sky,tm,pp;uniform vec4 Q,L;uniform vec3 paper,ink,npap,nink,own,glow;uniform float ga;out vec4 o;
float h1(float n){return fract(sin(n*127.1)*43758.55);}float vn(float x){float i=floor(x),g=x-i;g=g*g*(3.-2.*g);return mix(h1(i),h1(i+1.),g);}
void main(){vec2 ts=vec2(textureSize(T,0));if(mode>.5){float a=0.;vec2 d=exp2(lod)*.55/ts;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)a+=textureLod(T,u+vec2(i,j)*d,lod).a;a=smoothstep(.0,.62,a/9.)*ga*smoothstep(.2,1.,rev);o=vec4(glow*a,a);return;}
 vec4 t=texture(T,u,-.45);vec2 P=u*ts/pp;
 if(fu>0.&&Q.w>.01){/* wind combs the coat back into locks that stream off the lee side, each long at its lower lip, and a ripple runs through it from head to tail */
  float y=P.y*.27+P.x*.035+.30*vn(P.y*.8+f)+f*3.,i=floor(y),z=y-i,lk=z*z*(1.-smoothstep(.80,1.,z)),g=.72+.28*sin(P.x*.10+P.y*.05+tm*2.4),l=Q.w*fu*fu*(.4+(5.+8.*h1(i+.5))*lk)*g;vec4 q=textureLod(T,u+vec2(l,-.38*l)*pp/ts,.35);float w=q.a*(1.-t.a);
  float hs=smoothstep(.30,.62,z)*step(.02,lk);t.r=max(t.r,w*max(q.r*.5,hs));t.g=max(t.g,w*max(q.g*.5,hs*.85));t.b=mix(t.b,q.b,w);t.a=max(t.a,q.a);float b=.36*Q.w*fu*smoothstep(.35,.95,.5+.5*sin(P.x*.14+P.y*.08+tm*2.7));t.r=clamp((t.r-b)/(1.-b),0.,1.);}
 if(fu>0.&&Q.z>.01){/* cold stands it on end: short hairs straight out from the skin, all the way round */
  vec2 d=vec2(2.4*pp)/ts;vec2 n=vec2(textureLod(T,u+vec2(d.x,0),2.6).a-textureLod(T,u-vec2(d.x,0),2.6).a,textureLod(T,u+vec2(0,d.y),2.6).a-textureLod(T,u-vec2(0,d.y),2.6).a);float m=length(n);if(m>.02){n/=m;vec2 c=fract(P/11.)*11.-5.5;float h=vn((c.x*-n.y+c.y*n.x)*1.15+20.),l=Q.z*fu*fu*(.7+2.5*h*h);
   vec4 q=textureLod(T,u+n*l*pp/ts,.35);float w=q.a*(1.-t.a),hs=smoothstep(.52,.78,h);t.r=max(t.r,w*max(q.r*.8,hs*.6));t.g=max(t.g,w*max(q.g*.6,hs*.6));t.b=mix(t.b,q.b,w);t.a=max(t.a,q.a);}}
 float s=smoothstep(t.b-.07,t.b+.07,rev*1.16-.08),nt=smoothstep(t.b-.12,t.b+.12,N*1.24-.12);
 float qx=f>.1?Q.x*.16:Q.x;/* waxed cloth sheds the rain that a coat drinks */vec3 pc=paper,ic=ink,np=npap,ni=nink;if(f>.1&&f<.5){pc=mix(paper,vec3(1.,.985,.94),.55);np=mix(npap,nink,.10);}if(f>.5){pc=own;ic=own*.30;np=own*.80;ni=mix(own,vec3(1.,.95,.84),.38);}else{pc*=mix(vec3(1.),vec3(.56,.54,.52),qx);np*=1.-.35*qx;t.r=min(1.,t.r*(1.+.30*qx));}
 float a=t.a*smoothstep(.42,.98,rev);vec3 c=mix(mix(pc,ic,t.r*s),mix(np,ni,t.g*s),nt);
 /* wet: the coat goes dark and lies flat, and only what faces the light still shines */if(f<.1)c=mix(c,mix(paper,ni,nt),Q.x*.80*s*smoothstep(.42,.86,t.g)*(1.-.75*t.r));
 /* snow settles from above, on whatever faces the sky, and is left as bare paper with one line round it */
 if(Q.y>.01&&dp<40.){float n=vn(P.x*.30)*.75+vn(P.x*1.05+7.)*.35,lo=Q.y*(1.0+3.9*n),hi=Q.y*(.7+1.4*n),up=length(vec2(dFdx(dp),dFdy(dp)))/max(length(dFdy(P)),1e-4),y=smoothstep(lo+.8,lo-.8,dp)*smoothstep(-hi-.45,-hi+.05,dp)*smoothstep(.3,.9,rev)*(1.-smoothstep(1.7,2.5,up))*smoothstep(.10,.30,textureLod(T,u,2.6).a),e=smoothstep(-hi+1.05,-hi+.25,dp);vec3 w=mix(vec3(.985,.975,.955),vec3(.80,.84,.90),nt);c=mix(c,mix(mix(w,mix(ic,np,nt),e*.85),mix(ic,ni,nt),t.r*.12),y);a=max(a,y);}
 if(L.w>.005){float d=length(gl_FragCoord.xy-L.xy)/L.z,g=L.w*exp(-d*d*2.4);c=mix(c,vec3(1.,.80,.47),g*(.10+.70*mix(1.-t.r,t.g,nt)));}
 float l=mix(t.r,t.g,nt)*s;a=max(a,l);if(sky>0.){o=vec4(ni*t.g*s*sky,a);return;}o=vec4(c*a,a);}`));
    gl.linkProgram(p);
    return {cv, gl, p};
};
const start = made => {
    if (!made) return null;
    const {cv, gl, p} = made;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) || gl.getAttachedShaders(p).map(o => gl.getShaderInfoLog(o)).join(' '));
    PLATES.clear();
    gl.useProgram(p);
    const U = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
        const k = gl.getActiveUniform(p, i).name;
        U[k] = gl.getUniformLocation(p, k);
    }
    gl.enable(gl.BLEND);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    U.Bo = U['Bo[0]'];
    return PR = {cv, gl, U};
};
const running = () => PR && !PR.gl.isContextLost(), press = () => running() ? PR : start(setUp());
const pressed = async () => {
    if (running()) return PR;
    const made = setUp(), quiet = made && made.gl.getExtension('KHR_parallel_shader_compile'), by = performance.now() + 4000;
    while (quiet && !made.gl.getProgramParameter(made.p, quiet.COMPLETION_STATUS_KHR) && performance.now() < by) await new Promise(done => setTimeout(done, 12));
    return running() ? PR : start(made);
};

/* cut every part of one animal, lay the plates out on a single sheet, and hang each on its bones. it stops after every
   part, because a whole animal takes long enough to be seen as a stutter while the film is walking */
const PLATES = new Map();
function* cutting(kind, ds) {
    const K_ = kind,
        Z = ZOO[kind],
        {gl} = press(),
        s = Z.s,
        ppu = clamp(ds*1.75, 2.3, 7)*s,
        gap = clamp(2.7/ds, 1.22, 2.1)/s;
    SEED = seedOf(kind);
    const E = [];
    for (const Q of Z.parts) {
        E.push({Q, e: engrave(Q, {ppu, gap: Q.fine ? gap*Q.fine : gap, s, cut: 1})});
        const seed = SEED;                                   // somebody else may draw meanwhile, and the hand must not change
        yield;
        SEED = seed;
    }
    const SW = 1024,
        od = [...E].sort((a, b) => b.e.h - a.e.h);
    let x = 2, y = 2, rh = 0;
    for (const q of od) {
        if (x + q.e.w + 2 > SW) {
            x = 2;
            y += rh + 4;
            rh = 0;
        }
        q.u = x;
        q.v = y;
        x += q.e.w + 4;
        rh = max(rh, q.e.h);
    }
    const SH = y + rh + 2, W2 = max(SW, ...E.map(q => q.e.w + 4)), D = new Uint8Array(W2*SH*4);
    for (const {e, u, v} of E) for (let r = 0; r < e.h; r++) D.set(e.T.subarray(r*e.w*4, (r + 1)*e.w*4),
        ((v + r)*W2 + u)*4);
    yield;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W2, SH, 0, gl.RGBA, gl.UNSIGNED_BYTE, D);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    yield;
    const RX = [],
        UV = [],
        DP = [],
        BI = [],
        BW = [],
        IX = [],
        names = [],
        rg = {},
        bi = n => {
            let i = names.indexOf(n);
            if (i < 0) i = names.push(n) - 1;
            return i;
        };
    for (const {Q, e, u, v} of E) {
        if (Q.eyeAt) Z.eye = Q.eyeAt;
        const fz = Q.fuzz ?? .5,
            fur = Q.own || fz <= 0 ? 0 : .12 + .88*min(1, fz),
            hx_ = fur ? 6.5/s : 0,
            hy_ = 2.4/s,
            top = snowy(Q) ? skyline(Q) : null,
            i0 = IX.length,
            g = (Q.cell || 6)/s,
            nx = max(1, Math.ceil((e.x1 - e.x0)/g)),
            ny = max(1, Math.ceil((e.y1 - e.y0)/g)),
            sx = e.w/ppu/nx,
            sy = e.h/ppu/ny,
            id = new Int32Array((nx + 1)*(ny + 1)).fill(-1),
            pt = (i, j) => {
                const k = j*(nx + 1) + i;
                if (id[k] >= 0) return id[k];
                const X = e.x0 + i*sx, Y = e.y0 + j*sy;
                RX.push(X, Y);
                UV.push((u + (X - e.x0)*ppu)/W2, (v + (Y - e.y0)*ppu)/SH, Q.own ? 1 : Q.cloth ? .25 : 0, fur);
                DP.push(top ? top(X, Y)*s + (Z.d && Z.d.poll && K_ !== 'tortoise' ? max(0, (X - Z.d.poll[0] - 1)*s*1.3) : 0) : 60);
                let W = Q.on.map(b => {
                    let d;
                    if (b.length < 4) d = b.length > 1 ? hyp(X - b[1], Y + b[2]) : 1; else {
                        const ax = b[1], ay = -b[2], dx = b[3] - ax, dy = -b[4] - ay, t = clamp(((X - ax)*dx + (Y - ay)*dy)/(dx*dx +
                            dy*dy || 1));
                        d = hyp(X - ax - dx*t, Y - ay - dy*t);
                    }
                    return [bi(b[0]), 1/Math.pow(d*s + .6, Q.stiff || 4)];
                }).sort((a, b) => b[1] - a[1]).slice(0, 4);
                const z = W.reduce((a, b) => a + b[1], 0);
                for (let q = 0; q < 4; q++) {BI.push(W[q] ? W[q][0] : 0); BW.push(W[q] ? W[q][1]/z : 0);}
                return id[k] = RX.length/2 - 1;
            };
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (e.has(e.x0 + i*sx - hy_, e.y0 + j*sy - hy_, e.x0 + (i + 1)*sx +
            max(hx_, hy_), e.y0 + (j + 1)*sy + hy_)) {
                const a = pt(i, j), b = pt(i + 1, j), c = pt(i, j + 1), d = pt(i + 1, j + 1);
                IX.push(a, b, c, b, d, c);
            }
        if (Q.n) rg[Q.n] = [i0, IX.length - i0];
        yield;
    }
    const vao = gl.createVertexArray(), P = gl.createBuffer(), U = gl.createBuffer(), I = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, U);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(UV), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(DP), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, P);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(RX), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    if (Z.rigid) for (let i = 0; i < BI.length; i++) {BI[i] = 0; BW[i] = i % 4 ? 0 : 1;}
    if (names.length > 32) console.error('too many bones', kind);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(BI), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(BW), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, I);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(IX), gl.STATIC_DRAW);
    return {tex, vao, n: rg.cape ? rg.cape[0] : IX.length, names, rg, ds, pp: ppu/s, ppd: ppu/s/ds};
}
/* the top edge of an outline, column by column: snow lies along it. only on broad backs, heads and packs */
const snowy = Q => !Q.own && (Q.R || 9) >= 4 && Q.on.some(b => b[0] === 'pelvis' || b[0] === 'body' || b[0] === 'head' || b[0] === 'snow'),
    skyline = Q => {
        const O = curve(Q.P), n = O.length;
        let a = 1e9, b = -1e9;
        for (const p of O) {a = min(a, p[0]); b = max(b, p[0]);}
        const N = 96, g = (b - a)/N, Y = new Float32Array(N + 1).fill(1e9);
        for (let i = 0; i < n; i++) {
            const p = O[i], q = O[(i + 1) % n], m = max(1, Math.ceil(abs(q[0] - p[0])/g*2));
            for (let k = 0; k <= m; k++) {
                const t = k/m, j = Math.round((lerp(p[0], q[0], t) - a)/g);
                Y[j] = min(Y[j], lerp(p[1], q[1], t));
            }
        }
        return (X, y) => {const j = Math.round((X - a)/g); return y - Y[clamp(j, 1, N - 1)];};
    };
/* the printed size changes with the window, and an engraver cuts for the size it will be printed at. new cuts are made
   in idle moments */
const qOf = ds => Math.round(Math.log2(ds)*4), LAST = {}, TODO = new Set();
let busy = 0, CLK = 0;
const keep = (k, p) => {
    PLATES.set(k, p);
    if (PLATES.size > 54) {
        const o = [...PLATES].sort((a, b) => (a[1].used || 0) - (b[1].used || 0))[0];
        if (o[1] !== p) {
            const {gl} = PR;
            gl.deleteTexture(o[1].tex);
            gl.deleteVertexArray(o[1].vao);
            PLATES.delete(o[0]);
        }
    }
    return p;
};
const cutNow = (kind, q) => {
    const k = kind + '|' + q;
    if (PLATES.has(k)) return PLATES.get(k);
    const pieces = cutting(kind, 2**(q/4));
    let a;
    do a = pieces.next(); while (!a.done);
    return keep(k, a.value);
};
let bench = null;                                            // the plate being cut in idle moments
const idle = window.requestIdleCallback ? f => requestIdleCallback(f, {timeout: 90}) : f => setTimeout(f, 16),
    work = left => {
        busy = 0;
        const k = TODO.values().next().value;
        if (!k) return;
        const [a, q] = k.split('|');
        try {
            const {gl} = press(), by = performance.now() + max(5, left?.timeRemaining ? left.timeRemaining() - 2 : 0);
            if (!bench || bench.k !== k || bench.gl !== gl) bench = {k, gl, pieces: cutting(a, 2**(q/4))};
            let p = PLATES.has(k) ? {done: 1, value: PLATES.get(k)} : null;
            while (!p?.done && performance.now() < by) p = bench.pieces.next();
            if (p?.done) {
                LAST[a] = keep(k, p.value);
                TODO.delete(k);
                bench = null;
            }
        } catch (e) {
            console.error('plate', a, e);
            TODO.delete(k);
            bench = null;
        }
        if (TODO.size) later();
    },
    later = () => {if (!busy) {busy = 1; idle(work);}};
const soon = (kind, ds) => {
    const k = kind + '|' + qOf(ds);
    if (!PLATES.has(k) && !TODO.has(k)) {TODO.add(k); later();}
};
const have = (kind, ds, steady) => {
    const q = qOf(ds);
    let p = PLATES.get(kind + '|' + q);
    if (!p) {
        const l = LAST[kind];
        if (l && [...PLATES.values()].includes(l)) {if (steady) soon(kind, ds); p = l;} else p = cutNow(kind, q);
    }
    p.used = ++CLK;
    return LAST[kind] = p;
};
/* where every bone stands this frame, two rows a bone, ready to hand to the graphics chip: it bends the plate, so
   nothing is worked out point by point here */
const BONES = Array.from({length: 12}, () => new Float32Array(192)),
    bones = (o, pl, B, ox, oy, u) => {
        const n = pl.names;
        let j = 0;
        for (let i = 0; i < n.length; i++) {
            const m = B[n[i]] || B._;
            o[j++] = m[0]*u;
            o[j++] = m[2]*u;
            o[j++] = ox + m[4]*u;
            o[j++] = m[1]*u;
            o[j++] = m[3]*u;
            o[j++] = oy + m[5]*u;
        }
        return o;
    };
/* ---------------------------------------------------------------- bones and gaits
   ---------------------------------------------------------------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]],
    rot = (v, a) => {const c = cos(a), s = sin(a); return [v[0]*c - v[1]*s, v[0]*s + v[1]*c];};
/* a leg is a chain that folds the way that animal's leg folds: J = top, first joint, [second joint], foot joint, toe.
   dir +1 knee forward, -1 elbow back */
function limb(B, id, J, T, foot, pa, dir, wb, mx = 2.35) {
    const n = J.length,
        c0 = J[n - 2],
        toe = J[n - 1],
        v1 = sub(J[1], J[0]),
        v2 = sub(J[2], J[1]),
        v3 = n > 4 ? sub(J[3], J[2]) : null,
        k = sub(c0, toe),
        kk = rot(k, pa),
        C = [foot[0] + kk[0], foot[1] + kk[1]],
        d = hyp(C[0] - T[0], C[1] - T[1]);
    const E = q => {
        const b1 = dir*q, a = rot(v2, b1), z = [v1[0] + a[0], v1[1] + a[1]];
        if (v3) {
            const b = rot(v3, b1 - dir*q*wb);
            z[0] += b[0];
            z[1] += b[1];
        }
        return z;
    },
        L = q => {
            const b = dir*q, c = cos(b), e = sin(b);
            let x = v1[0] + v2[0]*c - v2[1]*e, y = v1[1] + v2[0]*e + v2[1]*c;
            if (v3) {
                const g = b - b*wb, o = cos(g), r = sin(g);
                x += v3[0]*o - v3[1]*r;
                y += v3[0]*r + v3[1]*o;
            }
            return Math.sqrt(x*x + y*y);
        };
    let lo = 0, l0 = L(0);
    if (d > l0) for (let i = 0, n2 = mx < 1 ? 46 : 14; i < n2; i++) {
        const l = L(lo - .07);
        if (l <= l0) break;
        lo -= .07;
        l0 = l;
    }
    let hi = mx;
    if (d < l0) {
        for (let i = 0; i < 11; i++) {const m = (lo + hi)/2; if (L(m) > d) lo = m; else hi = m;}
    }
    const q = lo,
        z = E(q),
        ps = Math.atan2(C[1] - T[1], C[0] - T[0]) - Math.atan2(z[1], z[0]),
        r1 = ps,
        r2 = ps + dir*q,
        r3 = r2 - dir*q*wb,
        p1 = rot(v1, r1),
        A = [T[0] + p1[0], T[1] + p1[1]],
        p2 = rot(v2, r2),
        B2 = [A[0] + p2[0], A[1] + p2[1]];
    let F = B2;
    B[id + 0] = mk(...J[0], ...T, r1);
    B[id + 1] = mk(...J[1], ...A, r2);
    if (v3) {
        const p3 = rot(v3, r3);
        F = [B2[0] + p3[0], B2[1] + p3[1]];
        B[id + 2] = mk(...J[2], ...B2, r3);
    }
    B[id + 3] = mk(...c0, ...F, pa);
    return F;
}
/* where a foot is in its step. planted means planted: it moves back exactly as fast as the ground does */
const foot = (f, L, duty, lift, roll = .55) => {
    const h = L*duty/2;
    if (f < duty) {
        const t = f/duty;
        return [lerp(h, -h, t), 0, roll*Math.pow(smooth(.62, 1.05, t), 1.3), 0];
    }
    const s = (f - duty)/(1 - duty), e = s*s*(3 - 2*s), up = sin(PI*Math.pow(s, .8));
    return [lerp(-h, h, lerp(s, e, .75)), up*lift, lerp(roll*1.05, -.10, smooth(.12, .92, s))*(1 - smooth(.9, 1, s)) + .35*roll*bump(0,
        .25, .35, .7, s), up];
};
const LEGS = [['hn', 0, 0], ['fn', .75, 1], ['hf', .5, 0], ['ff', .25, 1]]; /* the true order of a walk: hind foot, then the fore foot on the same side, then the other side */
function quad(Z, A, P) {
    const B = {},
        {G, ph, wk} = A,
        d = Z.d,
        [hx, hy] = d.hip,
        [sx, sy] = d.sho,
        gh = G(hx),
        gs = G(sx),
        mx = (hx + sx)/2,
        my = (hy + sy)/2,
        tilt = Math.atan2(gs - gh, sx - hx)*(d.lean ?? .92),
        hop = d.hop ? wk : 0,
        w2 = TAU_*2*ph,
        by = (d.bob || .8)*wk,
        th = tilt + P.pitch + hop*(d.hop || 0)*sin(TAU_*(ph + (d.hp || 0))),
        my2 = my + (gh + gs)/2 + P.low - (hop ? (d.arc || 0)*wk*(.5 + .5*sin(TAU_*(ph + (d.ap || 0)))) : 0),
        pt = (x, y, a) => {const q = rot([x - mx, y - my], th); return [mx + q[0], my2 + q[1] + a];};
    const H = pt(hx, hy, hop ? 0 : by*sin(w2 + .5)),
        S = pt(sx, sy, hop ? 0 : -by*sin(w2 + .5)),
        thb = Math.atan2(S[1] - H[1], S[0] - H[0]) - Math.atan2(sy - hy, sx - hx),
        arch = hop*(d.archy || 0)*sin(TAU_*(ph + (d.kp || 0)));
    const pf = 1 + .05*P.puff;
    B.pelvis = mk(hx, hy, ...H, thb + arch, pf, pf);
    B.chest = mk(sx, sy, ...S, thb - arch*.6, pf, pf);
    B.body = mk(mx, my, (H[0] + S[0])/2, (H[1] + S[1])/2, thb);
    const nod = (d.nod ?? .035)*P.nod*sin(w2 + 1.4)*wk,
        na = thb*(.55) - arch*.4 + nod - P.neck,
        N = ap(B.chest, ...d.neck);
    B.neck = mk(...d.neck, ...N, na);
    const K = ap(B.neck, ...d.poll), ha = thb*.35 + nod*-.6 + P.head - P.neck*.55;
    B.head = mk(...d.poll, ...K, ha, P.face || 1);
    if (d.jaw) B.jaw = cat(B.head, mk(...d.jaw, ...d.jaw, P.jaw));
    if (d.ear) {
        const e = ap(B.head, ...d.ear);
        B.ear = mk(...d.ear, ...e, ha - P.ear);
        const e2 = d.ear2 || d.ear;
        B.earf = mk(...e2, ...ap(B.head, ...e2), ha - P.earf);
    }
    if (d.tail) {
        let b = B.pelvis, a = thb;
        d.tail.forEach((t, i) => {
            const p = ap(b, ...t);
            a += P.tail*(d.tw?.[i] ?? .5) + (d.sway || .03)*sin(A.t*1.5 - i*.9) + (d.ts || 0)*sin(w2*.5 - i*.8)*wk;
            b = B['t' + i] = mk(...t, ...p, a);
        });
    }
    for (const [id, o0, fo] of LEGS) {
        const J = fo ? d.fore : d.hind,
            far = id[1] === 'f',
            off = hop ? (d.hopOff[fo ? (far ? 3 : 1) : (far ? 2 : 0)]) : o0,
            duty = hop ? d.hd[fo] : (d.duty || .64),
            f = fr(ph + off),
            q = foot(f, d.L, duty, (d.lift || 6)*P.lift*(fo ? 1 : .85), fo ? (d.rf ?? .7) : (d.rh ?? .6)),
            st = (d.stand?.[(fo ? 1 : 0) + (far ? 2 : 0)] || 0),
            toe = J[J.length - 1],
            dx = far ? (d.fx ?? 3) : 0,
            x = toe[0] + dx + (fo ? P.reach : 0) + lerp(st, q[0] + (fo ? d.cf || 0 : d.ch || 0), wk),
            T0 = ap(fo ? B.chest : B.pelvis, J[0][0] + dx, J[0][1]);
        T0[0] += (fo ? .045 : .03)*q[0]*wk;
        const up_ = id === 'fn' ? P.stamp : 0,
            y = G(x) - q[1]*wk - up_*9 + toe[1] - (far ? (d.fy ?? 1.1) : 0),
            sl = Math.atan2(G(x + 3) - G(x - 3), 6);
        limb(B, id, J, T0, [x, y], sl*(q[1] ? .4 : 1) + q[2]*wk, fo ? -1 : 1, fo ? lerp(d.cs ?? .06, d.cw ?? 1.75, q[3]*wk) : (d.hw ??
            .95));
    }
    return B;
}

/* birds that walk. the head waits for the body and then catches up, which is how a bird keeps its eyes still */
function bird(Z, A, P) {
    const B = {},
        {G, ph, wk} = A,
        d = Z.d,
        [hx, hy] = d.hip,
        hop = d.hopL ? wk : 0,
        g0 = G(hx),
        sl = Math.atan2(G(hx + 8) - G(hx - 8), 16);
    let bx = 0, by = 0, air = 0;
    const f0 = fr(ph);
    if (hop) {
        const a = .46;
        if (f0 < a) bx = d.L*(a/2 - f0); else {
            const s = (f0 - a)/(1 - a);
            bx = d.L*lerp(-a/2, a/2, s);
            air = 4*s*(1 - s);
        }
        bx *= wk;
        by = -air*d.arc*wk + (1 - smooth(0, .16, f0) + smooth(a - .1, a, f0)*(1 - smooth(a, a + .05, f0)))*d.arc*.22*wk;
    } else by = (d.bob || .7)*sin(TAU_*2*ph + .5)*wk;
    const th = sl*.35 + P.pitch + (d.rock || .02)*sin(TAU_*2*ph)*wk*(hop ? 0 : 1) - air*.12*wk*(f0 < .75 ? 1 : -.4),
        H = [hx + bx, hy + g0 + by + P.low];
    B.body = mk(hx, hy, ...H, th, 1 + .08*P.puff, 1 + .08*P.puff);
    let nx = 0;
    if (d.bobx && !hop) {
        const q = fr(ph*2 + .12);
        nx = (q < .68 ? lerp(.5, -.5, q/.68) : lerp(-.5, .5, ez((q - .68)/.32)))*d.bobx*wk;
    }
    const nk = d.neck,
        po = d.poll,
        N = ap(B.body, ...nk),
        K0 = ap(B.body, ...po),
        K = [K0[0] + nx + P.hx, K0[1] + P.hy - abs(nx)*.06];
    if (d.mid) { /* a long neck: two bows of an S */
        const m = d.mid,
            l1 = hyp(m[0] - nk[0], m[1] - nk[1]),
            l2 = hyp(po[0] - m[0], po[1] - m[1]),
            dx = K[0] - N[0],
            dy = K[1] - N[1],
            D = min(hyp(dx, dy), l1 + l2 - .2),
            a0 = Math.atan2(dy, dx),
            q = Math.acos(clamp((l1*l1 + D*D - l2*l2)/(2*l1*D), -1, 1))*(d.md || 1),
            a1 = a0 + q,
            M2 = [N[0] + cos(a1)*l1, N[1] + sin(a1)*l1],
            a2 = Math.atan2(K[1] - M2[1], K[0] - M2[0]);
        B.neck = mk(...nk, ...N, a1 - Math.atan2(m[1] - nk[1], m[0] - nk[0]));
        B.neck2 = mk(...m, ...M2, a2 - Math.atan2(po[1] - m[1], po[0] - m[0]));
    } else B.neck = mk(...nk, ...N, Math.atan2(K[1] - N[1], K[0] - N[0]) - Math.atan2(po[1] - nk[1], po[0] - nk[0]));
    B.head = mk(...po, ...K, th*.2 + P.head, P.face || 1);
    if (d.jaw) B.jaw = cat(B.head, mk(...d.jaw, ...d.jaw, P.jaw));
    if (d.crest) B.crest = mk(...d.crest, ...ap(B.head, ...d.crest), th*.2 + P.head - P.crest + (d.cs || .03)*sin(TAU_*2*ph + 2)*wk);
    if (d.tail) B.tail = mk(...d.tail, ...ap(B.body, ...d.tail), th - P.tail + .02*sin(A.t*1.3));
    if (d.wing) B.wing = mk(...d.wing, ...ap(B.body, ...d.wing), th + P.wing);
    for (const id of ['ln', 'lf']) {
        const far = id === 'lf', J = d.leg, toe = J[J.length - 1], dx = far ? (d.fx ?? 2) : 0, T = ap(B.body, J[0][0] + dx, J[0][1]);
        let x, y, pa, kn = 0;
        if (hop) {
            x = toe[0] + dx + bx + (air ? air*-1.5 : 0);
            y = G(x) + (air > 0 ? by*.9 : 0);
            pa = air*.7;
        } else {
            const f = fr(ph + (far ? .5 : 0)), q = foot(f, d.L, d.duty || .6, (d.lift || 6)*P.lift, d.roll ?? .75);
            x = toe[0] + dx + lerp(far ? -(d.st || 2) : (d.st || 2), q[0] + (d.cx || 0), wk);
            y = G(x) - q[1]*wk;
            pa = q[2]*wk + (d.fold || .5)*q[3]*wk;
            kn = q[3];
        }
        y -= far ? 1 : 0;
        if (d.frog && hop && f0 > .46) {
            const s = (f0 - .46)/.54, l = bump(0, .30, .55, .97, s);
            x -= l*d.L*.36;
            y = G(x) + by*smooth(.10, .42, s) + l*-1.5;
            pa = l*1.5;
        }
        limb(B, id, J, T, [x, y + toe[1]], pa + Math.atan2(G(x + 3) - G(x - 3), 6)*(1 - kn), d.dir || -1, 1, d.mx);
    }
    return B;
}

/* and the ones that never touch the ground. they hold their height, as if on a rail */
function flyer(Z, A, P) {
    const B = {},
        d = Z.d,
        g = (A.G(-20) + A.G(0) + A.G(20))/3,
        [hx, hy] = d.hip,
        y = hy + g - (d.up || 0) + sin(A.t*1.1)*(1.6 + 2.6*P.toss) + P.low,
        th = (d.th || 0) + sin(A.t*.9 + 1)*.03 + P.pitch;
    B.body = mk(hx, hy, hx + sin(A.t*.7)*1.5, y, th);
    if (d.neck) B.head = mk(...d.neck, ...ap(B.body, ...d.neck), th*.5 + P.head);
    if (d.tail) B.tail = mk(...d.tail, ...ap(B.body, ...d.tail), th + .05*sin(A.t*1.4) - P.tail);
    const w = d.wings || [];
    w.forEach((W, i) => {
        const z = (W.slow ? sin(A.t*W.hz + i)*W.amp : Math.asin(sin(A.t*W.hz*TAU_ + i*.9))/1.571*W.amp)*(1 + 1.4*P.toss);
        B['w' + i] = mk(...W.at, ...ap(B.body, ...W.at), th + (W.a0 || 0) + z*(P.glide != null ? P.glide : 1),
            1, W.sq || 1);
    });
    return B;
}
const RIG = {quad, bird, flyer};
/* ---------------------------------------------------------------- the animals
   ---------------------------------------------------------------- */
const ZOO = {},
    up1 = p => [p[0], -p[1]],
    shift = (P, x, y = 0, k = 1) => P.map(p => [p[0]*k + x, p[1]*k + y, ...(p[2] ? [1] : [])]),
    chain = (id, J) => J.length > 4 ? [[id + 0, ...J[0], ...J[1]], [id + 1, ...J[1], ...J[2]], [id + 2, ...J[2],
        ...J[3]], [id + 3, ...J[3], ...J[4]]] : [[id + 0, ...J[0], ...J[1]], [id + 1, ...J[1], ...J[2]],
            [id + 3, ...J[2], ...J[3]]];
/* a four-footed animal from its outlines. the far legs are cut again, darker, because an engraver would */
const beast = o => {
    const d = o.d,
        fx = d.fx ?? 3,
        p = [],
        leg = (q, id, far) => {
            const J = far ? q.J.map(p => [p[0] + fx, p[1]]) : q.J,
                m = far ? (q.marks || []).map(z => z.P ? {...z, P: shift(z.P, fx)} : [z[0] + fx, ...z.slice(1)]) : q.marks,
                X = q.X;
            p.push({R: q.R || 5, hair: .7, fuzz: .25, cell: 4.6, ...q, P: far ? shift(q.P, fx) : q.P, on: chain(id, J),
                tone: min(.86, (q.tone ?? o.tone) + (far ? .30 : 0)), marks: far ? (m || []).map(z => z.P ? {...z, v: min(.9, z.v +
                    .25)} : z) : m, flow: q.flow || [[0, 0, 262]], X: X && (E => X(E, far ? fx : 0)), bumps: far ? [] : q.bumps});
        };
    for (const e of o.behind || []) p.push(e);
    leg(o.fore, 'ff', 1);
    leg(o.hind, 'hf', 1);
    if (o.earf) p.push({tone: min(.85, o.tone + .2), fuzz: .3, ...o.earf, on: [['earf']], cell: 5});
    if (o.tail) p.push({tone: o.tone, ...o.tail, on: d.tail.map((t, i) => ['t' + i, ...t, ...(d.tail[i + 1] || o.tail.tip)])});
    const T = [['pelvis', ...d.tb, ...d.mid0], ['chest', ...d.mid1, ...d.neck], ['neck', ...d.neck, ...d.poll]];
    if (!o.head) T.push(['head', ...d.poll, ...d.nose]);
    p.push({tone: o.tone, R: 15, ...o.trunk, on: T, stiff: o.trunk.stiff || 3.2});
    if (o.over0) p.push(...o.over0(T));
    leg(o.hind, 'hn', 0);
    leg(o.fore, 'fn', 0);
    if (o.head) p.push({tone: o.tone, ...o.head, on: [['neck', ...d.neck, ...d.neck], ['head', ...d.poll, ...d.nose]],
        stiff: 5});
    if (o.mark) p.push({own: 1, tone: .2, R: 2, hair: 0, fuzz: 0, edge: .8, fine: .8, cell: 4, ...o.mark, on: o.mark.on || T});
    if (o.ear) p.push({tone: o.tone, fuzz: .3, ...o.ear, on: [['ear']], cell: 5});
    if (o.over) p.push(...o.over(T));
    const D = {...d};
    for (const k of ['hip', 'sho', 'neck', 'poll', 'nose', 'ear', 'ear2', 'jaw']) if (d[k]) D[k] = up1(d[k]);
    if (d.tail) D.tail = d.tail.map(up1);
    D.hind = o.hind.J.map(up1);
    D.fore = o.fore.J.map(up1);
    return {rig: 'quad', s: o.s || 1, w: o.w, top: o.top, d: D, parts: p, L: d.L};
};
/* a slim band across a limb or a neck: two ends on the outline, a width, and how much it curves round the form */
const band = (x0, y0, x1, y1, w, b = 1.2) => {
    const l = hyp(x1 - x0, y1 - y0), nx = -(y1 - y0)/l, ny = (x1 - x0)/l, mx = (x0 + x1)/2, my = (y0 + y1)/2, h = w/2;
    return [[x0 + nx*h, y0 + ny*h, 1], [mx + nx*(h + b), my + ny*(h + b)], [x1 + nx*h, y1 + ny*h, 1],
        [x1 - nx*h, y1 - ny*h, 1], [mx - nx*(h - b), my - ny*(h - b)], [x0 - nx*h, y0 - ny*h, 1]];
};
const claws = (L, dn = 0) => (E, f) => {
    for (const [x, y] of L) E.line([[x + f - 1.6, y + 1.5], [x + f - .4, y + 1.1], [x + f + .5, y - .2]],
        .62, .2);
};
const hoof = (x, y, w, h) => (E, f) => {
    E.dark([[x + f - w*.42, y + h, 1], [x + f + w*.30, y + h*.92, 1], [x + f + w*.62, y + .15, 1], [x + f - w*.5, y + .1, 1]]);
    E.white([[x + f - w*.05, y + h*.9], [x + f + w*.2, y + .3]], .35, .3);
    E.white([[x + f + w*.22, y + h*.8], [x + f + w*.42, y + h*.3]], .4, .2);
};

/* YOU: a black bear. heavy, flat-footed behind, head carried low */
ZOO.bear = beast({s: 1.08, tone: 1, w: [70, 50], top: 70,
    d: {L: 66, duty: .66, lift: 6.5, bob: 1.0, nod: .05, sway: .02, hip: [-30, 45], sho: [20, 43], tb: [-46, 46],
        mid0: [-12, 46], mid1: [4, 46], neck: [31, 51], poll: [42, 55], nose: [63, 49], ear: [41.6, 61], ear2: [45.4, 61.5],
        fx: 5, rh: .62, rf: .7, cw: 1.9, stand: [-4, 3, 5, -3]},
    trunk: {P: [[-47, 46], [-45, 55], [-37, 62.6], [-25, 65], [-9, 63], [6, 62], [17, 64.2], [27, 64.4],
        [36, 62.6], [42, 61.4], [46.4, 57.4], [47.8, 51], [46.8, 44.4], [44.4, 39], [40.4, 34], [36, 29.4],
        [29, 26.2], [14, 25.4], [-4, 25.4], [-19, 27.4], [-31, 30], [-41, 33], [-46.6, 38.6]], R: 17, press: 1.12, cutback: .42, fuzz: .75,
        hair: 1.5, hl: 5,
        flow: [[-46, 50, 250], [-36, 62, 205], [-38, 44, 248], [-28, 34, 238], [-22, 60, 188], [-14, 46, 205],
            [-6, 30, 190], [6, 60, 184], [4, 44, 208], [20, 60, 205], [20, 44, 236], [22, 32, 220],
            [32, 60, 196], [34, 44, 225], [41, 55, 198], [45, 45, 205], [53, 52, 176], [61, 48, 172]],
        bumps: [[-30, 48, 15, 15, 3.2], [20, 48, 12, 16, 3], [33, 50, 7, 11, -1.2], [-8, 50, 9, 13, -1.2],
            [49, 49, 7, 6, 1.6], [46, 56, 5, 4, 1]],
        X(E) {
            for (let i = 0; i < 20; i++) {
                const x = -36 + i*3.5 + E.rr(-1, 1), y = 60 - abs(i - 9)*.10 + E.rr(-6, 1.5);
                E.white([[x, y], [x - 3, y - 1], [x - 5.6, y - 2.6]], .6, .2);
            }
        }},
    head: {P: [[30.4, 50], [31.4, 58], [35.6, 62.6], [43, 63.2], [48.2, 61.8], [51.6, 58.8], [55.4, 56.4],
        [60, 55.2], [63, 53.8], [64.2, 51], [63.4, 47.4], [60.6, 44.6], [56, 42.6], [51, 40.4], [45.6, 38.4],
        [39, 37.8], [33, 41.6]], R: 11, press: 1.08, cutback: .42, hair: 1.5, hl: 4.2, fuzz: .6, fade: [36, 47, 1, 34],
        flow: [[34, 60, 200], [33, 46, 225], [41, 55, 198], [45, 45, 208], [53, 52, 176], [61, 48, 172]],
        bumps: [[49, 49, 7, 6, 1.6], [46, 56, 5, 4, 1]], marks: [[59, 49.6, 8.4, 5.6, .10, -12], [52.4, 51, 4, 4, .5]],
        X(E) {
            E.dark([[60.2, 55.1], [63, 54], [64.4, 51.6], [63.2, 49.8], [61.2, 51.2]]);
            E.line([[63.2, 48], [60.6, 46.6], [56.6, 46.8], [53, 48]], .8, .3);
            E.eye(51.4, 55.8, .95, .5);
            for (const [a, b] of [[56.6, 50.6], [58.2, 50], [56.2, 49.2]]) E.dot(a, b, .26);
        }},
    hind: {J: [[-30, 45], [-20, 30], [-31, 8.4], [-12, .6]], P: [[-46.4, 49], [-41, 58], [-28, 59],
        [-17, 52], [-12.4, 42], [-12.6, 33], [-16.6, 24], [-21, 16.4], [-22, 11], [-18, 8.2], [-13, 6],
        [-10.6, 3.4], [-11, .6], [-14, 0], [-22, .4], [-31, .1], [-35.6, 2], [-36.4, 6.4], [-35, 13],
        [-35.8, 20], [-40.4, 28], [-46, 38]], R: 11, press: 1.05, cutback: .5, fade: [56, 38], flow: [[-40, 44, 250],
            [-24, 46, 256], [-14, 36, 262], [-30, 24, 262], [-28, 10, 268], [-18, 4, 310]], bumps: [[-28, 40, 10, 12, 2]],
        X(E, f) {
            for (const [x, y] of [[-12.6, 3.6], [-15.4, 4.2], [-18.2, 4.2]]) E.white([[x + f - 1.4, y + 1.2],
                [x + f - .6, y - .6], [x + f - 1, y - 2.8]], .55, .4);
            for (const [x, y] of [[-11.4, 1.6], [-14.2, 1.6], [-17, 1.5]]) E.white([[x + f - 1, y + .5],
                [x + f + .5, y - .2], [x + f + 1, y - 1.4]], .6, .3);
        }, fuzz: .5, hair: 1.3},
    fore: {J: [[21, 43], [15.5, 30], [19.4, 12.8], [19.8, 5.6], [29, .6]], P: [[9, 50], [17, 55.6],
        [28, 52.6], [32.6, 43], [30.6, 33], [27, 23], [25.8, 14.6], [26.4, 9.6], [29.6, 6.6], [31.6, 3.6],
        [31.2, .6], [28.6, 0], [21, .2], [15.6, .4], [13.8, 3.2], [14.4, 9], [13.8, 16], [11, 24], [7.4, 31],
        [6, 41]], R: 8.5, press: 1.05, cutback: .5, fade: [54, 37], flow: [[12, 46, 244], [26, 46, 250],
            [20, 30, 262], [20, 14, 268], [26, 4, 310]], bumps: [[19, 38, 8, 11, 1.4]], X(E, f) {
                for (const [x, y] of [[29.6, 3.8], [26.8, 4.4], [24, 4.4]]) E.white([[x + f - 1.4, y + 1.2],
                    [x + f - .6, y - .6], [x + f - 1, y - 2.8]], .55, .4);
                for (const [x, y] of [[30.6, 1.6], [27.8, 1.6], [25, 1.5]]) E.white([[x + f - 1, y + .5],
                    [x + f + .5, y - .2], [x + f + 1, y - 1.4]], .6, .3);
            }, fuzz: .5, hair: 1.3},
    ear: {P: [[37.6, 59.4], [37.4, 63.8], [39.8, 67.2], [43, 67.2], [45, 64.2], [44.8, 60.6], [41.4, 57.4]],
        R: 3.4, tone: .66, fade: [57.6, 61], flow: [[41, 63, 90]], X(E) {
            E.line([[43, 61], [43.2, 64], [41.4, 65.6], [39.6, 64.4], [39.6, 61.6]], 1.5, .5);
        }},
    earf: {P: [[42.6, 60.4], [42.8, 64.6], [45, 67.4], [47.8, 66.8], [49.2, 63.8], [48.6, 60]], R: 3.4, flow: [[46, 64, 90]]},
    mark: {P: band(30.6, 64.6, 39.6, 33.6, 1.9, -2.4)}});

/* WILL: a bull moose. all leg, with the long overhung nose and the dewlap */
ZOO.moose = (() => {
    const ANT = [[47.5, 88, 1], [46.6, 93], [42.6, 97.4], [35, 99.4], [26, 100.8], [16.5, 105, 1], [23.6, 105.6],
        [19, 112.4, 1], [27.4, 109.8], [25.6, 118, 1], [33, 112.8], [34.6, 121.4, 1], [39.4, 113.6],
        [44, 120.6, 1], [45.4, 110.6], [50.6, 103.2], [54.4, 103.4], [60, 109.6, 1], [59, 102.6], [66.4, 105.2, 1],
        [60.6, 98.4], [55.4, 95.2], [52.4, 92.4], [51.6, 88, 1]],
        AX = (dx, dy) => E => {
            for (const [a, b] of [[[48, 94], [24, 107]], [[46.4, 96.4], [27.4, 113]], [[46.8, 98], [34.4, 117]],
                [[47.6, 98.6], [43.6, 116]], [[53, 97], [58.6, 106]]]) E.line([[a[0] + dx, a[1] + dy],
                    [(a[0] + b[0])/2 + dx + 1, (a[1] + b[1])/2 + dy - 1], [b[0] + dx, b[1] + dy]], .55, .2);
        };
    return beast({s: 1, tone: .66, w: [74, 50], top: 123,
        d: {L: 96, duty: .64, lift: 12, bob: 1.3, nod: .045, sway: .05, hip: [-31, 66], sho: [18, 63], tb: [-46, 64],
            mid0: [-12, 64], mid1: [4, 64], neck: [27, 72], poll: [46, 82], nose: [69, 60], ear: [45, 87],
            ear2: [49, 88], fx: 4, rh: .45, rf: .5, hw: .9, cw: 2, stand: [-4, 3, 6, -4], tail: [[-46, 71]],
            tw: [1]},
        trunk: {P: [[-47.4, 60], [-47.4, 69], [-42, 76.4], [-31, 79.6], [-14, 79.2], [0, 81], [10, 86.6],
            [19, 90], [27, 87.4], [35, 84.6], [41.5, 86], [47, 89.4], [52.5, 88.8], [57, 83.4], [61.6, 75.6],
            [66.8, 69], [70.8, 63.4], [71.4, 57.8], [68.6, 54], [64.4, 54.4], [61.6, 53.2], [58, 55.4],
            [54.6, 60.4], [49.6, 63.8], [45, 62.4], [43, 56], [41.6, 48.5], [39.4, 46.4], [38, 51],
            [36.4, 55.6], [34, 51], [30, 45], [22, 41], [8, 40.4], [-8, 42], [-24, 45.6], [-35, 49.6],
            [-43, 54]], R: 18, hair: 1.1, hl: 4.6, fuzz: .6,
            flow: [[-45, 66, 255], [-36, 76, 200], [-38, 60, 250], [-24, 72, 192], [-20, 54, 212], [-4, 76, 190],
                [0, 60, 205], [0, 44, 188], [16, 84, 215], [16, 66, 240], [18, 48, 225], [28, 78, 205],
                [32, 62, 240], [38, 74, 212], [40, 52, 268], [48, 80, 140], [52, 70, 215], [58, 74, 128],
                [66, 62, 130]],
            bumps: [[-32, 64, 12, 13, 3], [17, 66, 10, 17, 3], [18, 86, 9, 6, 1.6], [-6, 62, 12, 14, -1],
                [30, 66, 6, 11, -1.4], [52, 72, 6, 7, 1.6], [66, 61, 6, 6, 1.6]],
            marks: [[64, 61, 8, 7, .34, -45], [-34, 58, 10, 12, .44], [20, 86, 12, 6, .42], [8, 44, 30, 5, .68],
                [41, 51, 4, 7, .7]],
            X(E) {
                E.line([[69.6, 55.8], [66, 57.2], [62.4, 57.8], [59.8, 59.8]], .75, .3);
                E.dark([[68.4, 62.2], [70, 60.6], [69.4, 58.8], [67.4, 60]]);
                E.eye(53.6, 79.4, 1.15);
                E.line([[51.4, 81], [53.6, 82], [55.8, 80.4]], .65, .25);
                E.line([[50, 64.6], [52.6, 69], [52.4, 73]], .6, .2, 0);
                for (let i = 0; i < 14; i++) {
                    const x = 6 + i*1.9;
                    E.line([[x, 87.2 - abs(i - 6.6)*.62], [x - 1.6, 90.4 - abs(i - 6.6)*.6]], .6, .2);
                }
                for (let i = 0; i < 7; i++) E.line([[38.6 + i*.7, 55 - i*.3], [38.4 + i*.55, 47 + i*.7]],
                    .55, .2);
            }},
        hind: {tone: .60, J: [[-31, 66], [-21.5, 51], [-34.5, 31.4], [-31.4, 8.8], [-22.6, .5]], P: [[-46.4, 66],
            [-40, 74], [-26, 74.6], [-16.4, 67], [-14.4, 56], [-17.4, 47.6], [-23, 40.6], [-28.6, 34.6],
            [-30.4, 29], [-29.4, 20], [-28.8, 12.6], [-27.6, 8.6], [-25, 5], [-21.6, .4, 1], [-31.4, 0, 1],
            [-32.4, 4.8], [-34.6, 9], [-34.4, 15], [-35.4, 24], [-38.8, 31.4], [-39, 35.6], [-36.8, 41.4],
            [-38.6, 49], [-44, 57]], R: 9, fade: [72, 57], flow: [[-36, 64, 252], [-22, 64, 262], [-22, 48, 238],
                [-34, 42, 262], [-34, 20, 268]], bumps: [[-30, 60, 9, 10, 1.8]], marks: [[-31, 20, 5, 13, .26],
                    [-34, 33, 4, 4, .4]], X: hoof(-27, 0, 8, 4.4)},
        fore: {tone: .60, J: [[19, 63], [13.6, 46], [17, 25.6], [16.6, 8.6], [24.4, .5]], P: [[7, 68],
            [17, 75], [28, 70], [31, 59], [27.4, 49], [22.4, 41], [21, 33], [21.7, 26.4], [20.1, 21.6],
            [19, 13.4], [19.8, 8.8], [22, 5], [25.4, .4, 1], [15.6, 0, 1], [14.6, 5], [13, 9.2], [14.1, 14],
            [14.1, 20.4], [13, 26], [13.2, 33], [10.2, 41], [6, 50], [4, 60]], R: 7.5, fade: [72, 56], flow: [[12, 60, 245],
                [24, 60, 255], [17, 44, 262], [17, 20, 268]], bumps: [[17, 56, 7, 10, 1.5]], marks: [[17, 18, 5, 13, .26],
                    [17.6, 26, 4, 3, .36]], X: hoof(20, 0, 8, 4.4)},
        tail: {P: [[-45, 72.6], [-48.4, 71], [-50.4, 65.6], [-49, 61.6], [-46.4, 64], [-44.6, 68]], tip: [-49, 62],
            R: 3, flow: [[-47, 67, 262]]},
        ear: {P: [[47.4, 86.6], [46, 91], [40.6, 95.6], [34.6, 97.4, 1], [35.2, 92.6], [39.4, 88], [44.4, 84.8]],
            R: 4, tone: .4, flow: [[41, 91, 150]], X(E) {E.line([[45, 87.6], [41, 91.6], [36, 96]], .9, .3);}},
        earf: {P: shift([[47.4, 86.6], [48, 91], [46.6, 96], [43.6, 99.4, 1], [42, 94], [42.6, 89],
            [44.4, 84.8]], 6, 1.4), R: 4, flow: [[50, 92, 110]]},
        behind: [{tone: .5, P: shift(ANT.slice(), 7, 1.2, .97), on: [['head', 47, 90, 30, 108]], R: 3, hair: 0, fuzz: 0, flow: [[30,
            105, 150], [56, 100, 60]], X: AX(6.6, -1.4)}],
        over: () => [{tone: .16, P: ANT, on: [['head', 47, 90, 30, 108]], R: 3.4, hair: .15, fuzz: 0, flow: [[45, 95, 120],
            [26, 106, 150], [36, 112, 110], [58, 100, 60]], X: AX(0, 0)}],
        mark: {P: band(31, 86, 34.4, 51.6, 1.9, -3.4)}});
})();

/* LUKE: a coyote. narrow muzzle, tall ears, a brush carried low */
ZOO.coyote = beast({s: 1.2, tone: .44, w: [46, 46], top: 70,
    d: {L: 56, duty: .60, lift: 6, bob: .8, nod: .03, sway: .05, hip: [-19, 38], sho: [12.5, 36.5], tb: [-26, 38],
        mid0: [-8, 38], mid1: [2, 38], neck: [17, 43], poll: [27, 51], nose: [45, 49], ear: [25.4, 57], ear2: [29, 57.6],
        fx: 3, rh: .62, rf: .7, cw: 1.9, stand: [-3, 2, 4, -3], tail: [[-25, 42], [-34, 35.5], [-40.5, 25]],
        tw: [.35, .35, .4]},
    trunk: {P: [[-27.6, 36], [-26.8, 42], [-21, 46], [-9, 45.6], [3, 45.6], [10, 47.6], [15, 51.2],
        [20, 55.2], [26, 57], [31.5, 54], [33.5, 48], [32, 41.4], [28.4, 35.2], [23.6, 29.6], [17, 26],
        [8, 24.6], [-4, 26.8], [-13.5, 30.4], [-21, 32.6], [-26.4, 32]], R: 11, soft: 1.1, hair: 1.7, hl: 4.6, fuzz: 1,
        flow: [[-26, 40, 240], [-20, 44, 195], [-16, 36, 225], [-4, 44, 186], [-4, 30, 200], [8, 46, 200],
            [10, 36, 225], [16, 48, 215], [20, 40, 240], [24, 52, 225], [28, 42, 255], [14, 28, 215]],
        bumps: [[-19, 38, 7, 8, 1.8], [12, 37, 6, 9, 1.6], [-3, 38, 6, 8, -.7]],
        marks: [{P: [[-27, 40], [-20, 45.6], [-8, 45.6], [4, 46], [13, 48.6], [20, 55], [25, 58], [14, 58],
            [-10, 52], [-28, 48]], v: .82, soft: 2.6}, [14, 27, 15, 4, .10], [29, 42, 4.6, 8, .08, -62],
            [-14, 33, 9, 3, .16]],
        X(E) {
            for (let i = 0; i < 30; i++) {
                const x = -22 + i*1.4, y = 43.2 + max(0, x - 4)*.42 + E.rr(-2, 1);
                E.line([[x, y], [x - 2, y - .2], [x - 4.4, y - 1.6]], .62, .2);
            }
        }},
    head: {P: [[18.6, 46], [18.8, 52], [22, 56.6], [27, 59], [31.6, 58], [34.4, 55.2], [39.4, 53], [44.6, 51.8],
        [46.8, 50.2], [46.4, 48.2], [43.6, 47.4], [38.6, 46.8], [34.4, 45], [30.6, 41.6], [26, 39.6],
        [21.4, 41]], R: 6.4, hair: 1.4, hl: 3.2, fuzz: .8,
        flow: [[22, 55, 200], [27, 57, 178], [24, 47, 225], [30, 45, 215], [33, 53, 176], [42, 50, 170]],
        bumps: [[29, 51, 4, 4, 1], [34, 53, 4, 2.6, .5]], marks: [[37, 46.8, 8, 1.8, .04, -6], [29, 43, 5, 3.6, .10],
            [40, 52.4, 6, 1.5, .55], [25, 57, 6, 3, .62]], fade: [41, 48, 1.2, 22],
        X(E) {
            E.dark([[44, 52.4], [46.2, 51.6], [47.2, 50], [45.8, 49], [44, 50.2]]);
            E.line([[45.8, 48.7], [42.8, 48.4], [39, 49], [36.4, 50]], .7, .25);
            E.eye(33.8, 53.4, .9, .35);
            E.line([[35.4, 52.6], [37.4, 51.6]], .55, .2);
        }},
    hind: {J: [[-19, 38], [-12.6, 27], [-23.2, 15.4], [-20.8, 3.6], [-14.4, .4]], P: [[-27, 38], [-24, 43.4],
        [-15.6, 43.4], [-9.4, 37], [-8.4, 30], [-11.2, 24], [-16, 19.6], [-19.6, 16], [-20.6, 11.6],
        [-19.9, 5.8], [-17.4, 3.9], [-14.4, 2.6], [-13.8, .8], [-15.4, 0], [-21.2, .1], [-22.6, 2.2],
        [-22.6, 7.6], [-23.9, 12.6], [-26, 16.2], [-25.4, 18.6], [-22.9, 22], [-23, 26.6], [-26.4, 32]], R: 5.5, fade: [41.5, 30],
        flow: [[-20, 38, 250], [-12, 34, 262], [-18, 24, 238], [-21, 10, 268]], bumps: [[-18, 34, 6, 7, 1.2]],
        marks: [[-20.6, 8, 4, 8, .20], [-22, 3, 8, 3, .16]], X: claws([[-14.6, .7], [-16.6, .7]]), fuzz: .4, hair: 1.3},
    fore: {J: [[13, 36.5], [8.8, 24.6], [10.8, 12.6], [10.4, 3.8], [15, .4]], P: [[5.4, 38], [10, 43.4],
        [17, 41.6], [19.4, 35.6], [17.6, 29.4], [14.2, 24.4], [12.9, 18.6], [12.6, 12.6], [12, 7], [12.9, 4.6],
        [15.4, 3], [15.9, 1], [14.8, 0], [9.4, .1], [8.4, 2.4], [9, 8.4], [8.6, 15], [7.4, 20.6], [4.2, 26.4],
        [3.6, 33]], R: 5, fade: [41.5, 30], flow: [[10, 38, 245], [14, 30, 260], [10, 16, 268]], bumps: [[12, 33, 5, 6, 1]],
        marks: [[10.5, 9, 3.6, 12, .20]], X: claws([[15.2, .7], [13.2, .7]]), fuzz: .4, hair: 1.2},
    tail: {P: [[-24.6, 44], [-30.6, 42.6], [-37, 37], [-42, 27.6], [-45, 17.6], [-44.4, 10.4, 1], [-39.6, 13.4],
        [-34.6, 20], [-30, 28], [-25.6, 35.4]], tip: [-44, 12], R: 5, hair: 1.8, hl: 4.8, fuzz: 1.4, flow: [[-28, 39, 222],
            [-36, 30, 236], [-42, 17, 252]], marks: [[-43.4, 13, 4, 6.4, .98], [-32, 41, 8, 2.4, .75, 38]]},
    ear: {P: [[22, 55.6], [20.8, 61], [21.8, 67.6, 1], [25.6, 64.4], [28.4, 58.6], [26, 55.4]], R: 3, fade: [54.4, 57.4],
        flow: [[24, 61, 95]], X(E) {
            E.line([[25.6, 58], [24.8, 61.4], [22.8, 65.6]], 2, .7);
            for (let i = 0; i < 4; i++) E.white([[23.6 + i*.7, 57.6], [23 + i*.6, 61.6 - i*.5]], .4, .2);
        }},
    earf: {P: [[26.4, 56], [26.4, 61.4], [28, 66.6, 1], [31, 62.6], [32.4, 57.6], [29.6, 55.4]], R: 3, flow: [[29, 61, 85]]},
    mark: {P: band(14.2, 50.6, 30.2, 38.4, 1.6, -1.7)}});

/* COLM: a ringtail. all tail, with the pale spectacles */
ZOO.ringtail = beast({s: 1.32, tone: .38, w: [42, 76], top: 44,
    d: {L: 44, duty: .62, lift: 4, bob: .6, nod: .03, sway: .05, hip: [-15, 18], sho: [13, 17.5], tb: [-22, 18],
        mid0: [-6, 18.6], mid1: [4, 18.6], neck: [17, 20.5], poll: [24, 25], nose: [39, 24], ear: [25.6, 30],
        ear2: [29, 30.6], fx: 2.4, rh: .55, rf: .6, stand: [-2, 2, 3, -2], tail: [[-21, 20.5], [-33, 21.5],
            [-46, 24.6], [-58, 30]], tw: [.3, .35, .4, .4], ts: .03},
    trunk: {P: [[-23, 16.6], [-22.6, 22], [-16, 26.4], [-6, 27.2], [5, 26], [13, 26.6], [18.6, 29],
        [23.6, 31.4], [28.4, 31.4], [32.4, 28.8], [36.6, 26.2], [39.6, 24.8], [39.8, 23], [37, 21.8],
        [32.6, 20.8], [28, 18.6], [23.4, 15.4], [19, 11.4], [12, 9.2], [0, 9.4], [-12, 11.2], [-20, 12.6]],
        R: 7.4, hair: 1.5, hl: 3.2, fuzz: .7,
        flow: [[-20, 20, 210], [-8, 24, 188], [-6, 14, 195], [6, 22, 192], [14, 18, 220], [20, 24, 215],
            [26, 29, 180], [30, 22, 200], [36, 24.6, 172]], bumps: [[-15, 18, 5, 6, 1], [13, 18, 4, 6, .8]],
        marks: [[2, 11.4, 22, 2.6, .06], [-6, 25.6, 18, 2.4, .62], [31.4, 27, 4.4, 3.4, .03], [36, 22.4, 4, 1.8, .06],
            [25, 31, 4, 1.6, .6]],
        X(E) {
            E.dark([[38, 25.6], [39.8, 24.7], [40, 23.6], [38.6, 23.2], [37.6, 24.4]]);
            E.line([[38.8, 23], [36, 22.6], [33.6, 23.2]], .5, .2);
            E.dark([[29.4, 27], [31, 28.6], [33.4, 27.6], [34.2, 26], [32, 25.6]]);
            E.eye(31.6, 27.1, 1.15, .2);
            E.line([[33.6, 26], [35.6, 25]], .7, .3);
        }},
    hind: {J: [[-15, 18], [-10, 12], [-17, 6.4], [-15, 2.2], [-9.6, .3]], P: [[-21.6, 17], [-18, 22],
        [-10.6, 21], [-6.8, 16], [-7.4, 11.4], [-11, 8.2], [-13.8, 5.8], [-13, 3.4], [-10.4, 2.4], [-8.8, .9],
        [-9.8, 0], [-15.6, 0], [-17, 1.4], [-18.2, 4.4], [-19.4, 7], [-18, 9.6], [-19, 12.4]], R: 3.6, fade: [20.6, 14],
        flow: [[-14, 17, 255], [-12, 9, 235], [-15, 3, 280]], marks: [[-13, 3, 5, 3, .12]], hair: 1},
    fore: {J: [[13, 17.5], [9.8, 11.4], [12, 5], [11.8, 2], [16.6, .3]], P: [[7.6, 17.6], [12, 21.4],
        [17, 19.4], [17.4, 14.4], [14.6, 10.4], [13.9, 6], [14, 3.4], [16.8, 2.2], [18, .8], [17, 0],
        [11, 0], [9.9, 1.8], [10.2, 5], [9.2, 8.4], [6.8, 12]], R: 3.2, fade: [20, 13.6], flow: [[12, 17, 250],
            [12, 8, 265], [13, 2, 300]], marks: [[13, 3, 5, 3, .12]], hair: 1},
    tail: {P: [[-19.6, 23], [-26, 25.2], [-35, 26.8], [-46, 29.8], [-56, 34.6], [-64, 39.6], [-69.4, 41],
        [-70, 37.6], [-65, 31.6], [-56, 25], [-45, 19.6], [-34, 16.8], [-26, 16.6], [-20.6, 17.6]], tip: [-68, 38],
        R: 5, tone: .06, hair: 1.3, cutback: .16, hl: 4, fuzz: 1.4, flow: [[-26, 21, 186], [-40, 23, 165],
            [-54, 29, 150], [-66, 37, 140]],
        marks: [[-27.4, 21.2, 2.2, 7, .95, 6], [-34.4, 21.8, 2.2, 7, .95, 0], [-41.4, 23.2, 2.2, 7, .95, -8],
            [-48.2, 25.6, 2.2, 7, .95, -18], [-54.6, 28.8, 2.2, 7, .95, -28], [-60.6, 32.8, 2.2, 7, .95, -34],
            [-67, 37.6, 3.4, 6.4, .97, -38]]},
    ear: {P: [[22.4, 29.8], [20.8, 33.6], [21.6, 38], [24.4, 38.2], [27.4, 34.8], [28.2, 31], [25.6, 29]],
        R: 2.8, fade: [28.4, 31.2], flow: [[24, 34, 100]], X(E) {E.line([[26, 31.6], [25, 34.4], [22.8, 36.8]],
            1.5, .5);}},
    earf: {P: [[27.2, 30.4], [27.2, 34.6], [28.8, 37.8], [31.2, 37], [32.2, 33.6], [31.8, 30]], R: 2.6, flow: [[30, 35, 85]]},
    mark: {P: band(16, 27.2, 24.6, 16.2, 1.4, -1.2)}});

/* MARCOS: a desert tortoise. every scute has its rings of growth */
ZOO.tortoise = (() => {
    const SC = [[[-29.4, 14], [-26.6, 22.4], [-19.4, 25.4], [-14.4, 20.6], [-16, 14.4]], [[-14.4, 20.4],
        [-19.2, 25.6], [-13, 31.4], [-4, 32.6], [-.6, 25], [-3.6, 14.4], [-15.4, 14.4]], [[-.2, 25],
            [-3.4, 32.6], [6, 33.6], [13.6, 30.4], [14, 22.6], [11.6, 14.4], [-2.8, 14.4]], [[14.4, 22.6],
                [14.2, 30], [21.4, 25.4], [26, 18.6], [26.6, 14.6], [12.4, 14.4]]],
        VT = [[[-26, 23.2], [-19.4, 26], [-13.4, 31.8], [-13.8, 34.4], [-21, 30]], [[-12.6, 32], [-4, 33.2],
            [-3.4, 37.4], [-13, 34.6]], [[-3.2, 33.2], [6, 34.2], [7, 36.8], [-2.6, 37.6]], [[6.8, 34.2],
                [13.8, 31], [20.4, 26.8], [18, 31], [8, 36.6]]];
    return beast({s: 1.3, tone: .40, w: [48, 34], top: 40,
        d: {L: 46, duty: .74, lift: 3, bob: .25, nod: .05, sway: .01, hip: [-19, 14], sho: [17, 14], tb: [-26, 12],
            mid0: [-6, 12], mid1: [6, 12], neck: [24, 15.6], poll: [33, 22], nose: [45, 21], fx: 3, rh: .35, rf: .4, stand: [-1, 1,
                2, -1]},
        trunk: {P: [[-25, 12], [-20, 15], [0, 16], [16, 18], [23, 19.6], [28.4, 23.4], [33, 26.4], [38, 27.4],
            [42.4, 26], [45.2, 23], [45.2, 20.2], [42.6, 18.2], [37, 17], [31.4, 13.8], [26, 9.8], [20, 7],
            [0, 6], [-20, 7]], R: 5, hair: 0, fuzz: 0, flow: [[-10, 10, 180], [26, 16, 130], [32, 21, 120],
                [40, 22, 170]], marks: [[42, 22, 5, 4, .24]],
            X(E) {
                E.line([[45, 20.8], [41.6, 20.4], [38.6, 21]], .7, .3);
                E.eye(40.2, 23.4, .95, .4);
                E.dot(43.8, 23, .3);
                for (let i = 0; i < 9; i++) {
                    const x = 24 + i*1.25;
                    E.line([[x - 1.6, 13.2 + i*.95], [x + .4, 15.2 + i*.85], [x + .2, 18.4 + i*.8]], .5, .25);
                }
                for (let i = 0; i < 14; i++) E.line([[34 + i % 5*1.6, 24.8 - (i/5 | 0)*1.8], [34.8 + i % 5*1.6, 25.3 - (i/5 | 0)*1.8],
                    [35.4 + i % 5*1.6, 24.6 - (i/5 | 0)*1.8]], .35, .2);
            }},
        hind: {J: [[-19, 14], [-16.4, 8.4], [-19, 2.4], [-14, .3]], P: [[-26.4, 15], [-20, 18], [-13, 16],
            [-11.4, 10.4], [-13.2, 5.6], [-12.6, 2.4], [-13, .2], [-19, 0], [-24.4, .2], [-25.4, 3.2],
            [-26, 8.6]], R: 5, tone: .46, flow: [[-19, 10, 262], [-19, 3, 268]], hair: 0, fuzz: 0, X(E, f) {
                for (let i = 0; i < 16; i++) {
                    const x = -24 + f + (i % 4)*2.9 + (i >> 2) % 2*1.4, y = 11.6 - (i >> 2)*2.6;
                    E.line([[x - 1.1, y + .7], [x, y - .5], [x + 1.1, y + .7]], .5, .35);
                }
                claws([[-13.4, .6], [-16, .6], [-18.6, .6]])(E, f);
            }},
        fore: {J: [[17, 14], [14.6, 8], [19.4, 2.4], [24.6, .3]], P: [[9.6, 15], [15, 19], [22.4, 17.6],
            [25, 12], [24.4, 6.6], [25.6, 3], [26, .6], [22, 0], [16.4, .1], [15, 2.4], [13.4, 6], [10, 10]],
            R: 5, tone: .46, flow: [[17, 12, 262], [20, 3, 268]], hair: 0, fuzz: 0, X(E, f) {
                for (let i = 0; i < 16; i++) {
                    const x = 13 + f + (i % 4)*2.9 + (i >> 2)*.8, y = 12.4 - (i >> 2)*2.8;
                    E.line([[x - 1.1, y + .7], [x, y - .6], [x + 1.1, y + .7]], .55, .35);
                }
                claws([[25, .6], [22.6, .6], [20.2, .6]])(E, f);
            }},
        behind: [{P: [[-25, 13], [-31, 10], [-34, 6.4, 1], [-29, 7], [-23, 9]], on: [['pelvis']], R: 2, hair: 0, fuzz: 0, flow: [[-28,
            9, 200]]}],
        over: () => [{P: [[-31.6, 11.2], [-31, 17.6], [-27, 25.4], [-19, 32], [-9, 36.4], [1, 37.8],
            [11, 36], [20, 30.8], [26.4, 23.6], [30.6, 16], [31, 11.8], [27, 10], [18, 9.4], [0, 8.8],
            [-18, 9.2], [-28, 9.4]], on: [['body']], R: 17, deep: .62, tone: .30, hair: 0, fuzz: 0, edge: 1.2, fine: .96, cell: 12,
            flow: [[-28, 16, 250], [-18, 26, 215], [-8, 22, 188], [0, 34, 180], [6, 20, 175], [18, 24, 150],
                [26, 16, 115], [0, 12, 180]],
            X(E) {
                const cent = (P, k) => {
                    const cx = P.reduce((a, p) => a + p[0], 0)/P.length, cy = P.reduce((a, p) => a + p[1],
                        0)/P.length + 2.2;
                    return P.map(p => [lerp(cx, p[0], k), lerp(cy, p[1], k)]);
                };
                for (const S of [...SC, ...VT]) {
                    for (const k of [.80, .62, .44]) {
                        const Q = cent(S, k);
                        for (let i = 0; i < Q.length; i++) {const a = Q[i], b = Q[(i + 1) % Q.length]; E.line([a, b],
                            .42, .42);}
                    }
                    E.pale(cent(S, .20));
                    for (let i = 0; i < S.length; i++) {const a = S[i], b = S[(i + 1) % S.length]; E.line([a, b],
                        .95, .8);}
                }
                E.line([[-31, 14], [-20, 14], [0, 13.8], [20, 14], [30, 14.4]], .9, .9);
                for (let i = 0; i < 14; i++) {
                    const x = -28.6 + i*4.35;
                    E.line([[x, 14], [x - .6, 9.6]], .75, .6);
                    E.line([[x + 1.6, 13], [x + 1.2, 10.4]], .4, .3);
                }
            }}],
        mark: {on: [['body']], P: [[-9.6, 29.4], [-7, 31.6], [-4.4, 29.4], [-7, 27.2]], edge: .7}});
})();
{
    const o = ZOO.tortoise.parts, i = o.findIndex(q => q.own);
    o.push(...o.splice(i, 1));
} /* the dab of paint sits on the shell, where a tortoise biologist puts it */

/* HANNAH: a black-tailed jackrabbit. it does not walk, it lopes, so it lopes low and slow */
ZOO.jackrabbit = beast({s: 1.26, tone: .34, w: [42, 34], top: 66,
    d: {L: 74, duty: .45, lift: 7, bob: .5, nod: .02, hop: .13, hp: -.05, arc: 5, ap: .30, archy: .16, kp: .30, hopOff: [.56, 0, .50,
        .90], hd: [.44, .40], hip: [-15, 21], sho: [15, 20], tb: [-25, 20], mid0: [-8, 22], mid1: [4, 21],
        neck: [18, 24], poll: [25, 31], nose: [38, 29.4], ear: [24, 37.4], ear2: [26.6, 37.6], fx: 2.6, ch: 4, hw: .95, cw: 1.4, rh: .9,
        rf: .8, stand: [0, 0, 2, -2], tail: [[-25, 20]], tw: [1]},
    trunk: {P: [[-26.6, 15], [-27.4, 21.6], [-23.4, 28.4], [-14, 32.4], [-3, 31.6], [7, 29.4], [13.6, 30.6],
        [18.6, 34.6], [23, 38.4], [28, 39], [32.4, 36.6], [36, 33], [38.6, 30], [38.4, 27.8], [35.6, 26.4],
        [31, 25.4], [26.4, 22.8], [22, 18.4], [16, 14.6], [5, 12.6], [-8, 12], [-18, 11.4], [-24, 12]], R: 10, hair: 1.8, hl: 3.6,
        fuzz: .7,
        flow: [[-24, 22, 245], [-16, 29, 200], [-14, 18, 225], [-2, 28, 188], [0, 17, 195], [10, 26, 205],
            [14, 20, 225], [20, 31, 220], [26, 36, 190], [28, 27, 205], [35, 30, 170]], bumps: [[-15, 21, 9, 9, 2],
                [15, 21, 6, 7, 1.2], [30, 31, 4, 4, .8]],
        marks: [[-4, 13, 20, 2.6, .05], [20, 18, 6, 4, .10], [32.6, 33.4, 3, 2.6, .05], [-4, 31, 20, 2.6, .52]],
        X(E) {
            E.eye(31.4, 33.4, 1.35, .5);
            E.line([[38.4, 28.8], [36, 28.6], [34, 29.6]], .55, .2);
            E.dark([[37.2, 30.6], [38.8, 29.8], [38.2, 29]]);
            for (const a of [-.2, .05, .3]) E.line([[36, 28.8], [31, 28 - a*6], [26, 28.4 - a*13]], .22, .14);
        }},
    hind: {J: [[-15, 21], [-5.4, 14.4], [-21, 6.4], [-8, 1.8], [-2, .3]], P: [[-25.4, 20], [-20, 28],
        [-9, 28], [-2.4, 20.6], [-2, 13.6], [-6, 9.4], [-13, 7], [-17.4, 6.2], [-13, 4.6], [-6.4, 3.4],
        [-1.4, 2.6], [-.4, .8], [-2, 0], [-10, .1], [-18, 2], [-22.4, 4], [-23.6, 6.6], [-21.6, 9],
        [-23.4, 13]], R: 7, fade: [27.4, 17], flow: [[-14, 20, 255], [-6, 14, 240], [-14, 8, 200], [-10, 3, 350]],
        bumps: [[-12, 18, 6, 6, 1.4]], marks: [[-8, 2.4, 9, 2, .10]], hair: 1.4, fuzz: .5},
    fore: {J: [[15, 20.5], [10.6, 13.6], [14.4, 6], [14.4, 2], [18.4, .3]], P: [[8.4, 20], [13, 24.6],
        [19, 22.4], [19.6, 17], [16.8, 12], [16, 7], [16, 3.4], [18.6, 2.2], [19.6, .8], [18.4, 0],
        [13.8, 0], [12.8, 2], [12.6, 6], [11.4, 9.6], [8.2, 14]], R: 3.6, fade: [23.4, 15], flow: [[13, 20, 250],
            [14, 9, 265]], marks: [[14.4, 5, 3, 6, .12]], hair: 1.2},
    tail: {P: [[-24, 20.6], [-29, 22.6], [-32.4, 19.6], [-31.4, 15.4], [-27, 14.4], [-23.6, 16.4]], tip: [-31, 17],
        R: 3, tone: .05, hair: 1.4, fuzz: 1, flow: [[-28, 18, 200]], marks: [[-28, 21.6, 5, 1.8, .95, 10]]},
    ear: {P: [[20.6, 36], [16.4, 43], [13, 52], [11.6, 60], [13.4, 65.4, 1], [17.6, 61.4], [21.6, 54],
        [24.6, 45.4], [25.8, 38.4], [23.6, 35.6]], R: 3, tone: .26, fade: [34.6, 38], flow: [[19, 50, 112]],
        marks: [[13.4, 63, 3, 4, .97]], X(E) {
            E.line([[23, 39.6], [20.4, 47.4], [16, 57.4]], 2.2, .5);
            E.white([[21.6, 41], [19.4, 47.6], [16.2, 55]], .5, .25);
        }},
    earf: {P: [[24.6, 36.6], [22.4, 44], [20.8, 53], [21.4, 61], [23.8, 65, 1], [26.8, 60], [28.8, 52],
        [29.6, 44], [28.6, 37.4]], R: 3, tone: .46, flow: [[25, 50, 100]], marks: [[23.6, 62.4, 3, 4, .97]]},
    mark: {P: band(14.4, 32.4, 24.4, 20, 1.5, -1.4)}});

/* RACHEL: a desert bighorn ram */
ZOO.bighorn = (() => {
    const HR = [[39.6, 75.6], [35.4, 80.4], [28, 81], [21.4, 76.8], [18.6, 69.4], [20.6, 61.6], [26.4, 56],
        [34, 54.4], [41, 56.6], [45, 61, 1], [39.4, 61.2], [34, 60.2], [29, 62], [26.4, 66.4], [27.6, 71],
        [31.4, 72.8], [35.4, 71]];
    return beast({s: 1.14, tone: .46, w: [56, 42], top: 82,
        d: {L: 62, duty: .63, lift: 6, bob: .9, nod: .045, sway: .03, hip: [-24, 48], sho: [14, 45.5], tb: [-35, 48],
            mid0: [-10, 46], mid1: [3, 46], neck: [22, 54], poll: [36, 69], nose: [52, 58], ear: [36, 69],
            ear2: [39, 70], fx: 3.4, rh: .4, rf: .45, hw: .9, cw: 1.9, stand: [-3, 2, 4, -3], tail: [[-35, 55]],
            tw: [1]},
        trunk: {P: [[-36.4, 46], [-36.4, 54], [-30.6, 59.6], [-18, 60.4], [-4, 59.6], [8, 61], [16, 63.4],
            [23.6, 67], [30, 72.4], [35.6, 76], [40.6, 75.4], [44.6, 71], [48.4, 65.4], [52, 60.8],
            [53.4, 57.4], [51.8, 54.6], [48.4, 53.6], [44, 54.6], [39.6, 55.6], [36, 54.6], [33.4, 49.6],
            [31.4, 43], [26.4, 35.6], [16.4, 31.6], [0, 31.2], [-14, 33.4], [-25, 37.4], [-33.4, 40]], R: 14, hair: 1.1, hl: 3.2,
            fuzz: .35,
            flow: [[-34, 50, 250], [-26, 57, 200], [-24, 46, 240], [-10, 56, 190], [-8, 40, 205], [6, 58, 190],
                [8, 40, 210], [16, 60, 210], [16, 48, 236], [26, 62, 220], [28, 46, 245], [38, 72, 160],
                [42, 62, 150], [50, 58, 140]], bumps: [[-24, 48, 9, 11, 2.2], [14, 47, 8, 12, 2.2],
                    [-4, 46, 8, 10, -.9], [26, 52, 6, 8, 1.2]],
            marks: [[-35.4, 49, 5, 8, .02], [50.6, 56.2, 4.4, 3, .04, -40], [0, 32.6, 24, 3, .05], [24, 37, 8, 5, .62]],
            X(E) {
                E.dark([[51.2, 59.6], [52.6, 58.4], [52.4, 57], [51.2, 57.8]]);
                E.line([[52, 55.6], [49, 56.4], [46.6, 57.8]], .6, .25);
                E.eye(43, 68.2, 1.0, .5);
                E.line([[41, 69.2], [43, 70], [45, 68.6]], .6, .25);
            }},
        hind: {J: [[-24, 48], [-16.6, 37], [-26.6, 22.6], [-24.4, 6.6], [-18.4, .4]], P: [[-35.4, 48],
            [-31, 56], [-21, 56.4], [-13.6, 50], [-11.8, 41.6], [-14, 34.6], [-18.4, 29.4], [-22.2, 25],
            [-23.4, 21], [-22.6, 14], [-22, 8.6], [-20, 4.4], [-17.6, .3, 1], [-24.8, 0, 1], [-25.6, 4],
            [-27, 7.4], [-26.9, 13], [-28.4, 19], [-30.2, 23.6], [-29.8, 26.6], [-28, 31], [-30.4, 36],
            [-34.4, 41]], R: 7, fade: [54, 40], flow: [[-26, 48, 252], [-16, 44, 264], [-20, 30, 235],
                [-25, 14, 268]], bumps: [[-22, 43, 7, 8, 1.4]], marks: [[-27.6, 14, 2, 12, .04], [-33, 46, 4, 6, .05]],
            X: hoof(-21.6, 0, 6, 3.2), tone: .5},
        fore: {J: [[14.4, 45.5], [9.6, 33.4], [12.6, 18.6], [12.2, 6], [18, .4]], P: [[5.4, 48], [13, 55],
            [21, 52], [23.4, 44], [20.6, 36], [16.8, 30], [15.7, 24], [16, 19], [14.8, 15.4], [14.2, 9.6],
            [14.8, 6.6], [16.6, 3.6], [18.8, .3, 1], [11.4, 0, 1], [10.6, 3.6], [9.5, 6.6], [10.2, 11],
            [10, 15.6], [9.4, 19.4], [9.6, 24], [7.4, 30], [4.4, 36.4], [3.8, 43]], R: 6, fade: [52, 39],
            flow: [[9, 44, 246], [17, 44, 256], [13, 30, 262], [12.6, 14, 268]], bumps: [[13, 40, 6, 8, 1.2]],
            marks: [[10.4, 14, 2, 12, .04]], X: hoof(15, 0, 6, 3.2), tone: .5},
        tail: {P: [[-34.4, 57], [-37.6, 55.6], [-39, 51.4], [-37.4, 49.6], [-35, 52]], tip: [-38, 51], R: 2, tone: .8, flow: [[-37,
            53, 250]]},
        ear: {P: [[33.6, 68.6], [29.4, 69.4], [25.4, 67.4, 1], [28.6, 65], [33.6, 65.6]], R: 2, flow: [[30, 67, 170]]},
        behind: [{tone: .62, P: shift(HR, 6, 1.4, .94), on: [['head']], R: 5, hair: 0, fuzz: 0, flow: [[30, 78, 180],
            [21, 68, 265], [30, 57, 340], [40, 58, 20]], cell: 12}],
        over: () => [{tone: .36, P: HR, on: [['head']], R: 5.4, hair: 0, fuzz: 0, edge: 1.15, cell: 12, flow: [[37, 76, 220],
            [30, 78, 180], [23, 74, 232], [21.6, 68, 268], [24, 60, 315], [31, 57, 350], [40, 58.6, 20]],
            X(E) {
                const C = [32.4, 66.4];
                for (let i = 0; i < 27; i++) {
                    const a = (62 + i*9.6)*DEG, r0 = i < 3 ? 6.4 : 7.4 - i*.035, r1 = i < 4 ? 13.6 : 14.4 - (i*.10);
                    const p = [C[0] + cos(a)*r0*.95, C[1] + sin(a)*r0*.9], q = [C[0] + cos(a + .10)*r1, C[1] + sin(a + .10)*r1];
                    E.line([p, [(p[0] + q[0])/2 - sin(a)*.5, (p[1] + q[1])/2 + cos(a)*.5], q], .8, i % 4 ? .5 : 1.2);
                }
            }}],
        mark: {P: band(20, 64.6, 31.8, 45, 1.7, -1.8)}});
})();

/* LISA: a beaver */
ZOO.beaver = beast({s: 1.28, tone: .62, w: [40, 54], top: 36,
    d: {L: 42, duty: .68, lift: 3, bob: .7, nod: .04, sway: .02, hip: [-15, 14], sho: [16, 13], tb: [-26, 12],
        mid0: [-6, 16], mid1: [6, 16], neck: [18, 17], poll: [26, 20], nose: [37, 17], ear: [24.4, 25.4],
        ear2: [26.6, 26], fx: 2.6, rh: .5, rf: .5, stand: [-1, 1, 2, -1], tail: [[-25, 10], [-38, 6.4]], tw: [.4, .3]},
    trunk: {P: [[-28, 9.6], [-28.6, 17.6], [-23.4, 25.4], [-13, 30.6], [-1, 31.2], [10, 28.6], [18, 26.6],
        [25, 27], [30.4, 25.6], [34.4, 22.4], [37.4, 18.8], [37.6, 15.6], [35, 13.6], [30, 11.6], [24.6, 9.4],
        [16, 6.4], [2, 5], [-14, 5], [-24, 6]], R: 12, hair: 2, hl: 4, fuzz: 1,
        flow: [[-26, 16, 250], [-18, 26, 215], [-14, 14, 230], [0, 28, 188], [0, 14, 205], [14, 25, 200],
            [16, 14, 220], [26, 24, 190], [27, 14, 205], [35, 18, 165]], bumps: [[-15, 15, 9, 9, 1.8],
                [16, 15, 6, 8, 1.2], [30, 17, 4, 4, .8]], marks: [[35, 16.6, 4, 3, .36]],
        X(E) {
            E.dark([[36, 19.8], [37.8, 18.6], [37.8, 17], [36.2, 17.4]]);
            E.eye(31, 20.8, .8, .4);
            E.line([[37, 15.6], [34.6, 15.2], [33, 16]], .6, .25);
            E.pale([[35.8, 14.8, 1], [36.8, 14.8, 1], [36.6, 12.8, 1], [35.8, 12.8, 1]]);
            for (const a of [0, .3, .6]) E.line([[35.4, 16.6], [32, 15.6 - a*2], [28.4, 15.8 - a*6]], .22, .14);
        }},
    hind: {J: [[-15, 14], [-8.6, 9], [-17, 2.8], [-6.4, .3]], P: [[-24, 13], [-19, 20], [-10.6, 19],
        [-5.6, 13.4], [-6, 8.4], [-10, 5.2], [-8, 3.2], [-4.4, 1.6], [-4.6, .2], [-12, 0], [-18.6, .1],
        [-20.4, 1.6], [-20.6, 4.4], [-22, 8]], R: 5, fade: [18.6, 10], flow: [[-14, 14, 250], [-10, 7, 230],
            [-10, 1.6, 350]], tone: .66, X: claws([[-5.4, .7], [-8, .8], [-10.6, .8]])},
    fore: {J: [[16.4, 13], [13, 8], [16.4, 2.6], [21.4, .3]], P: [[10, 13], [15, 17], [20, 15], [20.6, 10],
        [18.4, 6], [18.6, 3.4], [21.6, 2], [22.2, .4], [17, 0], [14.6, .4], [14.2, 3], [12.6, 5.6],
        [10, 8.6]], R: 3.6, fade: [16, 9], flow: [[15, 12, 250], [16, 4, 280]], tone: .66, X: claws([[21.6, .7],
            [19.6, .8]])},
    tail: {P: [[-24, 12.4], [-32, 10.4], [-42, 9.4], [-51, 7.6], [-56.4, 4.6], [-55.4, 2], [-48, 1],
        [-38, 1.8], [-30, 3.8], [-24, 6]], tip: [-55, 3.4], R: 3, tone: .62, hair: 0, fuzz: 0, flow: [[-40, 6, 184]],
        X(E) {
            for (let j = 0; j < 4; j++) for (let i = 0; i < 14; i++) {
                const x = -31 - i*1.8 - (j % 2)*.9, y = 8.6 - j*1.7 - i*.10;
                E.white([[x - .7, y], [x, y - .8], [x + .8, y]], .42, .3);
            }
        }},
    ear: {P: [[22.6, 25], [21.8, 28.4], [24, 30.4], [26.6, 29], [26.4, 25.4]], R: 2, fade: [24.4, 26.4], flow: [[24, 28, 95]],
        X(E) {E.line([[25.2, 26.4], [24.6, 28.6]], 1.2, .5);}},
    mark: {P: band(14, 28.8, 23, 8.4, 1.4, -1.8)}});

/* SHAUNA: a mountain lion. a small round head on a long body, a short deep muzzle, and the heavy tail that hangs and
   turns up at its dark end */
ZOO.lion = beast({s: 1.2, tone: .26, w: [54, 64], top: 62,
    d: {L: 64, duty: .63, lift: 6, bob: .8, nod: .03, sway: .05, hip: [-24, 38], sho: [15, 36.5], tb: [-33, 38],
        mid0: [-10, 37], mid1: [3, 37], neck: [22, 41], poll: [33, 47], nose: [49, 45.6], ear: [35, 54], ear2: [38.4, 54.4],
        fx: 3.4, rh: .62, rf: .7, cw: 1.8, stand: [-3, 2, 4, -3], tail: [[-32, 41], [-44, 31], [-52, 19],
            [-61, 12.6]], tw: [.3, .35, .4, .5], ts: .05},
    trunk: {P: [[-34.4, 35], [-33.8, 42.4], [-27, 47.4], [-14, 46.4], [1, 44.6], [11, 46.6], [19, 47],
        [25, 48.6], [29.6, 51.6], [33.4, 54.8], [37.6, 56.2], [41.4, 55.4], [44, 53.2], [45.6, 51.2],
        [47.8, 50.1], [48.9, 48.9], [48.7, 46.6], [48.2, 44.4], [46.9, 42.6], [44, 41.4], [40, 41],
        [36, 39.4], [31.6, 35.4], [26.6, 30.2], [19, 26.6], [7, 25.4], [-7, 28], [-20, 31.4], [-29.6, 31.8]],
        R: 11, hair: 1.3, hl: 3.2, fuzz: .35,
        flow: [[-32, 38, 250], [-26, 45, 200], [-22, 36, 240], [-10, 44, 188], [-8, 32, 200], [4, 42, 186],
            [6, 32, 205], [14, 44, 205], [16, 36, 235], [26, 46, 210], [28, 36, 230], [34, 53, 205],
            [40, 54, 160], [39, 46, 215], [46, 46, 190]], bumps: [[-24, 38, 9, 10, 2.2], [15, 38, 7, 10, 1.8],
                [-4, 37, 8, 8, -.9], [39.6, 47.6, 4.6, 4.4, 1.3], [46, 46, 2.6, 3, .9]],
        marks: [[46.6, 43, 3.4, 1.9, .02], [44.6, 46.6, 1.5, 2.7, .92, 14], [47.2, 46.4, 1.6, 1.8, .03],
            [41, 42.4, 5, 1.8, .05], [43.9, 53.2, 1.7, 1.1, .02], [4, 27, 24, 3, .04], [28, 33, 6, 4, .06],
            [-6, 45.6, 24, 2.2, .44]],
        X(E) {
            E.dark([[47.3, 50], [48.9, 49.2], [48.8, 47.9], [47.4, 48.3]]);
            E.line([[48.4, 47.9], [47.7, 46.2], [46, 45.2], [44.4, 45.4]], .75, .3);
            E.eye(42.6, 51.3, 1.25, .55);
            E.line([[43.9, 50.4], [45.4, 49], [46.2, 47.6]], .95, .35);
            E.line([[40.6, 52.8], [42.6, 53.5], [44.2, 52.6]], .6, .2);
            for (const [a, b] of [[46.9, 46.9], [46.2, 46.1], [47.3, 45.9]]) E.dot(a, b, .24);
            for (const a of [0, .3, .6]) E.line([[46.8, 46], [43, 45 - a*2], [39.6, 44.8 - a*6]], .24, .14);
        }},
    hind: {J: [[-24, 38], [-16.6, 27.6], [-27.6, 14.4], [-25.4, 4], [-17.4, .4]], P: [[-33.4, 38], [-30, 45],
        [-20.6, 45], [-13, 38.6], [-11.8, 30], [-14.8, 24], [-19.8, 19.6], [-23.6, 15.4], [-24, 10.6],
        [-22.4, 6.6], [-18.4, 5], [-16, 2.8], [-16.4, .4], [-22, 0], [-27.6, .2], [-28.8, 3], [-28.4, 8.4],
        [-29.4, 12.6], [-31, 15.6], [-29.6, 19], [-28, 23], [-30.6, 29]], R: 6.4, fade: [42.6, 30], flow: [[-26, 38, 250],
            [-17, 34, 262], [-22, 22, 238], [-25, 10, 268]], bumps: [[-21, 34, 7, 8, 1.4]], marks: [[-23, 3, 8, 3, .10]],
        X: claws([[-17.4, .8], [-20, .8]])},
    fore: {J: [[15.4, 36.5], [11, 25], [13.6, 12.6], [13.2, 4.6], [20.6, .4]], P: [[6.4, 37], [12, 43],
        [20, 41], [22.6, 34], [20.4, 27.4], [17, 22], [16.2, 14.6], [15.9, 8.6], [17, 6], [20.4, 4.8],
        [22, 2.6], [21.4, .3], [16, 0], [11.4, .1], [10.2, 2.8], [10.8, 8.4], [10.4, 14], [9.2, 20],
        [5.6, 26], [4.6, 32]], R: 5.6, fade: [41.6, 29.6], flow: [[11, 38, 245], [17, 32, 258], [13.6, 16, 268]],
        bumps: [[14, 33, 6, 7, 1.2]], marks: [[16, 3, 7, 3, .10]], X: claws([[20.8, .8], [18.4, .8]])},
    tail: {P: [[-30.6, 44], [-37.8, 41], [-45.4, 34.6], [-50.8, 25.4], [-56, 18.6], [-62, 16.6], [-67.4, 19.4],
        [-70.8, 24.4], [-74.6, 26], [-76.4, 22.6], [-73.6, 16], [-68, 10.6], [-61.4, 8.2], [-53.2, 10.6],
        [-45.8, 18.6], [-40.2, 28], [-35.6, 34.4], [-31.4, 36.8]], tip: [-74, 22], R: 3.8, hair: 1.2, fuzz: .7, flow: [[-36, 37, 222],
            [-46, 26, 238], [-56, 14, 205], [-66, 14, 150], [-73, 21, 115]], marks: [[-73, 20.6, 5.4, 6.6, .97, -50]]},
    ear: {P: [[28.6, 51], [29.4, 54.6], [31, 57.6], [32.8, 58], [35, 56], [37.4, 53.8], [34, 51]], R: 2.4, tone: .5, fade: [51.4,
        54.2], flow: [[32, 56, 105]], X(E) {E.line([[34.6, 54.8], [33.4, 56.2], [31.8, 57]], 1.5, .6);}},
    earf: {P: [[36.6, 54.6], [37.6, 57], [39, 57.9], [40.4, 56.8], [42, 54.4]], R: 2, tone: .72, flow: [[39, 56, 85]]},
    mark: {P: band(19.4, 47.6, 31.6, 33.6, 1.6, -1.7)}});
/* ---- birds ---- */
const legOf = (T, A, C, o = {}) => {
    const {w = 2.3, tw = 4.6, tl = 8, hl = 5} = o, m = (a, b, t) => lerp(a, b, t);
    return [[T[0] + tw, T[1] + 1.4], [m(T[0], A[0], .55) + tw*.62, m(T[1], A[1], .55)], [A[0] + w*.75, A[1] + 1.6],
        [A[0] + w*.72, A[1] - 1.2], [m(A[0], C[0], .55) + w*.46, m(A[1], C[1], .55)], [C[0] + w*.6, C[1] + .9],
        [C[0] + tl*.45, 1.9], [C[0] + tl*.9, 1.15], [C[0] + tl + 1.2, .05, 1], [C[0] + tl*.4, 0], [C[0] - hl*.5, 0],
        [C[0] - hl - 1, .05, 1], [C[0] - hl*.5, 1.5], [C[0] - w*.55, C[1] + .9], [m(A[0], C[0], .55) - w*.46, m(A[1],
            C[1], .55)], [A[0] - w*.78, A[1] - 1], [A[0] - w*.72, A[1] + 1.6], [m(T[0], A[0], .55) - tw*.62, m(T[1],
                A[1], .55)], [T[0] - tw, T[1]]];
};
const fowl = o => {
    const d = o.d,
        [T, A, C] = o.leg.J,
        lw = o.leg,
        J = [T, A, C, [C[0] + (lw.tl || 8)*.75, .3]],
        P = lw.P || legOf(T, A, C, lw),
        on = id => [[id + 0, ...J[0], ...J[1]], [id + 1, ...J[1], ...J[2]], [id + 3, ...J[2], ...J[3]]],
        X = E => {
            const n = lw.sc || 5;
            for (let i = 0; i < n; i++) {
                const t = (i + .6)/n, x = lerp(A[0], C[0], t), y = lerp(A[1], C[1], t);
                E.line([[x - lw.w*.3, y + .2], [x + lw.w*.34, y - .1]], .38, .3);
            }
            for (const u of [.3, .55, .8]) E.line([[C[0] + lw.tl*u, 1.6], [C[0] + lw.tl*u + .4, .4]], .36, .25);
        },
        leg = (id, far) => ({R: 2, tone: min(.9, (lw.tone ?? .42) + (far ? .3 : 0)), hair: 0, fuzz: 0, cell: 4, stiff: 6, flow: [[T[0],
            T[1], 262], [A[0], A[1], 268], [C[0] + 4, 1, 0]], P, on: on(id), X}),
        p = [leg('lf', 1)];
    if (o.tail) p.push({tone: o.tone, hair: .3, fuzz: .1, cell: 8, ...o.tail, on: [['tail']]});
    const T2 = [['body', ...d.b0, ...d.neck]];
    if (d.mid) T2.push(['neck', ...d.neck, ...d.mid], ['neck2', ...d.mid, ...d.poll]); else T2.push(['neck', ...d.neck, ...d.poll]);
    T2.push(['head', ...d.poll, ...d.nose]);
    p.push(leg('ln', 0));
    if (o.mark) {
        const t = o.mark.t ?? .42,
            x = lerp(A[0], C[0], t),
            y = lerp(A[1], C[1], t),
            a = Math.atan2(C[1] - A[1], C[0] - A[0]),
            h = (o.mark.h || 3)/2,
            w = lw.w*.5 + (o.mark.o ?? .75),
            r = (u, v) => [x + cos(a)*u - sin(a)*v, y + sin(a)*u + cos(a)*v, 1];
        p.push({own: 1, tone: .2, R: 2, hair: 0, fuzz: 0, edge: .7, fine: .7, cell: 4, stiff: 6, flow: [[0, 0, 262]],
            P: [r(-h, -w), r(-h, w), r(h, w), r(h, -w)], on: on('ln')});
    }
    p.push({tone: o.tone, R: 9, hair: 1, fuzz: .3, ...o.trunk, on: T2, stiff: o.trunk.stiff || 3.4});
    if (o.crest) p.push({tone: .95, R: 2, hair: .4, fuzz: 0, ...o.crest, on: [['crest']]});
    if (o.over) p.push(...o.over(T2));
    const D = {...d};
    for (const k of ['hip', 'neck', 'mid', 'poll', 'nose', 'crest', 'tail', 'wing']) if (d[k]) D[k] = up1(d[k]);
    D.leg = J.map(up1);
    return {rig: 'bird', s: o.s || 1, w: o.w, top: o.top, d: D, parts: p, L: d.L};
};
/* overlapping feathers: rows of little scallops, each with its shaft */
const scales = (E, x0, y0, x1, y1, n, r, w = .5, ang = 0, shaft = 1) => {
    for (let i = 0; i < n; i++) {
        const t = (i + .5)/n,
            x = lerp(x0, x1, t),
            y = lerp(y0, y1, t),
            c = cos(ang*DEG),
            s = sin(ang*DEG),
            q = (a, b) => [x + a*c - b*s, y + a*s + b*c];
        E.line([q(r*.5, r*.62), q(-r*.45, r*.42), q(-r*.8, -.05*r), q(-r*.4, -r*.5), q(r*.5, -r*.62)], w, w*.5);
        if (shaft) E.line([q(r*.5, 0), q(-r*.55, 0)], w*.6, .15);
    }
};

/* MAX: a great blue heron */
ZOO.heron = fowl({s: 1.06, tone: .36, w: [42, 34], top: 97,
    d: {L: 84, duty: .62, lift: 17, roll: .8, fold: .95, bob: .9, rock: .015, bobx: 7, hip: [-2, 46], b0: [-24, 44],
        neck: [8, 54], mid: [19, 66], poll: [17, 88], nose: [42, 87.6], md: 1, crest: [14, 91], cs: .05, fx: 2.6, st: 3},
    leg: {J: [[-2, 44], [-6.4, 23.6], [-1.4, 2]], w: 2.2, tw: 4.2, tl: 12, hl: 7.5, sc: 9, tone: .5},
    trunk: {P: [[-36, 34.4, 1], [-29, 42], [-19, 50], [-8, 56.6], [2, 60.4], [9, 62.6], [13.4, 66.4],
        [14.4, 71.4], [12.4, 77], [10.6, 82.6], [11.4, 88.4], [14.6, 92.4], [19.4, 93.6], [24.4, 92.2],
        [29, 90.4], [43.6, 87.6, 1], [29, 87.6], [24, 87], [19.6, 85.6], [16.4, 82.6], [16.6, 78.6],
        [19, 73.4], [21.2, 67.4], [20.4, 60.6], [17, 54], [14, 49], [10.4, 44.2], [6, 41.4], [0, 39],
        [-8, 37.6], [-18, 36.4], [-28, 33.4]], R: 9, deep: .9, hair: .5, hl: 4, fuzz: .25, stiff: 3, cell: 5,
        flow: [[-30, 38, 218], [-18, 46, 214], [-6, 54, 206], [-10, 42, 200], [6, 56, 225], [8, 48, 245],
            [12, 64, 250], [16, 72, 275], [13, 82, 268], [18, 90, 185], [18, 60, 262], [14, 50, 262],
            [34, 89, 178]],
        bumps: [[-6, 49, 12, 8, 1.6], [12, 56, 5, 7, .8]],
        marks: [[22, 91.6, 7, 2.4, .04], [15.4, 91.4, 3.4, 2.2, .97], [17.6, 72, 2, 9, .12, 10], [16, 60, 3.4, 9, .14, 12],
            [2, 56, 5, 3.4, .9, 26], [-28, 37, 10, 3.4, .72, 34], [36, 88.4, 8, 1.4, .45]],
        X(E) {
            E.line([[20.6, 89.8], [29, 89.2], [42, 87.7]], .6, .25);
            E.eye(22.2, 90.3, .95, .6);
            E.line([[18, 91.8], [14, 92.4], [11, 91]], 1.8, .6);
            for (let i = 0; i < 7; i++) E.line([[4 - i*2.2, 55.4 - i*1.2], [-8 - i*2.6, 48.2 - i*1.5],
                [-22 - i*2, 39.8 - i*.55]], 1.0, .4);
            for (let i = 0; i < 3; i++) scales(E, 8 - i*3, 53 - i*3.4, -8 - i*4, 48.4 - i*3.6, 7, 3, .75, 28);
            for (let i = 0; i < 8; i++) E.line([[17.6 - i*.6, 57.4 - i*1], [15.4 - i*.9, 49 - i*.7],
                [13.6 - i*1.2, 40.6 - i*.2]], .7, .25);
            for (let i = 0; i < 9; i++) E.line([[18.6 - i*.14 + (i > 5 ? (i - 5)*-.5 : 0), 62 + i*2.3],
                [19.2 - i*.2 + (i > 5 ? (i - 5)*-.5 : 0), 60.2 + i*2.3]], 1, .4);
        }},
    crest: {P: [[15.4, 92.4], [9, 91.4], [2, 87.6], [-3.4, 83.4, 1], [3, 86], [10, 89], [15, 90.4]], flow: [[5, 88, 212]],
        tone: .92},
    mark: {t: .20, h: 3.6, o: .95}});

/* ROBBY: a greater roadrunner */
ZOO.roadrunner = fowl({s: 1.2, tone: .36, w: [46, 56], top: 50,
    d: {L: 56, duty: .56, lift: 9, roll: .85, fold: .8, bob: .6, rock: .02, bobx: 4.5, hip: [0, 22], b0: [-16, 23],
        neck: [11, 30], poll: [24, 40.6], nose: [46, 37.6], crest: [20, 43.6], cs: .05, tail: [-15, 24], fx: 2, st: 3},
    leg: {J: [[0, 19], [-5.4, 10.4], [.4, 1.8]], w: 2.3, tw: 4.6, tl: 7.6, hl: 6, tone: .5},
    tail: {P: [[-13, 28], [-24, 30], [-38, 34], [-52, 38.6], [-59, 39.6, 1], [-57.6, 35.4], [-46, 29],
        [-32, 23.6], [-20, 20.4], [-13, 20.4]], R: 3.4, tone: .72, flow: [[-20, 25, 176], [-40, 32, 162],
            [-56, 38, 160]], X(E) {
                for (const k of [0, 1, 2, 3]) E.line([[-15, 26.4 - k*1.6], [-34, 30.8 - k*2], [-55, 38.4 - k*1]],
                    .6, .4);
                for (let i = 0; i < 5; i++) E.white([[-57.6 + i*5, 38.6 - i*1.5], [-55.4 + i*5, 37 - i*1.5]],
                    1.1, .5);
                for (let i = 0; i < 4; i++) E.white([[-55 + i*5, 35.2 - i*2], [-52.6 + i*5, 34.4 - i*2]],
                    1.1, .5);
            }},
    trunk: {P: [[-18, 20], [-16.4, 27], [-8, 31.4], [2, 32.8], [8.6, 35], [13, 38.6], [17.4, 42.4],
        [22, 45], [27, 44.8], [31, 42.8], [34.6, 40.8], [42, 39.8], [47, 38], [47.4, 35.4, 1], [44.4, 37],
        [36, 37.4], [31.6, 36.6], [28, 34], [25.4, 29.6], [21.6, 24], [15, 18.4], [6, 15], [-4, 14.4],
        [-13, 16]], R: 8, hair: .7, hl: 4, fuzz: .5, cell: 5,
        flow: [[-14, 24, 195], [-4, 29, 186], [-4, 19, 190], [8, 31, 206], [10, 21, 215], [17, 38, 222],
            [19, 27, 238], [25, 42, 186], [27, 35, 215], [40, 38, 176]], bumps: [[-2, 24, 9, 6, 1.4]],
        marks: [[4, 16.6, 16, 3, .06], [24, 31, 4, 6, .10, 30], [40, 38.4, 8, 1.6, .6], [24, 44, 6, 1.8, .92]],
        X(E) {
            E.line([[31, 39], [38, 38.7], [46.4, 37.2]], .6, .3);
            E.eye(28.2, 41, 1.1, .6);
            E.line([[30, 41.6], [26.4, 42.6], [22.6, 41.6]], 1.2, .3);
            for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) {
                const x = 20 - j*2.4 - i*3.3, y = 35 - j*3.6 - i*1.05 + max(0, i - 3)*.5;
                if (x > -14) E.line([[x, y], [x - 1.4, y - 1.2], [x - 2.8, y - 2]], 1.4, .5);
            }
            for (let k = 0; k < 5; k++) E.line([[4 - k*1.4, 27 - k*2], [-7 - k*.6, 24.6 - k*1.6], [-16.4, 21.6 - k*.8]],
                .95, .45);
            for (let i = 0; i < 8; i++) E.line([[26 - i*1.1, 33 - i*2], [24.8 - i*1.1, 31.2 - i*2]], 1.1, .4);
        }},
    crest: {P: [[27.4, 43.4], [24.6, 47], [19.8, 49.4, 1], [19.6, 47], [15.4, 47.8, 1], [16.2, 45.2],
        [12.6, 44.6, 1], [16.6, 41.6], [22, 41]], flow: [[19, 45, 150]], tone: .74, hair: 1},
    mark: {t: .40, h: 2.9, o: .85}});

/* RYAN: a common raven. black, so the engraver works in the lights */
ZOO.raven = fowl({s: 1.2, tone: 1, w: [40, 38], top: 50,
    d: {L: 42, duty: .62, lift: 6, roll: .7, fold: .7, bob: .8, rock: .045, bobx: 4, hip: [0, 24], b0: [-22, 18],
        neck: [8, 32], poll: [19, 41], nose: [38, 40], fx: 2.2, st: 2.4},
    leg: {J: [[0, 20], [-5.6, 10.4], [-.6, 1.8]], w: 2.5, tw: 5.4, tl: 8.4, hl: 6.4, tone: .72},
    trunk: {P: [[-38, 15.6, 1], [-28, 21.4], [-16, 27.6], [-5, 33], [4, 36.4], [9.4, 40], [13.6, 44.4],
        [18.8, 47], [24, 46.6], [27.4, 44], [31.4, 43.4], [35.4, 41.6], [37.6, 38.6, 1], [33.6, 38.9],
        [29.6, 38.7], [27, 37.2], [26.4, 34, 1], [24.6, 33.4], [24.4, 30.4, 1], [22, 28.4], [17.4, 21.6],
        [9.6, 17], [0, 15], [-10, 15.6], [-20, 15], [-30, 12.4], [-38.6, 11.4, 1]], R: 9, press: 1.1, cutback: .3, hair: .9, hl: 4,
        fuzz: .35, cell: 5,
        flow: [[-34, 14, 200], [-20, 22, 208], [-8, 29, 206], [-8, 20, 196], [6, 33, 212], [6, 22, 205],
            [14, 41, 220], [16, 30, 232], [20, 44, 190], [24, 35, 240], [34, 42, 172]], bumps: [[-6, 25, 12, 7, 1.8],
                [19, 42, 5, 4, .9]],
        X(E) {
            E.line([[27.6, 40.4], [32, 40.5], [37, 39.2]], .6, .3);
            E.white([[28, 41.6], [31.6, 41.8], [35, 40.6]], .55, .25);
            E.eye(23.6, 42.4, .95, .35);
            for (let k = 0; k < 6; k++) E.white([[5 - k*2.4, 31 - k*2], [-10 - k*2.2, 25.6 - k*1.9],
                [-27 - k*1.4, 17.4 - k*.75]], 1.05, .4);
            for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) {
                const x = 9 - i*3.6 - j*2.6, y = 34 - i*1.7 - j*3.6;
                E.white([[x + 1.2, y + 1], [x - 1.2, y + .6], [x - 2, y - .8], [x - 1, y - 1.8]], .85, .4);
            }
            for (let i = 0; i < 9; i++) E.white([[24 - i*.9, 35.6 - i*1], [22.6 - i*.9, 33 - i*1.1],
                [21.8 - i*1, 31 - i*1.1]], .6, .2);
            for (let i = 0; i < 5; i++) E.white([[17 + i*1.4, 45.4 + i*.05 - (i > 2 ? (i - 2)*.4 : 0)],
                [14.6 + i*1.4, 43.8]], .45, .2);
        }},
    mark: {t: .42, h: 3, o: .9}});

/* MILA: a California quail, with the comma on its brow */
ZOO.quail = fowl({s: 1.42, tone: .34, w: [26, 26], top: 46,
    d: {L: 33, duty: .60, lift: 4.4, roll: .7, fold: .6, bob: .45, rock: .02, bobx: 2.6, hip: [0, 16], b0: [-14, 14],
        neck: [8, 24], poll: [14, 31], nose: [23, 30], crest: [14.6, 35], cs: .09, fx: 1.6, st: 1.6},
    leg: {J: [[1, 12], [-2.4, 6.4], [1.6, 1.4]], w: 1.7, tw: 4, tl: 5.6, hl: 3.4, sc: 4, tone: .55},
    trunk: {P: [[-21.6, 9.4, 1], [-17.6, 16], [-10.6, 22], [-2, 25.4], [4, 27.4], [7.4, 30.6], [10.6, 34.4],
        [14.8, 35.8], [18.6, 34], [20.4, 31.8], [23.4, 30, 1], [20.6, 28.6], [18.8, 26.6], [18.8, 21.6],
        [17, 15.4], [12, 10.6], [4, 8], [-6, 7.8], [-14, 8.4]], R: 8.4, deep: .62, hair: .35, hl: 2.6, fuzz: .2, cell: 4.4,
        flow: [[-16, 13, 215], [-8, 20, 205], [-6, 12, 196], [2, 24, 212], [4, 14, 205], [10, 29, 225],
            [13, 20, 245], [15, 34, 190], [20, 30, 170]], bumps: [[-4, 16, 8, 6, 1.4]],
        marks: [[17.4, 29.4, 3.2, 3.2, 1], [14, 34.6, 4.4, 1.8, .92], [11, 14.5, 6, 5.5, .08], [14.6, 21.4, 3.6, 3.6, .46],
            [-6, 22, 10, 3.4, .62], [-14, 13, 6, 3, .6]],
        X(E) {
            E.white([[19.6, 32.6], [15.4, 33], [12.4, 31.4], [11.6, 28.4], [13.4, 25.8], [17, 25.2]], 1.7, 1.2);
            E.white([[11.6, 33.6], [15, 34], [18.4, 32.6]], 1.0, .5);
            E.eye(15.4, 30.9, .85, .3);
            E.line([[20.6, 29.9], [23, 29.8]], .45, .2);
            for (let j = 0; j < 4; j++) scales(E, 17.4 - j*2.5, 18.6 - j*2.3, 9.4 - j*3.2, 11.8 - j*.7, 5, 2.5, .95, 48 - j*6, 1);
            for (let i = 0; i < 7; i++) E.white([[6 - i*3, 17 - i*.9 + (i % 2)*1.4], [2.6 - i*3, 14.6 - i*.9 + (i % 2)*1.4]],
                .85, .35);
            for (let k = 0; k < 4; k++) E.line([[2 - k, 23 - k*1.7], [-7 - k, 19.6 - k*1.7], [-17 - k*.4, 13 - k*.9]],
                .95, .4);
            for (let i = 0; i < 6; i++) E.dot(8.6 - i*1.2 + (i % 2), 26.6 - i*.9, .42, 'pale');
        }},
    crest: {P: [[13.6, 34.6], [13.8, 39.4], [16.2, 43.2], [20.2, 43.6], [21, 40.4], [18.6, 38.6], [16.4, 37.4],
        [15.4, 34.6]], flow: [[17, 40, 40]], tone: .95},
    mark: {t: .40, h: 2.4, o: .8}});

/* three more who walked with small brown birds: the cactus wren, and the plainer towhee */
const wren = spots => fowl({s: 1.42, tone: spots ? .32 : .48, w: [28, 30], top: 38,
    d: {L: 44, hopL: 1, arc: 4.2, bob: .4, hip: [2, 17], b0: [-10, 16], neck: [8, 24], poll: [13, 29], nose: [24, 28],
        tail: [-10, 17], fx: 1.6, st: 1.4},
    leg: {J: [[2, 12.6], [-2, 7], [2, 1.4]], w: 1.6, tw: 3.6, tl: 5.4, hl: 3.6, sc: 4, tone: .5},
    tail: {P: [[-8, 21.4], [-17, 22.4], [-27.6, 23.6, 1], [-27.8, 19.6, 1], [-17, 16.6], [-8, 14.6]], R: 2.6, flow: [[-16, 19, 176]],
        tone: spots ? .4 : .6, X(E) {
            for (const k of [0, 1, 2]) E.line([[-9, 20 - k*1.8], [-27, 22.6 - k*1.3]], .5, .35);
            if (spots) for (let i = 0; i < 6; i++) E.line([[-13 - i*2.7, 21.8 + i*.2], [-13.4 - i*2.7, 16.6 + i*.5]],
                1.1, .8);
        }},
    trunk: {P: [[-12.6, 15.4], [-11, 21], [-4, 24.8], [2.6, 27.4], [6.6, 31], [10.6, 33.6], [15, 33.4],
        [18.4, 31.2], [20.6, 29.4], [spots ? 26.6 : 24.4, spots ? 27.4 : 28.2, 1], [20.8, 26.8], [18.4, 24.8],
        [17.6, 20.4], [14.6, 14.6], [9, 10.8], [1, 9.6], [-6.6, 11.4]], R: 7.6, hair: .8, hl: 2.4, fuzz: .3, cell: 4.4,
        flow: [[-9, 18, 196], [-2, 23, 204], [0, 13, 196], [6, 20, 212], [8, 28, 224], [13, 20, 240],
            [13, 32, 188], [18, 29, 175]], bumps: [[0, 18, 7, 5, 1.2]], marks: spots ? [[8, 13, 10, 3.4, .05],
                [15, 24, 3.4, 5, .06], [12, 32.4, 5, 1.4, .85]] : [[-6, 12, 5, 3, .72], [17, 26.6, 2.4, 2.4, .3]],
        X(E) {
            E.line([[20.4, 28.4], [24, 28]], .45, .2);
            E.eye(16.2, 30.4, .85, .45);
            if (spots) {
                E.white([[19.6, 31], [15.6, 32.2], [10.6, 31.2]], 1.4, .6);
                for (let i = 0; i < 26; i++) {
                    const x = 16.4 - (i % 6)*2.6 - (i/6 | 0)*.9, y = 25 - (i/6 | 0)*3.1 - (i % 6)*1.5;
                    if (y > 10.6) E.dot(x, y, .68);
                }
            }
            for (let k = 0; k < 4; k++) E.line([[4 - k, 22 - k*1.9], [-4 - k*.7, 18.6 - k*1.6], [-11.4, 15.6 - k*.6]],
                .6, .3);
            scales(E, 5, 23.4, -5, 19.6, 5, 2.2, .5, 24);
        }},
    mark: {t: .42, h: 2.4, o: .8}});
ZOO.wren = wren(1);
ZOO.towhee = wren(0);

/* ALYSSA: a treefrog. sits, thinks, hops */
ZOO.frog = (() => {
    const J = [[-8, 8.4], [5.4, 9.6], [-8.6, 3.4], [1.6, .3]],
        f = fowl({s: 1.5, tone: .32, w: [22, 22], top: 26, d: {L: 62, hopL: 1, arc: 15, frog: 1, dir: 1, mx: .10, bob: .2, hip: [0,
            9], b0: [-10, 9], neck: [6, 12], poll: [9, 14], nose: [17, 12.6], fx: 1.4, st: .6}, leg: {J: J.slice(0, 3),
                w: 2, tl: 10, hl: 1, tone: .4, P: [[0, 0], [1, 0], [0, 1]]},
            trunk: {P: [[-14, 4.6], [-13, 9.4], [-8.6, 13.4], [-2, 16.4], [4, 18.4], [7.6, 20.8], [10.8, 20.6],
                [12.4, 18.4], [16, 16], [18.4, 13], [17.6, 10.6], [13.6, 8.6], [9, 5.6], [3, 3.6], [-6, 3.2]],
                R: 6, hair: 0, fuzz: 0, flow: [[-10, 8, 215], [0, 14, 205], [2, 7, 190], [10, 16, 190],
                    [15, 12, 175]], marks: [[2, 5, 12, 2.4, .03], [13, 10, 5, 1.6, .05], [10, 14.6, 8, 1.2, .9, 14]],
                X(E) {
                    E.eye(10.4, 18.6, 1.35, .35);
                    E.line([[18, 12.4], [14, 11], [9.4, 11]], .65, .3);
                    E.dot(16.8, 14.4, .3);
                    for (const [a, b, r] of [[-7, 11, 1.2], [-2, 13.6, 1], [-9.4, 8, 1], [-3.6, 10, .9],
                        [2, 14.4, .9]]) E.dot(a, b, r);
                }}});
    const fore = {R: 2, tone: .36, hair: 0, fuzz: 0, cell: 4, flow: [[8, 5, 265]], P: [[5, 9], [9.4, 9.6],
        [10.4, 6.4], [9.6, 3.4], [12.6, 1.8], [13.6, .3, 1], [8.4, .1], [6.6, 1.4], [7.2, 4.4], [5.2, 6]],
        on: [['body']]};
    const L = (id, far) => ({R: 2.6, tone: far ? .62 : .34, hair: 0, fuzz: 0, cell: 3.6, stiff: 5, flow: [[-4, 9, 10],
        [-2, 6, 200], [-4, 1.4, 0]], P: [[-11.6, 8.4], [-8.4, 11.8], [-1, 12.8], [5.6, 12.2], [7.6, 9.8],
            [5.6, 7.6], [0, 6.2], [-5, 4.6], [-6.4, 3], [-2.6, 2], [1.6, 1.3], [4.4, .4, 1], [0, 0],
            [-6, .1], [-10, 1], [-11, 3], [-10.6, 5.6]], on: chain(id, J), X: far ? null : E => {
                for (const x of [-5, -.4, 3.4]) E.line([[x - .6, 11.4], [x + .6, 8.4]], 1.3, .7);
            }});
    f.d.leg = J.map(up1);
    f.parts = [L('lf', 1), {...fore, tone: .6, P: shift(fore.P, 1.4)}, f.parts.find(q => q.on.some(b => b[0] === 'head')),
        fore, L('ln', 0), {own: 1, tone: .2, R: 2, hair: 0, fuzz: 0, edge: .7, fine: .7, flow: [[0, 8, 262]],
            P: band(-3.4, 15.8, .4, 3.4, 1.3, -.9), on: [['body']]}];
    [f.parts[4], f.parts[5]] = [f.parts[5], f.parts[4]];
    return f;
})();

/* ---- and those who fly alongside ---- */
const flew = o => {
    const D = {...o.d};
    for (const k of ['hip', 'neck', 'tail']) if (D[k]) D[k] = up1(D[k]);
    D.wings = (o.d.wings || []).map(w => ({...w, at: up1(w.at)}));
    return {rig: 'flyer', L: 60, ...o, d: D};
};
/* SHAWNA: a green darner dragonfly, on glass wings */
ZOO.dragonfly = (() => {
    const FW = [[11, 65.4], [8.6, 74], [3.6, 86], [-1.6, 97], [-5.6, 102.4], [-9.6, 102.6], [-11, 98.4],
        [-8.6, 87], [-3, 75], [5, 65]],
        HW = [[5.6, 65], [-3, 73.4], [-15, 82.6], [-26, 90], [-32, 92], [-35, 89.4], [-33, 84], [-24, 75.6],
            [-12, 68.4], [-1, 64]],
        vein = (R, T0, T1, n, m) => E => {
            for (let i = 0; i < n; i++) {
                const t = i/(n - 1), e = [lerp(T0[0], T1[0], t), lerp(T0[1], T1[1], t)];
                E.line([R, [(R[0] + e[0])/2 + (t - .5)*-3, (R[1] + e[1])/2 + (t - .5)*-3], e], i ? .5 : .9, .3);
            }
            for (let k = 2; k < m; k++) {
                const u = k/m, a = [lerp(R[0], T0[0], u), lerp(R[1], T0[1], u)], b = [lerp(R[0], T1[0], u),
                    lerp(R[1], T1[1], u)];
                E.line([a, [(a[0] + b[0])/2, (a[1] + b[1])/2 - .6], b], .34, .3);
            }
        },
        W = (P, i, far, v) => ({P: far ? P : P, on: [['w' + i]], R: 2, tone: far ? .12 : .02, hair: 0, fuzz: 0, edge: .7, sheer: far ?
            .34 : .46, gap: 2, cell: 10, flow: [[0, 80, 110]], X: v});
    return flew({s: 1.24, w: [24, 46], top: 100, d: {up: 4, hip: [8, 62], neck: [15, 62.4], tail: [2, 62],
        wings: [{at: [9.6, 65], hz: 7, amp: .05}, {at: [3.6, 65], hz: 7, amp: .05}, {at: [10, 65], hz: 7, amp: .05, a0: .50},
            {at: [4, 65], hz: 7, amp: .05, a0: .42}]},
        parts: [W(FW, 2, 1, vein([9.6, 66], [-5, 101.6], [-10, 99], 5, 14)), W(HW, 3, 1, vein([3.6, 66],
            [-32, 91], [-33, 85], 6, 14)),
            {P: [[4, 65], [-4, 64.6], [-14, 63], [-24, 60.6], [-33, 58.6], [-37.6, 58.4], [-39, 56.6],
                [-36.6, 55.8], [-32, 56], [-24, 57.6], [-14, 59.6], [-4, 60.6], [4, 60]], on: [['tail']],
                R: 2.4, tone: .62, hair: 0, fuzz: 0, cell: 7, flow: [[-10, 61, 262], [-30, 57, 262]], X(E) {
                    for (let i = 0; i < 8; i++) {
                        const x = -1 - i*4.3, y = 62.6 - i*.78 + (i < 2 ? .2 : 0);
                        E.line([[x, y + 2], [x - .3, y - 2.4]], .9, .7);
                        E.white([[x - 1, y + .9], [x - 3, y + .5]], .8, .3);
                    }
                }},
            {P: [[2.4, 64], [5, 67.4], [10, 68.2], [14.4, 66], [15.8, 62.4], [13.6, 58.8], [9, 57],
                [4.6, 58], [2.2, 60.6]], on: [['body']], R: 5, tone: .5, hair: .8, hl: 2, fuzz: .4, cell: 8, flow: [[8, 63, 215]],
                X(E) {
                    E.line([[12.6, 66.6], [10, 62], [9.6, 57.6]], .7, .4);
                    E.line([[8.6, 67.6], [6.4, 63], [6, 58]], .7, .4);
                }},
            {P: [[10.6, 58.6], [13.6, 55.4], [12, 52.2], [12.8, 51.6], [15, 55.4], [12, 59]], on: [['body']],
                R: 1, tone: .9, hair: 0, fuzz: 0, flow: [[12, 55, 262]]}, {P: [[7, 58], [8.6, 54.6],
                    [6.4, 51.6], [7.2, 51], [10, 54.6], [8.4, 58.6]], on: [['body']], R: 1, tone: .9, hair: 0, fuzz: 0, flow: [[8,
                        55, 262]]},
            {P: [[14.6, 65], [17, 67.2], [20.6, 66.8], [22.6, 63.8], [22, 60.4], [19, 58.8], [15.8, 59.6],
                [14.4, 62]], on: [['head']], R: 3.4, tone: .4, hair: 0, fuzz: 0, cell: 8, flow: [[18, 63, 230]],
                marks: [[19, 64.4, 3.4, 3, .85]], X(E) {
                    E.pale([[17.6, 65.6], [18.8, 66], [18.6, 65]]);
                    E.line([[21.8, 61.2], [19, 60.8]], .5, .2);
                }},
            W(HW, 1, 0, vein([3.6, 66], [-32, 91], [-33, 85], 7, 16)), W(FW, 0, 0, vein([9.6, 66], [-5, 101.6],
                [-10, 99], 6, 16)),
            {own: 1, P: [[-3.6, 98.6], [-6.4, 102], [-8.4, 101.4], [-5.6, 97.4]], on: [['w0']], R: 1, tone: .2, hair: 0, fuzz: 0,
                edge: .6}, {own: 1, P: [[-27.6, 90.4], [-31.6, 91.6], [-31.8, 89.6], [-27.8, 88.4]], on: [['w1']],
                    R: 1, tone: .2, hair: 0, fuzz: 0, edge: .6}]});
})();
/* BEN: a pallid desert bee, with a dot of paint on its back, as bee people do it */
ZOO.bee = (() => {
    const W1 = [[2, 68], [-3, 77], [-11, 85], [-18, 88], [-21, 85], [-18, 78], [-10, 70], [-1, 66]],
        W2 = [[-1, 67], [-9, 73], [-18, 76], [-23, 74], [-21, 70], [-12, 66.4], [-3, 65.4]],
        v = (R, T) => E => {
            for (const t of T) E.line([R, [(R[0] + t[0])/2 - .6, (R[1] + t[1])/2 + .8], t], .5, .3);
        },
        W = (P, i, far, X) => ({P, on: [['w' + i]], R: 2, tone: .04, hair: 0, fuzz: 0, edge: .75, sheer: far ? .35 : .5, gap: 2, flow: [[-8,
            76, 130]], X});
    return flew({s: 1.36, w: [22, 26], top: 88, d: {up: 3, hip: [0, 62], neck: [8, 63], wings: [{at: [0, 67],
        hz: 9, amp: .07}, {at: [-1, 66], hz: 9, amp: .07}, {at: [1, 67], hz: 9, amp: .07, a0: .42}]},
        parts: [W(W1, 2, 1, v([0, 68], [[-17, 87], [-19, 82], [-13, 75]])), ...[[5, 56, 8, 49], [1, 55, 1, 47.6],
            [-4, 55, -7, 48]].map(([a, b, c, d]) => ({P: [[a - 1, b + 2], [a + 1.4, b + 2], [a + 2, b - 2],
                [c + 1, d], [c - .2, d - .2], [a - .4, b - 2.4]], on: [['body']], R: 1, tone: .88, hair: .5, fuzz: .5, flow: [[a,
                    b, 262]]})),
            {P: [[-1, 67], [-7, 69], [-14, 67.4], [-19.6, 63], [-22, 57.6], [-20, 54.6], [-14, 54],
                [-7, 55.4], [-1, 58]], on: [['body']], R: 6, tone: .3, hair: 1.6, hl: 2.6, fuzz: 1, flow: [[-8, 62, 205],
                    [-18, 59, 222]], X(E) {
                        for (let i = 0; i < 4; i++) {
                            const x = -5.4 - i*4;
                            E.line([[x + .6, 68.4 - i*1], [x - 1.4, 62 - i*1.1], [x - .6, 55.4 - i*.1]], 2.1, 1.4);
                        }
                    }},
            {P: [[-3.6, 62], [-2, 68], [3, 70.6], [8, 69], [10.4, 64.4], [8.6, 58.6], [3.4, 56], [-1.6, 57.4]],
                on: [['body']], R: 6, tone: .34, hair: 2.6, hl: 3, fuzz: 1.6, flow: [[3, 63, 205], [8, 66, 190]]},
            {P: [[8, 66.6], [11, 69], [14.6, 67.6], [16.4, 63.4], [14.8, 58.8], [11.4, 57], [8.6, 59.4],
                [7.4, 63]], on: [['head']], R: 3.6, tone: .5, hair: 1, hl: 2, fuzz: .7, flow: [[12, 63, 230]],
                X(E) {
                    E.dark([[11.8, 66], [14, 65.4], [14.6, 62.6], [13, 60.4], [11.4, 62.6]]);
                    E.white([[12.6, 65], [12.4, 63]], .5, .2);
                }},
            {P: [[13.4, 67.4], [16.4, 71], [21, 71.6], [21.2, 70.8], [17, 69.8], [14.4, 66.4]], on: [['head']],
                R: 1, tone: .95, hair: 0, fuzz: 0, flow: [[17, 70, 20]]},
            W(W2, 1, 0, v([-2, 66.6], [[-22, 74], [-21, 71]])), W(W1, 0, 0, v([0, 68], [[-18, 87], [-19.6, 83],
                [-15, 77], [-8, 72]])), {own: 1, P: [[1.6, 67.4], [4, 69.2], [6.2, 67], [4, 64.8]], on: [['body']],
                    R: 1.6, tone: .2, hair: 0, fuzz: 0, edge: .7}]});
})();
/* KATE: a Costa's hummingbird */
ZOO.hummingbird = (() => {
    const W1 = [[4, 71], [-1, 79], [-9, 90], [-18, 100], [-26, 106, 1], [-24.6, 98], [-20, 88], [-13, 78.6],
        [-5, 71], [1, 67]],
        X = E => {
            for (let i = 0; i < 7; i++) E.line([[1 - i*.8, 71 - i*.3], [-9 - i*1.1, 85 - i*2.4], [-24 + i*1.7, 103.6 - i*4.4]],
                .6, .35);
            for (let i = 0; i < 5; i++) E.line([[2 - i*1.4, 74 - i*.2], [-3 - i*1.4, 76.4 - i*.6]], .6, .3);
        };
    return flew({s: 1.4, w: [34, 30], top: 100, d: {up: 4, hip: [0, 64], neck: [7, 71], tail: [-7, 54], wings: [{at: [1, 70],
        hz: 11, amp: .10}, {at: [3, 71], hz: 11, amp: .10, a0: .62}]},
        parts: [{P: W1, on: [['w1']], R: 2, tone: .5, hair: 0, fuzz: 0, sheer: .7, flow: [[-10, 86, 125]],
            X}, {P: [[-5, 57], [-10, 50.6], [-15.6, 43, 1], [-11, 42.4, 1], [-6, 47.6], [-1, 53]], on: [['tail']],
                R: 2, tone: .72, hair: 0, fuzz: 0, flow: [[-9, 50, 235]], X(E) {
                    for (const k of [0, 1, 2]) E.white([[-5 + k*1.2, 54.6 - k*.6], [-13.6 + k*1.2, 43.6]],
                        .5, .3);
                }},
            {P: [[-7.4, 54.6], [-7, 61.6], [-4, 68], [.6, 73], [4.6, 77.4], [9.4, 79.2], [13.4, 77.8],
                [15.6, 75.4], [22, 75], [31, 74.4, 1], [22, 73.8], [15.6, 73.4], [12.6, 70.4], [10.8, 65],
                [8, 58.6], [3, 53.4], [-3, 51.6]], on: [['body', -6, 55, 4, 68], ['head', 9, 75, 30, 74.4]],
                R: 5, tone: .42, hair: .6, hl: 2, fuzz: .2, cell: 5, flow: [[-4, 60, 235], [2, 68, 232],
                    [4, 57, 225], [9, 76, 195], [11, 69, 235], [24, 74.4, 180]], marks: [[12.6, 72, 3, 3.4, .96, -40],
                        [11, 77.6, 4, 1.8, .9], [6, 60, 4, 6, .05, -25]], X(E) {
                            E.eye(11.6, 76, .9, .45);
                            for (let j = 0; j < 4; j++) scales(E, 7 - j*2.2, 73 - j*2.6, 1 - j*2, 66 - j*2.8, 4, 1.8, .45, 48);
                        }},
            {P: W1, on: [['w0']], R: 2, tone: .36, hair: 0, fuzz: 0, sheer: .82, flow: [[-10, 86, 125]], X},
            {own: 1, P: [[7.6, 77.4], [9.6, 79], [11.4, 78.2], [9.8, 76.8]], on: [['head']], R: 1, tone: .2, hair: 0, fuzz: 0, edge: .6}]});
})();
/* ---- mouths. a lower jaw waits behind each face, unseen until the day is hot enough to open it: [hinge], then its
   outline. the upper half is the dark inside, with the tongue laid in it ---- */
const JAWS = {bear: [[52, 46.4], [[51.4, 49], [57, 49], [62, 48.8], [62.4, 47.2], [60.4, 45.7], [56, 43.6],
    [52, 42.4]]], coyote: [[33.6, 46.4], [[32.6, 48.4], [38.6, 49.4], [45.2, 49.5], [45.7, 48.6], [43.4, 47.8],
        [38.4, 47.2], [33.4, 45.5]]], lion: [[41.8, 45.6], [[41.2, 48], [45, 47.8], [47.8, 47], [47.8, 45],
            [46.4, 43.2], [43.4, 42.2], [41, 42.6]]], bighorn: [[44.6, 57.6], [[44, 59.6], [48.6, 58.8],
                [51.6, 57.4], [51.3, 55.5], [48.2, 54.4], [44, 55.4]]], ringtail: [[32.4, 22.6], [[31.6, 24.4],
                    [35.6, 24.6], [38.9, 24.4], [39, 23.6], [36.6, 22.5], [32.4, 21.4]]],
    heron: [[25, 89], [[24.6, 89.8], [30, 89.2], [36.4, 88.4], [31, 88.3], [25, 88]]], roadrunner: [[29, 38.4],
        [[28.6, 39.8], [37, 39.2], [45.4, 37.6], [44.2, 37.3], [36.4, 37.8], [30.6, 37.2]]], raven: [[27, 39.8],
            [[26.6, 41.2], [31.4, 41], [36, 39.8], [33.4, 39.2], [29.8, 39], [27.4, 38]]], quail: [[18.6, 30],
                [[18.4, 31], [20.8, 30.8], [22.8, 30.2], [20.7, 28.9], [18.8, 28.2]]], wren: [[18, 28.4],
                    [[17.8, 29.6], [21.6, 28.8], [25.4, 27.7], [20.8, 27.2], [18, 26.6]]], towhee: [[18, 28.6],
                        [[17.8, 29.6], [21, 29.2], [23.6, 28.4], [20.6, 27.2], [18, 26.6]]]};
for (const k in JAWS) {
    const [h, P] = JAWS[k],
        Z = ZOO[k],
        q = Math.ceil(P.length/2),
        up = P.slice(0, q),
        lo = P.slice(q),
        c = [...up.map((p, i) => {
            const e = lo[clamp(lo.length - 1 - Math.round(i*(lo.length - 1)/(q - 1)), 0, lo.length - 1)];
            return [lerp(p[0], e[0], .52), lerp(p[1], e[1], .52)];
        })].reverse();
    Z.d.jaw = up1(h);
    const J = {R: 1.6, tone: .3, hair: 0, fuzz: 0, cell: 4, on: [['jaw']], flow: [[h[0], h[1], 180]], P, X(E) {
        E.dark([...up, ...c]);
        E.line(c.map(p => [p[0], p[1] + .25]).reverse(), .2, .9, 1);
        E.pale(c.slice(0, max(2, c.length - 1)).map(p => [p[0] - .6, p[1] + .35]).concat(c.slice(0, max(2, c.length - 1)).map(p => [p[0] -
            .9, p[1] + 1.15]).reverse()));
    }};
    const i = Z.parts.findIndex(p => p.on.some(b => b[0] === 'head') && !p.own && p.on.some(b => b[0] === 'neck' || b[0] === 'body'));
    Z.parts.splice(i, 0, J);
}

/* ---- what a trip puts on their backs. cut on the same bench by the same hand, and never a costume: a canvas load for
   backpacking, a tin mug for a camp by the car, a small satchel for a stay or a day trip, and for a walk from home nothing
   at all. each hangs from its own 0,0. the oilcloth is for rain, the lantern for the dark, and the leaf is what a small
   animal does about weather ---- */
const turn = (P, a, x = 0, y = 0) => P.map(p => {
    const q = rot([p[0] - x, p[1] - y], a*DEG);
    return [q[0] + x, q[1] + y, ...(p[2] ? [1] : [])];
});
const LOADS = () => {
    const I = (n, o) => ({n, cloth: 1, on: [['snow']], hair: 0, fuzz: 0, cell: 7, R: 4, tone: .3, flow: [[0, 0, 180]],
        ...o}),
        mug = [[-4.4, -4], [-4, -13.6], [-2.6, -14.4], [2.6, -14.4], [4, -13.6], [4.4, -4], [2.4, -3.1],
            [-2.4, -3.1]],
        lf = [[3, 13, 1], [4, 19], [-1, 26], [-11, 31.4], [-23, 32], [-35, 27], [-44, 18.6], [-52, 7, 1],
            [-41, 11.6], [-29, 14.6], [-17, 14.4], [-7, 12.6]];
    return [
        I('strap', {R: 1.4, tone: .8, edge: .8, P: [[-1.3, 1.2], [1.3, 1.2], [1.4, -9], [1.3, -20],
            [-1.3, -20], [-1.4, -9]], flow: [[0, -9, 268]]}),
        I('bag', {R: 6, tone: .34, P: [[-11.4, 1.4], [-6, 3], [5, 3], [11, 1.4], [12.6, -5], [12.8, -14.6],
            [10.6, -18.6], [0, -19.6], [-10.6, -18.6], [-12.8, -14.6], [-12.6, -5]], flow: [[-8, -4, 262],
                [8, -4, 274], [0, -14, 268]], marks: [[0, -17, 14, 4, .62]], X(E) {
                    E.line([[-12.6, -6.4], [-6, -8.2], [6, -8.2], [12.6, -6.4]], 1.2, 1.1);
                    for (const x of [-6, 6]) {
                        E.dark([[x - 1.1, 2.4, 1], [x + 1.1, 2.4, 1], [x + 1.1, -13.4, 1], [x - 1.1, -13.4, 1]]);
                        E.pale([[x - 1.7, -10.6, 1], [x + 1.7, -10.6, 1], [x + 1.7, -13, 1], [x - 1.7, -13, 1]]);
                        E.dark([[x - .7, -11.3, 1], [x + .7, -11.3, 1], [x + .7, -12.4, 1], [x - .7, -12.4, 1]]);
                    }
                }}),
        I('roll', {R: 5, tone: .2, P: [[-13, .6], [-14.6, 5], [-13, 9.6], [-6, 10.8], [6, 10.8], [11.6, 10.2],
            [14.6, 5.4], [12, .6], [5, -.2], [-6, -.2]], flow: [[0, 5, 180]], X(E) {
                const a = [11, 5.2];
                E.pale([[a[0] - 3, a[1]], [a[0], a[1] + 4.6], [a[0] + 3.1, a[1]], [a[0], a[1] - 4.6]]);
                const S = [];
                for (let i = 0; i <= 22; i++) {
                    const t = i/22, g = t*TAU_*2.25;
                    S.push([a[0] + cos(g)*3*(1 - t*.86), a[1] + sin(g)*4.6*(1 - t*.86)]);
                }
                E.line(S, .85, .6);
                for (const x of [-7.4, 2.4]) E.dark([[x - 1, 10.6, 1], [x + 1, 10.6, 1], [x + 1.5, 5],
                    [x + 1, -.2, 1], [x - 1, -.2, 1], [x - .5, 5]]);
            }}),
        I('mug', {R: 3.4, tone: .04, edge: 1.15, out: 1, P: turn(mug, -14), flow: [[0, -8, 262]], marks: [[3.6, -9, 1.8, 7, .6]],
            X(E) {
                const z = P => turn(P, -14);
                E.line([[0, 6.4], [-1.6, 2], [-3.6, -3.4]], .8, .7);
                E.line(z([[-4.4, -5.4], [-8, -6], [-8.2, -10.4], [-4.4, -11.6]]), 1.3, 1.1);
                E.line(z([[-4.2, -4.2], [0, -5], [4.2, -4.2]]), .9, .9);
                E.line(z([[-4.3, -6.6], [0, -7.6], [4.3, -6.6]]), .5, .4);
            }}),
        I('satchel', {R: 4, tone: .10, edge: 1.3, P: [[-7, -9], [-3, -8.2], [3, -8.2], [7, -9], [7.8, -13],
            [7.4, -18], [4, -19.4], [-4, -19.4], [-7.4, -18], [-7.8, -13]], flow: [[0, -13, 265]], X(E) {
                E.line([[-7.6, -12], [-4, -14.8], [4, -14.8], [7.6, -12]], 1.1, 1);
                E.pale([[-1.3, -13.6, 1], [1.3, -13.6, 1], [1.3, -16.2, 1], [-1.3, -16.2, 1]]);
                E.white([[-6, -9.8], [0, -9.2], [5.6, -9.8]], .6, .3);
            }}),
        I('cloth', {R: 7, tone: .10, edge: 1.5, P: [[-17.6, -12.4, 1], [-17, -4], [-15, 5], [-11.4, 10.2],
            [-5, 12], [6, 12], [11.8, 10.4], [15.4, 5], [17, -4], [17.8, -12.8, 1], [9, -13.8], [0, -13],
            [-9, -13.8]], flow: [[-14, -4, 262], [0, 2, 268], [14, -4, 280]], marks: [[-14.6, -6, 3.4, 9, .42],
                [14.8, -6, 3.4, 9, .55], [2, -11.4, 13, 2.6, .34]], X(E) {
                    E.line([[-10.6, 9.6], [-8.6, 1], [-9.6, -13]], 1.25, .35);
                    E.line([[9.4, 10.6], [8.2, 1], [9.8, -13]], 1.25, .35);
                    E.line([[-1.4, -3], [-.4, -8], [-1.2, -12.8]], .8, .3);
                    E.line([[-16.4, -9.8], [-9, -11.2], [0, -10.4], [9, -11.2], [16.8, -10.2]], .7, .7);
                }}),
        I('lantern', {R: 3, tone: .7, out: 1, P: [[-2.2, -2.8], [-3.4, -5], [-3.3, -11.6], [-3.8, -13],
            [3.8, -13], [3.3, -11.6], [3.4, -5], [2.2, -2.8]], flow: [[0, -7, 268]], X(E) {
                E.line([[0, 1], [-1.8, -1], [-2, -3]], .7, .7);
                E.line([[0, 1], [1.8, -1], [2, -3]], .7, .7);
                E.pale([[-2.3, -5.2], [-2.2, -11, 1], [2.2, -11, 1], [2.3, -5.2]]);
                E.line([[0, -10.4], [-.7, -8.6], [0, -6.6]], .6, .4);
            }}),
        I('bindle', {R: 5, tone: .22, out: 1, P: [[-1.2, -2.6], [1.2, -2.6], [3.4, -5.4], [6.8, -9.4],
            [6, -14], [0, -15.8], [-6, -14], [-6.8, -9.4], [-3.4, -5.4]], flow: [[0, -8, 268], [-5, -12, 250],
                [5, -12, 290]], marks: [[2, -14, 6, 3, .6]], X(E) {
                    E.line([[0, 5], [0, 1], [0, -3]], .7, .7);
                    E.dark([[-2, -3.6], [2, -3.6], [2.2, -5], [-2.2, -5]]);
                    E.line([[-1, -3.4], [-3.4, -1.4], [-4.4, -2.6]], 1.1, .5);
                    E.line([[1, -3.4], [3.2, -1.2], [4.4, -2.2]], 1.1, .5);
                    for (const a of [-3, 0, 3]) E.line([[a*.4, -5.4], [a, -9], [a*1.3, -13]], .6, .25);
                }}),
        I('leaf', {R: 9, deep: .5, tone: .36, out: 1, edge: 1.4, P: lf, flow: [[-4, 20, 160], [-20, 22, 178],
            [-42, 14, 214]], marks: [[-22, 15.6, 26, 3, .7], [-22, 29, 22, 3, .12]], X(E) {
                E.line([[1.6, 8], [2.8, 12], [-3, 18.6], [-17, 22.4], [-32, 19.6], [-48, 9.4]], 1.9, .6);
                E.white([[-2, 20], [-17, 24], [-32, 21.4], [-44, 14]], .9, .3);
                for (let i = 0; i < 6; i++) {
                    const x = -5 - i*6.4, y = 19.8 + [0, 1.7, 2.4, 1.6, -.6, -4][i];
                    E.line([[x, y], [x - 4, y + 3.8], [x - 8.4, y + 5.4 - i*.5]], 1, .4);
                    E.line([[x - 1, y - .6], [x - 5, y - 3.4], [x - 9.6, y - 4.6 - (i > 3 ? 1.6 : 0)]], .9, .35);
                }
            }}),
        I('stem', {R: 1, tone: .9, edge: .5, P: [[-.8, -.6], [.8, -.6], [2.6, 6], [4.2, 13.6], [2, 13.4],
            [1, 6.6]], flow: [[1, 6, 75]]})];
};
/* the same loads cut twice, for a big animal and for a small one, so their lines match the coat they lie on */
ZOO.kit = {rigid: 1, s: 1.02, parts: LOADS()};
ZOO.kits = {rigid: 1, s: .62, parts: LOADS()};
/* ================================================= who is who ================================================= */
/* every match is real: that animal is the wildlife note on a hike the two of them walked. what they do is invented, and
   only ever what that animal does in that weather */
const WHO_ = {me: 'bear', 'Will R.': 'moose', 'Luke R.': 'coyote', 'Colm D.': 'ringtail', 'Marcos L.': 'tortoise', 'Max M.': 'heron',
    'Robby G.': 'roadrunner', 'Hannah M.': 'jackrabbit', 'Ryan F.': 'raven', 'Mila R.': 'quail', 'Rachel G.': 'bighorn', 'Shawna K.': 'dragonfly',
    'Lisa R.': 'beaver', 'Kate C.': 'hummingbird', 'Abigail K.': 'wren', 'Ben C.': 'bee', 'Alyssa L.': 'frog', 'Shauna R.': 'lion',
    'Jacob M.': 'towhee', Chandler: 'towhee'},
    REST = ['wren', 'ringtail', 'raven', 'quail', 'jackrabbit'];
const kindOf = id => WHO_[id] || REST[seedOf(id) % REST.length];

/* who is able to do what */
const FUR = ['bear', 'moose', 'coyote', 'ringtail', 'jackrabbit', 'bighorn', 'beaver', 'lion'],
    FOWL = ['heron', 'roadrunner', 'raven', 'quail', 'wren', 'towhee'],
    FLY = ['dragonfly', 'bee', 'hummingbird'],
    SMALL = ['frog', 'wren', 'towhee', 'quail', 'bee', 'hummingbird', 'dragonfly'],
    WARM = new Set([...FUR, ...FOWL, 'hummingbird']),
    SHINE = new Set(['bear', 'moose', 'coyote', 'ringtail', 'jackrabbit', 'bighorn', 'lion', 'frog']), /* these eyes really do throw light back at night; a bird's and a tortoise's do not */
    PALE = ['coyote', 'lion', 'bighorn', 'jackrabbit', 'ringtail'], /* only a pale head reads when it is turned over a shoulder: the bear's dark muzzle vanished into its own coat */
    DUSTY = ['quail', 'roadrunner', 'wren', 'towhee', 'jackrabbit', 'coyote'],
    PANT = Object.keys(JAWS),
    NOSES = ['bear', 'coyote', 'ringtail', 'bighorn', 'lion', 'moose', 'beaver', 'jackrabbit'],
    BOW = ['coyote', 'lion', 'ringtail', 'jackrabbit', 'bear'];

/* the moments. `when` is nothing at all unless that day, at that hour, gives a reason (F is facts() in film-day.js).
   from: who can do it, best first; none of them along, no moment */
const can = (F, L) => ['me', ...F.with].some(n => L.includes(kindOf(n))),
    river = F => F.river,
    if_ = (c, v) => c ? v : 0;
const GAGS = [
    {k: 'shake', t: 'Shakes the rain out of its coat', T: 2.2, from: ['coyote', ...FUR, ...FOWL], when: F => if_(F.wasRain && !F.rain,
        2)},
    {k: 'leaf', t: 'Shelters under a leaf', T: 3.4, from: SMALL, when: F => if_(F.rain && can(F, SMALL), 1.3 + F.wet)},
    {k: 'flick', t: 'Flicks a raindrop off its ear', T: 2.2, from: ['jackrabbit', 'coyote', 'moose', ...FUR],
        when: F => if_(F.rain, .8 + .7*F.wet)},
    {k: 'gust', t: 'A gust, and everyone leans into it', T: 2.8, from: null, when: F => if_(F.wind, .8 + F.blow)},
    {k: 'blown', t: 'The wind carries it back, and it works its way forward again', T: 3.2, from: FLY, when: F => if_(F.wind && can(F,
        FLY), 1 + F.blow)},
    {k: 'pant', t: 'Pants in the heat', T: 2.8, from: ['coyote', ...PANT], when: F => if_(F.hotday && !F.rain, .8 + .9*F.hot)},
    {k: 'drink', t: 'Stops to drink', T: 4.2, stop: 1.3, stand: 1, from: ['moose', 'heron', 'coyote', 'lion', ...NOSES, ...FOWL],
        when: F => if_(river(F) && !F.rain && F.T > 50 && !F.night, .9 + .6*F.hot)},
    {k: 'dust', t: 'Takes a dust bath', T: 4.2, stop: 1.3, stand: 1, from: DUSTY, when: F => if_(F.desert && F.hotday && !F.rain &&
        !F.night && can(F, DUSTY), 1.5)},
    {k: 'breath', t: 'A long breath hangs in the cold', T: 2.8, from: ['moose', 'bear', ...FUR, ...FOWL],
        when: F => if_(F.chilly, .9 + F.cold)},
    {k: 'stamp', t: 'Stamps the snow off a foot', T: 3.8, stop: 1.1, stand: 1, from: ['moose', 'bighorn', ...FUR],
        when: F => if_(F.snow, 1.9)},
    {k: 'howl', t: 'Lifts its head and howls', T: 4, stop: 1.2, from: ['coyote'], when: F => if_((F.dusk || F.night) && !F.rain &&
        can(F, ['coyote']), 1.9)},
    {k: 'listen', t: 'Turns an ear to the dark', T: 2.4, from: ['jackrabbit', 'coyote', ...FUR], when: F => if_(F.dusk || F.night,
        F.night ? 1 : .8)},
    {k: 'eyes', t: 'Its eyes catch the light', T: 2.6, from: ['coyote', 'lion', 'ringtail', 'bear'], when: F => if_(F.night, 1.5)},
    {k: 'stretch', t: 'Stretches as the day begins', T: 4.2, stop: 1.35, stand: 1, from: BOW, when: F => if_(F.begin && (F.dawn ||
        F.early) && !F.rain, F.dawn ? 1.9 : 1.3)},
    {k: 'forage', t: 'Finds something to eat', T: 3.8, stop: 1.1, from: ['moose', 'quail', 'bighorn', ...NOSES, ...FOWL],
        when: F => if_(F.lunch && !F.rain, 1.2)},
    {k: 'summit', t: 'Everyone looks out from the top', T: 2.8, from: null, when: F => if_(F.atTop, F.summit ? 2 : 1.4)},
    {k: 'greet', t: 'Comes up to say hello', T: 3, from: null, when: F => if_(F.first.length && F.f < .6, F.begin ? 2 : 1.3)},
    {k: 'sniff', t: 'Sniffs at a trail it knows', T: 2.8, from: NOSES, when: F => if_(F.again, F.begin ? 1.5 : 1.1)},
    {k: 'alone', t: 'Stops to listen, one foot in the air', T: 4, stop: 1.3, from: ['bear'], when: F => if_(F.solo, .85)},
    {k: 'climb', t: 'Stops for breath on the climb', T: 4, stop: 1.2, from: ['bear', ...PANT], when: F => if_(F.climbing && F.tired > .22,
        .8 + F.tired)},
    {k: 'newyear', t: 'The Great Bear comes out over the walkers', T: 3.1, when: () => 0}];
/* the film names a friend; the moment goes to that friend if their animal does such a thing, and otherwise to the one
   here who does it best */
const GK = Object.fromEntries(GAGS.map(g => [g.k, g])),
    cast_ = (G, M) => {
        const g = GK[G.k] || {}, L = g.from, ok = a => a.p.arr >= 1 && !a.p.dep;
        let w = G.who;
        if (L && !L.includes(M[w].K)) {
            w = -1;
            for (const k of L) {w = M.findIndex(a => a.K === k && ok(a)); if (w >= 0) break;}
        }
        if (G.k === 'greet' && w === 0) w = M.length > 1 ? M.length - 1 : -1;
        if (w < 0) return null;
        return {...G, who: w, stop: g.stop || 0, stand: g.stand || 0};
    };
const DIP = {moose: 1.02, bighorn: .98, coyote: .86, lion: .74, bear: .62, jackrabbit: .52, ringtail: .40, beaver: .30, tortoise: .22},
    HD = {moose: -.34, bighorn: -.20, coyote: -.05, lion: -.02};
const act = (G, a, i, S) => {
    const P = a.P,
        k = G.k,
        t = G.t,
        T = G.T,
        w = G.who,
        mine = i === w,
        q = a.Z.rig,
        m = a.Z.d.mid ? 1 : 0,
        e = bump(0, .22, .74, 1, clamp((t - (mine ? 0 : .10*abs(i - w)))/(T - .3))),
        pulse = (c, d) => max(0, 1 - ((t - c)/d)**2);
    /* a stop: the ground carries it back a little, everyone behind waits too, then they step out and are where they were
       */
    let st = 0;
    if (G.stop) {
        const s = G.s;
        st = bump(.14, .42, .30 + s, .66 + s, t);
        if (i >= w) a.lag += t < .25 ? S.V*t*t/.5 : t < .25 + s ? S.V*(.125 + t - .25) : S.V*(.125 + s)*(1 - ez((t - .25 - s)/(T -
            .25 - s)));
        if (mine && G.stand) a.wk *= 1 - st;
    }
    /* nose to the ground, for each build of neck */
    const down = (v, bow = 0) => {
        if (q === 'quad') {
            const d_ = DIP[a.K] || .5;
            P.pitch += bow*(d_ > .7 ? .17 : d_ > .5 ? .13 : .05);
            P.low += bow*(d_ > .7 ? 9 : d_ > .5 ? 6 : 2);
            P.neck -= bow*.16;
            P.reach += bow*(d_ > .7 ? 7 : 3);
            P.neck -= (DIP[a.K] || .5)*v;
            P.head += (HD[a.K] || .10)*v;
            P.low += (DIP[a.K] > .7 ? 3.5 : 1.8)*v;
            P.pitch += (DIP[a.K] > .7 ? .07 : .03)*v;
        } else if (q === 'bird') {
            P.hx += (m ? 15 : 4)*v;
            P.hy += (m ? 46 : 9)*v;
            P.head += (m ? .62 : .5)*v;
            P.pitch += (m ? .10 : .30)*v;
        } else {P.low += 8*v; P.pitch += .1*v;}
    },
        up = v => {
            P.neck += v;
            P.head -= v*.5;
            if (q !== 'quad') {P.hy -= (m ? 9 : 4.5)*v; P.head -= .4*v;}
        };
    if (k === 'summit' || k === 'newyear') {
        const h = k === 'newyear' ? bump(0, .2, .8, 1, clamp((t - .1*i)/(T - .6))) : e;
        P.neck += .30*h;
        P.head -= .12*h;
        P.ear -= .1*h;
        P.hy -= 1.6*h;
        if (q !== 'quad') P.head -= .24*h;
        return;
    }
    if (k === 'gust') {
        P.ear += .35*e;
        P.earf += .35*e;
        P.neck -= .12*e;
        P.crest -= .3*e;
        P.tail -= .12*e;
        P.pitch += .035*e;
        P.low += 1.1*e;
        P.hy += 1.6*e;
        P.toss += .7*e;
        if (q === 'flyer') a.lag += 7*a.u*e;
        return;
    }
    if (k === 'greet' && i === w - 1) { /* the one in front turns to see who has come */
        if (PALE.includes(a.K)) {
            const u = bump(.10, .32, .70, .94, clamp(t/T)), v = cos(PI*u);
            P.face = (v < 0 ? -1 : 1)*max(.46, abs(v));
            P.neck += .10*u;
        } else {
            P.ear += .5*e;
            P.neck += .10*e;
            P.head -= .05*e;
            P.hy -= 2*e;
        }
        return;
    }
    if (!mine) return;
    if (k === 'shake') {
        const v = sin(PI*clamp(t/T))**1.2, z = v*sin(t*42);
        P.pitch += .022*z;
        P.neck += .055*z;
        P.head -= .07*z;
        P.ear += .35*z;
        P.earf -= .35*z;
        P.tail += .16*sin(t*42 - 1.4)*v;
        P.hx += 1.1*z;
        P.crest += .3*z;
        P.puff += .7*v;
        a.fling = v;
    } else if (k === 'leaf') {
        a.leaf = bump(.02, .2, .82, .99, clamp(t/T));
        P.hy += 1.5*a.leaf;
        P.head -= .10*a.leaf;
    } else if (k === 'flick') {
        const z = pulse(.55, .2) + pulse(1.05, .2);
        P.ear += .75*z;
        P.earf += .5*pulse(1.15, .2);
        P.head += .10*sin(t*16)*bump(.1, .25, .55, .7, t/T);
        a.fling = .5*z;
    } else if (k === 'blown') {
        const b = bump(.02, .26, .36, 1, clamp(t/T));
        a.lag += 26*a.u*b*smooth(0, .2, 1 - t/T);
        P.pitch += .24*e - .42*bump(0, .10, .2, .34, t/T);
        P.toss += e;
        P.low -= 5*bump(0, .14, .24, .5, t/T);
    } else if (k === 'pant') {
        P.jaw += (q === 'quad' ? .16 : .20)*e + .06*sin(t*11)*e;
        P.neck -= .07*e;
        P.head -= .06*e;
        P.ear += .12*e;
        P.low += .35*sin(t*11)*e;
    } else if (k === 'drink') {down(st, st); a.sip = st;} else if (k === 'forage') {
        const p = st*(q === 'quad' ? 1 : .72 + .28*cos(t*7.5));
        down(p, q === 'quad' ? p : 0);
        P.jaw += .05*st*(1 + sin(t*9));
    } else if (k === 'dust') {
        P.low += (q === 'quad' ? 6 : 4.2)*st;
        P.pitch += .05*sin(t*13)*st;
        P.head += .10*sin(t*13 + 1)*st;
        P.tail += .2*sin(t*13 + 2)*st;
        P.puff += .9*st;
        P.hy += 2*st;
        P.wing += .1*st;
        a.dust = st;
    } else if (k === 'breath') {up(.10*e); a.puff = 1;} else if (k === 'stamp') {
        P.stamp = pulse(.52, .17) + pulse(.94, .17);
        P.low -= .7*P.stamp;
        P.neck -= .10*st;
        P.head += .03*st;
        a.stamp = max(bump(.66, .72, .8, 1.1, t), bump(1.08, 1.14, 1.22, 1.5, t));
    } else if (k === 'howl') {
        const h = bump(.10, .30, .68, .92, clamp(t/T));
        P.neck += .44*h;
        P.head -= .74*h;
        P.ear += .55*h;
        P.earf += .55*h;
        P.jaw += .26*h + .02*sin(t*17)*h;
        P.tail -= .12*h;
        P.pitch -= .03*h;
    } else if (k === 'listen') {
        const f = bump(.05, .16, .62, .78, clamp(t/T)), g = bump(.22, .32, .7, .86, clamp(t/T));
        P.ear += .62*f;
        P.earf -= .30*g;
        P.neck += .10*f;
    } else if (k === 'eyes') {
        up(.12*e);
        P.ear -= .12*e;
        a.shine = 1 + .9*e;
    } else if (k === 'stretch') {
        P.pitch += .21*st;
        P.low += 3.4*st;
        P.reach += 10*st;
        P.neck += .24*st;
        P.head -= .16*st;
        P.tail += .5*st;
        P.ear += .35*st;
        P.earf += .35*st;
        P.jaw += .22*bump(.30, .5, .7, .95, st*clamp(t/1.1));
    } else if (k === 'greet') {
        a.lag -= min(13*a.u, G.near || 0)*e;
        up(.08*e);
        P.head += .03*sin(t*8)*e;
        P.ear -= .1*e;
        P.tail += .22*sin(t*9)*e*(a.K === 'coyote' ? 1 : .3);
        if (q === 'bird') P.hx += 3*e;
    } else if (k === 'sniff') {
        down(.96*e);
        P.head += .045*sin(t*8)*e;
        P.neck += .03*sin(t*3.1)*e;
    } else if (k === 'alone') {
        P.stamp = .62*st;
        P.neck += .16*e;
        P.head -= .05*e;
        P.ear += .5*bump(.18, .28, .6, .74, t/T);
        P.earf -= .2*bump(.3, .4, .66, .8, t/T);
    } else if (k === 'climb') {
        P.neck -= .16*st;
        P.head += .05*st;
        P.jaw += .17*st + .03*sin(t*7)*st;
        P.low += .7*sin(t*5.2)*st;
        P.ear += .3*st;
    }
};

/* ---- what can be read off an animal's own outline: where a load would sit, where rain would run off, how much air it
   needs ---- */
/* how far each tail may be tucked before it would drag */
const TUCK = {ringtail: .35, lion: .28, beaver: 0, tortoise: 0, moose: .6, bighorn: .5, jackrabbit: .6};
const AN = {},
    anat = K => {
        if (AN[K]) return AN[K];
        const Z = ZOO[K],
            d = Z.d,
            fly = Z.rig === 'flyer',
            box = P => {
                let a = 1e9, b = -1e9, c = 1e9, e = -1e9;
                for (const p of P) {
                    a = min(a, p[0]);
                    b = max(b, p[0]);
                    c = min(c, p[1]);
                    e = max(e, p[1]);
                }
                return (b - a)*(e - c);
            },
            body = Z.parts.filter(Q => !Q.own && !Q.n && (Q.R || 9) >= 5 && Q.on.some(b => b[0] === 'body' || b[0] === 'pelvis')).sort((a,
                b) => box(b.P) - box(a.P)),
            OL = (fly ? body : body.slice(0, 1)).map(Q => curve(Q.P)),
            edge = x => {
                let a = 1e9, b = -1e9;
                for (const O of OL) for (let i = 0; i < O.length; i++) {
                    const p = O[i], q = O[(i + 1) % O.length];
                    if ((p[0] - x)*(q[0] - x) <= 0 && p[0] !== q[0]) {
                        const y = lerp(p[1], q[1], (x - p[0])/(q[0] - p[0]));
                        a = min(a, y);
                        b = max(b, y);
                    }
                }
                return [a, b];
            },
            quad = Z.rig === 'quad',
            x = (quad ? lerp(d.hip[0], d.sho[0], .50) : d.hip[0] - (fly ? 0 : 3)) + (({moose: -5, heron: -3, tortoise: 6, beaver: 3})[K] ||
                0),
            [t, b] = edge(x),
            t1 = edge(x - 5)[0],
            t2 = edge(x + 5)[0],
            own = Z.parts.find(q => q.own),
            c = own.P.reduce((s, p) => [s[0] + p[0]/own.P.length, s[1] + p[1]/own.P.length], [0, 0]),
            band_ = quad && K !== 'tortoise',
            bn = own.on[own.on.length > 2 ? (quad ? 2 : 1) : 0][0],
            drip = (quad ? [.12, .5, .86].map(u => lerp(d.hip[0] + 2, d.sho[0] - 2, u)) : [d.hip[0] - 5, d.hip[0] + 4]).map(x => [x,
                edge(x)[1] - .6]);
        return AN[K] = {edge, x, top: t, bot: b, ang: fly ? 0 : Math.atan2(t2 - t1, 10), deep: b - t, q: fly ? .60 : clamp((b - t)/32,
            .52, 1.04)*(({tortoise: .70, beaver: .86})[K] || 1), drip, roll: !quad || K === 'tortoise' || K === 'ringtail', lamp: band_ ?
            [(own.P[2][0] + own.P[3][0])/2, -(own.P[2][1] + own.P[3][1])/2, 'neck'] : [c[0], -c[1], bn], hung: band_, nose: d.nose ||
            (K === 'hummingbird' ? [30, -74.4] : null)};
    };
/* ---- what the weather puts on them. one pattern, cut to fit each back: a waxed cape for rain or a hard wind, hem at
   mid belly, buckled across the chest with a strap in the friend's own color, and for a dry cold day a short wool blanket
   with one stripe of it. both are cut on the animal's own plate and hung on its own bones, so they bend as its back does,
   and the hem is a loose bone of its own that the wind can lift. a frog wants the rain and an insect has no back to lay one
   on, so they go without ---- */
const CAPED = k => k.shell !== 'none', WOOLY = k => k.warm === 'puffy' && k.shell === 'none';
const BARE = ['frog', 'dragonfly', 'bee', 'hummingbird'];
for (const K in ZOO) {
    const Z = ZOO[K];
    if (Z.rigid || BARE.includes(K)) continue;
    const H = anat(K),
        d = Z.d,
        s = Z.s,
        quad = Z.rig === 'quad',
        tor = K === 'tortoise',
        nk = d.neck[0],
        L0 = quad ? d.sho[0] - d.hip[0] : 0,
        on = Z.parts.filter(Q => !Q.own && !Q.n && Q.on.some(b => b[0] === 'pelvis' || b[0] === 'body')).sort((a, b) => b.on.length -
            a.on.length)[0].on,
        seg = tor ? [['body']] : on.filter(b => b[0] === 'pelvis' || b[0] === 'chest' || b[0] === 'body'),
        r0 = seg[0][1];
    const cut = (a, b, fr, front) => {
        const top = [], hem = [], up = 1.2/s, at = x => {const [t, q] = H.edge(x); return [-t, -q];}, ref = [];
        for (let i = 0; i <= 8; i++) {const x = lerp(a, b, i/8); ref.push([x, ...at(x)]);}
        const mean = ref.map((r, i) => {
            let t = 0, q = 0, n = 0;
            for (let j = max(0, i - 3); j <= min(8, i + 3); j++) {
                t += ref[j][1];
                q += ref[j][2];
                n++;
            }
            return lerp(t/n, q/n, fr);
        });
        ref.forEach((r, i) => top.push([r[0], r[1] + up]));
        top[0].push(1);
        top[8].push(1);
        for (let i = 8; i >= 0; i--) hem.push([ref[i][0] + (i === 8 ? front : i === 0 ? -.8/s : 0), mean[i] + (i % 2 ? -.8 : .5)/s,
            ...(i === 8 || i === 0 ? [1] : [])]);
        return {P: [...top, [b + front*.9, lerp(top[8][1], mean[8], .5)], ...hem, [a - 1.4/s, lerp(top[0][1],
            mean[0], .5)]], top, mean, ref};
    };
    const a = tor ? -24 : quad ? d.hip[0] - L0*.12 : lerp(r0, nk, .20),
        b = tor ? 20 : quad ? nk - 2.2/s : nk - 1/s,
        fr = tor ? .52 : quad ? .64 : .60,
        C = cut(a, b, fr, tor ? 0 : 1.6/s),
        W = cut(lerp(a, b, .10), lerp(a, b, .86), tor ? .36 : .40, 0),
        hx = (q, i) => [lerp(q.ref[0][0], q.ref[8][0], i), lerp(q.top[0][1], q.top[8][1], i)],
        hang = q => [...seg, ['hem', q.ref[0][0], q.mean[0], q.ref[8][0], q.mean[8]]],
        yc = lerp(C.top[8][1], C.mean[8], tor ? .62 : .78),
        dn = tor ? 0 : quad ? -.80 : -.45;
    let xc = b, ye = yc;
    for (let i = 0; i < 60; i++) {
        const x = xc + .5, y = ye + .5*dn, [t, q] = H.edge(x);
        if (!(-t >= y && -q <= y) || x > b + 17/s) break;
        xc = x;
        ye = y;
    }
    const th = 1.7/s;
    Z.hem = [b, -C.mean[8]];
    Z.hemDrip = [.16, .5, .84].map(u => {const i = Math.round(u*8); return [C.ref[i][0], -C.mean[i] + .6/s];});
    Z.parts.push({n: 'cape', cloth: 1, on: hang(C), P: C.P, R: 7/s*1.2, tone: .05, hair: 0, fuzz: 0, fur: 0, edge: 1.75, flow: [[a,
        C.mean[0], 258], [(a + b)/2, C.mean[4], 270], [b, C.mean[8], 280]], marks: [[(a + b)/2, C.mean[4] + 1/s,
            (b - a)*.62, 3.4/s, .30], [a, lerp(C.top[0][1], C.mean[0], .5), 3/s, 12/s, .36]], X(E) {
                for (const [u, v] of quad ? [[.2, .16], [.42, .40], [.66, .68], [.86, .90]] : [[.3, .24],
                    [.66, .68]]) {
                        const i = u*8 | 0, j = Math.round(v*8);
                        E.line([[C.ref[i][0], lerp(C.top[i][1], C.mean[i], .24)], [lerp(C.ref[i][0], C.ref[j][0],
                            .6), lerp(C.top[i][1], C.mean[i], .62)], [C.ref[j][0], C.mean[j] + .6/s]], .45, 1.5);
                    }
                E.line(C.ref.map((r, i) => [r[0], C.mean[i] + 2.7/s]), .75, .75);
                E.line([[b - 3.4/s, C.top[8][1] - .8/s], [b - 2.4/s, lerp(C.top[8][1], C.mean[8], .5)],
                    [b - 2/s, C.mean[8] + 2/s]], .75, .6);
                E.dark([[b - 3/s, yc + 2/s, 1], [b + 1/s, yc + 2/s, 1], [b + 1/s, yc - 2/s, 1], [b - 3/s, yc - 2/s, 1]]);
                E.pale([[b - 2/s, yc + 1/s, 1], [b, yc + 1/s, 1], [b, yc - 1/s, 1], [b - 2/s, yc - 1/s, 1]]);
            }},
        {n: 'clasp', own: 1, tone: .18, R: 2, hair: 0, fuzz: 0, edge: .9, fine: .7, on: seg, flow: [[b, yc, 180]],
            P: [[b - .4/s, yc + th, 1], [lerp(b, xc, .5) + .5/s, lerp(yc, ye, .5) + th], [xc + .6/s, ye + th*.8, 1],
                [xc - .3/s, ye - th*.9, 1], [lerp(b, xc, .5) - .5/s, lerp(yc, ye, .5) - th], [b - .4/s, yc - th, 1]]},
        {n: 'wool', cloth: 1, on: hang(W), P: W.P, R: 6/s, tone: .22, hair: 0, fuzz: .5, fur: .5, edge: 1.5, dash: 5, flow: [[a, 0,
            180], [b, 0, 180]], X(E) {
                for (let i = 0; i < 8; i++) {
                    const u = (i + .5)/8, j = u*8 | 0, x = lerp(W.ref[0][0], W.ref[8][0], u), y = W.mean[j];
                    E.line([[x, y + 1.6/s], [x - .3/s, y], [x - .2/s, y - 2.6/s]], 1.1, .6);
                }
            }},
        {n: 'stripe', own: 1, tone: .2, R: 2, hair: 0, fuzz: 0, edge: .6, fine: .7, on: hang(W), flow: [[a, 0, 180]],
            P: [...W.ref.map((r, i) => [r[0] + (i ? i === 8 ? -.3/s : 0 : .3/s), W.mean[i] + 7.4/s, ...(i % 8 ? [] : [1])]),
                ...W.ref.map((r, i) => [r[0] + (i ? i === 8 ? -.3/s : 0 : .3/s), W.mean[i] + 4/s, ...(i % 8 ? [] : [1])]).reverse()]});
}
/* the shape of the air it needs: how far it reaches ahead and behind, height by height. two animals whose outlines
   interlock may stand closer than two that do not, so a bee can ride over a tortoise */
const BD = 8,
    NB = 24,
    PF = {},
    prof = K => {
        if (PF[K]) return PF[K];
        const Z = ZOO[K],
            f = new Float32Array(NB).fill(-1e3),
            b = new Float32Array(NB).fill(-1e3),
            up = Z.rig === 'flyer' ? Z.d.up || 0 : 0,
            step = (Z.d.L || 50)*(Z.d.duty || .6)*.42;
        for (const Q of Z.parts) {
            if (Q.n) continue;
            const w = /^w(\d)/.exec(Q.on[0][0]), W = w && Z.d.wings && Z.d.wings[+w[1]];
            let O = curve(Q.P);
            if (W && W.a0) O = O.map(p => {
                const r = rot([p[0] - W.at[0], p[1] - W.at[1]], W.a0);
                return [r[0] + W.at[0], r[1] + W.at[1]];
            });
            for (const p of O) {
                const y = (-p[1] + up)*Z.s, j = clamp(Math.floor(y/BD), 0, NB - 1), g = y < 14 && !up ? step : 0;
                f[j] = max(f[j], (p[0] + g*.7)*Z.s);
                b[j] = max(b[j], (-p[0] + g*.7)*Z.s);
            }
        }
        return PF[K] = {f, b};
    };
const PR2 = {},
    apart = (A, B) => {
        const k = A + B;
        if (PR2[k] != null) return PR2[k];
        const a = prof(A).b, b = prof(B).f;
        let d = -1e3;
        for (let i = 0; i < NB; i++) for (let j = max(0, i - 1); j <= min(NB - 1, i + 1); j++) d = max(d, a[i] + b[j]);
        const wide = (ZOO[A].w[1]*ZOO[A].s + ZOO[B].w[0]*ZOO[B].s);
        return PR2[k] = min(wide, max(d + 9, wide*.40));
    };

/* Ursa Major, laid on the bear it belongs to: the Dipper is its back and tail */
const STARS = [[-86, 50], [-68, 60], [-51, 62], [-33, 57], [-8, 60], [-7, 40], [-28, 38], [30, 58],
    [62, 50], [18, 34], [17, 8], [27, 4], [-23, 22], [-22, 5], [-33, 4]],
    JOIN_S = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3], [4, 7], [7, 8], [7, 9], [5, 9],
        [9, 10], [9, 11], [6, 12], [12, 13], [12, 14]];
const still0 = () => ({pitch: 0, low: 0, neck: 0, head: 0, ear: 0, earf: 0, tail: 0, jaw: 0, hx: 0, hy: 0, crest: 0, wing: 0, face: 1,
    puff: 0, nod: 1, lift: 1, reach: 0, stamp: 0, toss: 0});
/* soft round things, drawn once: the light of a lantern, and a breath cut as an engraver cuts smoke */
let SP_ = null;
const soft = () => {
    if (SP_) return SP_;
    const mk_ = (w, h, f) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        f(c.getContext('2d'));
        return c;
    },
        glow = mk_(128, 128, x => {
            const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
            g.addColorStop(0, 'rgba(255,214,140,.95)');
            g.addColorStop(.18, 'rgba(255,196,112,.52)');
            g.addColorStop(.5, 'rgba(255,170,84,.15)');
            g.addColorStop(1, 'rgba(255,160,70,0)');
            x.fillStyle = g;
            x.fillRect(0, 0, 128, 128);
        }),
        breath = mk_(120, 64, x => {
            for (const [a, b, r, o] of [[24, 34, 20, .72], [50, 31, 27, .80], [80, 29, 25, .56], [102, 25, 17, .30]]) {
                const g = x.createRadialGradient(a, b, 0, a, b, r);
                g.addColorStop(0, `rgba(252,248,238,${o})`);
                g.addColorStop(1, 'rgba(252,248,238,0)');
                x.fillStyle = g;
                x.fillRect(0, 0, 120, 64);
            }
            x.lineCap = 'round';
            for (const [o, w, ...p] of [[.30, 2.2, 4, 38, 28, 24, 52, 38, 78, 20], [.24, 2, 16, 46, 42, 36, 64, 50, 100, 30],
                [.18, 1.8, 44, 24, 62, 8, 84, 22, 112, 10]]) {
                    x.strokeStyle = `rgba(70,60,50,${o})`;
                    x.lineWidth = w;
                    x.beginPath();
                    x.moveTo(p[0], p[1]);
                    x.bezierCurveTo(...p.slice(2));
                    x.stroke();
                }
        });
    return SP_ = {glow, breath};
};
/* how far a friend's animal stands above the trail, as a share of S.h, with a little air over it: a name set at this
   height rides just over that animal's own head */
const topOf = p => {
    const K = kindOf(p.id), Z = ZOO[K], kt = p.kit, big = lerp(kt.a.pack === 'big' ? 1 : 0, kt.b.pack === 'big' ? 1 : 0, kt.u);
    let t = Z.top + (Z.rig === 'flyer' ? Z.d.up || 0 : 0);
    if (big && Z.rig !== 'flyer') {const A = anat(K); t = lerp(t, max(t, -A.top + 14*A.q), big);}
    return t*Z.s/100 + .09;
};
function make({people}) {
    const crowd = [...Object.values(people).sort((a, b) => b.n - a.n).map(p => kindOf(p.id)), 'kit', 'kits'];
    let nt = null, lastF = null, hPrev = 0, calm = 0, queued = 0, damp = 0, fresh = 0;
    const OFF = new Float32Array(64), IT = [], ROW = new Float32Array(6), FLAT = {strap: 1, mug: 1, satchel: 1}; /* these lie inside the body's own outline, so they need no light around them */
    return {
        /* cuts the plates of these friends in idle moments, S.h*S.D tall, and says when they are done, so that nobody is
           waited for on the trail */
        async ready(ids, tall) {
            if (!await pressed()) throw Error('no second canvas to print from');
            const q = qOf(tall/100), keys = [...new Set(ids.map(kindOf)), 'kit', 'kits'].map(K => K + '|' + q);
            for (const k of keys) soon(k.split('|')[0], tall/100);
            return new Promise(done => {
                const look = () => keys.some(k => TODO.has(k)) ? setTimeout(look, 40) : done();
                look();
            });
        },
        draw(c, S) {
            const pr = press();
            if (!pr) return;
            const {gl, U, cv} = pr, k = S.h/100, D = S.D, t = S.t, L = S.party, walk = S.walk, n_ = q => S.N[q],
                dt = S.dt;
            let G = S.gag;
            calm = abs(S.h - hPrev) < .15 ? calm + 1 : 0;
            hPrev = S.h;
            const q0 = qOf(k*D);
            if (calm > 20 && queued !== q0) {queued = q0; for (const K of crowd) soon(K, k*D);} /* the whole company is cut ahead of time, one plate per idle moment */
            /* under an open night sky it prints from the other plate. over a photograph, however late the hour, it stays
               a field guide. it changes over in under a second, and at once if the viewer jumps */
            const want = S.night*(1 - .62*S.onPhoto) > .5 ? 1 : 0, ft = S.film, cutTo = nt == null || abs(ft - lastF) > .4;
            if (cutTo) nt = want; else nt = clamp(nt + Math.sign(want - nt)*dt/.8);
            lastF = ft;
            const N = nt;
            /* a coat does not dry the moment the rain stops, and a fresh morning wears off slowly */
            {
                const F = S.F, w = max(n_('wet'), F.wasRain && !S.year ? .28 : 0), f = F.early && F.begin && !S.year ? 1 - n_('wet') :
                    0;
                damp = cutTo ? w : damp + clamp(w - damp, -dt*.4, dt*1.4);
                fresh = cutTo ? f : fresh + clamp(f - fresh, -dt*.7, dt*.7);
            }
            const blow = n_('blow'),
                hot = n_('hot'),
                cold = n_('cold'),
                dark = n_('dark'),
                snowy_ = n_('snowy'),
                tired = n_('tired');
            /* everyone takes the room their own body needs */
            const M = L.map((p, i) => {
                const K = kindOf(p.id), Z = ZOO[K];
                return {p, i, K, Z, lag: 0, u: k*Z.s, F: Z.w[0]*k*Z.s, R: Z.w[1]*k*Z.s, g: p.me ? 1 : ez(p.arr*1.5)*(1 - ez(p.dep*1.5 -
                    .5)), wk: walk, fling: 0, leaf: 0, sip: 0, dust: 0, puff: 0, stamp: 0, shine: 0};
            }),
                n = M.length;
            /* when there is room they walk apart. when there is not, outlines are allowed to interlock, small ones
               beside tall ones and flyers over low backs, before anyone is made to overlap. a newcomer makes its own room
               as it appears, two who arrive together keep off each other from the first, and whoever leaves gives theirs
               back once they have faded */
            const lay_ = (c_, kk) => {
                let need = 0;
                for (let i = 0; i < n; i++) {
                    let d = 0;
                    for (let j = 0; j < i; j++) {
                        const a = M[j],
                            b = M[i],
                            wd = a.R + b.F,
                            q = OFF[j] + lerp(wd, apart(a.K, b.K)*kk, c_),
                            w = j ? max(a.g, 1 - smooth(0, .25, b.g - a.g)) : 1;
                        d = lerp(d, max(d, q), w);
                    }
                    OFF[i] = d;
                    if (M[i].g > 0) need = max(need, (d + M[i].R)*min(1, M[i].g*4));
                }
                return need;
            };
            if (n > 1) {
                const room = S.x0 - 10*k,
                    a0 = lay_(0, k),
                    a1 = a0 > room ? lay_(1, k) : a0,
                    c_ = a0 > room ? clamp((a0 - room)/max(1, a0 - a1)) : 0,
                    nd = c_ > 0 ? lay_(c_, k) : a0,
                    f = min(1.07, room/max(1, nd));
                for (let i = 0; i < n; i++) M[i].p.x = M[i].x = S.x0 - OFF[i]*f;
            } else for (const a of M) a.x = a.p.x;
            if (G) G = G.k === 'newyear' ? G : cast_(G, M);
            if (G && G.stop) G.s = clamp((M[n - 1].x - M[n - 1].R*.8 + 14*k)/max(1, S.V) - .125, .28, min(G.stop,
                (G.T - .25)*.36));
            if (G && G.k === 'greet') G.near = max(0, M[G.who - 1].x - M[G.who].x - M[G.who - 1].R*.72 - M[G.who].F*.86);
            let y0 = 1e9, y1 = -1e9, x0 = 1e9, x1 = -1e9;
            IT.length = 0;
            for (const a of M) {
                const p = a.p, seed = hash(p.seed), tt = t + seed*20, P = a.P = still0(), q = a.Z.rig, mid = a.Z.d.mid ? 2.6 : 1;
                P.neck = .012*sin(tt*.8);
                P.head = .02*sin(tt*.63 + 1);
                P.ear = .05*sin(tt*.7);
                P.earf = .05*sin(tt*.6 + 2);
                P.tail = .05*sin(tt*.5);
                /* now and then an ear flicks at a fly */
                const fl = fr(tt/8.7);
                if (fl < .03) P.ear += .34*sin(PI*fl/.03);
                /* THE DAY, IN HOW IT CARRIES ITSELF. all of it comes and goes as smoothly as the weather did */
                const back = min(.92, .50*damp + .80*blow + .18*tired), tk = TUCK[a.K] ?? 1;
                P.neck += -.12*damp - .10*blow - .07*hot - .06*cold - .05*dark - .15*tired + .06*fresh;
                P.head += .05*damp + .03*blow + .03*dark + .04*tired - .03*hot - .03*fresh;
                P.ear += back - .10*hot - .05*fresh;
                P.earf += back - .20*hot;
                P.tail += tk*(-.12*damp - .16*blow - .34*cold - .08*tired + .10*fresh);
                P.low += .5*blow + .5*cold + .9*tired;
                P.pitch += (q === 'quad' ? .012 : .05)*blow;
                P.hy += mid*(2.2*damp + 1.8*blow + 2.6*cold + 1.6*tired + .7*dark - 1.2*fresh);
                P.hx += mid*(-1.3*cold - .6*damp) + 1.2*blow;
                P.crest -= .45*damp + .40*blow - .08*fresh;
                P.puff += WARM.has(a.K) ? cold : 0;
                P.nod = 1 + .9*tired + .25*fresh - .3*hot;
                P.lift = 1 - .28*tired + .12*fresh + .18*snowy_;
                P.jaw += (q === 'quad' ? .24 : .20)*smooth(.30, .85, hot) + .03*sin(tt*8)*smooth(.5, .9, hot);
                if (q === 'flyer') {
                    P.toss += .8*blow + .25*damp;
                    P.pitch += .06*blow;
                    P.low += 5*damp + 2*tired;
                    a.lag += a.u*blow*(4.5*sin(tt*.83) + 2.5*sin(tt*1.9));
                }
                if (G) act(G, a, a.i, S);
                a.X = a.x - a.lag;
                const pos = S.X + (a.X - S.x0), g0 = a.g0 = S.gy(a.X);
                a.ph = seed*7 + pos/a.u/a.Z.L;
                const A = {t: tt, wk: a.wk, ph: a.ph, G: x => (S.gy(a.X + x*a.u) - g0)/a.u}, B = a.B = RIG[q](a.Z, A, P);
                B._ = B.body;
                a.rev = min(clamp(p.arr*1.02), 1 - clamp(p.dep));
                a.tt = tt;
                a.seed = seed;
                pack(a, p.kit, damp, blow);
                const tall = max(a.Z.top, a.high || 0);
                y0 = min(y0, g0 - tall*a.u - 26*k, S.gy(a.X + a.F) - tall*a.u);
                y1 = max(y1, g0 + 30*k, S.gy(a.X - a.R) + 24*k);
                x0 = min(x0, a.X - a.R*1.35 - 14*k);
                x1 = max(x1, a.X + a.F*1.35 + 14*k);
            }
            x0 = Math.floor(max(-10, x0));
            x1 = Math.ceil(min(S.W + 10, x1));
            y0 = Math.floor(max(-10, y0));
            y1 = Math.ceil(min(S.H + 10, y1));
            const pw = Math.ceil((x1 - x0)*D), ph = Math.ceil((y1 - y0)*D);
            if (pw < 2 || ph < 2) return;
            for (const a of M) a.pl = have(a.K, k*D, calm > 20);
            let KL = null, KS = null;
            for (const I of IT) if (I.q*I.a.Z.s > .80) KL = KL || have('kit', k*D, calm > 20); else KS = KS || have('kits', k*D, calm > 20);
            if (cv.width < pw || cv.height < ph) {cv.width = max(cv.width, pw + 64); cv.height = max(cv.height, ph + 64);}
            const pap = mix('#f3e6c8', mix(S.light.low, '#fff6e2', .7), .16);
            gl.activeTexture(gl.TEXTURE0);
            gl.uniform3f(U.paper, pap[0]/255, pap[1]/255, pap[2]/255);
            gl.uniform3f(U.ink, .135, .098, .070);
            gl.uniform3f(U.npap, .070, .080, .098);
            gl.uniform3f(U.nink, .93, .875, .745);
            const gw = mix([250, 240, 215], [196, 190, 172], N);
            gl.uniform3f(U.glow, gw[0]/255, gw[1]/255, gw[2]/255);
            gl.uniform1f(U.N, N);
            gl.uniform1f(U.sky, 0);
            const frame = (a, b, q, r, w, h) => {
                gl.viewport(0, cv.height - h, w, h);
                gl.clearColor(0, 0, 0, 0);
                gl.clear(gl.COLOR_BUFFER_BIT);
                gl.uniform4f(U.V, 2/(q - a), -2/(r - b), -2*a/(q - a) - 1, 1 + 2*b/(r - b));
            },
                send = (pl, o) => gl.uniform3fv(U.Bo, o, 0, pl.names.length*6);
            c.save();
            c.globalAlpha = 1;
            c.globalCompositeOperation = 'source-over';
            gl.uniform4f(U.Q, 0, 0, 0, 0);
            gl.uniform4f(U.L, 0, 0, 1, 0);
            if (G && G.k === 'newyear') sky(c, S, G, pr, k, D, frame, send, M);
            const gs = G && G.k === 'gust' ? bump(0, .25, .7, 1, G.u) : 0;
            gl.uniform4f(U.Q, damp, snowy_, cold, min(1.35, smooth(.05, 1, blow)*1.0 + .45*gs));
            gl.uniform1f(U.tm, t % 600);
            frame(x0, y0, x1, y1, pw, ph);
            M.forEach((a, i) => a.bo = bones(BONES[i] || (BONES[i] = new Float32Array(192)), a.pl, a.B, a.X, a.g0, a.u));
            /* the lantern each one carries lights its own chest and the ground before it */
            const lit = a => a.lampV > .01 ? a.lampV*dark*a.rev*(.95 + .05*sin(a.tt*3.7)) : 0;
            let cur = null, rv = -1;
            const rev = v => {if (v !== rv) gl.uniform1f(U.rev, rv = v);},
                use = (pl, m) => {
                    if (cur === pl) return;
                    cur = pl;
                    gl.bindTexture(gl.TEXTURE_2D, pl.tex);
                    gl.bindVertexArray(pl.vao);
                    gl.uniform1f(U.pp, pl.pp);
                    if (m) gl.uniform1f(U.lod, Math.log2(max(1, 2.4*k*D*pl.ppd)));
                },
                items = (a, m) => {
                    for (let j = a.n0; j < a.n1; j++) {
                        const I = IT[j];
                        if (m && I.n in FLAT && a.Z.rig !== 'flyer') continue;
                        const pl = I.q*a.Z.s > .80 ? KL : KS, r = pl.rg[I.n], b = I.M, u = a.u, o = ROW;
                        use(pl, m);
                        rev(a.rev*I.v);
                        o[0] = b[0]*u;
                        o[1] = b[2]*u;
                        o[2] = a.X + b[4]*u;
                        o[3] = b[1]*u;
                        o[4] = b[3]*u;
                        o[5] = a.g0 + b[5]*u;
                        gl.uniform3fv(U.Bo, o);
                        gl.drawElements(gl.TRIANGLES, r[1], gl.UNSIGNED_SHORT, r[0]*2);
                    }
                },
                pass = (a, m) => {
                    use(a.pl, m);
                    send(a.pl, a.bo);
                    rev(a.rev);
                    if (!m) {
                        const o = mix(a.p.ink, '#3a2a1c', .12);
                        gl.uniform3f(U.own, o[0]/255, o[1]/255, o[2]/255);
                        if (dark > .01) {
                            const l = lit(a);
                            if (l > 0) gl.uniform4f(U.L, (a.LX - x0)*D, cv.height - (a.LY - y0)*D, 30*a.u/a.Z.s*D, l*.68); else gl.uniform4f(U.L,
                                0, 0, 1, 0);
                        }
                    }
                    gl.drawElements(gl.TRIANGLES, a.pl.n, gl.UNSIGNED_SHORT, 0);
                    if (!m) {
                        if (a.wool > .01) worn(a, a.wool, 'wool', 'stripe');
                        if (a.cape > .01) worn(a, a.cape, 'cape', 'clasp');
                    }
                    if (a.n1) items(a, m);
                },
                worn = (a, v, p, q) => {
                    const A = a.pl.rg[p], B = a.pl.rg[q];
                    rev(a.rev*v);
                    gl.drawElements(gl.TRIANGLES, A[1] + B[1], gl.UNSIGNED_SHORT, A[0]*2);
                };
            gl.uniform1f(U.ga, lerp(.50, .20, N));
            gl.blendEquation(gl.MAX);
            gl.blendFunc(gl.ONE, gl.ONE);
            gl.uniform1f(U.mode, 1);
            for (const a of M) pass(a, 1);
            cur = null;
            gl.uniform1f(U.mode, 0);
            gl.blendEquation(gl.FUNC_ADD);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            for (const a of M) pass(a, 0);
            c.fillStyle = 'rgb(26,20,14)';
            for (const a of M) {
                const fly = a.Z.rig === 'flyer',
                    w = (a.Z.w[0] + a.Z.w[1])*(fly ? .24 : .38)*a.u,
                    x = a.X + (a.Z.w[0] - a.Z.w[1])*.2*a.u,
                    sl = (S.gy(x + 6) - S.gy(x - 6))/12;
                c.globalAlpha = (fly ? .10 : .18)*a.rev;
                c.beginPath();
                c.ellipse(x, S.gy(x) + 1.2*k, w, 2.4*k, Math.atan(sl), 0, 7);
                c.fill();
            }
            if (dark > .02) light(c, S, M, k, dark, lit, 0);
            c.globalAlpha = 1;
            c.drawImage(cv, 0, 0, pw, ph, x0, y0, pw/D, ph/D);
            if (damp > .03 || cold > .08 || dark > .02 || G) air(c, S, M, k, {damp, cold, dark, snowy_, N, lit, G});
            c.restore();
        }};

    /* what it carries, hung on its own back and swinging with its own step. between two days the old load is un-cut line
       by line while the new one is cut, as they walk */
    function pack(a, kt, damp, blow) {
        a.n0 = IT.length;
        a.n1 = 0;
        a.lampV = 0;
        a.high = 0;
        a.cape = a.wool = 0;
        const A = kt.a,
            B = kt.b,
            u = kt.u,
            h = (x, y) => x === y ? (x ? 1 : 0) : lerp(x ? 1 : 0, y ? 1 : 0, u),
            H = anat(a.K),
            Z = a.Z,
            q = H.q,
            Bm = a.B.body,
            fly = Z.rig === 'flyer',
            big = h(A.pack === 'big', B.pack === 'big'),
            mug = h(A.mug, B.mug),
            lv = h(A.lamp, B.lamp),
            sat = h(A.camera, B.camera),
            sw = .055*sin(TAU_*2*a.ph + 1.2)*a.wk + .10*blow,
            put = (n, v, x, y, an, sx = q, sy = sx, b = Bm) => {
                const c_ = cos(an), s_ = sin(an);
                IT.push({a, n, v, q: sx, M: cat(b, [c_*sx, s_*sx, -s_*sy, c_*sy, x, y])});
            };
        if (Z.hem) {
            a.cape = h(CAPED(A), CAPED(B));
            a.wool = h(WOOLY(A), WOOLY(B));
            if (a.cape + a.wool > .01) {
                const [x, y] = Z.hem, z = 1/Z.s, g = .72 + .28*sin(a.tt*5.3) + .12*sin(a.tt*9.1);
                a.B.hem = cat(Bm, mk(x, y, x - (4.5*blow*g + .7*sin(TAU_*2*a.ph))*z, y - (3.2*blow*g + .5*sin(TAU_*2*a.ph + .8))*z,
                    .25*blow*g));
            }
        }
        if (fly) {
            const y = H.bot - 1;
            if (big > .01) put('bindle', big, H.x, y + 3, sw*2.2);
            if (mug > .01) put('mug', mug, H.x + 1, y + 3, sw*2.2, .62);
            if (sat > .01) {
                put('strap', sat, H.x, y, sw*2, q*.6, q*.5);
                put('satchel', sat, H.x, y, sw*2);
            }
        } else {
            if (big > .01) {
                const e = ez(big), y = H.top - q*.4*e;
                put('strap', big, H.x, H.top, 0, q*1.05, (H.deep + .6)/21.4);
                if (!H.roll) put('bag', big, H.x, y, H.ang + sw*.5);
                const r = H.roll ? .86 : 1;
                put('roll', big, H.x + .6*q, y - (H.roll ? .2 : 2.2)*q, H.ang + sw*.25, q*r);
                const tn = h(A.pack === 'big' && A.tent, B.pack === 'big' && B.tent);
                if (tn > .01 && !H.roll) put('roll', tn, H.x - .2*q, y + 12.6*q, H.ang + sw*.6, q*.80); /* a tent is lashed low across the load, never stacked on top */
                a.high = -H.top + 16*q;
                const cl = big*smooth(.03, .22, damp);
                if (cl > .01) put('cloth', cl, H.x + .4*q, y - (H.roll ? .5 : 2.6)*q, H.ang + sw*.4 + .05*blow, q*(H.roll ? .92 :
                    1.06));
            }
            if (sat > .01) {
                const s = max(q*1.3, .90/Z.s);
                put('strap', sat, H.x, H.top, H.ang, s*.8, s*.52);
                put('satchel', sat, H.x, H.top + s*.8, H.ang*.4 + sw, s);
            }
            const chin = H.hung && -H.lamp[1]*Z.s > 25; /* a throat too near the ground would drag it */
            if (mug > .01 && chin && lv < .99) { /* on its own cord under the chin, where it swings clear of the body. on a lamplit evening the lantern has
               that place and the mug rides at its side */
                const [x, y] = H.lamp, s = clamp((-y - 5)/19, .5, max(q*1.12, .92)), v = mug*(1 - lv);
                put('mug', v, x - .4, y + 4.6*s, sw*3.4, s, s, a.B.neck || Bm);
            }
            if (mug > .01 && (!chin || lv > .01)) {
                const mug_ = chin ? mug*lv : mug,
                    s = max(q*1.12, .98/Z.s),
                    y = H.top + H.deep*(Z.rig === 'bird' || a.K === 'tortoise' ? .40 : .58);
                put('strap', mug_, H.x + 1, H.top, 0, s*.5, (y - H.top - s*4)/21.4);
                put('mug', mug_, H.x + 1, y, sw*2.4, s);
            }
        }
        if (lv > .01) {
            a.lampV = lv;
            const [x, y, b] = H.lamp, bn = a.B[b] || a.B[b + '1'] || Bm;
            let g = [x, y];
            if (H.hung) {
                const s = max(.62, q*.92);
                put('lantern', lv, x - .6, y - 1, sw*2 - .0, s, s, bn);
                g = [x - .6, y + 7*s];
            }
            const s = ap(bn, ...g);
            a.LX = a.X + s[0]*a.u;
            a.LY = a.g0 + s[1]*a.u;
        }
        if (a.leaf > .01) {
            const s = (({frog: .80, bee: .92, dragonfly: 1.1, hummingbird: .9})[a.K] || .82)*(.86 + .14*a.leaf),
                tip = H.nose ? [H.nose[0] - (a.K === 'frog' ? 3 : 1.6), H.nose[1] + .4] : [H.x + 15, H.top + 2],
                bn = H.nose ? a.B.head || Bm : Bm,
                an = .12*(1 - a.leaf) + sw*.5 + .03*sin(a.tt*2.1);
            put('stem', a.leaf, ...tip, an, s, s, bn);
            put('leaf', a.leaf, ...tip, an, s, s, bn);
            a.high = max(a.high, -tip[1] + 34*s);
        }
        if (IT.length > a.n0) a.n1 = IT.length;
    }

    /* lantern light: a pool on the ground ahead, laid under the animal, and the flame itself, laid over it */
    function light(c, S, M, k, dark, lit, over) {
        const {glow} = soft(), k0 = k;
        c.globalCompositeOperation = 'screen';
        for (const a of M) {
            const l = lit(a);
            if (l <= .01) continue;
            const k = min(k0, a.u/a.Z.s);
            if (over) {
                const r = 17*k;
                c.globalAlpha = .80*l;
                c.drawImage(glow, a.LX - r, a.LY - r, 2*r, 2*r);
            } else {
                const x = a.LX + 7*k, w = 46*k, h = 11*k;
                c.globalAlpha = .60*l;
                c.drawImage(glow, x - w, S.gy(x) - h*.9, 2*w, 2*h);
                const r = 48*k;
                c.globalAlpha = .34*l;
                c.drawImage(glow, a.LX - r, a.LY - r, 2*r, 2*r);
            }
        }
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = 1;
    }

    /* the air about them: drips, breath, eyes in the dark, and the little that a moment stirs up */
    function air(c, S, M, k, {damp, cold, dark, snowy_, N, lit, G}) {
        const t = S.t, on = (a, b, p) => {
            const q = ap(a.B[b] || a.B.body, p[0], p[1]);
            return [a.X + q[0]*a.u, a.g0 + q[1]*a.u];
        };
        if (damp > .03) { /* rain runs off the belly. a drop swells, lets go, and is gone at the ground */
            c.beginPath();
            for (const a of M) {
                if (a.rev < .6) continue;
                const cp = a.cape > .5;
                (cp ? a.Z.hemDrip : anat(a.K).drip).forEach((p, j) => {
                    const h = hash(a.seed*31 + j*7.3), per = 1.05 + .9*h + (1 - damp)*1.3, q = fr(t/per + h)*per;
                    if (q > .72) return;
                    const [x, y] = on(a, cp ? 'hem' : 'body', p),
                        g = S.gy(x),
                        f = q < .34 ? 0 : ((q - .34)/.38)**2,
                        yy = lerp(y + 1.2*k, g - 1*k, f),
                        l = (q < .34 ? 1.6*q/.34 : 2.6 + 2.2*f)*k;
                    if (yy - y < 0) return;
                    const r = (q < .34 ? .9*q/.34 : .95)*k;
                    c.moveTo(x, yy - l*1.5);
                    c.quadraticCurveTo(x + r*.5, yy - r, x + r, yy);
                    c.arc(x, yy, r, 0, PI);
                    c.quadraticCurveTo(x - r*.5, yy - r, x, yy - l*1.5);
                });
            }
            c.globalAlpha = min(1, damp*2.4);
            c.strokeStyle = N > .5 ? 'rgba(10,14,20,.75)' : 'rgba(38,34,32,.75)';
            c.lineWidth = 1.3*k;
            c.stroke();
            c.fillStyle = N > .5 ? '#cfd8de' : '#f9f5ea';
            c.fill();
        }
        if (cold > .08) {
            const {breath} = soft();
            for (const a of M) {
                const H = anat(a.K);
                if (!WARM.has(a.K) || !H.nose || a.Z.rig === 'flyer') continue;
                const per = 3.1, big = a.puff, q = big && G ? clamp((G.t - .35)/(G.T - .5)) : fr(t/per + a.seed)*per/1.8;
                if (q <= 0 || q >= 1) continue;
                const [x, y] = on(a, 'head', H.nose), z = a.u*(big ? 1.7 : 1)*(.55 + .45*min(1, a.Z.top/60)),
                    w = (9 + 19*q)*z, h = w*.64;
                c.globalAlpha = a.rev*(big ? 1 : .80)*min(1, cold*1.3)*sin(PI*Math.pow(q, .62))*lerp(1, .55, N);
                c.drawImage(breath, x + (1 + 9*q)*z, y - h*.62 - (3*q)*z, w, h);
            }
        }
        if (dark > .02) {
            light(c, S, M, k, dark, lit, 1);
            const sh = smooth(.35, .85, dark);
            if (sh > 0) for (const a of M) {
                if (!SHINE.has(a.K) || !a.Z.eye) continue; /* they shut now and then, as eyes do */
                const bl = fr(a.tt/5.3),
                    op = bl < .035 ? abs(1 - bl/.0175) : 1,
                    [ex, ey, er] = a.Z.eye,
                    [x, y] = on(a, 'head', [ex, -ey]),
                    b = a.shine || 1,
                    r = max(.95*k, er*a.u*.80);
                c.globalCompositeOperation = 'screen';
                c.globalAlpha = .42*sh*b*a.rev*op;
                c.fillStyle = '#b9cf7a';
                c.beginPath();
                c.arc(x, y, r*(2 + .7*b), 0, 7);
                c.fill();
                c.globalCompositeOperation = 'source-over';
                c.globalAlpha = min(1, .86*sh*a.rev)*op;
                c.fillStyle = '#f3f6cf';
                c.beginPath();
                c.ellipse(x, y, r*(.85 + .2*b), r*(.62 + .2*b)*op, 0, 0, 7);
                c.fill();
            }
        }
        if (!G) return;
        const a = M[G.who];
        if (!a) return;
        c.lineCap = 'round';
        const inkS = N > .5 ? '#e9dcbc' : '#2b2019',
            ring = (x, y, r, al, w) => {
                c.globalAlpha = al;
                c.lineWidth = w*k;
                c.beginPath();
                c.ellipse(x, y, r, r*.24, Math.atan(S.slope(x)), 0, TAU_);
                c.stroke();
            };
        if (a.fling > .02) { /* drops thrown off a shaken coat: short, and gone in a third of a second */
            const H = anat(a.K), n = G.k === 'flick' ? 5 : 13;
            c.beginPath();
            for (let j = 0; j < n; j++) {
                const h = hash(j*3.7 + 1),
                    q = fr(G.t*2.6 + h),
                    g = lerp(PI*.08, PI*.92, hash(j*9.1)),
                    [x, y] = G.k === 'flick' ? on(a, 'head', a.Z.d.ear || [0, -50]) : on(a, 'body',
                        [lerp(-1, 1, hash(j*5.3))*H.deep*.7 + H.x, H.top + 1]),
                    r = (3 + 24*q)*k,
                    px = x + cos(g)*r,
                    py = y - sin(g)*r*.8 + 16*k*q*q,
                    l = 3.4*k*(1 - q*.6);
                if (h > a.fling + .25) continue;
                c.moveTo(px, py);
                c.lineTo(px + cos(g)*l, py - sin(g)*l*.7);
            }
            c.globalAlpha = min(1, a.fling*1.3);
            c.strokeStyle = N > .5 ? 'rgba(10,14,20,.7)' : 'rgba(43,32,25,.8)';
            c.lineWidth = 2.2*k;
            c.stroke();
            c.strokeStyle = N > .5 ? '#dbe3e6' : '#fbf5e6';
            c.lineWidth = 1.1*k;
            c.stroke();
        }
        if (a.sip > .02 && a.Z.rig !== 'flyer') { /* rings where the muzzle meets the water */
            const [x] = on(a, 'head', anat(a.K).nose), y = S.gy(x);
            c.strokeStyle = '#fbf5e6';
            for (const o of [0, .5]) {
                const q = fr(G.t*.8 + o);
                ring(x + 1*k, y, (3 + 15*q)*k, a.sip*(1 - q)*.95, 1.5);
            }
        }
        if (a.dust > .02) { /* desert dust, cut as three or four curls that roll away behind */
            const x = a.X, y = S.gy(x);
            for (let j = 0; j < 5; j++) {
                const h = hash(j*4.1),
                    q = fr(G.t*.75 + h),
                    s = j % 2 ? 1 : -1,
                    px = x + s*(9 + 22*q)*k*(.6 + .6*h),
                    py = y - (2 + 13*q*(.5 + h))*k,
                    r = (2.5 + 5.5*q)*k;
                c.globalAlpha = a.dust*sin(PI*q)*.42;
                c.fillStyle = '#dcc59a';
                c.beginPath();
                c.arc(px, py, r*1.15, 0, 7);
                c.fill();
                c.globalAlpha = a.dust*sin(PI*q)*.85;
                c.strokeStyle = inkS;
                c.lineWidth = .9*k;
                c.beginPath();
                c.arc(px, py, r, s > 0 ? 2.9 : -.4 + PI, s > 0 ? 6.1 : PI*2.05);
                c.stroke();
            }
        }
        if (a.stamp > .02 && a.Z.rig === 'quad') { /* a little snow kicked up round the hoof */
            const f = a.Z.d.fore, p = on(a, 'fn3', f[f.length - 1]), y = S.gy(p[0]);
            c.globalAlpha = a.stamp*.95;
            c.fillStyle = '#fbf8f0';
            for (let j = 0; j < 7; j++) {
                const g = lerp(-1, 1, j/6), r = (1 - a.stamp)*9 + 4;
                c.beginPath();
                c.arc(p[0] + g*(r + 3)*k*1.2, y - (2 + (1 - g*g)*r*.7)*k, (1.5 - .5*abs(g))*k, 0, 7);
                c.fill();
            }
        }
    }

    /* the turn of the year: a page from an old star atlas, with the lead's own bear on it */
    function sky(c, S, G, {gl, U, cv}, k, D, frame, send, M) {
        const e = bump(0, .16, .76, 1, G.u)*smooth(.35, .8, S.night);
        if (e <= 0) return;
        const Z = ZOO.bear,
            pl = M[0].pl,
            room = S.year ? S.year.box.x + S.year.box.w*.06 : S.x0*.62,
            size = clamp((room - 26)/162, .9*k, 2.3*k),
            ground = S.gy(S.x0),
            top = max(74 - 8*size, S.year ? S.year.clear + 8 : 0),
            /* where the sky is low the bear is drawn smaller, so that it never leaves the paint */
            z = top + 84*size <= ground - S.h*2.1 ? size : min(size, max(.35*k, (ground - S.h*1.25 - top)/94)),
            cx = 24 + 92*z,
            cy = top + 84*z,
            A = {t: 0, wk: .55, ph: .07 + S.t*.012, G: () => 0},
            P = {...still0(), pitch: -.05, head: -.02},
            B = RIG.quad(Z, A, P);
        B._ = B.body;
        const x0 = cx - 60*z, x1 = cx + 86*z, y0 = cy - 84*z, y1 = cy + 10*z, w = Math.ceil((x1 - x0)*D),
            h = Math.ceil((y1 - y0)*D);
        if (cv.width < w || cv.height < h) {cv.width = max(cv.width, w); cv.height = max(cv.height, h);}
        frame(x0, y0, x1, y1, w, h);
        gl.bindVertexArray(pl.vao);
        send(pl, bones(BONES[0], pl, B, cx, cy, z));
        gl.uniform1f(U.pp, pl.pp);
        gl.uniform1f(U.mode, 0);
        gl.uniform1f(U.sky, 1);
        gl.uniform1f(U.rev, clamp(G.u*3.4 - .2));
        gl.uniform1f(U.N, 1);
        gl.uniform3f(U.own, .93, .875, .745);
        gl.bindTexture(gl.TEXTURE_2D, pl.tex);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawElements(gl.TRIANGLES, pl.n, gl.UNSIGNED_SHORT, 0);
        gl.uniform1f(U.sky, 0);
        gl.uniform1f(U.N, nt);
        /* black paper, laid on like light: near parts hide far ones and only the lines reach the sky */
        c.globalAlpha = .55*e;
        c.globalCompositeOperation = 'screen';
        c.drawImage(cv, 0, 0, w, h, x0, y0, w/D, h/D);
        c.globalCompositeOperation = 'source-over';
        const at = ([a, b]) => [cx + a*z, cy - b*z], ST = STARS;
        c.strokeStyle = '#efe2c2';
        c.lineWidth = .8*k;
        c.globalAlpha = .55*e;
        c.beginPath();
        JOIN_S.forEach(([a, b], i) => {
            const u = clamp(G.u*7 - i*.13 - .25), p = at(ST[a]), q = at(ST[b]);
            if (u > 0) {c.moveTo(...p); c.lineTo(lerp(p[0], q[0], u), lerp(p[1], q[1], u));}
        });
        c.stroke();
        c.fillStyle = '#fff4d8';
        ST.forEach((s, i) => {
            const [x, y] = at(s), r = (i < 7 ? 2.5 : 1.5)*k, o = ez(G.u*9 - i*.12);
            c.globalAlpha = e*o;
            c.beginPath();
            for (let j = 0; j < 8; j++) {
                const a = j/8*TAU_, R = j % 2 ? r*.42 : r*(j % 4 ? 1.15 : 1.7);
                c[j ? 'lineTo' : 'moveTo'](x + cos(a)*R, y + sin(a)*R);
            }
            c.closePath();
            c.fill();
        });
        c.globalAlpha = 1;
    }
}

return {gap: 1.42, yearBox: [1, 0], topOf, moments: GAGS, make, kindOf};
})();
