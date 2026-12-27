import * as core from '../../../../../script.js';
import { openAddBotModal } from './add-bot.js';
import { applyColor, colorFromUrl, tintFromImage } from './ambient.js';
import { HELPER_VERSION } from './brand.js';
import { icon } from './icons.js';
import { FALLBACK_AVATAR, escapeHtml, showToast } from './utils.js';

const API = '/api/plugins/velvet-discover';
const SORTS = [['trending', 'Trending'], ['popular', 'Popular'], ['new', 'New'], ['loved', 'Most loved']];
const SOURCES = [['all', 'All sites'], ['chub', 'Chub'], ['wyvern', 'Wyvern'], ['pygmalion', 'Pygmalion']];
const SOURCE_NAMES = Object.fromEntries(SOURCES);
const ADULT = [['hide', 'Hidden'], ['blur', 'Blurred'], ['show', 'Shown']];
const TAGS = ['Fantasy', 'Romance', 'Female', 'Male', 'Adventure', 'Slice of Life', 'Science Fiction', 'Horror', 'RPG', 'Comedy', 'Slow Burn',
    'Enemies to Lovers', 'Vampire', 'Monster', 'Royalty', 'Villain', 'Mystery', 'Supernatural', 'Anime', 'Game Characters', 'Scenario', 'Wholesome', 'Dominant', 'Non-Human'];

const CREATOR_ART = `${API}/creator/image?`;
const picture = (url, full = false) => (url?.startsWith(CREATOR_ART) ? `${url}${full ? '&full=1' : ''}` : url ? `${API}/image?url=${encodeURIComponent(url)}${full ? '&full=1' : ''}` : FALLBACK_AVATAR);
const compact = (n) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const keyOf = (x) => `${x.source}:${x.id}`.toLowerCase();

