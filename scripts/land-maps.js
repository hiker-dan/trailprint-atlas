/**
 * The standing land, part two: the page's own two flat maps, lent to it.
 *
 * The land lies down INTO the map, so the map under it has to be the very one on
 * the page. Two things make that so:
 *
 *   - THE PICTURES are the tiles Leaflet has already loaded, copied to the
 *     graphics chip. hike-detail.js keeps hold of them as they arrive, and asks
 *     for them with crossOrigin, without which a browser will show a tile but
 *     never let it be copied.
 *   - THE PLACE comes from the same sum Leaflet uses (Web Mercator), read off the
 *     map as it is framed at that moment: lie() says how to look straight down so
 *     the land falls exactly on it. The trail must never jump when the two swap.
 *
 * As the table turns, its corners show ground the flat window never did. A ring
 * of tiles one zoom step back fills them. It is asked for only when somebody
 * presses STANDING, so a visitor who never does downloads none of it.
 */
const LandMaps = (() => {

    const AROUND = 2 * Math.PI * 6378137;    // the earth, in the metres maps are drawn in
    const TILE = 256;
    const PAPER = [0xec / 255, 0xe3 / 255, 0xce / 255, 1];   // what the page shows where a tile is missing
    const MOST = 2.6;           // the ring's radius never passes this, in half-diagonals of the window
    const REACH = 1.35;         // how far the map spreads out from the land, in the same
    const PATIENCE = 2500;      // ms a press waits for tiles before it goes ahead without them

    /** Resolves when `promise` does, or after `ms`, whichever is sooner. Never fails. */
    const within = (promise, ms) => Promise.race([
        Promise.resolve(promise).catch(() => {}), new Promise(resolve => setTimeout(resolve, ms))]);

    class Maps {
        /**
         * @param ground  the LandGround.Ground that will wear them
         * @param sheets  [survey, aerial], each { map, layer, tiles, url }: `tiles` is a
         *                Map of the images on show to their coordinates
         * @param head    the land file's own header: where its middle is, how wide, how turned
         * @param sight   tells how far from the land's middle the turning table will ever show, in land units
         */
        constructor(ground, sheets, head, sight) {
            Object.assign(this, { ground, sheets, head, sight });
            const turn = head.a * Math.PI / 180;
            this.yaw = -Math.atan2(Math.sin(turn), Math.cos(turn));    // north at the top
            this.printed = '';     // the framing the pictures on the chip were taken in
            this.ringed = '';
        }

        get map() { return this.sheets[0].map; }

        /** Dots to one unit of land, at a zoom. */
        #perUnit(zoom) {
            return TILE * 2 ** zoom / AROUND * this.head.W / 2 / Math.cos(this.head.lat * Math.PI / 180);
        }

        /** The land's middle in the world's own dots, at a zoom. */
        #middle(zoom) { return this.map.project([this.head.lat, this.head.lon], zoom); }

        /** How the maps are framed right now, as one word: a different one means the pictures are out of date. */
        get framing() {
            const { min, max } = this.map.getPixelBounds();
            return [this.map.getZoom(), min.x, min.y, max.x, max.y].join();
        }
        /** true if the page has framed its maps afresh since they were copied, as the full table does */
        get moved() { return this.printed !== this.framing; }
        get fresh() { return this.printed === this.framing && this.ringed === this.framing; }

        /** Looking straight down so the land lies on the map: half the window's height in land units, and where the land's middle falls (-1 to 1). */
        lie() {
            const zoom = this.map.getZoom(), size = this.map.getSize();
            const at = this.#middle(zoom).subtract(this.map.getPixelBounds().min);
            return {
                half: size.y / 2 / this.#perUnit(zoom),
                ox: at.x / size.x * 2 - 1, oy: 1 - at.y / size.y * 2, yaw: this.yaw
            };
        }

        /** An empty sheet of the page's paper, `w` x `h` dots. */
        #blank(w, h) {
            const { gl } = this.ground, t = this.ground.texture(null, { w, h }), into = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, into);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
            gl.clearColor(...PAPER);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.deleteFramebuffer(into);
            return t;
        }

        #lay(t, image, x, y) {
            const { gl } = this.ground;
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, image);
        }

        #put(change) {
            const { gl, maps } = this.ground, next = { ...maps, ...change };
            this.ground.maps = next;
            // the old pictures go only now that nothing points at them
            for (const k of ['near', 'far']) {
                if (maps && change[k]) maps[k].forEach(t => { if (!next.near.includes(t) && !next.far.includes(t)) gl.deleteTexture(t); });
            }
        }

        /**
         * Copies the maps now on the page to the chip, a few tiles at a time with
         * `rest()` in between. Fails if a tile may not be copied.
         */
        async print(rest) {
            await Promise.all(this.sheets.map(({ layer }) => layer.isLoading() &&
                within(new Promise(resolve => layer.once('load', resolve)), PATIENCE)));
            const framing = this.framing, zoom = this.map.getZoom(), { min, max } = this.map.getPixelBounds();
            const z = Math.min(this.sheets[0].layer.options.maxZoom, Math.round(zoom)), k = 2 ** (z - zoom);
            // the block of tiles that covers the window, and no stray from an earlier framing
            const x0 = Math.floor(min.x * k / TILE), x1 = Math.ceil(max.x * k / TILE) - 1;
            const y0 = Math.floor(min.y * k / TILE), y1 = Math.ceil(max.y * k / TILE) - 1;
            const w = (x1 - x0 + 1) * TILE, h = (y1 - y0 + 1) * TILE, near = [];
            for (const { tiles } of this.sheets) {
                const t = this.#blank(w, h);
                let n = 0;
                for (const [image, c] of [...tiles]) {
                    if (c.z !== z || c.x < x0 || c.x > x1 || c.y < y0 || c.y > y1) continue;
                    this.#lay(t, image, (c.x - x0) * TILE, (c.y - y0) * TILE);
                    if (++n % 4 === 0) await rest();
                }
                this.ground.shrinkable(t);
                near.push(t);
                await rest();
            }
            const at = this.#middle(z), q = this.#perUnit(z), { half, ox, oy } = this.lie();
            const size = this.map.getSize(), wide = half * Math.hypot(1, size.x / size.y);
            this.corner = { z, x: x0 * TILE, y: y0 * TILE };
            // how far the land's middle is from the window's: the ring is drawn round the land
            this.offset = half * Math.hypot(ox * size.x / size.y, oy);
            this.half = wide;
            this.#put({
                near, far: near, size: [w, h], farAt: [0, 0, Math.max(w, h)],
                at: [at.x - x0 * TILE, at.y - y0 * TILE, q * Math.cos(this.yaw), q * Math.sin(this.yaw)],
                wide: 1e3, reach: REACH * wide
            });
            this.printed = framing;
            this.ringed = '';
        }

        /**
         * Asks for the ring: tiles one zoom step back, in a circle round the land. Only the
         * asking, so that it can be done while something else has the graphics chip.
         */
        fetchRing() {
            const framing = this.printed, z = this.corner.z - 1;
            if (this.ringed === framing || z < 0) return null;
            if (this.asked?.framing === framing) return this.asked;
            const wide = Math.min(MOST * this.half + this.offset, this.sight());
            const { x: cx, y: cy } = this.#middle(z), r = wide * this.#perUnit(z), last = 2 ** z - 1;
            const x0 = Math.floor((cx - r) / TILE), y0 = Math.floor((cy - r) / TILE);
            const across = Math.max(Math.floor((cx + r) / TILE) - x0, Math.floor((cy + r) / TILE) - y0) + 1;
            const tiles = [];
            this.sheets.forEach(({ url }, sheet) => {
                for (let y = y0; y < y0 + across; y++) {
                    for (let x = x0; x < x0 + across; x++) {
                        const dx = Math.max(x * TILE - cx, 0, cx - (x + 1) * TILE), dy = Math.max(y * TILE - cy, 0, cy - (y + 1) * TILE);
                        if (Math.hypot(dx, dy) >= r || x < 0 || y < 0 || x > last || y > last) continue;
                        const image = new Image();
                        image.crossOrigin = '';
                        // by (x + y), as Leaflet picks its address, or a tile downloads twice
                        image.src = L.Util.template(url, { s: ATLAS_CONFIG.ESRI_HOSTS[(x + y) % ATLAS_CONFIG.ESRI_HOSTS.length], x, y, z });
                        const tile = { sheet, image, x: (x - x0) * TILE, y: (y - y0) * TILE, here: false };
                        tile.coming = image.decode().then(() => { tile.here = true; });
                        tiles.push(tile);
                    }
                }
            });
            this.ringTiles = tiles.length;
            // one that never comes is paper, exactly as it would be on the page
            const all = within(Promise.allSettled(tiles.map(tile => tile.coming)), PATIENCE);
            return (this.asked = { framing, tiles, all, wide, x0, y0, across });
        }

        async ring() {
            const asked = this.fetchRing();
            if (!asked) return;
            const { framing, tiles, all, wide, x0, y0, across } = asked;
            await all;
            if (this.printed !== framing || this.ringed === framing) return;
            const far = this.sheets.map(() => this.#blank(across * TILE, across * TILE));
            for (const { sheet, image, x, y, here } of tiles) if (here) this.#lay(far[sheet], image, x, y);
            far.forEach(t => this.ground.shrinkable(t));
            this.asked = null;
            this.#put({
                far, wide,
                farAt: [this.corner.x - 2 * x0 * TILE, this.corner.y - 2 * y0 * TILE, 2 * across * TILE]
            });
            this.ringed = framing;
        }

        /**
         * The window as it lies there, on one canvas: both maps cut at the rail, and the
         * ink on them. It is what turns to sand on a hike with no photo.
         * @param share  the rail's place, 0 to 1
         * @param dots   dots of the canvas to one of the window
         */
        picture(share, dots) {
            const { x: W, y: H } = this.map.getSize(), window_ = this.map.getContainer().getBoundingClientRect();
            const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(W * dots), height: Math.round(H * dots) });
            const pen = canvas.getContext('2d');
            pen.scale(dots, dots);
            pen.fillStyle = `rgb(${PAPER.slice(0, 3).map(c => c * 255)})`;
            pen.fillRect(0, 0, W, H);
            const lay = ({ tiles }) => {
                for (const image of tiles.keys()) {
                    if (!image.isConnected || !image.naturalWidth) continue;
                    // Where Leaflet really put it, for it rounds as it goes; and from whole dot
                    // to whole dot, so no paper shows where two tiles meet
                    const at = n => Math.round(n * dots) / dots, b = image.getBoundingClientRect();
                    const x = at(b.left - window_.left), y = at(b.top - window_.top);
                    pen.drawImage(image, x, y, at(b.right - window_.left) - x, at(b.bottom - window_.top) - y);
                }
            };
            lay(this.sheets[1]);
            pen.save();
            pen.beginPath();
            pen.rect(0, 0, W * share, H);
            pen.clip();
            lay(this.sheets[0]);
            pen.restore();
            const from = this.map.layerPointToContainerPoint([0, 0]);
            pen.translate(from.x, from.y);
            pen.lineJoin = pen.lineCap = 'round';
            for (const path of this.map.getPane('overlayPane').querySelectorAll('path:not(.trail-walker)')) {
                const line = new Path2D(path.getAttribute('d')), is = name => path.getAttribute(name);
                if (is('fill') !== 'none') {
                    pen.globalAlpha = +(is('fill-opacity') ?? 1);
                    pen.fillStyle = is('fill');
                    pen.fill(line);
                }
                pen.globalAlpha = +(is('stroke-opacity') ?? 1);
                pen.strokeStyle = is('stroke');
                pen.lineWidth = +is('stroke-width');
                pen.stroke(line);
            }
            return canvas;
        }

        /** Everything the land needs to leave the map, or to go back into it. */
        async ready(rest) {
            if (this.moved) await this.print(rest);
            await this.ring();
        }
    }

    return { Maps };
})();
