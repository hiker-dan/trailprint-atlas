/**
 * THE FILM — every hike as one line, walked in one take (Danny, December 2026).
 *
 * The trailprint is one line wound round itself, so pull the end of it: it rolls
 * along the ground and lays itself out, and then we walk along it from the first
 * hike to the latest. No cuts, and one walking speed from the first step to the
 * last. Then the camera pulls back and the line winds itself up into the print it
 * came from. Copied from the version he approved on his own page; it is not to be
 * redesigned. scripts/map.js is the other half of the same idea: The Film is for
 * watching, the map is for wandering.
 *
 * THE GROUND DOES THE GIVING. Because nobody ever speeds up, a day The Film stops
 * for is simply given more ground (five to seven seconds of it, longer for a
 * longer hike) and a day that only passes underfoot gets under half a second.
 * lay() does that. tools/build-film.py keeps a copy of the same sums, so that the
 * list of stops can hold The Film near five minutes: CHANGE THE TWO TOGETHER.
 *
 * WHERE IT ALL COMES FROM. The skylines, the photographs and the list of stops
 * are data/film.json. Everything else is read where it already is: hikes.json,
 * elevations.json, almanac.json and skies.json. A hike with no row in film.json
 * is left out until it has one, and nothing breaks.
 *
 *   film-day.js     what was true of a day: hours, weather, light
 *   film-ink.js     the plants, and the tools they share
 *   film-paint.js   the programs on the graphics card
 *   film-photos.js  fetching the photographs, just before they are needed
 *   film-people.js  who is along, and what they wear and do; film-line.js and film-animals.js draw them
 *   trailprint-wind.js   the print it opens on, the very same one as the home page's
 *
 * AN ADDRESS THAT OPENS AT ONE DAY: film.html?day=tta_47 walks into that day and
 * waits there until Play is pressed. A day the best days leave out is found in
 * every hike.
 */
