/** One place to steer the story. The work is done by the Guided Generations extension. */
import { icon } from './icons.js';
import { escapeHtml, showToast, triggerNativeClick } from './utils.js';

const has = (id) => Boolean(document.getElementById(id));

/** What Guided Generations calls each tracker, in plain words. */
const TRACK = {
    Clothes: 'What everyone is wearing',
    State: 'Positions and what they are doing',
    Thinking: 'What they are thinking',
    Situational: 'Where they are and who is there',
    Rules: 'Rules they have learned',
    'Show Guides': 'See what is being tracked',
    'Edit Guides': 'Change what is being tracked',
    'Flush Guides': 'Stop tracking everything',
};

/** Guided Generations puts the instruction back in the message box afterwards, where it would be sent as a message. */
function clearWhenDone(box, text) {
    const working = () => document.body.classList.contains('velvet-generating');
    let started = false;
    let quiet = 0;
    const until = Date.now() + 5 * 60 * 1000;
    const timer = setInterval(() => {
        started ||= working();
        quiet = started && !working() ? quiet + 1 : 0;
        if (quiet < 4 && Date.now() < until) return;
        clearInterval(timer);
        if (started && box.value.trim() === text && document.activeElement !== box) {
            box.value = '';
            box.dispatchEvent(new Event('input', { bubbles: true }));
        }
    }, 250);
}

export function openGuide(ctxApi) {
    const box = document.getElementById('send_textarea');
    const ctx = ctxApi.getContext();
    const last = ctx.chat?.[ctx.chat.length - 1];
    const canRedo = last && !last.is_user && !last.is_system && ctx.chat.length > 1;
    const modes = [
        has('gg_response_button') && ['gg_response_button', 'chat', 'Write the next reply'],
        canRedo && has('gg_swipe_button') && ['gg_swipe_button', 'refresh', 'Redo the last reply'],
        canRedo && has('gg_continue_button') && ['gg_continue_button', 'arrowRight', 'Add to the last reply'],
        has('gg_impersonate_button') && ['gg_impersonate_button', 'penTool', 'Write my message'],
    ].filter(Boolean);
    if (!modes.length) {
        showToast('Turn on the Guided Generations extension to use this', 'info');
        return;
    }
    const items = [...document.querySelectorAll('#pg_tools_menu a')];
    const track = items.map((a, i) => [a.textContent.trim(), i]).filter(([n]) => TRACK[n]);

    ctxApi.openModal({
        className: 'velvet-sheet vv-guide',
        isSheet: true,
        html: `
            <div class="velvet-modal-header"><h2 class="velvet-modal-title">Guide the story</h2>
                <button type="button" class="velvet-modal-close" data-close aria-label="Close">${icon('close')}</button></div>
            <div class="velvet-modal-body">
                <textarea class="vv-guide-text" rows="3" aria-label="What should happen" placeholder="She finally admits it, but gets interrupted">${escapeHtml(box?.value || '')}</textarea>
                <div class="vv-guide-go">${modes.map(([id, ic, label], i) => `<button type="button" class="vv-btn${i ? '' : ' is-primary'}" data-go="${id}">${icon(ic)}<span>${label}</span></button>`).join('')}</div>
                ${track.length ? `<h3>Keep track of</h3><div class="vv-guide-track">${track.map(([n, i]) => `<button type="button" data-track="${i}">${escapeHtml(TRACK[n])}</button>`).join('')}</div>` : ''}
            </div>`,
        onMount: (root, close) => {
            root.addEventListener('click', (e) => {
                if (e.target.closest('[data-close]')) return close();
                const t = e.target.closest('[data-track]')?.dataset.track;
                if (t !== undefined) {
                    close();
                    return items[Number(t)].click();
                }
                const go = e.target.closest('[data-go]')?.dataset.go;
                if (!go) return undefined;
                const text = root.querySelector('.vv-guide-text').value.trim();
                if (!text && go !== 'gg_swipe_button') {
                    root.querySelector('.vv-guide-text').focus();
                    return undefined;
                }
                close();
                box.value = text;
                box.dispatchEvent(new Event('input', { bubbles: true }));
                if (go !== 'gg_impersonate_button') clearWhenDone(box, text);
                return triggerNativeClick(`#${go}`);
            });
        },
    });
}
