/**
 * The standing land, part five: the hand that moves round it.
 *
 *   press and drag          sideways turns it, up and down tilts it
 *   two fingers             slide it, any way
 *   pinch, or a mouse wheel closer and further off, toward the spot under the pointer
 *   double-click            goes to that spot
 *   right-drag, Shift-drag  slides it, for a mouse
 *   the slip in the corner  minus and plus; how high the eye stands; and, once the land
 *                           has been moved, the way back to the first view
 *   arrows, + and -, 0      the same from the keyboard, and Shift with arrows slides
 *
 * The first version could only be turned, and Danny called it "clunky, unintuitive
 * and a sucky experience" (December 2026). In the second, two fingers on a trackpad
 * zoomed, slowly, when he meant to slide, and he could not find the tilt. The rules:
 *
 *   - THE GROUND GOES WHERE THE HAND GOES. It used to turn the other way.
 *   - TWO FINGERS NEVER ZOOM. A browser reports them and a mouse wheel as the same
 *     event, so each scroll is told apart as it begins (`kindOf`).
 *   - THE ANGLE IS THE HAND'S. Where a hill is in the way the eye goes up, or rather
 *     it and the spot it looks at do, and the angle is left alone (`clear`). It used
 *     to be tipped back up, so close to a cliff a hand pulled and nothing tilted.
 *   - WHAT IS UNDER THE POINTER STAYS UNDER IT, closing in or sliding.
 *   - NOTHING ELSE MOVES. The land used to be fitted to the window afresh at every
 *     angle, so it swelled and shrank as it turned (see standBack() in land.js).
 *
 * There was a compass in the corner until Danny asked what it was for (December 2026).
 * Pressing it went back to the first view, and nothing about it said so. That is a
 * button of its own now, which is only there when there is somewhere to go back from.
 *
 * PRESS AND DRAG HAS TO BE SHOWN. Everything else is tried without being told, but
 * nobody guesses that the land wants holding (Danny, December 2026). So until somebody
 * has done it, a drawn hand does it once: it presses, goes round a small oval, and the
 * land turns and tilts under it by just what a real hand would have done (`teach`).
 *
 * SCROLLING IS SHARED WITH THE PAGE. A scroll that began somewhere else stays the
 * page's. So does one that would push the land past where it can go, and a wheel
 * turned away when the land is already as far off as it gets. Once a scroll is the
 * land's it is the land's to its end, or the page would lurch.
 *
 * Everything here is a wish (`to...`, `owed`) that the picture then catches up with,
 * so an uneven hand still moves the land evenly. All of it counts only as far as the
 * land is up: at() fades it out on the way down, which is what lets the land lie down
 * into its own map from wherever it was left.
 */
