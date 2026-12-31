/**
 * One hike's ground, unpacked (data/lands/NN.land).
 *
 * This runs as a WORKER, on a thread of its own, so nothing on the page ever
 * waits for it. hike.html names the file inside a <template>, which is how the
 * version stamper reaches it; scripts/land.js starts it.
 *
 * A .land file is about 0.3 MB and holds the height of the ground (a wavelet,
 * coarse to fine, like a very careful JPEG), the air photo, tree heights and
 * water, the trail, the names, the roads and what the rock is. Everything else
 * is worked out here, from those, by the same rules for every hike. What each
 * byte means is in tools/land/README.md: change the two together.
 *
 * In:  the file's bytes. Out: { land } with every picture ready for the graphics
 * chip, or { error }.
 */

const HX = 2048, HY = 1024;     // the heights: one for every spot of a 2:1 sheet
const MX = 1024, MY = 512;      // trees, water, open sky and the trail's glow
const WALK = 1400;              // points the trail is laid out in, evenly spaced

// The wavelet's own constants (CDF 9/7, the one JPEG 2000 uses)
const LIFT_A = -1.586134342, LIFT_B = -0.05298011854, LIFT_C = 0.8829110762;
const LIFT_D = 0.4435068522, SCALE = 1.149604398;
// how coarsely each level was rounded off when the file was written
const STEP = [[1, 1, 1.6], [0.7, 0.7, 1.1], [0.5, 0.5, 0.8], [0.35, 0.35, 0.5], [0.25, 0.25, 0.35], [0.2, 0.2, 0.3]];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

const gunzip = bytes =>
    new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();

/** Puts one level of detail back into the top-left w x h corner of a plane: along the rows, then down the columns. */
function restore(plane, stride, w, h) {
    const w2 = w >> 1, h2 = h >> 1;
    const row = new Float32Array(w);
    for (let y = 0; y < h; y++) {
        const o = y * stride;
        for (let i = 0; i < w2; i++) {
            row[2 * i] = plane[o + i] * SCALE;
            row[2 * i + 1] = plane[o + w2 + i] / SCALE;
        }
        for (let i = 0; i < w; i += 2) row[i] -= LIFT_D * (row[i + 1] + row[i ? i - 1 : 1]);
        for (let i = 1; i < w; i += 2) row[i] -= LIFT_C * (row[i - 1] + row[i + 1 < w ? i + 1 : w - 2]);
        for (let i = 0; i < w; i += 2) row[i] -= LIFT_B * (row[i + 1] + row[i ? i - 1 : 1]);
        for (let i = 1; i < w; i += 2) row[i] -= LIFT_A * (row[i - 1] + row[i + 1 < w ? i + 1 : w - 2]);
        plane.set(row, o);
    }
    // the columns, a whole row at a time, so the memory is read in order
    const even = new Float32Array(w * h2), odd = new Float32Array(w * h2);
    for (let y = 0; y < h2; y++) {
        const a = y * stride, b = (y + h2) * stride, c = y * w;
        for (let x = 0; x < w; x++) {
            even[c + x] = plane[a + x] * SCALE;
            odd[c + x] = plane[b + x] / SCALE;
        }
    }
    const lift = (to, from, k, back) => {
        for (let y = 0; y < h2; y++) {
            const c = y * w;
            const n = back ? (y ? c - w : c) : (y < h2 - 1 ? c + w : c);
            for (let x = 0; x < w; x++) to[c + x] -= k * (from[c + x] + from[n + x]);
        }
    };
    lift(even, odd, LIFT_D, true);
    lift(odd, even, LIFT_C, false);
    lift(even, odd, LIFT_B, true);
    lift(odd, even, LIFT_A, false);
    for (let y = 0; y < h2; y++) {
        plane.set(even.subarray(y * w, y * w + w), 2 * y * stride);
        plane.set(odd.subarray(y * w, y * w + w), (2 * y + 1) * stride);
    }
}

/** The height of the ground in metres, HX x HY of them. */
function heights(buffer, head) {
    const coarse = new Uint16Array(buffer, 0, 32 * 16);
    const detail = new Int8Array(buffer, 1024);
    const plane = new Float32Array(HX * HY);
    const tooBig = new Map(head.big);      // the few steps that do not fit in one byte
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 32; x++) plane[y * HX + x] = coarse[y * 32 + x] / 4 + head.base;
    }
    let n = 0;
    for (let level = 5; level >= 0; level--) {
        const w = HX >> (level + 1), h = HY >> (level + 1);
        if (level >= head.cut) {
            for (let k = 0; k < 3; k++) {
                const size = head.q * STEP[level][k], ox = k === 1 ? 0 : w, oy = k === 0 ? 0 : h;
                for (let y = 0; y < h; y++) {
                    const o = (y + oy) * HX + ox;
                    for (let x = 0; x < w; x++, n++) {
                        let v = detail[n];
                        if (v === 127) v = tooBig.get(n) ?? v;
                        if (v) plane[o + x] = v * size;
                    }
                }
            }
        }
        restore(plane, HX, w * 2, h * 2);
    }
    return plane;
}

