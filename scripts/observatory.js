/**
 * The Observatory — the homepage's deep-data section.
 * Explores five years of trails from every angle. The charts carry no photos; the one
 * picture is the face in the Triangulation Network's card (Danny, December 2026).
 * Requires config.js + atlas-data.js. Added July 2026 (home redesign).
 *
 * Panel 1 — Territories: a growing grid of the states (and, later, countries)
 * you've set foot in. Each tile is that place's real silhouette (reused from
 * assets/blank-us-map.svg), tinted by how much you've hiked there — a collection
 * that deepens and widens as the Atlas grows. Deliberately NOT the hero map.
 */
(function () {
    'use strict';

    /* THREE SECTIONS, NOT ONE (August 2026). The Observatory's six panels are
       now spread across Plates IV, V and VI — see index.html. Every panel is
       still built by this one file, because they are one instrument set; only
       the reveal has to know there is more than one section, and each plate
       reveals on its own as the reader reaches it. */
    const sections = [...document.querySelectorAll('.obs-section')];
    if (!sections.length) return;

    const SVGNS = 'http://www.w3.org/2000/svg';
    const svgEl = (tag, attrs) => { const n = document.createElementNS(SVGNS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };

    /* THE DENSITY TINT IS GONE (August 2026). A territory's silhouette was
       filled from a five-step green ramp by outing count — a third encoding of
       a number the tile already prints in words AND already states in the size
       of its block (3x3 / 2x2 / 1x1, which is the whole design of the mosaic).
       Three ways of saying one thing, and the least precise of them was the
       loudest. The silhouettes are now all one engraved ink, so the block sizes
       carry the claim on their own, and the ramp's legend — .terr-legend, whose
       swatches nothing had built for weeks — goes with it. */
    const TERRITORY_INK = '#3d6b4b';   /* between --ink and --ink-deep: reads as
                                          engraved land against the ink outline */

    // State names and the US/abroad test live in atlas-data.js (territoryKey /
    // territoryName / isUsState) — this panel is not the only place that files
    // a hike under a place, so the rule must not be re-derived here.

    const yearColor = y => ATLAS_CONFIG.COLOR_MAP[String(y)] || ATLAS_CONFIG.DEFAULT_COLOR;

    /* ---- THE ONE WAY THIS SECTION SPEAKS ------------------------------------
       Every panel answers on the LEFT LEAF. There used to be a shared floating
       tooltip, #obs-tip, following the cursor across three of these charts; it
       is gone entirely (August 2026). A card that chases the pointer to repeat
       what the leaf beside it is already showing is two answers to one
       question, and the leaf's answer is better in every way — it is the real
       ground, at real scale, with the measurements set in the collar.

       Free to call on every hover: keymap.js buffers the cut and dedupes by
       subject, so a cursor sweeping a grid of territories costs one cut when it
       stops, not one per tile it crosses. */
    const lightLand = (hs, label, place) => {
        if (!window.AtlasKeyMap || !hs || !hs.length) return;
        AtlasKeyMap.light(hs.map(h => h.trail_id), label, place);
    };

    // "1 outing", "2 outings"
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

    /* A CARD KEEPS THE HEIGHT OF ITS TALLEST ANSWER, so pointing at a chart never
       moves the plate below it. Every text the card can carry is measured at the
       current width, and the tallest becomes its minimum. The text on show is put
       back afterwards. Measured again once the page's own lettering has arrived,
       because the stand-in font wraps differently. */
    const reserve = (el, texts) => {
        if (!el) return;
        const measure = () => {
            const showing = el.innerHTML;
            let tallest = 0;
            el.style.minHeight = '0';
            texts.forEach(html => { el.innerHTML = html; tallest = Math.max(tallest, el.getBoundingClientRect().height); });
            el.style.minHeight = Math.ceil(tallest) + 'px';
            el.innerHTML = showing;
        };
        measure();
        if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(measure);
    };

    /* ---- ONE TAB STOP PER CHART --------------------------------------------
       Every dot, ridge and pressed trailprint is a real link to its hike, so
       Enter opens it and so does a middle click in a new tab. A chart can hold a
       hundred of them, so Tab stops on it once and Left and Right move along it.

       `marks` come in left-to-right order, each { link, raise, lower }. The
       pointer and the keyboard run the same two functions, and only one mark is
       ever raised. `live` says which marks can be reached right now, `held` is
       where the reader stood before a redraw. Returns the function to call when
       what is live has changed. */
    const markLink = (h, name) => {
        const link = svgEl('a', { href: `hike.html?id=${h.trail_id}`, class: 'obs-mark',
            'aria-label': `${name}, ${formatHikeDate(h.date_completed)}` });
        link.dataset.id = h.trail_id;
        return link;
    };
    const standing = mount => {
        const stop = mount.querySelector('.obs-mark[tabindex="0"]');
        return stop && { id: stop.dataset.id, focused: stop === document.activeElement };
    };
    const wireMarks = (svg, marks, held, live = () => true) => {
        let raised = null, stop = held && marks.find(m => m.link.dataset.id === held.id);
        const raise = m => {
            if (raised && raised !== m) raised.lower();
            raised = m;
            m.raise();
        };
        const lower = m => { if (raised === m) { raised = null; m.lower(); } };
        const settle = () => {
            const open = marks.filter(live);
            if (!open.includes(stop)) stop = open[0];
            marks.forEach(m => m.link.setAttribute('tabindex', m === stop ? '0' : '-1'));
        };
        marks.forEach(m => {
            m.link.addEventListener('mouseenter', () => raise(m));
            m.link.addEventListener('mouseleave', () => lower(m));
            // a mouse click focuses a link too, and must not leave it raised
            m.link.addEventListener('focus', () => { if (m.link.matches(':focus-visible')) raise(m); });
            m.link.addEventListener('blur', () => lower(m));
        });
        svg.addEventListener('keydown', e => {
            const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
            // with a modifier held, the arrows belong to the browser (Back, on a Mac)
            if (!step || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
            const open = marks.filter(live);
            const at = open.findIndex(m => m.link === document.activeElement);
            if (at < 0) return;
            e.preventDefault();
            stop = open[(at + step + open.length) % open.length];
            settle();
            stop.link.focus();
        });
        settle();
        if (held && held.focused && stop) stop.link.focus({ preventScroll: true });
        return settle;
    };

    /* Each panel waits only for its OWN files. They used to wait for all five
       together, so one silent file emptied three plates down to their headings.
       hikes.json is the only one a panel cannot do without; the rest have a
       stand-in, and one panel failing never takes its neighbours along. */
    const panel = (build, ...files) => Promise.all([fetchHikes(), ...files])
        .then(got => build(...got))
        .catch(err => console.error('An Observatory panel could not be drawn:', err));
    const json = url => fetch(url).then(r => (r.ok ? r.json() : {}));

    panel(buildEffortField);
    // Without the US drawing, or the national silhouettes built by
    // tools/build-countries.py, a tile falls back to its pennant.
    panel(buildTerritories,
        orElse(fetch('assets/blank-us-map.svg').then(r => (r.ok ? r.text() : '')), ''),
        orElse(json('assets/countries.json'), {}));
    panel(buildAscents);
    panel(buildCadence);
    panel(buildNetwork, fetchCrewPortraits());
    /* The Specimen Sheets press the real GPS traces: the same cached, shared
       fetch map.html and the crew Service Record use, not a second copy.
       Without geometry a sheet simply has no specimens on it, and without the
       almanac the vitals band drops its temperature cell. */
    panel(buildSpecimens,
        fetchTrailGeometries().catch(() => ({})),
        orElse(json('data/almanac.json'), {}));

    // Blend two hex colours — the atmospheric-haze workhorse for the panorama.
    const mix = (a, b, t) => {
        const pa = a.match(/\w\w/g).map(x => parseInt(x, 16));
        const pb = b.match(/\w\w/g).map(x => parseInt(x, 16));
        return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
    };

    /* An SVG gradient stop cannot reliably be written as `var(--desk)`, so a
       chart that has to MIX its colours has to hold hex. It can still hold the
       system's hex rather than its own: this reads the token from base.css, so
       the panorama is painted in the same earth the rest of the volume is, and
       retuning the palette retunes the mountains too. The fallback is only for
       a stylesheet that has not arrived. */
    const token = (() => {
        const cs = getComputedStyle(document.documentElement);
        return (name, fallback) => (cs.getPropertyValue(name) || '').trim() || fallback;
    })();

    /* ---- THE WASH -----------------------------------------------------------
       HOW THIS PLATE SPENDS COLOUR, and it took two goes to get right.

       The year inks are the Atlas's colour language, and for a while the True
       Ascents spent them at full strength as fifteen mountain-sized FILLS —
       which was far too loud for a leaf of paper. The obvious correction, and
       the wrong one, was to take the colour out and leave the land in earth
       tones with the ink on a hairline crest: honest, and lifeless. Ninety-five
       per cent of the area went beige to make one per cent mean something.

       The mistake in between was subtler and worth writing down, because it is
       the reason a "muted palette" so often reads as mud: mixing every ink
       toward one earth colour does not just lower the chroma, it drags every
       HUE toward that colour's hue. Mixed 70% into the desk tone, 2022's blue
       lands on #8e988f and 2024's green on #8d9f6c — two greys nobody could
       tell apart, and five years that all looked like the same year.

       A wash keeps the pigment and thins it. So: hold the ink's HUE exactly,
       pull its saturation down to one shared target, and lift its lightness.
       The five years stay unmistakably five colours — slate, rose, sage,
       lavender, terracotta — and every one of them is a colour you could find
       in ground pigment. The full-strength ink is then kept for the LINE work,
       where a thin stroke can carry it without shouting.

       `?sat=` and `?lig=` retune it live, for the same reason the film keeps
       `?q=` and the map keeps `?leg=`: a thing you cannot look at is a thing
       nobody checks. */
    const hueOf = (hex) => {
        const [r, g, b] = hex.match(/\w\w/g).map(x => parseInt(x, 16) / 255);
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
        let h = 0;
        if (d) {
            if (mx === r) h = ((g - b) / d) % 6;
            else if (mx === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
        }
        return (h * 60 + 360) % 360;
    };
    const hsl = (h, s, l) => {
        const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
        const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
                        : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
        return '#' + [r, g, b].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
    };
    const KNOBS = new URLSearchParams(location.search);
    const knob = (k, d) => { const v = parseFloat(KNOBS.get(k)); return isFinite(v) ? v : d; };
    // Danny's setting, chosen against the panorama on 8 August 2026: a fuller
    // pigment laid down darker, so the range reads as painted ground rather
    // than as a tint. Retune by eye with ?sat= / ?lig=, not by argument.
    const WASH_S = knob('sat', 0.55);   // the shared chroma every year is thinned to
    const WASH_L = knob('lig', 0.42);   // and the lightness it is laid down at
    // `lift` moves the wash up or down that mid-tone: a sunlit crest, a shaded foot
    const wash = (ink, lift = 0) => hsl(hueOf(ink),
        Math.max(0, WASH_S + lift * 0.06),
        Math.min(0.94, Math.max(0.16, WASH_L + lift)));

    /* THE PROFILE LINE IS GONE (August 2026). It read "You're a desert-loving,
       duo-hiking explorer who has climbed 15.1 vertical miles, stood on 15
       summits, and left tracks across 7 states and 1 country beyond." — an
       auto-written sentence telling the reader what to conclude, in a voice
       that is not Danny's, at the head of a plate built entirely to let them
       conclude it themselves. Struck at his call. The Atlas's prose is his
       (see the voice rule); generated prose about him is worse than none. */

    // ============ The Effort Field (distance × climb scatter) ============
    /* R2 — A WIDE CHART GAINS PLOT AREA, NEVER HEIGHT.
       This was `viewBox="0 0 920 440"` at `width: 100%`, which locks the aspect
       at 2.09: on a 2,400 px leaf the SVG scaled to 1,148 px TALL, the dots and
       the axis type scaled with it, and the panel overran everything below.
       So the chart is no longer scaled — it is RE-DRAWN. The viewBox takes the
       container's real pixel width and a fixed height, which puts the scale at
       1:1 in both axes: dots stay 5.5 px, labels stay 8.5 px, and a wider leaf
       simply buys more plot. Redrawn on resize, debounced. */
    function buildEffortField(hikes) {
        const mount = document.getElementById('effort-field');
        if (!mount) return;
        // oldest first, so where repeats share a spot the newest visit is on top
        const data = hikes.filter(h => (h.miles || 0) > 0 || (h.elevation_gain || 0) > 0)
            .sort(compareHikesChrono);
        let dots = [], isolated = AtlasReturn.was('year') || null, settle = null;
        AtlasReturn.keep('year', () => isolated);

        const showing = h => isolated === null || hikeYear(h) === isolated;

        // a year that is filtered away is out of reach as well as faded, and no
        // longer covers the dots beneath it
        const applyIsolation = () => dots.forEach(({ dot, h }) => {
            dot.style.opacity = showing(h) ? '' : '0.12';
            dot.style.pointerEvents = showing(h) ? '' : 'none';
        });

        const isolate = () => { applyIsolation(); settle(); };

        /* Every showing visit a dot stands for: repeats of one trail with the same
           miles and climb print as a single dot. Never everything at the spot,
           because two different trails can share one. */
        const visits = h => data.filter(o => showing(o) && o.trail_name === h.trail_name
            && o.miles === h.miles && o.elevation_gain === h.elevation_gain);

        const render = () => {
            const held = standing(mount);
            mount.innerHTML = '';
            dots = [];
            draw(held);
            applyIsolation();
        };

        let t;
        addEventListener('resize', () => { clearTimeout(t); t = setTimeout(render, 150); });

        function draw(held) {
        const W = Math.max(460, Math.round(mount.clientWidth) || 920);
        const H = 440, ML = 62, MR = 24, MT = 20, MB = 54;
        const plotW = W - ML - MR, plotH = H - MT - MB;
        const maxMi = Math.max(4, Math.ceil(Math.max(...data.map(h => h.miles || 0))));
        const maxGain = Math.ceil(Math.max(...data.map(h => h.elevation_gain || 0)) / 500) * 500;
        const sx = mi => ML + (mi / maxMi) * plotW;
        const sy = g => MT + plotH - (g / maxGain) * plotH;
        const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'ef-svg',
            role: 'group', 'aria-label': 'Every hike by distance and climb. Left and right arrows move between hikes.' });

        // gridlines + y labels (feet)
        for (let g = 0; g <= maxGain; g += 500) {
            const y = sy(g);
            svg.appendChild(svgEl('line', { x1: ML, y1: y, x2: ML + plotW, y2: y, stroke: token('--rule-soft', '#e4dabc'), 'stroke-width': 1 }));
            const t = svgEl('text', { x: ML - 8, y: y + 3, 'text-anchor': 'end', class: 'ef-axis' });
            t.textContent = g.toLocaleString(); svg.appendChild(t);
        }
        // x labels (miles)
        for (let mi = 0; mi <= maxMi; mi += 2) {
            const x = sx(mi);
            const t = svgEl('text', { x, y: MT + plotH + 18, 'text-anchor': 'middle', class: 'ef-axis' });
            t.textContent = mi; svg.appendChild(t);
        }
        // axes
        svg.appendChild(svgEl('line', { x1: ML, y1: MT, x2: ML, y2: MT + plotH, stroke: token('--rule', '#d8ccae'), 'stroke-width': 1.2 }));
        svg.appendChild(svgEl('line', { x1: ML, y1: MT + plotH, x2: ML + plotW, y2: MT + plotH, stroke: token('--rule', '#d8ccae'), 'stroke-width': 1.2 }));
        // Engraved caps, uppercased HERE rather than with `text-transform` —
        // that property on SVG <text> is one of the things the two engines have
        // historically disagreed about, and the Atlas is only ever checked in
        // one of them at a time (see the parity rules in CLAUDE.md).
        const xtitle = svgEl('text', { x: ML + plotW / 2, y: H - 6, 'text-anchor': 'middle', class: 'ef-title' }); xtitle.textContent = 'DISTANCE (MILES)'; svg.appendChild(xtitle);
        const ytitle = svgEl('text', { x: 12, y: MT + plotH / 2, 'text-anchor': 'middle', class: 'ef-title', transform: `rotate(-90 12 ${MT + plotH / 2})` }); ytitle.textContent = 'ELEVATION GAIN (FEET)'; svg.appendChild(ytitle);

        // the keyboard's own mark, drawn over the dots because a crowd can hide one
        const ring = svgEl('circle', { r: 12, class: 'ef-ring' });
        const marks = [];

        // dots
        data.forEach(h => {
            const isSummit = h.summit_trail && h.summit_elevation;
            const yr = hikeYear(h);
            // the ring is a STATE, so it is a class — the ink itself is named
            // once in the stylesheet, with every other colour on this plate
            const dot = svgEl('circle', {
                cx: sx(h.miles || 0), cy: sy(h.elevation_gain || 0), r: 5.5,
                fill: yearColor(yr), class: 'ef-dot' + (isSummit ? ' is-summit' : '')
            });
            dot.dataset.year = yr;
            /* CROSS-LIT. Pointing at a dot is answered by the land on the left
               leaf: it names the hike, says where it happened and cuts the
               plate to it. */
            const link = markLink(h, h.trail_name);
            link.appendChild(dot);
            svg.appendChild(link);
            dots.push({ dot, h });
            marks.push({ h, link,
                raise: () => {
                    dot.setAttribute('r', 8);
                    if (link.matches(':focus-visible')) {
                        ring.setAttribute('cx', dot.getAttribute('cx'));
                        ring.setAttribute('cy', dot.getAttribute('cy'));
                        ring.classList.add('on');
                    }
                    lightLand(visits(h), h.trail_name);
                },
                lower: () => { dot.setAttribute('r', 5.5); ring.classList.remove('on'); }
            });
        });
        svg.appendChild(ring);
        mount.appendChild(svg);
        marks.sort((a, b) => (a.h.miles || 0) - (b.h.miles || 0)
            || (a.h.elevation_gain || 0) - (b.h.elevation_gain || 0));
        // like the pointer, the arrows reach the top dot of a pile, never the ones under it
        settle = wireMarks(svg, marks, held, m => showing(m.h) && visits(m.h).pop() === m.h);
        }

        // Interactive year legend: click a year to isolate it, click again to
        // restore. Built ONCE and outside the redraw — the chart is rebuilt on
        // every resize, and rebuilding the legend with it would both leak
        // chips and drop whichever year the reader had isolated.
        const legend = document.getElementById('ef-legend');
        const years = [...new Set(data.map(h => hikeYear(h)))].sort();
        const chips = [];
        const markChips = () => chips.forEach(({ chip, y }) => {
            chip.classList.toggle('active', y === isolated);
            chip.setAttribute('aria-pressed', y === isolated);
        });
        years.forEach(y => {
            const chip = document.createElement('button');
            chip.className = 'ef-chip';
            chip.innerHTML = `<span class="ef-sw" style="background:${yearColor(y)}"></span>${y}`;
            chip.onclick = () => {
                isolated = (isolated === y) ? null : y;
                markChips();
                isolate();
            };
            chips.push({ chip, y });
            legend.appendChild(chip);
        });
        markChips();
        const ring = document.createElement('span');
        ring.className = 'ef-chip ef-chip-static';
        ring.innerHTML = `<span class="ef-sw ef-sw-ring"></span>summit`;
        legend.appendChild(ring);

        render();
    }

    // ============ The True Ascents (every summit climb, as its real profile) ============
    // Each ridge is the genuine elevation profile of a summit hike, read from its
    // GPX by tools/build-trails.py (data/elevations.json) and drawn at true
    // vertical scale, sea level at the ground line. Tallest climbs stand at the
    // back of the panorama, hazed toward the sky like a real mountain horizon.
    // Hovering a ridge raises it out of the haze; clicking opens the climb.
    function buildAscents(hikes) {
        const mount = document.getElementById('skyline');
        if (!mount) return;
        // How many times each summit trail has been climbed (repeats collapse
        // into one ridge; the tooltip carries the count).
        const climbs = {};
        hikes.filter(h => h.summit_trail && h.summit_elevation).forEach(h => { climbs[h.trail_name] = (climbs[h.trail_name] || 0) + 1; });
        const seen = new Set();
        const summits = hikes.filter(h => h.summit_trail && h.summit_elevation && h.gpx_file)
            .filter(h => !seen.has(h.trail_name) && seen.add(h.trail_name));

        orElse(json('data/elevations.json'), {}).then(profiles => {
            const list = summits
                .map(h => { const prof = profiles[h.trail_id]; return prof && prof.length >= 20 ? { h, prof, peak: Math.max(...prof) } : null; })
                .filter(Boolean)
                .sort((a, b) => b.peak - a.peak);   // tallest painted first = the back of the panorama
            if (!list.length) return;
            const n = list.length;

            /* R2 — A WIDE PANEL GAINS PLOT AREA, NEVER HEIGHT. The panorama was
               a fixed 1060x470 viewBox at width:100%, which locks its aspect at
               2.26 and turns every extra pixel of leaf into extra HEIGHT: on the
               volume's widest setting it stood 541 px tall and rising, a sky
               getting emptier the more room it was given. So the width is
               measured and the range RE-DRAWN into it at a fixed height — more
               leaf now means the ridges stand further apart, which is the thing
               a crowded panorama actually wants. Same treatment as the Effort
               Field, and the reason both are built as draw() rather than once. */
            const H = 470;
            const draw = () => {
            const W = Math.max(680, Math.round(mount.clientWidth) || 1060);
            const baseY = H - 24, topPad = 42;
            const ridgeGroups = [], labels = [];
            /* THE LIFTED PEAK STEPS IN FRONT (Danny, December 2026). Its raised
               drawing used to sit inside its own ridge, so every nearer mountain,
               faded but still there, washed over its face, and the resting names
               stayed faintly printed across it. The raised drawings now share one
               layer over the whole range, each carrying its own peak's name. The
               hover targets keep their old order, so every ridge can be reached. */
            const front = svgEl('g', { class: 'asc-front' });
            const maxPeak = Math.max(list[0].peak, ...list.map(o => o.h.summit_elevation));
            const maxFt = Math.ceil((maxPeak * 1.07) / 1000) * 1000;
            const yOf = ft => baseY - (ft / maxFt) * (baseY - topPad);
            const SKY = '#f5ecd2';   // what distance dissolves a ridge toward
            /* The range's own earth, derived from the volume's desk tones so
               the panorama is printed in the same ink as the leaf it sits on:
               a sunlit crest, a shadowed foot, and a darker cut edge. */
            const PAPER = token('--paper-card', '#fffdf6');
            const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'asc-svg',
                role: 'group', 'aria-label': 'Every summit climb in profile. Left and right arrows move between climbs.' });
            const defs = svgEl('defs', {});
            svg.appendChild(defs);

            // Dawn sky, warming toward the horizon
            const sky = svgEl('linearGradient', { id: 'asc-sky', x1: 0, y1: 0, x2: 0, y2: 1 });
            [['0%', '#fdfbf2'], ['62%', '#f9f1db'], ['100%', '#f3e6c4']].forEach(([o, c]) => sky.appendChild(svgEl('stop', { offset: o, 'stop-color': c })));
            defs.appendChild(sky);
            svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: baseY, fill: 'url(#asc-sky)' }));

            // Elevation lines, floating in the sky like survey marks (labels hug
            // the right edge, clear of the peak name-plates)
            for (let ft = 2000; ft < maxFt; ft += 2000) {
                svg.appendChild(svgEl('line', { x1: 0, x2: W, y1: yOf(ft), y2: yOf(ft), stroke: token('--edge', '#b6a67e'), 'stroke-width': 0.7, 'stroke-dasharray': '3 7', opacity: 0.5 }));
                const t = svgEl('text', { x: W - 8, y: yOf(ft) - 5, 'text-anchor': 'end', class: 'asc-axis' });
                t.textContent = ft.toLocaleString() + ' FT'; svg.appendChild(t);
            }

            // Deterministic horizontal spread: coprime slot shuffle + seeded jitter,
            // so tall back ridges and short front ones interleave across the frame.
            let s = 7;
            const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
            const coprime = [7, 5, 3].find(k => n % k !== 0) || 1;
            list.forEach((o, i) => {
                const yc = yearColor(hikeYear(o.h));
                const w = 170 + Math.min(280, (o.h.miles || 4) * 20);
                const slot = (i * coprime) % n;
                const cx = 60 + ((slot + 0.5) / n) * (W - 120) + (rnd() - 0.5) * 54;
                const x0 = Math.max(-30, Math.min(W + 30 - w, cx - w / 2));

                // The track itself (its true GPX shape)…
                let dTrack = '', px = 0, py = 0, pft = 0;
                o.prof.forEach((ft, k) => {
                    const x = x0 + (k / (o.prof.length - 1)) * w, y = yOf(ft);
                    dTrack += ` L${x.toFixed(1)},${y.toFixed(1)}`;
                    if (ft > pft) { pft = ft; px = x; py = y; }
                });
                const peakPt = [px, py];   // raw summit point (labels use a clamped copy)
                // …with concave flanks easing down to the valley floor on both
                // sides — the mountain's real skirt below the trailhead. Without
                // them a high-trailhead climb ends in a sheer block wall.
                const yL = yOf(o.prof[0]), yR = yOf(o.prof[o.prof.length - 1]);
                const skirt = (xEdge, yTop, dir) => {
                    const sw = Math.min(300, (baseY - yTop) * 0.75) * dir;
                    let d = '';
                    for (let k = 0; k <= 8; k++) {
                        const t = k / 8;   // t=0 at the valley, t=1 at the track's edge
                        const x = xEdge - sw + sw * t, y = baseY - (baseY - yTop) * Math.pow(t, 1.6);
                        d += ` L${x.toFixed(1)},${y.toFixed(1)}`;
                    }
                    return d;
                };
                const left = skirt(x0, yL, 1), right = skirt(x0 + w, yR, -1);
                const dFill = 'M' + (left + dTrack + [...right.split(' L').filter(Boolean)].reverse().map(p => ' L' + p).join('')).slice(2) + ' Z';
                // Only the hiked ground gets a crestline — the flanks stay strokeless,
                // so where the bright line begins IS the trailhead.
                const dHike = 'M' + dTrack.slice(2);

                /* THE RANGE IS PRINTED LAND; THE CRESTLINE IS THE INK.
                   ------------------------------------------------------------
                   Every ridge used to be FILLED with its year's colour — so
                   fifteen saturated inks stood as fifteen mountain-sized areas,
                   overlapping, on a leaf of cream paper an inch from an
                   engraved index and a printed collar. It was by a wide margin
                   the loudest object in the volume, and the colour was doing
                   the job badly at that: a year read as a shape rather than as
                   a date, and the card beneath it has always said "the bright
                   crestline is ground you actually walked" while the crestline
                   was a 1.3 px line lost inside a mountain of the same hue.

                   So the LAND is land — one earth ramp, the volume's own desk
                   tones, lit at its crest and shadowed at its foot — and the
                   YEAR INK is spent only on the line that is genuinely the
                   subject: the track. That is the same rule the trip page's
                   traverse keeps (only walked ground is filled) and the same
                   one the map keeps (ink belongs to the visit).

                   Each ridge is also given its own hairline SILHOUETTE, because
                   the fifteen colours were quietly doing a second job as well —
                   telling one overlapping range from the next. So the ridge
                   keeps a hairline SILHOUETTE as well, in its own shadow. */
                const hz = 0.68 * Math.pow(1 - i / Math.max(1, n - 1), 0.8);
                const grad = (id, haze) => {
                    const g = svgEl('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
                    // objectBoundingBox units, so every ridge is lit at ITS OWN
                    // crest and dark at its own foot — which is what makes a
                    // near ridge's base read against a far ridge's skyline
                    g.appendChild(svgEl('stop', { offset: '0%', 'stop-color': mix(wash(yc, 0.13), SKY, haze) }));
                    g.appendChild(svgEl('stop', { offset: '100%', 'stop-color': mix(wash(yc, -0.19), SKY, haze) }));
                    defs.appendChild(g);
                };
                grad(`asc-g${i}`, hz);
                grad(`asc-gl${i}`, 0);
                // The ink recedes with distance, but only half as fast as the
                // land does — a far crestline still has to read as its year.
                // This is the ONE place the year is spent at full strength, and
                // it is spent on the only thing that is genuinely the subject:
                // the ground actually walked.
                const crestCol = haze => mix(yc, SKY, haze * 0.42);
                // the ridge's own shadow, so overlapping ranges separate as
                // cut paper without borrowing a colour from anywhere else
                const edgeCol = haze => mix(wash(yc, -0.34), SKY, haze * 0.85);

                const g = svgEl('g', { class: 'asc-ridge' });
                g.appendChild(svgEl('path', {
                    d: dFill, fill: `url(#asc-g${i})`,
                    stroke: edgeCol(hz), 'stroke-width': 1, 'stroke-linejoin': 'round'
                }));
                g.appendChild(svgEl('path', { d: dHike, fill: 'none', stroke: crestCol(hz), 'stroke-width': 2, 'stroke-linejoin': 'round' }));
                // The raised state: unhazed land, a bolder crest, and survey
                // marks pinning the real track — trailhead, summit, trail's end.
                const lit = svgEl('g', { class: 'asc-lit-layer' });
                lit.appendChild(svgEl('path', {
                    d: dFill, fill: `url(#asc-gl${i})`,
                    stroke: edgeCol(0), 'stroke-width': 0.9, 'stroke-linejoin': 'round'
                }));
                lit.appendChild(svgEl('path', { d: dHike, fill: 'none', stroke: crestCol(0), 'stroke-width': 2.6, 'stroke-linejoin': 'round' }));
                [[x0, yL], [x0 + w, yR]].forEach(([x, y]) =>
                    lit.appendChild(svgEl('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 4, fill: PAPER, stroke: crestCol(0), 'stroke-width': 2 })));
                lit.appendChild(svgEl('circle', { cx: peakPt[0].toFixed(1), cy: peakPt[1].toFixed(1), r: 3.4, fill: crestCol(0), stroke: PAPER, 'stroke-width': 1.4 }));
                front.appendChild(lit);
                svg.appendChild(g);
                ridgeGroups.push({ o, g, lit, dFill, px: Math.max(70, Math.min(W - 70, px)), py });
            });
            svg.appendChild(front);

            // The ground the panorama stands on
            svg.appendChild(svgEl('rect', { x: 0, y: baseY, width: W, height: H - baseY, fill: token('--desk-lit', '#c8b892') }));
            svg.appendChild(svgEl('line', { x1: 0, x2: W, y1: baseY, y2: baseY, stroke: token('--brass-edge', '#8a7649'), 'stroke-width': 1.4 }));

            // These labels tell climbs apart, so an unnamed high point falls
            // back to its trail — climbName's job. Abbreviated only to buy
            // horizontal room on a crowded crestline.
            // Lettered as an atlas letters a summit: small caps, the height
            // beside it. Uppercased here rather than with `text-transform`,
            // which on SVG <text> is exactly the kind of thing the two engines
            // have disagreed about (see the parity rules in CLAUDE.md).
            const shortPeak = h => climbName(h).replace(/\bMountain\b/i, 'Mtn');

            // Name the three highest ridges; everything else reveals on hover.
            ridgeGroups.forEach(r => { r.label = { x: r.px, y: r.py - 10, text: `${shortPeak(r.o.h)} · ${r.o.h.summit_elevation.toLocaleString()} ft`.toUpperCase() }; });
            labels.push(...ridgeGroups.slice(0, 3).map(r => r.label));
            // Nudge apart any label pair that would collide
            labels.sort((a, b) => a.x - b.x);
            for (let i = 1; i < labels.length; i++) {
                for (let j = 0; j < i; j++) {
                    if (Math.abs(labels[i].x - labels[j].x) < 230 && Math.abs(labels[i].y - labels[j].y) < 18) labels[i].y = labels[j].y - 20;
                }
            }
            const letter = (l, into, extra = '') => ['asc-label-halo', 'asc-label'].map(cls => {
                const t = svgEl('text', { x: l.x, y: Math.max(16, l.y), 'text-anchor': 'middle', class: cls + extra });
                t.textContent = l.text; into.appendChild(t);
                return t;
            });
            labels.forEach(l => letter(l, svg, ' asc-anno'));
            // …and every raised drawing wears its own name, standing exactly
            // where the resting one does, so a name never shifts as it is lifted
            ridgeGroups.forEach(r => { r.name = letter(r.label, r.lit); });
            // Kept whole inside the frame and clear of the height scale. Measured
            // when it is lifted, because by then the lettering has arrived.
            const seatName = r => {
                const half = r.name[1].getComputedTextLength() / 2 + 8;
                const x = Math.max(half, Math.min(W - 50 - half, r.label.x));
                r.name.forEach(t => t.setAttribute('x', x));
            };

            // The field card: a fixed home for the details below the panorama, so
            // nothing ever floats over (or hides) a profile. At rest it reads the
            // whole range; hovering a ridge morphs it to that climb.
            const card = document.getElementById('asc-card');
            const top = list[0].h;
            /* THE ORDER IS THE WALK. It used to read summit, trailhead, gain,
               distance — the answer first, then the question. Now it reads the
               way the day went: you START at the trailhead, you CLIMB, you
               reach the SUMMIT, and it took this far. The gain is the middle
               term in that sentence and the point of the whole panel, so it is
               set larger, in the climb's own year ink, under a rule — a figure
               the eye lands on rather than a third of four equal numbers. */
            const stat = (v, l, cls) => `<div class="asc-stat${cls ? ' ' + cls : ''}">
                <div class="asc-stat-v">${v}</div><div class="asc-stat-l">${l}</div></div>`;
            const cardText = o => {
                if (!o) {
                    return `<div class="asc-card-lead"><div class="asc-card-name">The whole range</div>
                        <div class="asc-card-meta">${n} summit climbs at true scale, sea level to ${top.summit_elevation.toLocaleString()} ft. The bright crestline is ground I actually walked; the soft flanks are the mountain beneath it.</div></div>
                        <div class="asc-card-hint">Hover a ridge to raise it from the haze · click to stand on it again</div>`;
                }
                const h = o.h, times = climbs[h.trail_name] || 1;
                // The True Ascents are about mountains, so the card leads with
                // the peak; the trail that reached it is one click away.
                return `<div class="asc-card-lead"><div class="asc-card-name">${climbName(h)}</div>
                    <div class="asc-card-meta">${h.location} · ${formatHikeDate(h.date_completed)}${times > 1 ? ` · climbed ${times}×` : ''}</div></div>
                    <div class="asc-card-stats">
                        ${stat(o.prof[0].toLocaleString() + ' ft', 'trailhead')}
                        ${stat('&uarr;&thinsp;' + (h.elevation_gain || 0).toLocaleString() + ' ft', 'climbed', 'is-climb')}
                        ${stat(h.summit_elevation.toLocaleString() + ' ft', 'summit')}
                        ${stat((h.miles || 0).toFixed(1) + ' mi', 'distance')}
                    </div>`;
            };
            const setCard = o => {
                if (!card) return;
                card.style.setProperty('--accent', o ? yearColor(hikeYear(o.h)) : '#b9a97f');
                card.innerHTML = cardText(o);
            };
            setCard(null);
            reserve(card, [null, ...list].map(cardText));

            // Hit layer last, in paint order — the frontmost ridge wins the hover
            const marks = ridgeGroups.map(ridge => {
                const link = markLink(ridge.o.h, climbName(ridge.o.h));
                link.appendChild(svgEl('path', { d: ridge.dFill, fill: 'transparent', class: 'asc-hit' }));
                svg.appendChild(link);
                return { link, x: ridge.px,
                    raise: () => {
                        svg.classList.add('asc-focus'); ridge.g.classList.add('lit'); ridge.lit.classList.add('lit');
                        seatName(ridge); setCard(ridge.o);
                        // and the leaf stands on the mountain itself
                        lightLand([ridge.o.h], climbName(ridge.o.h));
                    },
                    lower: () => { svg.classList.remove('asc-focus'); ridge.g.classList.remove('lit'); ridge.lit.classList.remove('lit'); setCard(null); }
                };
            });

            const held = standing(mount);
            mount.replaceChildren(svg);
            wireMarks(svg, marks.sort((a, b) => a.x - b.x), held);
            };   // ---- end draw()

            draw();
            let rt;
            addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(draw, 150); });

            const sub = document.getElementById('sky-count');
            if (sub) sub.textContent = `${n} summit climbs, drawn from their own GPX tracks`;
        });
    }

    function buildTerritories(hikes, usSvgText, countryShapes) {
        // --- Per-territory tally ---
        // Viewpoints count toward a territory's claim (you were there) but are
        // tallied apart from hikes — Arizona, for one, is all viewpoints.
        const byTerr = {};
        hikes.forEach(h => {
            // one key per collected place: a US state abbreviation, or a whole
            // country — so BC and a future Ontario hike share one Canada tile
            const abbr = territoryKey(h);
            if (!abbr) return;
            if (!byTerr[abbr]) byTerr[abbr] = { abbr, hikes: 0, viewpoints: 0, miles: 0, trails: new Set(), dates: [], hs: [] };
            byTerr[abbr].hs.push(h);
            if (isViewpoint(h)) {
                byTerr[abbr].viewpoints++;
            } else {
                byTerr[abbr].hikes++;
                byTerr[abbr].trails.add(h.trail_name);
            }
            byTerr[abbr].miles += h.miles || 0;
            byTerr[abbr].dates.push(h.date_completed);
        });
        const terrs = Object.values(byTerr).sort((a, b) => (b.hikes + b.viewpoints) - (a.hikes + a.viewpoints));

        // --- A hidden master SVG so we can measure each state path's bbox ---
        const usDoc = new DOMParser().parseFromString(usSvgText, 'image/svg+xml');
        const master = svgEl('svg', { viewBox: '0 0 959 593' });
        master.style.cssText = 'position:absolute;left:-9999px;top:0;width:959px;height:593px;opacity:0;pointer-events:none';
        document.body.appendChild(master);

        const grid = document.getElementById('terr-grid');
        if (!grid) return;
        let usStates = 0, countries = 0;

        /* ---- HOW BIG A TERRITORY PRINTS -------------------------------------
           Every square in the index is the same size, which made California —
           97 outings — and Pennsylvania — one — look like equal claims. So a
           territory now occupies a BLOCK of the grid: three squares by three
           for the home ground, two by two for a place genuinely returned to,
           one for a place visited. The unit never changes, so the index still
           reads as one ruled sheet rather than as tiles of assorted sizes.

           Thresholds, not ranks: a place has to earn its size, so a future
           tenth Utah outing grows that tile on its own and nothing else moves.
           They are counted in OUTINGS (hikes + viewpoints) because the tile's
           claim is "you were here". */
        const spanOf = n => n >= 40 ? 3 : n >= 6 ? 2 : 1;
        terrs.forEach(t => { t.span = spanOf(t.hikes + t.viewpoints); });
        // the busiest territory sets the deepest wash; everything else is read
        // against it, so the scale re-levels itself as the Atlas grows
        const terrMax = Math.max(1, ...terrs.map(t => t.hikes + t.viewpoints));

        terrs.forEach(t => {
            const isUS = isUsState(t.abbr);
            if (isUS) usStates++; else countries++;

            const tile = document.createElement('a');
            tile.className = 'terr-tile' + (isUS ? '' : ' abroad');
            tile.dataset.span = t.span;
            tile.style.gridColumn = `span ${t.span}`;
            tile.style.gridRow = `span ${t.span}`;
            // Every tile deep-links the map to its own hikes — a country tile
            // by name, a state tile by abbreviation.
            tile.href = isUS ? `map.html?state=${t.abbr}` : `map.html?country=${encodeURIComponent(t.abbr)}`;
            /* NO `title` ATTRIBUTE. It raised the browser's own grey tooltip on
               hover — the one piece of chrome on this page drawn by something
               other than the Atlas, and it said what the tile and the leaf were
               already saying. The rule is the same one that retired #obs-tip:
               nothing on this page floats, and nothing follows the cursor. */

            const silo = document.createElement('div');
            silo.className = 'terr-silo';

            // A country's silhouette is pre-projected and normalised by
            // tools/build-countries.py, so it drops straight in — no bbox
            // measuring, and it never depends on the US map asset.
            const shape = !isUS && countryShapes && countryShapes[t.abbr];
            // Reuse the real state silhouette from the US map asset
            const srcPaths = usDoc.querySelectorAll('.' + t.abbr.toLowerCase());
            /* THE TERRITORY FILLS UP OVER THE YEARS.
               ------------------------------------------------------------
               This silhouette was tinted from a five-step green ramp by outing
               count — a third encoding of a number the tile already prints in
               words and already states in the size of its block. Taking the
               ramp away was right; leaving eight identical beige shapes behind
               was not. Beige is not restraint, it is just the absence of a
               decision.

               So the outline is filled bottom to top with the years it was
               collected in, each band's height its share of the outings —
               washed, so a 3x3 block of colour still sits on paper, with the
               full ink kept for the coastline. California becomes five strata
               deep; Oregon, walked once, is a single clean block of the year it
               happened. It is the same fact the plate's own year key already
               explains, in the Atlas's own colours, and it says something the
               old ramp never could: not just how much, but WHEN.

               The coast stays a non-scaling hairline (see the stylesheet), so a
               wide state and a narrow one get the same weight on screen. It
               used to be `bbox * 0.012` — a coastline whose thickness depended
               on how big the state happened to be. */
            /* STAMPED WITH ITS YEAR, INKED AS DEEP AS IT IS WALKED.
               Two facts in one wash, and neither of them invents geography —
               which is what killed the version before this one. Filling the
               outline bottom-to-top with year bands was colourful and read
               beautifully as a chart, but a horizontal band inside a MAP SHAPE
               means latitude: California came out saying its north was one
               year and its south another. A silhouette can only ever be tinted
               as a whole.

               So the whole shape takes the HUE of the year the territory was
               first collected — the same language the Specimen Drawer's
               "first collected" plate uses — and the DEPTH of that wash is how
               much has been walked there. California is a deep 2022; Oregon,
               walked once, is the palest breath of its own year. The depth
               curve is a root rather than a straight line, so a single hike
               still registers as ink rather than as paper. */
            const paint = (tsvg, d) => {
                const first = (t.hs || []).reduce((a, h) =>
                    a === null || compareHikesChrono(h, a) < 0 ? h : a, null);
                let fill = token('--land', '#e3d7b6');
                if (first) {
                    const depth = Math.pow(Math.min(1, (t.hikes + t.viewpoints) / terrMax), 0.42);
                    // ...and every wash is laid over the paper's own land tone,
                    // never straight onto white. Without that last step the
                    // deepest tile (California, and it is also the LARGEST) came
                    // out a flat saturated blue that read as a button rather
                    // than as a printed plate. A tint on paper carries the
                    // paper with it.
                    fill = mix(hsl(hueOf(yearColor(hikeYear(first))),
                                   0.20 + 0.24 * depth,
                                   0.83 - 0.25 * depth),
                               token('--land', '#e3d7b6'), 0.2);
                }
                tsvg.appendChild(svgEl('path', { d, fill, class: 'terr-land' }));
                tsvg.appendChild(svgEl('path', { d, class: 'terr-coast' }));
            };

            if (shape) {
                const tsvg = svgEl('svg', { viewBox: shape.viewBox });
                paint(tsvg, shape.d);
                silo.appendChild(tsvg);
            } else if (isUS && srcPaths.length) {
                const d = Array.from(srcPaths).map(p => p.getAttribute('d')).filter(Boolean).join(' ');
                const measure = svgEl('path', { d });
                master.appendChild(measure);
                const bb = measure.getBBox();
                const pad = Math.max(bb.width, bb.height) * 0.06 + 2;
                const tsvg = svgEl('svg', { viewBox: `${bb.x - pad} ${bb.y - pad} ${bb.width + pad * 2} ${bb.height + pad * 2}` });
                paint(tsvg, d);
                silo.appendChild(tsvg);
            } else {
                // Fallback (a country walked before build-countries.py has been
                // run for it): a pennant so the tile still reads as collected.
                const tsvg = svgEl('svg', { viewBox: '0 0 24 24' });
                paint(tsvg, 'M7 22V3l11 3.5L7 10');
                silo.appendChild(tsvg);
            }

            const name = document.createElement('div');
            name.className = 'terr-name';
            name.textContent = territoryName(t.abbr);

            const count = document.createElement('div');
            count.className = 'terr-count';
            // A bigger plate says more. On a single square there is only room
            // for the claim itself, and three lines of wrapped small caps in a
            // 100 px box is not a caption, it is a smudge.
            const bits = [];
            if (t.span === 1) {
                if (t.hikes) bits.push(`<b>${t.hikes}</b> hike${t.hikes === 1 ? '' : 's'}`);
                if (t.viewpoints) bits.push(`${t.hikes ? '' : '<b>'}${t.viewpoints}${t.hikes ? '' : '</b>'} viewpoint${t.viewpoints === 1 ? '' : 's'}`);
            } else {
                if (t.hikes) bits.push(`<b>${t.hikes}</b> hike${t.hikes === 1 ? '' : 's'} · ${t.trails.size} trail${t.trails.size === 1 ? '' : 's'}`);
                if (t.viewpoints) bits.push(`${t.hikes ? '' : '<b>'}${t.viewpoints}${t.hikes ? '' : '</b>'} viewpoint${t.viewpoints === 1 ? '' : 's'}`);
            }
            count.innerHTML = bits.join(' · ');

            tile.append(silo, name, count);
            /* THE PLATE ANSWERS. Pointing at a territory frames every trailprint
               in it on the leaf — the payoff the mockup called the biggest
               single delight after the milestones, and the reason a silhouette
               here is enough: the real ground is a few inches to the left. */
            tile.addEventListener('mouseenter', () => lightLand(
                t.hs, territoryName(t.abbr),
                `${territoryName(t.abbr)} · ${plural(t.hikes + t.viewpoints, 'outing')}`));
            grid.appendChild(tile);
        });

        master.remove();

        /* ---- LAYING THE INDEX OUT ------------------------------------------
           Two jobs, and they have to be done together every time the leaf
           changes width.

           THE SQUARES MUST BE SQUARE. A 3x3 block is only a block if a row is
           exactly as tall as a column is wide, and no CSS length knows the
           grid's own width — so the cell is measured and set as a pixel row
           height. (`aspect-ratio` on the tile cannot do it: a spanning tile
           would size itself and drag its neighbours' rows with it.)

           AND THE SHEET MUST COME OUT FULL. Big blocks leave holes that dense
           packing backfills with the small tiles, but the arithmetic almost
           never lands on a complete rectangle: 22 squares in a six-wide index
           is three and two-thirds rows, and the missing corner is exactly what
           looked broken about the old half-empty row. So the shortfall is
           counted and printed as BLANK INDEX SQUARES — which is what an atlas
           does with a sheet it has not surveyed yet, and what makes the block
           come out whole no matter how the collection grows. */
        const layout = () => {
            const w = grid.clientWidth;
            if (!w) return;
            const area = terrs.reduce((s, t) => s + t.span * t.span, 0);
            const widest = Math.max(...terrs.map(t => t.span));
            /* THE COLUMN COUNT IS A PROPORTION, NOT A CELL SIZE. Sizing the
               square to a fixed target looked right until the leaf narrowed:
               at 1,221 px the index ran six columns and the home ground's 3x3
               took half the width, but at 757 px it dropped to four and the
               same block took THREE QUARTERS — the same data reading as a
               different claim. So the count is chosen first: six columns
               wherever a square can still stay legible (about 118 px), fewer
               only when it cannot, and never so few that the largest block
               swallows the sheet.

               Then waste is weighed against that preference, worth about a
               column's deviation apiece, so the grid will accept a slightly
               unusual count to close the rectangle but will not collapse to
               three enormous columns to save two squares. */
            const floorC = Math.min(8, widest + 2);
            const pref = Math.max(floorC, Math.min(6, Math.floor(w / 118)));
            let cols = pref, best = Infinity;
            for (let c = floorC; c <= 9; c++) {
                const waste = Math.ceil(area / c) * c - area;
                const score = waste * 30 + Math.abs(c - pref) * 22;
                if (score < best) { best = score; cols = c; }
            }
            grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
            grid.style.gridAutoRows = `${(w / cols).toFixed(2)}px`;

            const blanks = Math.ceil(area / cols) * cols - area;
            grid.querySelectorAll('.terr-blank').forEach(n => n.remove());
            for (let i = 0; i < blanks; i++) {
                const b = document.createElement('div');
                b.className = 'terr-tile terr-blank';
                b.setAttribute('aria-hidden', 'true');
                grid.appendChild(b);
            }
        };
        layout();
        let lt;
        addEventListener('resize', () => { clearTimeout(lt); lt = setTimeout(layout, 150); });

        // Header sub-line: the collection, and that it keeps growing
        const parts = [`${usStates} state${usStates === 1 ? '' : 's'}`];
        if (countries) parts.push(`${countries} countr${countries === 1 ? 'y' : 'ies'} beyond`);
        document.getElementById('terr-count').textContent = `${parts.join(' · ')}, and the map keeps growing`;
    }

    // ============ The Cadence (seasonal rhythm as a radial year-wheel) ============
    // Twelve month-spokes around a compass; each spoke's length is how often you
    // hiked that month across all five years, stacked by year colour (matching the
    // Effort Field). It reads as the seasonal pulse of a life outdoors — long petals
    // in the months you can't stay inside.
    function buildCadence(hikes) {
        const mount = document.getElementById('cadence');
        if (!mount) return;
        const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

        const years = [...new Set(hikes.map(h => hikeYear(h)))].sort();
        const mat = MONTHS.map(() => ({}));          // mat[month][year] = count
        const monthTotal = new Array(12).fill(0);
        hikes.forEach(h => {
            const m = new Date(h.date_completed).getUTCMonth();   // UTC per Atlas convention
            const y = hikeYear(h);
            mat[m][y] = (mat[m][y] || 0) + 1;
            monthTotal[m]++;
        });
        const maxT = Math.max(...monthTotal, 1);

        const W = 620, H = 560, cx = 310, cy = 286, r0 = 48, R = 210;
        const seg = (2 * Math.PI) / 12, gap = 2.4 * Math.PI / 180;
        const pt = (r, a) => `${(cx + r * Math.sin(a)).toFixed(2)} ${(cy - r * Math.cos(a)).toFixed(2)}`;
        const annular = (ri, ro, a1, a2) =>
            `M${pt(ri, a1)} L${pt(ro, a1)} A${ro} ${ro} 0 0 1 ${pt(ro, a2)} L${pt(ri, a2)} A${ri} ${ri} 0 0 0 ${pt(ri, a1)} Z`;
        const rAt = c => r0 + (c / maxT) * (R - r0);
        const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'cad-svg' });

        // Faint count-guide rings so the petal lengths are readable
        const step = maxT <= 6 ? 2 : maxT <= 12 ? 4 : 5;
        for (let c = step; c <= maxT; c += step) {
            const r = rAt(c);
            svg.appendChild(svgEl('circle', { cx, cy, r, fill: 'none', stroke: '#e8dfc8', 'stroke-width': 1, 'stroke-dasharray': '2 4' }));
            const t = svgEl('text', { x: cx + 3, y: cy - r - 2, class: 'cad-ring-label' });
            t.textContent = c; svg.appendChild(t);
        }

        /* The readout, where the tooltip used to be. A ring is one month of one
           year, which is a set of real outings — so it can be answered twice
           over: in words here, and as ground on the left leaf. */
        const roM = document.getElementById('cad-ro-month');
        const roS = document.getElementById('cad-ro-sub');
        const setReadout = (m, y, c) => {
            if (!roM || !roS) return;
            if (m == null) {
                roM.textContent = 'The whole year';
                roS.textContent = 'Point at a ring to read that month';
                return;
            }
            roM.textContent = `${FULL[m]} ${y}`;
            // outings, not hikes: the rings count viewpoints too, and so does the leaf
            roS.textContent = plural(c, 'outing');
        };

        // Petals: each month a spoke, stacked inner→outer by year
        for (let m = 0; m < 12; m++) {
            if (!monthTotal[m]) continue;
            const centre = m * seg;
            const a1 = centre - seg / 2 + gap, a2 = centre + seg / 2 - gap;
            let rc = r0;
            years.forEach(y => {
                const c = mat[m][y]; if (!c) return;
                const ro = rc + (c / maxT) * (R - r0);
                const wedge = svgEl('path', { d: annular(rc, ro, a1, a2), fill: yearColor(y), stroke: '#fffdf6', 'stroke-width': 1, class: 'cad-wedge' });
                wedge.addEventListener('mouseenter', () => {
                    setReadout(m, y, c);
                    const those = hikes.filter(h => hikeYear(h) === y
                        && new Date(h.date_completed).getUTCMonth() === m);
                    lightLand(those, `${FULL[m]} ${y}`, `${plural(c, 'outing')} that month`);
                });
                wedge.addEventListener('mouseleave', () => setReadout(null));
                svg.appendChild(wedge);
                rc = ro;
            });
        }

        // Month labels around the rim
        for (let m = 0; m < 12; m++) {
            const a = m * seg;
            const t = svgEl('text', { x: cx + (R + 22) * Math.sin(a), y: cy - (R + 22) * Math.cos(a) + 4, 'text-anchor': 'middle', class: monthTotal[m] === maxT ? 'cad-month cad-month-peak' : 'cad-month' });
            // engraved caps, like every other label printed on this leaf
            t.textContent = MONTHS[m].toUpperCase(); svg.appendChild(t);
        }

        // A small compass rose in the hub — a fire-lookout map instrument, not a pie hole
        svg.appendChild(svgEl('circle', { cx, cy, r: r0 - 4, fill: token('--paper-warm', '#fbf7ea'), stroke: token('--rule', '#d8ccae'), 'stroke-width': 1 }));
        const star = r0 - 12, thin = star * 0.34;
        const starPts = [];
        for (let k = 0; k < 8; k++) {
            const a = k * Math.PI / 4;
            const r = k % 2 === 0 ? star : thin;
            starPts.push(`${(cx + r * Math.sin(a)).toFixed(1)},${(cy - r * Math.cos(a)).toFixed(1)}`);
        }
        svg.appendChild(svgEl('polygon', { points: starPts.join(' '), fill: token('--brass-plate-lo', '#d3bd85'), stroke: token('--brass-edge', '#8a7649'), 'stroke-width': 0.6, 'stroke-linejoin': 'round' }));
        svg.appendChild(svgEl('circle', { cx, cy, r: 3, fill: token('--brass-deep', '#7d6231') }));

        mount.appendChild(svg);

        /* THE WHEEL IS SCALED TO ITS COLUMN, so its lettering shrank with it: a
           "9px" month printed at 6 on a laptop. The stylesheet multiplies by this
           to print the size it names, whatever the wheel measures. */
        const letterSize = () => {
            const w = mount.clientWidth;
            if (w) svg.style.setProperty('--drawn', (W / w).toFixed(3));
        };
        letterSize();
        let st;
        addEventListener('resize', () => { clearTimeout(st); st = setTimeout(letterSize, 150); });

        // Caption + a compact year key (colours match the Effort Field)
        const peakM = monthTotal.indexOf(maxT);
        const SEASON = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'fall', 'fall', 'fall', 'winter'];
        const cap = document.getElementById('cad-caption');
        if (cap) cap.innerHTML = `I answer the call most in <b>${FULL[peakM]}</b> — the heart of <b>${SEASON[peakM]}</b>. Each ring outward is another year on the trail.`;
        /* THE CADENCE'S OWN KEY IS GONE (August 2026). The year ink is stated
           once for the whole volume, in the left leaf's collar — see
           keymap.js's buildYearKey. This panel was one of only two that
           explained the colours, in a shape that did not match the other,
           while six panels using the same colours explained nothing. */
    }

    /* ========================================================================
       THE SPECIMEN SHEETS (Plate VI) — the ground itself, pressed
       ------------------------------------------------------------------------
       Every trailprint walked in one kind of country, mounted on one sheet at
       ONE TRUE SCALE, each trace in the ink of the year it was walked. The site
       is called the Trailprint Atlas; this is that, literally.

       WHAT IT REPLACED. A cabinet of ten wooden drawer fronts with a photograph
       on a shelf beside it, where the photograph WAS the specimen. It spent
       half the leaf on furniture, and the thing being collected was a picture
       when what this Atlas collects is ground walked. (The pitch before that
       built the drawer on the flora/fauna fields — struck, because those are
       AI-drafted lists of species native to an area rather than things anyone
       saw, and a reader would reasonably infer otherwise. Do not revive them as
       a factual claim about an outing anywhere on this site.)

       VIEWPOINTS ARE OUT, AND IT RESOLVES WITHOUT A CAVEAT. Measured: the ten
       records with no GPX are EXACTLY the ten `hike_type: "Viewpoint"` records.
       So excluding them gives 113 hikes, 113 traces, 10 geographies and no
       gaps — nothing has to be explained to a visitor about a missing track.

       ---- THE TWO DECISIONS THAT MAKE THE SHEET WORK --------------------

       1. ONE SHEET, ONE SCALE — never a grid of equal cells. Desert's traces
          run 163 m to 5,383 m end to end, a spread of 33:1, so in 28 equal
          cells the short walks become dots. Packed onto a single sheet at a
          shared metres-per-pixel they come out 17 px / 86 px / 570 px, and the
          smallest is simply a small specimen beside a big one — which is the
          truth, and the whole point. The scale bar at the foot is real.

       2. PACKED AGAINST THE INK, NOT THE BOUNDING BOX. A trail is a thin line:
          its box is almost entirely air. Row-packing the boxes reserved all of
          that air and left the sheet looking clinical and half-empty — measured
          61% box coverage, and everything drawn at half the size it could be.
          Each trace is now rasterised at its true scale into a coarse
          occupancy grid, thickened by a clearance so nothing can ever touch,
          and dropped into the topmost-leftmost place its ACTUAL SHAPE fits — so
          a short spur settles inside the bend of a long loop. Same paper,
          exactly twice the drawing scale, nothing overlapping.

       Two things are deliberately NOT done. Specimens are never ROTATED: a
       herbarium sheet turns a fern freely, but a trailprint has north at the
       top and turning it would make the shape a lie. And nothing is jittered
       for "organic" texture — the irregularity here is the real irregularity of
       the trails, which is the only kind worth having.
       ===================================================================== */
    /* NO PHOTOGRAPH ON THE SHEET (Danny, December 2026). One hand-picked frame
       per geography used to be pinned bottom-right. The left leaf already shows
       the real ground, and changes with every trace, so a picture that never
       changed read as a stuck preview of some recent hike. The traces have its
       room now. The ten picks are parked in config.js as GEOGRAPHY_STARS. */

    const SP_CELL = 6;    // px per occupancy cell — fine enough to nest, coarse enough to be free
    const SP_CLEAR = 2;   // cells of clearance, so two specimens can never touch

    /* Locally planar, in METRES. "True relative scale" means nothing measured in
       degrees: a degree of longitude shrinks with latitude, so a Denali trace
       and a Joshua Tree trace would be drawn on two different rulers. */
    function spMetres(segments) {
        const pts = [], starts = new Set();   // where each unbroken recording begins
        segments.forEach(seg => { starts.add(pts.length); seg.forEach(c => pts.push(c)); });   // [lat, lng]
        if (pts.length < 2) return null;
        const lat0 = pts.reduce((s, c) => s + c[0], 0) / pts.length;
        const kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
        const xy = pts.map(c => [c[1] * kx, -c[0] * ky]);
        const xs = xy.map(p => p[0]), ys = xy.map(p => p[1]);
        const x0 = Math.min(...xs), y0 = Math.min(...ys);
        return { pts: xy.map(p => [p[0] - x0, p[1] - y0]), starts,
                 w: Math.max(...xs) - x0, mh: Math.max(...ys) - y0 };
    }

    // the trace's own ink, thickened by the clearance, as a list of grid cells
    function spMask(it, scale) {
        const c = SP_CLEAR;
        const mw = Math.ceil(it.w * scale / SP_CELL) + 2 * c + 1;
        const mh = Math.ceil(it.mh * scale / SP_CELL) + 2 * c + 1;
        const grid = new Uint8Array(mw * mh);
        const disc = [];
        for (let dy = -c; dy <= c; dy++) for (let dx = -c; dx <= c; dx++)
            if (dx * dx + dy * dy <= c * c + 0.5) disc.push([dx, dy]);
        const stamp = (px, py) => {
            const gx = Math.round(px / SP_CELL) + c, gy = Math.round(py / SP_CELL) + c;
            for (let k = 0; k < disc.length; k++) {
                const x = gx + disc[k][0], y = gy + disc[k][1];
                if (x >= 0 && y >= 0 && x < mw && y < mh) grid[y * mw + x] = 1;
            }
        };
        for (let i = 1; i < it.pts.length; i++) {
            if (it.starts.has(i)) continue;   // the recorder was paused: nothing was walked here
            const a = it.pts[i - 1], b = it.pts[i];
            const ax = a[0] * scale, ay = a[1] * scale, bx = b[0] * scale, by = b[1] * scale;
            const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (SP_CELL * 0.6)));
            for (let k = 0; k <= n; k++) stamp(ax + (bx - ax) * k / n, ay + (by - ay) * k / n);
        }
        const dxs = [], dys = [];
        for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) if (grid[y * mw + x]) { dxs.push(x); dys.push(y); }
        return { mw, mh, dxs: Int16Array.from(dxs), dys: Int16Array.from(dys), off: c };
    }

    function spNest(items, W, H, scale) {
        const GW = Math.ceil(W / SP_CELL), GH = Math.ceil(H / SP_CELL);
        const occ = new Uint8Array(GW * GH);
        const place = [];
        for (let n = 0; n < items.length; n++) {
            const m = spMask(items[n], scale);
            if (m.mw > GW || m.mh > GH) return null;
            let fx = -1, fy = -1;
            for (let gy = 0; gy + m.mh <= GH && fx < 0; gy++) {
                for (let gx = 0; gx + m.mw <= GW; gx++) {
                    let clash = false;
                    for (let i = 0; i < m.dxs.length; i++) {
                        if (occ[(gy + m.dys[i]) * GW + gx + m.dxs[i]]) { clash = true; break; }
                    }
                    if (!clash) { fx = gx; fy = gy; break; }
                }
            }
            if (fx < 0) return null;
            for (let i = 0; i < m.dxs.length; i++) occ[(fy + m.dys[i]) * GW + fx + m.dxs[i]] = 1;
            place.push({ it: items[n], x: (fx + m.off) * SP_CELL, y: (fy + m.off) * SP_CELL });
        }
        return place;
    }

    // the largest scale at which every specimen still fits, found by bisection
    function spFit(items, W, H) {
        // a floor first: a lone specimen on a small sheet can overflow once the
        // clearance is added, and a null here used to be iterated straight into
        // a crash. Walk it down until it holds.
        let lo = Math.min(W / Math.max(...items.map(i => i.w || 1)),
                          H / Math.max(...items.map(i => i.mh || 1))) * 0.45;
        let best = null;
        for (let g = 0; g < 14 && !best; g++) { best = spNest(items, W, H, lo); if (!best) lo *= 0.72; }
        if (!best) return null;
        let hi = lo * 4, scale = lo;
        for (let i = 0; i < 9; i++) {
            const mid = (lo + hi) / 2;
            const p = spNest(items, W, H, mid);
            if (p) { best = p; scale = mid; lo = mid; } else hi = mid;
        }
        return { place: best, scale };
    }

    function buildSpecimens(hikes, geoms, almanac) {
        const indexEl = document.getElementById('spec-index');
        const sheetEl = document.getElementById('spec-sheet');
        if (!indexEl || !sheetEl) return;

        const byBio = {};
        hikes.forEach(h => {
            const b = h.primary_geography || 'Unknown';
            if (!isViewpoint(h)) (byBio[b] = byBio[b] || []).push(h);
        });
        const items = Object.entries(byBio).map(([name, hs]) => {
            const specimens = [];
            hs.forEach(h => {
                const segs = geoms && geoms[h.trail_id];
                const m = segs && spMetres(segs);
                if (m) specimens.push({ h, ...m });
            });
            specimens.sort((a, b) => (b.w * b.mh) - (a.w * a.mh));   // biggest footprint settles first
            const temps = hs.flatMap(h => {
                const a = almanac[h.trail_id];
                // the whole day's range, never "walked in": 44 hikes have no clock
                return a && typeof a.low_f === 'number' && typeof a.apex_f === 'number' ? [a.low_f, a.apex_f] : [];
            });
            const months = {};
            hs.forEach(h => { const m = hikeMonth(h); months[m] = (months[m] || 0) + 1; });
            const ranked = Object.entries(months).sort((a, b) => b[1] - a[1]);
            const chrono = [...hs].sort(compareHikesChrono);
            return {
                name, specimens,
                count: hs.length,
                trails: new Set(hs.map(h => h.trail_name)).size,
                miles: hs.reduce((s, h) => s + (h.miles || 0), 0),
                lo: temps.length ? Math.min(...temps) : null,
                hi: temps.length ? Math.max(...temps) : null,
                // only a month that really leads: a tie, or a lone hike, has no "most often"
                peakMonth: ranked[0][1] > (ranked[1] ? ranked[1][1] : 1) ? +ranked[0][0] : null,
                first: chrono[0], last: chrono[chrono.length - 1]
            };
        }).sort((a, b) => b.count - a.count);
        if (!items.length) return;

        const ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
        const MONTH = ['January','February','March','April','May','June',
                       'July','August','September','October','November','December'];

        // ---- the index: one engraved label per sheet ----
        items.forEach((it, i) => {
            const tab = document.createElement('button');
            tab.type = 'button';
            tab.className = 'spec-tab';
            tab.innerHTML = `<span class="n">${ROMAN[i]}</span>${it.name}`;
            /* PULLING A SHEET IS A QUESTION TOO, so the leaf answers it: it goes
               to the newest hike on that sheet, and holds there until a trace is
               pointed at. Only on a click. The sheet that is open when the page
               loads asks for nothing, because nobody pulled it. */
            tab.addEventListener('click', () => {
                open(i);
                lightLand([it.last], it.last.trail_name, it.last.location);
            });
            indexEl.appendChild(tab);
            it.tab = tab;
        });

        let openIx = -1, mountEl = null;

        function open(ix) {
            openIx = ix;
            items.forEach((it, i) => {
                it.tab.classList.toggle('is-open', i === ix);
                it.tab.setAttribute('aria-pressed', i === ix);
            });
            render();
        }

        /* R2 — THE SHEET IS RE-DRAWN TO THE MEASURED WIDTH, NEVER SCALED TO IT.
           A scaled sheet would keep the packing of whatever width it was first
           built at, so a wide leaf would show a sheet packed for a narrow one
           with the traces stretched. Re-packing is cheap (8 ms on the busiest
           sheet), so it simply happens again. */
        function render() {
            const it = items[openIx];
            if (!it) return;
            const W = Math.max(360, Math.round(sheetEl.clientWidth - 40) || 900);
            const H = Math.round(Math.min(520, Math.max(300, W * 0.46)));
            const held = standing(sheetEl);

            const fit = it.specimens.length ? spFit(it.specimens, W, H) : null;
            /* The packing works from the top-left corner, which a full sheet never
               shows and a sheet of one or two does: they stood against the left
               edge with half the paper empty. So the group is centred as ONE
               piece, which keeps every gap the packing chose. */
            if (fit) {
                const spare = (max, size, axis) => (max - Math.min(...fit.place.map(p => p[axis]))
                    - Math.max(...fit.place.map(p => p[axis] + p.it[size] * fit.scale))) / 2;
                const dx = spare(W, 'w', 'x'), dy = spare(H, 'mh', 'y');
                fit.place.forEach(p => { p.x += dx; p.y += dy; });
            }

            const temp = it.lo === null ? '&mdash;' : `${it.lo}&ndash;${it.hi}<span class="u">&deg;F</span>`;
            const span = hikeYear(it.first) === hikeYear(it.last)
                ? `${hikeYear(it.first)}` : `${hikeYear(it.first)}&ndash;${hikeYear(it.last)}`;

            sheetEl.innerHTML = `
                <div class="sp-collar">
                    <div class="sp-ct">
                        <div class="sp-kicker">Sheet ${ROMAN[openIx]} of ${items.length}</div>
                        <h4 class="sp-name">${it.name}</h4>
                        <div class="sp-sub">Collected ${span}${it.peakMonth === null ? '' : `, most often in ${MONTH[it.peakMonth]}`}.</div>
                    </div>
                    <div class="sp-ct-right">${plural(it.specimens.length, 'specimen')}<br>pressed at true scale</div>
                </div>
                <div class="sp-vitals">
                    <div class="sp-vital"><div class="sp-v">${it.count}</div><div class="sp-l">${it.count === 1 ? 'Hike' : 'Hikes'}</div></div>
                    <div class="sp-vital"><div class="sp-v">${it.trails}</div><div class="sp-l">${it.trails === 1 ? 'Trail' : 'Trails'}</div></div>
                    <div class="sp-vital"><div class="sp-v">${Math.round(it.miles)}<span class="u">mi</span></div><div class="sp-l">Walked</div></div>
                    <div class="sp-vital"><div class="sp-v">${temp}</div><div class="sp-l">Coldest to warmest</div></div>
                </div>
                <div class="sp-mount" id="sp-mount"></div>
                <div class="sp-foot">
                    <div class="sp-read">Traced from the recorded GPX &middot; every specimen at one true scale &middot;
                        point at one to stand on it</div>
                    <div class="sp-scale" id="sp-scale"></div>
                </div>`;

            mountEl = sheetEl.querySelector('#sp-mount');

            const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H,
                role: 'group', 'aria-label': `${it.name}: every hike's trace. Left and right arrows move between hikes.` });
            const marks = [];
            svg.appendChild(svgEl('rect', { x: 0.5, y: 0.5, width: W - 1, height: H - 1, class: 'sp-paper' }));
            (fit ? fit.place : []).forEach(({ it: sp, x, y }) => {
                const d = sp.pts.map((p, i) => `${sp.starts.has(i) ? 'M' : 'L'}${(x + p[0] * fit.scale).toFixed(1)},${(y + p[1] * fit.scale).toFixed(1)}`).join('');
                const g = markLink(sp.h, sp.h.trail_name);
                const line = svgEl('path', { d, class: 'sp-trace', stroke: yearColor(hikeYear(sp.h)), 'stroke-width': 1.6 });
                g.appendChild(line);
                // a fat invisible stroke, so a 17 px specimen is still pointable
                g.appendChild(svgEl('path', { d, class: 'sp-hit', 'stroke-width': 13 }));
                /* THE SHEET DOES NOT NAME WHAT THE LEAF IS ALREADY NAMING.
                   This used to print the trail's name, miles, climb and date
                   into the foot collar. Every one of those is already on the
                   left leaf a few inches away, in bigger type, over a
                   photograph of the actual ground — so the sheet was answering
                   its own question in the reader's peripheral vision. It reads
                   fine on a page of its own and is pure redundancy on the
                   spread; the cross-lit law exists precisely so a panel does
                   not have to say this. What the sheet keeps is the part only
                   it can do: everything else steps back so the one you are on
                   stands out. */
                marks.push({ link: g, x: x + sp.w * fit.scale / 2,
                    raise: () => {
                        mountEl.classList.add('lit'); line.classList.add('on');
                        lightLand([sp.h], sp.h.trail_name, sp.h.location);
                    },
                    lower: () => { mountEl.classList.remove('lit'); line.classList.remove('on'); }
                });
                svg.appendChild(g);
            });
            mountEl.appendChild(svg);
            wireMarks(svg, marks.sort((a, b) => a.x - b.x), held);

            const bar = sheetEl.querySelector('#sp-scale');
            if (fit) {
                const m = [100, 200, 250, 500, 1000, 2000, 2500, 5000]
                    .reduce((a, b) => Math.abs(b - 112 / fit.scale) < Math.abs(a - 112 / fit.scale) ? b : a);
                bar.innerHTML = `<div class="bar" style="width:${(m * fit.scale).toFixed(0)}px"><i></i><i></i><i></i><i></i></div>
                    <div class="t">0 &mdash; ${m >= 1000 ? (m / 1000) + ' km' : m + ' m'}</div>`;
            }
        }

        // the sheet the reader left open, if they are coming back to one
        open(Math.max(0, items.findIndex(it => it.name === AtlasReturn.was('sheet'))));
        AtlasReturn.keep('sheet', () => items[openIx].name);
        let t;
        addEventListener('resize', () => { clearTimeout(t); t = setTimeout(render, 160); });

        const sub = document.getElementById('bio-count');
        if (sub) sub.textContent = `${items.length} kinds of country`;
    }

    /* ========================================================================
       THE TRIANGULATION NETWORK — the Atlas's one PEOPLE chart
       ------------------------------------------------------------------------
       Every companion is a STATION; every pair who has walked together is
       joined by a measured BASELINE, its weight the number of outings they
       share. Angle around the sheet is the middle of a station's era, so
       reading clockwise from the top reads 2022 through 2026; distance IN from
       the rim is company kept, with Danny the primary station at the centre.

       Ported from mockups/crew-network.html (the crew redesign parked it for
       the Observatory in July 2026). It belongs on this plate rather than on
       crew.html because it is about GROUND SHARED rather than people listed —
       so it belongs where the land answers: hovering a station frames every
       hike walked with that person on the left leaf. Decided August 2026.

       Adapted for a panel rather than a full sheet: everything that was a
       fixed pixel size in the mockup is now a fraction of the measured plot,
       because this panel is ~590 px wide when paired with the Cadence and
       ~1,220 px when it is not (R2/R3).
       ===================================================================== */
    function buildNetwork(hikes, portraits) {
        const plot = document.getElementById('net-plot');
        const svg = document.getElementById('net-svg');
        const readout = document.getElementById('net-readout');
        if (!plot || !svg) return;

        const byName = new Map();
        hikes.forEach(h => (h.hiked_with || []).forEach(n => {
            if (!byName.has(n)) byName.set(n, []);
            byName.get(n).push(h);
        }));
        if (!byName.size) return;

        const tOf = h => Date.parse(h.date_completed);
        const roster = [...byName.entries()].map(([name, hs]) => {
            const sorted = [...hs].sort(compareHikesChrono);
            return {
                name, hikes: sorted, count: hs.length,
                miles: hs.reduce((s, h) => s + (h.miles || 0), 0),
                feet: hs.reduce((s, h) => s + (h.elevation_gain || 0), 0),
                trips: new Set(hs.filter(h => h.trip_tag).map(h => h.trip_tag)),
                first: sorted[0], last: sorted[sorted.length - 1],
                mid: hs.reduce((s, h) => s + tOf(h), 0) / hs.length   // their era's middle
            };
        }).sort((a, b) => b.count - a.count);
        const byKey = new Map(roster.map(p => [p.name, p]));
        const maxCount = roster[0].count;

        /* A STATION'S MARK MUST NAME ONE PERSON. Plain initials do not: this
           cast has Rachel G. and Robby G., and Luke R. and Lisa R. — two pairs
           of identical "RG" and "LR" disks, on the one chart whose entire
           subject is who somebody is. So a colliding group takes one more
           letter of the first name until the marks are distinct (RaG / RoG,
           LuR / LiR), which is how a chart has always disambiguated two
           stations with the same name. */
        const marks = new Map();
        (() => {
            const initial = (name, take) => {
                const parts = name.split(/\s+/);
                return parts[0].slice(0, take) + parts.slice(1).map(w => w[0]).join('');
            };
            for (let take = 1; take <= 6; take++) {
                const seen = new Map();
                roster.forEach(p => {
                    const m = initial(p.name, take);
                    seen.set(m, (seen.get(m) || 0) + 1);
                });
                roster.forEach(p => {
                    const m = initial(p.name, take);
                    if (!marks.has(p.name) && seen.get(m) === 1) marks.set(p.name, m);
                });
                if (marks.size === roster.length) break;
            }
            // anything still colliding after six letters keeps its full first name
            roster.forEach(p => { if (!marks.has(p.name)) marks.set(p.name, p.name.split(/\s+/)[0]); });
        })();

        // the baselines, and each person's closest companion
        const pairs = new Map();
        hikes.forEach(h => {
            const ppl = [...(h.hiked_with || [])].sort();
            for (let i = 0; i < ppl.length; i++)
                for (let j = i + 1; j < ppl.length; j++) {
                    const k = ppl[i] + '|' + ppl[j];
                    pairs.set(k, (pairs.get(k) || 0) + 1);
                }
        });
        const maxPair = Math.max(1, ...pairs.values());
        const closest = new Map();
        pairs.forEach((n, k) => {
            const [a, b] = k.split('|');
            [[a, b], [b, a]].forEach(([who, other]) => {
                const cur = closest.get(who);
                if (!cur || n > cur.n) closest.set(who, { who: other, n });
            });
        });

        const solo = hikes.filter(h => !(h.hiked_with || []).length).length;
        const sub = document.getElementById('net-count');
        if (sub) sub.textContent = `${roster.length} companions · ${pairs.size} baselines · ${solo} walked alone`;

        /* Stations go round the ring in ORDER of era rather than at their true
           date. Real dates bunch them — most of the cast's middle years land in
           2023-24 — and six marks piled into one sector says less than a
           legible sequence. The year ticks around the rim carry the real dates. */
        const byEra = [...roster].sort((a, b) => a.mid - b.mid);
        let nodes = [];

        function layout() {
            const W = Math.max(360, Math.round(plot.clientWidth));
            // square-ish, capped: this is an R3 panel, it must not grow tall
            const H = Math.max(340, Math.min(560, Math.round(W * 0.94)));
            plot.style.height = H + 'px';
            const cx = W / 2, cy = H / 2 + 2;
            const rxOut = W * 0.42, ryOut = H * 0.38;
            const inner = 0.30;
            // the ring is CUT at the top: a ring of time has to end somewhere,
            // and the earliest and latest eras must not read as neighbours
            const A0 = -Math.PI / 2 + 0.20, SWEEP = Math.PI * 2 - 0.40;
            const rOf = p => (W < 700 ? 10 : 13) + (W < 700 ? 11 : 15) * Math.sqrt(p.count / maxCount);
            const R = W < 700 ? 20 : 26;   // my own mark, the triangle at the centre

            const kOf = p => inner + (1 - inner) * (1 - Math.sqrt(p.count / maxCount)) * 0.96;
            const people = byEra.map(p => ({ p, k: kOf(p), full: rOf(p) }));
            const place = (n, ang) => ({ x: cx + Math.cos(ang) * rxOut * n.k, y: cy + Math.sin(ang) * ryOut * n.k });

            /* THE DISTANCE IS THE MEASUREMENT, SO IT IS NEVER NUDGED (Danny,
               December 2026). Crowded disks used to push each other apart in any
               direction, which put someone walked with 19 times farther out than
               someone walked with 11. Now a disk may only slide round the ring, and
               never past a neighbour, so both of the sheet's promises hold: nearer
               is more often, clockwise is later.

               Everyone is packed as early round the ring as they will go, then as
               late, and stands between the two: the first person at their earliest,
               the last at their latest, the rest in proportion, which shares the
               spare room out. If a crowd will not fit, all the disks shrink a little
               together. Tried on test logbooks of up to 250 hikes: none out of order, none
               touching. */
            const GAP = 8, STEP = 0.01, END = A0 + SWEEP;
            const seat = size => {
                const clear = (a, angA, b, angB) => {
                    const A = place(a, angA), B = place(b, angB);
                    return Math.hypot(A.x - B.x, A.y - B.y) >= (a.full + b.full) * size + GAP;
                };
                const offCentre = (n, ang) => {   // my own mark needs its room too
                    const at = place(n, ang);
                    return Math.hypot(at.x - cx, at.y - cy) >= n.full * size + R + GAP / 2;
                };
                const pack = (order, from, dir) => {
                    const at = new Map();
                    let ang = from;
                    for (const n of order) {
                        while (!offCentre(n, ang) || ![...at].every(([m, a]) => clear(m, a, n, ang))) {
                            ang += STEP * dir;
                            if (ang < A0 || ang > END) return null;
                        }
                        at.set(n, ang);
                        ang += STEP * 3 * dir;   // the next era always stands a little further on
                    }
                    return at;
                };
                const early = pack(people, A0, 1);
                const late = early && pack([...people].reverse(), END, -1);
                if (!late) return null;
                const seats = people.map((n, i) => {
                    const share = i / Math.max(1, people.length - 1);
                    const ang = early.get(n) + share * (late.get(n) - early.get(n));
                    return { p: n.p, ang, r: n.full * size, ...place(n, ang) };
                });
                const touching = seats.some((a, i) => seats.some((b, j) =>
                    j > i && Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r + GAP / 2));
                return touching ? null : seats;
            };
            let seats = null;
            for (let size = 1; size > 0.3 && !seats; size -= 0.02) seats = seat(size);
            // hundreds of companions: evenly round the ring, small, and still at their true distance
            nodes = seats || people.map((n, i) => {
                const ang = A0 + (i / Math.max(1, people.length - 1)) * SWEEP;
                return { p: n.p, ang, r: n.full * 0.3, ...place(n, ang) };
            });
            draw(cx, cy, W, H, rxOut, ryOut, inner, R);
        }

        function draw(cx, cy, W, H, rxOut, ryOut, inner, R) {
            svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
            svg.setAttribute('width', W);
            svg.setAttribute('height', H);
            svg.innerHTML = '';
            plot.querySelectorAll('.stn, .stn-lab').forEach(n => n.remove());

            const grat = svgEl('g', { class: 'net-grat' });
            for (let x = 0; x < W; x += 46) grat.appendChild(svgEl('line', { x1: x, y1: 0, x2: x, y2: H }));
            for (let y = 0; y < H; y += 46) grat.appendChild(svgEl('line', { x1: 0, y1: y, x2: W, y2: y }));
            svg.appendChild(grat);

            // the range rings, unlabelled where they are drawn — a real map
            // states its scale once, in the corner (see the bar below)
            [inner, 0.62, 0.96].forEach(k => svg.appendChild(
                svgEl('ellipse', { class: 'net-ring', cx, cy, rx: rxOut * k, ry: ryOut * k })));

            // the year ticks around the rim: this sheet's compass rose is TIME
            const years = new Map();
            nodes.forEach(n => {
                const y = new Date(n.p.mid).getUTCFullYear();
                if (!years.has(y)) years.set(y, []);
                years.get(y).push(n.ang);
            });
            [...years.entries()].sort((a, b) => a[0] - b[0]).forEach(([y, angs]) => {
                const a = angs.reduce((s, v) => s + v, 0) / angs.length;
                const x = cx + Math.cos(a) * rxOut * 1.11, yy = cy + Math.sin(a) * ryOut * 1.11;
                svg.appendChild(svgEl('line', {
                    class: 'net-tick',
                    x1: cx + Math.cos(a) * rxOut * 1.02, y1: cy + Math.sin(a) * ryOut * 1.02,
                    x2: cx + Math.cos(a) * rxOut * 1.08, y2: cy + Math.sin(a) * ryOut * 1.08
                }));
                const anchor = Math.cos(a) < -0.25 ? 'end' : (Math.cos(a) > 0.25 ? 'start' : 'middle');
                /* In the paired column a year at three or nine o'clock runs off the
                   sheet. It is drawn in to the edge, and lifted clear of its tick. */
                const room = 30, inX = Math.max(anchor === 'end' ? room : 0,
                    Math.min(anchor === 'start' ? W - room : W, x));
                const lab = svgEl('text', { class: 'net-year', x: inX, y: yy + (inX === x ? 3 : -6),
                    'text-anchor': anchor });
                lab.textContent = y;
                svg.appendChild(lab);
            });

            // rays from the primary station — Danny is on every outing, so
            // these are a given, and drawn as one: hairlines
            const rays = svgEl('g', {});
            nodes.forEach(n => rays.appendChild(
                svgEl('line', { class: 'net-ray', x1: cx, y1: cy, x2: n.x, y2: n.y })));
            svg.appendChild(rays);

            // the measured baselines. Weight climbs steeply, so one shared day
            // recedes to a hairline and a years-long habit reads as a drawn line.
            const lines = svgEl('g', {}), labs = svgEl('g', {});
            const pos = new Map(nodes.map(n => [n.p.name, n]));
            [...pairs.entries()].sort((a, b) => a[1] - b[1]).forEach(([k, n]) => {
                const [a, b] = k.split('|');
                const A = pos.get(a), B = pos.get(b);
                if (!A || !B) return;
                const line = svgEl('line', { class: 'net-base', x1: A.x, y1: A.y, x2: B.x, y2: B.y,
                    'stroke-width': (0.5 + Math.pow(n / maxPair, 0.8) * 4.6).toFixed(2),
                    'stroke-opacity': (0.13 + Math.pow(n / maxPair, 0.7) * 0.42).toFixed(2) });
                line.dataset.a = a; line.dataset.b = b;
                lines.appendChild(line);
                const lab = svgEl('text', { class: 'net-base-lab', x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 - 3, 'text-anchor': 'middle' });
                lab.textContent = n;
                lab.dataset.a = a; lab.dataset.b = b;
                labs.appendChild(lab);
            });
            svg.appendChild(lines);
            svg.appendChild(labs);

            // the scale bar, in the corner where a map keeps it
            const SW = Math.min(150, W * 0.34);
            const sb = svgEl('g', { transform: `translate(14, ${H - 30})` });
            sb.appendChild(svgEl('line', { class: 'net-sb', x1: 0, y1: 10, x2: SW, y2: 10 }));
            [0, 0.5, 1].forEach((f, i) => {
                const x = SW * f;
                sb.appendChild(svgEl('line', { class: 'net-sb', x1: x, y1: 6, x2: x, y2: 14 }));
                const lab = svgEl('text', { class: 'net-year', x, y: 26,
                    'text-anchor': i === 0 ? 'start' : (i === 2 ? 'end' : 'middle') });
                lab.textContent = Math.max(1, Math.round(maxCount * Math.pow(1 - f, 2)));
                sb.appendChild(lab);
            });
            const cap = svgEl('text', { class: 'net-year', x: 0, y: -1 });
            cap.textContent = 'OUTINGS TOGETHER';
            sb.appendChild(cap);
            svg.appendChild(sb);

            // the primary station: the surveyor's own mark, a triangle
            const me = document.createElement('div');
            me.className = 'stn primary';
            me.style.cssText = `left:${cx - R}px; top:${cy - R}px; width:${R * 2}px; height:${R * 2}px`;
            me.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="#43310f" stroke-width="1.6">
                <path d="M12 4 L20.5 19 L3.5 19 Z"/><circle cx="12" cy="14.6" r="1.7" fill="#43310f" stroke="none"/></svg>`;
            plot.appendChild(me);

            nodes.forEach(n => {
                const d = document.createElement('a');
                d.className = 'stn';
                d.href = `crew-member.html?name=${encodeURIComponent(n.p.name)}`;
                d.style.cssText = `left:${n.x - n.r}px; top:${n.y - n.r}px; width:${n.r * 2}px; height:${n.r * 2}px`;
                const mark = marks.get(n.p.name);
                // a three-letter mark has to set smaller to stay inside its disk
                d.innerHTML = `<b style="font-size:${Math.max(10, Math.round(n.r * (mark.length > 2 ? 0.46 : 0.62)))}px">${mark}</b>`;
                d.dataset.name = n.p.name;
                // the mark is two or three letters; read aloud, it needs the name
                d.setAttribute('aria-label', `${n.p.name}, ${plural(n.p.count, 'outing')} together`);
                plot.appendChild(d);
                d.addEventListener('mouseenter', () => focus(n.p.name));
                d.addEventListener('focus', () => { if (d.matches(':focus-visible')) focus(n.p.name); });
                d.addEventListener('blur', rest);
            });
            rest();
            reserve(readout, [restText(), ...roster.map(cardText)]);
        }

        function focus(name) {
            plot.classList.add('net-focus');
            const near = new Set();
            svg.querySelectorAll('.net-base').forEach(l => {
                const hit = l.dataset.a === name || l.dataset.b === name;
                l.classList.toggle('lit', hit);
                if (hit) near.add(l.dataset.a === name ? l.dataset.b : l.dataset.a);
            });
            svg.querySelectorAll('.net-base-lab').forEach(l =>
                l.classList.toggle('lit', l.dataset.a === name || l.dataset.b === name));
            plot.querySelectorAll('.stn').forEach(d => {
                d.classList.toggle('lit', d.dataset.name === name);
                d.classList.toggle('near', near.has(d.dataset.name));
            });
            const p = byKey.get(name);
            if (!p) return;
            if (readout) { readout.innerHTML = cardText(p); showFace(name); }
            // and the leaf frames the ground the two of you covered
            lightLand(p.hikes, name, `${plural(p.count, 'outing')} together`);
        }

        /* At rest the readout states how to read the sheet, in the same fixed
           place the answer appears. Nothing here floats. */
        function rest() {
            plot.classList.remove('net-focus');
            svg.querySelectorAll('.lit').forEach(l => l.classList.remove('lit'));
            plot.querySelectorAll('.near').forEach(l => l.classList.remove('near'));
            if (readout) readout.innerHTML = restText();
        }

        function restText() {
            return `<div class="net-ro-name">How to read it</div>
                <p class="net-ro-note">Every companion is a station, set at the middle of their era —
                clockwise from the top runs ${new Date(byEra[0].mid).getUTCFullYear()} to
                ${new Date(byEra[byEra.length - 1].mid).getUTCFullYear()}. The nearer the centre, the
                more ground we have covered together. A line between two stations means they have
                walked together too, and the heavier it is drawn, the more often.</p>`;
        }

        /* THE FACE STANDS IN THE CARD, NOT IN THE BUTTONS (Danny, December 2026,
           from three looks). In the buttons a face was 31 to 62 px, and anything
           bigger covered the lines between people. Here it is one large size and
           covers nothing.

           The card is always written with the brass initials, and the photograph is
           laid over them once it has arrived. That is also what someone without a
           photograph keeps, and what a photograph that never comes leaves behind.
           The pictures must stay out of cardText: `reserve` writes all twenty cards
           to measure them, which would download every face on page load. They are
           fetched when the pointer first enters the drawing instead. */
        const faces = new Map();
        const faceOf = name => {
            const src = crewFace(portraits[name]);
            if (src && !faces.has(name)) {
                const img = new Image();
                img.alt = '';
                img.onerror = () => faces.delete(name);   // asked for again next time
                img.src = src;
                faces.set(name, img);
            }
            return faces.get(name);
        };
        const warmFaces = () => roster.forEach(p => faceOf(p.name));
        function showFace(name) {
            const mount = readout.querySelector('.net-face'), img = faceOf(name);
            if (!mount || !img) return;
            if (img.complete && img.naturalWidth) { mount.append(img); return; }
            // the pointer may have moved on by the time it lands; that card is gone
            img.addEventListener('load', () => { if (mount.isConnected) mount.append(img); }, { once: true });
        }

        /* No door in here. The card sits outside the drawing, so reaching for a
           door meant leaving the station, which put "How to read it" back before
           a mouse could arrive. The station itself is the link. */
        function cardText(p) {
            const c = closest.get(p.name);
            const y1 = hikeYear(p.first), y2 = hikeYear(p.last);
            const stat = (v, l) => `<div><div class="net-v">${v}</div><div class="net-l">${l}</div></div>`;
            return `<div class="net-card"><div class="net-face"><b>${marks.get(p.name)}</b></div><div>
                <div class="net-ro-name">${p.name}</div>
                <div class="net-ro-meta">${y1}${y2 !== y1 ? `–${y2}` : ''} · first met on ${p.first.trail_name}</div>
                <div class="net-stats">
                    ${stat(p.count, p.count === 1 ? 'outing' : 'outings')}
                    ${stat(Math.round(p.miles).toLocaleString(), 'miles')}
                    ${stat(Math.round(p.feet).toLocaleString(), 'ft climbed')}
                    ${stat(p.trips.size, p.trips.size === 1 ? 'trip' : 'trips')}
                </div>
                ${c ? `<div class="net-ro-meta">Most often alongside <b>${c.who}</b> — ${c.n} shared</div>` : ''}
                <div class="net-ro-hint">Click the station to open the service record</div>
                </div></div>`;
        }

        plot.addEventListener('mouseleave', rest);
        plot.addEventListener('mouseenter', warmFaces, { once: true });
        layout();
        let t;
        addEventListener('resize', () => { clearTimeout(t); t = setTimeout(layout, 150); });
    }

    // Reveal the section when it scrolls into view
    const io = new IntersectionObserver((entries) => {
        // each plate reveals ITSELF as the reader reaches it — e.target is the
        // section that intersected, which is why one observer covers all three
        entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.08 });
    sections.forEach(s => io.observe(s));
})();