/** Untrusted card text to plain text. Parsed in an inert document, so nothing in it loads or runs. */
function plain(value, name = '') {
    const doc = new DOMParser().parseFromString(String(value || '').slice(0, 24000).replace(/\n/g, '<br>'), 'text/html');
    doc.querySelectorAll('script, style, noscript, template, iframe, svg').forEach((n) => n.remove());
    doc.querySelectorAll('br').forEach((n) => n.replaceWith('\n'));
    doc.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, tr, blockquote, hr').forEach((n) => n.append('\n'));
    return (doc.body?.textContent || '')
        .replace(/!\[[^\]\n]{0,300}\]\([^)\n]{0,2000}\)/g, '')
        .replace(/\[([^[\]\n]{1,300})\]\([^)\n]{0,2000}\)/g, '$1')
        .replace(/^[ \t]*(?:#{1,6}[ \t]+|[-*_=~]{3,}[ \t]*$)/gm, '')
        .replace(/\{\{char\}\}|<BOT>/gi, () => name || 'they')
        .replace(/\{\{user\}\}|<USER>/gi, 'you')
        .replace(/[\u2800\u200b-\u200f\u2060\ufeff]/g, '')
        .replace(/[ \t\u00a0]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
function oneLine(value, name, max = 240) {
    const text = plain(value, name).replace(/[*_`~]+/g, '').replace(/\s+/g, ' ').trim();
    return text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text;
}

/** Paragraphs with the usual roleplay marks: *action*, **stress** and "speech". */
function prose(text) {
    return escapeHtml(text).split(/\n{2,}/).map((p) => `<p>${p
        .replace(/\*\*([^*\n]{1,2000})\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*\n]{1,4000})\*/g, '<em>$1</em>')
        .replace(/(&quot;|“)([^\n“]{1,1500}?)(&quot;|”)/g, '<q>$1$2$3</q>')
        .replace(/\n/g, '<br>')}</p>`).join('');
}

/** Discover: browse public character libraries and add characters without leaving the app. */
export function createDiscoverView(ctxApi) {
    const lib = ctxApi.library;
    const state = { query: '', tag: '', sort: 'trending', source: 'all', only: false, page: 0, more: false };
    let items = [];
    /** The creator's own bots. They have the same shape as search results, but their own spot. */
    let featured = [];
    let started = false;
    let loading = false;
    let stalled = false;
    let oldHelper = false;
    let ticket = 0;
    let request = null;
    let owned = new Map();
    const busy = new Map();
    const roots = [];

    const el = document.createElement('section');
    el.id = 'velvet-discover';
    el.className = 'vv-page';
    el.setAttribute('aria-label', 'Discover');
    const options = (list) => list.map(([v, label]) => `<option value="${v}">${label}</option>`).join('');
    el.innerHTML = `
        <header class="vv-home-bar">
            <form class="vv-search" role="search" action="#">
                ${icon('search')}
                <input id="velvet-discover-search" type="search" enterkeyhint="search" autocomplete="off" placeholder="Search thousands of characters" aria-label="Search online characters" />
                <kbd>/</kbd>
            </form>
        </header>
        <div class="vv-home-body">
            <section class="vc-spot" aria-label="From the creator" hidden></section>
            <section class="vv-resume vd-spot" aria-label="Trending now" hidden></section>
            <div class="vv-filters">
                <div class="vv-filters-row">
                    <div class="vv-tabs" role="group" aria-label="Sort">${SORTS.map(([v, label]) => `<button type="button" data-sort="${v}">${label}</button>`).join('')}</div>
                    <div class="vv-filters-end">
                        <label class="vv-select"><select data-set="adult" aria-label="Adult characters">${ADULT.map(([v, l]) => `<option value="${v}">18+ ${l.toLowerCase()}</option>`).join('')}</select>${icon('chevronDown')}</label>
                        <label class="vv-select"><select data-set="source" aria-label="Site">${options(SOURCES)}</select>${icon('chevronDown')}</label>
                    </div>
                </div>
                <div class="vv-tagrow"><div class="vv-tagrow-scroll"></div></div>
            </div>
            <div class="vd-note" role="status" hidden></div>
            <div class="vv-grid vd-grid"></div>
        </div>`;

    roots.push(el);
    const $ = (s) => el.querySelector(s);
    const search = $('#velvet-discover-search');
    const grid = $('.vd-grid');
    const spot = $('.vd-spot');
    const own = $('.vc-spot');
    const note = $('.vd-note');
    const adultMode = () => ctxApi.getSettings().discoverAdult;
    const adultOn = () => adultMode() !== 'hide';
    const veiled = (item) => adultMode() === 'blur' && (item.adult || item.unrated);

    // ---------- what is already in the library ----------
    function indexOwned() {
        owned = new Map();
        for (const item of lib.getItems()) {
            if (item.type !== 'char') continue;
            const ext = item.raw?.data?.extensions || {};
            if (ext.velvet?.source && ext.velvet?.id) owned.set(keyOf(ext.velvet), item.key);
            if (ext.chub?.full_path) owned.set(`chub:${String(ext.chub.full_path).toLowerCase()}`, item.key);
            if (item.creator) owned.set(`by:${item.name}|${item.creator}`.toLowerCase(), item.key);
        }
    }
    const ownedKey = (item) => owned.get(keyOf(item)) || (item.creator ? owned.get(`by:${item.name}|${item.creator}`.toLowerCase()) : undefined);

    // ---------- rendering ----------
    function addButton(item, big = false) {
        if (item.free === false) return item.page ? `<a class="vv-btn vd-add is-character${big ? ' is-big' : ''}" href="${escapeHtml(item.page)}" target="_blank" rel="noopener noreferrer" aria-label="Get it on the creator's page: ${escapeHtml(item.name)}">${icon('link')}<span>${big ? 'Get it on their page' : 'Get it'}</span></a>` : '';
        const has = ownedKey(item);
        const working = busy.has(keyOf(item));
        const [name, label] = working ? ['refresh', 'Adding'] : has ? ['chat', 'Chat now'] : ['plus', big ? 'Add to my library' : 'Add'];
        return `<button type="button" class="vv-btn vd-add ${big ? 'is-big ' : ''}${has && !working ? 'is-owned' : 'is-character'}${working ? ' is-working' : ''}" data-add="${escapeHtml(keyOf(item))}" ${working ? 'disabled' : ''} aria-label="${label}: ${escapeHtml(item.name)}">${icon(name)}<span>${label}</span></button>`;
    }

    function stats(item) {
        const out = [];
        if (item.chats) out.push(`<span title="Chats">${icon('chat', 13)}${compact(item.chats)}</span>`);
        else if (item.downloads) out.push(`<span title="Downloads">${icon('arrowDown', 13)}${compact(item.downloads)}</span>`);
        if (item.likes) out.push(`<span title="Likes">${icon('heart', 13)}${compact(item.likes)}</span>`);
        if (item.tokens) out.push(`<span title="Card size">${compact(item.tokens)} tokens</span>`);
        return out.join('');
    }

    function cardHtml(item, { lead = false, mark = '', sharp = false } = {}) {
        const line = oneLine(item.tagline || item.blurb, item.name);
        const tags = item.tags.filter((t) => !/^nsfw$/i.test(t) && t.length < 24);
        return `
            <article class="vv-card vd-card vv-tint${lead ? ' is-lead' : ''}${veiled(item) ? ' is-veiled' : ''}" data-key="${escapeHtml(keyOf(item))}">
                <span class="vv-card-art"><img src="${escapeHtml(picture((sharp && item.big) || item.art))}" alt="" loading="lazy" decoding="async" /></span>
                <button type="button" class="vv-card-hit" aria-label="Preview ${escapeHtml(item.name)}"></button>
                ${item.adult ? '<span class="vd-adult">18+</span>' : ''}${mark ? `<span class="vc-new">${escapeHtml(mark)}</span>` : ''}
                <div class="vv-card-foot"><h3 class="vv-card-name">${escapeHtml(item.name)}</h3>
                <div class="vv-card-text">
                    <div class="vd-stats">${stats(item)}</div>
                    ${line ? `<p>${escapeHtml(line)}</p>` : ''}
                    ${tags.length ? `<div class="vv-tags">${tags.slice(0, 3).map((t) => `<button type="button" class="vv-tag" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('')}</div>` : ''}
                    ${addButton(item)}
                </div></div>
            </article>`;
    }

    function hydrate(root) {
        root.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => {
            if (img.src !== FALLBACK_AVATAR) img.src = FALLBACK_AVATAR;
        }, { once: true }));
        root.querySelectorAll('.vv-tint').forEach((node) => {
            if (!node.style.getPropertyValue('--ch')) tintFromImage(node, node.querySelector('img'));
        });
    }

    const skeletons = (n) => Array.from({ length: n }, () => '<div class="vd-skeleton" aria-hidden="true"></div>').join('');
    const message = (title, text, action = '', label = '') => `<div class="vv-empty"><h3>${title}</h3><p>${text}</p>${action ? `<button type="button" class="vv-btn is-primary" data-do="${action}">${label}</button>` : ''}</div>`;

    function renderSpot() {
        const picks = items.filter((i) => i.art && (i.tagline || i.blurb)).slice(0, 5);
        spot.hidden = !pristine() || state.sort !== 'trending' || picks.length < 5;
        if (spot.hidden) {
            spot.innerHTML = '';
            return;
        }
        const [top, ...rest] = picks;
        const veil = (i) => (veiled(i) ? ' is-veiled' : '');
        spot.innerHTML = `
            <article class="vv-hero vv-tint${veil(top)}" data-key="${escapeHtml(keyOf(top))}">
                <img class="vv-hero-wash" src="${escapeHtml(picture(top.big || top.art))}" alt="" />
                <span class="vv-hero-art"><img src="${escapeHtml(picture(top.big || top.art))}" alt="" /></span>
                <div class="vv-hero-text">
                    <h2>${escapeHtml(top.name)}</h2>
                    <div class="vv-hero-when">Trending now, by ${escapeHtml(top.creator || SOURCE_NAMES[top.source])}</div>
                    <p>${escapeHtml(oneLine(top.tagline || top.blurb, top.name, 230))}</p>
                    <div class="vv-hero-actions">${addButton(top)}<button type="button" class="vv-btn is-glass" data-do="peek"><span>Preview</span></button></div>
                </div>
            </article>
            <div class="vv-recents">${rest.map((i) => `
                <button type="button" class="vv-recent vv-tint${veil(i)}" data-key="${escapeHtml(keyOf(i))}">
                    <span class="vv-recent-art"><img src="${escapeHtml(picture(i.art))}" alt="" loading="lazy" /></span>
                    <span class="vv-recent-name">${escapeHtml(i.name)}</span>
                    <span class="vv-recent-when">${i.chats ? `${compact(i.chats)} chats` : escapeHtml(SOURCE_NAMES[i.source])}</span>
                </button>`).join('')}</div>`;
        hydrate(spot);
    }

    const pristine = () => !state.query && !state.tag && !state.only && state.source === 'all';
    function renderOwn() {
        featured = ctxApi.creator.bots();
        own.hidden = !featured.length || !pristine();
        if (own.hidden) {
            own.innerHTML = '';
            return;
        }
        const faces = featured.slice(0, 4);
        own.innerHTML = `
            <button type="button" class="vc-door vv-tint" data-do="creator">
                <img class="vc-door-wash" src="${escapeHtml(picture(faces[0].art))}" alt="" />
                <span class="vc-door-text"><small>From the creator of this look</small><strong>${escapeHtml(ctxApi.creator.maker())}</strong>
                    <span>${featured.length} ${featured.length === 1 ? 'bot' : 'bots'} to meet</span></span>
                <span class="vc-door-faces" aria-hidden="true">${faces.map((f) => `<span class="vv-card-art${veiled(f) ? ' is-blurred' : ''}"><img src="${escapeHtml(picture(f.art))}" alt="" /></span>`).join('')}</span>
                ${icon('chevronRight')}
            </button>`;
        hydrate(own);
    }

    function renderControls() {
        el.querySelectorAll('[data-sort]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sort === state.sort)));
        $('[data-set="adult"]').value = adultMode();
        $('[data-set="source"]').value = state.source;
        const custom = state.tag && !TAGS.some((t) => t.toLowerCase() === state.tag.toLowerCase());
        const chip = (t) => {
            const on = t.toLowerCase() === state.tag.toLowerCase();
            return `<button type="button" class="vv-tagchip${on ? ' is-in' : ''}" data-tag="${escapeHtml(t)}" aria-pressed="${on}"><span>${escapeHtml(t)}</span>${on ? icon('close', 12) : ''}</button>`;
        };
        const only = adultOn() && ['all', 'chub'].includes(state.source)
            ? `<button type="button" class="vv-tagchip${state.only ? ' is-in' : ''}" data-do="only" aria-pressed="${state.only}"><span>Only 18+</span></button>` : '';
        $('.vv-tagrow-scroll').innerHTML = only + (custom ? chip(state.tag) : '') + TAGS.map(chip).join('');
    }

    function renderNote(failed = []) {
        const adultless = adultOn() && ['wyvern', 'pygmalion'].includes(state.source);
        const text = oldHelper ? 'The Discover helper is older than this add-on. Run "Set up Discover" in its folder again, then restart SillyTavern.'
            : failed.length ? `${failed.join(' and ')} did not answer, so those results are missing.`
            : adultless ? `${SOURCE_NAMES[state.source]} only shows 18+ characters to its own members. Pick Chub to see them.` : '';
        note.textContent = text;
        note.hidden = !text;
    }

    const byKey = (key) => [...featured, ...items].find((i) => keyOf(i) === key);

    // ---------- loading ----------
    async function load(reset = false) {
        if (loading && !reset) return;
        if (reset) {
            state.page = 0;
            state.more = false;
            items = [];
            request?.abort();
            grid.innerHTML = skeletons(12);
            spot.hidden = true;
            renderNote();
        } else {
            grid.insertAdjacentHTML('beforeend', skeletons(6));
        }
        started = true;
        loading = true;
        stalled = false;
        el.querySelector('.vd-more')?.remove();
        const mine = ++ticket;
        request = new AbortController();
        const adult = adultOn();
        const params = new URLSearchParams({ q: state.query, tag: state.tag, sort: state.sort, source: state.source, page: String(state.page), adult: adult ? '1' : '0', only: adult && state.only ? '1' : '0' });
        try {
            const res = await fetch(`${API}/search?${params}`, { signal: request.signal });
            if (res.status === 404) throw Object.assign(new Error('missing'), { missing: true });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (mine !== ticket) return;
            oldHelper = (Number(data.helper) || 0) < HELPER_VERSION;
            const known = new Set(items.map(keyOf));
            const fresh = data.items.filter((i) => !known.has(keyOf(i)) && known.add(keyOf(i)));
            items.push(...fresh);
            if (!reset && !fresh.length && data.failed.length) throw new Error('No site answered');
            state.more = data.more && (fresh.length > 0 || state.page < 3);
            state.page += 1;
            indexOwned();
            grid.querySelectorAll('.vd-skeleton').forEach((n) => n.remove());
            if (reset) {
                grid.innerHTML = '';
                renderSpot();
            }
            const shown = reset && !spot.hidden ? new Set([...spot.querySelectorAll('[data-key]')].map((n) => n.dataset.key)) : new Set();
            grid.insertAdjacentHTML('beforeend', fresh.filter((i) => !shown.has(keyOf(i))).map(cardHtml).join(''));
            hydrate(grid);
            renderNote(data.failed);
            if (!items.length && (!state.more || data.failed.length)) {
                state.more = false;
                grid.innerHTML = data.refused ? message('No results', 'Discover does not search for that.')
                    : data.failed.length ? message('Could not load characters', 'The character sites did not answer. Check the connection on the computer and try again.', 'retry', 'Try again')
                        : message('Nothing found', 'Try a shorter search or a different tag.', 'reset', 'Clear search');
            }
        } catch (err) {
            if (mine !== ticket || err.name === 'AbortError') return;
            grid.querySelectorAll('.vd-skeleton').forEach((n) => n.remove());
            state.more = Boolean(items.length);
            stalled = true;
            if (!items.length) {
                grid.innerHTML = err.missing
                    ? message('Discover needs its helper', 'Searching character sites needs a small helper on the computer that runs SillyTavern. Open the folder of this add-on, run "Set up Discover", then restart SillyTavern. Until then you can add characters from a link or a file.', 'add', 'Add from a link or file')
                    : message('Could not load characters', 'The computer running SillyTavern did not answer.', 'retry', 'Try again');
            }
            else grid.insertAdjacentHTML('afterend', '<button type="button" class="vv-btn vd-more" data-do="more">Could not load more. Try again</button>');
        } finally {
            if (mine === ticket) {
                loading = false;
                // A filtered page can be too short to push the sentinel off screen.
                if (!stalled) setTimeout(loadIfNear, 50);
            }
        }
    }

    function loadIfNear() {
        if (!started || !state.more || loading || stalled || ctxApi.getView() !== 'discover') return;
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 900) load();
    }

    function restart() {
        renderControls();
        renderOwn();
        load(true);
    }

    // ---------- adding ----------
    function paintButtons(item) {
        for (const root of [...roots, document.getElementById('velvet-modal-root')]) {
            root?.querySelectorAll('[data-add]').forEach((b) => {
                if (b.dataset.add === keyOf(item)) b.outerHTML = addButton(item, b.classList.contains('is-big'));
            });
        }
    }

    /** Some cards only turn out to be off limits once their full text is read. */
    function forget(item) {
        items = items.filter((i) => i !== item);
        featured = featured.filter((i) => i !== item);
        el.querySelectorAll('.vv-card[data-key]').forEach((n) => n.dataset.key === keyOf(item) && n.remove());
    }

    async function add(item) {
        const key = keyOf(item);
        if (busy.has(key)) return;
        if (document.body.classList.contains('velvet-generating')) {
            showToast('Wait for the current reply to finish, then add them', 'info');
            return;
        }
        busy.set(key, true);
        paintButtons(item);
        try {
            const headers = ctxApi.getContext().getRequestHeaders();
            const res = await fetch(`${API}/download`, { method: 'POST', headers, body: JSON.stringify({ source: item.source, id: item.id, adult: item.adult ? '1' : '0' }) });
            if (!res.ok) {
                if (res.status === 451) forget(item);
                throw new Error((await res.json().catch(() => null))?.error || 'The download did not finish. Try again in a moment.');
            }
            const form = new FormData();
            form.append('avatar', new File([await res.blob()], 'character.png', { type: 'image/png' }));
            form.append('file_type', 'png');
            const { 'Content-Type': _omit, ...upload } = headers;
            const saved = await fetch('/api/characters/import', { method: 'POST', headers: upload, body: form });
            const result = saved.ok ? await saved.json() : null;
            if (!result?.file_name) throw new Error('SillyTavern could not read that character.');
            await core.getCharacters();
            indexOwned();
            owned.set(key, `char:${result.file_name}.png`);
            showToast(`${item.name} is in your library`, 'success');
        } catch (err) {
            console.warn('[Nyaveller’s Tavern] Could not add character:', err);
            showToast(err.message, 'error');
        } finally {
            busy.delete(key);
            paintButtons(item);
        }
    }

    function press(item) {
        const has = ownedKey(item);
        const mine = has && lib.getItem(has);
        if (!mine) return add(item);
        ctxApi.closeModal();
        return lib.open(mine);
    }

    // ---------- preview ----------
    function preview(item) {
        const mine = item.source === 'creator';
        const tabs = item.free === false ? [] : [['about', 'About'], ['opening', 'Opening'], ['definition', 'Definition']];
        let card = null;
        let tab = 'about';
        let opening = 0;
        const root = ctxApi.openModal({
            className: `velvet-modal vd-sheet vv-tint${veiled(item) ? ' is-veiled' : ''}`,
            isSheet: true,
            html: `
                <button type="button" class="velvet-modal-close" data-close aria-label="Close">${icon('close')}</button>
                <div class="vd-sheet-scroll">
                    <div class="vd-sheet-top">
                        <img class="vd-sheet-wash" src="${escapeHtml(picture(item.art))}" alt="" />
                        <button type="button" class="vv-card-art vd-sheet-art" aria-label="${veiled(item) ? 'Show picture' : 'Picture'}"><img src="${escapeHtml(picture(item.art))}" alt="" /></button>
                        <div class="vd-sheet-head">
                            <h2>${escapeHtml(item.name)}</h2>
                            <div class="vd-sheet-by">${mine ? `From the creator${item.creator ? `, ${escapeHtml(item.creator)}` : ''}` : `${item.creator ? `by ${escapeHtml(item.creator)}, ` : ''}${escapeHtml(SOURCE_NAMES[item.source])}`}</div>
                            <div class="vd-stats">${item.adult ? '<b>18+</b>' : ''}${stats(item)}</div>
                        </div>
                    </div>
                    <div class="vd-sheet-body">
                        ${item.tagline ? `<p class="vd-tagline">${escapeHtml(oneLine(item.tagline, item.name, 500))}</p>` : ''}
                        <div class="vv-tags">${item.tags.slice(0, 14).map((t) => `<button type="button" class="vv-tag" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('')}</div>
                        ${tabs.length ? `<div class="vv-tabbar" role="tablist">${tabs.map(([id, label]) => `<button type="button" role="tab" data-tab="${id}">${label}</button>`).join('')}</div>` : ''}
                        <div class="vd-sheet-text" role="tabpanel"></div>
                    </div>
                </div>
                <div class="vd-sheet-foot">${addButton(item, true)}</div>`,
            onMount: (dialog, close) => dialog.addEventListener('click', (e) => {
                if (e.target.closest('[data-close]')) return close();
                if (e.target.closest('[data-add]')) return press(item);
                if (e.target.closest('.vd-sheet-art')) return dialog.classList.toggle('is-veiled', veiled(item) && !dialog.classList.contains('is-veiled'));
                const t = e.target.closest('[data-tab]');
                if (t) {
                    tab = t.dataset.tab;
                    return paint();
                }
                const o = e.target.closest('[data-opening]');
                if (o) {
                    opening = Number(o.dataset.opening);
                    return paint();
                }
                const tag = e.target.closest('[data-tag]');
                if (tag) {
                    close();
                    showTag(tag.dataset.tag);
                }
                return undefined;
            }),
        });
        const body = root.querySelector('.vd-sheet-text');

        function paint() {
            root.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
            if (!card) {
                body.innerHTML = '<div class="vd-lines" aria-label="Loading"><i></i><i></i><i></i><i></i></div>';
                return;
            }
            if (card.error) {
                body.innerHTML = `<p class="vv-dim">${escapeHtml(card.error)}</p>`;
                return;
            }
            if (tab === 'about') {
                const about = plain(card.notes, card.name) || plain(item.blurb, card.name);
                const scenario = plain(card.scenario, card.name);
                body.innerHTML = `${about ? prose(about) : item.free === false ? '' : '<p class="vv-dim">The creator left no notes.</p>'}
                    ${scenario ? `<h3>Scenario</h3>${prose(scenario)}` : ''}
                    ${card.lore ? `<p class="vv-dim">Comes with a lorebook of ${card.lore} ${card.lore === 1 ? 'entry' : 'entries'}.</p>` : ''}
                    ${card.page && item.free !== false ? `<p><a href="${escapeHtml(card.page)}" target="_blank" rel="noopener noreferrer">${mine ? 'See its page' : `See it on ${escapeHtml(SOURCE_NAMES[item.source])}`}</a></p>` : ''}`;
            } else if (tab === 'opening') {
                const n = card.greetings.length;
                body.innerHTML = n ? `${n > 1 ? `<div class="vv-openings">${card.greetings.map((_, i) => `<button type="button" data-opening="${i}" aria-pressed="${i === opening}" aria-label="Opening ${i + 1}">${i + 1}</button>`).join('')}</div>` : ''}
                    <div class="vd-opening">${prose(plain(card.greetings[opening], card.name))}</div>` : '<p class="vv-dim">This card has no opening message.</p>';
            } else {
                const text = [card.description, card.personality].map((t) => plain(t, card.name)).filter(Boolean).join('\n\n');
                body.innerHTML = text ? prose(text) : '<p class="vv-dim">This card has no written definition.</p>';
            }
        }

        paint();
        colorFromUrl(picture(item.art)).then((c) => applyColor(root, c));
        fetch(`${API}/card?${new URLSearchParams({ source: item.source, id: item.id, adult: item.adult ? '1' : '0' })}`)
            .then(async (res) => {
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw Object.assign(new Error(data.error || 'The preview could not load.'), { status: res.status });
                return data;
            })
            .then((data) => {
                card = data;
                const img = root.querySelector('.vd-sheet-art img');
                if (data.art || mine) {
                    const full = new Image();
                    full.onload = () => { img.src = full.src; };
                    full.src = picture(mine ? item.art : data.art, true);
                }
            })
            .catch((err) => {
                card = { error: err.message };
                if (err.status === 451) {
                    root.querySelector('.vd-sheet-foot')?.remove();
                    forget(item);
                }
            })
            .finally(() => root.isConnected && paint());
    }

    function showTag(tag) {
        state.query = '';
        search.value = '';
        state.tag = tag;
        ctxApi.setView('discover');
        el.scrollTop = 0;
        restart();
    }

    // ---------- events ----------
    let timer = 0;
    const runSearch = () => {
        clearTimeout(timer);
        const next = search.value.trim();
        if (next === state.query) return;
        state.query = next;
        if (next && state.sort === 'trending') state.sort = 'popular';
        else if (!next && state.sort === 'popular') state.sort = 'trending';
        restart();
    };
    search.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(runSearch, 550);
    });
    $('form').addEventListener('submit', (e) => {
        e.preventDefault();
        runSearch();
        search.blur();
    });
    el.addEventListener('change', (e) => {
        const set = e.target.dataset?.set;
        if (set === 'source') state.source = e.target.value;
        else if (set === 'adult') ctxApi.setSetting('discoverAdult', e.target.value);
        else return;
        if (!adultOn() || !['all', 'chub'].includes(state.source)) state.only = false;
        restart();
    });
    el.addEventListener('click', (e) => {
        const act = e.target.closest('[data-do]')?.dataset.do;
        if (act === 'retry') return restart();
        if (act === 'more') return load();
        if (act === 'add') return openAddBotModal(ctxApi);
        if (act === 'creator') return ctxApi.setView('creator');
        if (act === 'only') {
            state.only = !state.only;
            return restart();
        }
        if (act === 'reset') {
            state.query = '';
            state.tag = '';
            state.sort = 'trending';
            search.value = '';
            return restart();
        }
        const sort = e.target.closest('[data-sort]');
        if (sort) {
            state.sort = sort.dataset.sort;
            return restart();
        }
        const tag = e.target.closest('[data-tag]');
        if (tag) {
            const same = tag.dataset.tag.toLowerCase() === state.tag.toLowerCase();
            state.tag = same ? '' : tag.dataset.tag;
            if (tag.closest('.vd-card')) el.scrollTop = 0;
            return restart();
        }
        const item = byKey(e.target.closest('[data-key]')?.dataset.key);
        if (!item) return undefined;
        return e.target.closest('[data-add]') ? press(item) : e.target.closest('button') || e.target.closest('.vv-hero-art') ? preview(item) : undefined;
    });

    ctxApi.creator.onChange(() => {
        indexOwned();
        renderOwn();
    });

    let near = 0;
    el.addEventListener('scroll', () => {
        near ||= setTimeout(() => {
            near = 0;
            loadIfNear();
        }, 120);
    }, { passive: true });

    return {
        element: el,
        refresh: () => {
            if (!started) return restart();
            // Characters may have been added or deleted elsewhere since the last visit.
            indexOwned();
            [...featured, ...items].forEach(paintButtons);
            return undefined;
        },
        syncSettings: () => {
            if (!started) return;
            const select = $('[data-set="adult"]');
            if (select.value !== adultMode()) restart();
        },
        preview, press, addButton, cardHtml, hydrate, picture, veiled, keyOf,
        /** Another page that shows these cards, so their buttons stay right. */
        attach: (root) => roots.push(root),
        showTag,
        focusSearch: () => {
            search.focus();
            search.select();
        },
    };
}
