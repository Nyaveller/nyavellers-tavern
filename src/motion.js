/**
 * Motion: card entrances, tilt, press, heart burst, page parallax, new-message
 * ease-in and drifting motes. Purely decorative. Nothing here owns a persistent
 * hidden state, so if any of it fails the interface is simply still.
 * Steady loops and view changes live in styles/motion.css.
 */

import { icon } from './icons.js';

const CARD = '.vv-card, .vd-card';
const PRESSABLE = `${CARD}, .vv-recent, .vv-mini`;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const MOTES = 18;
const TILT = 4.5;

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

function still() {
    const { classList } = document.body;
    return reduced.matches || !classList.contains('velvet-ui-active') || classList.contains('velvet-calm');
}

const rand = (min, max) => min + Math.random() * (max - min);

// ---------- cards arriving ----------

/** A card's identity across re-renders, so typing in search does not replay everything. */
function cardKey(card) {
    return card.dataset.key || card.dataset.id || card.querySelector('img')?.getAttribute('src') || '';
}

function cardsIn(nodes) {
    const out = [];
    for (const node of nodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches(CARD)) out.push(node);
        else if (node.firstElementChild) out.push(...node.querySelectorAll(CARD));
    }
    return out;
}

function createEntrances() {
    // Cards still waiting to be seen, with the short animation that holds each one back.
    const waiting = new Map();

    const release = (card) => {
        waiting.get(card)?.cancel();
        waiting.delete(card);
        observer.unobserve(card);
    };

    const observer = new IntersectionObserver((entries) => {
        const arriving = [];
        for (const entry of entries) {
            if (!waiting.has(entry.target)) continue;
            if (entry.isIntersecting) arriving.push(entry);
            else waiting.get(entry.target)?.cancel();
        }
        arriving.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left);
        const quiet = still();
        arriving.forEach(({ target }, i) => {
            release(target);
            if (quiet) return;
            target.animate(
                [{ opacity: 0, transform: 'translateY(16px) scale(0.975)' }, { opacity: 1, transform: 'none' }],
                { duration: 420, delay: Math.min(i, 11) * 32, easing: EASE, fill: 'backwards' },
            );
        });
    });

    return (added, removed) => {
        const fresh = cardsIn(added);
        const known = new Set();
        for (const card of cardsIn(removed)) {
            if (card.isConnected) continue;
            if (!waiting.has(card)) known.add(cardKey(card));
            release(card);
        }
        if (still()) return;
        for (const card of fresh) {
            if (!card.isConnected || waiting.has(card)) continue;
            const key = cardKey(card);
            if (key && known.has(key)) continue;
            // Holds the card back until the observer reports, and lets go by itself if it never does.
            waiting.set(card, card.animate({ opacity: [0, 0] }, { duration: 250 }));
            observer.observe(card);
        }
    };
}

// ---------- tilt and sheen (mouse only) ----------

function startTilt(root) {
    let active = null;
    let frame = 0;

    function drop(t) {
        t.card.style.removeProperty('transform');
        t.sheen.remove();
        if (active === t) active = null;
    }

    function tick() {
        frame = 0;
        const t = active;
        if (!t) return;
        if (!t.card.isConnected || still()) return drop(t);
        if (t.stale) {
            t.rect = t.card.getBoundingClientRect();
            t.stale = false;
        }
        const { rect } = t;
        const px = Math.min(1, Math.max(0, (t.x - rect.left) / (rect.width || 1)));
        const py = Math.min(1, Math.max(0, (t.y - rect.top) / (rect.height || 1)));
        const goal = t.leaving ? { rx: 0, ry: 0, a: 0 } : { rx: (0.5 - py) * TILT * 2, ry: (px - 0.5) * TILT * 2, a: 1 };
        let moving = false;
        for (const k of ['rx', 'ry', 'a']) {
            const d = goal[k] - t[k];
            if (Math.abs(d) > 0.01) moving = true;
            t[k] = Math.abs(d) > 0.01 ? t[k] + d * 0.16 : goal[k];
        }
        if (t.leaving && !moving) return drop(t);
        t.card.style.transform = `perspective(900px) rotateX(${t.rx.toFixed(2)}deg) rotateY(${t.ry.toFixed(2)}deg)`;
        t.sheen.style.opacity = t.a.toFixed(3);
        if (!t.leaving) t.sheen.style.transform = `translate3d(${(t.x - rect.left).toFixed(1)}px, ${(t.y - rect.top).toFixed(1)}px, 0)`;
        if (moving) frame = requestAnimationFrame(tick);
        return undefined;
    }

    const wake = () => {
        if (!frame) frame = requestAnimationFrame(tick);
    };

    root.addEventListener('pointerover', (e) => {
        if (e.pointerType !== 'mouse' || !finePointer.matches || still()) return;
        const card = e.target.closest?.(CARD);
        if (!card) return;
        if (active?.card === card) {
            active.leaving = false;
            return;
        }
        if (active) drop(active);
        const sheen = document.createElement('span');
        sheen.className = 'vm-sheen';
        sheen.setAttribute('aria-hidden', 'true');
        card.append(sheen);
        active = { card, sheen, x: e.clientX, y: e.clientY, rx: 0, ry: 0, a: 0, stale: true, leaving: false };
        wake();
    });
    root.addEventListener('pointermove', (e) => {
        if (!active || active.leaving) return;
        active.x = e.clientX;
        active.y = e.clientY;
        wake();
    }, { passive: true });
    root.addEventListener('pointerout', (e) => {
        if (!active || active.card.contains(e.relatedTarget)) return;
        active.leaving = true;
        wake();
    });
    root.addEventListener('scroll', () => {
        if (!active) return;
        active.stale = true;
        wake();
    }, { passive: true, capture: true });
}

