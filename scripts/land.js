/**
 * The standing land: the hike page's map stands up as the real ground, and lies
 * back down into itself.
 *
 * hike-detail.js opens this once the page has settled, and owns the FLAT and
 * STANDING tabs, which are there from the start. It hands over the page's two
 * Leaflet maps, the brass rail and the day's facts, and nothing in here shows until
 * the land is asked to stand. If any of it fails, open() fails, the tabs go, and
 * the page is the flat one it always was.
 *
 * ONE MOVEMENT. `v` runs from 0, the flat map, to 1, the land standing, and every
 * part of the picture is worked out from `v` alone. So lying down is the same
 * film backwards, and it can be turned round at any moment. In the first few
 * hundredths nothing has moved yet: that is where the page's own map and its copy
 * in here change places, unseen.
 *
 * THE FIRST TIME IS DIFFERENT (Danny, December 2026). Once per hike per visit, the
 * first press on STANDING sends the hike's first slide to the window (land-photo.js),
 * where it turns to sand. The sand settles as the land; then the trail draws itself,
 * the same pen draws the climb below the map, and the light goes through the hours of
 * the walk and comes to rest where the almanac's sun stands. The mountain is whole
 * after about five seconds, the trail after about nine, and the finale below ends at
 * about twelve: he has seen it, and that is right. It has a clock of its own, `t`, and `v` stands at 1 throughout. TOPO, AERIAL,
 * the rail, the sun and a press on the land hurry it along; FLAT stops it.
 * There is no pause between the photo landing and the first grain: he asked for one
 * movement, so the heavy work is done before the photo leaves (see reveal()).
 * Nobody can take hold of the land before the sand is down, and the lesson waits for
 * the pen and the finale. See reveal(), and ATLAS_CONFIG.SAND_HIKES for which hikes have it.
 *
 * THE AERIAL IS THE FINALE (Danny, December 2026). Every hike lies flat as the whole
 * survey, and rises, or settles out of the sand, as the survey too. Only when that is
 * done does the brass rail sweep across and uncover the aerial (`unveil`). Every press
 * on STANDING ends that way, wherever the rail was before; a hand on the rail or its
 * tabs after the press calls it off. Lying down, the rail brings the survey back.
 *
 * NO STUTTER. Danny saw one on his private page, and the cures are the reason for
 * most of what looks fussy here (December 2026):
 *   - the drawing programs are built early, off to the side (land-ground.js);
 *   - rehearse() draws the whole movement once, unseen, while the map lies flat, and
 *     the sand as well, because a graphics chip does hidden work the first time it is asked;
 *   - how sharp the picture is gets settled there, so it never changes on show;
 *   - `rest()` spreads the heavy steps out, and gives way to a hand that is using the
 *     page, though not for long: a mouse that never stopped once held it all up for
 *     46 seconds. Somebody who has already pressed STANDING comes first (`hurry`), and
 *     while the photo is in the air nothing heavy happens at all;
 *   - pictures come at an even beat of about 60 a second (`every`).
 * Time it in Zen as well as Chrome: headless Chrome hid a freeze of 1.8 seconds.
 *
 * NO WASTE. Flat, nothing here runs. Standing, it stops as soon as nothing moves,
 * and while it is off screen or in a hidden tab.
 *
 * The parts: land-unpack.js (a worker), land-ground.js (what it is made of),
 * land-maps.js (the flat maps under it), land-light.js (the sun) and land-hand.js
 * (turning it, coming closer, sliding it). The look and
 * the timing were settled on Danny's private page. Retune by eye, not argument.
 */
