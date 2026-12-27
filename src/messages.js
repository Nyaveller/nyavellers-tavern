/**
 * What you can do with a message: delete it and everything after it, edit, copy, rewrite.
 * The buttons sit on every message, so nothing is hidden behind a menu.
 */
import * as core from '../../../../../script.js';
import { deleteItemizedPromptForMessage } from '../../../../itemized-prompts.js';
import { icon } from './icons.js';
import { showToast } from './utils.js';

const narrow = matchMedia('(max-width: 639px)');
const BIG = 6; // Losing more than this keeps the undo up until the story moves on.

export function createMessages(ctxApi, { rewrite, more, guide, busy }) {
    const undoEl = document.createElement('div');
    undoEl.id = 'velvet-undo';
    undoEl.setAttribute('role', 'status');
    undoEl.hidden = true;
    let removed = null;
    let timer = 0;

    const chatEl = () => document.getElementById('chat');
    const chatId = () => {
        const c = ctxApi.getContext();
        return `${c.groupId || ''}|${c.groupId ? '' : c.characterId}|${c.getCurrentChatId?.() || ''}`;
    };

    function markLast() {
        const all = chatEl().querySelectorAll('.mes');
        all.forEach((m, i) => m.classList.toggle('last_mes', i === all.length - 1));
        core.refreshSwipeButtons();
    }

    function forget() {
        clearTimeout(timer);
        removed = null;
        undoEl.hidden = true;
    }

    /** Remove a message and every message below it. Nothing is asked first: it can be undone. */
    async function deleteFrom(id) {
        const chat = core.chat;
        if (!Number.isInteger(id) || id < 1 || id >= chat.length) return false;
        if (busy()) {
            showToast('Wait for the reply to finish, or stop it first', 'info');
            return false;
        }
        // An edit that is still open would be saved over the wrong message later.
        chatEl().querySelector('#curEditTextarea')?.closest('.mes')?.querySelector('.mes_edit_cancel')?.click();
        const messages = chat.slice(id);
        for (let i = chat.length - 1; i >= id; i--) deleteItemizedPromptForMessage(i);
        chat.length = id;
        chatEl().querySelectorAll('.mes').forEach((m) => Number(m.getAttribute('mesid')) >= id && m.remove());
        core.chat_metadata.tainted = true;
        removed = { at: id, messages, chat: chatId() };
        markLast();
        clearTimeout(timer);
        undoEl.innerHTML = `<span>${messages.length === 1 ? 'Message deleted' : `${messages.length} messages deleted`}</span><button type="button">Undo</button>`;
        undoEl.hidden = false;
        if (messages.length <= BIG) timer = setTimeout(forget, 12000);
        await core.saveChatConditional();
        const { eventSource, eventTypes } = ctxApi.getContext();
        await eventSource.emit(eventTypes.MESSAGE_DELETED, chat.length);
        return true;
    }

    async function undo() {
        const back = removed;
        if (!back) return;
        forget();
        if (back.chat !== chatId() || core.chat.length !== back.at || busy()) {
            showToast('The story has moved on, so that can no longer be undone', 'info');
            return;
        }
        for (const m of back.messages) {
            core.chat.push(m);
            core.addOneMessage(m, { scroll: false });
        }
        markLast();
        await core.saveChatConditional();
        ctxApi.refresh();
        chatEl().scrollTop = chatEl().scrollHeight;
    }
    undoEl.addEventListener('click', (e) => e.target.closest('button') && undo());

    async function copy(id) {
        const text = String(core.chat[id]?.mes || '');
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            // Phones only allow the modern way over https, and this is usually reached over plain http.
            const box = document.createElement('textarea');
            box.value = text;
            box.readOnly = true;
            box.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px';
            document.body.append(box);
            box.select();
            box.setSelectionRange(0, text.length);
            const ok = document.execCommand('copy');
            box.remove();
            if (!ok) return showToast('Your browser blocked copying', 'warning');
        }
        return showToast('Copied', 'success');
    }

    const button = (act, name, label, title) => `<button type="button" data-a="${act}" title="${title}" aria-label="${title}">${icon(name, 18)}${label ? `<span>${label}</span>` : ''}</button>`;

    function decorate(mes) {
        if (mes.querySelector(':scope > .vv-acts') || mes.closest('#message_template')) return;
        const row = document.createElement('div');
        row.className = 'vv-acts';
        row.innerHTML = `
            <span class="vv-acts-this">
                ${button('delete', 'trash', '', 'Delete this message and everything below it')}
                ${button('edit', 'edit', '', 'Edit')}
                ${button('copy', 'copy', '', 'Copy')}
            </span>
            <span class="vv-acts-next">
                ${button('rewrite', 'refresh', 'Rewrite', 'Write another version and keep this one')}
                ${button('continue', 'arrowRight', 'Continue', 'Make this reply longer')}
                ${button('guide', 'wand', 'Guide', 'Say what should happen next')}
            </span>
            <span class="vv-acts-reply">${button('rewrite', 'chat', 'Get a reply', 'Ask for a reply to this message')}</span>`;
        mes.append(row);
        const del = document.createElement('div');
        del.className = 'mes_button vv-del fa-solid fa-trash-can interactable';
        del.tabIndex = 0;
        del.setAttribute('role', 'button');
        del.title = 'Delete this message and everything below it';
        del.setAttribute('aria-label', del.title);
        del.dataset.a = 'delete';
        mes.querySelector('.mes_buttons')?.append(del);
    }

    function decorateAll() {
        chatEl()?.querySelectorAll('.mes').forEach(decorate);
    }

    function onClick(e) {
        const act = e.target.closest?.('.vv-acts [data-a], .vv-del')?.dataset.a;
        if (!document.body.classList.contains('velvet-ui-active')) return;
        if (!act) {
            // On a phone, tapping a message brings out its other buttons.
            const tapped = e.target.closest?.('.mes_text')?.closest('.mes');
            if (!tapped || !narrow.matches || e.target.closest('a, button, summary, img, video, textarea') || String(getSelection())) return;
            chatEl().querySelectorAll('.mes.is-open').forEach((m) => m !== tapped && m.classList.remove('is-open'));
            tapped.classList.toggle('is-open');
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        const mes = e.target.closest('.mes');
        const id = Number(mes.getAttribute('mesid'));
        if (act === 'delete') deleteFrom(id);
        else if (act === 'edit') mes.querySelector('.mes_edit')?.click();
        else if (act === 'copy') copy(id);
        else if (act === 'rewrite') rewrite();
        else if (act === 'continue') more();
        else if (act === 'guide') guide();
    }

    function mount() {
        const chat = chatEl();
        if (!chat || chat.dataset.velvetActs) return;
        chat.dataset.velvetActs = '1';
        chat.addEventListener('click', onClick);
        chat.addEventListener('keydown', (e) => {
            if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.vv-del')) onClick(e);
        });
        new MutationObserver((list) => {
            for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1 && n.classList.contains('mes')) decorate(n);
        }).observe(chat, { childList: true });
        decorateAll();
    }

    return {
        element: undoEl,
        mount,
        deleteFrom,
        undo,
        /** A new message or another chat makes the undo meaningless. */
        settle: () => {
            if (removed && (removed.chat !== chatId() || core.chat.length > removed.at)) forget();
        },
    };
}