(async () => {
'use strict';

const { UPM, TMIN, TK, Q, TAU, HOLE, clamp, lerp, smooth, strands, opening, swell, wind, resample, wire } = TrailprintWind;
const { hash, rgb, mix, plantsAlong, SHEET } = FilmInk;
const { LIGHT } = FilmDay;
const { KIND } = FilmPaint;
const ease = u => u * u * (3 - 2 * u);

const root = document.getElementById('film');
const q = s => root.querySelector(s);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const cv = q('.f-gl');

/* No picture is a sentence, never a blank page */
const lost = words => {
    q('.f-lost-words').textContent = words;
    root.classList.add('is-lost');
};
const gl = cv.getContext('webgl2', { antialias: true, alpha: false });
if (!gl) return lost('This browser can’t draw The Film. Every trail is on the map too.');
cv.addEventListener('webglcontextlost', () => lost('The Film stopped drawing. Refresh the page to start it again.'));

let all, film, heights, almanac, skies;
try {
    [all, film, heights, almanac, skies] = await Promise.all([fetchHikes(), fetchRecord('data/film.json'),
        fetchRecord('data/elevations.json'), orElse(fetchRecord('data/almanac.json'), {}), orElse(fetchRecord('data/skies.json'), {})]);
} catch (error) {
    console.error(error);
    return lost(RECORDS_LOST);
}

/* =============================================================================
   THE HIKES, in the order they were walked. A climb is kept as a shape between 0
   and 1, because how tall it stands depends on how much ground it is given.
   ============================================================================= */
const visits = {};
const HK = all.filter(h => film.hikes[h.trail_id] && heights[h.trail_id]).sort(compareHikesChrono).map((h, i) => {
    const feet = heights[h.trail_id], floor = Math.min(...feet), climb = Math.max(...feet) - floor;
    let e = feet.map(v => (v - floor) / (climb || 1));
    for (let pass = 0; pass < 2; pass++) e = e.map((v, k) => (e[Math.max(0, k - 1)] + 2 * v + e[Math.min(e.length - 1, k + 1)]) / 4);
    const steps = e.slice(1).map((v, k) => Math.abs(v - e[k])).sort((a, b) => a - b);
    const year = hikeYear(h), color = ATLAS_CONFIG.COLOR_MAP[String(year)] || ATLAS_CONFIG.DEFAULT_COLOR;
    return { i, h, id: h.trail_id, year, color, ink: rgb(color).map(v => v / 255), feet, floor, climb, e,
             steep: steps[Math.floor(e.length * .94)], mi: h.miles, len: h.miles * UPM,
             visit: visits[h.trail_name] = (visits[h.trail_name] || 0) + 1,
             ...film.hikes[h.trail_id] };                     // sky, rise, photo, beside, named
});
const N = HK.length;
if (!N) return lost(RECORDS_LOST);
let MILES = 0;
for (const h of HK) { h.milesBefore = MILES; MILES += h.mi; }
const newYear = i => i > 0 && HK[i].year !== HK[i - 1].year;
const FRIENDS = FilmPeople.friends(HK.map(({ h }) => h));
const DAY = HK.map(({ h, i, hours, id, feet, visit }) => FilmDay.read(h, { almanac: almanac[id], sky: skies[id], photoHours: hours, feet,
    first: h.hiked_with.filter(name => FRIENDS[name].first === i), again: visit > 1 }));
/* the light over each day's walk, at thirteen moments through it */
const DAYLIGHT = DAY.map(day => Array.from({ length: 13 }, (_, k) => FilmDay.light(day, k / 12)));

/* =============================================================================
   THE GROUND. Everything is measured in units; a unit is a point on screen in a
   window 860 tall. Heights are kept every STEP units, the far ranges every RANGE_STEP.
   ============================================================================= */
const SPEED = 122;                    // units a second, for everybody, always
const NEW_YEAR = 5.4;                 // seconds of ground between two years
const STEP = 12, RANGE_STEP = 24, BEFORE = SPEED * 4.4;
/* how far off each range stands, how tall it is drawn, how far up the paper, and which skyline it wears */
const RANGES = [{ far: 5200, tall: 2.7, up: 176, sky: 0 }, { far: 2500, tall: 1.75, up: 118, sky: 1 },
                { far: 1150, tall: 1.12, up: 64, sky: 2 }, { far: 430, tall: .60, up: 22, sky: 3 }];
let LAST, G_N, G_HIKE, G_LINE, G_EYE, G_HAZE, SEAMS;

/* a smooth curve through evenly spaced heights */
const curve = (e, f) => {
    const n = e.length - 1, v = clamp(f) * n, i = Math.min(n - 1, v | 0), t = v - i;
    const a = e[Math.max(0, i - 1)], b = e[i], c = e[i + 1], d = e[Math.min(n, i + 2)];
    return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
};
const soften = (S, by) => {
    const n = S.length, r = Math.max(1, Math.round(by / 1.4));
    for (let pass = 0; pass < 3; pass++) {
        const out = new Float32Array(n);
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += S[clamp(k, 0, n - 1)];
        for (let k = 0; k < n; k++) { out[k] = sum / (2 * r + 1); sum += S[Math.min(n - 1, k + r + 1)] - S[Math.max(0, k - r)]; }
        S = out;
    }
    return S;
};
const read = (S, x, step = STEP) => { const v = clamp(x / step, 0, S.length - 1.001), i = v | 0; return S[i] + (S[i + 1] - S[i]) * (v - i); };
const ground = x => read(G_LINE, x);
const hikeAt = x => G_HIKE[clamp(Math.round(x / STEP), 0, G_N - 1)];
const wander = x => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return lerp(hash(i * 1.7 + .3), hash((i + 1) * 1.7 + .3), s); };

/** Gives every hike its ground. `stops` are the days The Film stops for; `every` when it stops for them all. */
function lay(stops, every) {
    const on = new Set(stops);
    HK.forEach((h, i) => {
        h.on = on.has(i);
        const s = h.on ? (every ? clamp(2.5 + .38 * h.mi, 3, 5.8) : clamp(4.7 + .22 * h.mi, 4.9, 7)) : .42;
        h.wide = SPEED * s * (h.on ? .84 : .72);
        h.rest = SPEED * s * (h.on ? .16 : .28);
        h.tall = Math.min(560 * Math.pow(h.climb / 3000, .55), .62 * h.wide / (h.e.length - 1) / h.steep, h.wide * (h.on ? .42 : .34));
    });
    let x = 300 + BEFORE;
    HK.forEach((h, i) => {
        const next = HK[i + 1];
        h.x0 = x; h.x1 = x + h.wide;
        h.gap = h.rest + (next && newYear(i + 1) ? SPEED * NEW_YEAR : 0);
        // the ground between two hikes never has to be steeper than the hikes are
        if (next) h.gap = Math.max(h.gap, Math.abs(h.tall * h.e[h.e.length - 1] - next.tall * next.e[0]) * 1.9);
        x = h.x1 + h.gap;
    });
    HK.forEach((h, i) => { h.from = h.x0 - (i ? HK[i - 1].gap : BEFORE) / 2; h.to = h.x1 + h.gap / 2; });
    LAST = x + 300;                                           // where the line runs out

    G_N = Math.ceil((LAST + 2300) / STEP) + 4;
    const raw = new Float32Array(G_N);
    G_HIKE = new Int16Array(G_N);
    for (let k = 0, i = 0; k < G_N; k++) {
        const x = k * STEP;
        while (i < N - 1 && x > HK[i].to) i++;
        G_HIKE[k] = i;
        const h = HK[i], prev = HK[i - 1], next = HK[i + 1], begins = h.tall * h.e[0], ends = h.tall * h.e[h.e.length - 1];
        if (x < h.x0) raw[k] = prev ? lerp(prev.tall * prev.e[prev.e.length - 1], begins, smooth(0, 1, (x - prev.x1) / prev.gap)) : begins;
        else if (x > h.x1) raw[k] = next ? lerp(ends, next.tall * next.e[0], smooth(0, 1, (x - h.x1) / h.gap)) : ends;
        else raw[k] = h.tall * curve(h.e, (x - h.x0) / h.wide);
    }
    G_LINE = soften(raw, 2.2);                                // the trail
    G_EYE = soften(raw, 15);                                  // what the camera follows
    G_HAZE = soften(raw, 62);                                 // what the far ranges follow
    layRanges();
    SEAMS = HK.filter((h, i) => newYear(i)).map(h => ({ x: h.from, before: HK[h.i - 1].ink, after: h.ink }));
}

/* The real skylines. A far range slides by slowly, so it needs a wider piece of
   country: each piece is the true skyline of the biggest climb in that stretch. */
function layRanges() {
    const n = Math.ceil((LAST + 2300) / RANGE_STEP) + 4;
    for (const range of RANGES) {
        let S = new Float32Array(n);
        const need = 760 * (900 + range.far) / 900;
        for (let a = 0; a < N;) {
            let b = a, big = a;
            while (b < N - 1 && HK[b].to - HK[a].from < need) b++;
            for (let k = a; k <= b; k++) if (HK[k].climb > HK[big].climb) big = k;
            const h = HK[big], x0 = HK[a].from, x1 = HK[b].to;
            const tall = clamp(330 * Math.pow(h.rise / 600, .55), 46, 620) / Math.max(h.rise, 40) * range.tall;
            for (let k = Math.max(0, Math.floor(x0 / RANGE_STEP)); k <= Math.min(n - 1, Math.ceil(x1 / RANGE_STEP)); k++)
                S[k] = curve(h.sky[range.sky], (k * RANGE_STEP - x0) / (x1 - x0)) * tall;
            a = b + 1;
        }
        // before the first hike and after the last there is no record, only country like it
        const first = Math.ceil(HK[0].from / RANGE_STEP) + 1, like = Math.max(S[first], 60 * range.tall);
        for (let k = 0; k < first; k++) S[k] = lerp(like * (.5 + .9 * wander(k * .11 + range.sky * 5 + 2)), S[first], smooth(first - 8, first, k));
        const last = Math.floor(HK[N - 1].to / RANGE_STEP);
        for (let k = last; k < n; k++) S[k] = S[last - 1] * (.72 + .4 * wander(k * .06 + range.sky * 9));
        range.line = soften(S, 2.2);
    }
}
/* one year's ink gives way to the next over a few steps */
const inkAt = x => {
    for (const s of SEAMS) if (Math.abs(x - s.x) < 170) { const u = smooth(-170, 170, x - s.x); return s.before.map((v, i) => lerp(v, s.after[i], u)); }
    return HK[hikeAt(x)].ink;
};

/* =============================================================================
   THE PRINT the line is pulled out of: the home page's own, wound by the same
   file, with its split ridges and its New Year gaps.
   ============================================================================= */
for (const h of HK) {
    const n = h.feet.length - 1;
    h.thick = f => { const v = clamp(f) * n, i = Math.min(n - 1, v | 0); return TMIN + (lerp(h.feet[i], h.feet[i + 1], v - i) - h.floor) * TK; };
    h.strands = strands(h.visit, h.len);
}
const PRINT = wind(HK.map(h => ({ mi: h.mi, T: h.thick, y: h.year, v: h.visit })));
const outFromMiddle = (o, j) => Math.hypot(o.X[j], o.Y[j] / Q);
/* each ridge as a wire, which can be bent and straightened: its points, its thickness and its openings */
for (const h of HK) {
    const o = PRINT.out[h.i], n = h.n = clamp(Math.ceil(h.len / .36), 32, 256);
    h.wound = wire(...resample(o.X, o.Y, n + 1));
    h.wound.mean = h.wound.a.slice(1).reduce((s, v) => s + v, 0) / n;
    h.woundThick = new Float32Array(n + 1);
    h.holes = new Float32Array((n + 1) * 3);
    for (let k = 0; k <= n; k++) {
        const u = k / n * h.len;
        h.woundThick[k] = h.thick(k / n) + (h.strands > 1 ? swell(h.strands, u, h.len) : 0);
        for (let s = 1; s < h.strands; s++) h.holes[k * 3 + s - 1] = HOLE * .5 * opening(s, h.strands, u, h.len);
    }
    h.reach = 0;
    for (let k = 0; k < o.X.length; k += 6) h.reach = Math.max(h.reach, outFromMiddle(o, k));
}
/* What lies under your feet: the ridges of the print that are wound beneath this one */
const UNDER = 8, SAMPLES = 14;
{
    const BINS = 240, bins = Array.from({ length: BINS }, () => []);
    const binOf = (o, j) => ((Math.round(Math.atan2(o.Y[j] / Q, o.X[j]) / TAU * BINS) % BINS) + BINS) % BINS;
    for (const h of HK) {
        const o = PRINT.out[h.i], n = o.X.length;
        for (let j = 0, was = -1; j < n; j++) {
            const b = binOf(o, j);
            if (b !== was) { bins[b].push({ r: outFromMiddle(o, j), i: h.i, thick: h.thick(j / (n - 1)) }); was = b; }
        }
    }
    for (const b of bins) b.sort((p, s) => p.r - s.r);
    for (const h of HK) {
        const o = PRINT.out[h.i], n = o.X.length;
        h.under = Array.from({ length: SAMPLES }, (_, s) => {
            const j = Math.round(s / (SAMPLES - 1) * (n - 1)), r = outFromMiddle(o, j), bin = bins[binOf(o, j)], below = [];
            for (let k = bin.length - 1; k >= 0 && below.length < UNDER; k--) if (bin[k].r < r - .25 && bin[k].i <= h.i) below.push(bin[k]);
            return below;
        });
    }
}
/* The print as a roll: how high its middle rides and how far it has turned, once
   a share of the line is on the ground. It gets smaller as it pays out. */
let ROLL;
function rollUp() {
    const n = 360, raw = new Float32Array(n), turned = new Float32Array(n), long = LAST - 600;
    for (let k = 0; k < n; k++) {
        const x = 300 + long * (1 - k / (n - 1));
        let i = N - 1;
        while (i > 0 && HK[i].x0 > x) i--;
        raw[k] = Math.max(.5, HK[i].reach * 1.12);
    }
    const high = soften(raw, 7);
    for (let k = 0, sum = 0; k < n; k++) {
        high[k] *= Math.min(1, (n - 1 - k) / 14 + .05);
        if (k) sum += 1 / (n - 1) / Math.max(high[k], 4);
        turned[k] = sum;
    }
    // laid out flat, a ridge is the very mountain drawMountains() is about to draw, or the hand-over shows
    for (const h of HK) h.flatThick = Float32Array.from({ length: h.n + 1 }, (_, k) => ground(lerp(h.x0, h.x1, k / h.n)));
    return { n, high, turned, reach: HK[N - 1].reach };
}

/* =============================================================================
   THE FILM IN TIME. Seconds in, seconds out: where the walk has got to, which day
   it stands in, and what the light is doing.
   ============================================================================= */
const UNROLLED = 10.2;                // the print has been pulled out and the camera is down on the trail
const HALT = 2.4;                     // the last few steps, slowing
const REST = 1.6;                     // everybody stands still at the end of the line
const ENDING = 12;                    // the camera pulls back, the line winds itself into the print, and the last words come
const LIGHT_HZ = 30;
let TL = null, cut = 'best', t = 0, playing = !calm, stopAt = 0;

function plan(kind) {
    const every = kind === 'every';
    const stops = every ? HK.map(h => h.i) : HK.filter(h => film.stops.includes(h.id)).map(h => h.i);
    if (!stops.length) stops.push(0);
    lay(stops, every);
    ROLL = rollUp();
    const start = HK[0].x0 - BEFORE, stop = HK[N - 1].x1 - SPEED * .6, arrive = UNROLLED + .5 + (stop - start) / SPEED;
    const xAt = t => {
        const u = t - UNROLLED;
        if (u <= 0) return start;
        if (t < arrive) return start + (u < 1 ? SPEED * u * u / 2 : SPEED * (u - .5));
        const v = Math.min(t - arrive, HALT);
        return stop + SPEED * (v - v * v / 2 / HALT);
    };
    const speedAt = t => t < UNROLLED ? 0 : t < arrive ? SPEED * Math.min(1, t - UNROLLED) : SPEED * Math.max(0, 1 - (t - arrive) / HALT);
    const tAt = x => clamp(UNROLLED + .5 + (x - start) / SPEED, UNROLLED, arrive);
    const rolls = arrive + HALT + REST, T = rolls + ENDING;   // the walk is over, and the line starts back into the print
    const cross = every ? 1.9 : 2.6;                          // seconds for one photograph to crumble into the next

    /* One scene to a stop, back to back. A New Year stands between two of them. */
    const years = [{ year: HK[0].year, i: 0, t0: UNROLLED - .6, t1: tAt(HK[0].x0) + .3 }];
    HK.forEach((h, i) => { if (newYear(i)) { const a = tAt(HK[i - 1].x1) + .1; years.push({ year: h.year, i, t0: a, t1: a + NEW_YEAR }); } });
    const scenes = stops.map((i, k) => ({ i, k, t0: 0, t1: 0 }));
    scenes.forEach((s, k) => {
        const next = scenes[k + 1];
        if (!k) s.t0 = years[0].t1;
        if (!next) { s.t1 = rolls; return; }
        const turn = years.find(y => y.i > s.i && y.i <= next.i);
        if (turn) { s.t1 = turn.t0; next.t0 = turn.t1; s.endsYear = next.opensYear = true; }
        else s.t1 = next.t0 = (tAt(HK[s.i].x1) + tAt(HK[next.i].x0)) / 2;
    });
    const sceneAt = t => {
        let a = 0, b = scenes.length - 1;
        while (a < b) { const c = (a + b + 1) >> 1; if (scenes[c].t0 <= t + .01) a = c; else b = c - 1; }
        return scenes[a];
    };

    /* the light, second by second: each day's own hours, one running softly into the next */
    const n = Math.ceil(T * LIGHT_HZ) + 2;
    let light = Array.from({ length: LIGHT.COUNT }, () => new Float32Array(n));
    for (let j = 0; j < n; j++) {
        const i = sceneAt(j / LIGHT_HZ).i, h = HK[i], v = clamp((xAt(j / LIGHT_HZ) - h.x0) / h.wide) * 12, a = Math.min(11, v | 0);
        for (let c = 0; c < LIGHT.COUNT; c++) light[c][j] = lerp(DAYLIGHT[i][a][c], DAYLIGHT[i][a + 1][c], v - a);
    }
    light = light.map(L => soften(L, LIGHT_HZ * .5));

    /* One night falls between two years: dusk while the photograph comes down, stars over the numerals, and
       first light as the next day arrives. `deep` is how much of the picture belongs to that night. */
    const nights = years.slice(1).map(({ t0, t1 }) => {
        const a = Math.max(0, Math.floor((t0 - .5) * LIGHT_HZ)), b = Math.min(n - 1, Math.ceil((t1 + .7) * LIGHT_HZ));
        const sun = [[0, light[LIGHT.HEIGHT][a]], [.14, 7], [.30, -3], [.42, -20], [.64, -20], [.78, -4], [.90, 6], [1, light[LIGHT.HEIGHT][b]]];
        return { a, b, dusk: light[LIGHT.ACROSS][a], dawn: light[LIGHT.ACROSS][b], at(t) {
            const u = clamp((t * LIGHT_HZ - a) / (b - a)), k = Math.max(1, sun.findIndex(([when]) => when >= u)), [u0, h0] = sun[k - 1], [u1, h1] = sun[k];
            return { u, height: lerp(h0, h1, (u - u0) / (u1 - u0)), deep: smooth(0, .10, u) * smooth(0, .08, 1 - u) };
        } };
    });
    for (const night of nights) for (let j = night.a; j <= night.b; j++) {
        const { u, height, deep } = night.at(j / LIGHT_HZ), day = smooth(-5, 8, height), glow = Math.exp(-(((height - 1.5) / 6.5) ** 2));
        const cloud = light[LIGHT.CLOUD][j] * .4, open = FilmDay.skyAt(height), set = (c, v) => { light[c][j] = lerp(light[c][j], v, deep); };
        for (let c = 0; c < 3; c++) {
            set(LIGHT.TOP + c, lerp(lerp(open.top[c], [150, 160, 168][c] * lerp(.28, 1, day), cloud * .5), [98, 84, 140][c], .42 * glow) / 255);
            set(LIGHT.LOW + c, lerp(open.low[c], [250, 146, 84][c], .72 * glow) / 255);
            set(LIGHT.DARK + c, lerp([31, 45, 68][c], [57, 72, 63][c], day) / 255);
        }
        set(LIGHT.ACROSS, u < .5 ? lerp(night.dusk, 1.02, smooth(0, .34, u)) : lerp(-.02, night.dawn, smooth(.72, 1, u)));
        set(LIGHT.NIGHT, 1 - day);
        set(LIGHT.CLOUD, light[LIGHT.CLOUD][j] * .3);
        for (const c of [LIGHT.RAIN, LIGHT.SNOW, LIGHT.FOG]) set(c, 0);
        light[LIGHT.HEIGHT][j] = height;
        light[LIGHT.SUN][j] = smooth(-3, 2, height) * (1 - cloud);
        light[LIGHT.WARM][j] = 1 - smooth(3, 28, height);
    }
    light = light.map((L, c) => c === LIGHT.ACROSS ? L : soften(L, 2.4));    // but the sun never slides back across the sky
    const nightAt = t => { const night = nights.find(v => t * LIGHT_HZ >= v.a && t * LIGHT_HZ <= v.b); return night ? night.at(t) : null; };
    const yearAt = t => t > UNROLLED - .7 ? years.find(y => t >= y.t0 - .05 && t <= y.t1 + 1.2) : null;
    const lightAt = t => { const v = clamp(t * LIGHT_HZ, 0, n - 1.001), j = v | 0; return light.map(L => L[j] + (L[j + 1] - L[j]) * (v - j)); };
    return { every, T, rolls, arrive, cross, xAt, tAt, speedAt, sceneAt, scenes, years, yearAt, nightAt, lightAt };
}
const share = (i, t) => clamp((TL.xAt(t) - HK[i].x0) / HK[i].wide);

/* =============================================================================
   THE GRAPHICS CARD
   ============================================================================= */
let sky, ink, print, sand, weather;
try {
    [sky, ink, print, sand, weather] = await FilmInk.programs(gl, [FilmPaint.sky, FilmPaint.ink, FilmPaint.print, FilmPaint.sand, FilmPaint.weather]);
} catch (error) {
    console.error(error);
    return lost('This browser can’t draw The Film. Every trail is on the map too.');
}
await Promise.all([document.fonts.ready, document.fonts.load(FilmInk.NUMERALS, '2').catch(() => {})]);
const plants = FilmInk.texture(gl, FilmInk.plantSheet());

const sheet = gl.createVertexArray();                         // one triangle bigger than the window
gl.bindVertexArray(sheet);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

/* A roll of ribbons, laid out again for every picture. All of them are one strip
   of triangles: to start a new ribbon, the last point and the new one's first are
   said twice, which draws nothing between them. */
function ribbons(widths) {
    const size = widths.reduce((a, b) => a + b), box = gl.createVertexArray(), store = gl.createBuffer();
    let data = new Float32Array(size * 24000), used = 0, held = 0, fresh = true;
    gl.bindVertexArray(box);
    gl.bindBuffer(gl.ARRAY_BUFFER, store);
    widths.forEach((w, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, w, gl.FLOAT, false, size * 4, widths.slice(0, i).reduce((a, b) => a + b, 0) * 4);
    });
    gl.bindVertexArray(null);
    return {
        empty() { used = 0; fresh = true; },
        begin() { fresh = true; },
        get count() { return used / size; },
        /** Room for one pair of points, one on each edge. Fill `data` from the place it returns, then the next pair. */
        pair() {
            if (used + size * 4 > data.length) { const more = new Float32Array(data.length * 2); more.set(data); data = more; this.data = data; }
            let at = used;
            if (fresh && used) { data.copyWithin(used, used - size, used); at = used + size * 2; }
            used = at + size * 2;
            return at;
        },
        /** Said once a pair has been filled. */
        done(at) { if (fresh && at) data.copyWithin(at - size, at, at + size); fresh = false; },
        send() {
            gl.bindBuffer(gl.ARRAY_BUFFER, store);
            if (data.length > held) { held = data.length; gl.bufferData(gl.ARRAY_BUFFER, held * 4, gl.DYNAMIC_DRAW); }
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, used);
        },
        draw(from = 0, to = used / size) { gl.bindVertexArray(box); if (to > from) gl.drawArrays(gl.TRIANGLE_STRIP, from, to - from); },
        data, size
    };
}
const INKED = ribbons([4, 4, 4]), PRINTED = ribbons([4, 4, 4, 3]);

