/**
 * WHAT WAS TRUE OF A DAY, hour by hour over the hours it was walked. The Film
 * asks nothing else about it: the colour of the sky, the rain, the words under the
 * picture, and everything the walkers wear, carry and do all come from here. The
 * kind of trip packs the bag, the weather picks the clothes, and the hour decides
 * who squints, who yawns and who needs a lamp. NOBODY DOES ANYTHING THAT DOES NOT
 * FIT THAT DAY (Danny). Copied from the version he approved in December 2026.
 *
 * Nothing is set by hand for any one hike, so hike 1,000 is read by the same
 * rules as hike 1.
 */
const FilmDay = (() => {
    'use strict';

    const { clamp, lerp, smooth } = TrailprintWind;
    const { hash, mix } = FilmInk;

    /* how each kind of outing is said under the picture */
    const KINDS = {
        'Day Hike': { type: 'day', words: 'A day hike' },
        'Day Trip': { type: 'trip', words: 'A day trip' },
        'Overnight Trip': { type: 'lodge', words: 'Staying in a room' },
        'Car Camping': { type: 'camp', words: 'Car camping' },
        'Backpacking': { type: 'pack', words: 'Backpacking' }
    };

    /** How high the sun stood, in degrees, from the latitude, the date, its rise and set, and the hour. */
    function sunHeight(lat, date, rise, set, hour) {
        const n = (Date.parse(date) - Date.parse(date.slice(0, 4) + '-01-01')) / 864e5 + 1;
        const tilt = 23.44 * Math.PI / 180 * Math.sin(2 * Math.PI * (284 + n) / 365);
        const turn = (hour - (rise + set) / 2) * Math.PI / 12, p = lat * Math.PI / 180;
        const up = Math.sin(p) * Math.sin(tilt) + Math.cos(p) * Math.cos(tilt) * Math.cos(turn);
        return Math.asin(clamp(up, -1, 1)) * 180 / Math.PI;
    }

    /* The colour of the sky for each height of the sun: overhead, then at the horizon. */
    const SKIES = [[-18, '#0d1730', '#1b2542'], [-8, '#1f2f58', '#6d5a78'], [-2, '#41608f', '#e2a07c'], [2, '#6b8fb4', '#f6c58d'],
        [9, '#7fabc9', '#f8e3bd'], [25, '#79b0d2', '#e6ecdd'], [90, '#6ba8d2', '#dfeadf']];
    function skyAt(height) {
        let i = 0;
        while (i < SKIES.length - 2 && height > SKIES[i + 1][0]) i++;
        const a = SKIES[i], b = SKIES[i + 1], t = clamp((height - a[0]) / (b[0] - a[0]));
        return { top: mix(a[1], b[1], t), low: mix(a[2], b[2], t) };
    }

    /**
     * Reads one day. `almanac` and `sky` are its rows in almanac.json and
     * skies.json, and `photoHours` the hours read from its photographs, for a
     * recording with no clock. Any of the three may be missing: a day with no
     * weather yet has a clear sky, and says nothing about it in words. `feet` is the
     * climb, `first` the friends whose first hike this was, `again` whether the
     * trail had been walked before.
     */
    function read(hike, { almanac, sky, photoHours, feet, first, again }) {
        const wall = s => +s.slice(11, 13) + s.slice(14, 16) / 60;           // '2024-01-27T06:50' to 6.83
        const rise = almanac ? wall(almanac.sunrise) : 6;
        // above the Arctic circle or near it, a midsummer sun sets the day after
        const set = almanac ? wall(almanac.sunset) + (almanac.sunset.slice(0, 10) > hike.date_completed ? 24 : 0) : 18.5;

        /* the hours on the trail: the recording's own, else the photographs', else a guess, which is said as one */
        const clock = almanac && (hike.recorded_times || almanac.on_trail), guess = hike.miles / 1.9 + hike.elevation_gain / 2600;
        let from = rise + 2.4, hours = guess, known = false;
        if (clock) {
            from = ((Date.parse(clock.start) / 36e5 + almanac.utc_offset / 3600) % 24 + 24) % 24;
            hours = (Date.parse(clock.end) - Date.parse(clock.start)) / 36e5 || guess;
            known = true;
        } else if (photoHours) {
            from = photoHours[0]; hours = photoHours[1] || guess;
            known = true;
        }
        hours = Math.max(.6, hours);
        const work = clamp(hike.miles / 11 * .6 + hike.elevation_gain / 3200 * .5);      // how much the day took out of everybody

        const row = (name, h, other = 0) => (sky && sky[name] ? sky[name][clamp(Math.floor(h), 0, 23)] || 0 : other);
        const blend = (name, h, other) => lerp(row(name, h, other), row(name, h + 1, other), h - Math.floor(h));

        /** The conditions a share f (0 to 1) of the way through the walk. Strengths run 0 to 1. */
        const at = f => {
            f = clamp(f);
            const hour = from + hours * f, h = clamp(hour, 0, 23.98);
            const height = sunHeight(hike.latitude, hike.date_completed, rise, set, h);
            const cloud = clamp(blend('cloud', h) / 100), mm = blend('mm', h), T = blend('f', h, 65), mph = blend('mph', h, 3);
            const glare = smooth(12, 34, height) * (1 - smooth(.25, .75, cloud));        // a high clear sun
            return {
                f, hour, height, cloud, mm, T, mph, glare,
                blow: smooth(8, 18, mph), hot: clamp(smooth(74, 90, T) + (T > 68 ? .18 * glare : 0)), cold: 1 - smooth(36, 52, T),
                tired: f * f * work,
                wet: mm < .04 ? 0 : clamp(.28 + .72 * Math.sqrt(mm / 2.4)),
                fog: clamp(blend('fog', h)), falling: clamp(blend('fall', h)), snowy: clamp(blend('snow', h)),
                dark: 1 - smooth(-6, 0, height),
                gold: Math.exp(-(((height - 4) / 6) ** 2)) * (1 - smooth(.3, .8, cloud))
            };
        };

        /** The plain words for one moment: "7 pm, 87°, clear". */
        const say = n => {
            const h = ((Math.round(n.hour * 2) / 2) % 24 + 24) % 24, H = Math.floor(h);
            const time = `${known ? '' : 'about '}${(H + 11) % 12 + 1}${h % 1 ? ':30' : ''} ${H < 12 ? 'am' : 'pm'}`;
            if (!sky) return time;
            const looks = n.snowy > .6 && n.mm > .04 ? 'snow' : n.mm > 1 ? 'rain' : n.mm >= .04 ? 'light rain'
                : n.dark > .7 ? (n.cloud > .6 ? 'dark and cloudy' : 'under the stars')
                : n.gold > .55 ? 'low sun' : n.cloud > .72 ? 'cloudy' : n.cloud > .35 ? 'some cloud' : 'clear';
            return `${time}, ${Math.round(n.T)}°, ${looks}${n.mph >= 11.5 ? ', windy' : ''}`;
        };

        const kind = KINDS[hike.hike_type] || KINDS['Day Hike'], { type } = kind;
        const land = name => hike.primary_geography.includes(name);
        const moments = Array.from({ length: 13 }, (_, k) => at(k / 12));                // the whole walk, looked over once
        const most = name => Math.max(...moments.map(n => n[name]));
        const day = {
            wet: most('wet'), blow: most('blow'), dark: most('dark'), warmest: most('T'),
            coldest: Math.min(...moments.map(n => n.T)), glare: moments.reduce((sum, n) => sum + n.glare, 0) / moments.length
        };

        /** What one friend has on and carries. It never changes during a day, and the same friend always packs the same way. */
        const kit = friend => {
            const roll = k => hash((friend.seed % 997) * 1.37 + k * 7.7), { me } = friend;
            const pack = type === 'pack' ? 'big' : (type === 'day' || type === 'trip') && hike.miles < 3 && day.warmest < 80 ? 'none' : 'small';
            const windy = day.blow > .6, sunny = day.glare > .3;
            return {
                pack, mat: type === 'pack', tent: type === 'pack' && (me || roll(1) > .5), mug: type === 'camp', bottle: pack === 'none',
                camera: (type === 'lodge' || type === 'trip') && (me || roll(2) > .45),
                poles: type === 'pack' ? (roll(3) > .35 ? 2 : 1) : hike.miles > 7 || hike.elevation_gain > 1900 ? (roll(3) > .5 ? 1 : 0) : 0,
                shell: day.wet > 0 ? (roll(4) > .62 ? 'poncho' : 'jacket') : windy ? 'jacket' : 'none',
                hat: day.wet > 0 ? 'none' : day.coldest < 48 ? 'beanie' : !sunny ? 'none'
                    : land('Desert') || day.warmest > 76 ? (roll(5) > .35 ? 'brim' : 'cap') : roll(5) > .6 ? 'cap' : 'none',
                warm: day.coldest < 44 ? 'puffy' : day.coldest < 58 ? 'long' : 'none',
                scarf: day.coldest < 42 || windy && day.coldest < 62, shades: day.glare > .45 && day.wet === 0, lamp: day.dark > .3
            };
        };

        /* Everything a small moment can be picked for: the strengths above, and plain yes-or-no facts */
        const top = feet.indexOf(Math.max(...feet)) / (feet.length - 1), milesApart = hike.miles / (feet.length - 1);
        const facts = f => {
            const n = at(f), i = clamp(Math.round(f * (feet.length - 1)), 2, feet.length - 3);
            return {
                ...n, trip: type === 'trip', lodge: type === 'lodge', camp: type === 'camp', pack: type === 'pack',
                rain: n.wet > 0, rainBegan: n.wet > 0 && f > .08 && at(f - .12).wet === 0, wasRain: n.wet === 0 && moments.some(m => m.f < f && m.wet > 0),
                snow: n.snowy > .3, wind: n.blow > .33, hotday: n.T >= 80 && n.glare > .25 || n.T >= 86, chilly: n.T < 46,
                night: n.height < -2, dusk: n.height < 9 && n.hour > 12, dawn: n.height < 9 && n.hour < 12, early: n.hour < 8.5 && f < .4,
                lampDay: day.dark > .3, lunch: n.hour > 11.6 && n.hour < 13.8 && hours > 2.2 && f > .15 && f < .85, begin: f < .25,
                atTop: Math.abs(f - top) < .09 && (hike.summit_trail || hike.elevation_gain > 750), summit: !!hike.summit_trail,
                climbing: (feet[i + 2] - feet[i - 2]) / (4 * milesApart) > 380, steep: hike.elevation_gain / hike.miles > 330,
                with: hike.hiked_with, solo: !hike.hiked_with.length, first, again,
                desert: land('Desert'), coast: land('Coastal'), forest: land('Forest'), meadow: land('Meadow') || land('Tundra'),
                river: land('Riparian'), water: land('Riparian') || /Coastal$/.test(hike.primary_geography)
            };
        };

        return { rise, set, from, hours, at, say, kit, facts, ...kind };
    }

    /**
     * The light and weather for the paint, a share f of the way through a day's
     * walk. It moves through the real hours, so a walk that began in sun and ended
     * in rain does so here. One flat list, because the film blends whole lists
     * from second to second; LIGHT says what stands where.
     */
    const LIGHT = { TOP: 0, LOW: 3, DARK: 6, ACROSS: 9, HEIGHT: 10, SUN: 11, NIGHT: 12, CLOUD: 13, RAIN: 14, SNOW: 15, FOG: 16, WARM: 17, COUNT: 18 };
    const GRAY_TOP = [150, 160, 168], GRAY_LOW = [205, 206, 204];
    function light(day, f) {
        const n = day.at(f), k = skyAt(n.height), sunUp = smooth(-5, 8, n.height);
        const top = mix(k.top, GRAY_TOP.map(v => v * lerp(.28, 1, sunUp)), n.cloud * .7);
        const low = mix(k.low, GRAY_LOW.map(v => v * lerp(.25, 1, sunUp)), n.cloud * .6);
        return [...top, ...low, ...mix('#26344a', '#39483f', sunUp)].map(v => v / 255).concat([
            clamp((n.hour - day.rise) / (day.set - day.rise), -.1, 1.1), n.height,
            smooth(-3, 2, n.height) * (1 - n.cloud * .72), 1 - sunUp, n.cloud,
            n.wet ? clamp(.18 + n.mm / 1.6) : 0, n.falling, n.fog, 1 - smooth(3, 28, n.height)]);
    }

    return { read, light, skyAt, LIGHT };
})();
