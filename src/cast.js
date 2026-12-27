/**
 * More than one character in a chat. SillyTavern calls these groups; here you just bring someone in.
 */
import * as core from '../../../../../script.js';
import * as groupChats from '../../../../group-chats.js';
import { humanizedDateTime } from '../../../../RossAscends-mods.js';
import { applyColor, colorFromUrl } from './ambient.js';
import { icon } from './icons.js';
import { FALLBACK_AVATAR, escapeHtml, showToast } from './utils.js';

export const TURNS = [
    { id: 0, label: 'Whoever fits', hint: 'The one you talk to answers' },
    { id: 1, label: 'Everyone', hint: 'Each of them answers, in order' },
    { id: 2, label: 'Only when I tap', hint: 'Tap a face to have them speak' },
];

const post = (url, body) => fetch(url, { method: 'POST', headers: core.getRequestHeaders(), body: JSON.stringify(body) });

export function createCast(ctxApi, { busy, disconnected }) {
    const lib = ctxApi.library;
    const bar = document.createElement('div');
    bar.className = 'vv-cast';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Who speaks next');

    const groupOf = () => {
        const c = ctxApi.getContext();
        return c.groupId ? (c.groups || []).find((g) => String(g.id) === String(c.groupId)) : null;
    };
    const membersOf = (group) => (group?.members || []).map((a) => lib.getItem(`char:${a}`)).filter(Boolean);
    const nameFor = (list) => (list.length > 2 ? `${list.slice(0, -1).map((m) => m.name).join(', ')} & ${list[list.length - 1].name}` : list.map((m) => m.name).join(' & '));

    /** The open chat, in the shape a shared chat is saved in. The original is left as it is. */
    function copyOfStory(item, witnesses) {
        const { main_chat: _, ...metadata } = core.chat_metadata;
        const stamp = Date.now();
        const face = core.getThumbnailUrl('avatar', item.avatar);
        const messages = core.chat.map((m, i) => {
            const copy = structuredClone(m);
            // The Presence extension hides anything a character is not marked as having seen.
            copy.present = [...witnesses];
            if (copy.is_user || copy.is_system || copy.extra?.type === 'narrator' || copy.force_avatar !== undefined) return copy;
            copy.extra = { ...(copy.extra || {}), gen_id: stamp + i };
            return Object.assign(copy, { name: item.name, original_avatar: item.avatar, force_avatar: face });
        });
        return [{ chat_metadata: metadata, user_name: 'unused', character_name: 'unused' }, ...messages];
    }

    async function start(first, second, { carry }) {
        const pair = [first.avatar, second.avatar];
        const story = carry ? copyOfStory(first, pair) : null;
        const chatName = humanizedDateTime();
        let group = (ctxApi.getContext().groups || []).find((g) => g.members?.length === 2 && pair.every((a) => g.members.includes(a)));
        const known = Boolean(group);
        if (!known) {
            const res = await post('/api/groups/create', {
                name: nameFor([first, second]), members: pair, avatar_url: core.default_avatar, allow_self_responses: false,
                hideMutedSprites: false, activation_strategy: 0, generation_mode: 0, disabled_members: [], fav: false,
                chat_id: chatName, chats: [chatName], auto_mode_delay: groupChats.DEFAULT_AUTO_MODE_DELAY,
            });
            if (!res.ok) throw new Error(`create ${res.status}`);
            group = await res.json();
        }
        if (story) {
            const res = await post('/api/chats/group/save', { id: chatName, chat: story });
            if (!res.ok) throw new Error(`save ${res.status}`);
        }
        if (known && story) {
            group.chats.push(chatName);
            await groupChats.editGroup(group.id, true, false);
        }
        if (!known) await core.getCharacters();
        await groupChats.openGroupById(group.id);
        if (String(ctxApi.getContext().groupId) !== String(group.id)) throw new Error('did not open');
        if (known) {
            if (story) await groupChats.openGroupChat(group.id, chatName);
            else await groupChats.createNewGroupChat(group.id);
        }
        ctxApi.morphTo('chat');
        if (story) showToast(`${second.name} is here. Tap their picture above the message box to have them speak.`, 'success');
    }

    async function change(group, edit) {
        edit(group);
        await groupChats.editGroup(group.id, true, false);
        ctxApi.refresh();
    }

    async function add(group, item) {
        const list = membersOf(group);
        const auto = group.name === nameFor(list);
        // They know what everyone here knows. What only some of them saw stays between those.
        const everyone = [...group.members];
        core.chat.forEach((m) => {
            if (!Array.isArray(m.present) || everyone.every((a) => m.present.includes(a))) m.present = [...new Set([...(m.present || everyone), item.avatar])];
        });
        await core.saveChatConditional();
        await change(group, (g) => {
            g.members.push(item.avatar);
            if (auto) g.name = nameFor([...list, item]);
        });
        showToast(`${item.name} is here. Tap their picture to have them speak.`, 'success');
    }

    async function remove(avatar) {
        const group = groupOf();
        if (!group || group.members.length < 2 || busy()) return;
        const list = membersOf(group);
        const auto = group.name === nameFor(list);
        await change(group, (g) => {
            g.members = g.members.filter((m) => m !== avatar);
            g.disabled_members = (g.disabled_members || []).filter((m) => m !== avatar);
            if (auto) g.name = nameFor(list.filter((m) => m.avatar !== avatar));
        });
    }

    function setTurns(id) {
        const group = groupOf();
        if (group) change(group, (g) => { g.activation_strategy = id; });
    }

    /** Pick who joins. Without an item it is about the chat that is open. */
    function open(item = lib.getActiveItem()) {
        if (!item) return;
        if (busy()) {
            showToast('Wait for the reply to finish, or stop it first', 'info');
            return;
        }
        const group = item.type === 'group' ? item.raw : null;
        const inside = new Set(group ? group.members : [item.avatar]);
        const people = lib.getItems().filter((i) => i.type === 'char' && !inside.has(i.avatar))
            .sort((a, b) => Number(b.fav) - Number(a.fav) || b.lastChat - a.lastChat || a.name.localeCompare(b.name));
        const story = !group && lib.getActiveItem()?.key === item.key && core.chat.length > 1;
        ctxApi.openModal({
            className: 'velvet-sheet vv-join',
            isSheet: true,
            html: `
                <div class="velvet-modal-header"><h2 class="velvet-modal-title">Who joins ${escapeHtml(item.name)}?</h2>
                    <button type="button" class="velvet-modal-close" data-close aria-label="Close">${icon('close')}</button></div>
                ${story ? `<div class="vv-seg vv-join-how" role="group" aria-label="Story">
                    <button type="button" data-how="carry" aria-pressed="true">Keep this story going</button>
                    <button type="button" data-how="fresh" aria-pressed="false">Start a new one</button></div>` : ''}
                ${people.length > 8 ? `<label class="vv-search">${icon('search')}<input type="search" placeholder="Search your characters" aria-label="Search your characters" autocomplete="off" /></label>` : ''}
                <div class="velvet-modal-body"><div class="vv-join-grid"></div></div>`,
            onMount: (root, close) => {
                let carry = story;
                const grid = root.querySelector('.vv-join-grid');
                const paint = (q = '') => {
                    const hits = people.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 60);
                    grid.innerHTML = hits.map((p) => `<button type="button" data-key="${escapeHtml(p.key)}" class="${lib.isVeiled(p) ? 'is-veiled' : ''}"><span class="vv-mini-art"><img src="${escapeHtml(p.art)}" alt="" loading="lazy" /></span><span>${escapeHtml(p.name)}</span></button>`).join('')
                        || `<p class="vv-dim">${people.length ? 'Nobody by that name.' : 'You need a second character first. Discover has plenty.'}</p>`;
                    grid.querySelectorAll('img').forEach((i) => i.addEventListener('error', () => { i.src = FALLBACK_AVATAR; }, { once: true }));
                };
                paint();
                root.querySelector('input')?.addEventListener('input', (e) => paint(e.target.value.trim().toLowerCase()));
                root.addEventListener('click', async (e) => {
                    if (e.target.closest('[data-close]')) return close();
                    const how = e.target.closest('[data-how]');
                    if (how) {
                        carry = how.dataset.how === 'carry';
                        root.querySelectorAll('[data-how]').forEach((b) => b.setAttribute('aria-pressed', String(b === how)));
                        return undefined;
                    }
                    const picked = people.find((p) => p.key === e.target.closest('[data-key]')?.dataset.key);
                    if (!picked) return undefined;
                    close();
                    try {
                        if (group) await add(group, picked);
                        else await start(item, picked, { carry });
                    } catch (err) {
                        console.error('[Nyaveller’s Tavern] Could not bring a character in:', err);
                        showToast('That did not work. Your chat was not changed.', 'error');
                    }
                    return undefined;
                });
            },
        });
    }

    async function speak(avatar) {
        const c = ctxApi.getContext();
        const index = c.characters.findIndex((x) => x.avatar === avatar);
        if (index < 0) return;
        if (busy()) {
            showToast('Someone is already talking', 'info');
            return;
        }
        if (disconnected()) {
            showToast('Connect an AI model first', 'info');
            ctxApi.openDrawer('api');
            return;
        }
        await c.generate('normal', { force_chid: index });
    }

    function sync() {
        const group = groupOf();
        const members = membersOf(group);
        document.body.classList.toggle('velvet-cast', members.length > 0);
        bar.hidden = !members.length;
        const key = members.map((m) => m.avatar).join('|');
        if (bar.dataset.key === key) return;
        bar.dataset.key = key;
        bar.innerHTML = members.map((m) => `<button type="button" class="vv-cast-face" data-speak="${escapeHtml(m.avatar)}" title="Have ${escapeHtml(m.name)} speak next">
            <img src="${escapeHtml(core.getThumbnailUrl('avatar', m.avatar))}" alt="" /><span>${escapeHtml(m.name)}</span></button>`).join('')
            + `<button type="button" class="vv-cast-add" data-add aria-label="Add another character" title="Add another character">${icon('plus')}</button>`;
        members.forEach((m, i) => colorFromUrl(m.art).then((c) => bar.children[i]?.dataset.speak === m.avatar && applyColor(bar.children[i], c)));
    }
    bar.addEventListener('mousedown', (e) => e.preventDefault());
    bar.addEventListener('click', (e) => {
        if (e.target.closest('[data-add]')) return open();
        const who = e.target.closest('[data-speak]')?.dataset.speak;
        return who ? speak(who) : undefined;
    });

    /** In a shared chat every message wears the colours of whoever is speaking. */
    function paintMessages() {
        const shared = Boolean(groupOf());
        document.querySelectorAll('#chat .mes:not([is_user="true"], .smallSysMes)').forEach((mes) => {
            mes.classList.toggle('vv-own', shared);
            if (!shared) return;
            const m = core.chat[Number(mes.getAttribute('mesid'))];
            const file = m?.original_avatar || /[?&]file=([^&]+)/.exec(m?.force_avatar || '')?.[1];
            if (!file || mes.dataset.tint === file) return;
            mes.dataset.tint = file;
            colorFromUrl(`/characters/${encodeURIComponent(decodeURIComponent(file))}`).then((c) => applyColor(mes, c));
        });
    }

    function setSpeaker(index) {
        const avatar = index === null ? '' : ctxApi.getContext().characters?.[index]?.avatar || '';
        document.body.classList.toggle('velvet-speaking', Boolean(avatar));
        document.querySelectorAll('#velvet-backdrop .vb-figure img').forEach((i) => i.classList.toggle('is-speaking', Boolean(avatar) && i.dataset.who === avatar));
        bar.querySelectorAll('[data-speak]').forEach((b) => b.classList.toggle('is-speaking', b.dataset.speak === avatar));
    }

    return { bar, sync, open, remove, setTurns, setSpeaker, paintMessages, groupOf, membersOf };
}
