/**
 * The index tabs — six slips of paper on the open volume's outer edge, one per
 * plate, saying which plate is being read and letting a reader turn to another.
 * (Danny, December 2026, from three looks. The page is some 8,000 px tall and
 * nothing on it said how much book was left.)
 *
 * They stand on the DESK, outside the page, so they can never cover it. They
 * belong to the right leaf and keep the spread's one law: a press moves the
 * reader through the front matter and asks the land for nothing.
 *
 * BUILT FROM THE PLATES. A tab takes its numeral from the plate's own collar
 * and its short name from the section's data-tab, so a plate added, moved or
 * renumbered in index.html needs no edit here.
 *
 * A PRESS CUTS, and leaves no step in the browser's history. A "#plate" link
 * would add one, and home-return.js files a reader's place by history step, so
 * Back from a hike would find an empty record and lose the place.
 */
(function () {
    'use strict';

    const rail = document.getElementById('index-tabs');
    const plates = [...document.querySelectorAll('.matter > .plate')];
    if (!rail || !plates.length) return;

    const inner = document.createElement('div');
    inner.className = 'ix-in';
    const bar = document.getElementById('top-bar-container').offsetHeight;    // it stays at the top of the window
    const topOf = el => el.getBoundingClientRect().top - bar;

    const tabs = plates.map((plate, i) => {
        const title = plate.querySelector('.p-title');
        const numeral = plate.querySelector('.p-no').textContent.replace('Plate', '').trim();
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'ix-tab';
        tab.setAttribute('aria-label', `Plate ${numeral}, ${title.textContent}`);
        tab.innerHTML = '<span></span><span></span>';
        tab.firstChild.textContent = numeral;
        tab.lastChild.textContent = plate.dataset.tab || title.textContent;
        tab.addEventListener('click', () => {
            // the first plate sits under the volume's top edge, so show the edge
            scrollTo({ top: topOf(plate) + scrollY - (i ? 0 : 20), left: 0, behavior: 'instant' });
            // the keyboard lands where the eye does
            title.tabIndex = -1;
            title.focus({ preventScroll: true });
        });
        inner.append(tab);
        return tab;
    });
    rail.append(inner);

    /* The plate being read is the last one whose collar has passed this line.
       It is capped because Plate I is short: a third of the way down a tall
       screen is already inside Plate II, and pressing I lit II. */
    let current = -1, asked = 0;
    const mark = () => {
        asked = 0;
        const line = Math.min(innerHeight * 0.35, 320);
        let at = 0;
        plates.forEach((p, i) => { if (topOf(p) <= line) at = i; });
        if (at === current) return;
        current = at;
        tabs.forEach((t, i) => {
            t.classList.toggle('is-on', i === at);
            if (i === at) t.setAttribute('aria-current', 'true');
            else t.removeAttribute('aria-current');
        });
    };
    const soon = () => { asked = asked || requestAnimationFrame(mark); };
    addEventListener('scroll', soon, { passive: true });
    addEventListener('resize', soon);
    // the plates fill in after the page exists, and an opened milestone pushes
    // the ones below it down, both without a scroll
    new ResizeObserver(soon).observe(document.querySelector('.matter'));
    mark();
})();
