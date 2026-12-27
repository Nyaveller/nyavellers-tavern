/**
 * Character colour: read the dominant hue out of a character's own artwork, so
 * their card, page and chat can be lit by it. Works on images already loaded by
 * the page; nothing is stored or sent anywhere.
 */

const cache = new Map();
const NEUTRAL = { h: 285, c: 0.02 };
const W = 32;
const H = 48;
let canvas = null;

function toOklch(r, g, b) {
    const lin = (v) => {
        const x = v / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
    const R = lin(r);
    const G = lin(g);
    const B = lin(b);
    const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
    const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
    const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    let h = (Math.atan2(bb, a) * 180) / Math.PI;
    if (h < 0) h += 360;
    return { L, c: Math.hypot(a, bb), h };
}

function analyse(img) {
    canvas ||= document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.clearRect(0, 0, W, H);
    g.drawImage(img, 0, 0, W, H);
    const { data } = g.getImageData(0, 0, W, H);

    const BINS = 24;
    const weight = new Float64Array(BINS);
    const chroma = new Float64Array(BINS);
    const vx = new Float64Array(BINS);
    const vy = new Float64Array(BINS);
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        const { L, c, h } = toOklch(data[i], data[i + 1], data[i + 2]);
        if (L < 0.18 || L > 0.96 || c < 0.02) continue;
        // Skin tones cover most portraits; without this every character comes out orange.
        const skin = h > 35 && h < 80 && c < 0.13 && L > 0.5 ? 0.25 : 1;
        const w = c * c * skin;
        const b = Math.floor((h / 360) * BINS) % BINS;
        weight[b] += w;
        chroma[b] += w * c;
        vx[b] += w * Math.cos((h * Math.PI) / 180);
        vy[b] += w * Math.sin((h * Math.PI) / 180);
    }
    let best = -1;
    let bestScore = 0;
    for (let b = 0; b < BINS; b++) {
        const score = weight[b] + 0.5 * (weight[(b + 1) % BINS] + weight[(b + BINS - 1) % BINS]);
        if (score > bestScore && weight[b] > 0) {
            bestScore = score;
            best = b;
        }
    }
    if (best < 0 || bestScore < 0.02) return NEUTRAL;
    let h = (Math.atan2(vy[best], vx[best]) * 180) / Math.PI;
    if (h < 0) h += 360;
    const c = Math.min(0.16, Math.max(0.06, (chroma[best] / weight[best]) * 1.25));
    return { h: Math.round(h), c: Math.round(c * 1000) / 1000 };
}

/** @param {HTMLImageElement} img A loaded, same-origin image. */
export function colorFromImage(img, key = img.currentSrc || img.src) {
    if (cache.has(key)) return cache.get(key);
    let color = NEUTRAL;
    try {
        if (img.naturalWidth) color = analyse(img);
    } catch {
        // Cross-origin artwork cannot be read; fall back to neutral.
    }
    cache.set(key, color);
    return color;
}

/** @param {string} url @returns {Promise<{h:number,c:number}>} */
export function colorFromUrl(url) {
    if (cache.has(url)) return Promise.resolve(cache.get(url));
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(colorFromImage(img, url));
        img.onerror = () => resolve(NEUTRAL);
        img.src = url;
    });
}

export function applyColor(el, { h, c }) {
    el.style.setProperty('--ch', String(h));
    el.style.setProperty('--cc', String(c));
}

/** Tint an element from the image inside it as soon as that image is available. */
export function tintFromImage(el, img) {
    if (!el || !img) return;
    const run = () => applyColor(el, colorFromImage(img));
    if (img.complete && img.naturalWidth) run();
    else img.addEventListener('load', run, { once: true });
}
