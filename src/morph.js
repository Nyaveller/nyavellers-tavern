/**
 * Morph: the picture you tap grows into the next screen (their page, or the chat backdrop).
 * Uses the browser's view transitions; where those are missing the screen simply changes.
 */
const NAME = 'velvet-star';
let origin = null;
let stamp = 0;

const visible = (el) => {
    if (!el?.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
};

export const morph = {
    /** Remember which picture was tapped. */
    from(img) {
        origin = img || null;
        stamp = performance.now();
    },
    /** Run `change`, flying the remembered picture to whatever `target()` returns afterwards. */
    run(change, target) {
        const start = origin;
        origin = null;
        const { classList } = document.body;
        const ok = start && performance.now() - stamp < 6000 && visible(start) && document.startViewTransition && !document.hidden
            && classList.contains('velvet-ui-active') && !classList.contains('velvet-calm') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!ok) return change();
        let end = null;
        let done = false;
        const once = () => {
            if (!done) {
                done = true;
                change();
            }
        };
        start.style.viewTransitionName = NAME;
        classList.add('velvet-morphing');
        try {
            const t = document.startViewTransition(() => {
                start.style.viewTransitionName = '';
                once();
                end = target();
                if (end) end.style.viewTransitionName = NAME;
            });
            const clean = () => {
                start.style.viewTransitionName = '';
                if (end) end.style.viewTransitionName = '';
                // The new screen is already in place: its own entrance must not play on top.
                classList.replace('velvet-morphing', 'velvet-morphed');
            };
            t.ready.catch(() => {});
            t.updateCallbackDone.catch(once);
            t.finished.then(clean, clean);
        } catch {
            start.style.viewTransitionName = '';
            classList.remove('velvet-morphing');
            once();
        }
        return undefined;
    },
};