/** How much of the sky each place can see: look out in twelve directions and find the highest thing in the way. */
function openSky(H, metresPerCell) {
    const N = MX * MY, ground = new Float32Array(N), sky = new Uint8Array(N), blocked = new Float32Array(N);
    for (let y = 0; y < MY; y++) {
        for (let x = 0; x < MX; x++) {
            const a = 2 * y * HX + 2 * x;
            ground[y * MX + x] = (H[a] + H[a + 1] + H[a + HX] + H[a + HX + 1]) / 4;
        }
    }
    const REACH = [1.5, 3, 6, 11, 20, 36, 64];
    for (let d = 0; d < 12; d++) {
        const angle = (d + 0.5) * Math.PI / 6;
        const steps = REACH
            .map(r => [Math.round(Math.cos(angle) * r), Math.round(Math.sin(angle) * r)])
            .filter(s => s[0] || s[1]);
        const per = steps.map(s => 1 / (Math.hypot(s[0], s[1]) * metresPerCell));
        for (let y = 0; y < MY; y++) {
            for (let x = 0; x < MX; x++) {
                const i = y * MX + x, z = ground[i];
                let steepest = 0;
                for (let k = 0; k < steps.length; k++) {
                    const a = x + steps[k][0], b = y + steps[k][1];
                    if (a < 0 || b < 0 || a >= MX || b >= MY) break;
                    const t = (ground[b * MX + a] - z) * per[k];
                    if (t > steepest) steepest = t;
                }
                blocked[i] += steepest / Math.sqrt(1 + steepest * steepest);
            }
        }
    }
    for (let i = 0; i < N; i++) sky[i] = clamp(255 * (1 - blocked[i] / 12 * 1.35), 0, 255);
    return sky;
}

async function pixels(blob, w, h) {
    const picture = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
    const pen = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    pen.drawImage(picture, 0, 0, w, h);
    picture.close();
    return pen.getImageData(0, 0, w, h).data;
}

/**
 * The trail, resting on the ground.
 *
 * `head.b` lists where a new PIECE begins: the recorder was paused there, so the
 * walk skips the gap and no line may ever cross it. `runs` hands the pieces back
 * as [first, last], to be drawn one at a time.
 *
 * @returns {walk, runs}: walk holds x, height, z and the share of the way along
 *          (0 to 1) for each of WALK points.
 */
function layTrail(head, H) {
    const steps = head.t, U = [], V = [];
    for (let k = 0, u = 0, v = 0; k < steps.length; k += 2) {
        u += steps[k];
        v += steps[k + 1];
        U.push(u / 16384);
        V.push(v / 16384);
    }
    const starts = new Set(head.b || []);
    const along = [0], piece = [0];
    for (let k = 1; k < U.length; k++) {
        const jump = starts.has(k);
        piece.push(piece[k - 1] + (jump ? 1 : 0));
        along.push(along[k - 1] + (jump ? 0 : Math.hypot((U[k] - U[k - 1]) * 2, V[k] - V[k - 1])));
    }
    const total = along[along.length - 1];
    const walk = new Float32Array(WALK * 4), own = [];
    for (let k = 0, b = 0; k < WALK; k++) {
        const want = total * k / (WALK - 1);
        while (b < U.length - 2 && along[b + 1] < want) b++;
        own.push(piece[b + 1]);
        const f = clamp((want - along[b]) / Math.max(1e-9, along[b + 1] - along[b]), 0, 1);
        const u = U[b] + (U[b + 1] - U[b]) * f, v = V[b] + (V[b + 1] - V[b]) * f;
        // on top of the highest ground around the spot, so no bump can hide it
        let y = 0;
        for (let a = -2; a <= 2; a++) {
            for (let e = -2; e <= 2; e++) {
                y = Math.max(y, H[clamp(Math.round(v * HY - 0.5) + a, 0, HY - 1) * HX + clamp(Math.round(u * HX - 0.5) + e, 0, HX - 1)]);
            }
        }
        walk.set([u * 2 - 1, y + 0.0012, v - 0.5, k / (WALK - 1)], k * 4);
    }
    // two passes that lift a dip between two neighbours, never across a gap
    for (let pass = 0; pass < 2; pass++) {
        for (let k = 1; k < WALK - 1; k++) {
            if (own[k - 1] === own[k + 1]) {
                walk[k * 4 + 1] = Math.max(walk[k * 4 + 1], (walk[k * 4 - 3] + walk[k * 4 + 5]) / 2);
            }
        }
    }
    const runs = [];
    for (let k = 0, first = 0; k < WALK; k++) {
        if (k === WALK - 1 || own[k + 1] !== own[k]) {
            if (k > first) runs.push([first, k]);
            first = k + 1;
        }
    }
    return { walk, runs };
}

/**
 * The light the trail throws on the ground beside it: how near the trail each spot
 * is, and how far along the trail that is, so the light can come on with the pen.
 */
