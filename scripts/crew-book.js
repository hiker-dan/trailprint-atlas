/**
 * THE PAGE TURN — the one gesture that carries a visitor between the two
 * leaves of the Trail Crew volume (the Muster Roll and a Service Record).
 *
 * It is a single turn filmed across two documents. The page being left
 * swings a leaf SHUT over itself; the page being arrived at swings the same
 * leaf back OPEN. The navigation fires while the paper lies flat across the
 * screen, so the document swap happens behind it and is never seen. The
 * book turns; it does not blink.
 *
 * Both crew pages load this, which is the point: the gesture is defined
 * once, so the two halves cannot drift apart. Styles live in crew.css.
 *
 * Usage:
 *   bookOpen()                — call on load; swings the leaf open
 *   bookTurnTo(href)          — swings it shut, then navigates
 */

/** The book respects a visitor who has asked the interface to hold still. */
const BOOK_STILL = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Arriving: the leaf is already flat across the page, and swings open.
 * Runs on every load of both crew pages — reaching Trail Crew from the nav
 * reads as opening the book, which is exactly what it is.
 *
 * The paper is in the HTML, shut (`pre-turn`), not made here. It used to be
 * made here, after all the data had landed, so every arrival showed a
 * half-empty book, then paper dropping over it, then the turn.
 *
 * Call it from EVERY way out of a page's script, failures included: nothing
 * else opens the book. Calling it on an open book does nothing, so data that
 * lands after the failsafe below cannot slam it shut again.
 */
function bookOpen() {
    const book = document.querySelector('.crew-book');
    if (!book || book.classList.contains('turn-open')) return;
    // still, but never left shut: `pre-turn` also hides what is written
    if (BOOK_STILL) { book.classList.remove('pre-turn'); return; }
    // paint one frame with the leaf shut, so the animation has somewhere to
    // start from and the page beneath is never briefly visible
    book.classList.add('pre-turn');
    requestAnimationFrame(() => requestAnimationFrame(() => {
        book.classList.remove('pre-turn');
        book.classList.add('turn-open');
    }));
}

/* THE FAILSAFE. If a page's script dies before it reaches bookOpen() — the map
   library never arriving is the likely one — the book opens anyway, on
   whatever was written, rather than staying shut for good. */
setTimeout(() => {
    if (document.querySelector('.crew-book.pre-turn')) bookOpen();
}, 4000);

/**
 * Leaving: the leaf swings shut, and the new page is loaded behind it.
 * Navigation fires just before the leaf lands so the arriving document is
 * already painting while the paper still covers the screen.
 * @param {string} href - where the turn leads
 */
function bookTurnTo(href) {
    const book = document.querySelector('.crew-book');
    if (!book || BOOK_STILL) { window.location.href = href; return; }
    book.classList.remove('turn-open');
    book.classList.add('turn-shut');
    // just before the leaf lands, so the arriving document is already
    // painting behind paper that still covers the screen
    setTimeout(() => { window.location.href = href; }, 430);
}

/**
 * Wires every element carrying data-turn-to so a page never has to remember
 * to call the turn by hand. Anything that crosses between the two leaves of
 * the book should be marked up with it rather than a bare href.
 * @param {ParentNode} [root=document] - where to look for them
 */
function bookWireTurns(root = document) {
    root.querySelectorAll('[data-turn-to]').forEach(el => {
        if (el.dataset.turnWired) return;
        el.dataset.turnWired = '1';
        el.addEventListener('click', (e) => {
            // let a modified click open a real tab, as any link should
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            bookTurnTo(el.dataset.turnTo);
        });
    });
}

/**
 * Coming BACK. A browser freezes a page as it is left and thaws it exactly as
 * it was, so a page left by bookTurnTo() returns with the paper still lying
 * shut across both leaves, and nothing on it re-runs to lift it: Back used to
 * land on two sheets of blank paper. `persisted` is true only for a thawed
 * page; an ordinary load calls bookOpen() for itself.
 *
 * It lives at the top level so each page of the volume hears it exactly once.
 * To test it the browser's freeze must be ON, and Playwright turns it off by
 * default (ignore_default_args=['--disable-back-forward-cache']).
 */
window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    const book = document.querySelector('.crew-book');
    if (!book) return;
    // straight from shut to open, not through bookOpen(): the paper is already
    // down, and `pre-turn` hides what is written, which would drop a keyboard
    // reader's place on the photograph or door they left by
    book.classList.replace('turn-shut', 'turn-open');
});