/* One pair of points across a ribbon. (x, y) and how far down, for each edge;
   then what they share: how far along, ink, strength, kind, a width, its seat. */
function lay2(xa, ya, da, xb, yb, db, along, c, alpha, kind, wide, seat, ea = 0, eb = 1) {
    const at = INKED.pair(), d = INKED.data;
    d[at] = xa; d[at + 1] = ya; d[at + 2] = along; d[at + 3] = da;
    d[at + 4] = c[0]; d[at + 5] = c[1]; d[at + 6] = c[2]; d[at + 7] = alpha;
    d[at + 8] = kind; d[at + 9] = ea; d[at + 10] = wide; d[at + 11] = seat;
    d[at + 12] = xb; d[at + 13] = yb; d[at + 14] = along; d[at + 15] = db;
    d[at + 16] = c[0]; d[at + 17] = c[1]; d[at + 18] = c[2]; d[at + 19] = alpha;
    d[at + 20] = kind; d[at + 21] = eb; d[at + 22] = wide; d[at + 23] = seat;
    INKED.done(at);
}

/* =============================================================================
   THE PHOTOGRAPHS. One to a day, and one crumbles straight into the next while the
   trail stays. Between two years the last one falls away, and the first of the new
   year spreads through the paper from where the walk is.
   ============================================================================= */
