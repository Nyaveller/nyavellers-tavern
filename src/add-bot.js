import { icon } from './icons.js';
import { showToast, triggerNativeClick } from './utils.js';

/** Import or create a character, using SillyTavern's own import and create flows. */
export function openAddBotModal(ctxApi) {
    const hasAiCreator = Boolean(document.querySelector('.charCreator-icon, .charCreator_settings'));

    ctxApi.openModal({
        className: 'velvet-modal velvet-add-modal',
        html: `
            <div class="velvet-modal-header">
                <h2 class="velvet-modal-title">Add a character</h2>
                <button type="button" class="velvet-modal-close" data-close aria-label="Close">${icon('close')}</button>
            </div>
            <div class="velvet-modal-body">
                <div class="velvet-action-grid">
                    <button type="button" class="velvet-action-card" data-add="discover">
                        <span class="velvet-action-card-icon">${icon('compass')}</span>
                        <span class="velvet-action-card-title">Find one online</span>
                        <span class="velvet-action-card-desc">Search Chub, Wyvern and Pygmalion here</span>
                    </button>
                    <button type="button" class="velvet-action-card" data-add="url">
                        <span class="velvet-action-card-icon">${icon('link')}</span>
                        <span class="velvet-action-card-title">Paste a link</span>
                        <span class="velvet-action-card-desc">Chub, Janitor, Risu, Pygmalion & more</span>
                    </button>
                    <button type="button" class="velvet-action-card" data-add="file">
                        <span class="velvet-action-card-icon">${icon('upload')}</span>
                        <span class="velvet-action-card-title">Open a file</span>
                        <span class="velvet-action-card-desc">A character picture (.png), .charx or .json</span>
                    </button>
                    <button type="button" class="velvet-action-card" data-add="create">
                        <span class="velvet-action-card-icon">${icon('userPortrait')}</span>
                        <span class="velvet-action-card-title">Write your own</span>
                        <span class="velvet-action-card-desc">Start from an empty page</span>
                    </button>
                    ${hasAiCreator ? `
                    <button type="button" class="velvet-action-card" data-add="ai-creator">
                        <span class="velvet-action-card-icon">${icon('sparkles')}</span>
                        <span class="velvet-action-card-title">Make one with AI</span>
                        <span class="velvet-action-card-desc">Describe an idea and AI drafts it</span>
                    </button>
                    ` : ''}
                </div>
            </div>
        `,
        onMount: (root, close) => {
            root.querySelectorAll('[data-close]').forEach((btn) => btn.addEventListener('click', close));

            root.querySelector('[data-add="discover"]')?.addEventListener('click', () => {
                close();
                ctxApi.setView('discover');
            });

            root.querySelector('[data-add="url"]')?.addEventListener('click', () => {
                close();
                if (!triggerNativeClick('#external_import_button')) {
                    showToast('External import button not found', 'warning');
                }
            });

            root.querySelector('[data-add="file"]')?.addEventListener('click', () => {
                close();
                if (!triggerNativeClick('#character_import_button')) {
                    showToast('Character import button not found', 'warning');
                }
            });

            root.querySelector('[data-add="create"]')?.addEventListener('click', () => {
                close();
                ctxApi.openDrawer('right-nav');
                setTimeout(() => {
                    triggerNativeClick('#rm_button_create');
                }, 80);
            });

            root.querySelector('[data-add="ai-creator"]')?.addEventListener('click', () => {
                close();
                // Character Creator registers a wand/popup icon directly when enabled
                if (triggerNativeClick('.charCreator-icon')) {
                    return;
                }
                if (document.querySelector('.charCreator_settings')) {
                    ctxApi.openDrawer('extensions', { expandSelector: '.charCreator_settings' });
                    return;
                }
                showToast('Character Creator extension is not enabled', 'info');
            });
        },
    });
}
