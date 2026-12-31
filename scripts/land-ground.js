/**
 * The standing land, part one: what it is made of and how it is painted.
 *
 * LandGround owns the graphics chip. It is handed one unpacked land
 * (land-unpack.js), the page's own two maps as pictures (land-maps.js) and, for
 * each picture, a VIEW: where the eye is, where the sun is, how far up the land
 * stands. It paints that and knows nothing else. When to paint, and everything a
 * visitor can press, is land.js.
 *
 * ONE UNIT, EVERYWHERE. The land is a slab 2 wide and 1 deep, and a unit is half
 * its width on the ground. Heights are in that same unit, so they are never
 * stretched. x runs right, z runs toward the reader, y is up, and `u` in the
 * shaders is the same place as 0..1 across and down the sheet.
 *
 * TWO SIDES OF ONE RULE. Left of the brass rail is the survey sheet, right of it
 * the real ground. Each is painted only where it shows. Lying flat, both wear the
 * page's own map (`prt`), and the map lies on the table around them (`spd`).
 *
 * THE SAND, on a hike's first standing: a photo hangs across the window (`hang`), and
 * goes to 378,000 grains that fly down and settle as the land. `sand` runs that from 0
 * to 1.06, and 2 means long settled. `upto` is how far along the trail the pen has got.
 * A grain that has landed, and a tree that has not grown, waits OUTSIDE the picture:
 * parked on one dot of it, they were painted one over another, and it stuck.
 *
 * The look was settled by Danny on his private page, December 2026. The numbers
 * in the shaders are that look: retune them by eye, never by argument.
 */