const SOON = 14;                                              // seconds ahead that a photograph is asked for
const photos = FilmPhotos.album(gl, {
    address: (i, transform) => HK[i].photo ? cloudinaryUrl(HK[i].photo, transform) : null,
    arrived: () => ask(), still: calm
});
const passing = i => !film.stops.includes(HK[i].id);

/** The days whose photographs are needed now or soon. While the strip is being dragged, only the one underfoot. */
function daysAhead() {
    const s = TL.sceneAt(t);
    if (t < s.t0 - SOON) return [];
    const soon = TL.scenes.slice(s.k, s.k + (dragging ? 1 : 4)).filter(n => n.k < s.k + 2 || n.t0 - t < SOON);
    // stood still between two days, the one just left is still in view
    if (!playing && !dragging && s.k && !s.opensYear && t - s.t0 < TL.cross / 2) soon.push(TL.scenes[s.k - 1]);
    return soon.map(n => n.i);
}
/** What is up: `a` giving way to `b` by `mix`, how far it has `come` in over the paint, how far it has `gone` again. */
function photosAt(t) {
    const s = TL.sceneAt(t), next = TL.scenes[s.k + 1], prev = TL.scenes[s.k - 1];
    const since = t - s.t0, left = s.t1 - t, half = TL.cross / 2;
    const look = day => photos.look(day.i), spread = one => one ? smooth(0, 1, one.spread) : 0;
    const up = (one, come, gone = 0) => ({ a: one, b: null, mix: 0, come: come * spread(one), gone });
    /* `to` seconds before its own day begins. After a night the hills keep the dawn while the sand blows off
       them, and the photograph comes quickly behind it; the first one of all takes its time. */
    const arriving = (to, first) => first ? smooth(1.5, -.5, to) : smooth(.45, -.4, to);

    /* One gives way to the next. Without the first, the next spreads over the painted hills; without the
       next, the first falls away to them. A photograph that arrives late can turn up at any point in
       this, so the answer runs smoothly between those cases as each of them spreads. */
    const turn = (from, to, v) => {
        const a = spread(from), b = spread(to);
        return { a: from || to, b: to, mix: b * lerp(1, v, a), come: a + (1 - a) * b * v, gone: a * (1 - b) * v };
    };
    if (t < TL.years[0].t1 - 1.5) return up(null, 0);
    if (next && !s.endsYear && left < half) return turn(look(s), look(next), (half - left) / TL.cross);
    if (prev && !s.opensYear && since < half) return turn(look(prev), look(s), (half + since) / TL.cross);
    if (left <= 0 && next) {                                  // the ground between two years
        const to = next.t0 - t;
        return to < .45 ? up(look(next), arriving(to)) : t - s.t1 < 1.9 ? up(look(s), 1, (t - s.t1) / 1.9) : up(null, 0);
    }
    if (left < 0) return up(look(s), 1, clamp(-left / 1.6));  // the last one of all, as the line starts home
    return up(look(s), (s.opensYear || !prev) && since < .55 ? arriving(-since, !prev) : 1);
}

/* =============================================================================
   THE YEARS. The last photograph of a year comes down as sand, the sand piles up
   into the number of the next, stands there under the stars, and blows away as the
   first day of that year arrives. The very first year gathers out of the ground.
   ============================================================================= */
const GRAINS = 52000, numerals = FilmInk.numerals(gl, [...new Set(HK.map(h => h.year))], GRAINS);
let gathered = null;                                          // the photograph this year's sand came out of, if it was here in time
let standing = null;                                          // how big the number is for these walkers, and how high it stands

/** Where the number stands: it slides past slowly, like the hills it stands among. In a small window it is
    made small enough to stand clear of the switch above it (`ceiling`), and on a phone, where it is small and
    the sky is tall, it stands up in the sky instead of half behind a hill. */
let ceiling = 0;
function yearBox(y, X, fit, trailY, [size, lift]) {
    const shape = FilmInk.DIGITS.high / FilmInk.DIGITS.wide, foot = trailY - H * (.055 + (W < 700 ? .20 : lift)), room = foot - ceiling;
    const wide = Math.min(Math.min(W * .60, H * 1.02) * size, room / shape), high = wide * shape;
    const x = W * .52 - (X - TL.xAt(lerp(y.t0, y.t1, .52))) * .20 * fit - wide / 2;
    return { x, y: foot - high, w: wide, h: high };
}
function drawYear(y, { X, fit, trailY, night, use, dt }) {
    const since = t - y.t0, long = y.t1 - y.t0;
    // sand never changes its mind: a photograph that arrives once the sand is falling is let be
    if (!gathered || gathered.y !== y || !playing && !gathered.one) {
        const last = TL.scenes.findLast(s => s.endsYear && s.t1 === y.t0);
        gathered = { y, one: last ? photos.look(last.i) : null };
    }
    const { one } = gathered, size = people.yearBox;
    // the number is a little smaller behind the people, who stand taller than the animals
    standing = !standing || !playing ? [...size] : standing.map((v, k) => lerp(v, size[k], 1 - Math.exp(-dt * 6)));
    const box = yearBox(y, X, fit, trailY, standing);
    use(sand);
    gl.uniform4f(sand.U.box, box.x + box.w / 2, box.y + box.h / 2, box.w, box.h);
    gl.uniform4f(sand.U.phR, ...(one ? pictureBox(one, TL.xAt(y.t0), fit, trailY) : [0, 0, 1, 1]));
    gl.uniform1f(sand.U.come, clamp(since / 2.5)); gl.uniform1f(sand.U.away, clamp((since - long + 1.15) / 2.1));
    gl.uniform1f(sand.U.T, clock % 600); gl.uniform1f(sand.U.dot, D * Math.max(.9, H / 860));
    gl.uniform1f(sand.U.fell, one ? 1 : 0); gl.uniform1f(sand.U.lit, y.i ? night : .25);
    gl.uniform3fv(sand.U.ink, HK[y.i].ink);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, one ? one.t : photos.blank); gl.uniform1i(sand.U.ph, 1);
    gl.bindVertexArray(numerals.get(y.year));
    gl.drawArrays(gl.POINTS, 0, GRAINS);
}

/* =============================================================================
   THE PEOPLE. They are drawn on a sheet of their own, over the picture. The line
   comes first and the animals are one press away; the page remembers which.
   ============================================================================= */
const over = q('.f-walkers'), REMEMBERED = 'atlas-walkers';
const people = FilmPeople.company({
    canvas: over, hikes: HK, days: DAY, all: FRIENDS, speed: SPEED, soften, still: calm,
    sets: {
        line: async () => FilmLine,
        // nobody pays for the animals until somebody asks for them
        animals: () => new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.onload = resolve;
            script.onerror = () => { script.remove(); reject(new Error('The animals did not load')); };
            script.src = document.getElementById('film-animals').content.querySelector('script').getAttribute('src');
            document.head.append(script);
        }).then(() => FilmAnimals)
    }
});
let walkers = 'line';
try { if (localStorage.getItem(REMEMBERED) === 'animals') walkers = 'animals'; } catch { /* a private window may refuse */ }
function cast(name) {
    walkers = name;
    root.querySelectorAll('.f-cast button').forEach(b => b.setAttribute('aria-pressed', b.dataset.walkers === name));
    return people.walk(name).then(ask, error => { console.error(error); if (name !== 'line') cast('line'); });
}
root.querySelectorAll('.f-cast button').forEach(b => {
    b.onclick = () => {
        if (b.dataset.walkers === walkers) return;
        cast(b.dataset.walkers);
        try { localStorage.setItem(REMEMBERED, walkers); } catch { /* as above */ }
    };
});

/* =============================================================================
   ONE PICTURE
   ============================================================================= */
const LEAD = () => W < 700 ? .66 : .40;                       // where the walk stands across the window; on a phone, further along, to leave room for company
const PAPER = [.965, .932, .855];
let W = 0, H = 0, D = 1, sharp = 1.5, slow = 0, clock = 0;
let words = [0, 0, 1, 1], wordsOn = 0, wordsUp = false;       // the paper kept bare for the caption

