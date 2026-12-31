/**
 * THE FILM'S BRUSHES — the plants it stamps along the trail, and the small tools
 * the rest of The Film shares (colours, a repeatable dice roll, the graphics
 * card's paperwork). Copied from the version Danny approved in December 2026.
 *
 * Every plant is painted by rule, once, in white on one sheet, then stamped in
 * whatever ink the day calls for. The rolls are repeatable, so the same tree
 * stands in the same place every time The Film is played.
 */
const FilmInk = (() => {
    'use strict';

    const { TAU, clamp, lerp } = TrailprintWind;

    /** A dice roll that always lands the same way for the same number. */
    const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

    /* ---- colours: '#rrggbb' or [r, g, b], 0 to 255 ---- */
    const rgb = c => Array.isArray(c) ? c : [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
    const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return A.map((v, i) => v + (B[i] - v) * t); };
    const css = (c, a = 1) => { const q = rgb(c); return `rgba(${q[0] | 0},${q[1] | 0},${q[2] | 0},${a})`; };

    /** A number that is always the same for the same name, to roll a friend's own dice with. */
    const seedOf = name => { let n = 7; for (const c of name) n = (n * 31 + c.charCodeAt(0)) % 99991; return n; };

    /* =========================================================================
       WHAT GROWS WHERE. Every tree, cactus, yucca and reed is one that was really
       recorded beside that very trail: `beside` in data/film.json, worked out by
       tools/film_plants.py from sightings other people made. It used to go by the
       kind of country alone, which grew redwoods in Alaska (Danny, December 2026).
       The kind of country still says how THICKLY it grows, as was approved by eye:
       how much of the ground carries trees, how much a cactus or a yucca, and the
       shrubs, grass and rock, which claim nothing. The rest is bare.
       ========================================================================= */
    const TREES = ['pine', 'spruce', 'redwood', 'oak', 'sycamore', 'juniper', 'joshua', 'palm'], ACCENTS = ['cholla', 'yucca'];
    const DRY = ['Desert', 'Chaparral', 'Coastal Chaparral'];
    const TALL = { pine: 230, spruce: 195, redwood: 400, oak: 145, sycamore: 190, juniper: 84, joshua: 170, palm: 245, cholla: 64, yucca: 96 };
    const THICK = {
        'Mountain Forest': { trees: .60, accents: .06, ground: [['rock', .12, 64], ['shrub', .16, 46]] },
        'Riparian Forest': { trees: .62, accents: 0, ground: [['shrub', .24, 52]] },
        'Riparian Canyon': { trees: .34, accents: .05, ground: [['reed', .18, 60], ['shrub', .24, 50], ['rock', .14, 60]] },
        'Riparian Meadow': { trees: .26, accents: 0, ground: [['reed', .3, 58], ['grass', .24, 34]] },
        'Tundra': { trees: .20, accents: 0, ground: [['grass', .38, 34], ['rock', .16, 56], ['shrub', .14, 40]] },
        'Chaparral': { trees: .16, accents: .12, ground: [['shrub', .46, 56], ['rock', .10, 54]] },
        'Coastal Chaparral': { trees: .12, accents: .06, ground: [['shrub', .44, 52], ['grass', .26, 34]] },
        'Coastal': { trees: .10, accents: 0, ground: [['grass', .44, 36], ['shrub', .24, 44]] },
        'Urban Edge': { trees: .29, accents: .05, ground: [['house', .15, 86], ['shrub', .30, 46]] },
        'Desert': { trees: .24, accents: .16, ground: [['shrub', .26, 42], ['rock', .22, 84]] }
    };

    /** [[shape, how often, how tall], ...] for one hike. With nothing known yet, only what claims nothing. */
    function plantsOf(hike, beside = {}) {
        const { trees, accents, ground } = THICK[hike.primary_geography] || THICK.Chaparral, list = [];
        const amount = shapes => shapes.reduce((sum, s) => sum + (beside[s] || 0), 0);
        const share = (shapes, often) => {
            const here = shapes.filter(s => beside[s]), all = amount(here);
            for (const s of here) {
                let part = often * beside[s] / all;
                if (s === 'palm') part = Math.min(part, .06);            // they stand together at the water, not all along a trail
                // near the tree line in the far north a grown tree is a small one
                list.push([s, part, TALL[s] * (hike.latitude > 60 ? .62 : 1)]);
            }
        };
        /* in dry country trees and cactus stand on the same ground, so where there are
           few trees there is more of the other: a cholla garden is all cholla */
        const wooded = DRY.includes(hike.primary_geography)
            ? Math.min(trees, (trees + accents) * amount(TREES) / (amount([...TREES, ...ACCENTS]) || 1)) : trees;
        share(TREES, wooded);
        share(ACCENTS, Math.min(accents * 2.2, accents + trees - wooded));
        for (const g of ground) if (beside[g[0]] || !['reed', 'house'].includes(g[0])) list.push(g);
        return list;
    }

    /**
     * What stands at each place along hike i: { name, cell, tall, roll }, or null
     * for bare ground. `places` are the places' own numbers, in order. `named` is
     * the shape that the hike's own flora note speaks of, if The Film can draw it.
     */
    function plantsAlong(hike, { beside, named }, i, places) {
        const list = plantsOf(hike, beside);
        const plant = (k, name, tall) => ({ name, cell: CELLS[name][Math.floor(hash(k * 7.1 + i) * CELLS[name].length)],
            tall: tall * (.74 + .52 * hash(k * 3.3 + i * 2)), roll: hash(k * 5.7 + i) });
        const along = places.map(k => {
            let left = hash(i * 31.7 + k * 1.93);
            for (const [name, often, tall] of list) if ((left -= often) < 0) return plant(k, name, tall);
            return null;
        });
        /* two plants always show, however the dice fall: the one recorded there most, and the
           one the flora note names. No Cholla Cactus Garden without a cholla */
        const tall = list.filter(p => TREES.includes(p[0]) || ACCENTS.includes(p[0])).sort((a, b) => beside[b[0]] - beside[a[0]]);
        const shows = name => along.some(p => p && p.name === name);
        const sure = (p, at) => { if (p && at < places.length && !shows(p[0])) along[at] = plant(places[at], p[0], p[2]); };
        sure(tall[0], places.length >> 1);
        if (places.length > 2) sure(tall.find(p => p[0] === named), places.length >> 2);
        return along;
    }

    /* =========================================================================
       THE SHEET OF PLANTS: eight to a row, some drawn twice so a wood has more
       than one tree in it. A juniper or a pinyon is the round tree, drawn small.
       SHEET is its size in cells, for whoever cuts it up.
       ========================================================================= */
    const CELLS = { pine: [0, 1], spruce: [2, 3], redwood: [4], oak: [5, 6], juniper: [5, 6], joshua: [7, 8], cholla: [9],
        shrub: [10, 11], grass: [12, 13], rock: [14, 15], palm: [16], sycamore: [17, 18], yucca: [19],
        house: [20, 21], reed: [22] };
    const SHEET = { across: 8, down: 4 }, CELL = 256;

    function plantSheet() {
        const c = document.createElement('canvas');
        c.width = SHEET.across * CELL; c.height = SHEET.down * CELL;
        const x = c.getContext('2d');
        x.lineCap = x.lineJoin = 'round';
        let seed = 1;
        const rnd = () => hash(seed++ * 1.137), any = (a, b) => a + (b - a) * rnd();

        /* a brush stroke: from a to b, its width going from wa to wb, bowed by `bow` */
        const stroke = (ax, ay, bx, by, wa, wb, alpha = 1, bow = 0) => {
            const n = Math.max(4, Math.hypot(bx - ax, by - ay) / clamp(Math.min(wa, wb) * .42, .7, 3) | 0);
            const nx = -(by - ay), ny = bx - ax, len = Math.hypot(nx, ny) || 1;
            for (let i = 0; i <= n; i++) {
                const t = i / n, k = Math.sin(Math.PI * t) * bow;
                x.globalAlpha = alpha * any(.72, 1);
                x.beginPath();
                x.arc(lerp(ax, bx, t) + nx / len * k + any(-.3, .3), lerp(ay, by, t) + ny / len * k + any(-.3, .3),
                    Math.max(.55, lerp(wa, wb, t) / 2 * any(.85, 1.12)), 0, 7);
                x.fill();
            }
            x.globalAlpha = 1;
        };
        /* the side of the brush, pressed once: a leaf cluster */
        const dab = (X, Y, r, alpha = .5) => {
            x.globalAlpha = alpha * any(.6, 1);
            x.beginPath();
            const p1 = any(0, 6), p2 = any(0, 6), squash = any(.7, .95);
            for (let i = 0; i <= 22; i++) {
                const a = i / 22 * TAU, s = r * (1 + .14 * Math.sin(a * 3 + p1) + .09 * Math.sin(a * 5 + p2));
                x[i ? 'lineTo' : 'moveTo'](X + Math.cos(a) * s, Y + Math.sin(a) * s * squash);
            }
            x.closePath(); x.fill();
            x.globalAlpha = 1;
        };
        /* a fir is a stack of ragged skirts */
        const skirts = (n, y0, y1, w0, w1, drop, alpha) => {
            for (let i = 0; i < n; i++) {
                const t = i / (n - 1), y = lerp(y0, y1, t), wide = lerp(w0, w1, t ** .9) * any(.86, 1.1);
                const h = drop * lerp(1, .62, t), tilt = any(-4, 4), m = 9;
                x.globalAlpha = alpha * any(.8, 1);
                x.beginPath(); x.moveTo(128, y - h);
                for (let k = 0; k <= m * 2; k++) {
                    const u = k / (m * 2) * 2 - 1;
                    const edge = y - h * .30 * (1 - u * u) + (k % 2 ? h * any(.10, .34) : 0) + Math.abs(u) * h * .16;
                    x.lineTo(128 + u * wide, edge + tilt * u);
                }
                x.closePath(); x.fill();
            }
            x.globalAlpha = 1;
        };

        const DRAW = {
            pine(cell) { stroke(128, 254, 128, 40, 10, 3, .95); skirts(9, 212, 44, cell ? 66 : 76, 12, 38, .86); },
            spruce() { stroke(128, 254, 128, 30, 7, 2, .95); skirts(12, 232, 26, 44, 6, 34, .88); },
            redwood() {
                stroke(128, 254, 128, 10, 17, 3, .95);
                for (let i = 0; i < 20; i++) {
                    const t = i / 19, y = lerp(150, 12, t), L = lerp(30, 7, t);
                    for (const s of [-1, 1]) {
                        stroke(128, y, 128 + s * L * any(.7, 1.2), y + any(4, 12), 6, 2, .8, s * -4);
                        dab(128 + s * L * .7, y + 6, lerp(12, 5, t), .55);
                    }
                }
            },
            oak() {
                stroke(128, 254, 122, 150, 15, 9, .95, 4);
                for (const [a, b] of [[70, 112], [104, 84], [150, 80], [190, 116]]) stroke(123, 160, a, b, 8, 3, .95, any(-9, 9));
                for (let i = 0; i < 46; i++) { const a = any(0, TAU), r = Math.sqrt(rnd()); dab(128 + Math.cos(a) * r * 86, 104 + Math.sin(a) * r * 52, any(11, 23), .5); }
            },
            joshua(cell) {
                const spikes = (X, Y, r) => {
                    for (let i = 0; i < 26; i++) {
                        const a = any(-Math.PI * 1.12, .12 * Math.PI);
                        stroke(X, Y, X + Math.cos(a) * r * any(.7, 1.1), Y + Math.sin(a) * r * any(.7, 1.1), 3.4, .8, .95);
                    }
                };
                const arm = (ax, ay, bx, by, w) => { stroke(ax, ay, bx, by, w, w * .8, .98, any(-6, 6)); spikes(bx, by, 24); };
                stroke(128, 254, 126, 168, 15, 11, .98, 3);
                stroke(126, 170, 84, 116, 10, 8, .98, -8); stroke(126, 170, 164, 104, 10, 8, .98, 9);
                arm(84, 116, 60, 72, 7); arm(84, 116, 108, 58, 7); arm(164, 104, 150, 46, 7); arm(164, 104, 200, 66, 7);
                if (cell === 7) arm(126, 170, 212, 132, 7);
            },
            cholla() {
                stroke(128, 254, 128, 196, 11, 9, .95);
                for (const [a, b, c2, d] of [[128, 200, 90, 150], [128, 200, 128, 120], [128, 200, 168, 146], [90, 150, 66, 104],
                    [90, 150, 106, 92], [128, 120, 112, 60], [128, 120, 150, 66], [168, 146, 192, 98], [168, 146, 164, 86]]) {
                    stroke(a, b, c2, d, 20, 17, .8);
                    for (let i = 0; i < 30; i++) {
                        const t = rnd(), an = any(0, TAU), X = lerp(a, c2, t), Y = lerp(b, d, t);
                        stroke(X, Y, X + Math.cos(an) * 16, Y + Math.sin(an) * 16, 1.6, .5, .75);
                    }
                }
            },
            shrub() {
                for (let i = 0; i < 34; i++) {
                    const a = any(-Math.PI * .96, -Math.PI * .04), r = any(50, 104);
                    stroke(128 + any(-16, 16), 252, 128 + Math.cos(a) * r * 1.08, 252 + Math.sin(a) * r * .82, 3.4, 1, .85, any(-8, 8));
                    dab(128 + Math.cos(a) * r, 250 + Math.sin(a) * r * .78, any(9, 17), .5);
                }
            },
            grass() { for (let i = 0; i < 44; i++) { const X = any(60, 196), h = any(70, 190); stroke(X, 254, X + any(-38, 46), 254 - h, 3.6, .8, .9, any(-12, 12)); } },
            rock(cell) {
                const P = cell === 14 ? [[40, 254], [52, 190], [92, 146], [142, 132], [190, 164], [216, 216], [222, 254]]
                    : [[60, 254], [64, 176], [96, 96], [136, 78], [170, 120], [184, 190], [196, 254]];
                x.globalAlpha = .62;
                x.beginPath(); P.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](p[0], p[1])); x.closePath(); x.fill();
                x.globalAlpha = 1;
                for (let i = 1; i < P.length; i++) stroke(...P[i - 1], ...P[i], 3.2, 2.2, .95);
                stroke(P[2][0], P[2][1], P[2][0] + 14, 250, 5, 2, .55, 6);
                stroke(P[4][0] - 14, P[4][1] + 4, P[4][0] - 34, 248, 9, 3, .4, -6);
                for (let i = 0; i < 8; i++) dab(any(150, 196), any(196, 244), any(8, 16), .3);
            },
            palm() {
                stroke(134, 254, 122, 58, 9, 6, .95, -8);
                for (let i = 0; i < 13; i++) {
                    const a = lerp(-Math.PI * 1.18, Math.PI * .18, i / 12), r = any(54, 72);
                    const X = 122 + Math.cos(a) * r, Y = 60 + Math.sin(a) * r * .62 + 20;
                    stroke(122, 58, X, Y, 6, 1.2, .95, Math.cos(a) > 0 ? -14 : 14);
                    for (let k = 0; k < 5; k++) {
                        const t = (k + 1) / 6;
                        stroke(lerp(122, X, t), lerp(58, Y, t) - 6, lerp(122, X, t) + Math.cos(a) * 7, lerp(58, Y, t) + 12, 2.4, .8, .8);
                    }
                }
                dab(122, 72, 12, .7);
            },
            sycamore() {
                stroke(128, 254, 134, 130, 13, 7, .95, -6);
                for (const [a, b] of [[74, 92], [110, 52], [166, 48], [196, 96]]) stroke(133, 150, a, b, 7, 2, .95, any(-10, 10));
                for (let i = 0; i < 60; i++) { const a = any(0, TAU), r = Math.sqrt(rnd()); dab(134 + Math.cos(a) * r * 80, 86 + Math.sin(a) * r * 66, any(8, 17), .42); }
            },
            yucca() {
                for (let i = 0; i < 34; i++) { const a = lerp(-Math.PI, 0, i / 33); stroke(128, 240, 128 + Math.cos(a) * any(46, 62), 240 + Math.sin(a) * any(50, 66), 4.4, .8, .95); }
                stroke(128, 236, 131, 70, 4, 3, .95);
                for (let i = 0; i < 26; i++) dab(131 + any(-13, 13), any(26, 104), any(5, 9), .7);
            },
            house(cell) {
                x.globalAlpha = .55; x.fillRect(56, 176, 144, 78);
                x.globalAlpha = .95; x.beginPath();
                const roof = cell === 20 ? [[42, 180], [128, 118], [214, 180]] : [[48, 180], [74, 136], [182, 136], [208, 180]];
                roof.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](p[0], p[1])); x.closePath(); x.fill();
                x.clearRect(76, 200, 24, 26); x.clearRect(154, 200, 24, 26);
                stroke(56, 176, 56, 254, 3, 3); stroke(200, 176, 200, 254, 3, 3);
            },
            reed() {
                for (let i = 0; i < 30; i++) {
                    const X = any(50, 206), h = any(90, 220);
                    stroke(X, 254, X + any(-14, 26), 254 - h, 2.6, 1, .9, any(-6, 6));
                    if (i % 4 === 0) stroke(X + 8, 254 - h, X + 9, 254 - h + 26, 8, 7, .85);
                }
            }
        };

        x.fillStyle = '#fff';
        for (const name in DRAW) for (const i of CELLS[name]) {
            x.save();
            x.translate(i % SHEET.across * CELL, (i / SHEET.across | 0) * CELL);
            x.beginPath(); x.rect(2, 2, CELL - 4, CELL - 3); x.clip();
            seed = i * 977 + 5;
            DRAW[name](i);
            x.restore();
        }
        return c;
    }

    /* =========================================================================
       THE GRAPHICS CARD'S PAPERWORK
       ========================================================================= */
    const HEAD = '#version 300 es\nprecision highp float;precision highp int;\n';
    const rest = ms => new Promise(r => setTimeout(r, ms));

    /** Builds [vertex, fragment] pairs off to the side while the page carries on.
        Asking whether one is ready is what makes a browser stop and wait for it
        (over a second in Zen, for the standing land), so nothing asks until the
        browser says it is done, and never waits longer than four seconds to hear. */
    async function programs(gl, pairs) {
        const quiet = gl.getExtension('KHR_parallel_shader_compile'), by = performance.now() + 4000;
        const begun = pairs.map(([v, f]) => {
            const p = gl.createProgram();
            const parts = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([type, text]) => {
                const s = gl.createShader(type);
                gl.shaderSource(s, HEAD + text); gl.compileShader(s); gl.attachShader(p, s);
                return s;
            });
            gl.linkProgram(p);
            return { p, parts };
        });
        gl.flush();
        const out = [];
        for (const { p, parts } of begun) {
            while (quiet && !gl.getProgramParameter(p, quiet.COMPLETION_STATUS_KHR) && performance.now() < by) await rest(12);
            if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(parts.map(s => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p));
            const U = {};
            for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) {
                const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
                U[name] = gl.getUniformLocation(p, name);
            }
            out.push({ p, U });
            await rest(0);
        }
        return out;
    }

    /** A picture handed to the graphics card, with smaller copies for when it is seen small. */
    function texture(gl, picture) {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
        for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
        if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        return t;
    }

    /* =========================================================================
       THE NUMBER OF A YEAR, in grains of sand. Every grain has a place in the last
       photograph and a place in the number. The first is the same for every year;
       the second is a dot picked at random from the number as it is really lettered.
       ========================================================================= */
    const DIGITS = { wide: 640, high: 260 }, NUMERALS = '700 270px "National Park"';
    function numerals(gl, years, grains) {
        const { wide, high } = DIGITS, out = new Map(), rows = new Float32Array(grains * 4);
        for (let i = 0; i < grains; i++) rows.set([i * .618034 % 1, i * .754878 % 1, hash(i + .21), hash(i + .83)], i * 4);
        const store = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
        const from = store(rows), canvas = document.createElement('canvas');
        canvas.width = wide; canvas.height = high;
        const c = canvas.getContext('2d', { willReadFrequently: true });
        c.font = `${NUMERALS}, "Alegreya Sans"`; c.textAlign = 'center';
        for (const year of years) {
            c.clearRect(0, 0, wide, high);
            c.fillText(year, wide / 2, 222, wide - 10);
            const { data } = c.getImageData(0, 0, wide, high), inside = [], rest = new Float32Array(grains * 2);
            for (let i = 0; i < wide * high; i++) if (data[i * 4 + 3] > 120) inside.push(i);
            for (let i = 0; i < grains; i++) {
                const at = inside[Math.floor(hash(i * 1.31 + .5) * inside.length)];
                rest[i * 2] = (at % wide + hash(i + .4)) / wide; rest[i * 2 + 1] = ((at / wide | 0) + hash(i + .9)) / high;
            }
            const box = gl.createVertexArray(), to = store(rest);
            gl.bindVertexArray(box);
            [[from, 4], [to, 2]].forEach(([b, size], k) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, size, gl.FLOAT, false, 0, 0); });
            out.set(year, box);
        }
        gl.bindVertexArray(null);
        return out;
    }

    return { hash, seedOf, rgb, css, mix, plantsAlong, plantSheet, SHEET, programs, texture, numerals, NUMERALS, DIGITS };
})();
