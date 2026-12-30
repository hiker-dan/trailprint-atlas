/**
 * The standing land, part three: the sun, the sky and the hours of one day.
 *
 * Everything here is worked out from what the Atlas already keeps: the place, the
 * date, that day's sunrise and sunset (data/almanac.json) and its weather hour by
 * hour (data/skies.json). Hours are on the TRAIL's own clock, 0 to 24, and may
 * run past 24 for an Alaskan June, where the sun sets after midnight.
 */
const LandLight = (() => {
    const { V3, clamp, lerp, sstep, hex, linear } = LandGround;
    const RAD = Math.PI / 180;
    const mix = (a, b, t) => { const A = hex(a), B = hex(b); return A.map((v, i) => v + (B[i] - v) * t); };
    const grey = c => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;

    // What colour the sky is, by how high the sun stands: degrees, overhead, at
    // the horizon, and how much of the sun itself gets through.
    const SKY = [[-18, '#0d1730', '#1b2542', 0], [-8, '#1f2f58', '#6d5a78', 0], [-2, '#41608f', '#e2a07c', 0],
        [2, '#6b8fb4', '#f6c58d', 0.62], [9, '#7fabc9', '#f8e3bd', 0.9], [25, '#79b0d2', '#e6ecdd', 1], [90, '#6ba8d2', '#dfeadf', 1]];

    /** 9.5 -> "9:30 AM" */
    function clock(hour) {
        const t = ((Math.round(hour * 60) % 1440) + 1440) % 1440, h = Math.floor(t / 60);
        return `${h % 12 || 12}:${String(t % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
    }

    /**
     * @param hike   the hike's record
     * @param times  { rise, set, walked }: `walked` is [on, off], or null when no clock was recorded
     * @param sky    this hike's row of data/skies.json, or null
     * @param turn   degrees the land is turned, so that its far side looks this way
     */
    function day(hike, times, sky, turn) {
        const { rise } = times, set = times.set > rise ? times.set : times.set + 24;
        const angle = turn * RAD, latitude = hike.latitude * RAD;
        const [year] = hike.date_completed.split('-');
        const dayOfYear = (Date.parse(hike.date_completed) - Date.parse(`${year}-01-01`)) / 864e5 + 1;
        const tilt = 23.44 * RAD * Math.sin(2 * Math.PI * (284 + dayOfYear) / 365);
        // With no clock, a guess that the page always calls a guess: off a little
        // after sunrise, at an ordinary pace for the miles and the climb.
        const start = rise + 2.4;
        const [from, to] = times.walked || [start, start + Math.max(0.6, hike.miles / 1.9 + hike.elevation_gain / 2600)];

        /** Which way the sun is from the land, as the land is turned; y is up. */
        function sunward(hour) {
            const h = (hour - (rise + set) / 2) * Math.PI / 12;
            const east = -Math.cos(tilt) * Math.sin(h);
            const north = Math.cos(latitude) * Math.sin(tilt) - Math.sin(latitude) * Math.cos(tilt) * Math.cos(h);
            const up = Math.sin(latitude) * Math.sin(tilt) + Math.cos(latitude) * Math.cos(tilt) * Math.cos(h);
            return {
                up: clamp(up, -1, 1),
                to: V3.norm([east * Math.cos(angle) - north * Math.sin(angle), Math.max(up, -0.3),
                    -(east * Math.sin(angle) + north * Math.cos(angle))])
            };
        }

        /** One of the day's hourly figures, at any moment of the walk. */
        function weather(name, hour) {
            const row = sky && sky[name];
            if (!row) return 0;
            const h = clamp(hour, 0, 23.98), i = Math.floor(h);
            return lerp(row[i], row[Math.min(23, i + 1)], h - i);
        }

        /** The light of one moment, ready for the shaders. */
        function at(hour) {
            const sun = sunward(hour), height = Math.asin(sun.up) / RAD;
            let i = 0;
            while (i < SKY.length - 2 && height > SKY[i + 1][0]) i++;
            const a = SKY[i], b = SKY[i + 1], t = clamp((height - a[0]) / (b[0] - a[0]));
            const above = mix(a[1], b[1], t), level = mix(a[2], b[2], t);
            const night = 1 - sstep(-9, 1, height), up = sstep(-2.5, 1.5, height);
            const warm = linear(mix('#ff8f4a', '#fff4de', sstep(0, 24, height)));
            let sunC = warm.map(v => v * lerp(a[3], b[3], t) * 2.15);
            let skyC = linear(mix(above, level, 0.45));
            skyC = skyC.map(v => lerp(v, grey(skyC) * 1.02, 0.55));
            // the clouds of that very hour take the edge off the sun and give it to the sky
            const cloud = weather('cloud', clamp(hour, from, to)) / 100 * 0.55 * up;
            sunC = sunC.map(v => v * (1 - cloud));
            const pale = grey(skyC) * 1.32;
            skyC = skyC.map(v => lerp(v, pale, cloud));
            // once the sun is down, a low moon keeps the shape of the land
            const down = up <= 0.02;
            const direct = sunC.map((v, k) => v * up + (down ? [0.16, 0.21, 0.36][k] * (1 - up) : 0));
            const around = skyC.map((v, k) => lerp(v * 1.05 + 0.10, [0.045, 0.062, 0.115][k], night));
            return {
                night, sun: direct, sky: around,
                ground: around.map((v, k) => lerp(v, direct[k], 0.18) * 0.55),
                sunward: V3.norm(down ? [-0.78, 0.62, 0.10] : [sun.to[0], Math.max(sun.to[1], 0.035), sun.to[2]])
            };
        }

        /** The hour the land is left in: low side light, from the front quarter, on that date in that place. */
        const best = (() => {
            let top = -Infinity, hour = 12;
            for (let h = rise + 0.4; h < set - 0.3; h += 0.1) {
                const { up, to: s } = sunward(h), flat = Math.hypot(s[0], s[2]);
                const score = -Math.abs(Math.asin(up) / RAD - 34) / 16 + Math.abs(s[0]) / flat * 0.9 + s[2] / flat * 0.45;
                if (score > top) { top = score; hour = h; }
            }
            return hour;
        })();

        /** The moment in words, for the line under the ribbon. `walking` is true while someone moves along the day's shape. */
        function say(hour, walking) {
            const time = clock(Math.round(hour * 12) / 12);
            if (!times.walked) return `${time}${walking ? ', a guess' : ''}. This hike has no recorded clock.`;
            if (!sky || hour < from - 0.03 || hour > to + 0.03) return time;      // the weather is known for the walk
            const rain = weather('mm', hour), cloud = weather('cloud', hour) / 100;
            const height = Math.asin(sunward(hour).up) / RAD, dark = 1 - sstep(-6, 0, height);
            const low = Math.exp(-(((height - 4) / 6) ** 2)) * (1 - sstep(0.3, 0.8, cloud));
            const looks = weather('snow', hour) > 0.6 && rain > 0.04 ? 'snow'
                : rain > 1 ? 'rain' : rain >= 0.04 ? 'light rain'
                : dark > 0.7 ? (cloud > 0.6 ? 'dark and cloudy' : 'under the stars')
                : low > 0.55 ? 'low sun' : cloud > 0.72 ? 'cloudy' : cloud > 0.35 ? 'some cloud' : 'clear';
            return `${time}. ${Math.round(weather('f', hour))}°, ${looks}${weather('mph', hour) >= 11.5 ? ', windy' : ''}`;
        }

        return {
            from, to, best, at, say, clock,
            /** the sun can be dragged a little past either end of the light, and no further */
            limit: hour => clamp(hour, Math.max(0, rise - 1), Math.min(23.9, set + 1.6))
        };
    }

    return { day };
})();