/* 0 the wound print, 1 the whole line laid out, 2 down on the trail. The ending is the opening walked
   backwards, through the same pictures, so the film stops on the very print it began with. */
const stageAt = t => {
    const home = t - TL.rolls;
    if (home >= 0) return home < 4 ? 2 - smooth(0, 4, home) : home < 4.35 ? 1 : 1 - smooth(4.35, 9.2, home);
    return t >= UNROLLED ? 2 : t < 1.9 ? 0 : t < 6.3 ? (u => ease(u) * .35 + u * .65)((t - 1.9) / 4.4)
        : t < 6.8 ? 1 : 1 + smooth(6.8, UNROLLED, t);
};

/* A photograph is a little wider than the window and reaches a little below the trail, and it slides a little as its day goes by */
const pictureDeep = trailY => trailY + H * .20 - 44;
function pictureBox(one, X, fit, trailY) {
    const h = HK[one.i], deep = pictureDeep(trailY), wide = Math.max(W * 1.10, deep * one.ratio), high = wide / one.ratio;
    return [(W - wide) / 2 - clamp((X - (h.x0 + h.x1) / 2) * .055 * fit, -W * .045, W * .045), 44 - (high - deep) / 2, wide, high];
}

function draw(dt) {
    wordsOn += ((wordsUp ? 1 : 0) - wordsOn) * (calm ? 1 : 1 - Math.exp(-dt * 3.4));
    const L = TL.lightAt(t), top = L.slice(LIGHT.TOP, 3), low = L.slice(LIGHT.LOW, 6), dark = L.slice(LIGHT.DARK, 9);
    const night = L[LIGHT.NIGHT], cloud = L[LIGHT.CLOUD];
    const X = TL.xAt(t), fit = clamp(H / 860, .55, 1.5), stage = stageAt(t);

    /* the camera: from the whole line to the trail underfoot, closing in on the walk */
    const away = clamp(2 - stage), oz = away > 0 ? smooth(0, 1, away) : 0;
    const trailY = Math.min(H * .615, H * .945 - (W > 899 ? 272 : 310));          // the words and their door have the rest
    const wholeX = W * .90 / (LAST + 2300), wholeY = .46 * fit;
    const zx = Math.exp(lerp(Math.log(fit), Math.log(wholeX), oz)), zy = Math.exp(lerp(Math.log(fit), Math.log(wholeY), oz));
    const near = clamp((zx - wholeX) / (fit - wholeX)), here = lerp(W * .05 + X * wholeX, W * LEAD(), near);
    const eye = lerp(0, read(G_EYE, X) * .90, 1 - oz);
    const toX = x => here + (x - X) * zx, unX = x => X + (x - here) / zx;
    const toY = y => trailY + H * .05 * oz - (y - eye) * zy;
    const seat = X * zx;

    const front = W * lerp(.1, 2.2, smooth(6.6, UNROLLED + 3.4, t));
    const mist = low.map((v, i) => lerp(v, PAPER[i], .30));

    const deep = pictureDeep(trailY);
    photos.want(daysAhead(), Math.max(W * 1.10, deep * 1.81) * D, passing, dt);
    const up = photosAt(t), covered = up.come === 1 && !up.gone && W < H * 3.5;   // in a longer window it never quite reaches the far edge
    const sunR = clamp(H * .034, 18, 42);
    const sun = [W * (.10 + .78 * L[LIGHT.ACROSS]),
        trailY - H * .02 - (trailY - H * .10) * (Math.pow(clamp((L[LIGHT.HEIGHT] + 3) / 75), .62) * 1.02 - .06), sunR, L[LIGHT.SUN] * (1 - oz) * (1 - up.come * (1 - up.gone))];

    const use = ({ p, U }) => {
        gl.useProgram(p);
        gl.uniform2f(U.R, W, H);
        const one = (name, v) => { if (U[name]) gl.uniform1f(U[name], v); };
        one('T', clock); one('D', D); one('front', front); one('camx', X * fit); one('night', night); one('hz', trailY);
        one('ovv', smooth(.02, .45, away)); one('capA', wordsOn); one('pm', up.come); one('pf', up.gone);
        if (U.capR) gl.uniform4f(U.capR, ...words);
        if (U.lead) gl.uniform2f(U.lead, toX(X) + 20, toY(ground(X)) - H * .12);
        if (U.mist) gl.uniform3fv(U.mist, mist);
    };
    gl.viewport(0, 0, cv.width, cv.height);
    gl.disable(gl.BLEND);
    use(sky);
    gl.uniform3fv(sky.U.top, top); gl.uniform3fv(sky.U.low, low); gl.uniform4f(sky.U.sun, ...sun);
    gl.uniform1f(sky.U.stars, smooth(.55, .95, night) * (1 - cloud * .7));
    gl.uniform1f(sky.U.cov, cloud); gl.uniform1f(sky.U.warm, L[LIGHT.WARM]); gl.uniform1f(sky.U.mx, up.mix);
    [up.a, up.b || up.a].forEach((one, n) => {
        gl.activeTexture(gl.TEXTURE1 + n); gl.bindTexture(gl.TEXTURE_2D, one ? one.t : photos.blank);
        gl.uniform1i([sky.U.ph, sky.U.ph2][n], 1 + n);
        if (!one) return;
        gl.uniform4f([sky.U.phR, sky.U.phR2][n], ...pictureBox(one, X, fit, trailY));
    });
    gl.bindVertexArray(sheet);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (stage < 1) {
        drawPrint({ stage, fit, toX, base: toY(0), wholeY });
        PRINTED.send();
        use(print);
        const unit = printScale();
        gl.uniform1f(print.U.unit, unit); gl.uniform1f(print.U.mile, UPM * unit);
        PRINTED.draw();
        people.draw({ oz: 1 });
        return { X, stage };
    }

    INKED.empty();
    const year = oz < .5 ? TL.yearAt(t) : null;
    let among = 0;                                            // the year stands among the hills, behind the nearest
    // behind a photograph there is nothing to see, so nothing is painted there
    if (away < .45 && !covered) among = drawRanges({ X, fit, trailY, eye, top, low, dark, solid: !away && front > W * 1.3 });
    if (zx > .10 && oz < .5 && !covered) drawPlants({ zx, seat, toX, toY, unX, dark, wind: .9 + cloud, strength: smooth(.10, .2, zx) * (1 - oz * 2) });
    if (oz < 1) drawGround({ fit, zx, oz, seat, toY, unX });
    if (oz > 0) drawMountains({ oz, toX, toY });
    drawLine({ fit, zx, oz, night, toY, unX });
    INKED.send();
    use(ink);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, plants); gl.uniform1i(ink.U.plants, 0);
    if (year) {
        INKED.draw(0, among);
        drawYear(year, { X, fit, trailY, night, use, dt });
        gl.useProgram(ink.p);
        INKED.draw(among);
    } else INKED.draw();

    if (oz < .3 && L[LIGHT.RAIN] + L[LIGHT.SNOW] + L[LIGHT.FOG] > .02) {
        use(weather);
        gl.uniform1f(weather.U.rain, L[LIGHT.RAIN] * (1 - oz * 3)); gl.uniform1f(weather.U.snow, L[LIGHT.SNOW]); gl.uniform1f(weather.U.fog, L[LIGHT.FOG]);
        gl.bindVertexArray(sheet);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    people.draw({ t, dt, clock, W, H, D: over.width / W, X, fit, zx, oz, toX, toY, unX, ground, night, top, low, dark, ink: inkAt(X), onPhoto: up.come * (1 - up.gone),
        year: year && { y: String(year.year), t: t - year.t0, T: year.t1 - year.t0, u: (t - year.t0) / (year.t1 - year.t0), first: !year.i, clear: ceiling, box: yearBox(year, X, fit, trailY, [1, 0]) } });
    return { X, stage, up };
}

/* The far ranges, back to front. `solid`: the paint is dry, so a nearer range hides whatever stands behind
   it, and the hidden middle of each range is left out. (The paint fades them as the camera pulls back: `ovv`.) This is the dearest thing in the picture, and on
   battery the four of them painted in full cost more than a photograph does. Along the foot, where the
   paint thins into bare paper and all four show through each other, they are painted whole.
   Returns where the nearest range begins, because a year may stand just behind it. */
