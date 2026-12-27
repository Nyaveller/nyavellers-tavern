import { applyColor, colorFromUrl, tintFromImage } from './ambient.js';
import { icon } from './icons.js';
import { previewText } from './library.js';
import { morph } from './morph.js';
import { FALLBACK_AVATAR, escapeHtml, formatRelativeTime, parseTimestamp, sanitizeHtml, showToast } from './utils.js';

/** Full character page: artwork, creator notes, every opening, the card's text, past chats, and similar characters. */
export function createProfileView(ctxApi) {
    const lib = ctxApi.library;
    const el = document.createElement('section');
    el.id = 'velvet-profile';
    el.className = 'vv-page';
    el.setAttribute('aria-label', 'Character page');

    let item = null;
    let tab = 'about';
    let opening = 0;
    let token = 0;
    /** Cards whose pictures from other websites were allowed by hand, until the page is reloaded. */
    const showMedia = new Set();

    const fill = (text) => String(text || '')
        .replace(/\{\{char\}\}|<BOT>/gi, item?.name || '')
        .replace(/\{\{user\}\}|<USER>/gi, ctxApi.getContext()?.name1 || 'You');

    const field = (name) => fill(item?.raw?.data?.[name] ?? item?.raw?.[name] ?? '').trim();

    function rich(text) {
        const ctx = ctxApi.getContext();
        try {
            return ctx.messageFormatting(text, item.name, false, false, -1);
        } catch {
            return `<p>${escapeHtml(text)}</p>`;
        }
    }

    /** Follows SillyTavern's own setting for this character, which blocks other websites unless someone allows them. */
    function mediaAllowed() {
        const power = ctxApi.getContext()?.powerUserSettings || {};
        if (showMedia.has(item.key) || power.external_media_allowed_overrides?.includes(item.avatar)) return true;
        return power.forbid_external_media === false && !power.external_media_forbidden_overrides?.includes(item.avatar);
    }

    /** Notes often mix HTML with Markdown pictures and links. */
    const toHtml = (text) => text
        .replace(/!\[([^\]\n]{0,300})\]\((https?:\/\/[^\s)"<>]{1,2000})\)/g, (_, alt, src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">`)
        .replace(/\[([^[\]\n]{1,300})\]\((https?:\/\/[^\s)"<>]{1,2000})\)/g, (_, label, href) => `<a href="${escapeHtml(href)}">${label}</a>`);

    function openings() {
        const alts = item?.raw?.data?.alternate_greetings;
        // Index must line up with SillyTavern's own swipes, so blank ones stay in the list.
        return [field('first_mes'), ...(Array.isArray(alts) ? alts.map((g) => fill(g).trim()) : [])];
    }

    function tabsFor() {
        if (item.type === 'group') return [['about', 'Members'], ['chats', 'Chats']];
        const n = openings().filter(Boolean).length;
        return [['about', 'About'], ['openings', n > 1 ? `Openings (${n})` : 'Opening'], ['definition', 'Definition'], ['chats', 'Chats']];
    }

    function aboutHtml() {
        if (item.type === 'group') {
            const members = (item.raw.members || []).map((a) => lib.getItem(`char:${a}`)).filter(Boolean);
            return members.length ? `<div class="vv-mini-grid">${members.map(miniHtml).join('')}</div>` : '<p class="vv-dim">This group has no members yet.</p>';
        }
        const notes = field('creator_notes') || fill(item.raw.creatorcomment).trim();
        const scenario = field('scenario');
        const parts = [];
        if (notes) {
            const clean = sanitizeHtml(/<[a-z][^>]*>|!\[/i.test(notes) ? toHtml(notes) : rich(notes), { media: mediaAllowed() });
            parts.push(`<div class="vv-prose vv-notes">${clean.html}</div>`);
            if (clean.blocked) parts.push(`<p class="vv-blocked"><span>${clean.blocked === 1 ? 'A picture' : `${clean.blocked} pictures`} from other websites ${clean.blocked === 1 ? 'is' : 'are'} hidden, because loading them tells those websites you are here.</span> <button type="button" class="vv-btn" data-act="media"><span>Show</span></button></p>`);
        }
        if (scenario && scenario !== notes) parts.push(`<h3>Scenario</h3><div class="vv-prose">${rich(scenario)}</div>`);
        return parts.join('') || '<p class="vv-dim">The creator left no notes. The opening and definition tabs show what is in the card.</p>';
    }

    function openingsHtml() {
        const list = openings();
        if (!list[opening]) opening = Math.max(0, list.findIndex(Boolean));
        if (!list.some(Boolean)) return '<p class="vv-dim">This card has no opening message.</p>';
        return `
            ${list.length > 1 ? `<div class="vv-openings">${list.map((g, i) => (g ? `<button type="button" data-opening="${i}" aria-pressed="${i === opening}">${i + 1}</button>` : '')).join('')}</div>` : ''}
            <div class="vv-prose velvet-preview-bubble vv-opening">${rich(list[opening])}</div>
            <button type="button" class="vv-btn is-character" data-act="with-opening">${icon('chat')}<span>Start a new chat with this opening</span></button>`;
    }

    function definitionHtml() {
        const rows = [['Description', field('description')], ['Personality', field('personality')], ['Example dialogue', field('mes_example')], ['System prompt', field('system_prompt')]]
            .filter(([, v]) => v);
        if (!rows.length) return '<p class="vv-dim">This card has no written definition.</p>';
        return rows.map(([k, v]) => `<details class="vv-def" ${k === 'Description' ? 'open' : ''}><summary>${k}${icon('chevronDown')}</summary><div class="vv-pre">${escapeHtml(v)}</div></details>`).join('');
    }

    async function chatsHtml() {
        const chats = lib.sortChats(await lib.getChats(item));
        if (!chats.length) return '<p class="vv-dim">No chats yet. Start one and it will show up here.</p>';
        return `<div class="vv-chatlist">${chats.map((c) => `
            <div class="vv-chatrow-wrap"><button type="button" class="vv-chatrow" data-file="${escapeHtml(c.file_name)}">
                <span class="vv-chatrow-title">${escapeHtml(String(c.file_name).replace(/\.jsonl$/, ''))}</span>
                <span class="vv-chatrow-when">${escapeHtml(formatRelativeTime(parseTimestamp(c.last_mes)))}</span>
                <span class="vv-chatrow-last">${escapeHtml(previewText(c.mes))}</span>
                <span class="vv-chatrow-count">${Number(c.chat_items || 0)} messages</span>
            </button><button type="button" class="vv-chatrow-del" data-del="${escapeHtml(c.file_name)}" data-n="${Number(c.chat_items || 0)}" aria-label="Delete this chat" title="Delete this chat">${icon('trash', 17)}</button></div>`).join('')}</div>`;
    }

    function miniHtml(i) {
        return `
            <button type="button" class="vv-mini vv-tint${lib.isVeiled(i) ? ' is-veiled' : ''}" data-open="${escapeHtml(i.key)}">
                <span class="vv-mini-art"><img src="${escapeHtml(i.art)}" alt="" loading="lazy" /></span>
                <span class="vv-mini-name">${escapeHtml(i.name)}</span>
            </button>`;
    }

    async function renderTab() {
        const mine = ++token;
        const body = el.querySelector('.vv-tabbody');
        if (!body) return;
        el.querySelectorAll('[data-tab]').forEach((b) => {
            b.setAttribute('aria-selected', String(b.dataset.tab === tab));
            b.tabIndex = b.dataset.tab === tab ? 0 : -1;
        });
        if (tab === 'chats') body.innerHTML = '<p class="vv-dim">Loading chats…</p>';
        const html = tab === 'openings' ? openingsHtml() : tab === 'definition' ? definitionHtml() : tab === 'chats' ? await chatsHtml() : aboutHtml();
        if (mine !== token) return;
        body.innerHTML = html;
        finishArt(body);
    }

    function finishArt(root) {
        root.querySelectorAll('.vv-mini').forEach((n) => tintFromImage(n, n.querySelector('img')));
        root.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => {
            if (img.closest('.vv-prose')) img.remove();
            else if (img.src !== FALLBACK_AVATAR) img.src = FALLBACK_AVATAR;
        }, { once: true }));
    }

    async function countTokens() {
        const ctx = ctxApi.getContext();
        const target = item.key;
        const out = el.querySelector('[data-tokens]');
        const text = ['description', 'personality', 'scenario', 'first_mes', 'mes_example', 'system_prompt'].map(field).filter(Boolean).join('\n');
        if (!out || !text) return;
        try {
            const n = await ctx.getTokenCountAsync(text);
            if (item?.key === target && out.isConnected && n) {
                out.textContent = n.toLocaleString();
                out.closest('div').hidden = false;
            }
        } catch { /* the count is a nicety; leave it out */ }
    }

    function render() {
        const similar = item.type === 'char' ? lib.getSimilar(item) : [];
        const isChar = item.type === 'char';
        el.innerHTML = `
            <div class="vv-profile-wash"><img src="${escapeHtml(item.art)}" alt="" /></div>
            <button type="button" class="vv-btn is-glass vv-back" data-act="back">${icon('chevronLeft')}<span>Back</span></button>
            <div class="vv-profile${lib.isVeiled(item) ? ' is-veiled' : ''}" style="--n:${Math.min(16, Math.max(5, ...item.name.split(/[\s-]+/).map((w) => w.length)))}">
                <header class="vv-profile-head">
                    <h1>${escapeHtml(item.name)}</h1>
                    ${item.creator ? `<div class="vv-profile-by">by ${escapeHtml(item.creator)}</div>` : ''}
                    ${item.tags.length ? `<div class="vv-tags">${item.tags.map((t) => `<button type="button" class="vv-tag" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('')}</div>` : ''}
                </header>
                <aside class="vv-profile-side">
                    <button type="button" class="vv-profile-art" data-act="zoom" aria-label="View full picture"><img src="${escapeHtml(item.art)}" alt="${escapeHtml(item.name)}" /></button>
                    <div class="vv-profile-cta">
                        <button type="button" class="vv-btn is-character is-big" data-act="continue">${icon('chat')}<span>${item.hasChats ? 'Continue chat' : 'Start chat'}</span></button>
                        ${item.hasChats ? `<button type="button" class="vv-btn is-big" data-act="fresh">${icon('plus')}<span>New chat</span></button>` : ''}
                    </div>
                    <div class="vv-profile-tools">
                        ${isChar ? `<button type="button" class="vv-btn" data-act="fav" aria-pressed="${item.fav}">${icon(item.fav ? 'heartFilled' : 'heart')}<span>${item.fav ? 'Favorited' : 'Favorite'}</span></button>` : ''}
                        <button type="button" class="vv-btn" data-act="edit">${icon('edit')}<span>Edit</span></button>
                        <button type="button" class="vv-btn" data-act="join">${icon('users')}<span>${isChar ? 'Pair up' : 'Add someone'}</span></button>
                    </div>
                    <dl class="vv-facts">
                        ${isChar ? '<div hidden><dt>Card size</dt><dd><span data-tokens></span> tokens</dd></div>' : ''}
                        ${item.lastChat ? `<div><dt>Last chat</dt><dd>${escapeHtml(formatRelativeTime(item.lastChat))}</dd></div>` : ''}
                        ${item.added ? `<div><dt>Added</dt><dd>${escapeHtml(new Date(item.added).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }))}</dd></div>` : ''}
                        ${isChar && item.raw?.data?.extensions?.world ? `<div><dt>Lorebook</dt><dd>${escapeHtml(item.raw.data.extensions.world)}</dd></div>` : ''}
                    </dl>
                </aside>
                <div class="vv-profile-main">
                    <div class="vv-tabbar" role="tablist">${tabsFor().map(([id, label]) => `<button type="button" role="tab" data-tab="${id}">${label}</button>`).join('')}</div>
                    <div class="vv-tabbody" role="tabpanel"></div>
                    ${similar.length ? `<section class="vv-similar"><h2>Similar characters</h2><div class="vv-mini-grid">${similar.map(miniHtml).join('')}</div></section>` : ''}
                </div>
            </div>`;
        finishArt(el);
        renderTab();
        if (isChar) countTokens();
        const key = item.key;
        colorFromUrl(item.art).then((c) => {
            if (item?.key !== key) return;
            applyColor(el, c);
            ctxApi.setCharacterColor(c, 'profile');
        });
    }

    async function show(key) {
        const found = lib.getItem(key);
        if (!found) {
            showToast('That character is no longer in your library', 'info');
            return false;
        }
        if (item?.key !== key) {
            tab = 'about';
            opening = 0;
        }
        item = found;
        render();
        el.scrollTop = 0;
        if (found.raw?.shallow) {
            const full = await lib.hydrate(found);
            if (item?.key === key) {
                item = full;
                render();
            }
        }
        return true;
    }

    el.addEventListener('click', async (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'back') return ctxApi.goBack();
        if (['continue', 'fresh', 'with-opening'].includes(act)) morph.from(el.querySelector('.vv-profile-art'));
        if (act === 'continue') return lib.open(item);
        if (act === 'fresh') return lib.open(item, { fresh: true });
        if (act === 'with-opening') return lib.open(item, { fresh: true, greeting: opening });
        if (act === 'edit') {
            const target = item;
            if (await lib.open(target)) ctxApi.openDrawer('right-nav');
            return undefined;
        }
        if (act === 'zoom') {
            return ctxApi.openModal({
                className: 'vv-lightbox',
                html: `<img src="${escapeHtml(item.art)}" alt="${escapeHtml(item.name)}" /><button type="button" class="velvet-modal-close" aria-label="Close">${icon('close')}</button>`,
                onMount: (root, close) => root.addEventListener('click', close),
            });
        }
        if (act === 'media') {
            showMedia.add(item.key);
            return renderTab();
        }
        if (act === 'join') return ctxApi.openJoin(item);
        if (act === 'fav') {
            const btn = e.target.closest('[data-act]');
            const on = await lib.toggleFavorite(item);
            item.fav = on;
            btn.setAttribute('aria-pressed', String(on));
            btn.innerHTML = `${icon(on ? 'heartFilled' : 'heart')}<span>${on ? 'Favorited' : 'Favorite'}</span>`;
            return undefined;
        }
        const t = e.target.closest('[data-tab]');
        if (t) {
            tab = t.dataset.tab;
            return renderTab();
        }
        const o = e.target.closest('[data-opening]');
        if (o) {
            opening = Number(o.dataset.opening);
            return renderTab();
        }
        const tag = e.target.closest('[data-tag]');
        if (tag) return ctxApi.showTag(tag.dataset.tag);
        const other = e.target.closest('[data-open]');
        if (other) return ctxApi.openProfile(other.dataset.open);
        const del = e.target.closest('[data-del]');
        if (del) return lib.askDeleteChat(item, del.dataset.del, del.dataset.n, renderTab);
        const row = e.target.closest('[data-file]');
        if (row) return lib.open(item, { file: row.dataset.file });
        return undefined;
    });

    el.addEventListener('keydown', (e) => {
        if (!e.target.matches('[data-tab]') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        const all = [...el.querySelectorAll('[data-tab]')];
        const next = all[(all.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
        next.focus();
        next.click();
    });

    return {
        element: el,
        show,
        refresh: () => {
            if (!item) return;
            const fresh = lib.getItem(item.key);
            if (fresh) {
                item = fresh;
                render();
            } else ctxApi.setView('home');
        },
        current: () => item?.key,
    };
}
