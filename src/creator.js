/**
 * From the creator: the maker's own bots, their news and their support link.
 * They come from one news file and, if it names one, a Chub account, both read by the server half (plugins/velvet-discover/creator.mjs).
 * If that does not answer, or it is switched off, nothing shows and nothing else changes.
 */
import { tintFromImage } from './ambient.js';
import { icon } from './icons.js';
import { FALLBACK_AVATAR, escapeHtml, stripHtml } from './utils.js';

const PLUGIN = '/api/plugins/velvet-discover';
const API = `${PLUGIN}/creator`;
const FRESH = 10 * 60 * 1000;
/** Older bots are never news, so a new install does not start with a backlog. */
const NEWS_DAYS = 30;

const keyOf = (b) => `${b.source}:${b.id}`;
const httpsOnly = (v) => (/^https:\/\/[^\s"'<>]+$/i.test(v || '') ? v : '');

export function createCreator(ctxApi) {
    let data = null;
    let loadedAt = 0;
    let ticket = 0;
    let strip = null;
    let watcher = null;
    let news = [];
    const listeners = new Set();

    const settings = () => ctxApi.getSettings();
    const on = () => settings().enabled && settings().creatorShow;
    const adultOn = () => settings().creatorAdult && settings().discoverAdult !== 'hide';
    const save = () => ctxApi.getContext()?.saveSettingsDebounced?.();
    const seen = () => (Array.isArray(settings().creatorSeen) ? settings().creatorSeen : []);

    const maker = () => data?.creator.name || 'the creator';
    const bots = () => data?.bots || [];
    const support = () => data?.creator.support || '';

    function accept(raw) {
        const list = Array.isArray(raw?.bots) ? raw.bots : [];
        return {
            creator: { name: String(raw?.creator?.name || ''), support: httpsOnly(raw?.creator?.support) },
            // Chub bots are ordinary search results, so Discover already knows how to show and add them.
            bots: list.map((b) => (b.source === 'creator'
                ? { ...b, page: httpsOnly(b.page), art: `${API}/image?id=${encodeURIComponent(b.id)}&v=${encodeURIComponent(b.v)}` } : b)),
        };
    }

    async function load({ force = false } = {}) {
        if (!on()) {
            ticket += 1;
            loadedAt = 0;
            if (data) {
                data = null;
                changed();
            }
            return;
        }
        if (!force && Date.now() - loadedAt < FRESH) return;
        const mine = ++ticket;
        loadedAt = Date.now();
        try {
            const res = await fetch(`${API}?adult=${adultOn() ? 1 : 0}`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const next = accept(await res.json());
            if (mine !== ticket) return;
            data = next;
        } catch (err) {
            if (mine !== ticket) return;
            console.debug('[Nyaveller’s Tavern] No news from the creator:', err.message);
            // Keep what is already showing, unless it may hold something that was just switched off.
            if (force) data = null;
        }
        changed();
    }

    function changed() {
        const since = Date.now() - NEWS_DAYS * 86400000;
        const known = new Set(seen());
        news = !settings().creatorNews ? [] : bots()
            .filter((b) => b.added > since && b.added <= Date.now() + 86400000 && !known.has(keyOf(b)))
            .sort((a, b) => b.added - a.added);
        if (news.length) settings().creatorDot = true;
        paintStrip();
        paintSupport();
        listeners.forEach((fn) => fn());
        paintDot();
    }

    // ---------- the dot in the menu ----------
    function paintDot() {
        document.querySelectorAll('#velvet-rail [data-view="creator"]').forEach((b) => { b.hidden = !bots().length; });
        const show = Boolean(on() && settings().creatorNews && settings().creatorDot && data);
        document.querySelectorAll('#velvet-rail [data-view="creator"], #velvet-bottom-nav [data-view="discover"]').forEach((b) => {
            b.classList.toggle('has-news', show);
            if (show) b.setAttribute('aria-description', `New from ${maker()}`);
            else b.removeAttribute('aria-description');
        });
    }

    function visited() {
        if (!settings().creatorDot || !data) return;
        settings().creatorDot = false;
        markSeen();
        closeStrip();
        save();
        paintDot();
    }

    // ---------- the announcement in the library ----------
    function markSeen() {
        if (!news.length) return;
        settings().creatorSeen = [...new Set([...seen(), ...news.map(keyOf)])].slice(-200);
        news = [];
        save();
    }

    function closeStrip() {
        watcher?.disconnect();
        watcher = null;
        strip.hidden = true;
        strip.innerHTML = '';
    }

    function paintStrip() {
        if (!strip) return;
        const [bot, ...more] = news;
        if (!bot) {
            // One that is being read stays until it is closed, or until it is switched off.
            const still = strip.dataset.id && bots().some((b) => keyOf(b) === strip.dataset.id) && settings().creatorNews;
            if (!still) closeStrip();
            return;
        }
        const veil = (bot.adult || bot.unrated) && settings().discoverAdult !== 'show';
        strip.dataset.id = keyOf(bot);
        strip.className = `vc-news vv-tint${veil ? ' is-veiled' : ''}`;
        strip.innerHTML = `
            <span class="vv-mini-art vc-news-art"><img src="${escapeHtml(bot.source === 'creator' ? bot.art : bot.art ? `${PLUGIN}/image?url=${encodeURIComponent(bot.art)}` : FALLBACK_AVATAR)}" alt="" /></span>
            <div class="vc-news-text"><small>New from ${escapeHtml(maker())}${more.length ? `, and ${more.length} more` : ''}</small>
                <strong>${escapeHtml(bot.name)}</strong><p>${escapeHtml(stripHtml(bot.tagline).slice(0, 200))}</p></div>
            <button type="button" class="vv-btn" data-news="open"><span>Take a look</span></button>
            <button type="button" class="velvet-icon-btn vc-news-close" data-news="close" aria-label="Close this news">${icon('close')}</button>`;
        const img = strip.querySelector('img');
        img.addEventListener('error', () => { img.src = FALLBACK_AVATAR; }, { once: true });
        tintFromImage(strip, img);
        strip.hidden = false;
        // It counts as shown once it was really on the screen, not when the page was built.
        watcher?.disconnect();
        watcher = new IntersectionObserver((entries) => {
            if (!entries.some((e) => e.isIntersecting)) return;
            watcher?.disconnect();
            markSeen();
        }, { threshold: 0.6 });
        watcher.observe(strip);
    }

    function mountStrip(parent) {
        strip = document.createElement('aside');
        strip.className = 'vc-news';
        strip.setAttribute('aria-label', 'News from the creator');
        strip.hidden = true;
        parent.prepend(strip);
        strip.addEventListener('click', (e) => {
            const act = e.target.closest('[data-news]')?.dataset.news;
            if (!act) return;
            const bot = bots().find((b) => keyOf(b) === strip.dataset.id);
            markSeen();
            closeStrip();
            if (act === 'close') {
                settings().creatorDot = false;
                save();
                paintDot();
            } else if (bot) {
                ctxApi.setView('creator');
                ctxApi.previewOnline(bot);
            }
        });
    }

    // ---------- the support link in Settings ----------
    function paintSupport() {
        const row = document.querySelector('[data-creator-support]');
        if (!row) return;
        // With nothing to show, the whole part would only confuse. Someone who switched it off can still switch it on.
        const part = row.closest('[data-creator-part]');
        if (part) part.hidden = on() && !bots().length && !support();
        row.hidden = !support();
        const link = row.querySelector('a');
        if (support()) link.href = support();
        else link.removeAttribute('href');
    }

    return { load, bots, maker, support, mountStrip, visited, onChange: (fn) => listeners.add(fn), isOn: on };
}