function drawRanges({ X, fit, trailY, eye, top, low, dark, solid }) {
    const cols = Math.ceil(W / 4), a = inkAt(X), b = inkAt(X + 400), foot = trailY - 10, hidden = new Float32Array(cols + 1).fill(1e9);
    const crests = RANGES.map(range => {
        const scale = 900 * fit / (900 + range.far * fit), base = trailY - range.up * fit;
        return { scale, y: Float32Array.from({ length: cols + 1 }, (_, i) => {
            const wx = X + (i / cols * W - W * LEAD()) / scale;
            return base - scale * (read(G_HAZE, wx) + read(range.line, wx, RANGE_STEP) - eye);
        }) };
    });
    // from the front, so that each knows what stands before it
    const parts = crests.map(() => []);
    for (let n = RANGES.length - 1; n >= 0; n--) {
        const y = crests[n].y, end = y.map(v => Math.max(trailY + H * .24, v + 40)), head = y.map(v => v - 2.5);
        if (solid && n < RANGES.length - 1) {
            parts[n].push([head, head.map((v, i) => Math.max(v, Math.min(hidden[i] + 6, foot)))]);
            parts[n].push([head.map(v => Math.max(v, foot)), end]);
        } else parts[n].push([head, end]);
        for (let i = 0; i <= cols; i++) hidden[i] = Math.min(hidden[i], y[i]);
    }
    let nearest = 0;
    crests.forEach(({ scale, y }, n) => {
        if (n === RANGES.length - 1) nearest = INKED.count;
        const deep = [.52, .70, .86, 1][n], fade = [86, 96, 104, 96][n] * fit;
        const c = dark.map((v, i) => lerp(lerp(low[i], top[i], .45), lerp(v, (a[i] + b[i]) / 2, .20), deep));
        for (const [from, to] of parts[n]) {
            INKED.begin();
            for (let i = 0; i <= cols; i++) {
                const x = i / cols * W, wx = X + (x - W * LEAD()) / scale;
                lay2(x, from[i], from[i] - y[i], x, to[i], to[i] - y[i], wx * scale, c, deep, KIND.RANGE, fade, X * scale);
            }
        }
    });
    return nearest;
}

/* The plants stand behind the line, one place in every 52 units of ground. A hike's are worked out
   together, the first time any of them comes into view. */
const PLACE = 52, placeAt = k => (k + hash(k * 2.7) * .9) * PLACE, grown = new Map();
function plantsBeside(i) {
    if (!grown.has(i)) {
        // the first hike also has the ground before it, and the latest the ground after it
        const h = HK[i], places = [], end = i < HK.length - 1 ? h.x1 : h.x1 + 6000;
        for (let k = i ? Math.floor(h.x0 / PLACE) - 1 : 0; k * PLACE <= end; k++) if (hikeAt(placeAt(k)) === i) places.push(k);
        const along = plantsAlong(h.h, h, i, places);
        grown.set(i, new Map(places.map((k, n) => [k, along[n]])));
    }
    return grown.get(i);
}
function drawPlants({ zx, seat, toX, toY, unX, dark, wind, strength }) {
    const from = Math.max(0, Math.floor(unX(-160) / PLACE)), to = Math.ceil(unX(W + 160) / PLACE);
    for (let k = from; k <= to; k++) {
        const x0 = placeAt(k), i = hikeAt(x0), p = plantsBeside(i).get(k);
        if (!p) continue;
        const h = p.tall * zx, x = toX(x0), y = toY(ground(x0)) + 3 * zx, lean = Math.sin(clock * 1.1 + k) * h * .018 * wind;
        const u = p.cell % SHEET.across / SHEET.across, v = (p.cell / SHEET.across | 0) / SHEET.down, du = 1 / SHEET.across, dv = 1 / SHEET.down;
        const c = dark.map((d, j) => lerp(d, HK[i].ink[j], .22 + .2 * p.roll) * lerp(.86, 1.2, p.roll)), alpha = (.72 + .25 * p.roll) * strength;
        INKED.begin();
        lay2(x - h / 2 + lean, y - h, v + .004, x - h / 2, y + h * .012, v + dv - .003, u + .002, c, alpha, KIND.PLANT, 0, seat, 1, 0);
        lay2(x + h / 2 + lean, y - h, v + .004, x + h / 2, y + h * .012, v + dv - .003, u + du - .002, c, alpha, KIND.PLANT, 0, seat, 1, 0);
    }
}

/* The ground under the line, and the older ridges it is made of */
const COL = 3.2;
function drawGround({ fit, zx, oz, seat, toY, unX }) {
    const n = Math.ceil(W / COL), down = H * .25;
    INKED.begin();
    for (let i = 0; i <= n; i++) {
        const x = i / n * W, wx = unX(x), y = toY(ground(wx));
        lay2(x, y, 0, x, y + down, down, wx * zx, inkAt(wx), (1 - oz) * smooth(-300, 200, wx), KIND.GROUND, H * .052, seat);
    }
    for (let k = 0; k < UNDER; k++) {
        const deep = (25 + k * 17) * fit, bend = Math.min(1, (k + 1) * .14), strength = (.80 - .085 * k) * (1 - oz);
        INKED.begin();
        for (let i = 0; i <= n; i++) {
            const x = i / n * W, wx = unX(x), h = HK[hikeAt(wx)];
            const f = clamp((wx - h.x0) / h.wide) * (SAMPLES - 1), j = Math.min(SAMPLES - 2, f | 0), u = f - j;
            const a = h.under[j][k], b = h.under[j + 1][k];
            const thick = lerp(a ? a.thick : 0, b ? b.thick : 0, u), c = a || b ? HK[(u < .5 ? a || b : b || a).i].ink : h.ink;
            const y = toY(lerp(ground(wx), read(G_EYE, wx), bend)) + deep, tall = (1.6 + thick * 4.2) * fit;
            lay2(x, y - tall / 2, tall, x, y + tall / 2, tall, wx * zx, c, lerp(a ? 1 : 0, b ? 1 : 0, u) * strength, KIND.RIDGE, 1.35, 1);
        }
    }
}

/* Seen whole, every hike is a mountain of its own ink */
function drawMountains({ oz, toX, toY }) {
    const strength = smooth(.04, .45, oz), foot = toY(0) + 1.2 * oz;
    for (const h of HK) {
        const x0 = toX(h.x0), x1 = toX(h.x1);
        if (x1 < -5 || x0 > W + 5) continue;
        const n = clamp(Math.ceil((x1 - x0) / .8), 6, 220);
        INKED.begin();
        for (let i = 0; i <= n; i++) {
            const x = lerp(x0, x1, i / n), y = toY(ground(lerp(h.x0, h.x1, i / n))) - 1.5 * oz, tall = Math.max(foot - y, 2);
            lay2(x, y, tall, x, foot, tall, x - x0, h.ink, strength, KIND.RIDGE, .55, 0);
        }
    }
}

/* The line itself: always on top, and lit, so the trail is the first thing seen */
function drawLine({ fit, zx, oz, night, toY, unX }) {
    const wide = lerp(6.2 * fit, 1.2, oz), shown = 1 - smooth(.4, 1, oz), n = Math.ceil(W / COL);
    if (shown <= 0) return;
    const bright = c => { const m = Math.max(...c, .01); return c.map(v => v / m); };
    const stroke = (up, down, kind, color, strength) => {
        INKED.begin();
        for (let i = 0; i <= n; i++) {
            const x = i / n * W, wx = unX(x), y = toY(ground(wx));
            lay2(x, y - up, wide, x, y + down, wide, wx * zx, color(inkAt(wx)), wx >= 0 && wx <= LAST + 2300 ? shown * strength : 0, kind, .5, .94);
        }
    };
    stroke(wide * 3.4, wide * 4.1, KIND.GLOW, bright, lerp(.40, .62, night));
    stroke(wide * .15, wide * .85, KIND.RIDGE, c => c.map(v => lerp(v, Math.min(1, v * 1.25 + .05), night * .6)), 1);
    stroke(wide * .10, wide * .80, KIND.GLOW, c => bright(c).map(v => lerp(v, 1, .72)), lerp(.72, .95, night));
}

/* Pulled out of the print, and at the end wound back into it. The roll sets down at
   the right, turns along the base of the window, and pays the line out behind it,
   newest hike first, so that what it leaves on the ground reads from the first hike
   to the latest. */