const LandHand = (() => {
    const { DEPTH, clamp, lerp, sstep } = LandGround;

    const CLOSEST = Math.log(5);         // closer than this the ground's own photo has no more to show
    const LOW = 0.07, HIGH = 1.50;       // how low the eye may sink and how high it may climb, in radians
    const PER_DOT = 0.0050;              // radians turned for each dot the hand moves
    const TIP = 0.0068;                  // and tilted: side-on to overhead is about two hundred dots
    const ROAM = 0.6;                    // how far a hand may slide it while all of it is in view
    const HAND = 24, KEY = 8;            // how quickly the picture catches up with a hand, and with a key, per second

    const LESSON = { press: 0.5, move: 0.85, still: 3.25, open: 3.45, gone: 4.0, wide: 36, high: 21 };   // seconds, and dots

    const ease = u => u * u * u * (u * (u * 6 - 15) + 10);
    const SVG = inside => `<svg viewBox="-23 -23 46 46" aria-hidden="true">${inside}</svg>`;

    /**
     * @param stage, canvas   where it is drawn, and the slip hung
     * @param listen          adds a listener that goes when the land goes
     * @param view            { yaw, pit }: the first view, which a hand is measured from
     * @param camera          () => the eye as it is at this moment
     * @param groundAt        the height of the ground
     * @param ready           () => is the land up, and so in anybody's hand?
     * @param still           () => no movement but the hand's own
     * @param wake            called whenever there is something new to draw
     * @param unsure          () => has nobody yet shown that they know how to turn it?
     */
    function take({ stage, canvas, listen, view, camera, groundAt, ready, still, wake, unsure }) {
        let turn = 0, tilt = 0, near = 0, spot = [0, 0, 0], rise = 0;    // where the eye is: `near` is a logarithm, `spot` is what it turns about
        let toTurn = 0, toTilt = 0, toNear = 0, owed = [0, 0];           // where it has been asked to be, and how far it has yet to slide
        let pace = HAND, glide = 0;      // the turn left in it after a flick, in radians a second
        let grip = null;                 // the pointer that has hold of it
        let track = { way: [0, 0], left: 0 };   // sliding over a slope: see hug()
        let pin = null;                  // a piece of ground held under a point of the window
        let flight = null;               // a move it makes by itself
        let guide = null;                // the dot walking the trail, which a close view goes along with
        let roam = 0, toRoam = 0;        // how far from the middle it may stand while all of it is in view
        let used = false;
        let lesson = null, dragged = false, lessons = 0;     // the drawn hand that shows how it is done
        let stirring = false, before = [];   // did the last step of time move anything?

        const woke = () => { stirring = true; wake(); };

        /* ----- where things are ----- */

        /** The ground under a point of the window; past the land's edge, the level it is turning about. */
        function pick(x, y) {
            const K = camera(), d = K.ray(x, y);
            for (let s = 0.05; s < 9; s += 0.006) {
                const p = K.at.map((c, i) => c + d[i] * s);
                if (Math.abs(p[0]) < 1 && Math.abs(p[2]) < 0.5 && groundAt(p[0], p[2]) >= p[1]) return p;
                if (p[1] < -DEPTH) break;
            }
            const s = (spot[1] - K.at[1]) / d[1], p = K.at.map((c, i) => c + d[i] * s);
            return d[1] < -0.04 && Math.abs(p[0]) < 1.5 && Math.abs(p[2]) < 1 ? p : null;
        }

        /** Slides the eye, and nothing else, until the pinned ground is under its point of the window again. */
        function keep() {
            const K = camera(), d = K.ray(pin.x, pin.y), s = (pin.ground[1] - K.at[1]) / d[1];
            if (!(d[1] < -0.02 && s > 0 && s < 9)) return;
            spot[0] += pin.ground[0] - K.at[0] - d[0] * s;
            spot[2] += pin.ground[2] - K.at[2] - d[2] * s;
        }

        /**
         * Slides the ground by so many dots of the window, as it lies under this point.
         * Toward the horizon a dot is a very long way, so there it goes slower than the hand.
         */
        function slide(dx, dy, x, y, floor) {
            const K = camera(), d = K.ray(x, y), to = K.ray(x + dx, y + dy), steep = Math.min(d[1], -0.3);
            const far = Math.min((floor - K.at[1]) / steep, 6), sink = (to[1] - d[1]) / steep;
            owed[0] -= (to[0] - d[0] - d[0] * sink) * far;
            owed[1] -= (to[2] - d[2] - d[2] * sink) * far;
            track.way = [d[0] / steep, d[2] / steep];
        }

        /**
         * Sliding over a slope the eye goes up or down with it, and that alone would carry the
         * ground out from under the hand, half as far again beside a cliff. So the eye goes back
         * along the hand's own line of sight instead of straight up. Only for as long as it
         * slides, and never by more than part of the slide, or a steep slope would run away.
         */
        function hug(rose, slid) {
            track.left = track.left * 0.93 + slid * 0.7;
            const by = track.way.map(c => c * rose), far = Math.hypot(...by), share = far > track.left ? track.left / far : 1;
            spot[0] += by[0] * share;
            spot[2] += by[1] * share;
            track.left -= far * share;
        }

        /** The lie of the land about a spot, not every rock on it: the eye rides on this. */
        function level([x, , z]) {
            let sum = 0;
            for (let i = -2; i <= 2; i++) {
                for (let j = -2; j <= 2; j++) sum += groundAt(clamp(x + i * 0.05, -0.99, 0.99), clamp(z + j * 0.05, -0.49, 0.49));
            }
            return sum / 25;
        }
        const ride = (p, close) => level(p) * sstep(0, 0.7, close);

        /** The closer, the further from the middle it may look. With all of it in view it stands in the middle. */
        function fence(p, close, loose = roam) {
            const room = Math.max(loose, Math.min(1, (1 - Math.exp(-close)) * 1.8));
            const deep = Math.min(0.5, room * 0.8);
            return [clamp(p[0], -room, room), p[1], clamp(p[2], -deep, deep)];
        }

        /**
         * The eye never goes into a hillside, and close up it never loses the spot it is
         * turning about behind one. The two of them go straight up until it is clear.
         */
        function clear(dt) {
            let need = 0, hurry = 3.5;
            if (near > 0.05) {
                const K = camera(), pit = view.pit + tilt;
                const back = Math.hypot(K.at[0] - spot[0], K.at[1] - spot[1] - rise, K.at[2] - spot[2]);
                const over = (x, z) => (Math.abs(x) < 1 && Math.abs(z) < 0.5 ? groundAt(x, z) : -9);
                const eye = [spot[0] - Math.sin(K.yaw) * Math.cos(pit) * back, spot[1] + Math.sin(pit) * back, spot[2] + Math.cos(K.yaw) * Math.cos(pit) * back];
                const top = Math.max(spot[1], over(spot[0], spot[2])) + 0.03;
                let hill = 0, buried = 0;
                for (let f = 0.06; f < 1; f += 0.03) hill = Math.max(hill, over(lerp(spot[0], eye[0], f), lerp(spot[2], eye[2], f)) + 0.01 - lerp(top, eye[1], f));
                for (const [a, b] of [[0, 0], [0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]]) buried = Math.max(buried, over(eye[0] + a, eye[2] + b) + 0.05 - eye[1]);
                // the dot walking the trail has to stay in the window, so for that it goes up only a little
                if (guide) hill = Math.min(hill, 0.15 * back);
                need = Math.max(buried, hill * sstep(0.2, 0.8, near));
                if (need > rise) hurry = buried > rise ? 14 : 6;
            }
            rise = towards(rise, need, 1 - Math.exp(-dt * hurry));
        }

        const towards = (a, b, share) => (Math.abs(b - a) < 6e-4 ? b : a + (b - a) * share);     // less than a dot is there
        const tip = pit => clamp(pit, LOW - view.pit, HIGH - view.pit);

        /* ----- the wishes ----- */

        /** A hand on it ends whatever it was doing by itself, right where it is. */
        function halt() {
            flight = lesson = null;
            [toTurn, toTilt, toNear] = [turn, tilt, near];
            guide = pin = null;
            glide = 0;
            owed = [0, 0];
            used = true;
        }

        function fly(seconds, to) {
            const close = to.near ?? near, spotNow = fence(to.spot || spot, close);
            const from = { turn, tilt, near, spot };
            halt();
            spotNow[1] = ride(spotNow, close);
            flight = { t: 0, seconds, from, to: { turn: to.turn ?? turn, tilt: to.tilt ?? tilt, near: close, spot: spotNow } };
            woke();
        }

        /** Back to the first view, the short way round. */
        function home() {
            turn = Math.atan2(Math.sin(turn), Math.cos(turn));
            toRoam = 0;
            fly(0.9, { turn: 0, tilt: 0, near: 0, spot: [0, 0, 0] });
        }

        /** One press of plus or minus. Pressed again while it is still moving, it adds up. */
        function closer(by) {
            const from = flight ? flight.to.near : near, dot = guide;
            const close = clamp(from + by, 0, CLOSEST);
            if (!close) toRoam = 0;
            fly(0.5, { near: close, spot: !close ? [0, 0, 0] : by > 0 && dot || (flight ? flight.to.spot : spot) });
        }

        /** One press of the eye on its arc: up to overhead, then side-on, then as it first stood. */
        function look() {
            const now = view.pit + (flight ? flight.to.tilt : tilt), stops = [0.2, view.pit, HIGH].sort((a, b) => a - b);
            const next = stops.find(pit => pit > now + 0.12) ?? stops[0];
            fly(0.7, { tilt: next - view.pit });
        }

        /* ----- showing how ----- */

        /** Not over somebody's own move, not for anybody who turned motion off, and twice is plenty. */
        function teach() {
            if (lesson || flight || grip || glide || dragged || !unsure() || still() || !ready() || lessons >= 2) return;
            lessons++;
            lesson = { t: 0, turn, tilt };
        }

        /** How far round its oval the hand is, how firmly it holds, and how clearly it is seen. */
        function lessonAt(t) {
            const L = LESSON, round = Math.PI * 2 * sstep(L.move, L.still, t);
            return {
                x: L.wide * (1 - Math.cos(round)), y: -L.high * Math.sin(round),
                hold: sstep(L.press, L.move - 0.1, t) * (1 - sstep(L.still, L.open, t)),
                seen: sstep(0, 0.4, t) * (1 - sstep(L.open, L.gone, t))
            };
        }

        /* ----- one step of time ----- */

        function advance(dt) {
            const jump = still();
            if (lesson) {
                lesson.t += dt;
                const { x, y } = lessonAt(lesson.t);
                turn = toTurn = lesson.turn + x * PER_DOT;
                tilt = toTilt = tip(lesson.tilt + y * TIP);
                if (lesson.t >= LESSON.gone) lesson = null;
            } else if (flight) {
                flight.t = jump ? 1 : Math.min(1, flight.t + dt / flight.seconds);
                const { from, to } = flight, k = ease(flight.t);
                toTurn = turn = lerp(from.turn, to.turn, k);
                toTilt = tilt = lerp(from.tilt, to.tilt, k);
                toNear = near = lerp(from.near, to.near, k);
                spot = from.spot.map((c, i) => lerp(c, to.spot[i], k));
                if (flight.t === 1) flight = null;
            } else {
                if (glide && !grip) {
                    toTurn += glide * dt;
                    glide *= Math.exp(-dt * 3.6);
                    if (Math.abs(glide) < 0.004) glide = 0;
                }
                const catchUp = jump ? 1 : 1 - Math.exp(-dt * pace);
                turn = towards(turn, toTurn, catchUp);
                tilt = towards(tilt, toTilt, catchUp);
                near = towards(near, toNear, jump ? 1 : 1 - Math.exp(-dt * 12));
                if (guide && near > 0.12) {
                    const along = jump ? 1 : 1 - Math.exp(-dt * 4.5);
                    [spot[0], spot[2]] = [towards(spot[0], guide[0], along), towards(spot[2], guide[2], along)];
                }
                const share = jump ? 1 : 1 - Math.exp(-dt * HAND), step = owed.map(c => (Math.abs(c) < 6e-4 ? c : c * share));
                const asked = [spot[0] + step[0], spot[1], spot[2] + step[1]];
                owed = owed.map((c, i) => c - step[i]);
                spot = [...asked];
                spot[1] = towards(spot[1], ride(spot, near), jump ? 1 : 1 - Math.exp(-dt * 6));
                if (!pin) hug(spot[1] - asked[1], Math.hypot(...step));
                asked[0] = spot[0]; asked[2] = spot[2];
                if (pin) {
                    keep();
                    if (near === toNear) pin = null;
                }
                spot = fence(spot, near);
                if (spot[0] !== asked[0] && !pin) owed[0] = 0;      // it has come to its edge: the rest is let go
                if (spot[2] !== asked[2] && !pin) owed[1] = 0;
            }
            roam = towards(roam, toRoam, toRoam > roam || jump ? 1 : 1 - Math.exp(-dt * 5));
            clear(dt);
            const now = [turn, tilt, near, rise, roam, ...spot];
            stirring = !!flight || !!lesson || !!glide || now.some((c, i) => Math.abs(c - before[i]) > 1e-5);
            before = now;
        }

        /* ===================== the pointer ===================== */

        const place = event => {
            const box = canvas.getBoundingClientRect();
            return [event.clientX - box.left, event.clientY - box.top];
        };

        listen(canvas, 'pointerdown', event => {
            if (!ready() || grip || event.button === 1) return;
            canvas.setPointerCapture(event.pointerId);
            halt();
            pace = HAND;
            const [x, y] = place(event), slides = event.button === 2 || event.shiftKey || event.ctrlKey;
            grip = { id: event.pointerId, x, y, from: [x, y], slides, across: 0, down: 0, floor: pick(x, y)?.[1] ?? spot[1], trail: [] };
            if (slides) toRoam = ROAM;
            stage.classList.add('land-held');
            woke();
        });

        let passing = { at: -1e9, far: 0, x: 0, y: 0 };
        listen(canvas, 'pointermove', event => {
            // A pointer going to and fro over the land with nothing held is somebody trying to move it
            if (!grip && !dragged && ready() && event.pointerType === 'mouse') {
                const now = performance.now();
                if (now - passing.at > 900) passing.far = 0;
                else passing.far += Math.hypot(event.clientX - passing.x, event.clientY - passing.y);
                Object.assign(passing, { at: now, x: event.clientX, y: event.clientY });
                if (passing.far > 900) { passing.far = 0; teach(); woke(); }
            }
            if (!grip || event.pointerId !== grip.id) return;
            const [x, y] = place(event), dx = x - grip.x, dy = y - grip.y;
            if (grip.slides) slide(dx, dy, grip.x, grip.y, grip.floor);
            else {
                // Nobody's hand runs quite straight. One that is clearly turning it does not
                // tilt it as well, and one that is clearly tilting it does not turn it.
                grip.across = grip.across * 0.8 + Math.abs(dx);
                grip.down = grip.down * 0.8 + Math.abs(dy);
                const lean = grip.down / (grip.across + grip.down || 1), turned = dx * sstep(0.1, 0.4, 1 - lean);
                toTurn += turned * PER_DOT;
                toTilt = tip(toTilt + dy * TIP * sstep(0.1, 0.4, lean));
                dragged ||= Math.hypot(x - grip.from[0], y - grip.from[1]) > 24;
                grip.trail.push([event.timeStamp, turned]);
                if (grip.trail.length > 24) grip.trail.shift();
            }
            Object.assign(grip, { x, y });
            woke();
        });

        const letGo = event => {
            if (!grip || event.pointerId !== grip.id) return;
            // a flick keeps turning for a moment; a hand that had stopped leaves it where it is
            const recent = grip.trail.filter(([at]) => event.timeStamp - at < 90);
            if (recent.length > 1 && !still()) glide = clamp(recent.reduce((sum, [, dx]) => sum + dx, 0) / 0.09 * PER_DOT, -5, 5);
            if (Math.abs(glide) < 0.15) glide = 0;
            grip = pin = null;
            stage.classList.remove('land-held');
            woke();
        };
        listen(canvas, 'pointerup', letGo);
        listen(canvas, 'pointercancel', letGo);
        listen(canvas, 'contextmenu', event => event.preventDefault());

        listen(canvas, 'dblclick', event => {
            const ground = ready() && pick(...place(event));
            if (ground) fly(1, { near: clamp(Math.max(near + 0.55, 0.8), 0, CLOSEST), spot: ground });
        });

        /* ----- two fingers, a pinch, and a mouse's wheel ----- */

        let scroll = { last: -1e9, kind: '', ours: false, floor: 0 }, pageMoved = -1e9;
        listen(window, 'scroll', () => { pageMoved = performance.now(); }, { passive: true });

        /**
         * All three arrive as the same event. A pinch always carries Ctrl. Firefox counts a
         * wheel in lines and fingers in dots, as long as deltaMode is what it is asked first.
         * Chrome and Safari say dots for both, but a wheel there comes in whole notches: 4.000244
         * dots on a Mac, and elsewhere 120 in the older wheelDeltaY. (Not a hundred dots: on a
         * Windows screen set to 125% a notch is 80.) Fingers start with one or two.
         */
        const NOTCH = 4.000244140625;
        function kindOf(event) {
            if (event.ctrlKey) return 'pinch';
            if (event.deltaMode !== 0) return 'wheel';
            const down = Math.abs(event.deltaY), old = Math.abs(event.wheelDeltaY || 0);
            return !event.deltaX && down && (down % NOTCH === 0 || (old && old % 120 === 0) || down >= 100) ? 'wheel' : 'fingers';
        }
        /** How far a wheel was turned, in the lines Firefox would have counted. */
        function lines(event) {
            const down = Math.abs(event.deltaY);
            if (event.deltaMode !== 0) return down;
            return down % NOTCH === 0 ? down / NOTCH : Math.abs(event.wheelDeltaY || 0) / 40 || down / 33;
        }

        listen(stage, 'wheel', event => {
            if (!ready()) return;
            const kind = kindOf(event), down = event.deltaY, across = event.deltaX, now = performance.now(), [x, y] = place(event);
            if (now - scroll.last > 250 || event.ctrlKey !== (scroll.kind === 'pinch')) {
                const passing = kind !== 'pinch' && now - pageMoved < 700;
                let stuck = kind === 'wheel' && down > 0 && toNear <= 0;
                if (kind === 'fingers' && Math.abs(down) > Math.abs(across)) {
                    // would the land move at all, or is it at its edge already?
                    const { f } = camera(), way = Math.sign(down) * -0.05, flat = Math.hypot(f[0], f[2]) || 1;
                    const there = fence([spot[0] + f[0] / flat * way, 0, spot[2] + f[2] / flat * way], near, ROAM);
                    stuck = Math.hypot(there[0] - spot[0], there[2] - spot[2]) < 0.012;
                }
                scroll = { kind, ours: !passing && !stuck, floor: pick(x, y)?.[1] ?? spot[1] };
            }
            scroll.last = now;
            if (!scroll.ours) return;
            if (event.cancelable) event.preventDefault();
            if (grip) return;
            if (flight || lesson || guide || glide) halt();
            used = true;
            if (scroll.kind === 'fingers') {
                pin = null;
                toRoam = ROAM;
                slide(-across, -down, x, y, scroll.floor);
            } else {
                const by = scroll.kind === 'pinch' ? clamp(down, -60, 60) * 0.014 : Math.sign(down) * clamp(lines(event) * 0.06, 0.12, 0.35);
                toNear = clamp(toNear - by, 0, CLOSEST);
                if (toNear === 0) toRoam = 0;
                if (!pin || Math.hypot(pin.x - x, pin.y - y) > 3) {
                    const ground = pick(x, y);
                    pin = ground && { ground, x, y };
                }
            }
            woke();
        }, { passive: false });

        // Safari keeps a pinch to itself, in events of its own, and would zoom the page with it
        let spread = 0;
        for (const kind of ['gesturestart', 'gesturechange', 'gestureend']) {
            listen(stage, kind, event => {
                if (!ready() || !(event.scale > 0)) return;
                event.preventDefault();
                if (kind === 'gestureend' || grip) return;
                if (kind === 'gesturestart') {
                    halt();
                    spread = toNear;
                    const [x, y] = place(event), ground = pick(x, y);
                    pin = ground && { ground, x, y };
                }
                toNear = clamp(spread + Math.log(event.scale) * 1.2, 0, CLOSEST);
                if (toNear === 0) toRoam = 0;
                woke();
            }, { passive: false });
        }

        /* ----- the keyboard ----- */

        listen(canvas, 'keydown', event => {
            if (!ready() || event.metaKey || event.ctrlKey || event.altKey) return;
            const [x, y] = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] || [0, 0];
            if (x || y) {
                if (event.shiftKey) {
                    const { R } = camera(), far = 0.16 / Math.exp(near);
                    roam = toRoam = ROAM;
                    // the ground moves the way the arrow points, so the eye goes the other way
                    fly(0.3, { spot: [spot[0] - (R[0] * x - R[2] * y) * far, 0, spot[2] - (R[2] * x + R[0] * y) * far] });
                } else {
                    if (flight || lesson || guide || glide) halt();      // a held key adds to its own last press
                    used = true;
                    pace = KEY;
                    toTurn += x * 0.16;
                    toTilt = tip(toTilt + y * 0.12);
                }
            } else if ('+=-_'.includes(event.key)) closer('+='.includes(event.key) ? 0.4 : -0.4);
            else if (event.key === '0' || event.key === 'Home') home();
            else return;
            event.preventDefault();
            woke();
        });

        /* ===================== the slip in the corner ===================== */

        const slip = document.createElement('div');
        slip.className = 'land-slip';
        slip.setAttribute('role', 'group');
        slip.setAttribute('aria-label', 'Move round the land');
        slip.innerHTML = `
            <button type="button" class="ls-back" aria-label="Back to the first view" disabled>${SVG('<circle class="face" r="22"/><path d="M-9.5-3A10 10 0 1 1-9 5M-10.5-10.5V-3H-3"/>')}</button>
            <div class="ls-zoom">
                <button type="button" aria-label="Further off">${SVG('<path d="M-9 0H9"/>')}</button>
                <button type="button" aria-label="Closer">${SVG('<path d="M-9 0H9M0-9V9"/>')}</button>
            </div>
            <button type="button" class="ls-eye" role="slider" aria-orientation="vertical" aria-label="How high to look from" aria-valuemin="0" aria-valuemax="90">
                ${SVG('<circle class="face" r="22"/><path class="arc" d="M10 10A19 19 0 0 0-9-9"/><path class="hill" d="M-17 12-10 2-7 6-5 4 1 12Z"/><g><path class="sight" d="M-9 10H10"/><circle class="bead" cx="10" cy="10" r="4.4"/></g>')}</button>`;
        const [back, out, into, eye] = slip.querySelectorAll('button'), bead = eye.querySelector('g');
        listen(out, 'click', () => ready() && closer(-0.45));
        listen(into, 'click', () => ready() && closer(0.45));
        listen(back, 'click', () => {
            if (!ready()) return;
            if (document.activeElement === back) canvas.focus({ preventScroll: true });     // it is about to go
            home();
        });

        // The eye on its arc: pulled along it, or pressed for the next of three heights
        let pull = null;
        listen(eye, 'pointerdown', event => {
            if (!ready() || event.button) return;
            eye.setPointerCapture(event.pointerId);
            pull = { x: event.clientX, y: event.clientY, far: 0 };
        });
        listen(eye, 'pointermove', event => {
            if (!pull) return;
            const dx = event.clientX - pull.x, dy = event.clientY - pull.y, pit = view.pit + toTilt;
            pull.far += Math.hypot(dx, dy);
            Object.assign(pull, { x: event.clientX, y: event.clientY });
            if (pull.far < 4) return;
            if (flight || lesson || guide || glide) halt();
            used = true;
            pace = HAND;
            toTilt = tip(toTilt - (dx * Math.sin(pit) + dy * Math.cos(pit) + (dy - dx) * 0.4) / 45);
            woke();
        });
        let pulled = false;
        for (const end of ['pointerup', 'pointercancel']) listen(eye, end, () => { pulled = pull?.far >= 4; pull = null; });
        listen(eye, 'click', () => {
            if (ready() && !pulled) look();
            pulled = false;
        });
        listen(eye, 'keydown', event => {
            const way = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
            if (!way || !ready()) return;
            event.preventDefault();
            if (flight || lesson || guide || glide) halt();
            used = true;
            pace = KEY;
            toTilt = tip(toTilt + way * 0.12);
            woke();
        });

        // The drawn hand, in the line of the hike stamps, on the same round of paper as the
        // buttons in the corner. As it holds, the fingers curl and a brass ring closes in.
        const drawn = document.createElement('div');
        drawn.className = 'land-lesson';
        drawn.setAttribute('aria-hidden', 'true');
        drawn.innerHTML = SVG('<circle class="face"/><circle class="ring"/><path/>');
        const [paper, ring, line] = drawn.querySelectorAll('circle, path');
        const FINGERS = [[-9.2, -3.6], [-11.4, -4.6], [-10.4, -4.2], [-7.2, -2.8]];     // how high each stands, open and curled
        function draw() {
            const s = lesson ? lessonAt(lesson.t) : { seen: 0 };
            drawn.style.opacity = s.seen;
            if (!s.seen) return;
            const { W, H } = camera(), at = (open, shut) => lerp(open, shut, s.hold).toFixed(2);
            drawn.style.translate = `${(W * 0.5 - LESSON.wide + s.x).toFixed(1)}px ${(H * 0.66 + s.y - (1 - s.seen) * 5).toFixed(1)}px`;
            let hand = `M-3.4 12.2C-4.6 10.2 ${at(-7.4, -6.8)} 8 ${at(-10.6, -9)} ${at(3.4, 5)}C${at(-12.2, -10.4)} ${at(1.2, 3)} ${at(-9.6, -8.4)} ${at(-0.4, 1.4)} ${at(-7.8, -6.6)} ${at(1.8, 2.6)}L-6.6 ${at(3.4, 3.6)}`;
            FINGERS.forEach(([open, shut], i) => {
                const x = -6.6 + i * 3.5, top = at(open + 1.75, shut + 1.75);
                hand += `${i ? `M${x} ${at(FINGERS[i - 1][0] + 1.75, FINGERS[i - 1][1] + 1.75)}` : ''}V${top}A1.75 1.75 0 0 1 ${x + 3.5} ${top}${i < 3 ? `V${at(1.2, 0.6)}` : ''}`;
            });
            line.setAttribute('d', `${hand}V5.4C7.4 8.6 5.6 9.8 5.2 12.2`);
            paper.setAttribute('r', at(22, 19.6));
            ring.setAttribute('r', at(20, 17));
            ring.style.opacity = s.hold;
        }

        let height = null;
        /** Sets the eye on its arc, and offers the way back once there is one. */
        function show() {
            draw();
            if (lesson) return;
            const to = flight ? flight.to : { turn: toTurn, tilt: toTilt, near: toNear, spot };
            const away = [to.turn, to.tilt, to.near, to.spot[0], to.spot[2]].some(c => Math.abs(c) > 0.03);
            if (back.disabled === away) back.disabled = !away;
            const pit = Math.round((view.pit + tilt) * 180 / Math.PI * 2) / 2;
            if (pit === height) return;
            height = pit;
            bead.setAttribute('transform', `rotate(${-pit} -9 10)`);
            eye.setAttribute('aria-valuenow', Math.round(pit));
            eye.setAttribute('aria-valuetext', `${Math.round(pit)} degrees above the ground`);
        }

        return {
            slip, drawn, show, advance, teach,
            get moving() { return stirring; },
            /** true once anybody has moved it */
            get used() { return used; },
            /** true while it is being shown how to move it, and once somebody has done it */
            get teaching() { return !!lesson; },
            get learned() { return dragged; },
            /** the part of the window the drawn hand goes about in */
            room: (W, H) => [W * 0.5 - LESSON.wide - 24, H * 0.66 - LESSON.high - 24, W * 0.5 + LESSON.wide + 24, H * 0.66 + LESSON.high + 24],
            get held() { return !!grip; },
            /**
             * Where the eye has been put, as far as it counts at this point of the movement.
             * By 0.54 it counts for nothing: from there down the window has to be full of map.
             */
            at(v) {
                const share = sstep(0.54, 1, v);
                return {
                    turn: turn * share, tilt: tilt * share, zoom: Math.exp(near * share),
                    spot: [spot[0] * share, (spot[1] + rise) * share, spot[2] * share]
                };
            },
            /** The slow sway it stands with becomes the hand's own, so taking hold of it moves nothing. */
            inherit(more) { turn += more; toTurn += more; },
            /** The dot on the trail: a view that is close goes along with it. */
            lead(p) {
                if (!p || grip) { guide = null; return; }
                if (flight || lesson || pin || glide) halt();
                guide = p;
            },
            /** The land is going down: it lets go, and turns back the short way. */
            release() {
                halt();
                grip = null;
                stage.classList.remove('land-held');
                turn = toTurn = Math.atan2(Math.sin(turn), Math.cos(turn));
            },
            reset() { turn = tilt = near = rise = toTurn = toTilt = toNear = glide = roam = toRoam = 0; spot = [0, 0, 0]; owed = [0, 0]; flight = lesson = pin = guide = null; },
            /** For the checker: puts the eye somewhere at once. */
            put(to) {
                [turn, tilt, near, spot] = [to.turn ?? turn, tip(to.tilt ?? tilt), to.near ?? near, to.spot || spot];
                [toTurn, toTilt, toNear] = [turn, tilt, near];
                flight = lesson = pin = guide = null;
                owed = [0, 0];
                spot = fence(spot, near);
                spot[1] = ride(spot, near);
                clear(9);
            },
            get state() { return { turn, tilt, near, spot, rise, flying: !!flight }; }
        };
    }

    return { take };
})();
