/**
 * THE PEOPLE IN THE FILM — who is on the trail each day, when they join and leave,
 * what each has on, and what one of them now and then does. Two sets of walkers can
 * be lent all of it, and one switch changes between them:
 *
 *   film-line.js      the line: people drawn out of the trail itself. Comes first.
 *   film-animals.js   the animals: each friend as the wildlife note of a real hike
 *                     together. Fetched only when somebody chooses them.
 *
 * Copied from the version Danny approved in December 2026. His rules for it:
 *   the trail comes first, and mostly people just walk;
 *   somebody does something small only now and then, never two at once, and only
 *   where that day, at that hour, gives a reason for it;
 *   a gesture does not come back until five others have had a turn;
 *   everybody can be told apart by shape, without a name;
 *   the page remembers which walkers were chosen.
 *
 * Nothing is set by hand for any hike. A new friend needs nothing done: the line
 * finds them a head of hair nobody has, the animals one of the small birds and
 * beasts, and both a plain brown ink until one is chosen for them in INKS.
 */
const FilmPeople = (() => {
    'use strict';

    const { clamp, lerp, smooth } = TrailprintWind;
    const { hash, seedOf } = FilmInk;

    /* each friend's own ink. `me` is Danny */
    const INKS = {
        me: '#d9472b', 'Will R.': '#2f6fa8', 'Luke R.': '#e0a02c', 'Colm D.': '#3f8a5a', 'Marcos L.': '#8c4f9e', 'Max M.': '#d86f9b',
        'Robby G.': '#2f9c9c', 'Hannah M.': '#b5532f', 'Mila R.': '#5a63c4', 'Shawna K.': '#c7b23a', 'Ryan F.': '#6d7f3a',
        'Rachel G.': '#a83a58', 'Kate C.': '#58a0c9', 'Lisa R.': '#9a6b3f', 'Abigail K.': '#cf7a4a', 'Ben C.': '#4f7f9e',
        'Alyssa L.': '#b06fc0', Chandler: '#5b8f6a', 'Shauna R.': '#c05a7a', 'Jacob M.': '#7a7fb5'
    };

    /** Everybody who has walked, by name, with `me` among them. `hikes` in the order walked. */
    function friends(hikes) {
        const all = {};
        const add = (id, i) => {
            all[id] ||= { id, me: id === 'me', short: id.split(' ')[0], ink: INKS[id] || '#8a6a45', seed: seedOf(id), first: i, since: hikes[i].date_completed, days: new Set() };
            all[id].days.add(i);
            all[id].n = all[id].days.size;
        };
        hikes.forEach((h, i) => { add('me', i); h.hiked_with.forEach(name => add(name, i)); });
        return all;
    }

    const FEEL = ['wet', 'blow', 'glare', 'hot', 'cold', 'dark', 'gold', 'snowy', 'tired'], FEEL_HZ = 30;
    const TALL = 122, SMALLER = .94;                          // a person, in the units the ground is measured in
    const APART = 66;                                         // from one person to the next
    const QUIET = 15;                                         // seconds, at least, between two small moments
    const FADE = .34;                                         // seconds for one set of walkers to go, and again for the other to come
    const PAPER_EDGE = 'rgba(250,243,226,.95)', LETTERS = '#24301f';

    /**
     * The company that walks one film.
     *   canvas          the sheet they are drawn on, over the picture
     *   hikes           film.js's own list, in the order walked
     *   days            FilmDay.read() of each
     *   all             friends(), above
     *   sets            { line: () => a promise of FilmLine, animals: ... }
     *   speed, soften   film.js's walking speed, and its way of smoothing a row of numbers
     *   still           motion is turned off: every picture stands alone
     */
    function company({ canvas, hikes, days, all, sets, speed, soften, still }) {
        const c = canvas.getContext('2d'), made = {};
        let TL, party = [], feel = {}, moments = [], held = null;
        let set = null, chosen = '', change = null;           // who is walking, who was asked for, and the one giving way to the other
        let tall = 0, clear = true;

        const share = (i, t) => clamp((TL.xAt(t) - hikes[i].x0) / hikes[i].wide);

        /* =====================================================================
           WHO IS ALONG. A friend who is on two stops running stays on the trail
           between them; everybody else joins and leaves on foot.
           ===================================================================== */
        function plan(timeline) {
            TL = timeline;
            const { scenes, T, every } = TL;
            const join = TL.join = every ? 1.1 : 1.6, open = {};
            party = [];
            for (let k = 0; k <= scenes.length; k++) {
                const now = new Set(k < scenes.length ? hikes[scenes[k].i].h.hiked_with : []);
                for (const name in open) if (!now.has(name)) { party.push({ name, a: open[name], b: k - 1 }); delete open[name]; }
                for (const name of now) if (!(name in open)) open[name] = k;
            }
            party.sort((p, q) => p.a - q.a);
            party.forEach((p, at) => {
                const before = also => party.filter((o, i) => i < at && also(o)).length;
                const first = scenes[p.a], last = scenes[p.b];
                p.ranks = [];                                 // their place in the file, on each of their days
                for (let k = p.a; k <= p.b; k++) p.ranks.push(before(o => o.a <= k && o.b >= k) + 1);
                // two who join together do not land on the same beat
                p.joins = first.t0 - (first.opensYear ? .7 : .2) + before(o => o.a === p.a) * .17;
                p.leaves = p.b === scenes.length - 1 ? TL.rolls + 1 : last.t1 - join + .35 - Math.min(.5, before(o => o.b === p.b) * .13);
            });

            /* how each moment feels, second by second, one day running softly into the next */
            const n = Math.ceil(T * FEEL_HZ) + 2, at = scenes.map(s => Array.from({ length: 13 }, (_, k) => days[s.i].at(k / 12)));
            feel = Object.fromEntries(FEEL.map(name => [name, new Float32Array(n)]));
            for (let j = 0; j < n; j++) {
                const s = TL.sceneAt(j / FEEL_HZ), v = share(s.i, j / FEEL_HZ) * 12, k = Math.min(11, v | 0);
                for (const name of FEEL) feel[name][j] = lerp(at[s.k][k][name], at[s.k][k + 1][name], v - k);
            }
            for (const name of FEEL) feel[name] = soften(feel[name], FEEL_HZ * .4);
            // no day's weather belongs to the night between two years, only the dark
            for (let j = 0; j < n; j++) {
                const night = TL.nightAt(j / FEEL_HZ);
                if (night) for (const name of FEEL) feel[name][j] = lerp(feel[name][j], name === 'dark' ? 1 - smooth(-6, 0, night.height) : 0, night.deep);
            }
            if (set) choose();
        }

        /* =====================================================================
           THE SMALL MOMENTS. Walking is the rule and a moment the exception: none
           while somebody joins or leaves, none while one photograph gives way to
           the next, none near a New Year but its own. Each names its own reason (`when`, which
           is asked about the day at that hour), and one with no reason is not in
           the running.
           ===================================================================== */
        function choose() {
            const could = set.moments.filter(g => g.k !== 'newyear'), last = {}, { every, scenes } = TL;
            let done = 0, free = scenes[0].t0 + 5;
            moments = [];
            for (const s of scenes) {
                const day = days[s.i], along = hikes[s.i].h.hiked_with, edge = every ? .35 : TL.cross / 2 + .2;
                const from = Math.max(s.t0 + edge, free), to = s.t1 - edge, joined = party.some(p => p.joins > s.t0 - 1 && p.joins < s.t1 - 1);
                if (to - from < (joined ? (every ? 3.4 : 4.2) : 2.2)) continue;
                let best = null;
                for (const g of could) {
                    const T = Math.min(g.T, to - from), rested = last[g.k] == null ? 60 : done - last[g.k];
                    if (rested < Math.min(5, could.length - 2)) continue;
                    let reason = 0, t0 = 0;                   // nine places in the day are tried, and the best reason wins
                    for (let q = 0; q <= 8; q++) {
                        const start = lerp(from, to - T, q / 8), v = +g.when(day.facts(share(s.i, start + T * .35))) * (1 - .12 * Math.abs(q / 8 - .6));
                        if (v > reason) { reason = v; t0 = start; }
                    }
                    const worth = reason * reason * Math.min(rested, 24) * (.75 + .5 * hash(s.i * 3.1 + seedOf(g.k) * .01));
                    if (reason > 0 && (!best || worth > best.worth)) best = { k: g.k, me: g.me, T, t0, worth };
                }
                if (!best) continue;
                const newcomer = day.facts(share(s.i, best.t0 + best.T * .35)).first[0];
                const who = best.me || !along.length || hash(s.i * 5.3) < .22 ? 'me' : newcomer || along[Math.floor(hash(s.i * 2.9 + 1) * along.length)];
                last[best.k] = ++done;
                free = best.t0 + best.T + QUIET;
                moments.push({ ...best, i: s.i, who });
            }
            // the turn of the year has a moment of its own
            const turn = set.moments.find(g => g.k === 'newyear');
            for (const y of TL.years.slice(1)) {
                moments = moments.filter(g => g.t0 + g.T < y.t0 - 3 || g.t0 > y.t1 + 3);
                moments.push({ k: turn.k, me: true, T: turn.T, t0: y.t0 + 1.5, i: y.i, who: 'me' });
            }
            moments.sort((a, b) => a.t0 - b.t0);
        }

        /* =====================================================================
           THE TRAIL'S OWN MOMENT. On a day with a real climb a light runs up
           through the walkers, leaves the first one's front foot as the hike
           begins, and runs ahead to the top, whose height it lights. Then it goes,
           and the trail is just the trail.
           ===================================================================== */
        const RISES = 1.7, RUNS = 1.9;
        const HIGH = hikes.map(({ h, feet }) => {
            const top = Math.max(...feet);
            return h.summit_trail || h.elevation_gain > 750 ? { f: feet.indexOf(top) / (feet.length - 1), feet: `${Math.round(h.summit_elevation || top).toLocaleString('en-US')} ft` } : null;
        });
        const busy = (a, b) => moments.some(g => a > g.t0 - b && a < g.t0 + g.T + .6);
        /** Where the light is: { rising } up through the walkers, or { run, s, to } along the trail. */
        function lightNow(t) {
            if (busy(t, 1)) return null;
            for (const s of TL.scenes) {
                if (s.t0 - RISES > t) break;
                const high = HIGH[s.i], h = hikes[s.i], leaves = s.t0 + .25;
                if (!high || t > s.t0 + 16 || moments.some(g => s.t0 > g.t0 - RUNS - 1 && s.t0 < g.t0 + g.T + RISES)) continue;
                const to = h.x0 + h.wide * high.f;
                if (to - TL.xAt(leaves) < speed * (RUNS + .5)) continue;
                if (t < leaves) return { rising: clamp((t - leaves + RISES) / RISES) };
                const run = clamp((t - leaves) / RUNS);
                if (run < 1 || TL.sceneAt(t).i === s.i) return { rising: 0, run, to, words: high.feet };
            }
            return null;
        }
        function drawLight({ run, to, words }, { lead, k, toX, onLine }) {
            const x = toX(to), room = lead + 70 * k;
            if (x < room) return;
            const from = lead + 22 * k, at = lerp(from, x, smooth(0, 1, run));
            const lit = smooth(0, .08, run) * (1 - smooth(.93, 1, run)), told = smooth(.88, 1, run) * smooth(room, room + 60 * k, x);
            c.save();
            c.lineCap = 'round';
            if (lit > 0) {
                const tail = Math.min(190 * k * Math.sin(Math.PI * run) + 26 * k, at - from + 4), N = 14;
                for (const [wide, strength, ink] of [[17 * k, .20, '255,196,92'], [8 * k, .42, '255,206,112'], [3.6 * k, 1, '255,240,204']]) {
                    c.strokeStyle = `rgb(${ink})`;
                    for (let n = 0; n < N; n++) {
                        const f = n / N, a = at - tail * (1 - f), b = at - tail * (1 - (n + 1) / N);
                        c.globalAlpha = lit * strength * f * f;
                        c.lineWidth = wide * (.35 + .65 * f);
                        c.beginPath(); c.moveTo(a, onLine(a)); c.lineTo(b, onLine(b)); c.stroke();
                    }
                }
                const r = 26 * k, y = onLine(at), glow = c.createRadialGradient(at, y, 0, at, y, r);
                [[0, '246,218,1'], [.16, '222,146,.85'], [.45, '196,92,.26'], [1, '196,92,0']].forEach(([stop, ink]) => glow.addColorStop(stop, `rgba(255,${ink})`));
                c.globalAlpha = lit;
                c.fillStyle = glow;
                c.beginPath(); c.arc(at, y, r, 0, 7); c.fill();
            }
            if (told > 0) {
                const y = onLine(x);
                c.globalAlpha = told;
                c.lineWidth = 1.8;
                c.strokeStyle = PAPER_EDGE;
                c.beginPath(); c.moveTo(x, y - 7); c.lineTo(x, y - 7 - 15 * told); c.stroke();
                letter(words, x, y - 29, 21 * Math.max(1, k * .9), 5);
            }
            c.restore();
        }
        function letter(words, x, y, px, edge) {
            c.font = `700 ${Math.round(px)}px "Alegreya Sans"`;
            c.textAlign = 'center';
            c.lineJoin = 'round';
            c.lineWidth = edge;
            c.strokeStyle = PAPER_EDGE;
            c.strokeText(words, x, y);
            c.fillStyle = LETTERS;
            c.fillText(words, x, y);
        }

        /* =====================================================================
           ONE PICTURE
           ===================================================================== */
        const feels = (name, t) => { const S = feel[name], v = clamp(t * FEEL_HZ, 0, S.length - 1.001), i = v | 0; return S[i] + (S[i + 1] - S[i]) * (v - i); };

        /** Packs are changed between two days while everybody walks on. Whoever joins comes dressed for the
            new day, and whoever leaves goes as they were: `a` what was worn, `b` what is coming, `u` how far along. */
        function dress(everybody, s, t) {
            const next = TL.scenes[s.k + 1], prev = TL.scenes[s.k - 1], half = 1.1;
            const between = (one, two) => one.endsYear ? (one.t1 + two.t0) / 2 : two.t0;
            let a = s.i, b = s.i, u = 1;
            if (next && t > between(s, next) - half) { b = next.i; u = clamp((t - between(s, next) + half) / 2 / half); }
            else if (prev && t < between(prev, s) + half) { a = prev.i; u = clamp((t - between(prev, s) + half) / 2 / half); }
            for (const p of everybody) {
                const was = p.days.has(a) ? a : b, is = p.days.has(b) ? b : a;
                p.kit = { a: days[was].kit(p), b: days[is].kit(p), u: smooth(0, 1, u) };
            }
        }

        /**
         * `at` is what film.js knows of this picture: t and dt, `clock` (seconds since
         * the page opened, which never stops, for a breath or a coat in the wind), W, H
         * and D, X, fit and zx, toX, toY, unX and ground, the trail's ink, the light, how
         * far the camera is from the trail (oz), how much of a photograph is up, and the
         * `year` that is being written in sand, if one is: how long it has been, and where it stands.
         */
        function draw(at) {
            const { t, dt, clock, W, H, D, X, fit, zx, oz, toX, toY, unX, ground, night } = at;
            const strength = 1 - smooth(.05, .4, oz);
            if (strength <= 0 || !set) {
                if (!clear) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height); clear = true; }
                if (change) { cast(change.to); change = null; }          // nobody is in view, so there is nothing to fade
                return;
            }
            clear = false;
            c.setTransform(D, 0, 0, D, 0, 0);
            c.clearRect(0, 0, W, H);
            const phone = W < 700 ? .72 : 1, h = tall = SMALLER * TALL * phone * fit * Math.pow(zx / fit, .56), k = h / TALL;
            const onLine = x => toY(ground(unX(x))), lead = toX(X), s = TL.sceneAt(t);

            const along = party.filter(p => t >= p.joins && t <= p.leaves + TL.join).map(p => {
                const day = clamp(s.k, p.a, p.b) - p.a;
                return { ...all[p.name], joins: p.joins, slot: lerp(p.ranks[Math.max(0, day - 1)], p.ranks[day], smooth(-.1, .9, t - TL.scenes[day + p.a].t0)),
                         arr: clamp((t - p.joins) / TL.join), dep: clamp((t - p.leaves) / TL.join) };
            }).sort((p, q) => p.slot - q.slot);
            const everybody = [{ ...all.me, slot: 0, arr: 1, dep: 0 }, ...along];
            // a crowd closes up, so that nobody is left outside the picture
            const deep = Math.max(1, ...everybody.map(p => p.slot * smooth(0, 1, p.arr) * (1 - smooth(0, 1, p.dep))));
            const step = Math.min(APART * k * set.gap, Math.max(h * .34, (lead - h * .72 - W * .02) / deep));
            for (const p of everybody) {
                p.x = lead - p.slot * step;
                p.ph = (X - p.slot * step / zx) / (TALL * SMALLER * phone * .80) + hash(p.seed) * .35;       // counted off the ground, so that a foot never slides
            }
            dress(everybody, s, t);

            const now = held || moments.find(g => t >= g.t0 && t < g.t0 + g.T);
            const gag = now ? { k: now.k, T: now.T, t: t - now.t0, u: clamp((t - now.t0) / now.T), who: Math.max(0, everybody.findIndex(p => p.id === now.who && p.arr >= 1 && !p.dep)) } : null;
            const N = Object.fromEntries(FEEL.map(name => [name, feels(name, t)])), F = days[s.i].facts(share(s.i, t)), light = lightNow(t);

            // a soft light behind the company, so that they read over any photograph
            const gx = lead - h * .9, gy = onLine(gx) - h * .5, halo = c.createRadialGradient(0, 0, 0, 0, 0, h * 2.6), glow = night > .5 ? '255,214,140' : '250,240,216';
            halo.addColorStop(0, `rgba(${glow},${lerp(.26, .30, night)})`);
            halo.addColorStop(1, `rgba(${glow},0)`);
            c.save();
            c.translate(gx, gy); c.scale(1.5, .8);
            c.fillStyle = halo;
            c.beginPath(); c.arc(0, 0, h * 2.6, 0, 7); c.fill();
            c.restore();

            canvas.style.opacity = strength * changing(clock);
            c.lineCap = c.lineJoin = 'round';
            c.save();
            set.live.draw(c, {
                N, F, party: everybody, gag, year: at.year, pass: light ? light.rising : 0,
                t: clock, film: t, dt, W, H, D, h, k, X: X * zx, V: TL.speedAt(t) * zx, x0: lead, walk: clamp(TL.speedAt(t) / speed),
                gy: onLine, slope: x => (onLine(x + 4) - onLine(x - 4)) / 8,
                night, line: at.ink.map(v => v * 255), lineW: 6.2 * k, onPhoto: at.onPhoto,
                light: { top: at.top.map(v => v * 255), low: at.low.map(v => v * 255), dark: at.dark.map(v => v * 255) }
            });
            c.restore();
            c.globalAlpha = 1;
            c.globalCompositeOperation = 'source-over';
            if (light && light.words) drawLight(light, { lead, k, toX, onLine });

            /* a name rides over each head just long enough to say who has come */
            if (h > 62) {
                const soon = moments.find(g => t < g.t0 + g.T && t > g.t0 - .5), hush = soon ? 1 - smooth(soon.t0 - .45, soon.t0, t) : 1;
                let edge = -1e9, row = 0;
                for (const p of everybody.filter(p => !p.me).sort((p, q) => p.x - q.x)) {
                    const said = still ? +(TL.sceneAt(p.joins + 1).k === s.k) : smooth(.5, 1, p.arr) * (1 - smooth(2.6, 3.2, t - p.joins)) * (1 - p.dep) * hush;
                    if (said <= 0) continue;
                    const px = 17 * Math.max(1, fit);
                    c.font = `700 ${Math.round(px)}px "Alegreya Sans"`;
                    const half = c.measureText(p.short).width / 2 + 5;
                    row = p.x - half < edge ? (row + 1) % 2 : 0;
                    edge = Math.max(edge, p.x + half);
                    c.globalAlpha = said;
                    letter(p.short, p.x, onLine(p.x) - set.topOf(p) * h - row * 20, px, 4);
                }
                c.globalAlpha = 1;
            }
        }

        /* =====================================================================
           THE SWITCH. The figures fade, the trail stays, and the others come up in
           their footprints.
           ===================================================================== */
        const cast = next => { set = next; choose(); };
        function changing(clock) {
            if (!change) return 1;
            change.at ??= clock;
            const u = still ? 2 : (clock - change.at) / FADE;
            if (u >= 1 && set !== change.to) cast(change.to);
            if (u >= 2) { change = null; return 1; }
            return Math.abs(1 - u);
        }
        /** Puts the named walkers on the trail. Resolves once they are ready to be seen; whoever was there stays until then. */
        async function walk(name) {
            chosen = name;
            made[name] ||= sets[name]().then(kind => ({ ...kind, live: kind.make({ people: all, year: y => ATLAS_CONFIG.COLOR_MAP[String(y)] || ATLAS_CONFIG.DEFAULT_COLOR }) }));
            try {
                const next = await made[name];
                if (next.live.ready) await next.live.ready(Object.keys(all), (tall || SMALLER * TALL * clamp(canvas.clientHeight / 860, .55, 1.5)) * canvas.width / canvas.clientWidth);
                if (chosen !== name) return;                  // somebody changed their mind
                if (!set || still) { change = null; cast(next); }
                else change = { to: next };
            } catch (error) {
                delete made[name];
                throw error;
            }
        }

        return {
            plan, draw, walk,
            /** For photographs: holds one small moment at a share of the way through it. */
            hold(k, who = 'me', u = .5, t = 0) { const g = set.moments.find(g => g.k === k); held = g ? { k, T: g.T, who, t0: t - u * g.T } : null; },
            /** How big the sand year is behind these walkers, and how much higher it stands. */
            get yearBox() { return set ? set.yearBox : [1, 0]; },
            get now() { return { set: chosen, moments: moments.map(({ k, i, who, t0 }) => ({ k, i, who, t0 })), party }; }
        };
    }

    return { friends, company };
})();