const AtlasLand = (() => {
    const { Ground, HX, HY, DEPTH, V3, M4, clamp, lerp, sstep, hex, linear } = LandGround;

    const UP = 3.1, DOWN = 2.9;       // seconds to stand, and to lie down
    const SWEEP = 1.7, UNVEIL = 2.6;  // seconds a tab takes to sweep the rail across the standing land, and the finale
    const EYE = 0.50;                 // the eye's angle of view, in radians
    const SWAY = Math.PI / 0.16;      // seconds of one slow turn aside and back, once it stands
    const FAIR = 6;                   // ms a picture may cost. A screen gives 16; a laptop on battery needs the rest
    const HEAVY = 40;                 // ms at which a computer gets the switch without the movement
    // The first standing, in seconds from the photo's landing: the sand begins to fall, the
    // mountain is whole and the pen starts, the pen is done, and the light has come to rest.
    // It begins before the landing because the first grains part too gently to be seen, and
    // half a second of that looked like a photo that had stuck.
    const FALL = -0.4, FALLING = 4.3, WHOLE = FALL + FALLING * 0.93, DRAWN = WHOLE + 4.4, SETTLED = DRAWN + 4.2;
    const HURRY = 3;                  // how much faster a hurried one runs
    const GIVE = 0.7;                 // how much of the way the eye stands back for a turned land: 1 is always whole, 0 never moves
    const PAPER = hex('#fbf6e8').map(v => v / 255);

    const ease = u => { u = clamp(u); return u * u * u * (u * (u * 6 - 15) + 10); };
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const feet = n => Math.round(n).toLocaleString('en-US');

    /* ===================== fetching one land ===================== */

    /** The file, asked for once more if the first ask is dropped, like every record of the Atlas (see fetchRecord). */
    async function fetchLand(url) {
        const ask = async options => {
            const response = await fetch(url, options);
            if (!response.ok) throw new Error(`Failed to load ${url}: ${response.status}`);
            return response.arrayBuffer();
        };
        try { return await ask(); } catch (error) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            return ask({ cache: 'reload' });
        }
    }

    /** Unpacked on a thread of its own, which is let go as soon as it has answered. */
    function unpack(buffer, script) {
        return new Promise((resolve, reject) => {
            const worker = new Worker(script);
            worker.onmessage = ({ data }) => { worker.terminate(); data.land ? resolve(data.land) : reject(new Error(data.error)); };
            worker.onerror = () => { worker.terminate(); reject(new Error('the land could not be unpacked')); };
            worker.postMessage(buffer, [buffer]);
        });
    }

    /* ===================== the survey sheet's own printing ===================== */

    /**
     * What is printed on the survey side: the roads, and the numbers along every
     * fifth height line, reading uphill as on any survey sheet.
     */
    async function drawSheet(land, interval, rest) {
        const W = 4096, H = 2048, { head, heights, walk, low, metresPerUnit } = land;
        const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
        const pen = canvas.getContext('2d');
        pen.lineJoin = pen.lineCap = 'round';

        // a path, a track, a road, a highway: how wide its casing and its filling are
        const ROADS = [[3.6, 0], [9, 4.5], [13, 7], [17, 10]];
        for (const filling of [0, 1]) {
            for (const [kind, line] of head.r) {
                if (!ROADS[kind][filling]) continue;
                pen.setLineDash(kind || filling ? [] : [22, 15]);
                pen.lineWidth = ROADS[kind][filling];
                pen.strokeStyle = filling ? (kind > 2 ? 'rgb(226,164,96)' : 'rgb(252,244,222)') : 'rgba(74,60,46,.92)';
                pen.beginPath();
                for (let i = 0, u = 0, v = 0; i < line.length; i += 2) {
                    u += line[i];
                    v += line[i + 1];
                    pen[i ? 'lineTo' : 'moveTo'](u / 4096 * W, v / 4096 * H);
                }
                pen.stroke();
            }
        }
        pen.setLineDash([]);
        await rest();

        const taken = [];
        const free = (a, b, c, d) => {
            if (a < 60 || b < 40 || c > W - 60 || d > H - 40) return false;
            if (taken.some(q => a < q[2] && c > q[0] && b < q[3] && d > q[1])) return false;
            taken.push([a, b, c, d]);
            return true;
        };
        for (let k = 0; k < walk.length; k += 26 * 4) {
            const x = (walk[k] * 0.5 + 0.5) * W, y = (walk[k + 2] + 0.5) * H;
            taken.push([x - 16, y - 16, x + 16, y + 16]);
        }
        const scatter = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
        const every = interval * 5 / 3.28084, cell = head.W / HX, perLine = {}, placed = [];
        const near = (list, u, v, d) => list.some(p => Math.hypot(p[0] - u, (p[1] - v) / 2) < d);
        for (let k = 0; k < 2600; k++) {
            const u = 0.05 + 0.90 * scatter(k * 1.31 + 7), v = 0.08 + 0.84 * scatter(k * 2.17 + 3);
            const i = Math.floor(v * HY) * HX + Math.floor(u * HX), level = (heights[i] * metresPerUnit + low) / every, n = Math.round(level);
            const across = (heights[i + 4] - heights[i - 4]) * metresPerUnit / (8 * cell);
            const down = (heights[i + 4 * HX] - heights[i - 4 * HX]) * metresPerUnit / (8 * cell);
            const steep = Math.hypot(across, down);
            if (steep < 0.05 || steep > 0.75 || Math.abs(level - n) * every / steep > cell * 1.6) continue;
            const mine = perLine[n] ||= [];
            if (mine.length >= 3 || near(mine, u, v, 0.22) || near(placed, u, v, 0.05)) continue;
            const angle = Math.atan2(across, -down);      // along the line, its top pointing uphill
            if (Math.cos(angle) < -0.15) continue;
            const x = u * W, y = v * H;
            if (!free(x - 78, y - 46, x + 78, y + 46)) continue;
            mine.push([u, v]);
            placed.push([u, v]);
            pen.save();
            pen.translate(x, y + 19);
            if (Math.abs(angle) <= 1.6) pen.rotate(angle);
            pen.font = '600 56px "Alegreya Sans"';
            pen.textAlign = 'center';
            pen.lineWidth = 12;
            pen.strokeStyle = 'rgba(247,239,219,.88)';
            pen.strokeText(feet(n * every * 3.28084), 0, 0);
            pen.fillStyle = '#8a5a30';
            pen.fillText(feet(n * every * 3.28084), 0, 0);
            pen.restore();
        }
        return canvas;
    }

    /** "Navajo Sandstone, 166 to 198 million years old", from the geologists' own dates in millions of years. */
    function rockLabel([, name, young, old]) {
        const round = v => (v >= 100 ? Math.round(v / 5) * 5 : v >= 10 ? Math.round(v) : v >= 1 ? +v.toFixed(1) : 0);
        const billion = v => +(v / 1000).toFixed(1);
        const age = young == null ? ''
            : old < 0.02 ? 'laid down since the last ice age'
            : old < 1 ? 'less than a million years old'
            : round(young) === round(old) ? `about ${round(old)} million years old`
            : old >= 1000 ? (young >= 1000 ? `${billion(young)}` : `${round(young)} million`) + ` to ${billion(old)} billion years old`
            : young < 1 ? `less than ${round(old)} million years old`
            : `${round(young)} to ${round(old)} million years old`;
        const plain = name.replace(/[\s,;:]+(and|or|with|of)?$/, '').replace(/(plutonic|metamorphic|sedimentary|volcanic)$/i, '$1 rocks');
        return age ? `${plain}, ${age}` : plain;
    }

    /* ===================== the stage ===================== */

    /**
     * Makes a hike's land ready behind its flat map.
     *
     * @param desk.hike, desk.track   the record, and its data/tracks file
     * @param desk.ink                the year's ink, '#rrggbb'
     * @param desk.times, desk.sky    see LandLight.day
     * @param desk.sheets             the page's two maps, see LandMaps
     * @param desk.rail               { at, ends, owned, set, share, sweep }: the page's own brass rail, in percent;
     *                                `share` is how much of the window is survey, 0 to 1
     * @param desk.scale              repaints the page's own scale bar
     * @param desk.worker             the address of land-unpack.js
     * @param desk.inkDry             a promise: the trail has finished drawing itself on the flat map
     * @param desk.hurry              true once somebody has pressed STANDING and is waiting
     * @param desk.pose               shows on the tabs which way the land has been asked to go
     * @param desk.opening            this hike's first standing (land-photo.js), or null if it has had it
     * @param desk.traced             a promise: as inkDry, whether or not anybody is waiting
     * @param desk.inkClimb           draws this much of the climb below the map, 0 to 1; null fades it away first
     * @param desk.letGo              the dot on the trail is gone: clear the mark on the shape of the day too
     * @param desk.lost               called if the graphics chip is taken away later
     * @param desk.wanted             false once the page has moved on to another hike
     * @throws whenever the land cannot be shown, for whatever reason
     */
    async function open(desk) {
        const $ = id => document.getElementById(id);
        const stage = $('stage'), { hike, rail, opening } = desk;
        const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

        const canvas = document.createElement('canvas'), words = document.createElement('canvas');
        // a computer that would have to draw this without a graphics chip is told no here
        const gl = canvas.getContext('webgl2', {
            antialias: true, alpha: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true
        });
        if (!gl) throw new Error('this computer cannot draw the land');

        const quit = new AbortController(), { signal } = quit;
        const listen = (el, type, fn, more = {}) => el.addEventListener(type, fn, { signal, ...more });
        const check = () => { if (signal.aborted || !desk.wanted()) throw new Error('the page has moved on'); };

        // Heavy steps wait for a moment when nobody is using the page: a second and a
        // half of waiting in all, and none for somebody who is waiting for the land
        let touched = 0, patience = 1500, drawn = 0;
        ['pointermove', 'pointerdown', 'wheel', 'keydown', 'scroll'].forEach(type =>
            listen(window, type, () => { touched = performance.now(); }, { passive: true, capture: true }));
        const rest = async () => {
            while (opening?.inAir) await frame();
            if (!desk.hurry() || performance.now() - drawn > 10) await frame();
            while (!desk.hurry() && patience > 0 && performance.now() - touched < 250) {
                const since = performance.now();
                await frame();
                patience -= performance.now() - since;
            }
            drawn = performance.now();
            check();
        };

        // how fast this screen asks for pictures, listened to while there is little else to do
        const beats = [];
        let every = 1, v = 0, want = 0, press = 0;       // `v`: 0 lies flat, 1 stands
        const rhythm = (async () => {
            for (let i = 0, before = 0; i < 26; i++) {
                await frame();
                const now = performance.now();
                if (before) beat((now - before) / 1000);
                before = now;
            }
        })();

        let ground, land, maps, light;
        try {
            // The file and the programs side by side: building those is most of the wait, over a second in Zen
            const unpacked = fetchLand(`data/lands/${hike.trail_id.replace('tta_', '')}.land`).then(buffer => { check(); return unpack(buffer, desk.worker); });
            unpacked.catch(() => {});       // it is asked for below, and fails there
            // The beat is listened to first: taken while the programs were being built, it came out
            // wrong, and the sand that followed ran unevenly from end to end
            await Promise.all([desk.inkDry, rhythm]);
            if (!desk.hurry()) await unpacked;
            await rest();
            ground = new Ground(gl);
            await ground.build(!!opening);
            land = await unpacked;
            await rest();
            await ground.take(land, rest);
            maps = new LandMaps.Maps(ground, desk.sheets, land.head, () => farthest());
            light = LandLight.day(hike, desk.times, desk.sky, land.head.a);
            await rest();
        } catch (error) {
            quit.abort();
            gl.getExtension('WEBGL_lose_context')?.loseContext();
            throw error;
        }

        /* ----- the numbers of the scene ----- */
        const { heights, walk, head } = land, N = walk.length / 4;
        const ink = linear(desk.ink), top = Math.max(...desk.track.heights);
        const summit = Math.round(desk.track.heights.indexOf(top) / (desk.track.heights.length - 1) * (N - 1));
        const point = k => [walk[k * 4], walk[k * 4 + 1], walk[k * 4 + 2]];
        const relief = ground.tallest;      // the highest ground above the lowest, in the land's own unit
        const interval = [2, 5, 10, 20, 40, 50, 100, 200].find(s => (land.high - land.low) * 3.28084 / s <= 34) || 200;
        const groundAt = (x, z) => heights[Math.floor((z + 0.5) * HY) * HX + Math.floor((x * 0.5 + 0.5) * HX)];

        let W = 0, H = 0, dpr = 1, cap = 2;
        // The sun stays wherever it was last left, by the slider or along the shape of the
        // day, and through lying down as well (Danny, December 2026). `sunAt` is that hour.
        let sunAt = light.best, hour = sunAt, knobAt = sunAt, sunHeld = false;
        let along = null;                                       // how far along the trail the dot stands, 0 to 1
        let loose = 0, sweep = null;                            // sand on the rail's edge, and a sweep across
        let owed = false;                                       // this standing has yet to uncover the aerial
        let stood = 0, time = 0, noMotion = still, cost = 0, slow = 0;
        const shown = {};                                       // how far each name has faded in

        // The first standing: 1 while the photo flies and waits, 2 while the sand falls and the pen draws
        let act = 0, t = 0, sunTaken = false, fromMap = false;
        let rested = 0;                                         // seconds it has stood with nothing left to watch
        const falling = () => act === 2 && t < FALL + FALLING;
        const inkAt = when => { const u = clamp((when - WHOLE) / (DRAWN - WHOLE)); return u * (1.6 - 0.6 * u); };
        const inkedTo = () => (act === 2 ? inkAt(t) : 1);
        /** The hour of the light: the start of the walk, then the walk itself, then home to the almanac's sun. */
        const showHour = () => (t < DRAWN ? lerp(light.from, light.to, inkAt(t)) : lerp(light.to, sunAt, sstep(DRAWN + 1, SETTLED, t)));

        const standing = () => want === 1;

        /* ===================== the eye ===================== */

        const pitch = lerp(0.80, 0.47, sstep(0.02, 0.24, relief));   // flat country is seen from a little higher

        /** How much of the trail an angle can see, with nothing but the ground's own heights in the way. */
        function sight(yaw, pit) {
            const every = Math.max(1, Math.floor(N / 90));
            const eye = [-Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)].map(c => c * 3.4);
            let seen = 0, n = 0;
            for (let k = 0; k < N; k += every, n++) {
                const p = point(k);
                p[1] += 0.004;
                const d = V3.sub(eye, p);
                let clear = 1;
                for (let i = 1; i < 90; i++) {
                    const f = (i / 90) ** 2 * 0.75, x = p[0] + d[0] * f, z = p[2] + d[2] * f;
                    if (Math.abs(x) >= 1 || Math.abs(z) >= 0.5) break;
                    if (groundAt(x, z) > p[1] + d[1] * f + 0.001) { clear = 0; break; }
                }
                seen += clear;
            }
            return seen / n;
        }

        /**
         * Most hikes are seen from straight in front. Where a wall stands before the
         * trail, the eye steps aside or rises, no further than it must.
         */
        const view = (() => {
            const straight = sight(0, pitch);
            if (straight >= 0.86) return { yaw: 0, pit: pitch };
            let best = { yaw: 0, pit: pitch }, least = 9;
            for (const yaw of [0, 0.16, -0.16, 0.32, -0.32, 0.48, -0.48, 0.62, -0.62]) {
                for (const more of [0, 0.08, 0.16, 0.26, 0.36, 0.48, 0.60, 0.72]) {
                    if (pitch + more > 1.26) break;
                    const far = Math.abs(yaw) * 0.55 + more, seen = sight(yaw, pitch + more);
                    const price = seen >= 0.86 ? far : 2 + (1 - seen) * 3 + far * 0.55;
                    if (price < least) { least = price; best = { yaw, pit: pitch + more }; }
                }
            }
            return best;
        })();

        const eyeOf = (yaw, pit) => {
            const f = [Math.sin(yaw) * Math.cos(pit), -Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)];
            const R = V3.norm(V3.cross(f, [0, 1, 0]));
            return { f, R, U: V3.cross(R, f) };
        };

        // the land's outline and enough of its surface to know how much room it takes
        const outline = [];
        for (let i = 0; i <= 24; i++) {
            for (let j = 0; j <= 12; j++) {
                const x = i / 24 * 2 - 1, z = j / 12 - 0.5;
                outline.push([x, heights[Math.min(HY - 1, Math.round(j / 12 * HY)) * HX + Math.min(HX - 1, Math.round(i / 24 * HX))], z]);
                if (!i || !j || i === 24 || j === 12) outline.push([x, -DEPTH, z]);
            }
        }

        /** How far back shows all of it from one angle, and how the picture sits in the window then. */
        const fits = {};
        function fitAt(name, yaw, pit) {
            const key = [W, H, yaw.toFixed(3), pit.toFixed(3)].join(), had = fits[name];
            if (had?.key === key) return had;
            const { f, R, U } = eyeOf(yaw, pit), t = Math.tan(EYE / 2), aspect = W / H;
            const place = p => [V3.dot(p, R), V3.dot(p, U), V3.dot(p, f)];
            const flag = place(point(summit)), rest = outline.map(place);
            const box = [-1 + 2 * Math.min(0.1, 58 / W), 1 - 2 * Math.min(0.1, 58 / W), -1 + 2 * Math.min(0.2, 56 / H), 1 - 2 * Math.min(0.05, 12 / H)];
            // room for the summit's name above it, and a little air above everything else
            const nameRoom = 2 * Math.min(0.2, 62 / H), air = 2 * Math.min(0.08, 22 / H);
            const span = back => {
                let a = 9, b = -9, c = 9, d = -9;
                const take = (q, room) => {
                    const w = q[2] + back, x = q[0] / (w * t * aspect), y = q[1] / (w * t) + room;
                    a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y);
                };
                take(flag, nameRoom);
                rest.forEach(q => take(q, air));
                return [a, b, c, d];
            };
            let near = 1.1, far = 12;
            for (let i = 0; i < 26; i++) {
                const mid = (near + far) / 2, s = span(mid);
                if (s[1] - s[0] <= box[1] - box[0] && s[3] - s[2] <= box[3] - box[2]) far = mid; else near = mid;
            }
            const s = span(far);
            return (fits[name] = { key, back: far, ox: (box[0] + box[1] - s[0] - s[1]) / 2, oy: (box[2] + box[3] - s[2] - s[3]) / 2 });
        }

        /**
         * The first view fills the window. Turned from there, a perfect fit at every
         * angle stood back by half as much again and the land seemed to breathe, so the
         * eye gives way only a little; close up, it keeps its distance altogether.
         */
        function standBack({ turn, tilt, zoom }) {
            const first = fitAt('first', view.yaw, view.pit), close = sstep(1, 1.7, zoom);
            const here = turn || tilt ? fitAt('here', view.yaw + turn, view.pit + tilt) : first;
            return {
                back: first.back * (here.back / first.back) ** (GIVE * (1 - close)) / zoom,
                ox: here.ox * (1 - close), oy: here.oy * (1 - close)
            };
        }

        const drift = () => (noMotion ? 0 : 0.05 * Math.sin(stood / SWAY * Math.PI) * sstep(0, 4, stood) * (1 - sstep(SWAY - 3, SWAY, stood)));

        /** Where the eye is at this point of the movement: from straight above the flat map, to wherever a hand has put it. */
        function camera(when = v, put = hand.at(when)) {
            const e = ease(when), up = standBack(put), flat = maps.lie(), t = Math.tan(EYE / 2);
            const yaw = lerp(flat.yaw, view.yaw + put.turn + drift(), e), pit = lerp(1.5707, view.pit + put.tilt, e);
            const back = lerp(flat.half / t, up.back, e);
            const { f, R, U } = eyeOf(yaw, pit), at = f.map((c, i) => put.spot[i] - c * back);
            const ox = lerp(flat.ox, up.ox, e), oy = lerp(flat.oy, up.oy, e);
            return {
                e, W, H, yaw, at, f, R, U, ox, oy, t, matrix: M4.mul(M4.persp(EYE, W / H, 0.05, 24, ox, oy), M4.eye(R, U, f, at)),
                /** the way from the eye through a point of the window */
                ray: (x, y) => f.map((c, i) => c + R[i] * (x / W * 2 - 1 - ox) * t * W / H + U[i] * (1 - y / H * 2 - oy) * t)
            };
        }

        /**
         * How far from the land's middle the window's corners look while the map is
         * spread out. It differs a good deal from hike to hike, and a ring of map
         * too small for it leaves a corner of bare paper. Where a hand has put the land
         * hardly counts by then: see LandHand's at().
         */
        function farthest() {
            let most = 0;
            for (const when of [0.1, 0.2, 0.3, 0.4, 0.5, 0.58]) {
                const K = camera(when);
                for (const x of [0, W]) for (const y of [0, H]) {
                    const ray = K.ray(x, y);
                    const far = (K.at[1] + DEPTH * K.e) / -ray[1];
                    most = ray[1] < 0 ? Math.max(most, Math.hypot(K.at[0] + ray[0] * far, K.at[2] + ray[2] * far)) : Infinity;
                    if (most === Infinity) return most;
                }
            }
            return most / 0.86;      // the ring's own rim fades out over its last sixth
        }

        const FIRST = { turn: 0, tilt: 0, zoom: 1, spot: [0, 0, 0] };
        const hand = LandHand.take({
            stage, canvas, listen, view, groundAt, camera: () => camera(),
            ready: () => goal === 1 && v > 0.6 && !falling(), still: () => noMotion, wake: () => wake(), unsure: () => hint
        });

        /* ===================== one picture ===================== */

        let staged = null;      // the rail's place in a rehearsal, when it is not the page's own
        const railNow = () => (staged === null ? rail.share() : staged);

        function paint() {
            const sand = !falling() ? 2 : t < FALL ? 0 : (t - FALL) / FALLING * 1.06;
            const K = camera(), { e } = K, l = light.at(hour), { night } = l;
            const paper = PAPER.map((c, i) => lerp(c, [0.078, 0.106, 0.173][i], night * 0.86));
            // the lamp on the survey's cut faces swings a little with the hour
            const a = -2.12 + clamp((hour - light.best) * 0.20, -1.1, 1.6);
            ground.draw({
                matrix: K.matrix, eye: K.at, light: l, time: time % 900, interval,
                rise: e, relief: lerp(0.62, 1, e), depth: Math.max(0.0016, DEPTH * e), trees: sstep(0.25, 1, e),
                rail: railNow() * canvas.width, loose: loose * Math.min(canvas.width * 0.07, 64 * dpr) * lerp(0.35, 1, sstep(0, 0.6, e)),
                grain: Math.max(1, dpr * 1.2), dots: dpr, lineSize: clamp(H / 860, 0.7, 1.5),
                sand, upto: inkedTo(), window: K,
                printed: 1 - sstep(0.10, 0.56, v), spread: 1 - sstep(0.52, 0.99, v), inked: sstep(0.02, 0.42, v),
                shade: lerp(0.42, 0.6, night) * sstep(0, 0.4, e),
                ink, paper, lamp: V3.norm([Math.sin(a) * 0.80, 0.60, -Math.cos(a) * 0.80]),
                spareShadows: cap < 2 && v === goal
            });
            write(K, paper, night);
        }

        /* ===================== the words over the land ===================== */

        const pen = words.getContext('2d');
        const NOT_A_PLACE = / - |sludge|debris|disposal|\bWTP\b|\btank\b|parking/i;
        const peak = peakName(hike) || 'High point';
        const places = head.p.filter(([name]) => !NOT_A_PLACE.test(name) && name.toLowerCase() !== peak.toLowerCase());
        const rock = head.g && rockLabel(head.g);
        const HOW = 'Click, hold and drag to turn and tilt';
        const seat = { key: '', box: [0, 0, 0, 0] };      // the corner the slip of buttons has
        // Shown until somebody has done it, and then not again this visit. The other ways of
        // moving it are not told: everybody tries those, and a mouse and a trackpad differ.
        let hint = true;
        try { hint = !sessionStorage.getItem('atlas-land-moved'); } catch { /* a private window may refuse */ }
        let wordless = false;                             // the sheet of words is wiped, and nothing is to be said yet
        let hinting = 0;                                  // how far the line that says how to move it has faded in

        /** Can the eye see this spot, or is a hill in the way? */
        function seen(eye, p) {
            const d = V3.sub(p, eye);
            for (let i = 70; i < 100; i++) {
                const f = i / 100, x = eye[0] + d[0] * f, z = eye[2] + d[2] * f;
                if (Math.abs(x) < 1 && Math.abs(z) < 0.5 && groundAt(x, z) > eye[1] + d[1] * f + 0.004) return false;
            }
            return true;
        }

        function write(K, paper, night) {
            // while the sand falls there is nothing to say, so the sheet is wiped once and left alone
            if (act === 2 && t < WHOLE - 0.6) {
                if (!wordless) { pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, words.width, words.height); }
                wordless = true;
                words.style.opacity = 1;
                hand.slip.style.opacity = 0;
                return;
            }
            wordless = false;
            const { e } = K, put = hand.at(v), d = Math.min(devicePixelRatio || 1, 2), w = Math.round(W * d), h = Math.round(H * d);
            if (words.width !== w || words.height !== h) { words.width = w; words.height = h; }
            pen.setTransform(d, 0, 0, d, 0, 0);
            pen.clearRect(0, 0, W, H);
            // the printed map has its own names, so these wait until the land is up
            const strength = sstep(0.45, 0.9, e);
            words.style.opacity = strength;
            hand.slip.style.opacity = act === 2 ? sstep(WHOLE - 0.6, WHOLE + 0.6, t) : strength;
            if (!strength) return;

            const size = clamp(H / 560, 0.84, 1.06), dark = paper[0] * 0.3 + paper[1] * 0.6 + paper[2] * 0.1 < 0.42;
            const letters = dark ? '#fbf4e2' : '#24401f', halo = dark ? 'rgba(12,18,32,.85)' : 'rgba(250,243,226,.95)';
            pen.textAlign = 'center';
            pen.lineJoin = 'round';
            const onScreen = p => { const q = M4.at(K.matrix, p); return [(q[0] * 0.5 + 0.5) * W, (0.5 - q[1] * 0.5) * H, q[3]]; };
            const [sx, sy, sw, sh] = takeSeat();
            const taken = [[sx - 8, sy - 6, sx + sw + 8, sy + sh + 20]], free = (a, b, c, g) => {
                if (taken.some(q => a < q[2] && c > q[0] && b < q[3] && g > q[1])) return false;
                taken.push([a, b, c, g]);
                return true;
            };
            if (hand.teaching) taken.push(hand.room(W, H));       // no name under the drawn hand
            const say = (text, font, x, y, thick = 4.2) => {
                pen.font = font;
                pen.lineWidth = thick;
                pen.strokeStyle = halo;
                pen.strokeText(text, x, y);
                pen.fillStyle = letters;
                pen.fillText(text, x, y);
            };
            /** A name on a pin, standing on its own spot. */
            const plant = (p, name, under, alpha, tall) => {
                const [x, y, near] = onScreen(p);
                if (alpha <= 0.01 || near < 0) return;
                tall = Math.max(8, Math.min(tall, y - (under ? 36 : 22) * size));
                pen.globalAlpha = alpha;
                pen.lineWidth = 3.4;
                pen.strokeStyle = halo;
                pen.beginPath();
                pen.moveTo(x, y - 6);
                pen.lineTo(x, y - 6 - (tall - 6) * e);
                pen.stroke();
                pen.lineWidth = 1.3;
                pen.strokeStyle = letters;
                pen.stroke();
                const line = (text, font, at) => {
                    pen.font = font;
                    const half = pen.measureText(text).width / 2;
                    say(text, font, Math.min(W - half - 54, Math.max(half + 54, x)), at);
                };
                let at = y - 9 - (tall - 3) * e;
                if (under) { line(under, `500 ${15 * size}px "Alegreya Sans"`, at); at -= 16 * size; }
                line(name, under ? `700 ${16.5 * size}px "National Park"` : `600 ${14 * size}px "National Park"`, at);
                pen.globalAlpha = 1;
            };

            // the high point of the day, then whatever other names there is room for
            const high = point(summit);
            high[1] *= e;
            const [hx, hy] = onScreen(high);
            free(hx - 75, hy - 78, hx + 75, hy + 4);
            // once the land has been moved it may be out of the window, or under the buttons, and then so is its name
            pen.font = `700 ${16.5 * size}px "National Park"`;
            const wide = pen.measureText(peak).width / 2, tall = Math.max(8, Math.min(34, hy - 36 * size));
            const under = hand.used && hx + wide > sx - 4 && hx - wide < sx + sw + 4 && hy > sy && hy - tall - 34 * size < sy + sh;
            // the pen writes its name as it gets there
            const way = Math.min(0.94, summit / (N - 1)), reached = act === 2 ? sstep(way, way + 0.05, inkedTo()) : 1;
            plant(high, peak, `${feet(top)} ft`, fade(peak, reached > 0 && !under && hx > -20 && hx < W + 20 && hy > 20 && hy < H + 30) * reached, 34);
            const named = act !== 2 || t > WHOLE + 0.5;
            for (const [name, , u, z] of places) {
                const p = [u * 2 - 1, groundAt(u * 2 - 1, z - 0.5) * e + 0.002, z - 0.5], [x, y, near] = onScreen(p);
                pen.font = `600 ${14 * size}px "National Park"`;
                const half = pen.measureText(name).width / 2 + 8;
                const fits = named && near > 0 && x - half > 4 && x + half < W - 4 &&
                    y > 46 && y < H - (e > 0.5 ? 44 : 30) && (e < 0.6 || seen(K.at, p)) && free(x - half, y - 46, x + half, y);
                plant(p, name, '', fade(name, fits) * 0.95, 24);
            }

            // Under the slice: how to move it, the first time anybody sees it stand, and
            // then the name and age of its rock. Never both at once.
            if (hint && hand.learned) {
                hint = false;
                try { sessionStorage.setItem('atlas-land-moved', '1'); } catch { /* as above */ }
            }
            hinting = fade('how to move it', hint && v === 1 && (hand.teaching || (rested > 0 && rested < 7 && !hand.used)));
            const slab = sstep(0.34, 0.14, railNow()) * sstep(0.85, 1, e) * (1 - sstep(1.1, 1.5, put.zoom)) * (1 - hinting) *
                (act === 2 ? sstep(WHOLE, WHOLE + 1.5, t) : 1);
            for (const [text, alpha] of [[rock, slab], [HOW, hinting]]) {
                if (!text || alpha < 0.01) continue;
                // It hangs from whichever corners stand nearest, so it slides round as the
                // land turns, and stays put while the land only sways
                const corner = [[-1, -0.5], [1, -0.5], [1, 0.5], [-1, 0.5]].map(([a, b]) => onScreen([a, -DEPTH, b]));
                const lowest = Math.max(...corner.map(c => c[1]));
                let x = 0, sum = 0;
                for (const c of corner) {
                    const pull = Math.exp(-Math.max(0, lowest - c[1] - 16) / 14);
                    x += c[0] * pull;
                    sum += pull;
                }
                const font = '600 16px "Alegreya Sans"';
                pen.font = font;
                const wide = pen.measureText(text).width, edge = wide / 2 + Math.max(60, W * 0.04 + 26);
                pen.globalAlpha = alpha;
                // the line that says how to move it is being read while the land turns, so it stands still
                const [across, down] = text === HOW ? [W / 2, H - 9] : [clamp(x / sum, edge, Math.max(edge, W - wide / 2 - 22)), Math.min(lowest + 26, H - 9)];
                if (wide < W * 0.8) say(text, font, across, down, 4);
                pen.globalAlpha = 1;
            }

            // where the pointer is on the shape of the day, set down on the trail itself
            if (along !== null) {
                const p = onTrail(along);
                p[1] = p[1] * e + 0.003;
                const [x, y] = onScreen(p);
                pen.globalAlpha = e < 0.5 || seen(K.at, p) ? 1 : 0.5;
                [[8.5, '#fffdf6'], [5.5, desk.ink]].forEach(([r, colour]) => {
                    pen.beginPath();
                    pen.arc(x, y, r, 0, 7);
                    pen.fillStyle = colour;
                    pen.fill();
                });
                pen.globalAlpha = 1;
            }

            hand.show();
            for (const el of [hand.slip, hand.drawn]) el.classList.toggle('night', night > 0.45);
        }

        /** Fades one of the words in or out, and says how far it has got. */
        function fade(name, on) {
            const now = shown[name] || 0, next = clamp(now + (on ? 3 : -3) * step.dt);
            if (next !== now) step.fading = true;
            return (shown[name] = next);
        }

        /** The spot on the trail this share of the way along it. */
        function onTrail(share) {
            let k = 0;
            while (k < N - 2 && walk[k * 4 + 7] < share) k++;
            const f = clamp((share - walk[k * 4 + 3]) / Math.max(1e-6, walk[k * 4 + 7] - walk[k * 4 + 3]));
            return point(k).map((c, i) => lerp(c, walk[k * 4 + 4 + i], f));
        }

        /**
         * The slip of buttons sits in the first corner that is clear of the trail and
         * its name in the first view, and stays there however the land is turned.
         */
        function takeSeat() {
            const key = `${W}x${H}`;
            if (seat.key === key) return seat.box;
            const K = camera(1, FIRST), across = 156, high = 39, side = Math.max(W < 520 ? 38 : 64, W * 0.04 + 24);
            const onScreen = p => { const q = M4.at(K.matrix, p); return [(q[0] * 0.5 + 0.5) * W, (0.5 - q[1] * 0.5) * H]; };
            const line = [], [hx, hy] = onScreen(point(summit));
            for (let k = 0; k < N; k += 8) line.push(onScreen(point(k)));
            pen.font = '700 17.5px "National Park"';
            const half = pen.measureText(peak).width / 2;
            for (const y of [hy - 70, hy - 35, hy]) for (const x of [hx - half, hx, hx + half]) line.push([x, y]);
            let room = -Infinity;
            for (const [right, below] of [[1, 0], [0, 0], [1, 1], [0, 1]]) {
                const x = right ? W - side - across : side, y = below ? H - high - 17 : 17;
                const clear = Math.min(...line.map(p => Math.hypot(Math.max(x - p[0], 0, p[0] - x - across), Math.max(y - p[1], 0, p[1] - y - high))));
                if (clear > room) {
                    room = clear;
                    Object.assign(seat, { key, box: [x, y, across, high] });
                    hand.slip.style.cssText = `${right ? 'right' : 'left'}:${side}px;${below ? 'bottom:17px' : 'top:17px'};flex-direction:${right ? 'row' : 'row-reverse'};opacity:${hand.slip.style.opacity}`;
                }
                if (clear > 8) break;
            }
            return seat.box;
        }

        /* ===================== the page round it ===================== */

        const corners = [...stage.querySelectorAll('.corner')], card = $('ontrail-card'), sunrow = $('sunrow');
        const knob = document.createElement('div'), sunsay = document.createElement('div'), over = document.createElement('div');
        canvas.className = 'land-gl';
        words.className = 'land-words';
        over.className = 'land-over';
        knob.className = 'sunk';
        sunsay.className = 'sunsay';
        words.setAttribute('aria-hidden', 'true');

        /**
         * The page's own ink, stamp and trailhead, copied above the land so they can
         * step aside on their own while the map underneath changes places.
         */
        function copyInk() {
            const { map } = desk.sheets[0], pane = map.getPane('mapPane').cloneNode(false);
            pane.append(...['overlayPane', 'markerPane'].map(name => map.getPane(name).cloneNode(true)));
            pane.querySelectorAll('.trail-walker').forEach(el => el.remove());
            over.replaceChildren(pane);
        }

        const seatSun = () => { knob.style.translate = `${(clamp(knobAt / 24) * ribbon).toFixed(2)}px`; };

        /** The few things on the page that change with every picture. */
        let saidHour = '', faded = -1;
        function dress() {
            // a map turning to sand itself lets go of its stamp and its corner figures first
            const paperInk = act === 2 ? (fromMap ? 1 - sstep(0, 0.3, t) : 0) : 1 - sstep(0, 0.12, v);
            if (paperInk !== faded) {
                faded = paperInk;
                canvas.style.opacity = act === 2 ? 1 : sstep(0, 0.05, v);
                [over, ...corners].forEach(el => { el.style.opacity = paperInk; });
            }
            // during the first standing the sun goes along with the light, until a hand takes it
            const scripted = act === 2 && !sunTaken, now = scripted ? hour : sunAt;
            const text = light.say(now, along !== null || (scripted && t < DRAWN));
            seatSun();
            if (text !== saidHour) {
                saidHour = text;
                sunsay.textContent = text;
                sunrow.setAttribute('aria-valuenow', now.toFixed(1));
                sunrow.setAttribute('aria-valuetext', text);
            }
        }

        /** Everything on the page that says which way it lies, whenever it is asked to stand or lie down. */
        function mark() {
            const up = standing();
            desk.pose(up);
            [stage, card].forEach(el => el.classList.toggle('land-up', up));
            $('land-credits').hidden = !up;
            canvas.tabIndex = sunrow.tabIndex = up ? 0 : -1;
            hand.slip.inert = !up || act === 1 || falling();
            if (up) sunrow.setAttribute('role', 'slider'); else { sunrow.removeAttribute('role'); sunrow.removeAttribute('tabindex'); }
            footSays = '';
            foot();
        }

        /**
         * The lower collar carries a scale you can measure with while the map is flat.
         * Standing, near is bigger than far, so it says what is true instead.
         */
        let footSays = '';
        function foot() {
            const says = !standing() ? 'scale' : rail.at() >= 50 ? `Height lines every ${interval} feet` : 'Heights are not stretched';
            if (says === footSays) return;
            footSays = says;
            document.querySelector('.scale-bar').classList.toggle('off', standing());
            if (standing()) $('scale-t').textContent = says; else desk.scale();
        }

        /* ===================== the movement ===================== */

        const step = { dt: 0.016, fading: false };
        let goal = 0, raf = 0, last = 0, due = 0, asks = 0, visible = true, hushed = false, pulled = 0;

        /**
         * An even beat is what looks smooth. On a screen that asks for 120 pictures a
         * second the land came out as 120, 60, 120, 40, so there it is drawn on every
         * second ask, and always on time. A screen that slows down (a laptop saving its
         * battery) is followed at once; one that speeds up, only while the map is flat.
         */
        function beat(dt) {
            if (dt < 0.002 || dt > 0.045) return;
            beats.push(dt);
            if (beats.length < 24) return;
            // while the map is flat, the quicker beats are asked: a busy computer makes some late, and none early
            const usual = beats.sort((a, b) => a - b)[v === 0 ? 6 : 12], best = Math.max(1, Math.floor(0.0172 / usual + 0.15));
            beats.length = 0;
            if (v === 0 || best < every) every = best;
        }

        const moving = () => v !== goal || sweep || loose > 0 || hand.moving || step.fading ||
            act === 2 || hour !== sunAt || knobAt !== sunAt || (v === 1 && !noMotion && stood < SWAY);
        const nearer = (now, to, share) => (Math.abs(to - now) < 0.004 ? to : now + (to - now) * share);

        const wake = () => {
            if (raf || !visible || hushed || signal.aborted || (v === 0 && goal === 0)) return;
            last = 0;
            raf = requestAnimationFrame(tick);
        };

        function tick(now) {
            raf = signal.aborted || !visible || hushed ? 0 : -1;      // -1: busy, so moving the rail in here asks for nothing
            if (!raf) return;
            const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
            if (last) beat(dt);
            last = now;
            due += dt;
            if (++asks >= every) {
                advance(Math.min(0.05, due));
                due = asks = 0;
            }
            raf = (v > 0 || goal > 0) && moving() ? requestAnimationFrame(tick) : 0;
        }

        /** Untouched, the rail brings the survey back as the land lies down, so that it is whole again by the last dot. */
        let railFrom = [rail.ends.topo, 0.48];      // where it was when FLAT was pressed, and the `v` it leaves from
        function follow(dt) {
            if (rail.owned()) return;
            const to = lerp(rail.ends.topo, railFrom[0], sstep(0, railFrom[1], v)), moved = Math.abs(to - rail.at()) / 100;
            if (moved) rail.set(to);
            shake(moved, dt);
            loose *= sstep(0, 0.12, v);
        }

        /** The finale: the rail crosses the standing survey and uncovers the aerial. */
        function unveil() {
            owed = false;
            if (rail.owned() || rail.at() === rail.ends.aerial) return;
            if (noMotion) rail.set(rail.ends.aerial);
            else sweep = { from: rail.at(), to: rail.ends.aerial, t: 0, takes: act && opening.fast ? SWEEP : UNVEIL, finale: true };
        }
        const shake = (moved, dt) => { loose = noMotion ? 0 : Math.max(loose * 0.9, Math.min(1, moved / Math.max(dt, 0.001) * 0.9)); };

        function advance(dt) {
            step.dt = dt;
            step.fading = false;
            time += dt;
            if (act === 2) play(dt);
            if (v === 1 && !(act === 2 && t < WHOLE)) stood += dt;
            if (owed && goal === 1 && (act === 2 ? t >= DRAWN : v >= 0.84)) unveil();
            if (v === 1 && !(act === 2 && t < DRAWN) && !sweep) rested += dt;
            if (sweep) {
                sweep.t = Math.min(1, sweep.t + dt / sweep.takes);
                const to = lerp(sweep.from, sweep.to, ease(sweep.t)), moved = Math.abs(to - rail.at()) / 100;
                rail.set(to);
                shake(moved, dt);
                if (sweep.t === 1) sweep = null;
            } else {
                loose = loose < 0.012 ? 0 : loose * Math.exp(-dt * (performance.now() - pulled < 200 ? 2.2 : 5));
            }
            if (v !== goal) {
                v = v < goal ? Math.min(goal, v + dt / UP) : Math.max(goal, v - dt / DOWN);
                if (goal === 0) follow(dt);
                if (dt > 0.024) slow++;
                if (v === 0) { lieDown(); return; }
            }
            if (hand.used && stood < SWAY) { hand.inherit(drift()); stood = SWAY; }
            if (!hand.used && rested > 0.7 && rested - dt <= 0.7) hand.teach();
            hand.advance(dt);
            // under a hand the sun itself is exactly where the pointer is, and its light a breath behind
            if (act === 2 && !sunTaken) hour = knobAt = showHour();
            else {
                hour = nearer(hour, sunAt, 1 - Math.exp(-dt * (sunHeld ? 18 : 10)));
                knobAt = sunHeld ? sunAt : nearer(knobAt, sunAt, 1 - Math.exp(-dt * 12));
            }
            paint();
            dress();
        }

        /** Down: the page's own maps are on show again, and nothing in here runs. */
        function lieDown() {
            hand.reset();
            loose = 0;
            dress();
            stage.classList.add('land-lying');
            over.replaceChildren();
            if (sweep) rail.sweep(sweep.to);        // a tab pressed on the way down: the flat page finishes it
            else if (!rail.owned() && rail.at() !== rail.ends.topo) rail.sweep(rail.ends.topo);
            sweep = null;
            // a movement that kept missing its beat is drawn a little softer next time, never this time
            if (slow > 12 && dpr > 1) { cap = dpr > 1.5 ? 1.5 : 1; measure(); }
            slow = 0;
        }

        /* ----- the first standing ----- */

        /** The photo lands, and turns to sand. */
        async function reveal(mine) {
            const gone = () => mine !== press || signal.aborted;
            act = 1;
            owed = true;
            mark();
            // The heavy part: the picture goes to the graphics chip. Before the photo leaves its
            // mount, or, if it left before the land was ready, while it lies in the window.
            let hung = null;
            const hang = async picture => {
                // so that FLAT need not wait for it later
                if (maps.moved) await maps.print(frame).catch(() => {});
                if (gone()) return;
                ground.hang(picture || maps.picture(rail.share(), dpr), picture ? 3 / 2 : undefined);
                ground.finish();
                hung = picture;
            };
            const photo = await opening.lift(hang);      // to the window, or nothing at all
            if (!photo) await desk.traced;
            if (gone()) return;
            stage.classList.add('arriving');      // the rail and the names of the two sides step aside
            desk.inkClimb(null);
            if (!photo || hung !== photo) await hang(photo);
            if (gone()) return;
            fromMap = !photo;
            if (fromMap) copyInk();
            if (!rail.owned()) rail.set(rail.ends.topo);
            [act, t, v, goal, stood, rested, loose, sunTaken, sunHeld] = [2, 0, 1, 1, 0, 0, 0, false, false];
            hour = knobAt = light.from;
            mark();
            paint();
            dress();
            stage.classList.remove('land-lying');
            // the same picture now lies under the photo: let that be seen to before the photo goes
            await frame();
            await frame();
            if (gone()) return;
            opening.handOver();
            wake();
            maps.fetchRing();                     // FLAT will want it
        }

        /** One step of it. */
        function play(dt) {
            const before = t, passed = when => before < when && t >= when;
            t += dt * (opening.fast && t < DRAWN ? HURRY : 1);
            if (passed(FALL + FALLING * 0.86)) stage.classList.remove('arriving');
            if (passed(FALL + FALLING)) { ground.takeDown(); mark(); }
            if (t >= WHOLE && before < DRAWN) desk.inkClimb(inkedTo());
            if (t >= SETTLED) act = 0;
        }

        /** FLAT, before the mountain was whole: the map is simply back, and it has not been seen. */
        function callOff() {
            act = 0;
            v = goal = 0;
            opening.callOff();
            opening.forget();
            desk.inkClimb(1);
            owed = false;
            if (!rail.owned()) rail.set(rail.ends.topo);
            hour = knobAt = sunAt;
            faded = -1;
            lieDown();
            mark();
        }

        async function stand(up) {
            const to = up ? 1 : 0;
            if (to === want) return;
            want = to;
            const mine = ++press;
            if (up && v === 0 && goal === 0 && opening?.due && !noMotion) { reveal(mine); return; }
            if (act === 1 || (act === 2 && t < WHOLE)) { callOff(); return; }
            if (act === 2) {          // the land is all there: it lies down as it always does
                act = 0;
                ground.takeDown();
                desk.inkClimb(1);
            }
            if (up) opening?.callOff();       // a computer too slow for the movement: a photo that went up early comes down
            mark();
            // The corners of the turning table need more map than the window shows. At
            // either end, wait for it; halfway, it is already there.
            if (v === goal && v !== to && !maps.fresh) await maps.ready(async () => { await frame(); check(); }).catch(() => {});
            if (mine !== press || signal.aborted) return;
            if (v === 0 || v === 1) copyInk();
            if (up) {
                owed = true;
                if (v === 0) { stood = rested = 0; stage.classList.remove('land-lying'); }
            } else {
                owed = false;
                if (!rail.owned()) sweep = null;
                railFrom = [rail.at(), Math.max(0.01, Math.min(0.48, v))];
                hand.release();
                sunHeld = false;
                along = null;
                desk.letGo();
            }
            goal = to;
            if (noMotion) {
                v = goal;
                if (v === 0) { follow(1); lieDown(); return; }
                unveil();
            }
            wake();
        }

        /* ===================== what can be pressed ===================== */

        // The daylight ribbon is the sun's own slider, while something stands in its light.
        // Taken by the sun itself, it stays under the very spot it was taken by.
        let aside = 0;
        /** Somebody has pressed something else while the first standing plays: they would like to get on. */
        const hurry = () => { if (act) opening.hasten(); };
        const takeSun = () => { sunTaken = true; hurry(); };
        listen(canvas, 'pointerdown', hurry);
        const under = event => {
            const box = sunrow.getBoundingClientRect();
            return (event.clientX - box.left) / box.width * 24;
        };
        const pullSun = to => {
            if (along !== null) { along = null; desk.letGo(); }      // the dot on the trail was at another hour
            sunAt = light.limit(to);
            takeSun();
            if (sunHeld) { knobAt = sunAt; seatSun(); }      // under a hand, at once: not even one picture late
            wake();
        };
        listen(sunrow, 'pointerdown', event => {
            if (!standing() || event.button) return;
            sunrow.setPointerCapture(event.pointerId);
            aside = under(event) - knobAt;
            if (Math.abs(aside) / 24 * ribbon > 14) aside = 0;
            sunHeld = true;
            card.classList.add('sun-held');
            pullSun(under(event) - aside);
        });
        listen(sunrow, 'pointermove', event => { if (sunHeld) pullSun(under(event) - aside); });
        ['pointerup', 'pointercancel'].forEach(type => listen(sunrow, type, () => {
            sunHeld = false;
            card.classList.remove('sun-held');
            wake();
        }));
        listen(sunrow, 'keydown', event => {
            const way = { ArrowRight: 0.25, ArrowLeft: -0.25 }[event.key];
            if (!way || !standing()) return;
            event.preventDefault();
            pullSun(sunAt + way);
        });

        /* ===================== size, sight and the end of it ===================== */

        let again = 0, ribbon = 0;
        function measure() {
            W = stage.clientWidth;
            H = stage.clientHeight;
            ribbon = sunrow.offsetWidth;
            if (!W || !H) return;
            dpr = Math.min(devicePixelRatio || 1, cap);
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
            if (v > 0) { paint(); dress(); }
        }
        const resized = new ResizeObserver(() => {
            if (stage.clientWidth === W && stage.clientHeight === H) return;
            measure();
            // the page frames its maps afresh; copy them once they and the hand are still
            clearTimeout(again);
            again = setTimeout(() => { if (v === 0 && goal === 0) maps.print(rest).catch(() => {}); }, 700);
        });
        const inSight = new IntersectionObserver(seenNow => {
            visible = seenNow[seenNow.length - 1].intersectionRatio > 0.12;
            wake();
        }, { threshold: [0, 0.12, 0.3] });

        function close() {
            if (signal.aborted) return;
            quit.abort();
            cancelAnimationFrame(raf);
            clearTimeout(again);
            resized.disconnect();
            inSight.disconnect();
            want = goal = v = act = 0;
            desk.inkClimb(1);
            stage.classList.remove('arriving');
            if (!rail.owned()) rail.set(rail.ends.topo);
            mark();
            stage.classList.remove('land-lying');
            corners.forEach(el => { el.style.opacity = ''; });
            stage.classList.remove('land-held');
            [canvas, words, over, hand.slip, hand.drawn, knob, sunsay].forEach(el => el.remove());
            if (AtlasLand.shown === api) AtlasLand.shown = null;
            ground.dispose();
        }
        listen(canvas, 'webglcontextlost', event => { event.preventDefault(); close(); desk.lost(); });

        /* ===================== the rehearsal ===================== */

        /** One picture of the movement, drawn out of sight. It puts back everything it touches. */
        function unseen(at, share, sand, when, clock = null) {
            const kept = [v, loose, hour, act, t];
            [v, loose, hour, staged] = [at, sand, when, share];
            if (clock !== null) { [act, t] = [2, clock]; hour = showHour(); }
            try { paint(); } finally {
                [v, loose, hour, act, t] = kept;
                staged = null;
                for (const name in shown) delete shown[name];
            }
        }

        async function rehearse() {
            const noon = light.best;
            for (const [at, share, sand] of [[0.03, 1, 0], [0.2, 0.6, 0.6], [0.35, 1, 0], [0.35, 0.3, 0.5], [0.5, 0, 0], [0.5, 1, 0], [0.75, 1, 0], [1, 1, 0], [1, 0.5, 0.6], [1, 0, 0]]) {
                await rest();
                unseen(at, share, sand, noon);
                gl.flush();
            }
            // the first standing, with a blank for the photo: the trail first, then the sand
            const moment = (clock, share = 1, sand = 0) => unseen(1, share, sand, noon, clock);
            if (opening) {
                const blank = document.createElement('canvas');
                blank.width = blank.height = 2;
                blank.getContext('2d').fillRect(0, 0, 2, 2);
                ground.hang(blank);
                for (const [clock, share, sand] of [[WHOLE + 0.8], [DRAWN + 1, 0.5, 0.6], [FALL + FALLING * 0.5, 0.5, 0.6], [0], ...[0.35, 0.7, 0.95].map(f => [FALL + FALLING * f])]) {
                    await rest();
                    moment(clock, share, sand);
                    gl.flush();
                }
            }
            await rest();
            ground.finish();
            // How fine a picture this computer can keep up with, asked afresh for every
            // hike. The usual cost is what counts, not the best. Three quarters sharp is
            // as soft as it goes unless it is slow indeed: half sharp shows, and bought nothing.
            const price = async three => {
                const costs = [];
                for (let k = 0; k < 7; k++) {
                    const from = performance.now();
                    three(k);
                    ground.finish();
                    if (k > 1) costs.push((performance.now() - from) / 3);
                    await rest();
                }
                return costs.sort((a, b) => a - b)[2];
            };
            const rising = k => {
                unseen(0.28 + k * 0.01, 0.75, 0.4, noon);
                unseen(0.5 + k * 0.01, 1, 0, noon);
                unseen(1, 0.4, 0.6, noon + k * 0.05);
            };
            // two moments of the sand and one of the trail, where the shadows move too
            const settling = k => {
                moment(FALL + FALLING * 0.6);
                moment(FALL + FALLING * 0.9);
                moment(WHOLE + (DRAWN - WHOLE) * (0.4 + 0.05 * k));
            };
            for (;;) {
                cost = Math.max(await price(rising), opening ? await price(settling) : 0);
                if (dpr <= 1 || cost <= (dpr > 1.5 ? FAIR : FAIR * 2)) break;
                cap = dpr > 1.5 ? 1.5 : 1;
                measure();
            }
            if (cost > HEAVY) noMotion = true;
            unseen(0.02, 1, 0, noon);
            // last, so that the shadow it needs is lying ready for the first grain
            if (opening) { moment(FALL + FALLING * 0.5); moment(0); }
            ground.finish();
        }

        /* ===================== ready ===================== */

        const api = {
            close, foot, stand,
            /** the window has changed size, and the very next picture must be right */
            fit() { measure(); },
            /** holds the picture as it is while the browser carries the whole sheet somewhere */
            hush(on) { hushed = on; wake(); },
            /** true from the press on STANDING to the press on FLAT */
            get up() { return standing(); },
            /** where the dot stands on the trail, 0 to 1, or null */
            get along() { return along; },
            /** true while the rail uncovers the aerial by itself */
            get unveiling() { return !!sweep?.finale; },
            /** true from the first dot of the movement up to the last one down */
            get covers() { return v > 0 || goal > 0; },
            railMoved() { foot(); if (v > 0) wake(); },
            railPulled(moved) {
                sweep = null;
                pulled = performance.now();
                if (v > 0 && !noMotion) loose = Math.min(1, loose + Math.abs(moved) / 100 * 7);
            },
            /** a tab-pull, while the land stands: a slower sweep than the flat map's */
            sweepTo(x) {
                if (noMotion) rail.set(x); else sweep = { from: rail.at(), to: x, t: 0, takes: SWEEP };
                wake();
            },
            /** 0 to 1 along the shape of the day, or null when the pointer leaves it */
            walkTo(share) {
                if (!standing() || share === along) return;
                if (act && t < DRAWN) return;       // the trail is not there to be walked yet
                along = share;
                if (share !== null) { sunAt = lerp(light.from, light.to, share); sunTaken = true; }
                hand.lead(share === null ? null : onTrail(share));
                wake();
            },
            /** What the checker (tools/check-lands.py) reads, and how it holds the land still for a picture. */
            get state() { return { v, goal, act, t, rested, W, H, dpr, cap, every, cost: +cost.toFixed(1), noMotion, hour, sunAt, along, ...hand.state, running: !!raf, ring: maps.ringTiles || 0, fresh: maps.fresh }; },
            hold(to) {
                cancelAnimationFrame(raf);
                raf = 0;
                stood = rested = SWAY;
                act = 0;
                owed = false;
                sweep = null;
                if ('t' in to) {                // a moment of the first standing, with whatever hangs in the window
                    if (v === 0) copyInk();
                    [act, t, want, goal, v, sunTaken] = [2, to.t, 1, 1, 1, false];
                    hour = knobAt = showHour();
                    faded = -1;
                    stage.classList.remove('land-lying');
                    mark();
                }
                if ('v' in to) {
                    want = goal = v = to.v;
                    stage.classList.toggle('land-lying', !v);
                    if (v) { copyInk(); mark(); loose = 0; } else { lieDown(); mark(); }
                    if (!rail.owned()) rail.set(v === 1 ? rail.ends.aerial : rail.ends.topo);
                }
                if ('hour' in to) hour = knobAt = sunAt = to.hour;
                hand.put(to);
                staged = to.rail ?? null;       // the rail's place in this picture only, 0 to 1
                if (v) for (let i = 0; i < 25; i++) { step.dt = 0.05; paint(); dress(); }
            },
            parts: { land, maps, ground, light, view, camera, summit, hand }
        };

        try {
            stage.append(canvas, words, over, hand.slip, hand.drawn);
            stage.classList.add('land-lying');
            measure();
            await Promise.all(['600 16px "Alegreya Sans"', '700 16px "National Park"'].map(font => document.fonts.load(font))).catch(() => {});
            ground.printSheet(await drawSheet(land, interval, rest));
            await rest();
            await maps.print(rest);
            await rehearse();
            check();
        } catch (error) {
            [canvas, words, over, hand.slip, hand.drawn].forEach(el => el.remove());
            stage.classList.remove('land-lying');
            quit.abort();
            ground.dispose();
            throw error;
        }

        /* ----- ready ----- */
        sunrow.append(knob);
        card.append(sunsay);
        sunrow.setAttribute('aria-label', 'Drag the sun');
        sunrow.setAttribute('aria-valuemin', '0');
        sunrow.setAttribute('aria-valuemax', '24');
        canvas.setAttribute('role', 'application');
        canvas.setAttribute('aria-label', 'The land of this hike. Arrow keys turn it, plus and minus come closer and go back, Shift with an arrow slides it, and 0 goes back to the first view.');
        dress();
        mark();
        resized.observe(stage);
        inSight.observe(stage);
        AtlasLand.shown = api;
        return api;
    }

    /** `shown` is the land now on the page, or null. */
    return { open, shown: null };
})();
