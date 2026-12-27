import { CLASSIC } from './classic-menu.js';
import { icon } from './icons.js';
import { DRAWERS } from './settings-hub.js';
import { FALLBACK_AVATAR, escapeHtml, triggerNativeClick } from './utils.js';

/** Ctrl+K: jump to any character, screen or setting by typing. */
export function openCommand(ctxApi) {
    const lib = ctxApi.library;
    const inChat = lib.hasActiveChat();
    const go = (label, iconName, run, words = '') => ({ label, iconName, run, words });
    const actions = [
        inChat && go('Start a new chat with this character', 'plus', () => lib.open(lib.getActiveItem(), { fresh: true })),
        inChat && go('Go to the open chat', 'chat', () => ctxApi.setView('chat')),
        inChat && go('Immersive mode', 'expand', () => {
            ctxApi.setView('chat');
            ctxApi.setImmersive(true);
        }, 'fullscreen hide focus'),
        inChat && go('Author’s note', 'note', () => {
            ctxApi.setView('chat');
            triggerNativeClick('#option_toggle_AN');
        }),
        go('Library', 'library', () => ctxApi.setView('home'), 'home characters bots'),
        go('Discover new characters', 'compass', () => ctxApi.setView('discover'), 'browse online download chub search'),
        go('Chats', 'inbox', () => ctxApi.setView('chats'), 'recent history'),
        go('Surprise me with a character', 'shuffle', () => ctxApi.surprise(), 'random'),
        go('Add a character', 'plus', () => ctxApi.openAddBotModal(), 'import create upload bot link'),
        go('Switch persona', 'users', () => ctxApi.openPersonaPicker(), 'me user'),
        go('Appearance settings', 'palette', () => ctxApi.setView('settings'), 'theme colour color font layout'),
        ...DRAWERS.map((d) => {
            const known = !ctxApi.isSimple() && CLASSIC.find(([id]) => id === d.id)?.[2];
            return go(known || d.title, d.iconName, () => (d.id === 'api' ? ctxApi.openAI() : ctxApi.openDrawer(d.id)), `${d.title} ${d.desc}`);
        }),
    ].filter(Boolean);

    ctxApi.openModal({
        className: 'velvet-modal vv-command',
        html: `<label class="vv-search">${icon('search')}<input type="text" placeholder="Go to a character, screen or setting" aria-label="Go to" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="vv-command-list" /><kbd>Esc</kbd></label>
            <div id="vv-command-list" class="vv-command-list" role="listbox"></div>`,
        onMount: (root, close) => {
            const input = root.querySelector('input');
            const list = root.querySelector('.vv-command-list');
            const people = lib.getItems().sort((a, b) => b.lastChat - a.lastChat);
            let rows = [];
            let at = 0;

            const score = (name, words, q) => {
                const n = name.toLowerCase();
                if (n.startsWith(q)) return 4;
                if (n.split(/\s+/).some((w) => w.startsWith(q))) return 3;
                if (n.includes(q)) return 2;
                return q.length > 1 && words.toLowerCase().includes(q) ? 1 : 0;
            };
            const best = (arr, q, name, words, max) => (q
                ? arr.map((x) => ({ x, s: score(name(x), words(x), q) })).filter((r) => r.s).sort((a, b) => b.s - a.s).map((r) => r.x)
                : arr).slice(0, max);

            const render = () => {
                const q = input.value.trim().toLowerCase();
                const who = best(people, q, (p) => p.name, (p) => `${p.tags.join(' ')} ${p.creator}`, q ? 8 : 5);
                const what = best(actions, q, (a) => a.label, (a) => a.words, q ? 8 : 9);
                rows = [...who.map((p) => ({ run: () => ctxApi.openProfile(p.key), chat: () => lib.open(p), p })), ...what.map((a) => ({ run: a.run, a }))];
                at = 0;
                list.innerHTML = rows.length ? rows.map((r, i) => (r.p
                    ? `<button type="button" role="option" data-i="${i}" class="${lib.isVeiled(r.p) ? 'is-veiled' : ''}"><img src="${escapeHtml(r.p.art)}" alt="" loading="lazy" /><span>${escapeHtml(r.p.name)}</span><small>${escapeHtml(r.p.tags.slice(0, 3).join(', '))}</small></button>`
                    : `<button type="button" role="option" data-i="${i}"><i>${icon(r.a.iconName)}</i><span>${escapeHtml(r.a.label)}</span></button>`)).join('')
                    : '<p class="vv-dim">Nothing by that name.</p>';
                list.querySelectorAll('img').forEach((im) => im.addEventListener('error', () => { im.src = FALLBACK_AVATAR; }, { once: true }));
                mark();
            };
            const mark = () => list.querySelectorAll('[data-i]').forEach((b, i) => {
                b.setAttribute('aria-selected', String(i === at));
                b.tabIndex = -1;
                if (i === at) b.scrollIntoView({ block: 'nearest' });
            });
            const pick = (i, chat) => {
                const r = rows[i];
                if (!r) return;
                close();
                (chat && r.chat ? r.chat : r.run)();
            };
            input.addEventListener('input', render);
            input.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    at = rows.length ? (at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length : 0;
                    mark();
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    pick(at, e.ctrlKey || e.metaKey);
                }
            });
            list.addEventListener('click', (e) => {
                const b = e.target.closest('[data-i]');
                if (b) pick(Number(b.dataset.i));
            });
            render();
            setTimeout(() => input.focus(), 0);
        },
    });
}