const printTop = () => Math.max(H * .05, ceiling + 8), PRINT_MIDDLE = .385, PRINT_FOOT = .72;   // it hangs clear of the switch
const printScale = () => Math.min((H * PRINT_FOOT - printTop()) / 2 / (ROLL.reach * Q + 2), W * .36 / ROLL.reach);
const DOWN = .16, SPENT = .90;                                // of the way through: on the ground, and used up
function drawPrint({ stage, toX, base, wholeY }) {
    const scale = printScale(), set = smooth(0, DOWN, stage), size = scale * lerp(1, .74, set);
    const long = LAST - 600, across = toX(LAST - 300) - toX(300);
    const rollAt = u => {
        const v = clamp(u) * (ROLL.n - 1), i = Math.min(ROLL.n - 2, v | 0), at = S => lerp(S[i], S[i + 1], v - i);
        return { x: Math.min(toX(300 + long * (1 - clamp(u))), W - at(ROLL.high) * size * .93 - 12), y: base - at(ROLL.high) * size, turn: at(ROLL.turned) * across / scale };
    };
    const now = rollAt((stage - DOWN) / (SPENT - DOWN));
    const first = -(toX(LAST - 300) - W / 2) / (ROLL.high[0] * size);          // the turn it makes getting there
    const middle = { x: lerp(W / 2, now.x, set), y: lerp(Math.max(H * PRINT_MIDDLE, printTop() + scale * (ROLL.reach * Q + 2)), now.y, set), turn: first * set + now.turn };
    PRINTED.empty();
    for (const h of HK) {
        const u = clamp(1 - (h.x1 - 300) / long), when = DOWN + u * (SPENT - DOWN);
        const laid = ease(clamp((stage - when) / .055)), risen = smooth(0, .075, stage - when - .045);
        const from = laid > 0 ? rollAt(u) : middle, turn = laid > 0 ? from.turn + first : middle.turn;
        const w = h.wound, n = h.n, cos = Math.cos(turn), sin = Math.sin(turn);
        const x0 = toX(h.x0), step = (toX(h.x1) - x0) / n;
        const off = w.mean + turn, bend = off - Math.round(off / TAU) * TAU - w.mean;
        /* the wire, bent as much as it still is, about its own middle */
        const px = new Float32Array(n + 1), py = new Float32Array(n + 1), pa = new Float32Array(n + 1);
        let mx = 0, my = 0;
        for (let k = 0; k <= n; k++) {
            const a = pa[k] = lerp(w.a[k] + bend, 0, laid), l = lerp(w.l[k] * size, step, laid);
            if (k) { px[k] = px[k - 1] + Math.cos(a) * l; py[k] = py[k - 1] + Math.sin(a) * l; }
            mx += px[k] / (n + 1); my += py[k] / (n + 1);
        }
        const tx = lerp(from.x + (w.cx * cos - w.cy * sin) * size, x0 + step * n / 2, laid);
        const ty = lerp(from.y - (w.cx * sin + w.cy * cos) * size, base, laid * laid);
        PRINTED.begin();
        for (let k = 0; k <= n; k++) {
            const a = k < n ? (pa[k] + pa[k + 1]) / 2 : pa[k], x = tx + px[k] - mx, y = ty - (py[k] - my);
            const thick = Math.max(.01, lerp(h.woundThick[k] * size * lerp(1, .6, laid), h.flatThick[k] * wholeY + 1.5, risen));
            const at = PRINTED.pair(), d = PRINTED.data, along = k / n * h.len * scale, shut = size * (1 - laid);
            for (let edge = 0; edge < 2; edge++) {            // the outer edge, then the inner
                const o = at + edge * 15;
                d[o] = edge ? x : x - Math.sin(a) * thick; d[o + 1] = edge ? y + 1.2 * laid : y - Math.cos(a) * thick;
                d[o + 2] = edge ? 0 : thick; d[o + 3] = thick;
                d[o + 4] = h.ink[0]; d[o + 5] = h.ink[1]; d[o + 6] = h.ink[2]; d[o + 7] = risen;
                d[o + 8] = along; d[o + 9] = h.len * scale; d[o + 10] = h.strands; d[o + 11] = lerp(k * 4, step * k, risen);
                d[o + 12] = h.holes[k * 3] * shut; d[o + 13] = h.holes[k * 3 + 1] * shut; d[o + 14] = h.holes[k * 3 + 2] * shut;
            }
            PRINTED.done(at);
        }
    }
}

/* =============================================================================
   THE WORDS
   ============================================================================= */
const caption = q('.f-cap'), card = q('.f-card'), odometer = q('.f-odo');
const TITLE = [q('.f-card h1').textContent, q('.f-card p').textContent];
const GOODBYE = [`${N} hikes. ${Math.round(MILES)} miles. One line.`, 'And it winds a little further every time I go out.'];
const say = (s, words) => { const el = q(s); if (el.textContent !== words) el.textContent = words; };
const turnOfYear = q('.f-year');
let shownDay = -2, shownYear = 0, turning = 0;
const door = q('.f-cap .atlas-door');
const list = names => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]);

function speak({ X, stage }) {
    const s = TL.sceneAt(t), i = stage === 2 && t > s.t0 - .2 && t < s.t1 + .3 ? s.i : -1;
    if (i !== shownDay) {
        shownDay = i;
        clearTimeout(turning);
        const fill = () => {
            if (door.matches(':active')) { turning = setTimeout(fill, 90); return; }      // never change a door's address under a finger
            const h = HK[i].h;
            say('.f-name', h.trail_name);
            say('.f-when', `${formatHikeDate(h.date_completed)}. ${h.location}`);
            say('.f-with', h.hiked_with.length ? `With ${list(h.hiked_with)}` : 'On my own');
            door.href = `hike.html?id=${h.trail_id}`;
            q('.f-name').style.color = HK[i].color;
            q('.f-name').style.setProperty('--letters', h.trail_name.length);
            caption.classList.add('on');
        };
        if (i < 0) caption.classList.remove('on');
        else if (caption.classList.contains('on') && playing) { caption.classList.remove('on'); turning = setTimeout(fill, 260); }
        else fill();
    }
    if (i >= 0) say('.f-sky', `${DAY[i].words}. ${DAY[i].say(DAY[i].at(share(i, t))).replace(/^a/, 'A')}`);       // "About 9:30 am" starts a sentence
    const y = i < 0 && TL.years.find(y => t > y.t0 + .5 && t < y.t1 - .5);
    turnOfYear.classList.toggle('on', !!y);
    if (y && y.year !== shownYear) {
        shownYear = y.year;
        const past = y.i ? HK.filter(h => h.year === HK[y.i - 1].year) : null;
        say('.f-year b', String(y.year));
        say('.f-year span', past ? `${past.length} ${past.length === 1 ? 'hike' : 'hikes'} and ${Math.round(past.reduce((sum, h) => sum + h.mi, 0))} miles behind me` : 'The first steps');
        turnOfYear.style.color = HK[y.i].color;
    }
    wordsUp = i >= 0 || !!y;
    if (wordsUp && W) {
        // the paint opens round the words as they are really laid out
        const el = y ? turnOfYear : caption, w = el.offsetWidth, h = el.offsetHeight, to = [(el.offsetLeft + w) / 2 - 20, el.offsetTop + h / 2 + 4, (el.offsetLeft + w) / 2 + 30, h / 2 + 4];
        if (calm && to.some((v, k) => Math.abs(v - words[k]) > 1)) ask();          // the picture just drawn had the last day's opening
        words = wordsOn < .05 || calm ? to : words.map((v, k) => lerp(v, to[k], .08));
    }

    const home = t - TL.rolls, started = stage > 1 || home >= 0, h = HK[hikeAt(X)];
    const miles = Math.round(started ? h.milesBefore + h.mi * clamp((X - h.x0) / h.wide) : 0);
    say('.f-odo b', String(miles));
    say('.f-odo span', `${miles === 1 ? 'mile' : 'miles'}, hike ${started ? h.i + 1 : 0} of ${N}`);
    odometer.style.opacity = smooth(8.4, 9.6, t) * (1 - smooth(0, 1, home));
    (home >= 0 ? GOODBYE : TITLE).forEach((words, n) => say(['.f-card h1', '.f-card p'][n], words));
    card.style.opacity = home >= 0 ? smooth(9.4, 10.4, home) : 1 - smooth(1.5, 2.3, t);
}

/* =============================================================================
   THE STRIP ALONG THE FOOT: every climb in its year's ink, filled in as it is walked
   ============================================================================= */