const LandGround = (() => {

    const HX = 2048, HY = 1024;     // the heights
    const MX = 1024, MY = 512;      // the mesh, the trees and water, the glow
    const DEPTH = 0.17;             // how thick the slab is, standing
    const STROKES = [3072, 1536];   // the draughtsman's hatching for steep rock
    const GRAINS = [900, 420];      // the photo, as so many grains across and down
    // By the sums in settles(), when the last of the photo has gone, the last grain has
    // landed and the last spot of ground is down. After each there is nothing to test for.
    const LAST = { photo: 0.62, grain: 0.84, ground: 0.87 };

    /* ===================== sums ===================== */
    const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
    const lerp = (a, b, t) => a + (b - a) * t;
    const sstep = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

    const V3 = {
        sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
        dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
        cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
        norm: a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
    };

    const M4 = {
        mul(a, b) {
            const o = new Float32Array(16);
            for (let c = 0; c < 4; c++) {
                for (let r = 0; r < 4; r++) {
                    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
                }
            }
            return o;
        },
        /** ox, oy slide the picture across the window without turning the eye. */
        persp(fov, aspect, near, far, ox, oy) {
            const t = 1 / Math.tan(fov / 2);
            return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0,
                -ox, -oy, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
        },
        ortho: (l, r, b, t, n, f) => new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0,
            0, 0, 2 / (n - f), 0, (l + r) / (l - r), (b + t) / (b - t), (f + n) / (n - f), 1]),
        /** From the eye's own three directions: right, up and forward. */
        eye: (R, U, f, E) => new Float32Array([R[0], U[0], -f[0], 0, R[1], U[1], -f[1], 0,
            R[2], U[2], -f[2], 0, -V3.dot(R, E), -V3.dot(U, E), V3.dot(f, E), 1]),
        at(m, p) {
            const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
            return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w,
                (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w,
                (m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]) / w, w];
        }
    };

    /** '#rrggbb', or three numbers up to 255, as light: what the shaders add up in. */
    const hex = c => (Array.isArray(c) ? c : [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)));
    const linear = c => hex(c).map(v => Math.pow(v / 255, 2.2));

    /* ===================== the shaders ===================== */

    const COMMON = `
uniform sampler2D coverT, airT, strokeT, glowT, sheetT;
uniform highp sampler2D heightT;
uniform highp sampler2DShadow shadowT;
uniform sampler2D mapT, wideT;           // the page's flat map: sharp, and a wider one for the corners
uniform mat4 SM;
uniform vec3 sunD, sunC, skyC, gndC, eye, year, pen, paper, rkA, rkB;
uniform float mpu, lo, night, Tm, etch, ci, rise, rs, dy, side, rkc, cov;
uniform float grain, rail, rg, prt, spd, wide, rch, sand, upto;
uniform vec2 R, mapSize, start;          // start: the trailhead, on the sheet
uniform vec4 mapAt;
uniform vec3 wideAt;
const vec2 E = vec2(${HX}., ${HY}.);

float h21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}
float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
    return vn(p) * .52 + vn(p * 2.03 + 7.) * .27 + vn(p * 4.1 + 3.) * .14 + vn(p * 8.3 + 1.) * .07;
}
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
vec3 gam(vec3 c) { return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
vec3 film(vec3 x) {
    x *= 1.05;
    return gam(x * (1. + x * .10) / (1. + x * .30));
}
float lum(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
float hr(vec2 u) { return texture(heightT, u).r; }
float ht(vec2 u) { return hr(u) * rise; }

/* The page's own flat map at any spot of the land: the sharp picture, and past
   its rim the wider one. Flat, the sharp one is used to its very edge, because
   the real map's tiles can end right at the window's. */
vec3 printed(vec2 g) {
    vec2 p = mapAt.xy + vec2(mapAt.z * g.x + mapAt.w * g.y, mapAt.z * g.y - mapAt.w * g.x), d = min(p, mapSize - p);
    vec3 far = texture(wideT, (p + wideAt.xy) / wideAt.z).rgb, near = texture(mapT, p / mapSize).rgb;
    float band = mix(2., min(mapSize.x, mapSize.y) * .34, clamp(rise * 12., 0., 1.));
    return mix(far, near, smoothstep(0., band, min(d.x, d.y)));
}

/* When each spot of the ground settles out of the sand: soonest at the trailhead,
   later further out, with a sandy edge. */
float settles(vec2 u) {
    return .24 + .42 * clamp(length((u - start) * vec2(2., 1.)) / 2.3, 0., 1.)
        + .12 * vn(u * vec2(12., 6.)) + .05 * h21(floor(u * vec2(900., 450.)));
}
`;

    // only for the second half of a program, which works dot by dot
    const SIDE = `
/* Which side of the brass rail this dot falls on. While the rail moves, its edge
   is loose sand; at rest it is a clean cut. side: 0 both, 1 survey, 2 land. */
bool past() {
    if (side < .5) return false;
    float x = gl_FragCoord.x - rail + rg * ((h21(floor(gl_FragCoord.xy / grain) + 3.) - .5)
        + (vn(gl_FragCoord.xy / R.y * 24.) - .5) * 1.1);
    return side < 1.5 ? x > 0. : x <= 0.;
}
/* Is this spot still in the air? late holds a deeper part back a little longer. */
bool unsettled(vec2 u, float late) {
    return sand < 1.5 && sand < settles(u) + .04 * h21(floor(gl_FragCoord.xy / grain) + 3.) + late;
}`;

    const SURFACE = `
struct S {
    vec3 w;                              // place in the scene
    vec2 u;                              // place on the sheet
    float m, ao, can, flow, wat, sl, sh; // metres above the sea, open sky, tree height, creek, open water, slope, sunlit
    vec3 n, N, air;                      // the fine lie of the ground, the broad lie, the aerial photo
};
float shade(vec3 w, vec3 n) {
    if (sunD.y < -.02) return 0.;
    vec4 q = SM * vec4(w + n * .0022, 1.);
    vec3 c = q.xyz * .5 + .5;
    if (c.z > 1. || c.x < 0. || c.y < 0. || c.x > 1. || c.y > 1.) return 1.;
    float a = h21(gl_FragCoord.xy) * 6.283, s = 0.;
    mat2 M = mat2(cos(a), sin(a), -sin(a), cos(a));
    for (int i = 0; i < 10; i++) {
        float f = float(i) + .5, r = sqrt(f / 10.), t = f * 2.39996;
        s += texture(shadowT, vec3(c.xy + M * vec2(cos(t), sin(t)) * r * .0011, c.z - .0007));
    }
    return s / 10.;
}
/* r is how much of the relief the light may see: a sheet lying flat keeps its printed shading */
vec3 nrm(vec2 u, float k, float r) {
    vec2 e = k / E;
    float dx = 4. * k / E.x, dz = 2. * k / E.y;
    return normalize(vec3(r * (hr(u - vec2(e.x, 0.)) - hr(u + vec2(e.x, 0.))) / dx, 1.,
        r * (hr(u - vec2(0., e.y)) - hr(u + vec2(0., e.y))) / dz));
}
S surf(vec3 w) {
    S s;
    s.w = w;
    s.u = vec2(w.x * .5 + .5, w.z + .5);
    s.m = lo + texture(heightT, s.u).r * mpu;
    vec4 k = texture(coverT, s.u);
    s.ao = k.r;
    s.can = k.g * 255. / 4.;
    s.wat = smoothstep(.86, .95, k.b);
    s.flow = k.b > .86 ? 0. : k.b * 1.275;
    s.n = nrm(s.u, 1., rs);
    s.N = nrm(s.u, 7., rs);
    s.sl = degrees(acos(clamp(nrm(s.u, 2., 1.).y, 0., 1.)));
    s.sh = shade(w, s.n);
    s.air = texture(airT, s.u).rgb;
    return s;
}
vec3 light(S s, vec3 alb, vec3 n) {
    float d = max(dot(n, sunD), 0.), a = mix(.42, 1., s.ao);
    return alb * (skyC * 1.18 * a * (.68 + .32 * n.y) + gndC * a * (.55 - .4 * n.y) + sunC * d * s.sh);
}
/* a line at every step of height, always the same width on screen; it fades before lines can crowd into a solid */
float cont(float m, float iv, float wd, out float big) {
    float q = m / iv, f = max(fwidth(q), 1e-5), a = abs(fract(q - .5) - .5) / f;
    big = step(abs(mod(floor(q + .5), 5.)), .5);
    return (1. - smoothstep(wd - .5, wd + .6, a)) * smoothstep(.75, .22, f);
}
/* the paper between two printed colours */
float tooth(vec2 u) { return .975 + .03 * vn(u * vec2(900., 450.)) + .02 * vn(u * vec2(60., 30.)); }

/* The true rock under the trail, from the geologists' maps, drawn by its kind:
   0 loose, 1 granite, 2 lava, 3 changed by heat and weight, 4 layered. */
vec3 baseC() {
    return rkc < .5 ? vec3(.60, .52, .41) : rkc < 1.5 ? vec3(.70, .66, .60) : rkc < 2.5 ? vec3(.37, .31, .28)
        : rkc < 3.5 ? vec3(.50, .50, .49) : vec3(.72, .53, .37);
}
/* A plane cannot see a cliff face, only its edge from above. So cliffs get the
   rock's own colour and its own grain: level beds in layered rock, upright
   cracks in the rest. */
vec3 cliff(vec3 w, vec3 seen) {
    vec3 b = lin(baseC());
    float along = w.x * .8 + w.z * .9, y = w.y + .004 * vn(vec2(along * 30., 3.)), g;
    if (rkc > 3.5) {
        float q = y * 150., i = floor(q);
        g = .74 + .36 * h21(vec2(i, 4.)) - .20 * smoothstep(.18, .0, fract(q)) + .16 * (vn(vec2(along * 70., y * 22.)) - .5);
    } else {
        g = .80 + .44 * (vn(vec2(along * 95., y * 16.)) - .5) + .40 * (vn(vec2(along * 34., y * 7.) + 5.) - .5)
            + .12 * (vn(vec2(along * 300., y * 200.)) - .5);
    }
    float l = lum(seen);
    return mix(b * clamp(l / max(lum(b), .02), .62, 1.45), b, .55) * g * 1.06;
}
/* the cut faces of the slab */
vec3 rockC(vec3 q, float below) {
    vec2 p = q.xy;
    float wob = vn(vec2(p.x * 3., 2.)) * .035 + vn(vec2(p.x * 11., 5.)) * .008;
    vec3 base = baseC(), A = lin(mix(rkA, base, .45)), B = lin(mix(rkB, base * 1.22, .45)), c;
    if (rkc > 3.5) {
        float y = (p.y + wob + p.x * .045) * 27., i = floor(y), f = fract(y), k = h21(vec2(i, 3.3));
        c = mix(A, B, k);
        c *= .82 + .32 * vn(vec2(p.x * 30. + i * 9., y * 3.));
        c *= 1. - .40 * smoothstep(.10, .0, f) * step(.3, h21(vec2(i, 8.)));
    } else if (rkc > 2.5) {
        float y = (p.y * .8 + p.x * .55 + .05 * sin(p.x * 9. + p.y * 14.) + wob * 1.6) * 34., s = fbm(vec2(y * .55, p.x * 2.2 - p.y * 3.));
        c = mix(A, B, smoothstep(.25, .75, .5 + .34 * sin(y * 2.1) + .5 * (s - .5)));
        c *= .86 + .25 * vn(vec2(y * 4., p.x * 40.));
    } else if (rkc > 1.5) {
        float fl = (p.y + wob * 1.5) * 9., i = floor(fl), f = fract(fl);
        float x = p.x * 26. + 3. * h21(vec2(i, 2.)) + .5 * vn(vec2(p.x * 20., p.y * 20.)), j = abs(fract(x) - .5) * 2.;
        c = mix(A, B, .35 + .5 * vn(vec2(floor(x), i)) * .8);
        c *= 1. - .45 * smoothstep(.86, 1., j) * smoothstep(.05, .2, f);
        c *= 1. - .35 * smoothstep(.10, .0, f);
        c *= 1. - .35 * step(.86, vn(p * vec2(170., 170.)));
    } else {
        float g = vn(p * vec2(520., 520.)), g2 = vn(p * vec2(330., 330.) + 9.);
        c = mix(A, B, .45 + .35 * fbm(p * 7.));
        c *= .90 + .22 * step(.55, g);
        c = mix(c, c * .56, smoothstep(.76, .84, g2) * step(.5, rkc));
        // a few long cracks
        float k = abs(fract((p.x * .9 + p.y * .35 + .05 * vn(p * 6.)) * 5.) - .5) * 2.;
        float k2 = abs(fract((p.y + wob - p.x * .12) * 5.5) - .5) * 2.;
        c *= 1. - step(.5, rkc) * .34 * max(smoothstep(.975, 1., k), smoothstep(.97, 1., k2) * step(.35, vn(p * vec2(5., 9.))));
        if (rkc < .5) c *= .8 + .4 * step(.62, vn(p * vec2(90., 130.)));
    }
    c *= .90 + .12 * vn(p * vec2(620., 620.)) + .10 * vn(p * vec2(240., 330.));
    // loose cover, soil and a skin of grass along the top
    float cv = smoothstep(.034, .028, below + wob * .35) * cov;
    c = mix(c, lin(vec3(.74, .65, .50)) * (.82 + .3 * vn(p * vec2(130., 200.))), cv);
    c = mix(c, lin(vec3(.35, .25, .16)), smoothstep(.0125, .0095, below));
    return mix(c, lin(vec3(.38, .42, .21)), smoothstep(.0042, .0024, below));
}`;

    /* ----- the two skins of one piece of ground ----- */
    const SKINS = {
        // Height lines, woods, water, roads and names, all where they really are.
        survey: {
            etch: 0.55, trees: false, dust: [hex('#efe4c9').map(c => c / 255), 0.86],     // dust: what its sand turns to, and how much
            top: `
    vec3 c = vec3(.953, .915, .815) * tooth(s.u);
    float b;
    // woods: a green tint with the small round marks a surveyor prints for trees
    float wd = smoothstep(1.5, 5., s.can);
    c = mix(c, vec3(.775, .86, .655), wd * .85);
    {
        vec2 q = s.u * vec2(2., 1.) * 115.;
        vec2 i = floor(q), f = fract(q) - .5 - (vec2(h21(i), h21(i + 7.)) - .5) * .5;
        float k = smoothstep(.17, .11, abs(length(f) - .17) * 1.7) * step(.42, h21(i + 3.));
        float fw = max(fwidth(q.x), fwidth(q.y));
        c = mix(c, vec3(.44, .60, .36), k * wd * .42 * smoothstep(.34, .10, fw));
    }
    // steep bare rock gets the draughtsman's fine hatching
    float hatch = texture(strokeT, s.u).r;
    float rk = smoothstep(38., 54., s.sl) * (1. - wd) * (1. - .72 * smoothstep(56., 70., s.sl));
    c = mix(c, vec3(.52, .42, .33), rk * smoothstep(.46, .72, hatch) * .50);
    // the old way to print water: a tint, and fine level lines across it
    c = mix(c, vec3(.655, .82, .875), s.wat);
    c = mix(c, vec3(.42, .65, .76), s.wat * smoothstep(.55, .2, abs(fract(s.w.z * 95.) - .5) * 2.) * .28);
    float k = cont(s.m * 3.28084, ci, .72, b);
    c = mix(c, vec3(.60, .385, .205), k * mix(.46, .88, b) * (1. - s.wat));
    c = mix(c, vec3(.22, .48, .65), smoothstep(.55, .72, s.flow) * .88 * (1. - s.wat));
    vec4 d = texture(sheetT, s.u);
    c = mix(c, d.rgb / max(d.a, .01), d.a);
    // where the sheet was folded
    vec2 f = vec2(abs(fract(s.u.x * 4. + .5) - .5) / 4. * 2., abs(s.u.y - .5));
    float cr = max(smoothstep(.0045, .0, f.x), smoothstep(.0045, .0, f.y));
    c = mix(c, c * .86 + .04, cr * .6);
    c *= 1. + .03 * (step(.5, fract(s.u.x * 2.)) - .5);
    vec3 L = light(s, vec3(1.), normalize(mix(s.N, s.n, .55)));
    float t = lum(L) / lum(skyC * .95 + sunC * max(sunD.y, .12));
    return gam(lin(c) * mix(vec3(.60, .63, .80), vec3(1.03, 1., .95), smoothstep(.15, 1.05, t))
        * mix(.42, 1., smoothstep(.0, 1.15, t)) * mix(1., .55, night));`,
            // its sides are a surveyor's cross-section: the same height lines, carried on through the block
            cut: `
    float b, k = cont((w.y / max(rise, .02) * mpu + lo) * 3.28084, ci, .72, b);
    vec3 c = vec3(.945, .905, .80);
    c = mix(c, vec3(.60, .385, .205), k * mix(.26, .62, b) * smoothstep(.02, .4, rise));
    float px = max(fwidth(w.y), 1e-5);
    c = mix(c, vec3(.36, .25, .15), smoothstep(2.2 * px, 1.0 * px, below) * .8);
    return c * (.80 + .26 * max(dot(n, pen), 0.)) * mix(1., .55, night);`
        },
        // The land cut out in one piece and set on a table, planted with its real trees.
        ground: {
            etch: 1, trees: true, dust: [hex('#8f8a5e').map(c => c / 255), 0.15],
            top: `
    vec3 a = lin(s.air);
    float l = lum(a);
    a = mix(vec3(l), a, 1.22);
    float grn = smoothstep(.0, .035, s.air.g - max(s.air.r, s.air.b) * .985);
    vec3 grass = mix(vec3(.17, .225, .075), vec3(.47, .46, .20), smoothstep(.05, .34, l));
    vec3 rock = mix(lin(rkA) * .9, lin(rkB) * 1.05, smoothstep(.08, .40, l));
    vec3 soil = mix(a, lin(vec3(.80, .68, .49)) * (.55 + 1.3 * l), .38);
    float st = smoothstep(27., 42., s.sl);
    a = mix(mix(soil, mix(grass, a, .40), max(grn, smoothstep(.5, 2.5, s.can) * .8)), mix(rock, a, .42), st);
    vec3 seen = textureLod(airT, s.u, 3.).rgb;
    a = mix(a, cliff(vec3(s.w.x, (s.m - lo) / mpu, s.w.z), seen * seen), smoothstep(46., 62., s.sl) * .86 * (1. - .6 * grn));
    a *= .88 + .24 * vn(s.u * vec2(1100., 550.)) * mix(1., .6, st);
    a = mix(a, vec3(.115, .165, .06), smoothstep(2.5, 8., s.can) * .62);
    vec3 L = light(s, a, normalize(mix(s.N, s.n, .88))) * 1.16;
    if (s.wat > 0.) {
        vec3 V = normalize(eye - s.w);
        vec3 rn = normalize(vec3((vn(s.u * 260. + Tm * .12) - .5) * .05, 1., (vn(s.u * 260. + 7. - Tm * .10) - .5) * .05));
        float fr = pow(1. - max(V.y, 0.), 3.);
        L = mix(L, mix(lin(s.air) * .5, vec3(.02, .13, .16), .72) * skyC * 1.5 + skyC * (.10 + fr) * .55
            + sunC * pow(max(dot(reflect(-sunD, rn), V), 0.), 140.) * .9 * s.sh, s.wat);
    }
    L = mix(L, vec3(.03, .13, .15) * (skyC * 1.3 + sunC * .25), smoothstep(.60, .80, s.flow) * .7);
    return film(L);`,
            // the cut faces get a steady lamp of their own, so the same rock looks the same whatever the hour
            cut: `
    float ao = .55 + .45 * smoothstep(-dy, .05, w.y);
    vec3 day = skyC * ao * .72 + sunC * max(dot(n, sunD), 0.) * .9 + gndC * .12;
    vec3 lamp = vec3(1.02, .99, .93) * (.50 + .62 * max(dot(n, normalize(vec3(-.45, .35, .82))), 0.)) * ao;
    vec3 q = vec3(n.x == 0. ? w.x : w.z + 3., w.y, 0.);
    return film(rockC(q, below) * mix(day * 1.22, lamp * mix(1., .16, night), .72));`
        }
    };

    /* ----- the pieces that are drawn ----- */
    const GROUND_V = COMMON + `
uniform mat4 VP;
out vec3 w;
void main() {
    ivec2 q = ivec2(gl_VertexID % ${MX + 1}, gl_VertexID / ${MX + 1});
    vec2 u = vec2(q) / vec2(${MX}., ${MY}.);
    w = vec3(u.x * 2. - 1., ht(clamp(u, .5 / E, 1. - .5 / E)), u.y - .5);
    gl_Position = VP * vec4(w, 1.);
}`;

    /** `split` is the version that stops at the rail's loose edge, and at the edge of the sand. Whole ground does without, and the chip can then skip what is hidden. */
    const groundF = (skin, split) => COMMON + SIDE + SURFACE + `
in vec3 w;
out vec4 o;
vec3 paint(S s) {${skin.top}
}
void main() {
    ${split ? 'if (past() || unsettled(w.xz * vec2(.5, 1.) + .5, 0.)) discard;' : ''}
    S s = surf(w);
    vec3 c = paint(s);
    // the light the trail throws on the ground beside it, as far as the pen has got
    vec2 t = texture(glowT, s.u).rg;
    float hal = t.r, on = etch * (upto >= 1. ? 1. : 1. - smoothstep(upto - .004, upto + .006, t.g));
    vec3 neon = year / max(max(year.r, year.g), year.b);
    c = mix(c, gam(neon * .92), on * (1. - night) * (hal * hal * .42 + hal * .12));
    c += neon * on * night * (hal * hal * .5 + hal * .14);
    // lying down, the land wears the printed map; standing up, it comes out from under it
    if (prt > .001) {
        float n = .50 * fbm(s.u * vec2(10., 5.)) + .10 * h21(floor(s.u * vec2(1400., 700.)));
        c = mix(c, printed(w.xz), smoothstep(n - .05, n + .50, prt * 1.12 - .04));
    }
    o = vec4(c, 1.);
}`;

    const RIM = (MX + 1) * 2;      // points along one of the four sides
    const CUT_V = COMMON + `
uniform mat4 VP;
out vec3 w;
flat out vec3 n;
out float top;
void main() {
    int s = gl_VertexID / ${RIM + 2}, i = min(gl_VertexID % ${RIM + 2}, ${RIM - 1});
    float t = float(i / 2) / ${MX}., b = float(i & 1);
    vec2 u = s == 0 ? vec2(t, 1.) : s == 1 ? vec2(1., 1. - t) : s == 2 ? vec2(1. - t, 0.) : vec2(0., t);
    n = s == 0 ? vec3(0, 0, 1) : s == 1 ? vec3(1, 0, 0) : s == 2 ? vec3(0, 0, -1) : vec3(-1, 0, 0);
    top = ht(clamp(u, .5 / E, 1. - .5 / E));
    w = vec3(u.x * 2. - 1., mix(top, -dy, b), u.y - .5);
    gl_Position = VP * vec4(w, 1.);
}`;
    const cutF = skin => COMMON + SIDE + SURFACE + `
in vec3 w;
in float top;
flat in vec3 n;
out vec4 o;
vec3 paint(float below) {${skin.cut}
}
void main() {
    float below = top - w.y;
    if (past() || unsettled(clamp(w.xz * vec2(.5, 1.) + .5, 0., 1.), .10 * below / max(dy + top, .01))) discard;
    o = vec4(paint(below), 1.);
}`;

    /* The table: the land's shadow on it, and the whole map lying round the land.
       The map draws in under the block as the block stands, and spreads out again
       as it lies down, so the window is never empty. */
    const TABLE_V = COMMON + `
uniform mat4 VP;
out vec3 w;
void main() {
    vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
    w = vec3(p.x * 9., -dy, p.y * 9.);
    gl_Position = VP * vec4(w, 1.);
}`;
    const TABLE_F = COMMON + SIDE + `
uniform float dark, laid;
in vec3 w;
out vec4 o;
float slab(vec2 p) {
    vec2 d = abs(p) - vec2(1., .5);
    return length(max(d, 0.)) + min(max(d.x, d.y), 0.);
}
void main() {
    if (past()) discard;
    vec2 s = sunD.y > .05 ? -sunD.xz / max(sunD.y, .25) * (dy + .05) : vec2(0.);
    float a = slab(w.xz), b = slab(w.xz - s * .5);
    float k = .62 * exp(-max(a, 0.) * 16.) + .38 * exp(-max(b, 0.) * 5.);
    if (sand < 1.5) {                    // the shadow comes with the land that casts it
        float t = settles(clamp(w.xz * vec2(.5, 1.) + .5, 0., 1.));
        k *= smoothstep(t, t + .16, sand);
    }
    float f = laid * (1. - smoothstep(1.6, 4.2, length(w.xz)));
    vec3 c = paper;
    if (spd > .001) {
        float d = max(a, 0.), F = rch * .9;
        float q = (spd * (rch + F) - d) / F + (vn(w.xz * 3.1 / rch + 4.) - .5) * .30 * (1. - spd * spd);
        float m = smoothstep(0., 1., q) * smoothstep(wide, wide * .84, length(w.xz));
        c = mix(paper, printed(w.xz), m);
        f = max(f, m);
    }
    c *= 1. - dark * k;
    o = vec4(c * f, f);
}`;

    /* trees, planted where the tree survey found them, each in the colour the air photo has at that spot */
    const TREES_V = COMMON + `
layout(location = 0) in vec4 a;
layout(location = 1) in vec4 b;
uniform mat4 VP;
uniform float grow;
out vec3 n, tc;
out vec2 al;
void main() {
    vec2 u = vec2(b.x * .5 + .5, b.z + .5);
    float g = grow;
    if (sand < 1.5) { float t = settles(u); g *= smoothstep(t + .02, t + .18, sand); }
    // a tree that has not grown yet waits outside the picture
    if (g < .01) { gl_Position = vec4(2., 2., 2., 1.); return; }
    float h = b.w * g, r = b.w * a.w * g, an = h21(b.xz * 91.) * 6.28, c = cos(an), s = sin(an);
    vec3 q = vec3(a.x * r, a.y * h, a.z * r);
    q.xz = mat2(c, s, -s, c) * q.xz;
    n = normalize(vec3(a.x, .55, a.z));
    n.xz = mat2(c, s, -s, c) * n.xz;
    al = vec2(a.y, h21(b.zx * 57.));
    vec3 t = lin(textureLod(airT, u, 2.).rgb);
    tc = mix(t, vec3(.055, .095, .035) * (.6 + 4. * lum(t)), .62) * 1.25;
    gl_Position = VP * vec4(vec3(b.x, b.y * rise, b.z) + q, 1.);
}`;
    const TREES_F = COMMON + SIDE + `
in vec3 n, tc;
in vec2 al;
out vec4 o;
void main() {
    if (past()) discard;
    vec3 c = tc * (.66 + .62 * al.y) * (.45 + .80 * al.x);
    float d = max(dot(normalize(n), sunD), 0.);
    o = vec4(film(c * (skyC * .85 + gndC * .2 + sunC * d) * 1.35), 1.);
}`;

    /* The trail is a ribbon that always faces the eye. It is drawn one PIECE at a
       time, and `run` keeps an end from leaning toward the next piece. */
    const TRAIL_V = `
uniform mat4 VP;
uniform vec2 R;
uniform float hw, bias, rise;
uniform highp sampler2D walkT;
uniform int wd;
uniform ivec2 run;
out float s, x;
vec4 P(int i) {
    vec4 p = texelFetch(walkT, ivec2(clamp(i, run.x, run.y), 0), 0);
    p.y *= rise;
    return p;
}
void main() {
    int i = gl_VertexID / 2;
    x = float(gl_VertexID & 1) * 2. - 1.;
    vec4 a = P(i - wd), b = P(i), c = P(i + wd);
    vec4 A = VP * vec4(a.xyz, 1.), B = VP * vec4(b.xyz, 1.), C = VP * vec4(c.xyz, 1.);
    vec2 d = (C.xy / max(C.w, .001) - A.xy / max(A.w, .001)) * R;
    float l = length(d);
    d = l > 1e-4 ? d / l : vec2(1., 0.);
    s = b.w;
    B.xy += vec2(-d.y, d.x) * x * hw / R * 2. * B.w;
    B.z -= bias * B.w;
    gl_Position = B;
}`;
    const TRAIL_F = `
in float s, x;
uniform float core, dash, alpha, add, white, upto;   // core 0 is the soft glow, above that the line itself
uniform vec3 col;
out vec4 o;
void main() {
    if (s > upto) discard;
    float v = abs(x), a, tip = smoothstep(.03, .0, upto - s) * step(upto, .9995);      // brightest at the pen
    if (core < .01) {
        a = exp(-v * v * 4.6) * (1. - smoothstep(.7, 1., v)) * (alpha + .3 * tip);
        o = vec4(col * 1.05 * a, a * add);
        return;
    }
    a = (1. - smoothstep(.62, 1., v)) * alpha;
    if (dash > 0.) {
        float k = fract(s * dash);
        a *= smoothstep(.0, .12, k) * smoothstep(.62, .5, k);
    }
    o = vec4(mix(col, vec3(1., .985, .94), ((1. - smoothstep(.0, .58, v)) * core * .86 + .3 * tip) * white) * a, a);
}`;

    /* ----- the sand ----- */

    /** Where a grain of the photo comes to rest: near the ground it hung over, well shuffled. */
    const LANDS = `
uniform sampler2D photoT;
uniform vec2 crop;
const vec2 G = vec2(${GRAINS[0]}., ${GRAINS[1]}.);
vec2 lands(vec2 g, vec2 u) {
    float a = h21(g + .3), b = h21(g + 7.7);
    return clamp(vec2(mix(u.x, a, .42), mix(u.y, b, .42)) + (vec2(b, a) - .5) * .03, .004, .996);
}`;
    /* A grain leaves the photo where the photo hung, just in front of the eye, is carried
       up and across, and comes down in the colour of the ground it lands on. */
    const GRAINS_V = COMMON + LANDS + `
uniform mat4 VP;
uniform vec3 ahead, right, up, dust;
uniform vec2 half_;
uniform float dots, dusty;
out vec4 c;
void main() {
    vec2 g = vec2(gl_VertexID % ${GRAINS[0]}, gl_VertexID / ${GRAINS[0]}), u = (g + .5) / G, to = lands(g, u);
    float r = h21(g + 3.1), b = h21(g + 7.7), a = h21(g + .3), T = settles(to);
    float q = clamp((sand - (T - .24)) / .24, 0., 1.), e = q * q * q * (q * (q * 6. - 15.) + 10.);
    if (q >= 1. || q <= 0.) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; c = vec4(0.); return; }
    const float near = 1.4;
    vec3 A = eye + (ahead + right * (u.x * 2. - 1.) * half_.x + up * (1. - u.y * 2.) * half_.y) * near;
    vec3 B = vec3(to.x * 2. - 1., ht(to) + .002, to.y - .5), m = mix(A, B, e);
    m += 4. * e * (1. - e) * (.055 * vec3(sin(u.y * 9. + u.x * 4.), 1.1 + .7 * sin(u.x * 8. + 1.), cos(u.y * 7. + u.x * 5.))
        + (vec3(a, b, r) - .5) * .055);
    vec3 seen = texture(photoT, .5 + (u - .5) * crop).rgb;
    vec3 ground = mix(film(lin(texture(airT, to).rgb) * (skyC * .8 + sunC * .55)), dust * (.80 + .35 * r), dusty);
    c = vec4(mix(seen, ground, smoothstep(.45, 1., e)), 1.);
    gl_Position = VP * vec4(m, 1.);
    gl_PointSize = dots * mix(R.x / dots / G.x * 1.5, 1.6, smoothstep(0., .35, e));
}`;
    const GRAINS_F = `
in vec4 c;
out vec4 o;
void main() {
    vec2 d = gl_PointCoord - .5;
    if (dot(d, d) > .25) discard;
    o = c;
}`;
    /* the photo itself, across the whole window, less the grains that have left it */
    const PHOTO_V = `
out vec2 u;
void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    u = vec2(p.x, 1. - p.y);
    gl_Position = vec4(p * 2. - 1., 0., 1.);
}`;
    const PHOTO_F = COMMON + LANDS + `
in vec2 u;
out vec4 o;
void main() {
    vec2 g = floor(u * G);
    if (sand > settles(lands(g, (g + .5) / G)) - .24) discard;
    o = vec4(texture(photoT, .5 + (u - .5) * crop).rgb, 1.);
}`;

    /* the hatching: fine strokes that run with the slope, worked out once for each land */
    const STROKES_V = `
void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(p * 2. - 1., 0., 1.);
}`;
    const STROKES_F = COMMON + `
out vec4 o;
const vec2 Z = vec2(${STROKES[0]}., ${STROKES[1]}.);
vec2 dir(vec2 u) {
    vec2 e = 5. / E;
    vec2 g = vec2((hr(u + vec2(e.x, 0.)) - hr(u - vec2(e.x, 0.))) / 2., hr(u + vec2(0., e.y)) - hr(u - vec2(0., e.y)));
    float l = length(g);
    return l > 1e-6 ? g / l : vec2(.7, .7);
}
void main() {
    float a = 0.;
    for (int s = -1; s < 2; s += 2) {
        vec2 p = gl_FragCoord.xy / Z;
        for (int i = 0; i < 24; i++) {
            a += vn(p * Z / 3.6) - vn(p * Z / 11. + 5.) * .85;
            p += dir(p) * vec2(.5, 1.) * float(s) * 3.2 / Z.y;
        }
    }
    o = vec4(clamp((a / 48. - .075) * 4.6 + .5, 0., 1.), 0., 0., 1.);
}`;

    /* ===================== teaching the chip ===================== */

    /**
     * Builds every program, off to the side, while the page carries on.
     *
     * Asking a program whether it is ready is what makes a browser stop and wait
     * for it: over a second in Zen, for this land. So nothing here asks until the
     * browser says it is done. One that cannot say so gets them one at a time,
     * with a breath in between.
     */
    async function buildPrograms(gl, sources) {
        const nap = ms => new Promise(resolve => setTimeout(resolve, ms));
        const parallel = gl.getExtension('KHR_parallel_shader_compile');
        const start = ([vertex, fragment]) => {
            const make = (type, text) => {
                const shader = gl.createShader(type);
                gl.shaderSource(shader, '#version 300 es\nprecision highp float;precision highp int;\n' + text);
                gl.compileShader(shader);
                return shader;
            };
            const program = gl.createProgram(), v = make(gl.VERTEX_SHADER, vertex), f = make(gl.FRAGMENT_SHADER, fragment);
            gl.attachShader(program, v);
            gl.attachShader(program, f);
            gl.linkProgram(program);
            return { program, v, f };
        };
        const finish = ({ program, v, f }) => {
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
                throw new Error(gl.getShaderInfoLog(v) || gl.getShaderInfoLog(f) || gl.getProgramInfoLog(program) || 'no program');
            }
            const at = {}, count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
            for (let i = 0; i < count; i++) {
                const name = gl.getActiveUniform(program, i).name;
                at[name] = gl.getUniformLocation(program, name);
            }
            return { program, at };
        };
        const names = Object.keys(sources), built = {};
        if (parallel) {
            const started = names.map(name => start(sources[name]));
            gl.flush();
            for (let i = 0; i < names.length; i++) {
                while (!gl.isContextLost() && !gl.getProgramParameter(started[i].program, parallel.COMPLETION_STATUS_KHR)) await nap(16);
                built[names[i]] = finish(started[i]);
                await nap(0);
            }
        } else {
            for (const name of names) {
                const one = start(sources[name]);
                gl.flush();
                await nap(60);
                built[name] = finish(one);
                await nap(30);
            }
        }
        return built;
    }

    /** One tree, as triangles: x, height up the tree, z, and how wide it is for its height. */
    function treeShape(conifer) {
        const out = [];
        const ring = (y, r, n) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 2 * Math.PI) * r, y, Math.sin(i / n * 2 * Math.PI) * r]);
        const tri = (...points) => points.forEach(p => out.push(...p, 1));
        const cone = (base, tip) => base.forEach((p, i) => tri(p, tip, base[(i + 1) % base.length]));
        if (conifer) {
            cone(ring(0.08, 0.21, 6), [0, 0.62, 0]);
            cone(ring(0.40, 0.145, 6), [0, 1, 0]);
        } else {
            const foot = ring(0.03, 0.24, 6), belly = ring(0.42, 0.46, 7), crown = ring(0.80, 0.29, 7);
            for (let i = 0; i < 7; i++) {
                const j = (i + 1) % 7;
                tri(belly[i], crown[i], belly[j]);
                tri(belly[j], crown[i], crown[j]);
                tri(foot[i % 6], belly[i], belly[j]);
            }
            cone(crown, [0, 1, 0]);
        }
        return new Float32Array(out);
    }

    /* ===================== the ground itself ===================== */
    class Ground {
        /** @throws if this computer cannot hold heights as pictures */
        constructor(gl) {
            this.gl = gl;
            this.smoothHeights = !!gl.getExtension('OES_texture_float_linear');
            gl.getExtension('EXT_color_buffer_float');
            this.sharper = gl.getExtension('EXT_texture_filter_anisotropic');
            this.nothing = gl.createVertexArray();
            this.mesh = this.#grid(2);
            // One shadow for the land and, made only when the survey side shows, one
            // for that: a sheet of paper has no trees on it to cast any.
            this.shadows = [null, null];
            this.shadowSize = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE));
            this.maps = null;
        }

        /** @param withSand  only a hike whose photo will turn to sand needs the last two */
        async build(withSand) {
            const { survey, ground } = SKINS;
            this.programs = await buildPrograms(this.gl, {
                depth: [GROUND_V, COMMON + 'in vec3 w;void main(){}'],
                strokes: [STROKES_V, STROKES_F],
                table: [TABLE_V, TABLE_F],
                trail: [TRAIL_V, TRAIL_F],
                trees: [TREES_V, TREES_F],
                surveyWhole: [GROUND_V, groundF(survey, false)],
                surveySplit: [GROUND_V, groundF(survey, true)],
                surveyCut: [CUT_V, cutF(survey)],
                groundWhole: [GROUND_V, groundF(ground, false)],
                groundSplit: [GROUND_V, groundF(ground, true)],
                groundCut: [CUT_V, cutF(ground)],
                ...(withSand && { photo: [PHOTO_V, PHOTO_F], grains: [GRAINS_V, GRAINS_F] })
            });
        }

        /**
         * The mesh. At one point for every height it was a million triangles, more
         * than one to a dot of the screen, and the chip could not keep up. At every
         * second point nobody can tell the pictures apart, because the light is
         * worked out for each dot from the full heights, not from the mesh.
         */
        #grid(step) {
            const gl = this.gl, w = MX / step, h = MY / step, index = new Uint32Array(w * h * 6);
            let k = 0;
            for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                    const a = (y * (MX + 1) + x) * step, b = a + step, c = a + (MX + 1) * step, d = c + step;
                    index.set((x + y) & 1 ? [a, c, b, b, c, d] : [a, c, d, a, d, b], k);
                    k += 6;
                }
            }
            const vao = gl.createVertexArray();
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
            gl.bindVertexArray(null);
            return { vao, count: index.length };
        }

        /** A picture on the chip. `source` is an image, a canvas, numbers, or nothing for a blank of w x h. */
        texture(source, { w = 0, h = 0, kind = 'colour', smooth = true, small = false } = {}) {
            const gl = this.gl, t = gl.createTexture();
            const [inside, format, type] = {
                colour: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], two: [gl.RG8, gl.RG, gl.UNSIGNED_BYTE],
                height: [gl.R32F, gl.RED, gl.FLOAT], point: [gl.RGBA32F, gl.RGBA, gl.FLOAT]
            }[kind];
            gl.bindTexture(gl.TEXTURE_2D, t);
            if (source && !ArrayBuffer.isView(source)) gl.texImage2D(gl.TEXTURE_2D, 0, inside, format, type, source);
            else gl.texImage2D(gl.TEXTURE_2D, 0, inside, w, h, 0, format, type, source || null);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR : gl.NEAREST);
            if (small) this.shrinkable(t);
            return t;
        }

        /** Makes the smaller copies a picture needs to be looked at from far off or at a slant. */
        shrinkable(t) {
            const gl = this.gl;
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            if (this.sharper) gl.texParameterf(gl.TEXTURE_2D, this.sharper.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        }

        /** Hands one unpacked land to the chip, a picture at a time, waiting on `rest()` in between. */
        async take(land, rest) {
            const gl = this.gl, { head } = land;
            this.land = land;
            this.tex = {};
            this.tex.height = this.texture(land.heights, { w: HX, h: HY, kind: 'height', smooth: this.smoothHeights });
            await rest();
            this.tex.air = this.texture(land.air, { small: true });
            land.air.close();
            await rest();
            this.tex.cover = this.texture(land.cover, { w: MX, h: MY, small: true });
            this.tex.glow = this.texture(land.glow, { w: MX, h: MY, kind: 'two' });
            this.tex.walk = this.texture(land.walk, { w: land.walk.length / 4, h: 1, kind: 'point', smooth: false });
            await rest();
            this.#hatch();
            const shape = treeShape(head.con);
            this.grove = { vao: gl.createVertexArray(), corners: shape.length / 4, count: land.trees.length / 4 };
            gl.bindVertexArray(this.grove.vao);
            [[0, shape], [1, land.trees]].forEach(([location, data]) => {
                gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
                gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
                gl.enableVertexAttribArray(location);
                gl.vertexAttribPointer(location, 4, gl.FLOAT, false, 0, 0);
                gl.vertexAttribDivisor(location, location);
            });
            gl.bindVertexArray(null);
            this.tallest = (land.high - land.low) / land.metresPerUnit;
            this.rock = { loose: 0, granite: 1, volcanic: 2, meta: 3, layered: 4 }[head.g ? head.g[0] : 'layered'];
        }

        /** The survey's roads and height numbers, from a canvas. */
        printSheet(canvas) { this.tex.sheet = this.texture(canvas, { small: true }); }

        /**
         * Hangs a picture across the window, to be turned to sand.
         * @param shape  width over height it is trimmed to first, as a slide is, or 0 for as it comes
         */
        hang(picture, shape = 0) {
            this.takeDown();
            const w = picture.naturalWidth || picture.width, h = picture.naturalHeight || picture.height;
            this.photo = { t: this.texture(picture, { small: true }), whole: w / h, shape: shape || w / h };
        }
        takeDown() {
            if (this.photo) this.gl.deleteTexture(this.photo.t);
            this.photo = null;
        }

        #hatch() {
            const gl = this.gl, t = this.tex.strokes = this.texture(null, { w: STROKES[0], h: STROKES[1] });
            const into = gl.createFramebuffer(), { program, at } = this.programs.strokes;
            gl.bindFramebuffer(gl.FRAMEBUFFER, into);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
            gl.viewport(0, 0, ...STROKES);
            gl.disable(gl.DEPTH_TEST);
            gl.disable(gl.BLEND);
            gl.useProgram(program);
            this.#bind(at.heightT, 0, this.tex.height);
            gl.bindVertexArray(this.nothing);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.deleteFramebuffer(into);
            gl.activeTexture(gl.TEXTURE0);
            this.shrinkable(t);
        }

        #bind(where, slot, t) {
            const gl = this.gl;
            gl.activeTexture(gl.TEXTURE0 + slot);
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.uniform1i(where, slot);
        }

        #shadowMap(size) {
            const gl = this.gl, t = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
            [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
                [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
                [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]
            ].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
            const into = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, into);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
            gl.drawBuffers([gl.NONE]);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            return { t, into, size, matrix: null, drawn: '', turn: 0 };
        }

        /** Puts one program to work on one side of the rail. Hands back its places, for the few settings only it has. */
        #use(name, view, side, VP) {
            const gl = this.gl, { program, at } = this.programs[name], { head } = this.land, { tex, maps } = this;
            const survey = side.skin === SKINS.survey, shadow = side.shadow;
            gl.useProgram(program);
            const pictures = {
                heightT: tex.height, coverT: tex.cover, airT: tex.air, strokeT: tex.strokes, glowT: tex.glow, sheetT: tex.sheet,
                shadowT: shadow && shadow.t, mapT: maps && maps.near[survey ? 0 : 1], wideT: maps && maps.far[survey ? 0 : 1]
            };
            Object.keys(pictures).forEach((k, slot) => { if (at[k]) this.#bind(at[k], slot, pictures[k] || tex.air); });
            const one = (k, v) => at[k] && gl.uniform1f(at[k], v);
            const three = (k, v) => at[k] && gl.uniform3fv(at[k], v);
            one('mpu', this.land.metresPerUnit);
            one('lo', this.land.low);
            one('night', view.light.night);
            one('Tm', view.time);
            one('etch', side.skin.etch);
            one('ci', view.interval);
            one('rise', view.rise);
            one('rs', view.relief);
            one('dy', view.depth);
            one('side', side.which);
            one('rkc', this.rock);
            one('cov', head.g && head.g[4] ? 1 : 0);
            one('grain', view.grain);
            one('rail', view.rail);
            one('rg', view.loose);
            one('prt', maps ? view.printed : 0);
            one('spd', maps ? view.spread : 0);
            one('sand', view.sand);
            one('upto', view.upto);
            if (at.start) gl.uniform2f(at.start, this.land.walk[0] * 0.5 + 0.5, this.land.walk[2] + 0.5);
            three('sunD', view.light.sunward);
            three('sunC', view.light.sun);
            three('skyC', view.light.sky);
            three('gndC', view.light.ground);
            three('eye', view.eye);
            three('year', view.ink);
            three('pen', view.lamp);
            three('paper', view.paper);
            three('rkA', head.k[0].map(v => v / 255));
            three('rkB', head.k[1].map(v => v / 255));
            if (at.R) gl.uniform2f(at.R, gl.canvas.width, gl.canvas.height);
            if (maps && at.mapT) {
                gl.uniform4fv(at.mapAt, maps.at);
                gl.uniform2fv(at.mapSize, maps.size);
                gl.uniform3fv(at.wideAt, maps.farAt);
                one('wide', maps.wide);
                one('rch', maps.reach);
            }
            if (at.SM && shadow && shadow.matrix) gl.uniformMatrix4fv(at.SM, false, shadow.matrix);
            if (at.VP) gl.uniformMatrix4fv(at.VP, false, VP);
            return { at, one, three };
        }

        #ground() {
            this.gl.bindVertexArray(this.mesh.vao);
            this.gl.drawElements(this.gl.TRIANGLES, this.mesh.count, this.gl.UNSIGNED_INT, 0);
        }

        #trees(view, side, VP) {
            if (!side.skin.trees || !this.grove.count || view.trees <= 0.01) return;
            const gl = this.gl;
            this.#use('trees', view, side, VP).one('grow', view.trees);
            gl.bindVertexArray(this.grove.vao);
            gl.drawArraysInstanced(gl.TRIANGLES, 0, this.grove.corners, this.grove.count);
        }

        /** The shadow is the finished land's from the first grain on, so while the sand falls it is drawn once and not again. */
        #castShadow(view, side) {
            view = { ...view, sand: 2 };
            const gl = this.gl, k = side.skin === SKINS.ground ? 0 : 1;
            const map = side.shadow = this.shadows[k] ||= this.#shadowMap(k ? Math.min(3072, this.shadowSize) : this.shadowSize);
            const d = view.light.sunward;
            const key = [view.rise.toFixed(3), side.skin.trees ? view.trees.toFixed(2) : 0, ...d.map(v => v.toFixed(3))].join();
            if (key === map.drawn) return;
            // On a slower machine, while only the light is moving, every other frame
            // will do. Never on a fast one: a long frame, a short frame, a long frame
            // is what a stutter is.
            if (view.spareShadows && map.matrix && (map.turn ^= 1)) return;
            map.drawn = key;

            const E = d.map(v => v * 4), f = d.map(v => -v);
            const across = V3.norm(V3.cross(f, Math.abs(d[1]) > 0.98 ? [0, 0, -1] : [0, 1, 0]));
            const V = M4.eye(across, V3.cross(across, f), f, E);
            const box = [9, -9, 9, -9, 9, -9];
            for (const x of [-1, 1]) for (const y of [-0.02, this.tallest + 0.04]) for (const z of [-0.5, 0.5]) {
                const p = M4.at(V, [x, y, z]);
                [p[0], p[1], -p[2]].forEach((v, i) => {
                    box[i * 2] = Math.min(box[i * 2], v);
                    box[i * 2 + 1] = Math.max(box[i * 2 + 1], v);
                });
            }
            const SM = map.matrix = M4.mul(M4.ortho(box[0] - 0.01, box[1] + 0.01, box[2] - 0.01, box[3] + 0.01, box[4] - 0.05, box[5] + 0.05), V);
            gl.bindFramebuffer(gl.FRAMEBUFFER, map.into);
            gl.viewport(0, 0, map.size, map.size);
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
            gl.disable(gl.BLEND);
            gl.clear(gl.DEPTH_BUFFER_BIT);
            gl.enable(gl.POLYGON_OFFSET_FILL);
            gl.polygonOffset(1.6, 2);
            const whole = { ...side, which: 0, shadow: null };
            this.#use('depth', view, whole, SM);
            this.#ground();
            this.#trees(view, whole, SM);
            gl.disable(gl.POLYGON_OFFSET_FILL);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }

        /**
         * One picture. `view.rail` and `view.loose` are in dots of the canvas;
         * `view.rise` is 0 lying flat and 1 standing.
         */
        draw(view) {
            const gl = this.gl, { width, height } = gl.canvas, VP = view.matrix;
            const mid = view.rail, edge = view.loose * 1.2, sides = [];
            if (mid > width * 0.002) sides.push({ skin: SKINS.survey, name: 'survey', which: 1, from: 0, to: Math.min(width, mid + edge) });
            if (mid < width * 0.998) sides.push({ skin: SKINS.ground, name: 'ground', which: 2, from: Math.max(0, mid - edge), to: width });

            // a side the land does not reach, such as the strip left of the rail
            // where it waits, costs nothing but its paper
            if (sides.length > 1) {
                let left = Infinity, right = -Infinity;
                for (const x of [-1, 1]) for (const y of [-0.12, this.tallest * view.rise + 0.03]) for (const z of [-0.5, 0.5]) {
                    const at = (M4.at(VP, [x, y, z])[0] * 0.5 + 0.5) * width;
                    left = Math.min(left, at);
                    right = Math.max(right, at);
                }
                sides.forEach(s => { s.bare = s.to < left - 9 || s.from > right + 9; });
            }
            const down = view.sand > 0.2;      // before that, not one spot of ground is
            sides.forEach(s => { if (!s.bare && down) this.#castShadow(view, s); });

            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, width, height);
            gl.disable(gl.BLEND);
            gl.clearColor(...view.paper, 1);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.enable(gl.SCISSOR_TEST);
            gl.depthFunc(gl.LEQUAL);
            const whole = view.loose < 0.5, all = whole && view.sand > LAST.ground;      // a clean cut needs no test at every dot
            for (const s of sides) {
                gl.scissor(Math.round(s.from), 0, Math.round(s.to) - Math.round(s.from), height);
                if (whole) s.which = 0;
                gl.disable(gl.DEPTH_TEST);
                gl.enable(gl.BLEND);
                gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                const { one } = this.#use('table', view, s, VP);
                one('dark', view.shade);
                one('laid', view.sand > 1.5 ? 1 : sstep(0.30, 0.92, view.sand));
                gl.bindVertexArray(this.nothing);
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
                gl.disable(gl.BLEND);
                gl.enable(gl.DEPTH_TEST);
                if (s.bare || !down) continue;
                this.#use(s.name + 'Cut', view, s, VP);
                gl.bindVertexArray(this.nothing);
                const [x, , z] = view.eye;       // only the sides that face the eye
                [z > 0.5, x > 1, z < -0.5, x < -1].forEach((faces, i) => {
                    if (faces) gl.drawArrays(gl.TRIANGLE_STRIP, i * (RIM + 2), RIM);
                });
                this.#use(s.name + (all ? 'Whole' : 'Split'), view, s, VP);
                this.#ground();
                this.#trees(view, s, VP);
            }
            gl.disable(gl.SCISSOR_TEST);
            const front = sides[sides.length - 1];
            if (this.photo && view.sand < LAST.grain) this.#pour(view, front, VP);
            if (view.upto > 0) this.#trail(view, front, VP);
        }

        /** What is left of the photo, and the grains now in the air. */
        #pour(view, side, VP) {
            const gl = this.gl, { t, whole, shape } = this.photo, { width, height } = gl.canvas, window_ = width / height;
            // the part of the picture on show: trimmed to the slide's shape, and that to the window's
            const trim = (from, to) => (from > to ? [to / from, 1] : [1, from / to]);
            const a = trim(whole, shape), b = trim(shape, window_), crop = [a[0] * b[0], a[1] * b[1]];
            const use = name => {
                const used = this.#use(name, view, side, VP);
                this.#bind(used.at.photoT, 15, t);
                gl.uniform2fv(used.at.crop, crop);
                return used;
            };
            gl.bindVertexArray(this.nothing);
            if (view.sand < LAST.photo) {
                gl.disable(gl.DEPTH_TEST);
                use('photo');
                gl.drawArrays(gl.TRIANGLES, 0, 3);
                gl.enable(gl.DEPTH_TEST);
            }
            const { at, one, three } = use('grains'), { f, R, U, ox, oy, t: tall } = view.window;
            three('ahead', f.map((c, i) => c - R[i] * ox * tall * window_ - U[i] * oy * tall));
            three('right', R);
            three('up', U);
            three('dust', side.skin.dust[0]);
            one('dusty', side.skin.dust[1]);
            one('dots', view.dots);
            gl.uniform2f(at.half_, tall * window_, tall);
            gl.drawArrays(gl.POINTS, 0, GRAINS[0] * GRAINS[1]);
        }

        /** The trail: a thin dashed ghost where a hill is in the way, and a bright glowing line everywhere else. */
        #trail(view, side, VP) {
            const gl = this.gl, { inked, light: { night } } = view, k = view.dots, size = view.lineSize;
            const top = Math.max(...view.ink), neon = view.ink.map(v => Math.pow(clamp(v / top), 1 / 2.2));
            const core = view.ink.map((v, i) => lerp(Math.pow(v, 1 / 2.2), neon[i], lerp(0.45, 0.8, night) * inked));
            gl.enable(gl.BLEND);
            gl.depthMask(false);
            gl.bindVertexArray(this.nothing);
            const pass = (half, coreness, alpha, dash, bias, colour, reach) => {
                const { at, one, three } = this.#use('trail', view, side, VP);
                this.#bind(at.walkT, 0, this.tex.walk);
                one('hw', half * k);
                one('core', coreness);
                one('alpha', alpha);
                one('dash', dash);
                one('bias', bias);
                one('white', inked);
                one('add', lerp(1, 0.18, night));
                three('col', colour);
                gl.uniform1i(at.wd, reach);
                for (const [first, last] of this.land.runs) {
                    gl.uniform2i(at.run, first, last);
                    gl.drawArrays(gl.TRIANGLE_STRIP, first * 2, (last - first + 1) * 2);
                }
            };
            gl.disable(gl.DEPTH_TEST);
            if (inked > 0) pass(1.9 * size, 0.35, 0.60 * inked, 230, 0, core, 2);
            gl.enable(gl.DEPTH_TEST);
            if (inked > 0) pass(lerp(9, 11, night) * size, 0, lerp(0.30, 0.42, night) * inked, 0, 0.004, neon, 9);
            // lying flat it is as wide as the line on the page's own map
            pass(lerp(2.45, 3.3 * size, inked), lerp(0.62, 1, night), 1, 0, 0.0027, core, 2);
            gl.depthMask(true);
            gl.disable(gl.BLEND);
        }

        /** Waits for the chip to have really finished. Only for timing it, unseen. */
        finish() { this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, new Uint8Array(4)); }

        /** The whole context goes, and every picture and program with it. */
        dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    }

    return { Ground, HX, HY, DEPTH, V3, M4, clamp, lerp, sstep, hex, linear };
})();
