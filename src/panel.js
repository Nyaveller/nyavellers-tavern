import { TURNS } from './cast.js';
import { icon } from './icons.js';
import { getActivePersona } from './personas.js';
import { previewText } from './library.js';
import { FALLBACK_AVATAR, escapeHtml, formatRelativeTime, parseTimestamp, triggerNativeClick } from './utils.js';

/** Side panel beside the chat: who you are talking to, their other chats, the scene, and who you are. */
export function createPanel(ctxApi) {
    const lib = ctxApi.library;
    const el = document.createElement('aside');
    el.id = 'velvet-panel';
    el.setAttribute('aria-label', 'Chat details');
    let token = 0;

    async function refresh() {
        const mine = ++token;
        const item = lib.getActiveItem();
        if (!item) {
            el.innerHTML = `<div class="vv-empty"><h3>No chat open</h3><p>Pick a character and their details show up here.</p></div>`;
            return;
        }
        const ctx = ctxApi.getContext();
        const me = getActivePersona(ctx);
        const scenario = String(ctx.chatMetadata?.scenario || item.raw?.data?.scenario || item.raw?.scenario || '')
            .replace(/\{\{char\}\}/gi, item.name).replace(/\{\{user\}\}/gi, me.name).trim();
        const cast = ctxApi.getCast();
        const group = cast.groupOf();
        const members = cast.membersOf(group);
        const turns = Number(group?.activation_strategy ?? 0);
        const rules = ctxApi.postHistory;
        const rulesOff = rules.isOff(item.key);
        // Someone new has never heard of these, so Simple only shows the switch once it is in use.
        const showRules = rules.available() && (rulesOff || ctxApi.getSettings().mode === 'full');
        const keepScroll = el.scrollTop;
        el.innerHTML = `
            <button type="button" class="velvet-icon-btn vv-panel-close" data-p="close" aria-label="Close details">${icon('close')}</button>
            <div class="vv-panel-art${lib.isVeiled(item) ? ' is-veiled' : ''}"><img src="${escapeHtml(item.art)}" alt="" />
                <h2>${escapeHtml(item.name)}</h2></div>
            <div class="vv-panel-actions">
                <button type="button" class="vv-btn" data-p="page">${icon('userPortrait')}<span>Page</span></button>
                <button type="button" class="vv-btn" data-p="edit">${icon('edit')}<span>Edit</span></button>
                <button type="button" class="vv-btn" data-p="note" title="Guidance that stays in the story">${icon('note')}<span>Note</span></button>
            </div>
            <section><h3>${group ? 'In this chat' : 'Characters'}</h3>
                ${members.map((m) => `<div class="vv-member"><button type="button" class="vv-persona" data-member="${escapeHtml(m.key)}"><img src="${escapeHtml(m.art)}" alt="" /><span><strong>${escapeHtml(m.name)}</strong></span></button>
                    ${members.length > 1 ? `<button type="button" class="vv-chatrow-del" data-out="${escapeHtml(m.avatar)}" aria-label="Take ${escapeHtml(m.name)} out of this chat" title="Take them out of this chat">${icon('close', 17)}</button>` : ''}</div>`).join('')}
                <button type="button" class="vv-btn vv-wide" data-p="join">${icon('plus')}<span>${group ? 'Add another character' : 'Add a second character'}</span></button>
                ${group ? `<h3 class="vv-turns-title">Who answers you</h3><div class="vv-turns" role="group" aria-label="Who answers you">${TURNS.map((t) => `<button type="button" data-turn="${t.id}" aria-pressed="${turns === t.id}"><strong>${t.label}</strong><small>${t.hint}</small></button>`).join('')}</div>` : ''}
            </section>
            <section><h3>Playing as</h3>
                <button type="button" class="vv-persona" data-p="persona"><img src="${escapeHtml(me.art)}" alt="" /><span><strong>${escapeHtml(me.name)}</strong><small>Switch persona</small></span>${icon('chevronRight')}</button>
            </section>
            ${showRules ? `<section><h3>Post-history instructions</h3><div class="vv-turns" role="group" aria-label="Post-history instructions">
                <button type="button" data-rules="on" aria-pressed="${!rulesOff}"><strong>Use mine</strong><small>Sent with every message, as usual</small></button>
                <button type="button" data-rules="off" aria-pressed="${rulesOff}"><strong>Leave them out</strong><small>Only for ${escapeHtml(item.name)}</small></button></div></section>` : ''}
            ${scenario ? `<section><h3>Scene</h3><p class="vv-panel-scene">${escapeHtml(scenario)}</p></section>` : ''}
            <section><h3>Chats<button type="button" class="vv-btn" data-p="new">${icon('plus')}<span>New chat</span></button></h3><div class="vv-panel-chats"></div></section>`;
        el.scrollTop = keepScroll;
        el.querySelectorAll('img').forEach((i) => i.addEventListener('error', () => { i.src = FALLBACK_AVATAR; }, { once: true }));
        if (!ctxApi.isPanelOpen()) return;

        const chats = lib.sortChats(await lib.getChats(item).catch(() => []));
        if (mine !== token) return;
        const current = String(ctx.getCurrentChatId() || '');
        el.querySelector('.vv-panel-chats').innerHTML = chats.map((c) => {
            const name = String(c.file_name).replace(/\.jsonl$/, '');
            return `<div class="vv-chatrow-wrap"><button type="button" class="vv-chatrow${name === current ? ' is-current' : ''}" data-file="${escapeHtml(c.file_name)}" title="${escapeHtml(name)}">
                <span class="vv-chatrow-title">${escapeHtml(formatRelativeTime(parseTimestamp(c.last_mes)) || name)}</span>
                <span class="vv-chatrow-when">${Number(c.chat_items || 0)} messages</span>
                <span class="vv-chatrow-last">${escapeHtml(previewText(c.mes, 90))}</span></button><button type="button" class="vv-chatrow-del" data-del="${escapeHtml(c.file_name)}" data-n="${Number(c.chat_items || 0)}" aria-label="Delete this chat" title="Delete this chat">${icon('trash', 17)}</button></div>`;
        }).join('');
    }

    el.addEventListener('click', (e) => {
        const item = lib.getActiveItem();
        const act = e.target.closest('[data-p]')?.dataset.p;
        const file = e.target.closest('[data-file]')?.dataset.file;
        if (act === 'close') return ctxApi.setPanel(false);
        if (act === 'join') return ctxApi.openJoin();
        const del = e.target.closest('[data-del]');
        if (del) return lib.askDeleteChat(item, del.dataset.del, del.dataset.n, refresh);
        const out = e.target.closest('[data-out]')?.dataset.out;
        if (out) return ctxApi.getCast().remove(out);
        const turn = e.target.closest('[data-turn]')?.dataset.turn;
        if (turn !== undefined) return ctxApi.getCast().setTurns(Number(turn));
        const mine = e.target.closest('[data-rules]')?.dataset.rules;
        if (mine) {
            ctxApi.postHistory.set(item.key, mine === 'on');
            el.querySelectorAll('[data-rules]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.rules === mine)));
            return undefined;
        }
        const member = e.target.closest('[data-member]')?.dataset.member;
        if (member) return ctxApi.openProfile(member);
        if (act === 'page') return ctxApi.openProfile(item.key);
        if (act === 'edit') return ctxApi.openDrawer('right-nav');
        if (act === 'note') return triggerNativeClick('#option_toggle_AN');
        if (act === 'persona') return ctxApi.openPersonaPicker();
        if (act === 'new') return lib.open(item, { fresh: true });
        if (file) return lib.open(item, { file });
        return undefined;
    });

    return { element: el, refresh };
}
