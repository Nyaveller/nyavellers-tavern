/**
 * Memory boxes (the Qvink Memory extension) are filled in under older messages, above what is on screen.
 * Safari does not hold the page still when that happens, so the text being read slides down.
 */
const BOX = 'qvink_memory_display';
const isBox = (n) => n.nodeType === 1 && n.classList.contains(BOX);

export function holdStillForMemories() {
    const chat = document.getElementById('chat');
    if (!chat || chat.dataset.velvetHold) return;
    chat.dataset.velvetHold = '1';
    const active = () => document.body.classList.contains('velvet-ui-active');
    // Browsers with scroll anchoring already keep the line you are reading in place.
    const anchored = () => getComputedStyle(chat).overflowAnchor === 'auto';

    const gap = () => Math.abs(chat.scrollHeight - chat.scrollTop - chat.clientHeight);

    /** How much room each message's memory box took the last time we looked. */
    let room = new WeakMap();
    const roomOf = (box) => {
        if (!box.offsetHeight) return 0;
        const s = getComputedStyle(box);
        return box.offsetHeight + parseFloat(s.marginTop) + parseFloat(s.marginBottom);
    };

    // SillyTavern follows new text until you scroll away from the end. Any other move here would look like you did.
    let following = true;
    chat.addEventListener('scroll', () => { following = gap() < 5; }, { passive: true });

    new MutationObserver((records) => {
        if (!records.some((r) => [...r.addedNodes, ...r.removedNodes].some(isBox)) || !active()) return;
        const top = chat.getBoundingClientRect().top;
        let above = 0;
        let all = 0;
        const next = new WeakMap();
        for (const mes of chat.querySelectorAll('.mes')) {
            const box = mes.querySelector(`.${BOX}`);
            const now = box ? roomOf(box) : 0;
            next.set(mes, now);
            const grew = now - (room.get(mes) ?? 0);
            if (!grew) continue;
            // Where the box started before the ones above it pushed it down.
            const start = (now ? box : mes.querySelector('.mes_text') || mes).getBoundingClientRect()[now ? 'top' : 'bottom'] - all;
            if (start < top) above += grew;
            all += grew;
        }
        room = next;
        if (!all) return;
        const follows = globalThis.SillyTavern?.getContext?.()?.powerUserSettings?.auto_scroll_chat_to_bottom !== false;
        if (follows ? following : gap() - all < 5) chat.scrollTop = chat.scrollHeight;
        else if (above && !anchored()) chat.scrollTop += above;
    }).observe(chat, { childList: true, subtree: true });
}