// ---------- press (touch) ----------

function startPress(root) {
    let pressed = null;
    let timer = 0;

    const lift = () => {
        clearTimeout(timer);
        pressed?.classList.remove('vm-press');
        pressed = null;
    };

    root.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' || still()) return;
        const card = e.target.closest?.(PRESSABLE);
        if (!card) return;
        // The heart, chat and tag buttons on a card answer for themselves.
        const button = e.target.closest('button, a');
        if (button && button !== card && !button.matches('.vv-card-hit, .vd-card-hit')) return;
        lift();
        pressed = card;
        // Wait a beat so that starting a scroll does not dent the card.
        timer = setTimeout(() => card.classList.add('vm-press'), 45);
    }, { passive: true });
    root.addEventListener('pointerup', () => {
        if (!pressed) return;
        clearTimeout(timer);
        pressed.classList.add('vm-press');
        timer = setTimeout(lift, 110);
    }, { passive: true });
    root.addEventListener('pointercancel', lift, { passive: true });
}

// ---------- favourite ----------

function burst(button) {
    const box = (button.querySelector('.velvet-icon, svg') || button).getBoundingClientRect();
    if (!box.width) return;
    const layer = document.createElement('div');
    layer.className = 'vm-burst';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.left = `${box.left + box.width / 2}px`;
    layer.style.top = `${box.top + box.height / 2}px`;
    const count = 7;
    for (let i = 0; i < count; i++) {
        const heart = document.createElement('span');
        heart.innerHTML = icon('heartFilled');
        layer.append(heart);
        const angle = -Math.PI / 2 + ((i - (count - 1) / 2) / count) * Math.PI * 1.7 + rand(-0.15, 0.15);
        const reach = rand(24, 44);
        const x = Math.cos(angle) * reach;
        const y = Math.sin(angle) * reach;
        const size = rand(0.5, 0.95);
        const turn = rand(-30, 30);
        heart.animate([
            { opacity: 1, transform: 'scale(0.2)', easing: 'cubic-bezier(0.2, 0.8, 0.4, 1)' },
            { opacity: 1, transform: `translate(${x * 0.8}px, ${y * 0.8}px) rotate(${turn * 0.6}deg) scale(${size})`, offset: 0.55, easing: 'ease-in' },
            { opacity: 0, transform: `translate(${x}px, ${y - 12}px) rotate(${turn}deg) scale(${size * 0.7})` },
        ], { duration: rand(600, 800), fill: 'both' });
    }
    document.body.append(layer);
    setTimeout(() => layer.remove(), 850);
    button.querySelector('svg')?.animate(
        [{ transform: 'scale(0.55)' }, { transform: 'scale(1.28)', offset: 0.45 }, { transform: 'scale(1)' }],
        { duration: 380, easing: 'ease-out' },
    );
}

// ---------- soft pictures ----------

const softened = new Map();

/** Three box passes along one axis, close to a gaussian, with edges held rather than faded. */
function smooth(src, out, count, length, step, stride, radius) {
    const span = radius * 2 + 1;
    for (let line = 0; line < count; line++) {
        const base = line * stride;
        for (let ch = 0; ch < 3; ch++) {
            const at = (i) => src[base + Math.min(length - 1, Math.max(0, i)) * step + ch];
            let sum = 0;
            for (let i = -radius; i <= radius; i++) sum += at(i);
            for (let i = 0; i < length; i++) {
                out[base + i * step + ch] = sum / span;
                sum += at(i + radius + 1) - at(i - radius);
            }
        }
    }
}

