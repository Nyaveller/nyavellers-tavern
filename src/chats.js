import { tintFromImage } from './ambient.js';
import { icon } from './icons.js';
import { previewText } from './library.js';
import { morph } from './morph.js';
import { FALLBACK_AVATAR, escapeHtml, formatRelativeTime } from './utils.js';

function dayLabel(ts) {
    const start = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((start(new Date()) - start(new Date(ts))) / 86400000);
    if (!ts) return 'Earlier';
    if (days <= 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 7) return 'This week';
    if (days < 31) return 'This month';
    return 'Earlier';
}

/** Chats: every recent conversation with its last line, newest first. */
export function createChatsView(ctxApi) {
    const lib = ctxApi.library;
    let query = '';
    const el = document.createElement('section');
    el.id = 'velvet-chats';
    el.className = 'vv-page';
    el.setAttribute('aria-label', 'Chats');
    el.innerHTML = `
        <div class="vv-narrow">
            <header class="vv-pagehead"><h1>Chats</h1>
                <label class="vv-search">${icon('search')}<input type="search" placeholder="Search recent chats" aria-label="Search recent chats" autocomplete="off" /></label>
            </header>
            <div class="vv-inbox"></div>
        </div>`;
    const list = el.querySelector('.vv-inbox');
    const input = el.querySelector('input');
    let rows = [];

    function refresh() {
        const hide = ctxApi.getSettings().veil === 'all';
        const q = query.trim().toLowerCase();
        rows = lib.getRecents().filter((r) => !q || `${r.item.name} ${r.file} ${r.last}`.toLowerCase().includes(q));
        if (!rows.length) {
            list.innerHTML = `<div class="vv-empty"><h3>${q ? 'No chat matches that' : 'No chats yet'}</h3><p>${q ? 'Search looks at names and the last message of each recent chat.' : 'Pick someone from your library to start one.'}</p>${q ? '' : '<button type="button" class="vv-btn is-primary" data-go>Open library</button>'}</div>`;
            return;
        }
        let day = '';
        list.innerHTML = rows.map((r, i) => {
            const label = dayLabel(r.time);
            const head = label === day ? '' : `<h2>${label}</h2>`;
            day = label;
            return `${head}
                <button type="button" class="vv-inbox-row vv-tint${lib.isVeiled(r.item) ? ' is-veiled' : ''}" data-i="${i}">
                    <span class="vv-inbox-art"><img src="${escapeHtml(r.item.art)}" alt="" loading="lazy" /></span>
                    <span class="vv-inbox-name">${escapeHtml(r.item.name)}</span>
                    <span class="vv-inbox-when">${escapeHtml(formatRelativeTime(r.time))}</span>
                    <span class="vv-inbox-last">${hide ? 'Preview hidden' : escapeHtml(previewText(r.last) || 'No text')}</span>
                    <span class="vv-inbox-count">${r.count}</span>
                </button>`;
        }).join('');
        list.querySelectorAll('.vv-inbox-row').forEach((row) => {
            const img = row.querySelector('img');
            img.addEventListener('error', () => { img.src = FALLBACK_AVATAR; }, { once: true });
            tintFromImage(row, img);
        });
    }

    input.addEventListener('input', () => {
        query = input.value;
        refresh();
    });
    list.addEventListener('click', (e) => {
        if (e.target.closest('[data-go]')) return ctxApi.setView('home');
        const row = e.target.closest('[data-i]');
        const r = rows[Number(row?.dataset.i)];
        if (r) morph.from(row.querySelector('.vv-inbox-art img'));
        return r && lib.open(r.item, { file: r.file });
    });
    lib.onRecents(() => ctxApi.getView() === 'chats' && refresh());
    return { element: el, refresh, focusSearch: () => input.focus() };
}
