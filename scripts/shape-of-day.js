/**
 * The Shape of the Day — the hike page's elevation profile.
 *
 * Hand-drawn SVG, no chart library. Takes the hike's baked track file
 * (data/tracks/<trail_id>.json, written by tools/build-trails.py) and draws the
 * day's terrain: an area chart in the Atlas palette with a summit flag at the
 * high point, elevation gridlines, and mile markers. Hovering scrubs a crosshair
 * here and reports each sample to the page, which glides a dot along the trail
 * line on the map above.
 *
 * The chart's height is honest: a fixed feet-per-pixel scale (within bounds)
 * means a 2,000-foot climb towers and a flat stroll stays a low ribbon —
 * the shape of the day at a glance, comparable across hikes.
 *
 * The heights are USGS ground truth (see tools/correct-elevations.py), never the
 * recording's own GPS altitude, which reads 15-130 ft high. The flag and the
 * page's Summit vital come from the same profile, so they cannot disagree.
 *
 * Exposes:
 *   AtlasShape.fromTrack(file)  -> track object, or null
 *   AtlasShape.render(el, track, { onScrub, onLeave })
 *   el.__atlasShapeInk(share)   -> how much of the climb is inked in, 0 to 1. The
 *     first time a hike's land stands, the trail's own pen draws it (land.js)
 */