/**
 * Draw a picture's blur once, small, in place of a live CSS blur. Things now move over and
 * with these pictures, and a live blur of that size would be recomputed on every frame.
 */
function soften(img, { blur, saturate, brightness, box }) {
    const art = img.getAttribute('src');
    if (!art || img.dataset.vmArt || still()) return;
    const swap = (url) => {
        img.dataset.vmArt = art;
        img.style.filter = 'none';
        img.src = url;
    };
    const run = () => {
        if (img.dataset.vmArt || !img.naturalWidth) return;
        try {
            const [bw, bh] = box();
            const w = 128;
            const h = Math.max(16, Math.min(320, Math.round((w * img.naturalHeight) / img.naturalWidth)));
            const shown = Math.max(bw, (bh * img.naturalWidth) / img.naturalHeight);
            const radius = Math.max(2, Math.round((blur * w) / shown));
            const key = `${art}|${blur}|${radius}`;
            if (!softened.has(key)) {
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const g = canvas.getContext('2d', { willReadFrequently: true });
                g.drawImage(img, 0, 0, w, h);
                const picture = g.getImageData(0, 0, w, h);
                let a = Float32Array.from(picture.data);
                let b = new Float32Array(a.length);
                for (let pass = 0; pass < 3; pass++) {
                    smooth(a, b, h, w, 4, w * 4, radius);
                    smooth(b, a, w, h, w * 4, 4, radius);
                }
                for (let i = 0; i < a.length; i += 4) {
                    const grey = 0.213 * a[i] + 0.715 * a[i + 1] + 0.072 * a[i + 2];
                    // A grain of noise keeps the stretched gradients from banding.
                    for (let ch = 0; ch < 3; ch++) picture.data[i + ch] = Math.min(255, Math.max(0, grey + (a[i + ch] - grey) * saturate)) * brightness + Math.random() - 0.5;
                    picture.data[i + 3] = 255;
                }
                g.putImageData(picture, 0, 0);
                if (softened.size > 16) softened.delete(softened.keys().next().value);
                softened.set(key, canvas.toDataURL());
            }
            swap(softened.get(key));
        } catch {
            // Artwork that cannot be read keeps its CSS blur.
        }
    };
    if (img.complete && img.naturalWidth) run();
    else img.addEventListener('load', run, { once: true });
}

// ---------- character page ----------

function startProfile(api, page) {
    let frame = 0;
    let shown = '';

    const paint = () => {
        frame = 0;
        const wash = page.querySelector('.vv-profile-wash');
        if (!wash) return;
        const y = still() ? 0 : Math.min(page.scrollTop, 460) * 0.28;
        wash.style.translate = y > 0 ? `0 ${y.toFixed(1)}px` : '';
    };
    const queue = () => {
        if (!frame) frame = requestAnimationFrame(paint);
    };
    page.addEventListener('scroll', queue, { passive: true });

    // Moving from one character to another keeps the same view, so the CSS entrance does not run.
    return () => {
        const img = page.querySelector('.vv-profile-wash img');
        const art = img?.dataset.vmArt || img?.getAttribute('src') || '';
        if (img) soften(img, { blur: 44, saturate: 1.4, brightness: 0.6, box: () => [page.clientWidth || window.innerWidth, 460] });
        const swapped = shown && art && art !== shown;
        shown = art || shown;
        queue();
        if (!swapped || api.getView() !== 'profile' || still()) return;
        page.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE });
    };
}

// ---------- who you are with ----------

/** Let a chat's big picture come up softly, once it has loaded. It never moves. */
export function fadePicture(figure) {
    if (!figure || still() || document.body.classList.contains('velvet-morphing')) return;
    figure.getAnimations().forEach((a) => a.cancel());
    const fade = figure.animate([{ opacity: 0, offset: 0 }], { duration: 700, easing: 'ease-out', fill: 'backwards' });
    fade.pause();
    const loaded = Promise.all([...figure.querySelectorAll('img')].map((img) => img.decode?.().catch(() => {})));
    Promise.race([loaded, new Promise((r) => { setTimeout(r, 1500); })]).then(() => fade.playState === 'paused' && fade.play());
}

let blending = 0;
/** Let the bars and buttons glide to the new color. One recolor, then the browser blends; messages just take it. */
export function blendColor(el, color, apply) {
    const { style, classList } = el;
    const same = style.getPropertyValue('--ch') === String(color.h) && style.getPropertyValue('--cc') === String(color.c);
    if (!same && !still() && classList.contains('velvet-tinted') && !classList.contains('velvet-morphing')) {
        clearTimeout(blending);
        classList.add('vm-recolor');
        blending = setTimeout(() => classList.remove('vm-recolor'), 600);
    }
    apply(el, color);
}

// ---------- chat ----------

