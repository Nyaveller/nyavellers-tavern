import { tintFromImage } from './ambient.js';
import { icon } from './icons.js';
import { morph } from './morph.js';
import { FALLBACK_AVATAR, escapeHtml, formatRelativeTime } from './utils.js';

const BATCH = 60;
const QUICK_TAGS = 16;

const VIEWS = [
    { id: 'all', label: 'All' },
    { id: 'favorites', label: 'Favorites' },
    { id: 'chatted', label: 'Chatted' },
    { id: 'new', label: 'Not tried yet' },
    { id: 'groups', label: 'Groups' },
];

const SORTS = [
    { id: 'recent', label: 'Last chatted' },
    { id: 'newest', label: 'Newest added' },
    { id: 'most-chats', label: 'Most chatted' },
    { id: 'name-asc', label: 'Name A to Z' },
];

/** One in eleven gets the big frame, never when there is too little around it to fill the rows. */
const isLead = (i) => i % 11 === 4;

/** Library: pick up the last chat, then browse every character by view, tags and search. */
export function createHomeView(ctxApi) {
    const lib = ctxApi.library;
    const state = { query: '', view: 'all', include: new Set(), exclude: new Set(), shown: BATCH };
    let filtered = [];

    const el = document.createElement('section');
    el.id = 'velvet-home';
    el.className = 'vv-page';
    el.setAttribute('aria-label', 'Library');
    el.innerHTML = `
        <header class="vv-home-bar">
            <h1 class="vv-greet"></h1>
            <label class="vv-search">
                ${icon('search')}
                <input id="velvet-search" type="search" autocomplete="off" placeholder="Search names, tags, creators" aria-label="Search characters" />
                <kbd>/</kbd>
            </label>
            <button type="button" class="vv-btn" data-do="surprise" title="Open a random character from what is showing">${icon('shuffle')}<span>Surprise me</span></button>
            <button type="button" class="vv-btn is-primary" data-do="add">${icon('plus')}<span>Add character</span></button>
        </header>
        <div class="ve-nudge"><span><strong>Characters can’t answer yet</strong> They need an AI to write their replies.</span><button type="button" class="vv-btn is-primary" data-do="ai">Connect an AI</button></div>
        <section class="vs-stage vv-tint" aria-label="Continue chatting" hidden>
            <div class="vs-pics" aria-hidden="true"></div>
            <div class="vs-copy"></div>
            <div class="vs-strip" role="group" aria-label="Choose who is on stage"></div>
        </section>
        <div class="vv-home-body">
            <div class="vv-filters">
                <div class="vv-filters-row">
                    <div class="vv-tabs" role="group" aria-label="Show"></div>
                    <span class="vv-count" aria-live="polite"></span>
                    <div class="vv-filters-end">
                        <label class="vv-select">${icon('chevronDown')}
                            <select data-do="sort" aria-label="Sort by">${SORTS.map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}</select>
                        </label>
                        <div class="vv-seg" role="group" aria-label="Card size">
                            <button type="button" data-size="detailed" title="Cards with descriptions" aria-label="Cards with descriptions">${icon('layoutClassic')}</button>
                            <button type="button" data-size="gallery" title="Pictures only" aria-label="Pictures only">${icon('image')}</button>
                        </div>
                    </div>
                </div>
                <div class="vv-tagrow">
                    <button type="button" class="vv-tagchip is-menu" data-do="tags" aria-expanded="false">${icon('tag', 14)}<span>All tags</span></button>
                    <div class="vv-tagrow-scroll"></div>
                </div>
                <div class="vv-tagmenu" hidden>
                    <input type="search" placeholder="Find a tag" aria-label="Find a tag" />
                    <p>Click a tag to show only it. Click again to hide it. A third click clears it.</p>
                    <div class="vv-tagmenu-list"></div>
                </div>
            </div>
            <div class="vv-grid"></div>
            <div class="vv-sentinel" aria-hidden="true"></div>
        </div>
    `;

    const $ = (s) => el.querySelector(s);
    const search = $('#velvet-search');
    const grid = $('.vv-grid');
    const stage = $('.vs-stage');
    let cast = [];
    let starKey = '';
    let starArt = '';
    const tabs = $('.vv-tabs');
    const tagRow = $('.vv-tagrow-scroll');
    const tagMenu = $('.vv-tagmenu');
    const tagFind = tagMenu.querySelector('input');
    const tagList = $('.vv-tagmenu-list');
    const tagBtn = $('[data-do="tags"]');
    const sortEl = $('[data-do="sort"]');

    // ---------- data ----------
    function tagCounts(items) {
        const map = new Map();
        for (const item of items) {
            for (const tag of item.tags) {
                const key = tag.toLowerCase();
                const entry = map.get(key) || { key, label: tag, n: 0 };
                entry.n += 1;
                map.set(key, entry);
            }
        }
        return [...map.values()].sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
    }

    function applyFilters(items) {
        const words = state.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const out = items.filter((item) => {
            if (state.view === 'favorites' && !item.fav) return false;
            if (state.view === 'chatted' && !item.hasChats) return false;
            if (state.view === 'new' && item.hasChats) return false;
            if (state.view === 'groups' && item.type !== 'group') return false;
            const tags = item.tags.map((t) => t.toLowerCase());
            for (const t of state.include) if (!tags.includes(t)) return false;
            for (const t of state.exclude) if (tags.includes(t)) return false;
            if (!words.length) return true;
            const hay = `${item.name} ${item.creator} ${tags.join(' ')} ${item.snippet}`.toLowerCase();
            return words.every((w) => hay.includes(w));
        });
        const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
        const q = words.join(' ');
        const rank = (i) => (q && i.name.toLowerCase().startsWith(q) ? 2 : q && i.name.toLowerCase().includes(q) ? 1 : 0);
        const sorters = {
            recent: (a, b) => b.lastChat - a.lastChat || Number(b.fav) - Number(a.fav) || byName(a, b),
            newest: (a, b) => b.added - a.added || byName(a, b),
            'most-chats': (a, b) => b.chatSize - a.chatSize || b.lastChat - a.lastChat || byName(a, b),
            'name-asc': byName,
        };
        const sorter = sorters[ctxApi.getSettings().librarySort] || sorters.recent;
        return out.sort((a, b) => rank(b) - rank(a) || sorter(a, b));
    }

    // ---------- rendering ----------
    function art(item, cls) {
        if (item.collage?.length > 1) {
            return `<span class="${cls} is-collage">${item.collage.map((u) => `<img src="${escapeHtml(u)}" alt="" loading="lazy" decoding="async" />`).join('')}</span>`;
        }
        return `<span class="${cls}"><img src="${escapeHtml(item.art)}" alt="" loading="lazy" decoding="async" /></span>`;
    }

    function cardHtml(item, i) {
        const facts = [];
        if (item.type === 'group') facts.push(`${item.raw.members?.length || 0} members`);
        else if (item.creator) facts.push(`by ${item.creator}`);
        if (item.lastChat) facts.push(formatRelativeTime(item.lastChat));
        return `
            <article class="vv-card vv-tint${isLead(i) ? ' is-lead' : ''}${lib.isVeiled(item) ? ' is-veiled' : ''}" data-key="${escapeHtml(item.key)}">
                ${art(item, 'vv-card-art')}
                <button type="button" class="vv-card-hit" aria-label="${escapeHtml(item.name)}"></button>
                <div class="vv-card-tools">
                    ${item.type === 'char' ? `<button type="button" data-card="fav" class="${item.fav ? 'is-on' : ''}" aria-pressed="${item.fav}" aria-label="Favorite ${escapeHtml(item.name)}" title="Favorite">${icon(item.fav ? 'heartFilled' : 'heart')}</button>` : ''}
                    <button type="button" data-card="chat" aria-label="Chat with ${escapeHtml(item.name)}" title="${item.hasChats ? 'Continue chat' : 'Start chat'}">${icon('chat')}</button>
                </div>
                <div class="vv-card-foot"><h3 class="vv-card-name">${escapeHtml(item.name)}</h3>
                <div class="vv-card-text">
                    ${facts.length ? `<div class="vv-card-facts">${facts.map((f) => `<span>${escapeHtml(f)}</span>`).join('')}</div>` : ''}
                    ${item.snippet ? `<p>${escapeHtml(item.snippet)}</p>` : ''}
                    ${item.tags.length ? `<div class="vv-tags">${item.tags.slice(0, 3).map((t) => `<button type="button" class="vv-tag" data-tag="${escapeHtml(t.toLowerCase())}">${escapeHtml(t)}</button>`).join('')}${item.tags.length > 3 ? `<span class="vv-tag is-more">+${item.tags.length - 3}</span>` : ''}</div>` : ''}
                </div></div>
            </article>`;
    }

    function hydrateArt(root) {
        root.querySelectorAll('img').forEach((img) => {
            img.addEventListener('error', () => {
                if (img.src !== FALLBACK_AVATAR) img.src = FALLBACK_AVATAR;
            }, { once: true });
        });
        root.querySelectorAll('.vv-tint').forEach((node) => {
            if (node.style.getPropertyValue('--ch')) return;
            tintFromImage(node, node.querySelector('img'));
        });
    }

    const pristine = () => !state.query && state.view === 'all' && !state.include.size && !state.exclude.size;

    function renderGreeting() {
        const hour = new Date().getHours();
        const part = hour < 5 ? 'Up late' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
        const name = String(ctxApi.getContext()?.name1 || '').trim();
        $('.vv-greet').textContent = name && !/^(user|you)$/i.test(name) ? `${part}, ${name}` : part;
    }

    /** Who can stand on the stage: recent chats first, then favorites and new arrivals. */
    function casting() {
        const seen = new Set();
        const take = (r) => !seen.has(r.key) && seen.add(r.key);
        const chats = lib.getRecents().filter(take).slice(0, 8);
        if (chats.length >= 5) return chats;
        const rest = lib.getItems().sort((a, b) => Number(b.fav) - Number(a.fav) || b.added - a.added).map((item) => ({ key: item.key, item })).filter(take);
        return [...chats, ...rest].slice(0, 6);
    }

    /** The last message, or their own introduction, with its speech and actions coloured as in the chat. */
    function lineHtml(r) {
        if (ctxApi.getSettings().veil === 'all') return '';
        if (!r.last) return r.item.snippet ? `<p>${escapeHtml(r.item.snippet)}</p>` : '';
        const text = r.last.replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]*>/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim().slice(0, 900);
        try {
            return ctxApi.getContext().messageFormatting(text, r.item.name, false, false, -1);
        } catch {
            return `<p>${escapeHtml(text)}</p>`;
        }
    }

    function showStar(i, step = 0) {
        const r = cast[i];
        if (!r) return;
        const { item } = r;
        const moving = starKey && starKey !== r.key;
        starKey = r.key;
        stage.classList.toggle('is-veiled', lib.isVeiled(item));
        stage.style.setProperty('--n', String(Math.min(16, Math.max(5, ...item.name.split(/[\s-]+/).map((w) => w.length)))));

        const pics = $('.vs-pics');
        const faces = item.collage?.length > 1 ? item.collage.slice(0, 3) : [item.art];
        if (starArt !== faces.join()) {
            starArt = faces.join();
            const pic = document.createElement('div');
            pic.className = `vs-pic${faces.length > 1 ? ` is-cast is-${faces.length}` : ''}`;
            pic.innerHTML = faces.map((u) => `<img src="${escapeHtml(u)}" alt="" />`).join('');
            const old = [...pics.children];
            pics.append(pic);
            hydrateArt(pic);
            stage.style.removeProperty('--ch');
            tintFromImage(stage, pic.querySelector('img'));
            const clear = () => old.forEach((n) => n.remove());
            if (moving && pic.animate && !document.body.classList.contains('velvet-calm') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                pic.animate([{ opacity: 0, transform: `translateX(${step * 7}%) scale(1.05)` }, { opacity: 1, transform: 'none' }], { duration: 620, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
                old.forEach((n) => n.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${step * -5}%)` }], { duration: 420, easing: 'ease-out', fill: 'forwards' }));
                setTimeout(clear, 430);
            } else clear();
        }

        const when = r.time ? `${formatRelativeTime(r.time)}, ${r.count} ${r.count === 1 ? 'message' : 'messages'}` : item.creator ? `by ${item.creator}` : 'You have not talked yet';
        const copy = $('.vs-copy');
        copy.innerHTML = `
            <h2 class="vs-name">${escapeHtml(item.name)}</h2>
            <div class="vs-when">${escapeHtml(when)}</div>
            <div class="vs-line">${lineHtml(r)}</div>
            <div class="vs-actions">
                <button type="button" class="vv-btn is-character is-big" data-stage="open">${icon('chat')}<span>${r.time || item.hasChats ? 'Continue' : 'Start chat'}</span></button>
                <button type="button" class="vv-btn is-glass is-big" data-stage="page">${icon('userPortrait')}<span>Their page</span></button>
            </div>`;
        if (moving) copy.classList.remove('is-in');
        if (moving) void copy.offsetWidth;
        copy.classList.add('is-in');
        stage.querySelectorAll('[data-star]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.star) === i)));
        const chosen = stage.querySelector(`[data-star="${i}"]`);
        const strip = $('.vs-strip');
        if (chosen) strip.scrollTo({ left: chosen.offsetLeft - strip.clientWidth / 2 + chosen.offsetWidth / 2, behavior: moving ? 'smooth' : 'auto' });
        ctxApi.starChanged?.();
    }

    function renderStage() {
        cast = casting();
        stage.hidden = !cast.length || !pristine();
        el.classList.toggle('has-stage', !stage.hidden);
        if (stage.hidden) return;
        const strip = $('.vs-strip');
        strip.innerHTML = cast.map((r, i) => `
            <button type="button" class="vs-face vv-tint${lib.isVeiled(r.item) ? ' is-veiled' : ''}" data-star="${i}" aria-label="${escapeHtml(r.item.name)}" title="${escapeHtml(r.item.name)}">
                ${(r.item.collage?.length > 1 ? r.item.collage.slice(0, 2) : [r.item.art]).map((u) => `<img src="${escapeHtml(u)}" alt="" loading="lazy" />`).join('')}</button>`).join('');
        strip.hidden = cast.length < 2;
        hydrateArt(strip);
        showStar(Math.max(0, cast.findIndex((r) => r.key === starKey)));
    }

    function stepStar(by) {
        const at = cast.findIndex((r) => r.key === starKey);
        if (cast.length > 1) showStar((at + by + cast.length) % cast.length, by);
    }

    const openStar = (how) => {
        const r = cast.find((x) => x.key === starKey);
        if (!r) return;
        morph.from(stage.querySelector('.vs-pic:last-child img'));
        if (how === 'page') ctxApi.openProfile(r.key);
        else lib.open(r.item, r.file ? { file: r.file } : {});
    };

    function tagState(key) {
        return state.include.has(key) ? 'in' : state.exclude.has(key) ? 'out' : '';
    }

    function chip({ key, label, n }) {
        const s = tagState(key);
        const say = s === 'in' ? 'showing only' : s === 'out' ? 'hidden' : 'off';
        return `<button type="button" class="vv-tagchip${s ? ` is-${s}` : ''}" data-tag="${escapeHtml(key)}" aria-label="${escapeHtml(label)}, ${say}">${s === 'out' ? icon('minus', 12) : ''}<span>${escapeHtml(label)}</span><small>${n}</small></button>`;
    }

    function renderTags(items) {
        const counts = tagCounts(items);
        const known = new Set(counts.map((c) => c.key));
        for (const set of [state.include, state.exclude]) for (const t of set) if (!known.has(t)) set.delete(t);
        const active = counts.filter((c) => tagState(c.key));
        const rest = counts.filter((c) => !tagState(c.key)).slice(0, QUICK_TAGS);
        const clear = active.length ? '<button type="button" class="vv-tagchip is-clear" data-do="clear-tags"><span>Clear tags</span></button>' : '';
        tagRow.innerHTML = active.map(chip).join('') + clear + rest.map(chip).join('');
        $('.vv-tagrow').hidden = !counts.length;
        const find = tagFind.value.trim().toLowerCase();
        const list = counts.filter((c) => c.key.includes(find));
        tagList.innerHTML = list.length ? list.map(chip).join('') : '<p>No tag matches that.</p>';
    }

    function renderGrid() {
        const cardStyle = ctxApi.getSettings().cardStyle;
        grid.classList.toggle('is-gallery', cardStyle === 'gallery');
        grid.innerHTML = filtered.slice(0, state.shown).map((item, i) => cardHtml(item, i)).join('');
        hydrateArt(grid);
    }

    function empty(title, text, action, label) {
        grid.innerHTML = `<div class="vv-empty"><h3>${title}</h3><p>${text}</p><button type="button" class="vv-btn is-primary" data-do="${action}">${label}</button></div>`;
    }

    function refresh() {
        const items = lib.getItems();
        const settings = ctxApi.getSettings();
        const hasGroups = items.some((i) => i.type === 'group');
        if (state.view === 'groups' && !hasGroups) state.view = 'all';
        tabs.innerHTML = VIEWS.filter((v) => v.id !== 'groups' || hasGroups)
            .map((v) => `<button type="button" data-view-tab="${v.id}" aria-pressed="${state.view === v.id}">${v.label}</button>`).join('');
        sortEl.value = settings.librarySort;
        el.querySelectorAll('[data-size]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.size === settings.cardStyle)));
        filtered = applyFilters(items);
        $('.vv-count').textContent = filtered.length === items.length
            ? `${items.length} ${items.length === 1 ? 'character' : 'characters'}`
            : `${filtered.length} of ${items.length}`;
        renderGreeting();
        renderStage();
        renderTags(items);
        if (!items.length) empty('No characters yet', 'Browse thousands of characters and add one with a tap.', 'discover', 'Find characters');
        else if (!filtered.length) empty('Nothing matches', 'No character fits this search and these filters together.', 'reset', 'Clear search and filters');
        else renderGrid();
    }

    function changed() {
        state.shown = BATCH;
        refresh();
    }

    function cycleTag(key) {
        if (state.include.delete(key)) state.exclude.add(key);
        else if (!state.exclude.delete(key)) state.include.add(key);
        changed();
    }

    function setTagMenu(open) {
        tagMenu.hidden = !open;
        tagBtn.setAttribute('aria-expanded', String(open));
        if (open) tagFind.focus();
        else tagFind.value = '';
    }

    function showTag(tag) {
        reset(false);
        state.include.add(tag.toLowerCase());
        ctxApi.setView('home');
        el.scrollTop = 0;
    }

    function reset(render = true) {
        state.query = '';
        search.value = '';
        state.view = 'all';
        state.include.clear();
        state.exclude.clear();
        if (render) changed();
    }

    function surprise() {
        const pool = filtered.length ? filtered : lib.getItems();
        if (pool.length) ctxApi.openProfile(pool[Math.floor(Math.random() * pool.length)].key);
    }

    // ---------- events ----------
    let searchTimer = 0;
    search.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            state.query = search.value;
            changed();
        }, 90);
    });
    tagFind.addEventListener('input', () => renderTags(lib.getItems()));
    sortEl.addEventListener('change', () => {
        ctxApi.setSetting('librarySort', sortEl.value);
        changed();
    });

    el.addEventListener('click', async (e) => {
        const act = e.target.closest('[data-do]')?.dataset.do;
        if (act === 'add') return ctxApi.openAddBotModal();
        if (act === 'ai') return ctxApi.openAI();
        if (act === 'discover') return ctxApi.setView('discover');
        if (act === 'surprise') return surprise();
        if (act === 'reset') return reset();
        if (act === 'tags') return setTagMenu(tagMenu.hidden);
        if (act === 'clear-tags') {
            state.include.clear();
            state.exclude.clear();
            return changed();
        }
        const tab = e.target.closest('[data-view-tab]');
        if (tab) {
            state.view = tab.dataset.viewTab;
            return changed();
        }
        const size = e.target.closest('[data-size]');
        if (size) {
            ctxApi.setSetting('cardStyle', size.dataset.size);
            return refresh();
        }
        const card = e.target.closest('.vv-card');
        const tag = e.target.closest('[data-tag]');
        if (tag) {
            if (!card) return cycleTag(tag.dataset.tag);
            state.exclude.delete(tag.dataset.tag);
            state.include.add(tag.dataset.tag);
            return changed();
        }
        if (!card) return undefined;
        const item = lib.getItem(card.dataset.key);
        if (!item) return undefined;
        const tool = e.target.closest('[data-card]');
        if (tool?.dataset.card !== 'fav') morph.from(card.querySelector('.vv-card-art img'));
        if (tool?.dataset.card === 'fav') {
            const on = await lib.toggleFavorite(item);
            tool.classList.toggle('is-on', on);
            tool.setAttribute('aria-pressed', String(on));
            tool.innerHTML = icon(on ? 'heartFilled' : 'heart');
            if (state.view === 'favorites') changed();
            return undefined;
        }
        if (tool?.dataset.card === 'chat' || (e.target.closest('.vv-card-hit') && ctxApi.getSettings().cardClick === 'chat')) return lib.open(item);
        if (e.target.closest('.vv-card-hit')) return ctxApi.openProfile(item.key);
        return undefined;
    });

    stage.addEventListener('click', (e) => {
        const star = e.target.closest('[data-star]');
        if (star) {
            const i = Number(star.dataset.star);
            const at = cast.findIndex((r) => r.key === starKey);
            if (i === at) openStar('open');
            else showStar(i, i > at ? 1 : -1);
            return;
        }
        const how = e.target.closest('[data-stage]')?.dataset.stage;
        if (how) openStar(how);
    });
    stage.addEventListener('keydown', (e) => {
        if (!e.target.matches('[data-star]') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        stepStar(e.key === 'ArrowRight' ? 1 : -1);
        stage.querySelector('[aria-pressed="true"]')?.focus();
    });
    // Swipe between them on a phone; the strip scrolls by itself.
    let touch = null;
    stage.addEventListener('touchstart', (e) => {
        touch = e.touches.length === 1 && !e.target.closest('.vs-strip') ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    }, { passive: true });
    stage.addEventListener('touchend', (e) => {
        if (!touch) return;
        const dx = e.changedTouches[0].clientX - touch.x;
        const dy = e.changedTouches[0].clientY - touch.y;
        touch = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.6) stepStar(dx < 0 ? 1 : -1);
    }, { passive: true });
    el.addEventListener('scroll', () => el.classList.toggle('is-scrolled', el.scrollTop > 24), { passive: true });

    document.addEventListener('click', (e) => {
        if (!tagMenu.hidden && e.target.isConnected && !tagMenu.contains(e.target) && !tagBtn.contains(e.target)) setTagMenu(false);
    });

    new IntersectionObserver((entries) => {
        if (!entries.some((x) => x.isIntersecting) || state.shown >= filtered.length || !grid.querySelector('.vv-card')) return;
        const next = filtered.slice(state.shown, state.shown + BATCH);
        const from = state.shown;
        state.shown += BATCH;
        grid.insertAdjacentHTML('beforeend', next.map((item, i) => cardHtml(item, from + i)).join(''));
        hydrateArt(grid);
    }, { root: el, rootMargin: '900px' }).observe($('.vv-sentinel'));

    lib.onRecents(renderStage);

    return {
        element: el,
        refresh,
        showTag,
        surprise,
        star: () => (stage.hidden ? null : cast.find((r) => r.key === starKey)?.item || null),
        focusSearch: () => {
            search.focus();
            search.select();
        },
        closeMenus: () => {
            if (tagMenu.hidden) return false;
            setTagMenu(false);
            tagBtn.focus();
            return true;
        },
    };
}
