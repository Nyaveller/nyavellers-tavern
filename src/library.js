/**
 * Character, group and chat data for every Velvet view, plus the actions on them.
 */
import * as core from '../../../../../script.js';
import * as groupChats from '../../../../group-chats.js';
import {
    getAltGreetingsCount,
    getCharAvatarUrl,
    getCharCreator,
    getCharSnippet,
    getCharTags,
    getGroupAvatars,
    isFavoriteChar,
    parseTimestamp,
    showToast,
} from './utils.js';

const NSFW_TAG = /^(nsfw|nsfl|smut|explicit|18\+|adult|adults? only|hentai|lewd|erp|erotica?|porn)$/i;

export function createLibrary(ctxApi) {
    const favOverrides = new Map();
    const snippetCache = new WeakMap();
    let recents = [];
    let recentsPromise = null;
    const listeners = new Set();

    const ctx = () => ctxApi.getContext();

    function snippetOf(char) {
        let hit = snippetCache.get(char);
        if (hit === undefined) {
            hit = getCharSnippet(char, 220);
            snippetCache.set(char, hit);
        }
        return hit;
    }

    function isFav(char) {
        if (!char) return false;
        return favOverrides.has(char.avatar) ? favOverrides.get(char.avatar) : isFavoriteChar(char);
    }

    function charItem(char, index) {
        const tags = getCharTags(char, ctx(), false);
        const lastChat = parseTimestamp(char.date_last_chat);
        return {
            type: 'char',
            key: `char:${char.avatar}`,
            index,
            avatar: char.avatar || '',
            art: getCharAvatarUrl(char.avatar),
            name: char.name,
            creator: getCharCreator(char).replace(/^@/, ''),
            tags,
            snippet: snippetOf(char),
            fav: isFav(char),
            lastChat,
            hasChats: lastChat > 0 || Number(char.chat_size) > 0,
            chatSize: Number(char.chat_size || 0),
            added: parseTimestamp(char.date_added || char.create_date),
            greetings: getAltGreetingsCount(char) + 1,
            nsfw: tags.some((t) => NSFW_TAG.test(t)),
            raw: char,
        };
    }

    function groupItem(group, characters) {
        const members = Array.isArray(group.members) ? group.members : [];
        const names = members.map((m) => characters.find((c) => c?.avatar === m)?.name).filter(Boolean);
        const { primary, collage } = getGroupAvatars(group, characters);
        const tags = getCharTags(group, ctx(), true);
        const lastChat = parseTimestamp(group.date_last_chat);
        return {
            type: 'group',
            key: `group:${group.id}`,
            id: String(group.id),
            index: -1,
            avatar: '',
            art: primary,
            collage,
            name: group.name || 'Group chat',
            creator: '',
            tags,
            snippet: names.length ? `With ${names.join(', ')}` : 'Group conversation',
            fav: group.fav === true || group.fav === 'true',
            lastChat,
            hasChats: lastChat > 0,
            chatSize: Number(group.chat_size || 0),
            added: parseTimestamp(group.date_added || group.create_date),
            greetings: 0,
            nsfw: tags.some((t) => NSFW_TAG.test(t)),
            raw: group,
        };
    }

    function getItems() {
        const c = ctx();
        const characters = Array.isArray(c?.characters) ? c.characters : [];
        const groups = Array.isArray(c?.groups) ? c.groups : [];
        const items = [];
        characters.forEach((char, i) => char?.name && items.push(charItem(char, i)));
        groups.forEach((g) => g?.id && items.push(groupItem(g, characters)));
        return items;
    }

    function getItem(key) {
        return getItems().find((i) => i.key === key) || null;
    }

    function getActiveItem() {
        const c = ctx();
        if (!c) return null;
        if (c.groupId) return getItem(`group:${c.groupId}`);
        const char = c.characters?.[c.characterId];
        return char ? charItem(char, Number(c.characterId)) : null;
    }

    function hasActiveChat() {
        return Boolean(getActiveItem());
    }

    /** Load card fields that SillyTavern leaves out when lazy loading is on. */
    async function hydrate(item) {
        const c = ctx();
        if (item?.type === 'char' && item.raw?.shallow && c?.unshallowCharacter) {
            await c.unshallowCharacter(String(item.index));
            return getItem(item.key) || item;
        }
        return item;
    }

    async function selectItem(item) {
        const c = ctx();
        if (item.type === 'group') {
            if (String(c.groupId) !== item.id) await groupChats.openGroupById(item.id);
            return String(ctx().groupId) === item.id;
        }
        const fresh = getItem(item.key);
        if (!fresh) return false;
        if (c.groupId || String(c.characterId) !== String(fresh.index)) {
            await c.selectCharacterById(fresh.index);
        }
        return !ctx().groupId && String(ctx().characterId) === String(fresh.index);
    }

    /**
     * Open a character or group.
     * @param {object} item
     * @param {{ file?: string, fresh?: boolean, greeting?: number }} [options]
     *   file: a past chat to open; fresh: start a new chat; greeting: opening to start it with.
     */
    async function open(item, { file, fresh = false, greeting = 0 } = {}) {
        try {
            const hadChats = item.hasChats;
            if (!await selectItem(item)) {
                showToast('Finish or stop the current reply first, then try again', 'warning');
                return false;
            }
            if (file) {
                const name = file.replace(/\.jsonl$/, '');
                if (item.type === 'group') {
                    if (ctx().chatId !== name) await groupChats.openGroupChat(item.id, name);
                } else if (ctx().getCurrentChatId() !== name) {
                    await ctx().openCharacterChat(name);
                }
            } else if (fresh && hadChats) {
                await core.doNewChat();
            }
            if (fresh && greeting > 0 && ctx().chat?.length) {
                await ctx().swipe.to(null, 'right', { forceMesId: 0, forceSwipeId: greeting, forceDuration: 0 });
            }
            ctxApi.morphTo('chat');
            return true;
        } catch (err) {
            console.error('[Nyaveller’s Tavern] Could not open chat:', err);
            showToast('That chat could not be opened', 'error');
            return false;
        }
    }

    async function toggleFavorite(item) {
        const c = ctx();
        const char = item?.raw;
        if (item?.type !== 'char' || !char) return false;
        const next = !isFav(char);
        const previous = { fav: char.fav, ext: char.data?.extensions?.fav };
        const write = (fav, ext) => {
            char.fav = fav;
            if (char.data?.extensions) char.data.extensions.fav = ext;
        };
        favOverrides.set(item.avatar, next);
        write(next, next);
        try {
            const res = await fetch('/api/characters/merge-attributes', {
                method: 'POST',
                headers: c.getRequestHeaders(),
                body: JSON.stringify({ avatar: item.avatar, fav: next, data: { extensions: { fav: next } } }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            // Keep the native editor in step when this character is the open one.
            if (String(c.characterId) === String(item.index)) {
                const star = document.getElementById('favorite_button');
                star?.classList.toggle('fav_on', next);
                star?.classList.toggle('fav_off', !next);
                const box = document.getElementById('fav_checkbox');
                if (box) box.value = String(next);
            }
            return next;
        } catch (err) {
            console.warn('[Nyaveller’s Tavern] Could not save favorite:', err);
            favOverrides.delete(item.avatar);
            write(previous.fav, previous.ext);
            showToast('Could not save that favorite', 'warning');
            return !next;
        }
    }

    async function getChats(item) {
        if (item.type === 'group') return groupChats.getGroupPastChats(item.id);
        return core.getPastCharacterChats(item.index);
    }

    /** Delete one past chat for good. Returns whether it went. */
    async function deleteChat(item, file) {
        const name = String(file).replace(/\.jsonl$/, '');
        const active = getActiveItem()?.key === item.key && String(ctx().getCurrentChatId() || '') === name;
        try {
            if (item.type === 'group') {
                await groupChats.deleteGroupChatByName(item.id, name);
                if (active) {
                    const group = (ctx().groups || []).find((g) => String(g.id) === item.id);
                    if (group.chats.includes(group.chat_id)) await groupChats.openGroupChat(item.id, group.chat_id);
                    else await groupChats.createNewGroupChat(item.id);
                }
            } else {
                const fresh = getItem(item.key);
                await core.deleteCharacterChatByName(fresh.index, name);
                if (active) await core.reloadCurrentChat();
            }
            const left = await getChats(item);
            return active || !left.some((c) => String(c.file_name).replace(/\.jsonl$/, '') === name);
        } catch (err) {
            console.error('[Nyaveller’s Tavern] Could not delete chat:', err);
            return false;
        }
    }

    /** Chats are gone for good once deleted, so this one asks. */
    function askDeleteChat(item, file, count, done) {
        ctxApi.openModal({
            className: 'velvet-modal vv-confirm',
            html: `<div class="velvet-modal-header"><h2 class="velvet-modal-title">Delete this chat?</h2></div>
                <div class="velvet-modal-body"><p>${count ? `Its ${Number(count)} messages with ` : 'This chat with '}<strong></strong> will be gone for good.</p></div>
                <div class="velvet-modal-footer"><button type="button" class="vv-btn" data-no>Keep it</button><button type="button" class="vv-btn is-danger" data-yes>Delete chat</button></div>`,
            onMount: (root, close) => {
                root.querySelector('strong').textContent = item.name;
                root.querySelector('[data-no]').addEventListener('click', close);
                root.querySelector('[data-yes]').addEventListener('click', async () => {
                    close();
                    const ok = await deleteChat(item, file);
                    showToast(ok ? 'Chat deleted' : 'That chat could not be deleted', ok ? 'success' : 'error');
                    done?.();
                });
            },
        });
    }

    function sortChats(chats) {
        return [...chats].sort((a, b) => parseTimestamp(b.last_mes) - parseTimestamp(a.last_mes));
    }

    function refreshRecents() {
        recentsPromise ||= (async () => {
            try {
                const c = ctx();
                const res = await fetch('/api/chats/recent', {
                    method: 'POST',
                    headers: c.getRequestHeaders(),
                    body: JSON.stringify({ max: 80, pinned: [] }),
                    cache: 'no-cache',
                });
                const data = res.ok ? await res.json() : [];
                recents = (Array.isArray(data) ? data : [])
                    .filter((r) => r?.file_name && (r.avatar || r.group))
                    .map((r) => ({
                        key: r.group ? `group:${r.group}` : `char:${r.avatar}`,
                        file: r.file_name,
                        time: parseTimestamp(r.last_mes),
                        count: Number(r.chat_items || 0),
                        last: String(r.mes || ''),
                    }))
                    .sort((a, b) => b.time - a.time);
            } catch (err) {
                console.warn('[Nyaveller’s Tavern] Could not load recent chats:', err);
            } finally {
                recentsPromise = null;
            }
            listeners.forEach((fn) => fn());
        })();
        return recentsPromise;
    }

    /** Recent chats joined with who they are with. Entries for deleted characters are dropped. */
    function getRecents() {
        const map = new Map(getItems().map((i) => [i.key, i]));
        return recents.map((r) => ({ ...r, item: map.get(r.key) })).filter((r) => r.item);
    }

    function getSimilar(item, limit = 6) {
        const mine = new Set(item.tags.map((t) => t.toLowerCase()));
        if (!mine.size) return [];
        return getItems()
            .filter((i) => i.key !== item.key && i.tags.length)
            .map((i) => {
                const shared = i.tags.filter((t) => mine.has(t.toLowerCase())).length;
                const sameCreator = item.creator && i.creator === item.creator ? 0.15 : 0;
                return { i, score: shared / (mine.size + i.tags.length - shared) + (shared ? sameCreator : 0) };
            })
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, limit)
            .map((x) => x.i);
    }

    function isVeiled(item) {
        const mode = ctxApi.getSettings().veil;
        return mode === 'all' || (mode === 'nsfw' && item.nsfw);
    }

    return {
        getItems, getItem, getActiveItem, hasActiveChat, hydrate, open, toggleFavorite,
        getChats, sortChats,
        askDeleteChat, getRecents, refreshRecents, getSimilar, isVeiled,
        onRecents: (fn) => listeners.add(fn),
    };
}

/** Plain one-line preview of a chat message. */
export function previewText(mes, max = 160) {
    const text = String(mes || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/[*_`~#>]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