function startMessages(api, chat) {
    const ctx = api.getContext();
    const types = ctx?.eventTypes || ctx?.event_types;
    let loadedAt = performance.now();
    if (types?.CHAT_CHANGED) ctx.eventSource.on(types.CHAT_CHANGED, () => { loadedAt = performance.now(); });

    const isMessage = (n) => n.nodeType === 1 && n.classList.contains('mes');

    new MutationObserver((records) => {
        if (still() || api.getView() !== 'chat' || performance.now() - loadedAt < 400) return;
        const added = [];
        for (const r of records) {
            // A redraw takes messages out and puts them back: not news.
            if ([...r.removedNodes].some(isMessage)) return;
            for (const n of r.addedNodes) if (isMessage(n)) added.push(n);
        }
        if (!added.length || added.length > 2) return;
        for (const mes of added) {
            if (!mes.isConnected) continue;
            let next = mes.nextElementSibling;
            while (next && (added.includes(next) || !isMessage(next))) next = next.nextElementSibling;
            let before = mes.previousElementSibling;
            while (before && !isMessage(before)) before = before.previousElementSibling;
            if (next || !before) continue;
            mes.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE });
        }
    }).observe(chat, { childList: true });
}

function addGlow(form) {
    const glow = document.createElement('span');
    glow.className = 'vm-glow';
    glow.setAttribute('aria-hidden', 'true');
    glow.innerHTML = '<i></i>';
    form.append(glow);
}

function addMotes(backdrop) {
    const layer = document.createElement('div');
    layer.className = 'vm-motes';
    for (let i = 0; i < MOTES; i++) {
        const mote = document.createElement('i');
        const near = Math.random() < 0.3;
        const seconds = near ? rand(20, 30) : rand(30, 48);
        const vars = {
            left: `${rand(2, 98)}%`,
            top: `${rand(30, 108)}%`,
            '--size': `${near ? rand(9, 15) : rand(4, 8)}px`,
            '--peak': (near ? rand(0.2, 0.32) : rand(0.35, 0.55)).toFixed(2),
            '--dx': `${rand(-70, 70)}px`,
            '--dy': `${rand(-46, -24)}vh`,
            '--time': `${seconds.toFixed(1)}s`,
            '--delay': `${(-Math.random() * seconds).toFixed(1)}s`,
        };
        for (const [k, v] of Object.entries(vars)) mote.style.setProperty(k, v);
        layer.append(mote);
    }
    // The backdrop's contents are replaced when the character changes; put the layer back.
    const settle = () => {
        if (layer.parentNode !== backdrop) backdrop.append(layer);
        const img = backdrop.querySelector(':scope > img');
        if (img) soften(img, { blur: 70, saturate: 1.45, brightness: 0.55, box: () => [window.innerWidth * 1.16, window.innerHeight * 1.16] });
    };
    settle();
    new MutationObserver(settle).observe(backdrop, { childList: true });
}

// ---------- start ----------

export function initMotion(api) {
    // Decoration must never take the interface down with it.
    const attempt = (fn) => {
        try {
            return fn();
        } catch (err) {
            console.warn('[Nyaveller’s Tavern] Motion:', err);
            return undefined;
        }
    };

    const shell = document.getElementById('velvet-shell');
    const profile = document.getElementById('velvet-profile');
    const backdrop = document.getElementById('velvet-backdrop');
    const chat = document.getElementById('chat');
    const form = document.getElementById('send_form');
    if (!shell || typeof Element.prototype.animate !== 'function') return;

    const arrive = attempt(createEntrances);
    const profileChanged = profile && attempt(() => startProfile(api, profile));
    attempt(() => startTilt(shell));
    attempt(() => startPress(shell));
    if (chat) attempt(() => startMessages(api, chat));
    if (form) attempt(() => addGlow(form));
    if (backdrop) attempt(() => addMotes(backdrop));

    attempt(() => arrive?.([shell], []));
    new MutationObserver((records) => attempt(() => {
        const added = [];
        const removed = [];
        for (const r of records) {
            if (r.type === 'attributes') {
                const b = r.target;
                if (r.oldValue === 'false' && b.getAttribute('aria-pressed') === 'true' && b.matches('[data-card="fav"], [data-act="fav"]') && !still()) burst(b);
                continue;
            }
            added.push(...r.addedNodes);
            removed.push(...r.removedNodes);
            if (r.target === profile) profileChanged?.();
        }
        if (added.length || removed.length) arrive?.(added, removed);
    })).observe(shell, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'], attributeOldValue: true });

    const sleep = () => document.body.classList.toggle('vm-asleep', document.hidden);
    document.addEventListener('visibilitychange', sleep);
    sleep();
}
