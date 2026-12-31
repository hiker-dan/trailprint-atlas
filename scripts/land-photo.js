/**
 * The first time a hike's map is asked to stand up, its first slide leaves the
 * mount, lands on the map's window, and turns to sand there. This is the slide's
 * half of that: the flight, and the waiting. The sand is land.js's.
 *
 * It is a file of its own, loaded with the page, because STANDING can be pressed
 * seconds before the land's own scripts are here. That is just when the photo is
 * wanted: the slide lights up and lifts off its mount at once, the land is made ready
 * while it is held there, and then it flies and crumbles without a stop. A land that
 * takes longer than that (`HELD`) finds the photo WAITING IN THE WINDOW. So nobody ever
 * looks at an empty box or a loading sign.
 *
 * HOW IT MAY MOVE. Danny saw this stick on his private page (December 2026), and
 * this is the cure, not a preference: the flight changes only `transform` and
 * `opacity`, which a browser can do without painting the photo again. Never its
 * width, its place, its crop or a filter. The crop still opens and the colour still
 * comes in, by moving, scaling and fading whole layers. And nothing heavy happens
 * while it is in the air: land.js asks `inAir` before every heavy step.
 *
 * NO STOP ON LANDING. It lay still for over a second before it crumbled, and Danny
 * wanted one movement (December 2026). So the heavy part, giving the photo to the
 * graphics chip, is done BEFORE it leaves (`ready`); the slide is back in its mount by
 * the time it lands; and the sand is told a breath early (`EARLY`), when the photo has
 * less than a dot left to go. Only a land that is slow to arrive can keep it waiting.
 *
 * THE PHOTO IS PAID FOR ONLY WHEN STANDING IS PRESSED. Every photo sent uses up some
 * of Danny's free Cloudinary plan, so the large one is asked for by the press and by
 * nothing earlier, at the very address the lightbox uses, so that it is one file for
 * both. If it is late, the slide's own small one flies, and it sharpens once it is down.
 */
