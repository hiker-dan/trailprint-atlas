/**
 * The hike page — The Cartographer's Light Table.
 *
 * One desk seen from above: the day's slides at left, the map sheet at
 * centre with the elevation acetate bolted beneath it, the paperwork at
 * right. Spec mockup: mockups/hike-light-table-v2.html
 *
 * Two structural rules (both deliberate, both easy to break by accident):
 *   1. The flat maps NEVER pan or zoom. This page shows one GPX framed as large
 *      as the sheet allows; roaming belongs to map.html. What the sheet CAN do
 *      is stand up: STANDING raises the very ground under the trail out of the
 *      map (scripts/land.js, December 2026), and what stands may be turned and
 *      looked at from close by (scripts/land-hand.js). The page always opens flat.
 *   2. The acetate is inside the sheet, under the map, so scrubbing the
 *      day's shape always happens with the trail in view.
 *
 * The brass rail sweeps between two stacked, identically-framed maps (the
 * topo survey clipped over the satellite land), so one drag wipes between
 * the cartography and the real ground.
 */
document.addEventListener('DOMContentLoaded', async () => {

    /* ===================== state ===================== */
    let allHikes = null;      // fetched once; reused by the timeline and back/forward
    let lands = {};           // the hikes whose map may stand up; see hasLand()
    let mapTopo = null;
    let mapSat = null;
    let routeBounds = null;
    let walkers = [];         // the scrub marker, one per glass
    let mediaItems = [];      // photos + videos for the lightbox
    let currentMediaIndex = 0;
    let currentTrack = null;  // the day's samples; the acetate redraws from it on resize
    let currentInk = null;
    let land = null;          // the standing land, once it is ready to be raised
    let early = null;         // what to do when STANDING is pressed before it is ready
    let opening = null;       // this hike's first standing, when its photo turns to sand (land-photo.js)
    let inked = 1;            // how much of the climb below the map is drawn, 0 to 1

    // The acetate is a fixed height on this page. The map is the point, so the
    // profile never grows to swallow it — the gridline step adapts instead.
    const ACETATE_PLOT_PX = 92;

    // How far the brass rail can travel toward each edge, and the knob's reach.
    // The map's framing keeps the trail clear of both.
    const RAIL_TRAVEL_MIN = 0.02;
    const KNOB_RADIUS = 16;

    const $ = id => document.getElementById(id);

    /* ===================== the lightbox ===================== */
    const lightbox = $('lightbox');
    const modalImage = $('modal-image');
    const modalVideoContainer = $('modal-video-container');
    const filmStrip = $('modal-dots-container');
    const lbTitle = $('lb-title');
    const lbCount = $('lb-count');

    const getYoutubeId = (url) => {
        const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]*).*/;
        const match = url.match(regExp);
        return (match && match[2].length === 11) ? match[2] : null;
    };

    const PHOTO_FULL = 'w_1800,c_limit,q_auto,f_auto';

    function showMedia(newIndex) {
        if (!mediaItems.length) return;
        if (newIndex >= mediaItems.length) newIndex = 0;
        if (newIndex < 0) newIndex = mediaItems.length - 1;
        currentMediaIndex = newIndex;
        const item = mediaItems[currentMediaIndex];

        modalImage.style.display = 'none';
        modalVideoContainer.style.display = 'none';
        modalVideoContainer.innerHTML = '';   // stops a playing video on every flip

        if (item.type === 'photo') {
            // blur-up + neighbour preload (config.js): the adjacent photos warm
            // in the background, so flipping in order lands sharp instantly
            const photoIds = mediaItems.filter(m => m.type === 'photo').map(m => m.id);
            const at = photoIds.indexOf(item.id);
            const neighbours = photoIds.length > 1
                ? [photoIds[(at + 1) % photoIds.length], photoIds[(at - 1 + photoIds.length) % photoIds.length]]
                : [];
            modalImage.classList.remove('loaded');
            modalImage.onload = () => modalImage.classList.add('loaded');
            blurUpShow(modalImage, item.id, PHOTO_FULL, neighbours);
            if (modalImage.complete && modalImage.naturalWidth) modalImage.classList.add('loaded');
            modalImage.style.display = 'block';
        } else if (item.type === 'video') {
            const videoId = getYoutubeId(item.url);
            if (videoId) {
                modalVideoContainer.innerHTML =
                    `<iframe src="https://www.youtube.com/embed/${videoId}?autoplay=1&controls=1&rel=0&iv_load_policy=3&showinfo=0"
                        allow="autoplay; encrypted-media" allowfullscreen title="Hike video"></iframe>`;
                modalVideoContainer.style.display = 'block';
            }
        }

        lbCount.textContent = `FRAME ${String(currentMediaIndex + 1).padStart(2, '0')} OF ${String(mediaItems.length).padStart(2, '0')}`;
        filmStrip.querySelectorAll('.media-dot').forEach(dot => {
            dot.classList.toggle('active', Number(dot.dataset.i) === currentMediaIndex);
        });
        const showNav = mediaItems.length > 1;
        $('modal-prev-btn').style.display = showNav ? 'flex' : 'none';
        $('modal-next-btn').style.display = showNav ? 'flex' : 'none';
        filmStrip.style.display = showNav ? 'flex' : 'none';
    }

    const modal = atlasModal(lightbox);   // config.js: focus, the page behind, double-clicks
    const openLightbox = (i) => { lightbox.classList.add('visible'); showMedia(i); modal.open(); };
    const closeLightbox = () => {
        lightbox.classList.remove('visible');
        modalVideoContainer.innerHTML = '';
        blurUpClear(modalImage);
        modal.close();
    };

    $('modal-prev-btn').addEventListener('click', e => { e.stopPropagation(); showMedia(currentMediaIndex - 1); });
    $('modal-next-btn').addEventListener('click', e => { e.stopPropagation(); showMedia(currentMediaIndex + 1); });
    $('modal-close-btn').addEventListener('click', closeLightbox);
    lightbox.addEventListener('click', e => { if (e.target === lightbox) closeLightbox(); });

    document.addEventListener('keydown', (e) => {
        if (lightbox.classList.contains('visible')) {
            if (e.key === 'Escape') closeLightbox();
            if (e.key === 'ArrowRight') showMedia(currentMediaIndex + 1);
            if (e.key === 'ArrowLeft') showMedia(currentMediaIndex - 1);
            return;
        }
        if (e.key === 'Escape' && document.body.classList.contains('sheet-full')) toggleFullSheet();
    });

    /* ===================== the weather almanac ===================== */
    /** WMO weather codes in plain words. No emoji anywhere on this page. */
    function weatherText(code) {
        const map = {
            0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
            45: 'Fog', 48: 'Depositing rime fog',
            51: 'Light drizzle', 53: 'Moderate drizzle', 55: 'Dense drizzle',
            56: 'Light freezing drizzle', 57: 'Dense freezing drizzle',
            61: 'Slight rain', 63: 'Moderate rain', 65: 'Heavy rain',
            66: 'Light freezing rain', 67: 'Heavy freezing rain',
            71: 'Slight snowfall', 73: 'Moderate snowfall', 75: 'Heavy snowfall',
            77: 'Snow grains', 80: 'Slight rain showers', 81: 'Moderate rain showers',
            82: 'Violent rain showers', 85: 'Slight snow showers', 86: 'Heavy snow showers',
            95: 'Thunderstorm', 96: 'Thunderstorm with slight hail', 99: 'Thunderstorm with heavy hail'
        };
        return map[code] || 'Weather data unavailable';
    }

    /**
     * The day's weather, from `data/almanac.json`.
     *
     * BAKED, NOT FETCHED PER VISIT. The weather on a day in the past never
     * changes, so it is derived data exactly like elevations.json — and asking
     * Open-Meteo for it while the visitor watched cost five to ten seconds, in
     * which the page had already landed without the card. `tools/build-almanac.py`
     * writes it; 123 days is 26 KB, cached like every other Atlas fetch.
     */
    let almanacPromise = null;
    function bakedAlmanac(trailId) {
        if (!almanacPromise) {
            almanacPromise = fetch('data/almanac.json')
                .then(r => (r.ok ? r.json() : {}));
        }
        return orElse(almanacPromise, {}).then(all => all[trailId] || null);
    }

    /**
     * Seconds from UTC at the trailhead on the day of the HIKE.
     *
     * Open-Meteo applies the offset in force on the day you ASK to every date
     * you ask about, so a winter hike looked up in summer came back an hour
     * late, and a summer hike looked up in winter an hour early. The zone NAME
     * it returns is right; the offset is worked out from that instead. The same
     * rule as true_offset() in tools/build-almanac.py. Change them together.
     */
    function trueOffset(zone, date) {
        const noon = new Date(`${date}T12:00:00Z`);
        const p = {};
        new Intl.DateTimeFormat('en-US', {
            timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric',
            day: 'numeric', hour: 'numeric', minute: 'numeric'
        }).formatToParts(noon).forEach(part => { p[part.type] = +part.value; });
        return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - noon) / 1000;
    }

    /** "2025-12-06T07:47" moved by a number of seconds, still wall-clock text. */
    const shiftStamp = (stamp, seconds) =>
        new Date(Date.parse(`${stamp}:00Z`) + seconds * 1000).toISOString().slice(0, 16);

    /** The live API, kept as the fallback for a hike the bake hasn't seen yet. */
    async function liveAlmanac(hike) {
        // Two days, not one: a midsummer sunset in Alaska falls after midnight,
        // and it needs its own hour to point at.
        const nextDay = shiftStamp(`${hike.date_completed}T00:00`, 86400).slice(0, 10);
        const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${hike.latitude}&longitude=${hike.longitude}` +
            `&start_date=${hike.date_completed}&end_date=${nextDay}` +
            `&daily=temperature_2m_max,sunrise,sunset&hourly=weathercode,temperature_2m&temperature_unit=fahrenheit&timezone=auto`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Almanac request failed: ${res.status}`);
        const d = await res.json();
        if (!d.daily || !d.hourly || !d.daily.time.length) return null;
        const offset = trueOffset(d.timezone, hike.date_completed);
        const slip = offset - d.utc_offset_seconds;
        // Hours are found by their stamp, in the service's own clock, and only
        // then are the times moved onto the trail's.
        const slot = stamp => d.hourly.time.findIndex(t => t.slice(0, 13) === stamp.slice(0, 13));
        const sr = slot(d.daily.sunrise[0]), ss = slot(d.daily.sunset[0]);
        const onePm = slot(shiftStamp(`${hike.date_completed}T13:00`, -slip));
        return {
            sunrise: shiftStamp(d.daily.sunrise[0], slip), sunset: shiftStamp(d.daily.sunset[0], slip),
            sunrise_f: Math.round(d.hourly.temperature_2m[sr]), sunrise_code: d.hourly.weathercode[sr],
            apex_f: Math.round(d.daily.temperature_2m_max[0]), apex_code: d.hourly.weathercode[onePm],
            sunset_f: Math.round(d.hourly.temperature_2m[ss]), sunset_code: d.hourly.weathercode[ss],
            utc_offset: offset
        };
    }

    /**
     * THE CARD IS WRITTEN ONCE, AND IT NEVER MOVES THE PAGE.
     *
     * It used to be `display:none` until the network answered, and it sits
     * ABOVE the trail notes, the flora and fauna slips and the logbook — so its
     * arrival shoved four cards down the sheet. It did that TWICE, because the
     * "On the trail" row waited on the track and landed separately.
     *
     * Now the ledger is ruled and present from first paint, holding its own
     * space, and both sources are settled before a single value is written. The
     * ink then fades on. Nothing below it ever moves.
     *
     * Hands back the day's hours for the standing land's sun, { rise, set, walked },
     * or nothing when they are not known.
     */
    async function renderAlmanac(hike, trackPromise) {
        const section = $('almanac-section');
        const clockRow = $('ontrail-card');
        section.classList.remove('written');
        clockRow.classList.remove('no-clock');
        // A scenic stop has no trail to have been on, so the row is left out
        // rather than reporting a missing clock on a track that never was.
        clockRow.style.display =
            isViewpoint(hike) && !hike.gpx_file && !hike.recorded_times ? 'none' : '';
        // A hike with no coordinates has no almanac to draw; take the whole
        // ledger out rather than leaving a ruled card that can never be filled.
        section.style.display =
            (hike.latitude && hike.longitude && hike.date_completed) ? '' : 'none';
        if (section.style.display === 'none') return;

        try {
            // The card waits on nothing but its own small file. The hours are baked
            // beside the weather (see build-almanac.py), so the trail line can take
            // as long as it likes without holding this back.
            const wx = await bakedAlmanac(hike.trail_id) || await liveAlmanac(hike);
            if (!wx) return;
            // Only a hike the bake has never seen falls back to the track.
            const track = wx.on_trail === undefined ? await trackPromise : null;

            // The stamps are local wall-clock already ("2026-07-18T05:53"), so
            // they are read as text rather than parsed into a Date — a Date
            // would re-interpret them in the VISITOR's timezone, and the trail's
            // own clock is the whole point.
            const hhmm = s => {
                const [h, m] = s.split('T')[1].split(':').map(Number);
                return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
            };
            $('sunrise-time').textContent = hhmm(wx.sunrise);
            $('sunrise-weather-desc').textContent = `${wx.sunrise_f}°F · ${weatherText(wx.sunrise_code)}`;
            $('sunset-time').textContent = hhmm(wx.sunset);
            $('sunset-weather-desc').textContent = `${wx.sunset_f}°F · ${weatherText(wx.sunset_code)}`;
            $('peak-weather-temp').textContent = `${wx.apex_f}°F`;
            $('peak-weather-desc').textContent = weatherText(wx.apex_code);

            // The clock usually comes from the recording, but a track can be
            // replaced (one that glitched, swapped for a clean route download)
            // and lose its timestamps while the day's real hours are still
            // known. `recorded_times` carries them; it wins when present, and is
            // never tested, because a hand-verified window is the truth. A
            // recording whose clock describes a pace nobody walks was already
            // turned away when the files were baked (tools/check-track-clock.py).
            const window_ = hike.recorded_times || wx.on_trail || (track && track.clock);
            const clock = window_
                ? { startTime: new Date(window_.start), endTime: new Date(window_.end) }
                : null;
            const rise = minutesOfDay(wx.sunrise), set = minutesOfDay(wx.sunset);
            const walked = renderOnTrailCard(clock, wx.utc_offset, rise, set);

            // One class, one frame: every value inks on together.
            section.classList.add('written');
            return { rise: rise / 60, set: set / 60, walked };
        } catch (err) {
            console.error('Could not load the hike almanac:', err);
        }
    }

    /** "2026-07-18T05:53" -> 353. Minutes since local midnight, for the ribbon. */
    function minutesOfDay(stamp) {
        const [h, m] = stamp.split('T')[1].split(':').map(Number);
        return h * 60 + m;
    }

    /**
     * The almanac's "On the Trail" row: the day's boots-on and boots-off clock,
     * read from the GPX recording. Each hike record is one day's walk (a
     * backpacking leg ends at camp), so the window never crosses midnight.
     * The daylight ribbon says the rest without words: the trail-green band is
     * the walk, laid over that day's actual night-day-night — a band that
     * starts in the dark IS the alpine start.
     *
     * Hands back the two hours, 0 to 24, or null when there is no clock.
     */
    function renderOnTrailCard(track, utcOffsetSeconds, sunriseMin, sunsetMin) {
        const card = $('ontrail-card');

        // one bar = that day, midnight to midnight
        // sunrise/sunset arrive already reduced to minutes past local midnight.
        // IN AN ALASKAN JUNE THE SUN SETS AFTER MIDNIGHT — Savage Alpine's is
        // stamped 00:21 the following day, which reduces to 21 and would draw a
        // ribbon whose night begins before its dawn. On such a day the light
        // simply does not run out, so the band runs to the end of the bar.
        if (sunsetMin <= sunriseMin) sunsetMin = 1440;
        const pct = m => (m / 1440) * 100;
        $('ontrail-ribbon').style.background = `linear-gradient(90deg,
            #2c3e50 0%, #2c3e50 ${pct(sunriseMin) - 1.5}%,
            #f2e3bb ${pct(sunriseMin) + 1.5}%, #f2e3bb ${pct(sunsetMin) - 1.5}%,
            #2c3e50 ${pct(sunsetMin) + 1.5}%, #2c3e50 100%)`;

        // A day with no usable clock says so, rather than leaving the ledger
        // with a silent gap where its last entry should be. Forty-four tracks
        // are AllTrails route downloads that never carried timestamps, and a
        // handful more had a clock that described a pace nobody walks.
        const withoutClock = () => {
            card.classList.add('no-clock');
            $('ontrail-times').innerHTML = '&mdash;';
            $('ontrail-duration').textContent = 'This track carries no clock';
            return null;
        };
        if (!track || !track.startTime || !track.endTime) return withoutClock();

        const durationMs = track.endTime - track.startTime;
        // A record longer than a waking day means a malformed track — stand
        // down. NaN is checked explicitly: an unparseable date is still a
        // truthy Date object, and every comparison against NaN is false, so
        // it would otherwise sail through and print "NaNh NaNm".
        if (isNaN(durationMs) || durationMs <= 0 || durationMs > 16 * 3600 * 1000) return withoutClock();

        // GPX clocks are UTC. Shifting by the trail's offset (already fetched
        // with the weather) and reading with getUTC* yields the trail's wall
        // clock — correct whether the hike was in California or Virginia.
        const toWall = d => new Date(d.getTime() + utcOffsetSeconds * 1000);
        const wallStart = toWall(track.startTime);
        const wallEnd = toWall(track.endTime);
        const fmtTime = (d) => {
            const h12 = d.getUTCHours() % 12 || 12;
            return `${h12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${d.getUTCHours() >= 12 ? 'PM' : 'AM'}`;
        };
        $('ontrail-times').innerHTML =
            `${fmtTime(wallStart)}<span class="ontrail-arrow">&rarr;</span>${fmtTime(wallEnd)}`;

        let hrs = Math.floor(durationMs / 3600000);
        let mins = Math.round((durationMs % 3600000) / 60000);
        if (mins === 60) { hrs++; mins = 0; }
        $('ontrail-duration').textContent =
            hrs > 0 ? `${hrs}h ${mins}m on the trail` : `${mins} minutes on the trail`;

        const minuteOfDay = d => d.getUTCHours() * 60 + d.getUTCMinutes();
        const on = minuteOfDay(wallStart), off = minuteOfDay(wallEnd);
        const band = $('ontrail-band');
        band.style.left = `${pct(on)}%`;
        band.style.width = `${Math.max(pct(off) - pct(on), 0.8)}%`;
        card.classList.remove('no-clock');
        return [on / 60, off / 60];
    }

    /* ===================== the fire memorial ===================== */
    /**
     * A muted notice on trails that burned after Danny walked them. The GPX and
     * photos on those pages are historical documents now, and the banner says so
     * in one quiet sentence. The gap is computed per hike ("six weeks" for
     * Temescal, "eight months" for Sunset Peak) — that's why the wording lands.
     */
    function renderFireMemorial(hike) {
        const banner = $('fire-memorial');
        if (!hike.fire_memorial) { banner.style.display = 'none'; return; }

        // Both dates are date-only strings: parse as UTC per Atlas convention
        const fireDate = new Date(`${hike.fire_memorial.date}T00:00:00Z`);
        const hikeDate = new Date(`${hike.date_completed}T00:00:00Z`);
        const gap = fireGapText(fireDate - hikeDate);
        const monthYear = fireDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

        // A thin, single-weight line-drawn ember — vector, crisp at any size
        const flameOuter = 'M12 1.5 C 9.2 8, 5.2 11.4, 5.2 18.4 a 6.8 6.8 0 0 0 13.6 0 C 18.8 12.6, 15.2 10.6, 14.2 5.6 C 13.3 8.6, 12.4 8.8, 12 1.5 Z';
        const flameInner = 'M12 13 C 10.6 15.6, 9.3 16.8, 9.3 19.6 a 2.7 2.7 0 0 0 5.4 0 C 14.7 16.9, 13.2 16, 12.7 14 C 12.4 15, 12 15, 12 13 Z';

        banner.innerHTML =
            `<span class="fire-memorial-mark">` +
                `<svg width="19" height="27" viewBox="0 0 24 26" fill="none" stroke="#a8552e" ` +
                `stroke-width="1.3" stroke-linejoin="round" aria-hidden="true">` +
                `<path d="${flameOuter}"/><path d="${flameInner}" stroke-width="1.1" opacity="0.7"/></svg>` +
            `</span>` +
            `<p class="fire-memorial-eyebrow">From Before</p>` +
            `<p class="fire-memorial-line">This trail burned in the <strong>${hike.fire_memorial.fire}</strong> ` +
            `of ${monthYear}, <strong>${gap}</strong> after this hike. While the land will regrow, ` +
            `this log preserves it as it once stood.</p>`;
        banner.style.display = 'block';
    }

    /** Spells the hike-to-fire gap in plain words: "six weeks", "fourteen months". */
    function fireGapText(ms) {
        const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight',
            'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
            'seventeen', 'eighteen', 'nineteen', 'twenty', 'twenty-one', 'twenty-two', 'twenty-three'];
        const spell = n => WORDS[n] || String(n);
        const days = Math.round(ms / 86400000);
        if (days < 70) {
            const weeks = Math.max(1, Math.round(days / 7));
            return weeks === 1 ? 'one week' : `${spell(weeks)} weeks`;
        }
        const months = Math.round(days / 30.44);
        if (months === 12) return 'a year';
        if (months < 24) return `${spell(months)} months`;
        return `${spell(Math.round(months / 12))} years`;
    }

    /* ===================== small helpers ===================== */

    /**
     * Companion names become Trail Crew links. Every companion has a Service
     * Record now (July 2026), so every name leads to the same place — before
     * the Muster Roll rebuild, only the core crew had a page and everyone
     * else was dropped at the register's front door, which meant a visitor
     * could not tell which names were worth clicking.
     */
    function linkifyCrewNames(names) {
        return names.map(name =>
            `<a class="crew-name-link" href="crew-member.html?name=${encodeURIComponent(name)}">${name}</a>`
        ).join(', ');
    }

    /**
     * "Bigtooth maple (Acer grandidentatum) — fact" as an engraved specimen slip.
     *
     * The separator can't be trusted: 128 records use an em dash and 76 run the
     * fact straight on from the parenthetical. So the split keys off the Latin
     * name in brackets, and this page prints the dash itself — every slip reads
     * the same however its record was written.
     */
    function renderSlip(el, kicker, text) {
        if (!text) { el.style.display = 'none'; el.innerHTML = ''; return; }
        const head = `<div class="k">${kicker}</div>`;
        const named = text.match(/^\s*(.+?)\s*\(([^)]+)\)\s*(?:[—–-]\s*)?([\s\S]*)$/);
        if (named) {
            const fact = named[3].trim();
            el.innerHTML = head + `<b>${named[1]}</b> <span class="latin">(${named[2]})</span>` +
                (fact ? ` — ${formatHikeText(fact)}` : '');
        } else {
            const cut = text.indexOf(' — ');
            el.innerHTML = head + (cut > 0
                ? `<b>${text.slice(0, cut)}</b> — ${formatHikeText(text.slice(cut + 3))}`
                : formatHikeText(text));
        }
        el.style.display = 'block';
    }

    /**
     * Pulls a line back onto one row when it is only just too long.
     *
     * Letter-spaced display caps are mostly air, so tightening the tracking
     * usually buys back the one word that spilled; body lines give up a little
     * size instead. Each list is tried in order and the first setting that fits
     * wins. If even the tightest step can't hold it — a genuinely long park
     * name — the line goes back to its original setting and wraps, because two
     * honest rows beat one squashed one.
     */
    function fitOneLine(el, steps) {
        if (!el || !el.textContent.trim()) return;
        el.style.whiteSpace = 'nowrap';
        for (const step of steps) {
            Object.assign(el.style, step);
            if (!el.clientWidth) return;                    // not laid out yet
            if (el.scrollWidth <= el.clientWidth) return;   // fits
        }
        Object.assign(el.style, steps[0]);
        el.style.whiteSpace = 'normal';
    }

    /** The title block's three lines, each with its own room to give. */
    function fitCollar() {
        fitOneLine($('c-kicker'), [
            { fontSize: '11px', letterSpacing: '0.2em' }, { letterSpacing: '0.17em' },
            { letterSpacing: '0.14em' }, { letterSpacing: '0.1em' },
            { letterSpacing: '0.06em' }, { fontSize: '10px', letterSpacing: '0.06em' }
        ]);
        fitOneLine($('c-sub'), [
            { fontSize: '14px' }, { fontSize: '13.4px' },
            { fontSize: '12.9px' }, { fontSize: '12.4px' }, { fontSize: '12px' },
            { fontSize: '11.5px' }
        ]);
        fitOneLine($('c-trip'), [
            { fontSize: '13.5px' }, { fontSize: '13px' }, { fontSize: '12.5px' }
        ]);
    }

    /** Degrees-minutes-seconds for the sheet's corner coordinates. */
    function dms(v, isLat) {
        const hemi = isLat ? (v >= 0 ? 'N' : 'S') : (v >= 0 ? 'E' : 'W');
        // round to whole seconds FIRST, then split — rounding each part on its
        // own prints impossibilities like 118°10′60″ instead of 118°11′00″
        const total = Math.round(Math.abs(v) * 3600);
        const d = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        return `${d}°${String(m).padStart(2, '0')}′${String(s).padStart(2, '0')}″ ${hemi}`;
    }

    /* ===================== the sheet's map ===================== */

    /**
     * Frames both glasses on the route. Called on first render, on window
     * resize, and after the full-sheet toggle — the map is locked, so this is
     * the only thing that ever moves it.
     */
    function frameMaps() {
        if (!mapTopo || !mapSat) return;

        // The rail is furniture, like the sheet's edge, and the trail must
        // clear it at either extreme: the knob is a 32px disc centred on the
        // rail, and the rail travels to 2% of the stage. Without this the
        // brass circle sits on top of the track on wide routes.
        const stageW = $('stage').clientWidth || 0;
        const padX = Math.round(stageW * RAIL_TRAVEL_MIN) + KNOB_RADIUS + 14;

        [mapTopo, mapSat].forEach(m => {
            m.invalidateSize({ animate: false });
            if (routeBounds) m.fitBounds(routeBounds, { padding: [Math.max(26, padX), 26], animate: false });
        });
        paintCorners();
        paintScaleBar();
    }

    /**
     * Redraws the profile at the acetate's current width. The chart maps one
     * viewBox unit to one pixel, so it has to be rebuilt whenever that width
     * changes — otherwise entering full-sheet would stretch it.
     */
    function drawAcetate() {
        const chart = $('shape-chart'), kept = land?.up ? land.along : null;
        if (!currentTrack || !chart.clientWidth) return;
        chart.__atlasShapeClear?.();
        AtlasShape.render(chart, currentTrack, {
            plotHeight: ACETATE_PLOT_PX,
            // the profile is drawn in this year's ink, on film
            palette: { line: currentInk, fill: currentInk, label: '#43597a', grid: 'rgba(90,110,140,0.18)', tick: 'rgba(90,110,140,0.35)' },
            onScrub: (sample) => {
                walkers.forEach(w => {
                    w.setLatLng([sample.lat, sample.lon]);
                    w.setStyle({ opacity: 1, fillOpacity: 1 });
                });
                land?.walkTo(sample.mi / currentTrack.totalMiles);
            },
            onLeave: () => {
                walkers.forEach(w => w.setStyle({ opacity: 0, fillOpacity: 0 }));
                land?.walkTo(null);
            },
            // standing, the hour stays where it was left, and so do the marks that say so
            stays: () => !!land?.up && land.along !== null
        });
        chart.__atlasShapeInk(inked);
        if (kept !== null) {
            chart.__atlasShapeMark(kept);
            land.walkTo(kept);
        }
    }

    function relayout() {
        fitCollar();
        frameMaps();
        drawAcetate();
        opening?.refit();
    }
    window.addEventListener('resize', relayout);

    function paintCorners() {
        if (!mapTopo || !mapTopo._loaded) return;
        const b = mapTopo.getBounds();
        $('cnw').textContent = `${dms(b.getNorth(), true)}  ${dms(b.getWest(), false)}`;
        $('cne').textContent = `${dms(b.getNorth(), true)}  ${dms(b.getEast(), false)}`;
        $('csw').textContent = `${dms(b.getSouth(), true)}  ${dms(b.getWest(), false)}`;
        $('cse').textContent = `${dms(b.getSouth(), true)}  ${dms(b.getEast(), false)}`;
    }

    /** A real scale bar: pick a round distance, then size the bar to match it. */
    function paintScaleBar() {
        if (!mapTopo || !mapTopo._loaded) return;
        const size = mapTopo.getSize();
        if (!size.x) return;
        const midY = size.y / 2;
        const west = mapTopo.containerPointToLatLng([0, midY]);
        const east = mapTopo.containerPointToLatLng([size.x, midY]);
        const milesPerPx = (west.distanceTo(east) / 1609.34) / size.x;

        const NICE = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 25, 50];
        const target = milesPerPx * 112;                       // aim for ~112px
        const nice = NICE.reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a);
        const bar = document.querySelector('.scale-bar .bar');
        bar.style.width = `${Math.round(nice / milesPerPx)}px`;
        // standing, near is bigger than far and no bar can be true: land.js has this line then
        if (!land?.up) $('scale-t').textContent = `0 — ${nice < 1 ? nice : nice.toLocaleString()} MI`;
    }

    /* ----- the brass rail ----- */
    // Every hike opens on the whole survey, and the aerial is what STANDING reveals at the
    // end (Danny, December 2026: half and half looked odd, above all as it turned to sand).
    const RAIL_ENDS = { topo: 100 - RAIL_TRAVEL_MIN * 100, aerial: RAIL_TRAVEL_MIN * 100 };
    let railX = RAIL_ENDS.topo;   // percent from the left; >50 favours the survey
    /** How much of the window is survey, 0 to 1. The rail stops short of the edge so that it can be taken hold of, and over its last stretch the map runs on ahead of it, so at the end not a strip of the other is left. */
    function railShare() {
        const near = Math.min(railX, 100 - railX), run = 10, least = RAIL_ENDS.aerial;
        const left = near >= run ? near : Math.max(0, near - least) * run / (run - least);
        return (railX > 50 ? 100 - left : left) / 100;
    }
    let railOwned = false;   // true once a visitor has moved it: nothing else may then, until the next press on STANDING
    function applyRail() {
        const split = $('split');
        const topoWrap = $('topo-wrap');
        split.style.left = `${railX}%`;
        topoWrap.style.clipPath = `inset(0 ${100 - railShare() * 100}% 0 0)`;
        $('lab-l').style.left = `${railX / 2}%`;
        $('lab-r').style.left = `${(100 + railX) / 2}%`;
        // standing, a side that fills the window needs no name, and the rock's is written there;
        // and nothing pops up in the middle of the finale
        const oneSided = land?.up && (land.unveiling || railX <= 20 || railX >= 80);
        $('lab-l').style.opacity = railX > 20 && !oneSided ? 1 : 0;
        $('lab-r').style.opacity = railX < 80 && !oneSided ? 1 : 0;
        $('tab-topo').classList.toggle('on', railX >= 50);
        $('tab-aerial').classList.toggle('on', railX < 50);
        land?.railMoved();
    }
    function sweepRail(to) {
        const split = $('split');
        const topoWrap = $('topo-wrap');
        split.classList.add('snap');
        topoWrap.classList.add('snap');
        railX = to;
        applyRail();
        setTimeout(() => { split.classList.remove('snap'); topoWrap.classList.remove('snap'); }, 760);
    }
    // While the land is up it sweeps the rail itself, in step with its own picture
    const pullTab = to => {
        railOwned = true;
        opening?.hasten();
        if (land?.covers) land.sweepTo(to); else sweepRail(to);
    };
    $('tab-topo').addEventListener('click', () => pullTab(RAIL_ENDS.topo));
    $('tab-aerial').addEventListener('click', () => pullTab(RAIL_ENDS.aerial));
    $('split').addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const split = $('split');
        split.setPointerCapture(e.pointerId);
        split.classList.remove('snap');
        $('topo-wrap').classList.remove('snap');
        railOwned = true;
        opening?.hasten();
        const move = (ev) => {
            const r = $('stage').getBoundingClientRect();
            const from = railX;
            railX = Math.min(RAIL_ENDS.topo, Math.max(RAIL_ENDS.aerial, ((ev.clientX - r.left) / r.width) * 100));
            land?.railPulled(railX - from);
            applyRail();
        };
        const up = () => { split.removeEventListener('pointermove', move); split.removeEventListener('pointerup', up); };
        split.addEventListener('pointermove', move);
        split.addEventListener('pointerup', up);
    });

    /* ----- FLAT and STANDING ----- */
    // The tabs are on the page from the first moment, though the land behind them
    // takes a few seconds to make ready (Danny asked why he had to wait for them,
    // December 2026). Pressed before then, the land's work goes to the front of the
    // queue, the tab breathes, and it rises as soon as it can. Should it turn out
    // that it cannot, the tabs go, and nothing is said.
    // On a hike's first standing there is better to look at: its photo goes up straight
    // away and waits in the window (land-photo.js).
    const standTab = $('tab-standing');
    let waiting = false;     // a press that came early
    let eager = false;       // the pointer is on STANDING: the land may as well start
    function showPose(up) {
        [[$('tab-flat'), !up], [standTab, up]].forEach(([tab, on]) => {
            tab.classList.toggle('on', on);
            tab.setAttribute('aria-pressed', on);
        });
        standTab.classList.remove('nudge');
        applyRail();             // the names of the two sides go by which way it lies
    }
    function pose(up) {
        // Every standing ends with the rail uncovering the aerial, unless it is taken hold of after the press
        if (up && !(land ? land.up : waiting)) railOwned = false;
        if (land) { land.stand(up); return; }
        if (up === waiting) return;
        const sand = !!opening?.due;
        waiting = up;
        showPose(up);
        if (sand) { if (up) opening.lift(); else opening.callOff(); }
        standTab.classList.toggle('waiting', up && !(sand && opening.hasPhoto));
        if (up) early?.();
    }
    $('tab-flat').addEventListener('click', () => pose(false));
    standTab.addEventListener('click', () => pose(true));
    standTab.addEventListener('pointerenter', () => { eager = true; early?.(); });
    /** The tabs for a hike that can stand, all of them flat again; none for one that cannot. */
    function seatPose(canStand) {
        if (waiting) pose(false);
        showPose(false);
        eager = false;
        $('pose-tabs').hidden = !canStand;
        standTab.querySelector('path').removeAttribute('d');
    }

    /** Can this computer draw the land at all? Asked once, and only on a page that has one. */
    let draws = null;
    function canDraw() {
        if (draws === null) {
            const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
            draws = !!gl;
            gl?.getExtension('WEBGL_lose_context')?.loseContext();
        }
        return draws;
    }

    let behindSheet = [];   // what the full sheet has switched off
    /** One of the two layouts to the other, at once and in full. */
    function layFullSheet() {
        const full = document.body.classList.toggle('sheet-full');

        // the tab-pulls join the collar's row, and go back to the sheet's edge
        // after. Moving an element drops its focus, so hand that back.
        const tabs = [$('pose-tabs'), $('tabs')];
        const held = tabs.some(t => t.contains(document.activeElement)) ? document.activeElement : null;
        (full ? document.querySelector('.ct-right') : $('sheet')).prepend(...tabs);
        held?.focus({ preventScroll: true });

        // Everything the sheet covers is switched off, or the Tab key wanders
        // through links nobody can see. Exactly those are switched on again.
        behindSheet.forEach(el => { el.inert = false; });
        behindSheet = [];
        if (full) {
            for (let el = $('sheet'); el !== document.body; el = el.parentElement) {
                behindSheet.push(...[...el.parentElement.children].filter(s => s !== el && !s.inert));
            }
            behindSheet.forEach(el => { el.inert = true; });
        }
        relayout();
        land?.fit();
    }

    /**
     * The sheet grows to fill the table and shrinks back (Danny, December 2026: it
     * used to click in and out). The browser does the moving: it takes a picture of
     * each part before and after (named in hike.css) and slides one into the other,
     * so nothing is laid out sixty times a second. A browser that cannot, or a
     * reader who wants no motion, gets the plain change.
     */
    let turning = null;
    const mapsDrawn = () => Promise.all([mapTopo, mapSat].map(map => new Promise(resolve => {
        const loading = [];
        map?.eachLayer(layer => { if (layer.isLoading?.()) loading.push(layer); });
        if (!loading.length) resolve(); else loading.forEach(layer => layer.once('load', resolve));
    })));
    function toggleFullSheet() {
        if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { layFullSheet(); return; }
        document.body.classList.add('sheet-turning');
        land?.hush(true);
        const mine = turning = document.startViewTransition(async () => {
            layFullSheet();
            // the new size may want other map tiles: a third of a second for them, no more
            if (!land?.covers) await Promise.race([mapsDrawn(), pause(330)]);
        });
        const over = () => {
            if (turning !== mine) return;       // pressed again on the way: that one will see to it
            document.body.classList.remove('sheet-turning');
            land?.hush(false);
        };
        mine.finished.then(over, over);
    }
    $('full-btn').addEventListener('click', toggleFullSheet);

    /**
     * The tiles the full table will want, asked for as the pointer comes to its
     * button, so that they are here by the press. The size is a good guess: the
     * sheet keeps all it has round the map and gives the map the rest.
     */
    let warmed = '';
    function warmFullSheet() {
        if (!mapTopo?._loaded || !routeBounds || land?.covers || document.body.classList.contains('sheet-full')) return;
        const w = innerWidth - 70, h = innerHeight - 28 - ($('sheet').clientHeight - $('stage').offsetHeight), key = `${currentInk}${w}x${h}`;
        if (h < 180 || warmed === key) return;
        warmed = key;
        const a = mapTopo.project(routeBounds.getNorthWest(), 0), b = mapTopo.project(routeBounds.getSouthEast(), 0);
        const room = 2 * Math.max(26, w * RAIL_TRAVEL_MIN + KNOB_RADIUS + 14);
        const zoom = Math.log2(Math.min((w - room) / Math.max(1e-9, b.x - a.x), (h - 52) / Math.max(1e-9, b.y - a.y)));
        const z = Math.min(19, Math.round(zoom)), dots = 2 ** z, half = [w, h].map(c => c / 2 * 2 ** (z - zoom));
        const [x, y] = [(a.x + b.x) / 2 * dots, (a.y + b.y) / 2 * dots];
        [mapTopo, mapSat].forEach(map => map.eachLayer(layer => {
            if (!layer.getTileUrl || !layer._url) return;
            for (let i = Math.floor((x - half[0]) / 256); i <= Math.floor((x + half[0]) / 256); i++) {
                for (let j = Math.floor((y - half[1]) / 256); j <= Math.floor((y + half[1]) / 256); j++) {
                    const image = new Image();
                    if (layer.options.crossOrigin !== false) image.crossOrigin = layer.options.crossOrigin;
                    image.src = L.Util.template(layer._url, { s: layer._getSubdomain({ x: i, y: j }), x: i, y: j, z });
                }
            }
        }));
    }
    ['pointerenter', 'focus'].forEach(type => $('full-btn').addEventListener(type, warmFullSheet));

    /* ===================== the main render ===================== */

    function displayHike(hike, hikes) {
        const year = String(hikeYear(hike));
        const ink = ATLAS_CONFIG.COLOR_MAP[year] || ATLAS_CONFIG.DEFAULT_COLOR;
        const sheetNo = hike.trail_id.replace('tta_', '');
        const isVp = isViewpoint(hike);

        document.title = `${hike.trail_name} - The Trailprint Atlas`;

        /* ----- the collar ----- */
        $('c-kicker').textContent =
            `THE TRAILPRINT ATLAS · SHEET NO. ${sheetNo} · ${hike.hike_type.toUpperCase()}`;
        $('c-title').textContent = hike.trail_name;
        $('c-sub').textContent =
            `${hike.location} — ${hike.region} · ${isVp ? 'Visited' : 'Hiked'} ${formatHikeDate(hike.date_completed)}`;

        /* The collar NAMES the chapter; the chapter door beside it is what
           crosses to it. They used to be one clickable line, which meant two
           routes to the same page sitting inches apart — the door is the
           crossing everywhere else in the Atlas, so it is the crossing here. */
        const tripLine = $('c-trip');
        const chapterDoor = $('chapter-door');
        if (hike.trip_tag) {
            tripLine.textContent = `Part of the ${tripName(hike.trip_tag)}`;
            chapterDoor.href = `trip.html?tag=${encodeURIComponent(hike.trip_tag)}`;
            chapterDoor.title = `Back to the chapter — the whole ${tripName(hike.trip_tag)}, end to end`;
            chapterDoor.hidden = false;
        } else {
            tripLine.textContent = '';
            chapterDoor.hidden = true;
        }

        const seal = $('seal');
        seal.innerHTML = atlasStampSvg(hike.hike_type);
        seal.title = hike.hike_type;
        seal.style.color = ink;
        wireLandDoor(hike);
        wireFilmDoor(hike);
        seatSlides(isVp);   // before the maps are made, so they measure the right width

        // The vitals band. Viewpoints are not hikes: a scenic stop has no
        // distance worth featuring, and "0 MILES · 0 FT GAIN" says nothing
        // true — those sheets carry the note in the lower collar instead.
        const vitals = [];
        if (!(isVp && !hike.miles)) {
            vitals.push({ v: hike.miles, l: 'Miles' });
            vitals.push({ v: hike.elevation_gain.toLocaleString(), l: 'Feet climbed' });
        }
        if (hike.summit_trail && hike.summit_elevation) {
            // Named for the mountain when there is one — "Mount Waterman" says
            // more than "Summit", and feet is unambiguous beside Gain (ft). An
            // unnamed high point says so plainly rather than borrowing the
            // trail's name and passing it off as a peak.
            vitals.push({ v: hike.summit_elevation.toLocaleString(), l: summitLabel(hike) });
        }
        if (!(isVp && !hike.miles)) vitals.push({ v: hike.difficulty, l: 'Grade' });

        const vitalsEl = $('vitals');
        vitalsEl.innerHTML = vitals
            .map(c => `<div class="vital"><div class="v">${c.v}</div><div class="l">${c.l}</div></div>`)
            .join('');
        vitalsEl.style.display = vitals.length ? '' : 'none';

        // The lower collar keeps what a map's lower margin actually carries:
        // where this sheet came from, not its headline numbers.
        const party = (hike.hiked_with && hike.hiked_with.length)
            ? linkifyCrewNames(hike.hiked_with)
            : 'Solo';
        // Nothing here that the title block already says: the only sheets that
        // need a headline down here are the ones with no numbers to feature.
        const l1 = $('legend-1');
        l1.textContent = isVp && !hike.miles ? 'A SCENIC VIEWPOINT' : '';
        l1.style.display = l1.textContent ? '' : 'none';
        $('legend-2').innerHTML =
            `${hike.primary_geography} · Party: ${party} · surveyed in the ${year} ink`;

        renderFireMemorial(hike);

        /* ----- the two glasses ----- */
        land?.close();
        land = null;
        opening?.callOff();
        opening = null;
        inked = 1;
        $('shape-chart').classList.remove('cleared', 'writing');
        if (mapTopo) { mapTopo.remove(); mapTopo = null; }
        if (mapSat) { mapSat.remove(); mapSat = null; }
        walkers = [];
        routeBounds = null;
        // drop the previous hike's profile, or a resize would redraw it here
        currentTrack = null;
        currentInk = ink;

        // Locked, by design: this page displays a route, it doesn't roam.
        const LOCKED = {
            attributionControl: false, zoomControl: false, dragging: false, touchZoom: false,
            doubleClickZoom: false, scrollWheelZoom: false, boxZoom: false, keyboard: false,
            tap: false, zoomSnap: 0, inertia: false
        };
        mapTopo = L.map('map-topo', LOCKED);
        mapSat = L.map('map-sat', LOCKED);
        const canStand = hasLand(hike) && canDraw();
        seatPose(canStand);
        const sheets = [
            printSheet(mapTopo, 'World_Topo_Map', 'Tiles &copy; Esri — Esri, DeLorme, NAVTEQ, TomTom, USGS, NPS', canStand),
            printSheet(mapSat, 'World_Imagery', 'Tiles &copy; Esri — Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP', canStand)
        ];

        // Leaflet refuses to add layers (or report bounds) to a map that has
        // never been positioned, so a hike with no track gets a view straight
        // away. A hike WITH one waits: drawRoute frames the maps before it adds
        // anything, and markTrailhead does if the track fails. Placing them
        // early downloaded a whole set of tiles only to throw it away.
        if (!hike.gpx_file) [mapTopo, mapSat].forEach(m => m.setView([hike.latitude, hike.longitude], 14, { animate: false }));

        applyRail();

        /* ----- the route, drawn on both glasses ----- */
        const shapeChart = $('shape-chart');
        const acetate = $('acetate');
        shapeChart.innerHTML = '';
        let trackPromise = Promise.resolve(null);

        if (hike.gpx_file) {
            acetate.style.display = '';
            const mapsForThisRender = mapTopo;
            trackPromise = fetchRecord(`data/tracks/${hike.trail_id}.json`)
                .then(file => {
                    // The visitor may have jumped to another hike mid-fetch;
                    // that map is gone, so quietly stand down.
                    if (mapsForThisRender === mapTopo) drawRoute(file, hike, ink);
                    return file;
                })
                .catch(err => {
                    console.error('Could not load the track:', err);
                    acetate.style.display = 'none';
                    if (mapsForThisRender === mapTopo && hike.latitude && hike.longitude) markTrailhead(hike, ink);
                    return null;
                });
        } else {
            // Viewpoints and tracks we never had: a stamp on the spot, no acetate
            acetate.style.display = 'none';
            markTrailhead(hike, ink);
        }

        /* ----- the slides ----- */
        buildSlides(hike);
        if (canStand && turnsToSand(hike)) opening = LandPhoto.opening({
            id: hike.trail_id, photo: hike.images?.length ? cloudinaryUrl(hike.images[0], PHOTO_FULL) : null,
            slide: hike.images?.length ? document.querySelector('.slide[data-i="0"]') : null,
            strip: $('slide-strip'), tab: standTab, stage: $('stage'), table: $('light-table')
        });

        /* ----- the paperwork ----- */
        const notes = $('description-content-container');
        notes.innerHTML = hike.description
            ? `<p>${formatHikeText(hike.description)}</p>`
            : `<p>The field notes for this sheet are still being written.</p>`;
        if (hike.notes) {
            notes.insertAdjacentHTML('beforeend',
                `<div class="journal-entry"><p>${formatHikeText(hike.notes)}</p></div>`);
        }

        const links = $('external-links-container');
        links.innerHTML = '';
        if (hike.all_trails_url) {
            links.insertAdjacentHTML('beforeend',
                `<a href="${hike.all_trails_url}" target="_blank" rel="noopener noreferrer">View on AllTrails &#8599;</a>`);
        }
        if (hike.official_trail_url) {
            links.insertAdjacentHTML('beforeend',
                `<a href="${hike.official_trail_url}" target="_blank" rel="noopener noreferrer">Official trail site &#8599;</a>`);
        }

        renderSlip($('flora-annotation'), 'Flora · pressed specimen', hike.flora);
        renderSlip($('fauna-annotation'), 'Fauna · field sighting', hike.fauna);

        renderLogbook(hike, hikes);
        const dayPromise = renderAlmanac(hike, trackPromise);
        if (canStand) raiseLand(hike, ink, sheets, trackPromise, dayPromise);

        // everything is in its place: show the desk whole (hike.css hides it till now)
        $('light-table').classList.add('ready');

        // First framing happens once the containers have their real size
        requestAnimationFrame(() => {
            fitCollar();
            frameMaps();
            // On a slow line the title block is first measured in the browser's
            // stand-in letters, which are wider, and a line that fits could be
            // left on two rows. Measure once more when the real ones are here.
            document.fonts.ready.then(fitCollar);
        });
    }

    /* ----- the standing land ----- */

    /**
     * May this hike's map stand up? Only when data/lands.json says that its land was made from
     * today's recording and passed the check (tools/build-lands.py). Everything else opens as
     * the flat page, and never shows a tab it would have to take away again: a new hike whose
     * land is still owed, one whose land failed, a viewpoint, a country with no recipe yet.
     */
    const hasLand = hike => !!lands[hike.trail_id];
    const turnsToSand = ({ trail_id }) => ATLAS_CONFIG.SAND_HIKES === 'all' || ATLAS_CONFIG.SAND_HIKES.includes(trail_id);

    /**
     * One flat map's tiles. The land lies down into this very map, so where a land
     * can stand its tiles are kept hold of as they arrive, and asked for with
     * crossOrigin, without which a browser will not let a picture be copied.
     */
    function printSheet(map, name, attribution, forLand) {
        const url = esriTileUrl(name), tiles = new Map();
        const layer = L.tileLayer(url, {
            subdomains: ATLAS_CONFIG.ESRI_HOSTS, maxZoom: 19, attribution, crossOrigin: forLand ? '' : false
        });
        if (forLand) {
            layer.on('tileload', e => tiles.set(e.tile, e.coords));
            layer.on('tileunload', e => tiles.delete(e.tile));
            // Should that ever be what stops a tile, the map comes first: ask again
            // without it, and this hike stays flat.
            layer.on('tileerror', () => {
                if (tiles.size || layer.options.crossOrigin === false) return;
                layer.options.crossOrigin = false;
                layer.redraw();
            });
        }
        return { map, layer: layer.addTo(map), tiles, url };
    }

    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

    /** Waits until all a visitor came for is on the page: both maps, and every slide in sight. Twenty seconds is long enough. */
    async function settled(sheets) {
        for (let i = 0; i < 80; i++) {
            await pause(250);
            if (sheets.every(s => s.tiles.size && !s.layer.isLoading()) &&
                !document.querySelector('.slide.in-view:not(.loaded)')) return;
        }
    }

    /** The land's own scripts, from the template at the foot of the page. */
    let landScripts = null;
    const landTags = [...$('land-scripts').content.querySelectorAll('script')];
    const loadLandScripts = () => landScripts ||= Promise.all(landTags.filter(tag => !('worker' in tag.dataset)).map(tag =>
        new Promise((resolve, reject) => {
            const script = document.createElement('script');
            Object.assign(script, { async: false, onload: resolve, onerror: () => reject(new Error(`${tag.getAttribute('src')} did not load`)) });
            script.src = tag.getAttribute('src');
            document.head.append(script);
        })));

    /**
     * Gets the ground under this trail ready to stand up, behind a page that is
     * already whole. If anything at all goes wrong the tabs go, and the page is the
     * flat one it always was.
     */
    async function raiseLand(hike, ink, sheets, trackPromise, dayPromise, again = true) {
        const wanted = () => mapTopo === sheets[0].map;
        const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const pressed = new Promise(resolve => { early = resolve; if (waiting || eager) resolve(); });
        // the trail is still drawing itself in (see drawRoute), and nothing heavy may trip it
        const inkDry = trackPromise.then(() => again && !calm && pause(2800));
        const sand = again && opening?.due ? opening : null;
        const orPressed = promise => Promise.race([promise, pressed]);
        trackPromise.then(track => { if (track && wanted()) drawClimb(track, ink); });
        try {
            const [track, times] = await Promise.all([trackPromise, dayPromise, orPressed(settled(sheets))]);
            if (!wanted()) return;
            if (!track || !times || sheets.some(s => s.layer.options.crossOrigin === false)) throw new Error('something it needs is missing');
            const [, skies] = await Promise.all([loadLandScripts(), orElse(fetchRecord('data/skies.json'), {})]);
            const raised = await AtlasLand.open({
                hike, track, ink, times, sheets, wanted, inkDry: orPressed(inkDry),
                opening: sand, traced: inkDry,
                inkClimb: share => {
                    const chart = $('shape-chart');
                    chart.classList.toggle('cleared', share === null);
                    chart.classList.toggle('writing', !(share >= 1));      // nothing there to walk along yet
                    inked = share ?? 0;
                    if (share !== null) chart.__atlasShapeInk?.(share);
                },
                hurry: () => waiting || eager,
                pose: showPose,
                letGo: () => $('shape-chart').__atlasShapeClear?.(),
                sky: skies[hike.trail_id] || null,
                worker: landTags.find(tag => 'worker' in tag.dataset).getAttribute('src'),
                scale: paintScaleBar,
                rail: {
                    at: () => railX,
                    share: railShare,
                    ends: RAIL_ENDS,
                    owned: () => railOwned,
                    sweep: sweepRail,
                    set: to => {
                        $('split').classList.remove('snap');
                        $('topo-wrap').classList.remove('snap');
                        railX = to;
                        applyRail();
                    }
                },
                // a laptop can take the graphics chip away, after a long sleep for one: try once more
                lost: () => {
                    land = null;
                    opening?.callOff();
                    opening = null;
                    applyRail();
                    if (again) setTimeout(() => wanted() && raiseLand(hike, ink, sheets, trackPromise, dayPromise, false), 4000);
                    else $('pose-tabs').hidden = true;
                }
            });
            if (!wanted()) { raised.close(); return; }
            land = raised;
            const now = waiting;
            waiting = false;
            standTab.classList.remove('waiting');
            if (now) land.stand(true); else if (!calm) greet();
        } catch (error) {
            console.warn('The map stays flat:', error);
            if (wanted()) { opening?.callOff(); seatPose(false); }
        }
    }

    /** STANDING wears this hike's own climb, in its year's ink. */
    function drawClimb({ heights }, ink) {
        const low = Math.min(...heights), tall = Math.max(150, Math.max(...heights) - low);
        standTab.querySelector('path').setAttribute('d', 'M0 11' + Array.from({ length: 25 }, (_, k) => {
            const at = heights[Math.round(k / 24 * (heights.length - 1))];
            return `L${(k / 24 * 34).toFixed(1)} ${(10.4 - (at - low) / tall * 10).toFixed(1)}`;
        }).join('') + 'L34 11Z');
        standTab.style.setProperty('--ink', ink);
    }

    /** On the first hike of a visit the tab lifts once, as if somebody had touched it. */
    function greet() {
        try {
            if (sessionStorage.getItem('atlas-land-seen')) return;
            sessionStorage.setItem('atlas-land-seen', '1');
        } catch { return; /* a private window may refuse */ }
        setTimeout(() => { if (land && !land.up) standTab.classList.add('nudge'); }, 400);
    }
    standTab.addEventListener('animationend', event => { if (event.animationName === 'land-nudge') standTab.classList.remove('nudge'); });

    /**
     * Lets one stroke draw itself in, the way ink does on the map page: hidden
     * behind its own dash, then released `after` seconds in, over `seconds`.
     */
    function inkIn(path, length, after, seconds, easing) {
        path.style.strokeDasharray = length;
        path.style.strokeDashoffset = length;
        path.getBoundingClientRect();   // force layout so the transition runs
        path.style.transition = `stroke-dashoffset ${seconds}s ${easing} ${after}s`;
        path.style.strokeDashoffset = 0;
        setTimeout(() => {
            path.style.transition = 'none';
            path.style.strokeDasharray = 'none';
        }, (after + seconds) * 1000 + 300);
    }

    /**
     * Draws the hike's baked track file (tools/build-trails.py) on both glasses
     * and wires the acetate to it. The line comes in PIECES, one per unbroken
     * recording: joined up, a pause drew a ruler-straight stroke across ground
     * nobody walked.
     */
    function drawRoute(file, hike, ink) {
        const start = file.line[0][0];

        routeBounds = L.latLngBounds(file.line.flat());
        frameMaps();   // the extent is known now — frame it before the ink draws

        [mapTopo, mapSat].forEach(m => {
            // the ink draws itself in, one piece after another in the order they
            // were walked, unless the visitor has asked for less motion
            const strokes = file.line.map(piece =>
                L.polyline(piece, { color: ink, weight: 4, opacity: 0.96, interactive: false }).addTo(m).getElement());
            if (strokes.every(p => p && p.getTotalLength) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                const lengths = strokes.map(p => p.getTotalLength());
                const perPx = 2.4 / (lengths.reduce((a, b) => a + b, 0) || 1);
                let drawn = 0;
                strokes.forEach((p, i) => {
                    inkIn(p, lengths[i], drawn * perPx, lengths[i] * perPx, strokes.length > 1 ? 'linear' : 'ease');
                    drawn += lengths[i];
                });
            }

            // trailhead: a year-ink dot at the exact point, the type's stamp beside it
            L.circleMarker(start, {
                radius: 5, color: '#fffdf6', weight: 1.5, fillColor: ink, fillOpacity: 1, interactive: false
            }).addTo(m);
            L.marker(start, {
                interactive: false, keyboard: false,   // decoration, not a stop for the Tab key
                icon: L.divIcon({
                    className: '', iconSize: [24, 24], iconAnchor: [-8, 30],
                    html: `<span style="color:${ink};display:block;width:24px;height:24px">${atlasStampSvg(hike.hike_type)}</span>`
                })
            }).addTo(m);

            // waypoints (18 of the tracks carry them). Native titles, not popups:
            // the stage clips its overflow, and a popup would be cut off.
            file.waypoints.forEach(([lat, lon, name]) => {
                L.circleMarker([lat, lon], {
                    radius: 3.5, color: '#fffdf6', weight: 1.2,
                    fillColor: '#3d3a30', fillOpacity: 0.85
                }).addTo(m).bindTooltip(name || 'Waypoint', { direction: 'top' });
            });

            // the scrub marker the acetate walks along the trail
            const walker = L.circleMarker(start, {
                radius: 6.5, color: '#fff', weight: 2, fillColor: '#c0392b',
                fillOpacity: 0, opacity: 0, interactive: false, className: 'trail-walker'
            }).addTo(m);
            walkers.push(walker);
        });

        /* ----- the acetate ----- */
        const track = AtlasShape.fromTrack(file);
        if (!track) {
            $('acetate').style.display = 'none';
            return;
        }
        currentTrack = track;
        currentInk = ink;
        drawAcetate();
    }

    /** A viewpoint, or a hike whose track we never had: just the stamp on the spot. */
    function markTrailhead(hike, ink) {
        if (!hike.latitude || !hike.longitude) return;
        const at = [hike.latitude, hike.longitude];
        // a lone point has no extent to fit, so the fixed zoom stands
        routeBounds = null;
        [mapTopo, mapSat].forEach(m => {
            L.circleMarker(at, {
                radius: 5, color: '#fffdf6', weight: 1.5, fillColor: ink, fillOpacity: 1, interactive: false
            }).addTo(m);
            L.marker(at, {
                interactive: false, keyboard: false,
                icon: L.divIcon({
                    className: '', iconSize: [26, 26], iconAnchor: [-9, 32],
                    html: `<span style="color:${ink};display:block;width:26px;height:26px">${atlasStampSvg(hike.hike_type)}</span>`
                })
            }).addTo(m);
            m.setView(at, 15, { animate: false });
        });
        paintCorners();
        paintScaleBar();
    }

    /* ----- the slides + their lightbox ----- */
    /**
     * A viewpoint has no vitals and no acetate, so its sheet is short and the
     * lower half of a wide desk stood empty. Its photographs go there, large,
     * under a map that takes the width they left (Danny, December 2026). They
     * are moved in the document, not just painted there, so Tab follows the eye.
     */
    function seatSlides(below) {
        const desk = document.querySelector('.desk');
        desk.classList.toggle('slides-below', below);
        if (below) document.querySelector('.sheet-col').append($('slides-col'));
        else desk.prepend($('slides-col'));
    }

    let slideWatch = null;   // tells each mount whether it is in sight (hike.css pauses the rest)
    function buildSlides(hike) {
        slideWatch?.disconnect();
        const strip = $('slide-strip');
        strip.innerHTML = '';
        filmStrip.innerHTML = '';
        mediaItems = [];

        (hike.images || []).forEach(id => mediaItems.push({ type: 'photo', id }));
        (hike.videos || []).forEach(url => {
            if (getYoutubeId(url)) mediaItems.push({ type: 'video', url });
        });

        $('slides-count').textContent = mediaItems.length
            ? `${mediaItems.length} ${mediaItems.length === 1 ? 'FRAME' : 'FRAMES'}`
            : '';
        // A hidden column would leave the grid's other two tracks in the wrong
        // slots (the sheet crushed into the 196px slide column), so the desk
        // switches template rather than the column switching visibility.
        $('slides-col').style.display = mediaItems.length ? '' : 'none';
        document.querySelector('.desk').classList.toggle('no-slides', !mediaItems.length);
        if (!mediaItems.length) return;

        lbTitle.textContent = hike.trail_name.toUpperCase();

        // Under the map the frames stand in rows: four across, or two even rows
        // when there are more. One or two never blow up to fill the width.
        const below = isViewpoint(hike), n = mediaItems.length;
        strip.style.setProperty('--cols', n <= 4 ? 4 : Math.min(5, Math.ceil(n / 2)));
        strip.style.setProperty('--frame', n < 4 ? '400px' : '1fr');
        const FRAME = below ? 'w_840,h_560,c_fill,q_auto,f_auto' : 'w_420,h_280,c_fill,q_auto,f_auto';

        mediaItems.forEach((item, i) => {
            const label = String(i + 1).padStart(2, '0');
            if (item.type === 'photo') {
                strip.insertAdjacentHTML('beforeend',
                    `<div class="slide" data-i="${i}" tabindex="0" role="button" aria-label="Open frame ${label}">
                        <img src="${cloudinaryUrl(item.id, FRAME)}" alt="Hike photo ${label}" loading="lazy">
                        <div class="glass"></div>
                        <div class="no">${label}</div>
                     </div>`);
                filmStrip.insertAdjacentHTML('beforeend',
                    `<div class="media-dot" data-i="${i}" style="background-image:url('${cloudinaryUrl(item.id, 'w_120,h_84,c_fill,q_auto,f_auto')}')"></div>`);
            } else {
                const thumb = `https://img.youtube.com/vi/${getYoutubeId(item.url)}/mqdefault.jpg`;
                strip.insertAdjacentHTML('beforeend',
                    `<div class="slide is-video" data-i="${i}" tabindex="0" role="button" aria-label="Play video ${label}">
                        <img src="${thumb}" alt="Hike video ${label}" loading="lazy">
                        <div class="glass"></div>
                        <div class="no">${label}</div>
                     </div>`);
                filmStrip.insertAdjacentHTML('beforeend',
                    `<div class="media-dot video" data-i="${i}"></div>`);
            }
        });

        // Each mount stays "undeveloped" until its own frame arrives, so a
        // cold cache reads as a slide waiting on the light box rather than a
        // blank hole. Cached images are already complete by this point.
        slideWatch = new IntersectionObserver(seen => seen.forEach(
            s => s.target.classList.toggle('in-view', s.isIntersecting)));
        strip.querySelectorAll('.slide img').forEach(img => {
            const mount = img.closest('.slide');
            slideWatch.observe(mount);
            const develop = () => { mount.classList.add('loaded'); slideWatch.unobserve(mount); };
            if (img.complete && img.naturalWidth) develop();
            else {
                img.addEventListener('load', develop, { once: true });
                img.addEventListener('error', develop, { once: true });  // never strand a frame mid-develop
            }
        });

        // hovering a slide signals intent: warm the full-size photo now, so
        // opening the lightbox usually lands straight on it
        strip.querySelectorAll('.slide').forEach(el => {
            el.addEventListener('pointerenter', () => {
                const item = mediaItems[Number(el.dataset.i)];
                if (item && item.type === 'photo') blurUpPreload(cloudinaryUrl(item.id, PHOTO_FULL));
            });
            el.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLightbox(Number(el.dataset.i)); }
            });
        });
        strip.addEventListener('click', (e) => {
            const slide = e.target.closest('.slide');
            if (slide) openLightbox(Number(slide.dataset.i));
        });
        filmStrip.addEventListener('click', (e) => {
            const dot = e.target.closest('.media-dot');
            if (dot) showMedia(Number(dot.dataset.i));
        });
    }

    /** Every time this trail was walked — the repeat-visit ledger. */
    function renderLogbook(hike, hikes) {
        const section = $('hike-log');
        const group = hikes.filter(h => h.trail_name === hike.trail_name);
        if (group.length < 2) { section.style.display = 'none'; return; }

        group.sort(compareHikesChronoDesc);
        $('logbook-container').innerHTML = group.map(log => {
            const inner =
                `<div class="date">${formatHikeDate(log.date_completed)}</div>` +
                `<p class="meta">${isViewpoint(log) ? 'Visited' : 'Hiked'} as a ${log.hike_size}` +
                    `${log.hiked_with && log.hiked_with.length ? ` with ${log.hiked_with.join(', ')}` : ''}</p>` +
                (log.notes ? `<div class="notes">${formatHikeText(log.notes)}</div>` : '');
            return log.trail_id === hike.trail_id
                ? `<div class="log-entry current-hike">${inner}</div>`
                : `<a href="hike.html?id=${log.trail_id}" class="log-entry">${inner}</a>`;
        }).join('');
        section.style.display = 'block';
    }

    /**
     * The sheet a bad ?id lands on. The message can carry words straight from the
     * address bar, so it is only ever written as TEXT: as HTML, a doctored link
     * could run a stranger's code under the Atlas's own address.
     */
    function showEmptySheet(title, message) {
        const door = $('land-door').cloneNode(true);
        door.removeAttribute('id');
        door.href = 'map.html';
        door.title = 'Back to the map';

        const note = document.createElement('div');
        note.className = 'sheet-empty';
        const head = document.createElement('h1');
        head.textContent = title;
        const line = document.createElement('p');
        line.textContent = message;
        note.append(head, line, door);

        $('sheet').replaceChildren(note);
        $('slides-col').style.display = 'none';
        $('side-col').style.display = 'none';
        document.querySelector('.desk').classList.add('is-empty');
        $('light-table').classList.add('ready');   // or the message stays hidden
    }

    /* ===================== the doors to the land ===================== */
    // OUT: this trail, standing on the land — the map arrives with its sheet
    // already risen on this very hike.
    // Did the visitor step through from the map? (the sessionStorage handshake
    // map.js wrote, still fresh) — then "back" must restore the land exactly.
    // Every door to the land NAMES THIS HIKE. It used to send a bare
    // ?restore=land whenever any fresh handshake existed — but a handshake left
    // by an earlier map visit is still fresh when you reach a hike page from
    // Trail Crew or the home page, so "back to the map" faithfully restored
    // whatever trail you were looking at LAST, not the one on screen.
    // map.js already resolves this correctly from ?sheet= alone: it replays the
    // full moment (camera, basemap, timeline position) when the handshake
    // matches that sheet, and otherwise raises this trail's sheet cold. So the
    // hike page's only job is to say which hike it is.
    function landDoorHref(hike) {
        return `map.html?sheet=${hike.trail_id}`;
    }
    // BACK is the ONE "See on the Land" door (its back-arrow signals the return).
    function wireLandDoor(hike) {
        $('land-door').href = landDoorHref(hike);
        // The nav's "Interactive Map" link leads to the same place, so leaving
        // by either route lands on the trail you were actually reading about.
        const navMapLink = document.querySelector('#top-bar-container a[href="map.html"]');
        if (navMapLink) navMapLink.href = landDoorHref(hike);
    }

    /* ===================== the door to The Film ===================== */
    // The Film walks up to this day and waits there. A viewpoint has no trail, so it
    // is not in the line and has no door.
    function wireFilmDoor(hike) {
        const door = $('film-door');
        door.hidden = isViewpoint(hike) || !hike.gpx_file;
        door.href = `film.html?day=${hike.trail_id}`;
    }

    /* ===================== boot ===================== */
    window.addEventListener('popstate', (event) => {
        if (event.state && event.state.hikeId && allHikes) {
            const hike = allHikes.find(h => h.trail_id === event.state.hikeId);
            if (hike) displayHike(hike, allHikes);
        }
    });

    try {
        // The list is a fiftieth of the size of the hikes and asked for beside them, so it costs
        // no wait. Should it never come, the page does not wait for it either: it stays flat.
        const list = orElse(fetch('data/lands.json').then(r => r.json()), {}, 2500);
        allHikes = await fetchHikes();
        lands = (await list).stands || {};

        const hikeId = new URLSearchParams(window.location.search).get('id');
        history.replaceState({ hikeId }, '');

        if (!hikeId) {
            showEmptySheet('No sheet selected', 'Choose a hike from the interactive map.');
            return;
        }

        const hike = allHikes.find(h => h.trail_id === hikeId);
        if (!hike) {
            showEmptySheet('Sheet not found', `No hike in the Atlas carries the id “${hikeId}”.`);
            return;
        }

        displayHike(hike, allHikes);
    } catch (error) {
        console.error('Error initializing the hike page:', error);
        showEmptySheet('This sheet could not be opened', RECORDS_LOST);
    }
});
