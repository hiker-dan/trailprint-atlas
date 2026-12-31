/**
 * THE FILM'S PHOTOGRAPHS — fetching each one shortly before the walk reaches it,
 * and knowing which of them may be shown. How they look on the paper, the
 * spreading, the crumbling, is in scripts/film-paint.js; when each one is up is
 * photosAt() in scripts/film.js.
 *
 * They come from Cloudinary, whose free allowance is shared with every photograph
 * on the site, so nothing is asked for that may never be seen: only the day
 * underfoot and the ones a few seconds off, never two of the same, and a day that
 * was only dragged past is not asked for at all.
 *
 * A PHOTOGRAPH THAT IS LATE NEVER POPS IN. If it is not here when its turn comes,
 * the painted hills stay, and it spreads through the paper when it does arrive,
 * the way the first photograph of a year always does. One that never arrives
 * leaves the hills, and The Film walks on.
 */
const FilmPhotos = (() => {
    'use strict';

    const AT_ONCE = 2, HELD = 8;            // downloads at a time; pictures kept on the graphics card (about 11 MB each)
    const REST = 250;                       // ms a day must stay underfoot before anything is fetched for it
    const SPREAD = 1.5;                     // seconds for a late one to come through the paper
    /* All one shape, so that a day is cropped the same way in both ways of watching */
    const SIZES = [[1120, 618], [1600, 884], [1920, 1060]];

    /** `address(i, transform)` is where hike i's photograph is, or null. `arrived` is called when
     *  there is something new to draw or to ask for. `still`: motion is turned off, so nothing spreads. */
    function album(gl, { address, arrived, still }) {
        const have = new Map();             // hike -> { state: 'coming' | 'here' | 'lost', t, ratio, spread, seen }
        const blank = FilmInk.texture(gl, new ImageData(new Uint8ClampedArray([246, 238, 218, 255]), 1, 1));
        let day = -1, since = 0, frame = 0;

        async function bring(i, size) {
            const one = { i, state: 'coming', spread: 1, seen: -1, stop: new AbortController() };
            have.set(i, one);
            const url = address(i, `c_fill,g_auto,w_${size[0]},h_${size[1]},q_auto,f_auto`);
            for (let again = 0; ; again++) {
                try {
                    const answer = await fetch(url, { signal: one.stop.signal });
                    if (!answer.ok) throw new Error(`${answer.status} for ${url}`);
                    const picture = await createImageBitmap(await answer.blob());
                    if (have.get(i) !== one) return picture.close();
                    one.ratio = picture.width / picture.height;
                    one.t = FilmInk.texture(gl, picture);
                    one.state = 'here';
                    picture.close();
                    return arrived();
                } catch (error) {
                    if (have.get(i) !== one) return;                       // no longer wanted
                    if (again) { one.state = 'lost'; console.warn('The Film goes on without a photograph:', error); return arrived(); }
                    await new Promise(done => setTimeout(done, 1500));
                }
            }
        }
        const drop = i => {
            const one = have.get(i);
            have.delete(i);
            if (one.t) gl.deleteTexture(one.t);
            if (one.state === 'coming') one.stop.abort();
        };

        return {
            blank,
            /** Once a picture: the hikes whose photographs are wanted, the most urgent first, how many dots
             *  wide they will stand, which hikes make do with a smaller one, and the seconds since the last picture. */
            want(list, points, small, dt) {
                const now = performance.now();
                // a late one spreads a little further; once nobody is looking at it any more, it is simply here
                for (const one of have.values()) if (one.state === 'here') one.spread = still || one.seen < frame ? 1 : Math.min(1, one.spread + dt / SPREAD);
                frame++;
                if (list[0] !== day) { day = list[0]; since = now; setTimeout(arrived, REST + 10); }
                if (now - since < REST) return;
                // walked away from: a download is called off, and one that failed is tried again next time
                for (const [i, one] of have) if (one.state !== 'here' && !list.includes(i)) drop(i);
                let busy = [...have.values()].filter(one => one.state === 'coming').length;
                for (const i of list) {
                    if (busy >= AT_ONCE) break;
                    if (have.has(i) || !address(i, '')) continue;
                    const sizes = small(i) ? SIZES.slice(0, 2) : SIZES;
                    bring(i, sizes.find(s => s[0] >= points * .8) || sizes[sizes.length - 1]);
                    busy++;
                }
                // the furthest away give up their place on the graphics card
                const held = [...have.keys()].filter(i => have.get(i).state === 'here').sort((a, b) => Math.abs(b - day) - Math.abs(a - day));
                for (const i of held.slice(0, Math.max(0, held.length - HELD))) if (!list.includes(i)) drop(i);
            },
            /** The photograph of hike i, if it is here. One that is looked for before it has come starts
             *  from nothing when it does: `spread` is how far through the paper it is, 0 to 1. */
            look(i) {
                const one = have.get(i);
                if (!one) return null;
                one.seen = frame;
                if (one.state === 'here') return one;
                one.spread = 0;
                return null;
            },
            get held() { return [...have].map(([i, one]) => `${i} ${one.state}${one.state === 'here' && one.spread < 1 ? ` ${one.spread.toFixed(2)}` : ''}`); }
        };
    }

    return { album };
})();
