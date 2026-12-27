/**
 * THE TRAVERSE — one chapter of the Atlas (trip.html?tag=<trip_tag>).
 *
 * A survey traverse is a connected series of measured legs between fixed
 * points; that is exactly what a trip is, and it is what this page draws.
 * Every hike's real elevation profile is stitched end to end, the ground
 * covered between stops runs ramped and dashed, and the whole thing is
 * normalised to the window so a trip is legible in one glance. The land sits
 * behind it, and the camera CUTS to whatever stop you pick — it never flies,
 * and it never roams. Roaming belongs to map.html.
 *
 * Structure, in the order the page reads:
 *   frontispiece  the trip's chosen photograph (ATLAS_CONFIG.TRIP_STARS)
 *   the mark      the chapter name, engraved in the corner
 *   the sheet     map.css's quick glance, compacted — collar, vitals, slide, door
 *   the traverse  the instrument: stations, viewpoint sightings, day bands
 */
document.addEventListener('DOMContentLoaded', () => {

    const $ = id => document.getElementById(id);
    const SVGNS = 'http://www.w3.org/2000/svg';
    const el = (n, a) => {
        const e = document.createElementNS(SVGNS, n);
        for (const k in a) e.setAttribute(k, a[k]);
        return e;
    };

    const MED  = id => cloudinaryUrl(id, 'w_760,h_480,c_fill,q_auto,f_auto');

    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    /** great-circle km — how far the ground moved between two stops */
    const havKm = (a, b) => {
        const R = 6371, rad = x => x * Math.PI / 180;
        const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
        const x = Math.sin(dLat / 2) ** 2 +
            Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.asin(Math.sqrt(x));
    };

    /* The Atlas's own two door glyphs: the open field log (map.js's
       DOOR_LOG_GLYPH) and the folded map (hike.html's land-door). */
    const GLYPH_LOG = '<path d="M12 7.2C10.6 6 8.7 5.4 6.2 5.4H3.2v12.2h3c2.5 0 4.4.6 5.8 1.8 ' +
        '1.4-1.2 3.3-1.8 5.8-1.8h3V5.4h-3c-2.5 0-4.4.6-5.8 1.8Z"/><path d="M12 7.2v12.2"/>';
    const GLYPH_MAP = '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z"/><path d="M9 4v14M15 6v14"/>';

    /* =================================================================
       THE OPENING PHOTOGRAPH'S WAY OUT. While it is up, everything behind it is
       switched off, or the Tab key walks onto pins nobody can see.
       ================================================================= */
    const frontis = $('frontis');
    const behind = [...document.querySelector('.trip-shell').children]
        .filter(e => e !== frontis && e.id !== 'trip-lost');
    behind.forEach(e => (e.inert = true));
    let lifted = false;
    function lift() {
        if (lifted) return;
        lifted = true;
        behind.forEach(e => (e.inert = false));   // now, not after the fade
        frontis.classList.add('lift');
        if (tripOpening.photo && tripOpening.photo.naturalWidth) tripOpening.remember();
        /* Then off the page altogether: left there unseen, its bobbing caption kept
           the screen redrawing for as long as the tab was open. A timer and not
           transitionend, because the photo's own fade and the sheen's bubble up here
           and would end an early lift halfway, and reduced motion fires none. */
        setTimeout(() => { frontis.hidden = true; }, 1250);
    }

    function showLost(message, title) {
        if (title) $('tl-title').textContent = title;
        lift();
        // the dead end covers the whole page, so nothing beneath it should answer
        behind.forEach(e => (e.hidden = true));
        $('tl-msg').textContent = message;
        $('trip-lost').hidden = false;
    }

    /* =================================================================
       THE LAND — fixed. Every handle that could move it is off.
       ================================================================= */
    if (typeof L === 'undefined') {
        // the map library never came; without this the cover never lifts
        showLost("The map didn't load. Refreshing the page usually fixes it.", 'This chapter could not be opened');
        return;
    }
    const map = L.map('trip-map', {
        zoomControl: false, zoomSnap: 0,
        dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
        touchZoom: false, boxZoom: false, keyboard: false, tap: false,
        attributionControl: true
    });
    /* Neither sheet is laid down here. The map needs a view before the trails can
       be drawn, and that first view is the whole country: laid now, both sheets
       would download it, and nobody ever sees it. The first cut lays them. */
    const paper = L.tileLayer(cartoTileUrl('rastertiles/voyager_nolabels'), {
        maxZoom: 16, keepBuffer: 2,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
    });
    const hill = L.tileLayer(esriTileUrl('Elevation/World_Hillshade'), {
        subdomains: ATLAS_CONFIG.ESRI_HOSTS, maxZoom: 16, opacity: 0.55, keepBuffer: 2, className: 'hillshade-multiply', attribution: 'Esri'
    });
    const wash = document.createElement('div');
    wash.className = 'parchment-wash';
    map.getContainer().appendChild(wash);
    map.setView([39, -98], 4);   // a view, any view, before the first vector lands

    const veil = $('trip-veil');
    let cutTimer = null, afterCut = null, lastBounds = null, lastMax = null;

    /**
     * The padding is MEASURED, not guessed. Hardcoded numbers go stale every
     * time a panel changes size, and they can't know that the traverse
     * collapses on a level trip or that a long chapter name makes the mark
     * wider than the sheet. Each piece of chrome is cleared on its CHEAPER
     * axis: the sheet is tall and narrow, so it costs less to clear sideways;
     * the mark and the corner captions are short and wide, so they cost less
     * to clear downwards.
     *
     * NB: never test offsetParent here — every panel on this page is
     * absolutely positioned inside a fixed shell, and offsetParent reporting
     * null would silently collapse every pad to the bare margin.
     */
    function chromePads() {
        const shell = document.querySelector('.trip-shell');
        const host = shell.getBoundingClientRect();
        const box = sel => {
            const e = document.querySelector(sel);
            if (!e || getComputedStyle(e).display === 'none' || e.hidden) return null;
            const r = e.getBoundingClientRect();
            return (r.width && r.height) ? r : null;
        };
        const GAP = 24;
        /* fitBounds frames the GEOMETRY, but what gets drawn is bigger than the
           geometry: a trailhead mark is a 26px disc centred on the point, and
           when two marks collide refreshPins fans them up to 40px off it. So a
           frame that fits the coordinates exactly still slides a mark under the
           sheet or beneath the traverse — which is what clipped the PCT trip on
           the left and Alaska's viewpoint A at the bottom. Every side carries
           the allowance, because the fan can push in any direction. */
        const MARK = 13 + 40 + 5;
        let left = 26, top = 26, right = 26, bottom = 26;
        const sheet = box('.sheet-mount');
        if (sheet) left = Math.max(left, sheet.right - host.left + GAP);
        const markBox = box('.trip-mark');
        if (markBox) top = Math.max(top, markBox.bottom - host.top + GAP);
        const trav = box('.trav');
        if (trav) bottom = Math.max(bottom, host.bottom - trav.top + GAP);
        return {
            topLeft: L.point(left + MARK, top + MARK),
            bottomRight: L.point(right + MARK, bottom + MARK)
        };
    }

    const VEIL_MIN_MS = 230, VEIL_MAX_MS = 1400;
    let stopWaiting = () => {};

    /**
     * Lift the veil once BOTH sheets have arrived: never sooner than the floor,
     * so a cut always reads as a cut, and never later than the ceiling, so a
     * slow connection cannot hold a reader behind it. The listeners come off on
     * every way out (keymap.js's waitTiles has the reason), and the wait can be
     * called off, or an old cut would lift the veil in the middle of a new one
     * and show the very jump it is there to hide.
     */
    function liftWhenLanded() {
        const t0 = performance.now();
        let lift = null;
        const off = () => {
            clearTimeout(ceiling);
            paper.off('load', check);
            hill.off('load', check);
        };
        const land = () => {
            off();
            lift = setTimeout(() => veil.classList.remove('on'),
                              Math.max(0, VEIL_MIN_MS - (performance.now() - t0)));
        };
        const check = () => { if (!paper.isLoading() && !hill.isLoading()) land(); };
        const ceiling = setTimeout(land, VEIL_MAX_MS);
        stopWaiting = () => { off(); clearTimeout(lift); };
        paper.on('load', check);
        hill.on('load', check);
        check();
    }

    /** The first cut lays the sheets, once the camera is standing somewhere real. */
    function laySheets(bounds) {
        if (map.hasLayer(paper)) return;
        // Esri's hillshade runs out in the far north and answers with a picture of
        // the words "Map data not yet available"; map.js's tuneNorthernTiles
        // measured where, and this is the same limit
        hill.options.maxNativeZoom = bounds.getCenter().lat >= 60 ? 15 : 16;
        paper.addTo(map);
        hill.addTo(map);
    }

    /** The camera never flies. It cuts, behind the veil. */
    function cutTo(bounds, maxZoom) {
        lastBounds = bounds;
        lastMax = maxZoom || 16;
        clearTimeout(cutTimer);
        stopWaiting();
        veil.classList.add('on');
        const asked = performance.now();
        const cut = () => {
            /* Closed is looked at, not assumed. The veil's own fade takes exactly as
               long as this wait, so on a busy machine the camera could move while it
               was still closing, which is the one thing it is there to hide. */
            if (getComputedStyle(veil).opacity < 0.99 && performance.now() - asked < 900) {
                cutTimer = setTimeout(cut, 16);
                return;
            }
            const pad = chromePads();
            map.fitBounds(bounds, {
                paddingTopLeft: pad.topLeft, paddingBottomRight: pad.bottomRight,
                maxZoom: lastMax, animate: false
            });
            laySheets(bounds);
            if (afterCut) afterCut();
            liftWhenLanded();
        };
        cutTimer = setTimeout(cut, 300);
    }
    /** re-frame in place with no veil — for when the CHROME changed, not the view */
    function reframe() {
        if (!lastBounds) return;
        const pad = chromePads();
        map.fitBounds(lastBounds, {
            paddingTopLeft: pad.topLeft, paddingBottomRight: pad.bottomRight,
            maxZoom: lastMax || 16, animate: false
        });
        if (afterCut) afterCut();
    }

    /* ================================================================= */
    Promise.all([fetchHikes(), fetchTrailGeometries(),
                 orElse(fetch('data/elevations.json').then(r => (r.ok ? r.json() : {})), {})])
        .then(([allHikes, geometries, elevations]) => {

        const tag = tripOpening.tag;
        if (!tag) {
            showLost('No chapter was named. Pick one from the map, or from a hike’s field log.');
            return;
        }
        const trip = allHikes.filter(h => h.trip_tag === tag).sort(compareHikesChrono);
        if (!trip.length) {
            showLost(`Nothing in the Atlas is filed under “${tag}”.`);
            return;
        }

        const name = tripName(tag);
        const year = hikeYear(trip[0]);
        const YEAR_INK = ATLAS_CONFIG.COLOR_MAP[String(year)] || ATLAS_CONFIG.DEFAULT_COLOR;
        document.title = `${name} - The Trailprint Atlas`;

        const walked = trip.filter(h => !isViewpoint(h));
        const views = trip.filter(isViewpoint);
        /* A viewpoint doesn't add miles, but it absolutely adds a DAY — the day
           you drove the park road and stopped at an overlook was a day out.
           (Miles and feet still count walked ground only.) */
        const days = new Set(trip.map(h => h.date_completed)).size;
        const miles = walked.reduce((s, h) => s + (h.miles || 0), 0);
        const gain = walked.reduce((s, h) => s + (h.elevation_gain || 0), 0);
        /* under 100 ft climbed across the whole trip there is no section to draw */
        const LEVEL = gain < 100;

        /* A ONE-STOP CHAPTER has nothing to choose between. The chapter card
           and the stop card describe the same outing, and the camera is
           already framing it, so selecting the station changed the sheet's
           wording and nothing else a visitor could see — then offered a way
           "back" to a view they had never left. Such a chapter opens ON its
           stop and stays there.

           It must also stop ADVERTISING a choice it doesn't have: the ink and
           the pin are created non-interactive, the traverse is not scrubbed,
           and both drop their pointer cursor. Declared up here, before any of
           the three is built, so nothing has to remember to opt out later. */
        const SOLO = trip.length === 1;

        const first = trip[0], last = trip[trip.length - 1];
        const oneDay = first.date_completed === last.date_completed;
        const span = oneDay
            ? formatHikeDate(first.date_completed, { month: 'long', day: 'numeric', year: 'numeric' })
            : formatHikeDate(first.date_completed, { month: 'long', day: 'numeric' }) + ' – ' +
              formatHikeDate(last.date_completed, { month: 'long', day: 'numeric', year: 'numeric' });

        /* hikes are NUMBERED, viewpoints are LETTERED — two sequences, one story */
        const mark = {};
        let nH = 0, nV = 0;
        trip.forEach(h => {
            mark[h.trail_id] = isViewpoint(h) ? String.fromCharCode(65 + nV++) : String(++nH);
        });

        /* ---- the frontispiece: held until the photograph exists -------- */
        const STAR = tripStar(tag, trip);
        $('f-name').textContent = name;
        $('f-when').textContent = span;
        $('f-tot').innerHTML = [
            [days, days === 1 ? 'Day out' : 'Days out'],
            [walked.length, walked.length === 1 ? 'Hike' : 'Hikes'],
            [views.length, views.length === 1 ? 'Viewpoint' : 'Viewpoints'],
            [miles.toFixed(1), 'Miles'],
            [gain.toLocaleString(), 'Feet climbed']
        ].filter(v => v[0] !== 0 && v[0] !== '0.0')
         .map(([n, l]) => `<div><b>${n}</b>${l}</div>`).join('');

        $('tm-name').textContent = name;
        $('tm-when').textContent = span;

        const HOLD_MS = tripOpening.seen ? 500 : 2200;
        let armed = false;
        const arm = () => { if (!armed) { armed = true; setTimeout(lift, HOLD_MS); } };
        if (STAR) {
            // usually on its way already: trip.html asks for it before this file loads
            const full = tripOpening.show(STAR);
            const landed = () => {
                arm();
                // with the big frame home, warm each stop's own slide so
                // walking the traverse never waits on the network
                trip.forEach(h => (h.images || []).slice(0, 1).forEach(id => blurUpPreload(MED(id))));
            };
            if (full.complete && full.naturalWidth) landed();
            else if (full.complete) { frontis.classList.add('ready'); arm(); }   // already failed
            else {
                full.addEventListener('load', landed, { once: true });
                full.addEventListener('error', () => { frontis.classList.add('ready'); arm(); }, { once: true });
            }
            // never trap the page on a dead or slow frame; one that did arrive, even
            // late, is already being held and still gets its full time
            setTimeout(() => { if (!armed) lift(); }, 7000);
        } else {
            frontis.classList.add('ready');
            arm();
        }
        frontis.addEventListener('click', lift);
        window.addEventListener('wheel', lift, { once: true, passive: true });

        /* ---- the trails on the land ---------------------------------- */
        const byTrail = {};
        trip.forEach(h => (byTrail[h.trail_id] = h));
        const allPts = [], heads = [], bounds = {}, lines = {}, home = {};
        trip.forEach(h => {
            const segs = geometries[h.trail_id];
            const here = (typeof h.latitude === 'number') ? [h.latitude, h.longitude] : null;
            if (segs && segs.length) {
                // the class names the trail, so a stop's own ink can be found
                lines[h.trail_id] = segs.map(ll => L.polyline(ll, {
                    color: YEAR_INK, weight: 3.2, opacity: 0.9,
                    className: `ink ink-${h.trail_id}`,
                    // on a one-stop chapter the ink IS scenery again: there is
                    // nothing to select, so it takes no cursor and no clicks
                    interactive: !SOLO,
                    // or the same click carries on to the land underneath, which
                    // pulls straight back to the whole chapter
                    bubblingMouseEvents: false
                }).addTo(map));
                // with the map fixed, the ink is a control, not scenery
                if (!SOLO) lines[h.trail_id].forEach(pl => {
                    pl.on('mouseover', () => preview(h));
                    pl.on('mouseout', () => preview(null));
                    pl.on('click', () => select(h));
                });
                const flat = segs.flat();
                flat.forEach(p => allPts.push(p));
                heads.push(segs[0][0]);
                // a light breathing margin only — the measured pixel padding is
                // what keeps the trail clear of the chrome, and padding twice
                // pushed every frame further out than it needed to be
                bounds[h.trail_id] = L.latLngBounds(flat).pad(0.12);
            } else if (here) {
                allPts.push(here);
                heads.push(here);
                bounds[h.trail_id] = L.latLngBounds([here, here]).pad(0.02);
            } else {
                // no track and no coordinates: still take a slot, so `heads`
                // can never fall out of step with `trip` and mislabel the rest
                heads.push(heads[heads.length - 1] || [0, 0]);
            }
            home[h.trail_id] = heads[heads.length - 1];
        });
        /* THE GROUND TRAVELLED BETWEEN STOPS, worked out once for the map and the
           traverse both. It runs from where one stop ENDED to where the next
           began: measured start to start, six backpacking trips showed a drive
           between days that were walked, because day two sets off miles from where
           day one did and exactly where it stopped.

           Both distances have to pass a mile. A one-way walk ends away from its own
           trailhead, so a next stop back at that trailhead is not a journey, only
           the walk to the car. */
        const startOf = i => heads[i];
        const endOf = i => {
            const t = geometries[trip[i].trail_id];
            return t && t.length ? t[t.length - 1][t[t.length - 1].length - 1] : heads[i];
        };
        const travelled = trip.map((h, i) => {
            if (!i || !bounds[h.trail_id] || !bounds[trip[i - 1].trail_id]) return null;
            const from = endOf(i - 1), to = startOf(i);
            const km = havKm(from, to);
            return Math.min(km, havKm(startOf(i - 1), to)) > 1.6 ? { from, to, km } : null;
        });
        travelled.forEach(leg => {
            if (leg) L.polyline([leg.from, leg.to], {
                color: '#2f5c40', weight: 2, opacity: 0.5, dashArray: '7 7',
                interactive: false, className: 'travelled'
            }).addTo(map);
        });
        const whole = L.latLngBounds(allPts.length ? allPts : heads);

        trip.forEach(h => {
            const vp = isViewpoint(h);
            const pin = L.marker(home[h.trail_id], {
                icon: L.divIcon({
                    className: '', iconSize: [26, 26],
                    html: `<div class="pin-wrap" data-id="${h.trail_id}"><div class="pin${vp ? ' vp' : ''}">` +
                          (vp ? `<span>${mark[h.trail_id]}</span>` : mark[h.trail_id]) + '</div></div>'
                }),
                interactive: !SOLO,     // see SOLO: a lone stop is not a choice,
                keyboard: !SOLO,        // for the Tab key either
                // Leaflet slides the map to a pin the Tab key reaches out of view;
                // this camera only ever cuts, and the card says which stop it is
                autoPanOnFocus: false
            }).addTo(map);
            if (SOLO) return;
            pin
                .on('mouseover', () => preview(h))
                .on('mouseout', () => preview(null))
                .on('click', () => select(h))
                .on('keydown', ev => {
                    const e = ev.originalEvent;
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    select(h);
                });
            // the pin itself says only "2" or "A", which is no use read aloud
            const btn = pin.getElement();
            btn.setAttribute('aria-label', `${vp ? 'Viewpoint' : 'Stop'} ${mark[h.trail_id]}: ${h.trail_name}`);
            // reaching a pin by keyboard shows its card, exactly as pointing at it does
            btn.addEventListener('focus', () => { if (btn.matches(':focus-visible')) preview(h); });
            btn.addEventListener('blur', () => preview(null));
        });

        /**
         * Marks that land on top of each other fan apart IN SCREEN PIXELS,
         * recomputed whenever the camera rests. Nudging them in degrees moves
         * them a different distance at every zoom and can shove one clean out
         * of the framed bounds.
         */
        /* Two rings of six, then the same two rings at the angles between, then a
           wider one. With the first twelve alone a crowded trailhead could run out,
           and the last try was kept wherever it fell: at some window sizes one
           Denali pin sat squarely on top of another. */
        const FAN = [[25, 0], [40, 0], [25, 0.5], [40, 0.5], [55, 0], [55, 0.5]].flatMap(([r, turn]) =>
            [0, 1, 2, 3, 4, 5].map(n => {
                const a = (n + turn) * (Math.PI / 3) + 0.6;
                return [Math.cos(a) * r, Math.sin(a) * r];
            }));
        function refreshPins() {
            const placed = [];
            trip.forEach(h => {
                const p = map.latLngToContainerPoint(home[h.trail_id]);
                let dx = 0, dy = 0, q = p, tries = 0;
                while (placed.some(pp => pp.distanceTo(q) < 30) && tries < FAN.length) {
                    [dx, dy] = FAN[tries];
                    q = p.add([dx, dy]);
                    tries++;
                }
                placed.push(q);
                const w = document.querySelector(`.pin-wrap[data-id="${h.trail_id}"]`);
                if (w) w.style.transform = `translate(${dx.toFixed(0)}px, ${dy.toFixed(0)}px)`;
            });
        }
        afterCut = refreshPins;

        /* ---- the sheet, as viewfinder --------------------------------- */
        const picA = $('ts-pic-a'), picB = $('ts-pic-b'), picFB = $('ts-pic-fb');
        const printEl = $('ts-print');
        let flip = true;
        function showPic(src, fallbackType) {
            /* Whatever was still travelling is no longer wanted. A handler left on
               a frame fires again for its NEXT photograph too, which took the turn
               twice, handed it back, and left one frame doing all the work with
               nothing to fade against. */
            [picA, picB].forEach(im => { im.onload = im.onerror = null; });
            if (!src) {                                  // no photograph: the type's own stamp
                picA.classList.add('off');
                picB.classList.add('off');
                picFB.style.background = YEAR_INK;
                picFB.innerHTML = atlasStampSvg(fallbackType);
                picFB.classList.add('on');
                printEl.classList.add('loaded');          // nothing developing; hold no sheen
                return;
            }
            picFB.classList.remove('on');
            const show = flip ? picB : picA, hide = flip ? picA : picB;
            if (show.src === src && !show.classList.contains('off')) return;
            const warm = blurUpPreload(src);
            const done = () => {
                show.onload = show.onerror = null;
                show.classList.remove('off');
                hide.classList.add('off');
                flip = !flip;
                printEl.classList.add('loaded');
            };
            if (warm.complete && warm.naturalWidth) { show.src = src; done(); return; }
            printEl.classList.remove('loaded');
            show.onload = done;
            // a photograph that never comes is a stop without one: wear the stamp,
            // rather than shimmer for ever over the last stop's picture
            show.onerror = () => showPic(null, fallbackType);
            show.src = src;
        }

        const doorEl = $('ts-door'), doorGl = $('ts-door-glyph');
        const doorMain = $('ts-door-main'), doorSub = $('ts-door-sub');
        const doorChev = $('ts-door-chev');

        /* This one door serves both directions, so it has to say which way it
           goes. Into a hike is FORWARD (glyph, then chevron-through-a-doorway
           pointing right); back onto the land is a RETURN, and the Atlas's
           return doors are the exact mirror — chevron first and pointing left,
           glyph last — as the hike page's own two doors are built. */
        const CHEV_FWD = '<path d="M10 6l6 6-6 6"/><path d="M4 4v16"/>';
        const CHEV_BACK = '<path d="M14 6l-6 6 6 6"/><path d="M20 4v16"/>';
        function doorDirection(back) {
            doorEl.classList.toggle('is-return', back);
            doorChev.innerHTML = back ? CHEV_BACK : CHEV_FWD;
            if (back) {
                doorEl.insertBefore(doorChev, doorEl.firstChild);
                doorEl.appendChild(doorGl);
            } else {
                doorEl.insertBefore(doorGl, doorEl.firstChild);
                doorEl.appendChild(doorChev);
            }
        }
        const kickEl = $('ts-kicker'), titleEl = $('ts-title');
        const subEl = $('ts-sub'), withEl = $('ts-with'), vitalsEl = $('ts-vitals');
        const noEl = $('ts-no'), ctEl = $('ts-ct');
        const vital = (v, l, wide) =>
            `<div class="ms-vital${wide ? ' wide' : ''}"><div class="v">${v}</div>` +
            (l ? `<div class="l">${l}</div>` : '') + '</div>';

        /* the trip's crew — the one fact the mark and the traverse don't carry.
           Named in full up to three; past that the card says how many, because
           one trip had six companions and the line ran off the card. */
        const crewAll = [...new Set(trip.flatMap(h => h.hiked_with || []))].sort();
        const crew = crewAll.length > 3
            ? crewAll.slice(0, 2).join(', ') + ` and ${crewAll.length - 2} others`
            : crewAll.join(', ');
        /* the place the trip actually centred on, which its NAME often doesn't
           say ("Alaska Camping Trip" was really four days at Denali) */
        const locCount = {};
        trip.forEach(h => (locCount[h.location] = (locCount[h.location] || 0) + 1));
        const locs = Object.keys(locCount).sort((a, b) => locCount[b] - locCount[a]);
        const terr = [...new Set(trip.map(h => territoryName(territoryKey(h))))].filter(Boolean).join(' · ');

        /** The card for one stop, or for the whole chapter when given none. */
        function readout(h) {
            if (h) {
                const imgs = h.images || [];
                showPic(imgs.length ? MED(imgs[0]) : null, h.hike_type);
            } else {
                showPic(STAR ? MED(STAR) : null, trip[0].hike_type);
            }
            writeCard(h);
        }

        /** Its words alone, so reserveCard can try every stop without sending for
            every photograph. */
        function writeCard(h) {
            /* AT REST — the sheet describes the whole chapter, and its vitals
               band carries the trip's numbers. That is why the traverse header
               doesn't repeat them: one home for a figure, and it is this one. */
            if (!h) {
                kickEl.textContent = `THE TRAILPRINT ATLAS · CHAPTER · ${year}`;
                titleEl.innerHTML = `<span>${locs[0] || name}</span>`;
                subEl.textContent = (locs.length > 1
                    ? `and ${plural(locs.length - 1, 'other place', 'other places')} — ` : '') +
                    terr + ' · ' + span;
                withEl.textContent = crew ? `With ${crew}` : 'Walked solo, start to finish';
                vitalsEl.innerHTML = vital(days, days === 1 ? 'Day out' : 'Days out') +
                    vital(miles.toFixed(1), 'Miles') + vital(gain.toLocaleString(), 'Feet climbed');
                noEl.textContent = STAR ? 'THE OPENING FRAME' : '';
                ctEl.textContent = '';
                doorGl.innerHTML = GLYPH_MAP;
                doorMain.textContent = 'Trace this chapter on the land';
                doorSub.textContent = 'the interactive map, opened on this trip';
                doorEl.href = `map.html?trip=${encodeURIComponent(tag)}`;
                doorDirection(true);
                return;
            }
            /* ON A STOP — the sheet's own collar → vitals → slide → door.
               The kicker drops the "THE TRAILPRINT ATLAS" prefix the map's
               sheet carries: this card is narrower, and the chapter mark is
               engraved a few inches above it already. */
            const imgs = h.images || [];
            const vp = isViewpoint(h);
            kickEl.textContent = `SHEET NO. ${h.trail_id.replace('tta_', '')} · ${h.hike_type.toUpperCase()}`;
            titleEl.innerHTML = `<span>${h.trail_name}</span>`;
            subEl.textContent = `${h.location} — ${h.region} · ${vp ? 'Visited' : 'Hiked'} ` +
                formatHikeDate(h.date_completed);
            withEl.textContent = (h.hiked_with && h.hiked_with.length)
                ? `With ${h.hiked_with.join(', ')}` : 'Walked solo';
            // the map sheet's own rule: a viewpoint with no miles gets one wide
            // cell instead of a band of zeroes, and a real summit earns a column
            if (vp && !h.miles) {
                vitalsEl.innerHTML = vital('A SCENIC VIEWPOINT', '', true);
            } else {
                let v = vital(h.miles, 'Miles') + vital((h.elevation_gain || 0).toLocaleString(), 'Feet climbed');
                if (h.summit_trail && h.summit_elevation) {
                    v += vital(h.summit_elevation.toLocaleString(), summitLabel(h));
                }
                vitalsEl.innerHTML = v + vital(h.difficulty, 'Grade');
            }
            noEl.textContent = imgs.length ? '01' : 'NO FRAME FILED';
            ctEl.textContent = imgs.length > 1 ? `${imgs.length} SLIDES` : '';
            doorGl.innerHTML = GLYPH_LOG;
            doorMain.textContent = 'Open the field log';
            doorSub.textContent = 'the whole day — the map, every slide & the almanac';
            doorEl.href = `hike.html?id=${h.trail_id}`;
            doorDirection(false);
        }

        /* THE CARD HOLDS ITS HEIGHT. A long place name takes a second line, a
           viewpoint has no figures and a long summit name wraps under its own, so
           the photograph and the door used to hop as the line was walked. The words
           and the figures are measured at every stop of THIS trip and held at the
           tallest, as crew-member.js's reservePanel does: a fixed height would leave
           empty paper on the trips that never need it. */
        const collarEl = document.querySelector('#trip-card .ms-collar');
        function reserveCard() {
            if (SOLO) return;
            const parts = [collarEl, vitalsEl];
            const tallest = [0, 0];
            parts.forEach(e => (e.style.minHeight = ''));
            [null, ...trip].forEach(h => {
                writeCard(h);
                // the computed height leaves the padding out, and so does min-height
                parts.forEach((e, i) => {
                    tallest[i] = Math.max(tallest[i], parseFloat(getComputedStyle(e).height) || 0);
                });
            });
            parts.forEach((e, i) => (e.style.minHeight = `${tallest[i]}px`));
            writeCard(byTrail[hovered || selected] || null);
        }

        /* =================================================================
           THE TRAVERSE
           ================================================================= */
        const svg = $('trav-svg');
        const rangeEl = $('t-range');
        const segs = [];
        trip.forEach((h, i) => {
            /* A gap belongs wherever ground was COVERED, not wherever the date
               changed: one trip's five stops all fall on a single day and still
               sit miles and 2,000 vertical feet apart. Past a mile gets a run. */
            const leg = travelled[i];
            if (leg) segs.push({ travel: true, mi: Math.round(leg.km * 0.621), w: leg.km > 40 ? 46 : 34 });
            const prof = elevations[h.trail_id];
            const ft = (elevations.viewpoints || {})[h.trail_id];   // the one height it stands at
            segs.push({
                h, prof, ix: i, vp: isViewpoint(h),
                ft: prof || ft === undefined ? null : ft,
                w: prof ? Math.max(74, Math.min(280, (h.miles || 1) * 26)) : (isViewpoint(h) ? 38 : 52)
            });
        });

        let selected = null, hovered = null;
        const stops = [];              // live station nodes, so lighting one is a repaint
        const AXIS_W = 58;             // the left gutter carrying the vertical scale
        const diamond = (cx, cy, r) => `M${cx},${cy - r} L${cx + r},${cy} L${cx},${cy + r} L${cx - r},${cy} Z`;

        function drawTraverse() {
            const W = svg.clientWidth || svg.parentNode.clientWidth;
            const H = svg.clientHeight || (LEVEL ? 88 : 166);
            if (!W) return;
            const raw = segs.reduce((s, g) => s + g.w, 0);
            const gutter = LEVEL ? 0 : AXIS_W;
            const k = (W - gutter) / raw;
            const base = H - 42;
            const spots = segs.filter(g => g.ft != null).map(g => g.ft);
            const vals = segs.filter(g => g.prof).flatMap(g => g.prof).concat(spots);
            /* the floor is the trip's OWN lowest ground, not sea level — seeding
               the minimum at 0 put a 4,100 ft plateau at the top of the plot and
               filled everything beneath it */
            const hi = vals.length ? Math.max(...vals) : 1;
            const lo = vals.length ? Math.min(...vals) : 0;
            /* the axis never spans less than 900 ft: without a floor, a trip that
               climbs 394 ft across five desert loops drew like an alpine range —
               the shape was honest, the impression was a lie */
            const spanFt = Math.max(hi - lo, 900);
            // a viewpoint's diamond floats above its ground, so one standing at the
            // top of the plot needs the headroom or it runs into the heading
            const top = !LEVEL && spots.some(ft => (hi - ft) / spanFt < 0.12) ? 30 : 14;
            const y = LEVEL ? (() => base) : (ft => base - (ft - lo) / spanFt * (base - top));
            rangeEl.textContent = LEVEL
                ? `Level ground · ${gain.toLocaleString()} ft climbed all trip`
                : !vals.length ? 'Vertical section · the heights did not load'
                : `Vertical section · cut at ${Math.round(lo).toLocaleString()} ft`;

            svg.innerHTML = '';
            let x = gutter;
            segs.forEach(g => { g.x0 = x; g.px = g.w * k; x += g.px; });

            /* One hit surface across the whole stage, laid down first so it
               sits under every mark. The traverse is SCRUBBED, not clicked
               station by station: the ground between two stops is unfilled
               path, so it received no pointer events at all, and walking the
               line dropped the card back to the chapter every time you
               crossed a ramp. See the scrub handlers below. */
            svg.appendChild(el('rect', { x: 0, y: 0, width: W, height: H, class: 'hit' }));

            /* ---- THE VERTICAL SCALE ---------------------------------------
               The floor of the plot is the trip's own lowest ground, but drawn
               as a bare line under a filled block it read as SEA LEVEL — a gap
               between days sitting at 4,427 ft looked like zero. Three cues fix
               it, and they only work together: a labelled scale down the left,
               a fill that fades out before it reaches the floor rather than
               sitting solidly on it, and a hatched cut band beneath the datum —
               the cross-section convention for "the ground continues below". */
            if (!LEVEL && vals.length) {
                const defs = el('defs', {});
                const hatch = el('pattern', {
                    id: 'trip-cut', width: 7, height: 7,
                    patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)'
                });
                hatch.appendChild(el('line', {
                    x1: 0, y1: 0, x2: 0, y2: 7, stroke: '#7a6846', 'stroke-opacity': 0.42, 'stroke-width': 1
                }));
                defs.appendChild(hatch);
                const grad = el('linearGradient', { id: 'trip-terra', x1: 0, y1: 0, x2: 0, y2: 1 });
                grad.appendChild(el('stop', { offset: '0%', 'stop-color': '#4a7c59', 'stop-opacity': 0.40 }));
                grad.appendChild(el('stop', { offset: '70%', 'stop-color': '#4a7c59', 'stop-opacity': 0.17 }));
                grad.appendChild(el('stop', { offset: '100%', 'stop-color': '#4a7c59', 'stop-opacity': 0.02 }));
                defs.appendChild(grad);
                svg.appendChild(defs);

                // the unit rides on the TOP tick — a separate "FEET" caption sat
                // on it whenever the high point reached the ceiling, which is
                // most trips
                const mid = (lo + hi) / 2;
                [[lo, true], [mid, false], [hi, false]].forEach(([ft, isDatum], i) => {
                    if (!isDatum && Math.abs(ft - lo) < 40) return;    // too close to read
                    const yy = y(ft);
                    svg.appendChild(el('line', {
                        x1: gutter, y1: yy, x2: W, y2: yy, stroke: '#7a6846',
                        'stroke-opacity': isDatum ? 0.5 : 0.16,
                        'stroke-dasharray': isDatum ? '' : '2 5'
                    }));
                    const t = el('text', { x: gutter - 9, y: yy + 3, 'text-anchor': 'end', class: 't-ax' });
                    t.textContent = Math.round(ft).toLocaleString() + (i === 2 ? ' FT' : '');
                    svg.appendChild(t);
                });
                // the cut: the earth keeps going below the datum, we stop drawing
                svg.appendChild(el('rect', {
                    x: gutter, y: base + 1, width: W - gutter, height: 9, fill: 'url(#trip-cut)'
                }));
            }

            /* Terrain first, then the ground between it. A gap RAMPS from where
               the last trail left off to where the next begins — driving from
               sea level to 2,700 ft is elevation gained, and drawing it flat
               left a vertical wall at every trailhead. A viewpoint has no track
               of its own, so the ramp passes through it at the height it really
               stands at. One nobody has measured yet just rides the ramp. */
            const endY = g => y(g.prof[g.prof.length - 1]);
            const startY = g => y(g.prof[0]);
            segs.forEach(g => {
                if (!g.prof) return;
                g.pts = g.prof.map((ft, i) => [g.x0 + (i / (g.prof.length - 1)) * g.px, y(ft)]);
            });
            for (let i = 0; i < segs.length;) {
                if (segs[i].prof) { i++; continue; }
                let j = i;
                while (j < segs.length && !segs[j].prof) j++;
                const rx0 = segs[i].x0, rx1 = segs[j - 1].x0 + segs[j - 1].px;
                let a = null, b = null;
                for (let q = i - 1; q >= 0; q--) if (segs[q].prof) { a = endY(segs[q]); break; }
                for (let q = j; q < segs.length; q++) if (segs[q].prof) { b = startY(segs[q]); break; }
                const yA = a !== null ? a : (b !== null ? b : base);
                const yB = b !== null ? b : (a !== null ? a : base);
                // the measured viewpoints on this ramp, each a point it must pass
                const via = segs.slice(i, j).filter(g => g.ft != null).map(g => [g.x0 + g.px / 2, y(g.ft)]);
                // a trip that opens or closes on a viewpoint starts or ends level with it
                const knots = [[rx0, a === null && via.length ? via[0][1] : yA], ...via,
                               [rx1, b === null && via.length ? via[via.length - 1][1] : yB]];
                const at = xx => {
                    const past = knots.findIndex((p, m) => m && p[0] >= xx);
                    const n = past < 0 ? knots.length - 1 : past;
                    const [p, q] = [knots[n - 1], knots[n]];
                    return p[1] + (q[1] - p[1]) * ((xx - p[0]) / Math.max(1, q[0] - p[0]));
                };
                for (let q = i; q < j; q++) {
                    const g = segs[q], xs = [g.x0, g.x0 + g.px];
                    if (g.ft != null) xs.splice(1, 0, g.x0 + g.px / 2);
                    g.pts = xs.map(xx => [xx, at(xx)]);
                    g.midY = at(g.x0 + g.px / 2);
                }
                i = j;
            }
            let d = '';
            segs.forEach((g, i) => g.pts.forEach((pt, q) =>
                (d += (i === 0 && q === 0 ? 'M' : 'L') + pt[0].toFixed(1) + ',' + pt[1].toFixed(1) + ' ')));

            /* only GROUND HE WALKED is filled. The ramps between are real
               elevation too, but they were driven — so they stay a line, and the
               filled blocks read at a glance as "these are the hikes". */
            if (!LEVEL) segs.forEach(g => {
                if (!g.prof) return;
                let dd = '';
                g.pts.forEach((pt, q) => (dd += (q ? 'L' : 'M') + pt[0].toFixed(1) + ',' + pt[1].toFixed(1) + ' '));
                svg.appendChild(el('path', {
                    d: dd + `L${(g.x0 + g.px).toFixed(1)},${base} L${g.x0.toFixed(1)},${base} Z`,
                    fill: 'url(#trip-terra)'
                }));
            });
            svg.appendChild(el('path', {
                d, fill: 'none', stroke: '#2f5c40', 'stroke-opacity': '0.55',
                'stroke-width': '1.8', 'stroke-linejoin': 'round'
            }));
            svg.appendChild(el('line', {
                x1: gutter, y1: base, x2: W, y2: base, stroke: '#7a6846', 'stroke-opacity': '0.55'
            }));

            /* LEVEL GROUND: say plainly what this rule is and is not. A straight
               line must never be read as "no climbing happened" — it means the
               climbing was too small to draw honestly at any useful scale. */
            if (LEVEL) {
                const c = el('text', { x: W, y: top + 4, 'text-anchor': 'end', class: 't-caveat' });
                c.textContent = 'Under 100 ft climbed all trip — drawn to sequence, not to height.';
                svg.appendChild(c);
            }

            /* The lit stop's own stretch, in the year's ink. Built ONCE and
               hidden; lighting it is a display toggle, never a rebuild —
               redrawing the whole SVG on hover destroyed the very node the
               cursor sat on, which re-fired its own mouseenter: an endless
               redraw that also ate every click before it could land. */
            segs.forEach(g => {
                if (!g.prof || !g.h) return;
                let dd = '';
                g.prof.forEach((ft, i) => {
                    dd += (i ? 'L' : 'M') + (g.x0 + (i / (g.prof.length - 1)) * g.px).toFixed(1) +
                          ',' + y(ft).toFixed(1) + ' ';
                });
                g.litFill = el('path', {
                    d: dd + `L${(g.x0 + g.px).toFixed(1)},${base} L${g.x0.toFixed(1)},${base} Z`,
                    fill: YEAR_INK, 'fill-opacity': LEVEL ? '0' : '0.2', display: 'none'
                });
                g.litLine = el('path', {
                    d: dd, fill: 'none', stroke: YEAR_INK,
                    'stroke-width': LEVEL ? '3.4' : '2.4', 'stroke-linejoin': 'round', display: 'none'
                });
                svg.appendChild(g.litFill);
                svg.appendChild(g.litLine);
            });

            // travel runs: dashed, labelled with the miles actually covered
            segs.forEach(g => {
                if (!g.travel) return;
                svg.appendChild(el('line', {
                    x1: g.pts[0][0] + 2, y1: g.pts[0][1], x2: g.pts[1][0] - 2, y2: g.pts[1][1],
                    stroke: '#2f5c40', 'stroke-opacity': '0.6', 'stroke-width': '1.8', 'stroke-dasharray': '5 5'
                }));
                const t = el('text', { x: g.x0 + g.px / 2, y: base + 14, 'text-anchor': 'middle', class: 't-mi' });
                t.textContent = g.mi > 0 ? g.mi + ' mi' : 'onward';
                svg.appendChild(t);
            });

            // the day bands, under the run — viewpoints included, see `days`
            let dayStart = null, dayNo = 0, lastStop = null;
            const flushDay = (ds, lastSeg) => {
                const x1 = lastSeg.x0 + lastSeg.px;
                svg.appendChild(el('line', {
                    x1: ds.x0, y1: base + 24, x2: x1, y2: base + 24, stroke: '#7a6846', 'stroke-opacity': '0.35'
                }));
                const t = el('text', { x: (ds.x0 + x1) / 2, y: base + 36, 'text-anchor': 'middle', class: 't-day' });
                t.textContent = `DAY ${ds.no} · ` +
                    formatHikeDate(ds.date, { month: 'short', day: 'numeric' }).toUpperCase();
                svg.appendChild(t);
            };
            segs.forEach(g => {
                if (g.travel) return;
                if (!dayStart || g.h.date_completed !== dayStart.date) {
                    if (dayStart) flushDay(dayStart, lastStop);
                    dayStart = { date: g.h.date_completed, x0: g.x0, no: ++dayNo };
                }
                lastStop = g;
            });
            if (dayStart) flushDay(dayStart, lastStop);

            /* ---- the marks -------------------------------------------------
               A HIKE is a station: it stands ON the baseline, numbered, with a
               leader up to its own terrain. A VIEWPOINT never touches the
               baseline — it is a dashed diamond floating on the travelled ramp,
               lettered, because it is a sighting made along the way rather than
               ground the Atlas counts as walked. */
            stops.length = 0;
            segs.forEach(g => {
                if (g.travel) return;
                const cx = g.x0 + g.px / 2;
                const grp = el('g', { class: 't-st' });
                const s = { g, id: g.h.trail_id, vp: g.vp, cx };

                if (g.vp) {
                    const cy = g.midY - 13;
                    s.cy = cy;
                    s.shape = el('path', {
                        d: diamond(cx, cy, 8.5), fill: '#f0e7cf', stroke: '#7a6846',
                        'stroke-width': 1.3, 'stroke-dasharray': '2.6 2.2'
                    });
                    s.txt = el('text', {
                        x: cx, y: cy + 3.4, 'text-anchor': 'middle', class: 't-num',
                        'font-style': 'italic', fill: '#6f6a58'
                    });
                    grp.appendChild(s.shape);
                } else {
                    const cy = g.prof ? y(g.prof[Math.floor(g.prof.length / 2)])
                                     : g.midY;
                    s.leader = el('line', {
                        x1: cx, y1: cy, x2: cx, y2: base,
                        stroke: '#7a6846', 'stroke-opacity': 0.3, 'stroke-dasharray': '3 3'
                    });
                    s.shape = el('circle', {
                        cx, cy: base, r: 8, fill: '#f0e7cf', stroke: '#7a6846', 'stroke-width': 1.4
                    });
                    s.txt = el('text', {
                        x: cx, y: base + 3.6, 'text-anchor': 'middle', class: 't-num', fill: '#6f6a58'
                    });
                    grp.appendChild(s.leader);
                    grp.appendChild(s.shape);
                }
                s.txt.textContent = mark[g.h.trail_id];
                grp.appendChild(s.txt);

                svg.appendChild(grp);
                stops.push(s);
            });
            paintLit();
        }

        /** The only thing hover and selection touch: which stop is lit. */
        function paintLit() {
            const on = hovered || selected;
            segs.forEach(g => {
                if (!g.litFill) return;
                const lit = g.h && g.h.trail_id === on;
                g.litFill.setAttribute('display', lit ? '' : 'none');
                g.litLine.setAttribute('display', lit ? '' : 'none');
            });
            stops.forEach(s => {
                const lit = s.id === on;
                s.txt.setAttribute('fill', lit ? '#fff' : '#6f6a58');
                s.shape.setAttribute('fill', lit ? YEAR_INK : '#f0e7cf');
                s.shape.setAttribute('stroke', lit ? YEAR_INK : '#7a6846');
                if (s.vp) {
                    s.shape.setAttribute('d', diamond(s.cx, s.cy, lit ? 10 : 8.5));
                } else {
                    s.shape.setAttribute('r', lit ? 10 : 8);
                    s.leader.setAttribute('stroke', lit ? YEAR_INK : '#7a6846');
                    s.leader.setAttribute('stroke-opacity', lit ? 0.85 : 0.3);
                }
            });
        }

        function highlight() {
            const on = hovered || selected;
            Object.keys(lines).forEach(id => lines[id].forEach(pl => pl.setStyle({
                opacity: !on ? 0.9 : (id === on ? 1 : 0.28),
                weight: id === on ? 4 : 3.2
            })));
            document.querySelectorAll('.pin-wrap').forEach(w => {
                const me = w.dataset.id === on, p = w.firstElementChild;
                p.style.backgroundColor = me ? YEAR_INK : '#f0e7cf';
                p.style.color = me ? '#fff' : '#24401f';
                p.style.borderColor = me ? YEAR_INK : '#24401f';
                p.style.setProperty('--s', me ? 1.18 : 1);
            });
        }

        /** hovering changes what you SEE; it never moves the camera */
        function preview(h) {
            hovered = h ? h.trail_id : null;
            readout(h || (selected ? byTrail[selected] : null));
            highlight();
            paintLit();
        }
        /** clicking changes where you STAND — the one thing that cuts the camera */
        function select(h) {
            selected = h ? h.trail_id : null;
            hovered = null;
            readout(h);
            highlight();
            paintLit();
            // no arbitrary cap: a viewpoint is a single point so it needs one
            // (or it would zoom to the pavement), but a trail and the whole
            // expedition are each framed by their own extent
            cutTo(h ? bounds[h.trail_id] : whole, h ? (isViewpoint(h) ? 14 : 16) : 15);
        }

        /* =================================================================
           SCRUBBING THE TRAVERSE

           The traverse is one continuous line, so it is read like one: the
           pointer is always AT some station, the nearest one, and walking
           left to right steps cleanly from stop to stop.

           It used to be a row of buttons — each station owned a hit area and
           gave the card back on mouseleave. But the ground BETWEEN two stops
           is a travel ramp, which belongs to no station, so every crossing
           dropped the sheet back to the chapter card and picked the next one
           up again. Trying to walk the line smoothly made it flicker.

           Nearest-station also answers it more honestly than "don't show the
           chapter card while hovering" would: a ramp is not nowhere, it is
           the ground on the way to somewhere.
           ================================================================= */
        function stationAt(clientX) {
            const r = svg.getBoundingClientRect();
            const x = clientX - r.left;
            let best = null, bestDist = Infinity;
            segs.forEach(g => {
                if (!g.h) return;
                const dist = Math.abs(x - (g.x0 + g.px / 2));
                if (dist < bestDist) { bestDist = dist; best = g.h; }
            });
            return best;
        }
        // mousemove fires per pixel; the card is only rebuilt when the answer
        // actually changes, so scrubbing costs one repaint per station crossed
        let scrubbed = null;
        // a one-stop chapter is already standing on its only station, so the
        // traverse is a drawing there, not an instrument
        if (!SOLO) {
            svg.addEventListener('mousemove', ev => {
                const h = stationAt(ev.clientX);
                if (h === scrubbed) return;
                scrubbed = h;
                preview(h);
            });
            svg.addEventListener('mouseleave', () => { scrubbed = null; preview(null); });
            // and clicking commits to whatever the scrub is already showing
            svg.addEventListener('click', ev => {
                const h = stationAt(ev.clientX);
                if (h) select(h);
            });
        }
        // the land is what pulls back to the whole chapter; with the whole chapter
        // already showing there is nothing to pull back from, so nothing blinks
        map.on('click', () => { if (!SOLO && selected) select(null); });
        // and the arrows walk it, exactly as the map's transport does
        document.addEventListener('keydown', e => {
            // the browser's own shortcuts (Back and Forward are arrows too) are its own
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            // one handler for the whole page: the first press lifts the opening
            // photograph, and only afterwards does Escape mean "pull back to the
            // whole chapter" or an arrow mean "walk on"
            if (!lifted) {
                const go = ['Enter', ' ', 'ArrowRight'].includes(e.key) && !e.target.closest('a, button');
                if (go) e.preventDefault();
                if (go || e.key === 'Escape') lift();
                return;
            }
            if (e.key === 'Escape') { if (!SOLO && selected) select(null); return; }
            if (SOLO) return;   // one stop: there is nowhere to walk to
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();
            const i = selected ? trip.findIndex(h => h.trail_id === selected) : -1;
            select(trip[Math.max(0, Math.min(trip.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)))]);
        });

        // a level trip's panel collapses — chromePads() measures it, so the
        // camera reclaims the freed space by itself
        if (LEVEL) $('trav').classList.add('is-level');
        if (SOLO) $('trav').classList.add('is-solo');

        drawTraverse();
        // a one-stop chapter opens already standing on its stop
        if (SOLO) {
            selected = trip[0].trail_id;
            readout(trip[0]);
            highlight();
            paintLit();
        } else {
            readout(null);
        }
        document.fonts.ready.then(reserveCard);   // measured in the Atlas's own lettering
        window.addEventListener('resize', () => {
            reserveCard();
            map.invalidateSize();
            drawTraverse();
            reframe();
            refreshPins();
        });
        setTimeout(() => {
            map.invalidateSize();
            // a one-stop chapter frames its stop the way selecting it would,
            // so opening on the stop and clicking it can't look different
            cutTo(SOLO ? bounds[trip[0].trail_id] : whole,
                  SOLO ? (isViewpoint(trip[0]) ? 14 : 16) : 15);
        }, 80);

    }).catch(error => {
        console.error('Error initializing the trip page:', error);
        showLost(RECORDS_LOST, 'This chapter could not be opened');
    });
});
