import * as personas from '../../../../personas.js';
import { icon } from './icons.js';
import { FALLBACK_AVATAR, escapeHtml, showToast } from './utils.js';

const url = (id) => (id ? `/User Avatars/${encodeURIComponent(id)}` : FALLBACK_AVATAR);

export function getActivePersona(ctx) {
    const id = personas.user_avatar;
    return { id, name: ctx?.name1 || 'You', art: url(id) };
}

/** Quick switcher for who you are playing as. Editing stays in SillyTavern's own persona panel. */
export async function openPersonaPicker(ctxApi) {
    const ctx = ctxApi.getContext();
    const names = ctx.powerUserSettings?.personas || {};
    const details = ctx.powerUserSettings?.persona_descriptions || {};
    const ids = (await personas.getUserAvatars(false).catch(() => [])) || [];
    const active = personas.user_avatar;
    const list = ids.filter((id) => names[id] || id === active)
        .sort((a, b) => Number(b === active) - Number(a === active) || String(names[a] || '').localeCompare(String(names[b] || '')));

    ctxApi.openModal({
        className: 'velvet-modal vv-personas',
        html: `
            <div class="velvet-modal-header"><h2 class="velvet-modal-title">Who are you playing as?</h2>
                <button type="button" class="velvet-modal-close" data-close aria-label="Close">${icon('close')}</button></div>
            <div class="velvet-modal-body"><div class="vv-persona-list">
                ${list.map((id) => {
                    const about = String(details[id]?.title || details[id]?.description || '').slice(0, 110);
                    return `<button type="button" class="vv-persona" data-id="${escapeHtml(id)}" aria-pressed="${id === active}">
                        <img src="${escapeHtml(url(id))}" alt="" loading="lazy" />
                        <span><strong>${escapeHtml(names[id] || ctx.name1)}</strong>${about ? `<small>${escapeHtml(about)}</small>` : ''}</span>
                        ${id === active ? icon('check') : ''}</button>`;
                }).join('')}
            </div></div>
            <div class="velvet-modal-footer"><button type="button" class="vv-btn" data-manage>${icon('edit')}<span>Create or edit personas</span></button></div>`,
        onMount: (root, close) => {
            root.querySelectorAll('img').forEach((i) => i.addEventListener('error', () => { i.src = FALLBACK_AVATAR; }, { once: true }));
            root.addEventListener('click', async (e) => {
                if (e.target.closest('[data-close]')) return close();
                if (e.target.closest('[data-manage]')) {
                    close();
                    return ctxApi.openDrawer('persona');
                }
                const id = e.target.closest('[data-id]')?.dataset.id;
                if (!id) return undefined;
                close();
                try {
                    await personas.setUserAvatar(id, { toastPersonaNameChange: false });
                    ctxApi.refresh();
                } catch (err) {
                    console.warn('[Nyaveller’s Tavern] Persona switch failed:', err);
                    showToast('Could not switch persona', 'error');
                }
                return undefined;
            });
        },
    });
}