function trailGlow(walk) {
    const glow = new Uint8Array(MX * MY * 2), R = 20;
    for (let k = 0; k < WALK; k += 2) {
        const cx = (walk[k * 4] * 0.5 + 0.5) * MX, cy = (walk[k * 4 + 2] + 0.5) * MY;
        const x0 = Math.max(0, cx - R | 0), x1 = Math.min(MX - 1, cx + R | 0);
        const y0 = Math.max(0, cy - R | 0), y1 = Math.min(MY - 1, cy + R | 0);
        for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
                const d = ((x - cx) ** 2 + (y - cy) ** 2) / (R * R);
                if (d >= 1) continue;
                const v = 255 * (1 - d) ** 3 * 0.9 | 0, i = (y * MX + x) * 2;
                if (v > glow[i] + 3) { glow[i] = v; glow[i + 1] = 255 * walk[k * 4 + 3]; }
            }
        }
    }
    return glow;
}

/** A tree stands wherever one spot is taller than everything around it. x, ground height, z and the tree's own height for each. */
function plantTrees(canopy, H, head, metresPerUnit) {
    const near = head.W / MX < 1.3 ? 2 : 1, SHORTEST = 1.8, MOST = 45000;
    const found = [];
    const scatter = x => { const q = Math.sin(x * 127.1 + 311.7) * 43758.5453; return q - Math.floor(q); };
    for (let y = near; y < MY - near; y++) {
        for (let x = near; x < MX - near; x++) {
            const v = canopy[y * MX + x];
            if (v < SHORTEST) continue;
            let tallest = true;
            for (let a = -near; a <= near && tallest; a++) {
                for (let e = -near; e <= near; e++) {
                    if (!a && !e) continue;
                    const q = canopy[(y + a) * MX + x + e];
                    if (q > v || (q === v && (a < 0 || (!a && e < 0)))) { tallest = false; break; }
                }
            }
            if (tallest) found.push(x, y, v);
        }
    }
    const count = Math.min(found.length / 3, MOST), skip = found.length / 3 / Math.max(1, count);
    const trees = new Float32Array(count * 4);
    for (let k = 0; k < count; k++) {
        const j = Math.floor(k * skip) * 3;
        const u = (found[j] + 0.2 + 0.6 * scatter(k)) / MX, v = (found[j + 1] + 0.2 + 0.6 * scatter(k + 0.5)) / MY;
        trees.set([u * 2 - 1, H[Math.floor(v * HY) * HX + Math.floor(u * HX)], v - 0.5, found[j + 2] / metresPerUnit], k * 4);
    }
    return trees;
}

async function unpack(buffer) {
    const view = new DataView(buffer);
    if (view.getUint32(0) !== 0x4c414e44) throw new Error('not a land file');
    const headSize = view.getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(await gunzip(new Uint8Array(buffer, 8, headSize))));
    let at = 8 + headSize;
    const [groundPart, airPart, greyPart] = [0, 1, 2].map(k => {
        const part = new Uint8Array(buffer, at, head.n[k]);
        at += head.n[k];
        return part;
    });
    const airComing = createImageBitmap(new Blob([airPart], { type: 'image/avif' }),
        { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const greyComing = pixels(new Blob([greyPart], { type: 'image/avif' }), MX, MY * 2);

    // Heights are kept in the land's own unit (half its width) above its lowest
    // spot: the same unit as x and z, so nothing is ever stretched.
    const H = heights(await gunzip(groundPart), head);
    const metresPerUnit = head.W / 2;
    const sky = openSky(H, head.W / MX);
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < H.length; i++) {
        if (H[i] < low) low = H[i];
        if (H[i] > high) high = H[i];
    }
    for (let i = 0; i < H.length; i++) H[i] = (H[i] - low) / metresPerUnit;

    // open sky, tree height and water, one to a colour of a single picture
    const grey = await greyComing, N = MX * MY;
    const cover = new Uint8Array(N * 4), canopy = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        const tree = grey[i * 4] < 5 ? 0 : grey[i * 4], water = grey[(i + N) * 4];
        cover[i * 4] = sky[i];
        cover[i * 4 + 1] = tree;
        cover[i * 4 + 2] = water < 24 ? 0 : water;
        cover[i * 4 + 3] = 255;
        canopy[i] = tree / 4;
    }
    const { walk, runs } = layTrail(head, H);
    return {
        head, low, high, metresPerUnit, heights: H, cover, walk, runs,
        glow: trailGlow(walk), trees: plantTrees(canopy, H, head, metresPerUnit), air: await airComing
    };
}

onmessage = async event => {
    try {
        const land = await unpack(event.data);
        // handed over, not copied: these are megabytes
        postMessage({ land }, [land.heights.buffer, land.cover.buffer, land.walk.buffer,
            land.glow.buffer, land.trees.buffer, land.air]);
    } catch (error) {
        postMessage({ error: String(error) });
    }
};