const strip = q('.f-strip'), stripCanvas = q('.f-strip canvas'), pen = stripCanvas.getContext('2d'), tip = q('.f-tip');
let stripInk = null, hover = -1, dragging = false;
const stripX = X => X / (LAST + 300);
function paintStrip() {
    const w = stripCanvas.clientWidth, h = stripCanvas.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
    if (!w) return;
    stripCanvas.width = w * d; stripCanvas.height = h * d;
    stripInk = document.createElement('canvas');
    stripInk.width = stripCanvas.width; stripInk.height = stripCanvas.height;
    const c = stripInk.getContext('2d');
    c.scale(d, d);
    for (const k of HK) {
        const a = stripX(k.x0) * w, b = stripX(k.x1) * w;
        c.fillStyle = k.color;
        c.beginPath(); c.moveTo(a, h - 9);
        for (let i = 0; i <= 24; i++) c.lineTo(lerp(a, b, i / 24), h - 11.2 - Math.pow(Math.max(0, curve(k.e, i / 24)) * k.climb / 4200, .6) * (h - 22));
        c.lineTo(b, h - 9); c.closePath(); c.fill();
    }
}
function drawStrip({ X, stage }) {
    if (!stripInk) return;
    const w = stripCanvas.clientWidth, h = stripCanvas.clientHeight, d = stripCanvas.width / w, a = t >= TL.rolls ? lerp(stripX(X), 1, clamp(2 - stage)) : stage <= 1 ? 0 : stripX(X);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, stripCanvas.width, stripCanvas.height);
    pen.globalAlpha = .30; pen.drawImage(stripInk, 0, 0); pen.globalAlpha = 1;
    pen.save(); pen.beginPath(); pen.rect(0, 0, a * stripCanvas.width, stripCanvas.height); pen.clip(); pen.drawImage(stripInk, 0, 0); pen.restore();
    pen.scale(d, d);
    pen.fillStyle = '#24401f';
    const mark = clamp(a * w, 5, w - 5);
    pen.fillRect(mark - 1, 4, 2, h - 12);
    pen.beginPath(); pen.arc(mark, h - 8, 5, 0, 7); pen.fill();
    if (hover >= 0) {
        const k = HK[hover];
        pen.fillStyle = 'rgba(36,64,31,.13)';
        pen.fillRect(stripX(k.x0) * w - 2, 2, Math.max(5, (stripX(k.x1) - stripX(k.x0)) * w + 4), h - 10);
    }
}
const walkedTo = e => { const r = stripCanvas.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width) * (LAST + 300); };
strip.addEventListener('pointermove', e => {
    const X = walkedTo(e), r = strip.getBoundingClientRect();
    hover = hikeAt(X);
    tip.textContent = `${HK[hover].h.trail_name}, ${formatHikeDate(HK[hover].h.date_completed)}`;
    tip.style.left = clamp(e.clientX - r.left, tip.offsetWidth / 2, r.width - tip.offsetWidth / 2) + 'px';
    tip.style.opacity = 1;
    if (dragging) { t = TL.tAt(X); stopAt = 0; }
    ask();
});
strip.addEventListener('pointerleave', () => { hover = -1; tip.style.opacity = 0; ask(); });
strip.addEventListener('pointerdown', e => {
    dragging = true; stopAt = 0;
    strip.setPointerCapture(e.pointerId);
    const i = hikeAt(walkedTo(e)), s = TL.scenes.find(s => s.i === i);
    t = s ? intoScene(s) : TL.tAt(HK[i].x0 + HK[i].wide * .3);
    dress();
});
for (const done of ['pointerup', 'pointercancel']) strip.addEventListener(done, () => { dragging = false; });
strip.addEventListener('keydown', e => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (by) { e.preventDefault(); step(by); }
    else if (e.key === 'Home') { e.preventDefault(); stopAt = 0; t = 0; dress(); }
    else if (e.key === 'End') { e.preventDefault(); stopAt = 0; t = intoScene(TL.scenes[TL.scenes.length - 1]); dress(); }
});

/* =============================================================================
   THE BUTTONS
   ============================================================================= */
/* Far enough in for the day's photograph to stand alone; further when nobody is pressing Play, so what is seen is the day itself */
const intoScene = s => s.t0 + (playing ? TL.cross / 2 + .1 : Math.min(s.t1 - s.t0, 7) * .45);
/** One day on, or one day back. Before the first day is the print, and after the latest the print again. */
function step(by) {
    stopAt = 0;
    const s = TL.sceneAt(t), started = t >= TL.scenes[0].t0 - .3, k = t >= TL.rolls ? TL.scenes.length + by : started ? s.k + by : by > 0 ? 0 : -1;
    t = k < 0 ? 0 : k < TL.scenes.length ? intoScene(TL.scenes[k]) : playing ? Math.max(t, TL.rolls) : TL.T;
    dress();
}
/** Changes which days are stopped for, without losing the place. */
function choose(kind) {
    const over = t >= TL.rolls, walking = t > TL.years[0].t1 && !over, i = TL.sceneAt(t).i;
    cut = kind; TL = plan(cut); people.plan(TL); grown.clear(); paintStrip();
    if (walking) t = intoScene([...TL.scenes].reverse().find(s => s.i <= i) || TL.scenes[0]);
    if (over) { t = 0; playing = !calm; }                     // asked for at the end, it is watched from the start
}
/** Walks into one day and waits there until Play is pressed. */
function visit(id) {
    const i = HK.findIndex(h => h.id === id);
    if (i < 0) return false;
    if (!TL.scenes.some(s => s.i === i)) choose('every');
    const s = TL.scenes.find(s => s.i === i);
    playing = !calm;
    t = intoScene(s);
    stopAt = calm ? 0 : s.t0 + Math.max(1.6, (Math.min(s.t1, s.t0 + 8) - s.t0) * .66);
    dress();
    return true;
}
/* everything on the page that says what The Film is doing */
function dress() {
    const over = t >= TL.T - .05;
    say('.f-play', playing ? 'Pause' : over ? 'Watch again' : 'Play');
    q('.f-back').disabled = t <= 0;
    q('.f-on').disabled = over;
    root.querySelectorAll('.f-cuts button').forEach(b => b.setAttribute('aria-pressed', b.dataset.cut === cut));
    caption.setAttribute('aria-live', playing ? 'off' : 'polite');   // read out when stepped to, never over a playing film
    ask();
}
q('.f-play').onclick = () => {
    stopAt = 0;
    if (!playing && t >= TL.T - .05) t = 0;
    playing = !playing;
    dress();
};
/* Out to the day's own page. The address remembers the day, so Back walks into it again and waits. */
door.onclick = e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;              // a new tab: the walk goes on
    history.replaceState(null, '', `?day=${new URL(door.href).searchParams.get('id')}`);
    playing = false; stopAt = 0;
    dress();
};
q('.f-back').onclick = () => step(-1);
q('.f-on').onclick = () => step(1);
root.querySelectorAll('.f-cuts button').forEach(b => { b.onclick = () => { if (b.dataset.cut !== cut) { stopAt = 0; choose(b.dataset.cut); dress(); } }; });

/* =============================================================================
   RUNNING IT
   ============================================================================= */
function size() {
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w) return;
    W = w; H = h;
    D = Math.min(devicePixelRatio || 1, sharp);
    cv.width = Math.round(W * D); cv.height = Math.round(H * D);
    const fine = Math.min(devicePixelRatio || 1, 2);          // a drawn line wants a finer sheet than the paint does
    over.width = Math.round(W * fine); over.height = Math.round(H * fine);
    const walkersSwitch = q('.f-cast');
    ceiling = walkersSwitch.offsetTop + walkersSwitch.offsetHeight;
    paintStrip();
    ask();
}
let raf = 0, last = 0, saidDay = '', seenUp = '';
/* With motion turned off nothing sways or drifts, so a picture is drawn only when there is a new one to draw */
const ask = () => { if (!raf && TL && W) { last = performance.now(); raf = requestAnimationFrame(frame); } };
function frame(now) {
    raf = 0;
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!calm || playing) clock += dt;
    // a slower laptop gets softer paint, never a stutter
    if (playing) slow = clamp(slow + (dt > .024 ? 1 : -.34), 0, 60);
    if (slow >= 45 && sharp > .8) { sharp = sharp > 1.2 ? 1.1 : .8; slow = 0; D = Math.min(devicePixelRatio || 1, sharp); cv.width = Math.round(W * D); cv.height = Math.round(H * D); }
    if (playing && !dragging) {
        t += dt;
        if (stopAt && t >= stopAt) { t = stopAt; stopAt = 0; playing = false; dress(); }
        if (t >= TL.T) { t = TL.T; playing = false; dress(); }
    }
    const seen = draw(dt), up = seen.up;
    seenUp = up && up.a ? `${HK[up.a.i].id}${up.b ? ` > ${HK[up.b.i].id} ${up.mix.toFixed(2)}` : ''} come ${up.come.toFixed(2)} gone ${up.gone.toFixed(2)}` : '';
    speak(seen);
    drawStrip(seen);
    const day = t >= TL.rolls ? 'The print again, after the latest hike' : shownDay < 0 ? 'The print, before the first hike' : `${HK[shownDay].h.trail_name}, ${formatHikeDate(HK[shownDay].h.date_completed)}`;
    if (day !== saidDay) {
        saidDay = day;
        strip.setAttribute('aria-valuenow', t >= TL.rolls ? N : shownDay + 1);
        strip.setAttribute('aria-valuetext', day);
        q('.f-back').disabled = t <= 0;
    }
    if (!raf && (!calm || playing || (wordsUp ? wordsOn < .99 : wordsOn > .01))) raf = requestAnimationFrame(frame);
}

const minutes = plan => `${Math.round(plan.T / 60)} min`;
say('[data-cut=every] i', minutes(plan('every')));       // worked out first, because the ground is left as the last plan laid it
TL = plan(cut);
people.plan(TL);
say('[data-cut=best] i', minutes(TL));
strip.setAttribute('aria-valuemax', N);
new ResizeObserver(size).observe(cv);
size();
cast(walkers);
const asked = new URLSearchParams(location.search).get('day');
if (!(asked && visit(asked)) && calm) t = 0;
root.classList.add('is-ready');
dress();

/* For photographs and measuring: park it at a second, a day, or let it run */
window.TheFilm = {
    park(to) { if (typeof to === 'number') t = to; else visit(to); playing = false; stopAt = 0; dress(); },
    play() { playing = true; dress(); },
    choose(kind) { choose(kind); dress(); },
    walkers(name) { return cast(name); },
    hold(moment, who, u) { people.hold(moment, who, u, t); ask(); },
    get now() { return { t, T: TL.T, rolls: TL.rolls, playing, cut, day: shownDay < 0 ? null : HK[shownDay].id, scenes: TL.scenes.length, years: TL.years, points: INKED.count, sharp: D, photos: photos.held, up: seenUp, people: people.now }; }
};
})();