const AtlasShape = (() => {

    const SAMPLE_COUNT = 240;       // evenly spaced points the chart draws
    const PX_PER_FT = 0.1;          // the honest vertical scale
    const MIN_PLOT_PX = 48;         // floor so flat days still read as a ribbon
    const PAUSE_FT = 500;           // a pause that skipped this much ground is marked
    const PAUSE_PX = 10;            // ...by a break this wide in the terrain
    const MAX_PLOT_PX = 240;        // ceiling so big climbs don't swallow the page

    /**
     * The baked file -> SAMPLE_COUNT evenly spaced points of the day, each with
     * its mile, its height and its place on the line. Null when the file holds
     * no heights to draw.
     *
     * The line comes in pieces, broken wherever the recording was paused, and
     * the distance along it does not count the breaks. The 120 heights were
     * measured evenly along that same distance, so position maps straight across.
     */
    function fromTrack({ miles, line, heights }) {
        if (!heights || heights.length < 2 || !miles) return null;

        // how far along the drawn line each point is (planar is plenty here:
        // only the PROPORTION is used, and the miles come from the file)
        const span = (p, q) => Math.hypot(p[0] - q[0], (p[1] - q[1]) * Math.cos(p[0] * Math.PI / 180));
        const FT_PER_DEG = 365200;
        const points = [], along = [], pauses = [];
        let dist = 0;
        line.forEach((piece, n) => {
            const before = n && line[n - 1][line[n - 1].length - 1];
            // Most pauses are a few steps wide (a phone in a pocket). Only the
            // ones that skipped real ground are worth telling a reader about.
            if (before && span(before, piece[0]) * FT_PER_DEG >= PAUSE_FT) pauses.push(dist);
            piece.forEach((p, i) => {
                if (i) dist += span(p, piece[i - 1]);
                points.push(p);
                along.push(dist);
            });
        });

        const samples = [], last = heights.length - 1;
        let k = 0;
        for (let i = 0; i < SAMPLE_COUNT; i++) {
            const f = i / (SAMPLE_COUNT - 1);
            const target = dist * f;
            while (k < points.length - 2 && along[k + 1] < target) k++;
            const a = points[k], b = points[k + 1];
            const t = along[k + 1] > along[k] ? (target - along[k]) / (along[k + 1] - along[k]) : 0;
            const h = Math.min(last - 1, Math.floor(f * last));
            // Between two heights the ground is drawn as a slope, except across a
            // pause: that slope was never walked, so each side keeps its own height.
            const pause = pauses.find(d => d / dist * last > h && d / dist * last < h + 1);
            const share = pause === undefined ? f * last - h : (target <= pause ? 0 : 1);
            samples.push({
                mi: miles * f,
                ele: heights[h] + (heights[h + 1] - heights[h]) * share,
                lat: a[0] + (b[0] - a[0]) * t,
                lon: a[1] + (b[1] - a[1]) * t
            });
        }

        return {
            samples,
            totalMiles: miles,
            pauses: pauses.map(d => d / dist * miles),   // the miles it paused at
            // From the heights themselves, not the resampled curve, which can
            // shave a foot or two off a sharp peak: this must equal the Summit vital.
            minEle: Math.min(...heights),
            maxEle: Math.max(...heights)
        };
    }

    /**
     * Draws the profile into `el` (replacing any previous chart) and wires the
     * hover scrubbing. onScrub(sample) fires as the mouse moves along the
     * terrain; onLeave() when it steps off.
     */
    /**
     * Picks the gridline interval. The chart's height is fixed on the hike
     * page, so the step has to do the adapting: a steep climb steps in 500s,
     * a flat stroll in 20s, and either way the labels land ~35px apart
     * instead of smushing together on the steep days.
     */
    function niceStep(range, plotH) {
        const LADDER = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
        const targetLines = Math.max(3, Math.min(6, Math.round(plotH / 34)));
        const raw = Math.max(range, 1) / targetLines;
        return LADDER.find(s => s >= raw) || LADDER[LADDER.length - 1];
    }

    /**
     * Draws the profile into `el` (replacing any previous chart) and wires the
     * hover scrubbing. onScrub(sample) fires as the mouse moves along the
     * terrain; onLeave() when it steps off, unless stays() says the mark is to
     * be left where it is.
     *
     * `plotHeight` fixes the plot's height in pixels instead of scaling it to
     * the climb — the hike page wants every chart the same size so the map
     * above it never gets squeezed. Omit it for the honest, comparable scale.
     */
    function render(el, track, { onScrub = null, onLeave = null, stays = null, palette = {}, plotHeight = null } = {}) {
        const { samples, totalMiles } = track;

        // Palette straight from base.css so the chart never drifts off-brand.
        // Callers may override any of it — the hike page draws the profile in
        // that year's ink on its acetate, where the default greens would clash.
        const css = getComputedStyle(document.documentElement);
        const evergreen = palette.line || css.getPropertyValue('--evergreen').trim() || '#2c3e50';
        const trailGreen = palette.fill || css.getPropertyValue('--trail-green').trim() || '#4a7c59';
        const gravel = palette.label || css.getPropertyValue('--gravel').trim() || '#777';
        const gridColor = palette.grid || '#e8e5dc';
        const tickColor = palette.tick || '#cfcabd';

        // Either the caller's fixed height, or the honest scale where the plot
        // height comes from the elevation window itself
        const range = track.maxEle - track.minEle;
        const provisional = plotHeight !== null
            ? plotHeight
            : Math.max(MIN_PLOT_PX, Math.min(MAX_PLOT_PX, range * PX_PER_FT));

        // Round the elevation window outward to friendly gridline steps
        const step = niceStep(range, provisional);
        const yMin = Math.floor(track.minEle / step) * step;
        const yMax = Math.ceil(track.maxEle / step) * step;
        const plotH = plotHeight !== null
            ? plotHeight
            : Math.max(MIN_PLOT_PX, Math.min(MAX_PLOT_PX, (yMax - yMin) * PX_PER_FT));

        // One viewBox unit = one on-screen pixel, so the chart's height is the
        // same whatever the container's width (a plain 1000-unit viewBox would
        // grow the chart by 75% in full-sheet, stealing the map's room).
        const W = Math.max(320, Math.round(el.clientWidth || 1000));
        const padL = 52, padR = 14, padT = 26, padB = 30;
        const H = padT + plotH + padB;

        const x = mi => padL + (mi / totalMiles) * (W - padL - padR);
        const y = ele => padT + (1 - (ele - yMin) / (yMax - yMin)) * plotH;

        // Gridlines + axis labels
        let grid = '', labels = '';
        for (let e = yMin; e <= yMax; e += step) {
            grid += `<line x1="${padL}" y1="${y(e)}" x2="${W - padR}" y2="${y(e)}" stroke="${gridColor}" stroke-width="1"/>`;
            labels += `<text x="${padL - 8}" y="${y(e) + 4}" text-anchor="end" font-size="12" fill="${gravel}">${e.toLocaleString()}</text>`;
        }
        // Tick spacing adapts to the trail: short strolls get fractional miles
        const mileStep = totalMiles > 6 ? 2 : totalMiles > 1.5 ? 1 : totalMiles > 0.5 ? 0.25 : 0.1;
        for (let i = 0; i * mileStep <= totalMiles; i++) {
            const m = i * mileStep;
            const label = m === 0 ? '0 mi' : parseFloat(m.toFixed(2));
            labels += `<text x="${x(m)}" y="${H - 8}" text-anchor="middle" font-size="12" fill="${gravel}">${label}</text>`;
            grid += `<line x1="${x(m)}" y1="${H - padB}" x2="${x(m)}" y2="${H - padB + 5}" stroke="${tickColor}" stroke-width="1"/>`;
        }

        // The terrain: a filled area under an evergreen line, in one stretch
        // unless the recording was paused. There the paper shows through and a
        // faint dashed line joins the two sides: ground crossed, not recorded.
        const stretches = [[]];
        // Two pauses a few steps apart are one break: Mist Falls has a pair, and
        // the sliver between them is narrower than the mark itself.
        const cuts = [];
        track.pauses.map(x).forEach(c => {
            if (!cuts.length || c - cuts[cuts.length - 1] > PAUSE_PX * 2) cuts.push(c);
        });
        samples.forEach(s => {
            const at = x(s.mi);
            while (stretches.length <= cuts.filter(c => at > c).length) stretches.push([]);
            stretches[stretches.length - 1].push([at, y(s.ele)]);
        });
        stretches.forEach((run, i) => {       // trim each side back from its break
            const from = i ? cuts[i - 1] + PAUSE_PX / 2 : -Infinity;
            const to = i < cuts.length ? cuts[i] - PAUSE_PX / 2 : Infinity;
            if (i) run[0] = [from, run[0][1]];
            if (i < cuts.length) run[run.length - 1] = [to, run[run.length - 1][1]];
            stretches[i] = run.filter(p => p[0] >= from && p[0] <= to);
        });
        const at = p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
        const linePath = stretches.map(run => 'M ' + run.map(at).join(' L ')).join(' ');
        const areaPath = stretches.map(run =>
            `M ${run[0][0].toFixed(1)},${H - padB} L ${run.map(at).join(' L ')} L ${run[run.length - 1][0].toFixed(1)},${H - padB} Z`).join(' ');
        const breaks = stretches.slice(1).map((run, i) =>
            `M ${at(stretches[i][stretches[i].length - 1])} L ${at(run[0])}`).join(' ');

        // Summit flag at the day's high point — but a near-flat stroll has no
        // summit worth flagging, so it only appears when the day really climbed
        let summit = '', flagAt = 0;
        if (range >= 120) {
            const peak = samples.reduce((a, b) => (b.ele > a.ele ? b : a));
            // on the last recorded ground if the top is right where it paused
            let peakX = x(peak.mi);
            cuts.forEach(c => {
                if (Math.abs(peakX - c) < PAUSE_PX / 2) peakX = c + (peakX <= c ? -1 : 1) * PAUSE_PX / 2;
            });
            // The flag SITS at the drawn high point but READS the authoritative
            // figure, so it always states the same number as the Summit vital.
            const peakFt = Math.round(track.maxEle);
            // Flag text flips to the left when the peak sits near the right edge
            const flagLeft = peakX > W - 130;
            flagAt = peak.mi / totalMiles;
            summit = `<g class="shape-flag">
              <line x1="${peakX}" y1="${y(peak.ele)}" x2="${peakX}" y2="${y(peak.ele) - 16}" stroke="${evergreen}" stroke-width="1.5"/>
              <path d="M ${peakX},${y(peak.ele) - 16} l ${flagLeft ? -12 : 12},4 l ${flagLeft ? 12 : -12},4 Z" fill="${trailGreen}"/>
              <text x="${peakX + (flagLeft ? -16 : 16)}" y="${y(peak.ele) - 8}" text-anchor="${flagLeft ? 'end' : 'start'}" font-size="13" font-weight="700" fill="${evergreen}">${peakFt.toLocaleString()} ft</text></g>`;
        }

        el.innerHTML = `
          <svg viewBox="0 0 ${W} ${H}" style="height:${H}px" role="img" aria-label="Elevation profile: ${Math.round(range).toLocaleString()} feet from lowest to highest point over ${totalMiles.toFixed(1)} miles">
            <defs>
              <linearGradient id="shape-terrain-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${trailGreen}" stop-opacity="0.45"/>
                <stop offset="100%" stop-color="${trailGreen}" stop-opacity="0.06"/>
              </linearGradient>
              <clipPath id="shape-inked"><rect x="0" y="0" width="${W}" height="${H}"/></clipPath>
            </defs>
            ${grid}
            <g class="shape-climb" clip-path="url(#shape-inked)">
            <path d="${areaPath}" fill="url(#shape-terrain-fill)"/>
            <path d="${linePath}" fill="none" stroke="${evergreen}" stroke-width="2.5" stroke-linejoin="round"/>
            ${breaks ? `<path class="shape-pause" d="${breaks}" fill="none" stroke="${evergreen}" stroke-width="1.2" stroke-dasharray="2 3" opacity="0.6"/>` : ''}
            </g>
            ${summit}
            ${labels}
            <line class="shape-crosshair" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="${evergreen}" stroke-width="1" stroke-dasharray="3 3" opacity="0"/>
            <circle class="shape-hover-dot" r="5" fill="${trailGreen}" stroke="#fff" stroke-width="2" opacity="0"/>
          </svg>
          <div class="shape-readout"></div>`;

        // Hover scrubbing — listeners live on the fresh SVG, so re-rendering
        // for another hike never stacks handlers
        const svg = el.querySelector('svg');
        const crosshair = svg.querySelector('.shape-crosshair');
        const hoverDot = svg.querySelector('.shape-hover-dot');
        const readout = el.querySelector('.shape-readout');

        svg.addEventListener('mousemove', (e) => {
            const rect = svg.getBoundingClientRect();
            const svgX = ((e.clientX - rect.left) / rect.width) * W;
            const frac = Math.min(1, Math.max(0, (svgX - padL) / (W - padL - padR)));
            const s = samples[Math.round(frac * (SAMPLE_COUNT - 1))];
            mark(s);
            if (onScrub) onScrub(s);
        });
        const mark = s => {
            crosshair.setAttribute('x1', x(s.mi));
            crosshair.setAttribute('x2', x(s.mi));
            crosshair.setAttribute('opacity', 1);
            hoverDot.setAttribute('cx', x(s.mi));
            hoverDot.setAttribute('cy', y(s.ele));
            hoverDot.setAttribute('opacity', 1);
            readout.innerHTML = `${Math.round(s.ele).toLocaleString()} ft <span class="ro-mile">&middot; mile ${s.mi.toFixed(1)}</span>`;
            readout.style.left = `${(x(s.mi) / W) * svg.getBoundingClientRect().width}px`;
        };
        // Clearing the readout is part of leaving, not decoration: it is
        // absolutely positioned from a pixel offset, so a stale one strands
        // itself mid-page the moment the chart changes width.
        const clear = () => {
            crosshair.setAttribute('opacity', 0);
            hoverDot.setAttribute('opacity', 0);
            readout.innerHTML = '';
            if (onLeave) onLeave();
        };
        const leave = () => { if (!stays || !stays()) clear(); };
        svg.addEventListener('mouseleave', leave);
        el.addEventListener('pointerleave', leave);
        el.__atlasShapeClear = clear;   // so the page can force it on layout changes
        const inked = svg.querySelector('#shape-inked rect'), flag = svg.querySelector('.shape-flag');
        el.__atlasShapeInk = share => {
            inked.setAttribute('width', share >= 1 ? W : x(share * totalMiles).toFixed(1));
            flag?.classList.toggle('unwritten', share < 1 && share < flagAt);
        };
        el.__atlasShapeMark = share => mark(samples[Math.round(share * (SAMPLE_COUNT - 1))]);
    }

    return { fromTrack, render };
})();