const LandPhoto = (() => {

    const FLIGHT = 900, SOONEST = 220;      // ms in the air, and the longest a press waits for the sharp photo before it goes
    const EARLY = 40;                       // ms before the end of the flight that the sand is told
    const LINGER = 400;                     // ms it may lie in the window for the sharp photo. Then the small one crumbles: better soft than stuck
    const LIFT = 1.06, HELD = 2400;         // how far a slide is lifted off its mount for a land that is not ready, and the ms it is held there at most
    const LATEST = 5000;                    // ms to wait for that photo when there is no small one to fly
    const SHAPE = 3 / 2;                    // a slide's shape
    const NOTED = 'atlas-sand-seen';

    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    const lerp = (a, b, t) => a + (b - a) * t;

    /** The hikes whose photo has already turned to sand on this visit. Kept here too, for a private window that refuses. */
    const seen = new Set();
    try { JSON.parse(sessionStorage.getItem(NOTED) || '[]').forEach(id => seen.add(id)); } catch { /* as above */ }
    const note = () => { try { sessionStorage.setItem(NOTED, JSON.stringify([...seen])); } catch { /* as above */ } };

    /** A photo, opened and ready to be shown, or null. Asked for in the way that lets the graphics chip copy it. */
    function load(url) {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.alt = '';
        image.src = url;
        return image.decode().then(() => image, () => null);
    }

    /**
     * One hike's first standing.
     *
     * @param id      the hike
     * @param photo   the address of its first photo at full size, or null if it has none
     * @param slide   the mount that photo is in
     * @param strip   the column of slides, which scrolls
     * @param tab     the STANDING tab: where the photo comes from if its slide is out of sight
     * @param stage   the map's window
     * @param table   what they all stand on, and the photo is hung in
     */
    function opening({ id, photo, slide, strip, tab, stage, table }) {
        let flight = null;      // { box, inAir, left, late, back, ready, called, go, down: a promise }
        let fast = false;

        /** Where the photo leaves from: its own mount if that can be seen, otherwise the tab. */
        function mount() {
            const frame = slide?.querySelector('img').getBoundingClientRect(), column = strip.getBoundingClientRect();
            if (frame?.width && !document.body.classList.contains('sheet-full')) {
                const top = Math.max(frame.top, column.top, 0), foot = Math.min(frame.bottom, column.bottom, innerHeight);
                if (foot - top > frame.height * 0.75) return frame;
            }
            return null;
        }

        /** Puts the box exactly over the window, wherever that is now. */
        function seat(box) {
            const on = table.getBoundingClientRect(), to = stage.getBoundingClientRect();
            // inside both of their borders, as the land's own canvas is
            const place = { left: to.left + stage.clientLeft, top: to.top + stage.clientTop, width: stage.clientWidth, height: stage.clientHeight };
            box.style.left = `${place.left - on.left - table.clientLeft}px`;
            box.style.top = `${place.top - on.top - table.clientTop}px`;
            box.style.width = `${place.width}px`;
            box.style.height = `${place.height}px`;
            // The slide's own trim of the photo, as large as covers the window, and each picture centred on it.
            // In whole dots: a browser rounds a part of one its own way, and the photo twitched as the sand took over.
            const wide = Math.max(place.width, place.height * SHAPE), tall = wide / SHAPE;
            for (const image of box.querySelectorAll('img')) {
                const shape = image.naturalWidth / image.naturalHeight, wider = shape > SHAPE;
                const spare = (room, size) => Math.floor((room - size) / 2);
                const x = spare(place.width, wider ? tall * shape : wide), y = spare(place.height, wider ? tall : wide / shape);
                Object.assign(image.style, { left: `${x}px`, top: `${y}px`, width: `${place.width - 2 * x}px`, height: `${place.height - 2 * y}px` });
            }
            return { ...place, wide, tall };
        }

        /** A picture's way from one place on the screen to another: how its frame moves, and how it is scaled back inside so it is never squashed. */
        function way(to, a, b) {
            const size = ({ width, height }) => Math.max(width / to.wide, height / to.tall), boxed = [], held = [];
            for (let i = 0; i <= 40; i++) {
                const e = i / 40, now = lerp(size(a), size(b), e);
                const x = lerp(a.width, b.width, e) / to.width, y = lerp(a.height, b.height, e) / to.height;
                boxed.push({ transform: `translate(${lerp(a.left, b.left, e) - to.left}px,${lerp(a.top, b.top, e) - to.top}px) scale(${x},${y})` });
                held.push({ transform: `scale(${now / x},${now / y})` });
            }
            return { boxed, held };
        }

        /** @param ready  the land's heavy part, or nothing if the land is not here yet */
        async function fly(mine, ready) {
            const here = () => flight === mine;
            // The slide's own picture twice, one in its softened colour on top of the other, and the
            // large photo between them. On a page only just opened the large one may well come first.
            const small = slide?.querySelector('img').src, sharp = load(photo);
            const pair = small ? Promise.all([load(small), load(small)]) : [null, null];
            const [plain, soft] = await Promise.race([pair, sharp.then(here => (here ? [null, null] : pair))]);
            if (!here()) return null;

            const box = document.createElement('div'), frame = document.createElement('i'), shadow = document.createElement('b');
            box.className = 'land-photo';
            box.setAttribute('aria-hidden', 'true');
            box.append(shadow, frame);
            if (soft) soft.className = 'soft';
            /** Moves the whole of it, and is over when it is. */
            const move = ({ boxed, held }, how) => {
                shadow.animate(boxed, how);
                for (const picture of frame.children) picture.animate(held, how);
                return frame.animate(boxed, how);
            };
            const empty = (keys, how) => {           // the slide's own mount
                const before = mine.back;
                mine.back = slide.querySelector('img').animate(keys, how);
                before?.cancel();
            };

            // The land is not here yet: the slide lights up and is lifted off its mount, and is held
            // there while the heavy work is done, so that it still flies and crumbles in one movement
            let leaves = mount(), raised = null;
            if (!ready && plain && leaves) {
                const grown = { width: leaves.width * LIFT, height: leaves.height * LIFT };
                const up = { ...grown, left: leaves.left - (grown.width - leaves.width) / 2, top: leaves.top - (grown.height - leaves.height) / 2 };
                frame.append(plain, soft);
                mine.box = box;
                const to = seat(box), how = { duration: 260, easing: 'ease-out', fill: 'both' };
                table.append(box);
                mine.inAir = true;
                empty([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: 'both' });
                soft.animate([{ opacity: 1 }, { opacity: 0 }], how);
                const lifting = way(to, leaves, up);
                raised = lifting.held.at(-1);
                await move(lifting, how).finished.catch(() => {});
                mine.inAir = false;
                leaves = up;
                if (!here()) return null;
                await Promise.race([mine.called, pause(HELD)]);
                if (!here()) return null;
                ready = mine.ready;
            }
            let full = await Promise.race([sharp, pause(plain ? SOONEST : LATEST)]);
            if (!here() || !(plain || full)) return null;
            ready = ready || mine.ready;
            if (full && ready) { await ready(full); if (!here()) return null; }
            const first = !mine.box;
            if (first) frame.append(...[plain, full, soft].filter(Boolean));
            else if (full) {
                // a large photo takes a moment to be painted the first time: not in the moment it takes off
                full.animate([raised, raised], { duration: 1, fill: 'both' });
                soft.before(full);
                for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
                if (!here()) return null;
            }
            mine.left = true;
            mine.box = box;
            const to = seat(box), from = leaves || tab.getBoundingClientRect(), how = { duration: FLIGHT, easing: 'cubic-bezier(.55, 0, .15, 1)', fill: 'both' };
            if (first) table.append(box);
            stage.classList.add('arriving');
            mine.inAir = true;
            const flown = move(way(to, from, to), how);
            if (first) soft?.animate([{ opacity: 1 }, { opacity: 0 }], how);
            // The mount is empty as it leaves, and the slide is back by the time it lands: the sand has the screen to itself
            if (leaves) empty([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], FLIGHT);
            // By the flight's own clock, which starts late on a busy computer
            const nearly = async () => { while (here() && flown.currentTime < FLIGHT - EARLY) await new Promise(requestAnimationFrame); };
            await Promise.race([flown.finished.catch(() => {}), nearly()]);
            mine.inAir = false;
            if (!here()) return null;
            if (!full) {
                full = await Promise.race([sharp, pause(LINGER)]);
                if (!here()) return null;
                if (full) {
                    mine.late = true;
                    frame.append(full);
                    full.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease' });
                }
            }
            seat(box);
            return full || plain;
        }

        const api = {
            /** Is this the hike's first standing of the visit, and does the visitor want movement at all? */
            get due() { return !seen.has(id) && !matchMedia('(prefers-reduced-motion: reduce)').matches; },
            hasPhoto: !!photo,
            /** Sends the photo off, unless it is on its way already. Resolves to it once it is down, or to null. */
            lift(ready) {
                if (flight) {
                    if (ready && !flight.left) { flight.ready = ready; flight.go(); }
                    return flight.down;
                }
                fast = false;
                const mine = flight = { box: null, inAir: false, left: false, late: false, back: null, ready: null, down: null };
                mine.called = new Promise(resolve => { mine.go = resolve; });
                return (mine.down = photo ? fly(mine, ready) : Promise.resolve(null));
            },
            get inAir() { return !!flight?.inAir; },
            /** The window has changed size. One still in the air is put right as it lands. */
            refit() { if (flight?.left && !flight.inAir) seat(flight.box); },
            /** Somebody has pressed something else, and would like to get on. */
            hasten() { fast = true; },
            get fast() { return fast; },
            /** The sand has it now: the same picture is on the land's own canvas underneath. */
            handOver() {
                const { box, late } = flight || {};
                // the sand has the sharp photo: over a small one that flew, it comes through instead of jumping
                if (late) box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'both' }).finished.then(() => box.remove(), () => box.remove());
                else box?.remove();
                flight = null;
                seen.add(id);
                note();
            },
            /** The photo goes, at once, and its slide is back in the mount. */
            callOff() {
                table.querySelectorAll('.land-photo').forEach(box => box.remove());
                flight?.back?.cancel();
                stage.classList.remove('arriving');
                flight = null;
            },
            /** Stopped before the mountain was whole, it counts as not having played. */
            forget() { if (seen.delete(id)) note(); }
        };
        return api;
    }

    return { opening };
})();
