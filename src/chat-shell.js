import * as core from '../../../../../script.js';
import { createCast } from './cast.js';
import { openGuide } from './guide.js';
import { icon } from './icons.js';
import { homeEngines, homeModelLabel, isHomeEngine, isQuickDraft, pickReachableEngine, preferEngine, quickDraftNote, setQuickDraft, useHomeEngine } from './image-prompts.js';
import { createMessages } from './messages.js';
import {
    FALLBACK_AVATAR,
    escapeHtml,
    getActiveModelLabel,
    getCharAvatarUrl,
    getGroupAvatars,
    isApiConnected,
    isVisible,
    runSlashCommand,
    showToast,
    triggerNativeClick,
} from './utils.js';

const ONLINE_ENGINES = [
    {
        id: 'nanogpt',
        label: 'NanoGPT',
        cost: '~1–3¢/pic',
        badge: 'Best Pay-As-You-Go',
        secretKey: 'api_key_nanogpt',
        url: 'https://nano-gpt.com',
        width: 1024,
        height: 1024,
        hint: 'Pay-as-you-go from $0.10. Paste your NanoGPT API key below:',
    },
    {
        id: 'chutes',
        label: 'Chutes.ai',
        cost: '<1¢/pic',
        badge: 'Uncensored Illustrious',
        secretKey: 'api_key_chutes',
        url: 'https://chutes.ai',
        width: 832,
        height: 1216,
        hint: 'Ultra-cheap private uncensored GPUs. Paste your Chutes API key below:',
    },
    {
        id: 'novel',
        label: 'NovelAI',
        cost: 'Sub plan',
        badge: 'Anime Gold Standard',
        secretKey: 'api_key_novel',
        url: 'https://novelai.net',
        width: 832,
        height: 1216,
        hint: 'Best dedicated anime model (requires subscription). Paste your NovelAI token:',
    },
    {
        id: 'horde',
        label: 'AI Horde',
        cost: 'Free',
        badge: 'Volunteer Queue',
        secretKey: null,
        url: '',
        width: 512,
        height: 512,
        hint: 'Free anonymous community GPUs — no key needed, but may have a wait queue.',
    },
];

const SD_SOURCE_LABELS = {
    extras: 'Extras (Default)',
    horde: 'AI Horde',
    nanogpt: 'NanoGPT',
    chutes: 'Chutes.ai',
    novel: 'NovelAI',
    openrouter: 'OpenRouter',
    pollinations: 'Pollinations',
    auto: 'SD WebUI',
    sdcpp: 'stable-diffusion.cpp',
    vlad: 'SD.Next (Vlad)',
    drawthings: 'Draw Things',
    comfy: 'ComfyUI',
    openai: 'OpenAI',
    stability: 'Stability AI',
    huggingface: 'Hugging Face',
    togetherai: 'Together AI',
    electronhub: 'Electron Hub',
    bfl: 'Black Forest Labs',
    falai: 'fal.ai',
    xai: 'xAI (Grok)',
    google: 'Google',
    zai: 'Z.ai',
    workersai: 'Workers AI',
    aimlapi: 'AIML API',
};

let cachedSecretModulePromise = null;
function loadSecretModule() {
    if (!cachedSecretModulePromise) {
        cachedSecretModulePromise = import('../../../../secrets.js').catch(() => null);
    }
    return cachedSecretModulePromise;
}

function hasSavedSecret(secretKey, secretMod = null) {
    if (!secretKey) return false;
    const raw = secretMod?.secret_state?.[secretKey] ?? globalThis.secret_state?.[secretKey];
    if (Array.isArray(raw)) return raw.length > 0;
    return Boolean(raw);
}

function getEngineBadgeInfo(source) {
    const home = homeEngines().find((e) => e.id === source);
    if (home) return { text: home.pill || 'Free · Private', cls: 'is-free' };
    if (source === 'horde') return { text: 'Free · Queue', cls: 'is-free' };
    if (source === 'nanogpt') return { text: 'Fast · Uncensored', cls: 'is-fast' };
    if (source === 'chutes') return { text: 'Fast · Uncensored', cls: 'is-fast' };
    if (source === 'novel') return { text: 'Anime · Dedicated', cls: 'is-fast' };
    return {
        text: SD_SOURCE_LABELS[source] || (source ? String(source) : 'Not set'),
        cls: '',
    };
}

/**
 * Create the Velvet chat topbar, idempotent composer `+` trigger inside `#leftSendForm`,
 * and categorized Tools Sheet (Visuals & Voice, Writing & Steering, Chat & Story).
 * @param {object} ctxApi
 */
export function createChatShell(ctxApi) {
    /**
     * Check whether SillyTavern is actively generating (guarding against CSS overrides on `#mes_stop`).
     * @returns {boolean}
     */
    function isGenerationActive() {
        if (document.body?.dataset?.generating === 'true') return true;
        const stopEl = document.getElementById('mes_stop');
        if (!stopEl || stopEl.classList.contains('displayNone')) return false;
        const inlineDisplay = stopEl.style?.display;
        if (!inlineDisplay || inlineDisplay === 'none') return false;
        return isVisible(stopEl);
    }

    let isGenerating = isGenerationActive();
    let composerGuardBound = false;

    function isComposerDisconnected() {
        const ctx = ctxApi.getContext();
        const sendForm = document.getElementById('send_form');
        return !isApiConnected(ctx) || Boolean(sendForm?.classList.contains('no-connection'));
    }

    function syncComposerState(connected) {
        const sendForm = document.getElementById('send_form');
        const rightForm = document.getElementById('rightSendForm');
        const sendBtn = document.getElementById('send_but');
        const disconnected = !connected && !isGenerating;

        if (sendForm) {
            sendForm.classList.toggle('velvet-disconnected', !connected);
        }

        if (sendBtn) {
            if (disconnected) {
                if (sendBtn.dataset.velvetOrigTitle === undefined) {
                    sendBtn.dataset.velvetOrigTitle = sendBtn.getAttribute('title') || '';
                }
                sendBtn.setAttribute('title', 'Connect an AI');
                sendBtn.setAttribute('aria-label', 'Connect an AI');
            } else if (sendBtn.dataset.velvetOrigTitle !== undefined) {
                sendBtn.setAttribute('title', sendBtn.dataset.velvetOrigTitle);
                sendBtn.removeAttribute('aria-label');
                delete sendBtn.dataset.velvetOrigTitle;
            }
        }

        if (rightForm) {
            if (disconnected) {
                rightForm.setAttribute('role', 'button');
                rightForm.setAttribute('tabindex', '0');
                rightForm.setAttribute('title', 'Connect an AI');
                rightForm.setAttribute('aria-label', 'Connect an AI');
                rightForm.style.cursor = 'pointer';
            } else {
                rightForm.removeAttribute('role');
                rightForm.removeAttribute('tabindex');
                rightForm.removeAttribute('title');
                rightForm.removeAttribute('aria-label');
                rightForm.style.cursor = '';
            }
        }

        if (!composerGuardBound && rightForm) {
            composerGuardBound = true;
            rightForm.addEventListener('click', (e) => {
                if (!document.body.classList.contains('velvet-ui-active')) return;
                if (isGenerating || !isComposerDisconnected()) return;
                const target = e.target;
                if (target === rightForm || target?.closest?.('#send_but')) {
                    e.preventDefault();
                    e.stopPropagation();
                    ctxApi.openAI();
                }
            }, true);
            rightForm.addEventListener('keydown', (e) => {
                if (!document.body.classList.contains('velvet-ui-active')) return;
                if (isGenerating || !isComposerDisconnected()) return;
                if (e.key !== 'Enter' && e.key !== ' ') return;
                const target = e.target;
                if (target === rightForm || target?.closest?.('#send_but')) {
                    e.preventDefault();
                    e.stopPropagation();
                    ctxApi.openAI();
                }
            });
        }
    }

    const topbar = document.createElement('header');
    topbar.id = 'velvet-chat-topbar';
    topbar.setAttribute('aria-label', 'Active Chat');
    topbar.innerHTML = `
        <div class="velvet-topbar-left">
            <button type="button" id="velvet-chat-back" class="velvet-icon-btn" aria-label="Back to library" title="Back to library">
                ${icon('chevronLeft')}
            </button>
            <button type="button" id="velvet-chat-who" title="Character page" aria-label="Open character page"><img id="velvet-chat-avatar" src="${FALLBACK_AVATAR}" alt="" /></button>
            <div class="velvet-chat-identity">
                <div id="velvet-chat-name">No chat open</div>
                <button type="button" id="velvet-chat-subtitle" class="velvet-subtitle-btn" title="Change AI model"><span class="velvet-status-dot"></span><span class="velvet-subtitle-text">Not connected</span></button>
            </div>
        </div>
        <div class="velvet-topbar-right">
            <button type="button" id="velvet-chat-new" class="velvet-icon-btn vv-hide-narrow" aria-label="New chat" title="New chat">${icon('messageSquarePlus')}</button>
            <button type="button" id="velvet-chat-image" class="velvet-icon-btn vv-hide-narrow" aria-label="Generate image" title="Generate image">${icon('image')}</button>
            <button type="button" id="velvet-chat-voice" class="velvet-icon-btn vv-hide-narrow" aria-label="Toggle voice narration" aria-pressed="false" title="Toggle voice (TTS)">${icon('volumeOff')}</button>
            <button type="button" id="velvet-chat-tools" class="velvet-icon-btn" aria-label="Open chat tools" title="Chat tools">${icon('wand')}</button>
            <button type="button" id="velvet-chat-immersive" class="velvet-icon-btn" aria-label="Immersive mode" title="Immersive mode">${icon('expand')}</button>
            <button type="button" id="velvet-chat-info" class="velvet-icon-btn" aria-label="Chat details" title="Chat details" aria-pressed="false">${icon('panelRight')}</button>
        </div>
    `;

    const backBtn = topbar.querySelector('#velvet-chat-back');
    const avatarEl = topbar.querySelector('#velvet-chat-avatar');
    const nameEl = topbar.querySelector('#velvet-chat-name');
    const subtitleEl = topbar.querySelector('#velvet-chat-subtitle');
    const imageBtn = topbar.querySelector('#velvet-chat-image');
    const voiceBtn = topbar.querySelector('#velvet-chat-voice');
    const toolsBtn = topbar.querySelector('#velvet-chat-tools');
    const infoBtn = topbar.querySelector('#velvet-chat-info');

    avatarEl.addEventListener('error', () => {
        if (avatarEl.src !== FALLBACK_AVATAR) avatarEl.src = FALLBACK_AVATAR;
    });

    function getTtsEnabled() {
        const ctx = ctxApi.getContext();
        if (ctx?.extensionSettings?.tts && typeof ctx.extensionSettings.tts.enabled === 'boolean') {
            return ctx.extensionSettings.tts.enabled;
        }
        const checkbox = document.getElementById('tts_enabled');
        return Boolean(checkbox?.checked);
    }

    function syncVoiceButton() {
        const enabled = getTtsEnabled();
        voiceBtn.classList.toggle('is-active', enabled);
        // Until a voice is set up the button would do nothing.
        const voices = ctxApi.getContext()?.extensionSettings?.tts;
        document.body.classList.toggle('velvet-has-voice', enabled || Object.keys(voices?.[voices?.currentProvider]?.voiceMap || {}).length > 0);
        voiceBtn.setAttribute('aria-pressed', String(enabled));
        voiceBtn.setAttribute('title', enabled ? 'Voice narration ON (click to mute)' : 'Voice narration OFF (click to enable)');
        voiceBtn.innerHTML = enabled ? icon('volumeOn') : icon('volumeOff');
    }

    function toggleVoice() {
        const ctx = ctxApi.getContext();
        const next = !getTtsEnabled();

        if (ctx?.extensionSettings) {
            if (!ctx.extensionSettings.tts) ctx.extensionSettings.tts = {};
            ctx.extensionSettings.tts.enabled = next;
        }

        const checkbox = document.getElementById('tts_enabled');
        if (checkbox) {
            checkbox.checked = next;
            checkbox.dispatchEvent(new Event('change', { bubbles: true }));
        }

        if (typeof ctx?.saveSettingsDebounced === 'function') {
            ctx.saveSettingsDebounced();
        }

        syncVoiceButton();
        showToast(next ? 'Voice narration enabled' : 'Voice narration muted', 'info');
    }

    function updateTopbar() {
        const ctx = ctxApi.getContext();
        const modelLabel = getActiveModelLabel(ctx);
        const connected = isApiConnected(ctx);
        const dotEl = subtitleEl.querySelector('.velvet-status-dot');
        const textEl = subtitleEl.querySelector('.velvet-subtitle-text');

        if (ctx?.groupId) {
            const group = (ctx.groups || []).find((g) => String(g?.id) === String(ctx.groupId));
            nameEl.textContent = group?.name || 'Group Chat';
            const avatars = getGroupAvatars(group, ctx.characters || []);
            avatarEl.src = avatars.primary;
            const memberCount = Array.isArray(group?.members) ? group.members.length : 0;
            if (textEl) {
                textEl.textContent = isGenerating
                    ? 'Typing…'
                    : `${memberCount} ${memberCount === 1 ? 'member' : 'members'}, ${modelLabel}`;
            }
        } else if (ctx?.characterId !== undefined && ctx?.characterId !== null && ctx?.characterId !== '') {
            const char = ctx.characters?.[ctx.characterId];
            nameEl.textContent = char?.name || ctx.name2 || 'Chat';
            avatarEl.src = getCharAvatarUrl(char?.avatar);
            if (textEl) {
                textEl.textContent = isGenerating ? 'Typing…' : modelLabel;
            }
        } else {
            nameEl.textContent = 'No chat open';
            avatarEl.src = FALLBACK_AVATAR;
            if (textEl) {
                textEl.textContent = isGenerating ? 'Typing…' : modelLabel;
            }
        }

        if (dotEl) {
            dotEl.classList.toggle('is-online', connected && !isGenerating);
            dotEl.classList.toggle('is-typing', isGenerating);
            dotEl.classList.toggle('is-offline', !connected && !isGenerating);
        }

        document.body.classList.toggle('velvet-generating', isGenerating);
        syncComposerState(connected);
        syncVoiceButton();
    }

    function injectComposerPlus() {
        const leftForm = document.getElementById('leftSendForm');
        if (!leftForm) return;
        if (document.getElementById('velvet-composer-plus')) return;

        const plusBtn = document.createElement('button');
        plusBtn.type = 'button';
        plusBtn.id = 'velvet-composer-plus';
        plusBtn.className = 'velvet-composer-plus-btn interactable';
        plusBtn.setAttribute('aria-label', 'Open chat tools');
        plusBtn.setAttribute('title', 'Tools, images, voice & steering');
        plusBtn.innerHTML = icon('plus');
        plusBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            openToolsSheet();
        });

        // Prepend cleanly without moving or cloning any existing native nodes
        leftForm.insertBefore(plusBtn, leftForm.firstChild);
    }

    function narrateLastMessage() {
        const mediaControl = document.getElementById('tts_media_control');
        if (mediaControl && isVisible(mediaControl)) {
            mediaControl.click();
            return;
        }
        const narrateBtns = Array.from(document.querySelectorAll('#chat .mes .mes_narrate'));
        const lastBtn = narrateBtns[narrateBtns.length - 1];
        if (lastBtn) {
            lastBtn.click();
            return;
        }
        const ctx = ctxApi.getContext();
        runSlashCommand(ctx, '/narrate');
    }

    /** Start a picture. Someone's own picture computer is swapped for their other one when it is off. */
    async function drawImage(ctx, request) {
        await pickReachableEngine(ctx, showToast);
        // Pasted text is only a description: it must not run other commands or fill in macros.
        const plain = String(request).replace(/\|/g, ',').replace(/\{[:{]|[:}]\}/g, ' ').replace(/^[\s/]+/, '').replace(/\s+/g, ' ').trim();
        return runSlashCommand(ctx, `/imagine ${plain}`);
    }

    function openImagePromptModal() {
        const ctx = ctxApi.getContext();
        const sd = ctx?.extensionSettings?.sd || {};
        const styles = Array.isArray(sd.styles) ? sd.styles : [];
        const currentStyle = sd.style || '';
        const currentSource = sd.source || 'horde';
        const IMAGE_ENGINES = [...homeEngines(), ...ONLINE_ENGINES];
        const labelOf = (id) => homeEngines().find((e) => e.id === id)?.label || SD_SOURCE_LABELS[id];
        const sourceLabel = labelOf(sd.source) || (sd.source ? String(sd.source) : 'Not set');
        const quickNote = quickDraftNote(sd);
        const modelLabel = homeModelLabel(sd) || (sd.model ? String(sd.model) : 'Default model');
        const refineEnabled = Boolean(sd.refine_mode);
        const badgeInfo = getEngineBadgeInfo(currentSource);
        const styleOptionsHtml = styles.length
            ? styles.map((s) => {
                const name = String(s?.name || '');
                const selected = name === currentStyle ? ' selected' : '';
                return `<option value="${escapeHtml(name)}"${selected}>${escapeHtml(name)}</option>`;
            }).join('')
            : '<option value="">Default style</option>';

        const initialSelectedEngine = IMAGE_ENGINES.some((e) => e.id === currentSource)
            ? currentSource
            : 'horde';

        ctxApi.openModal({
            className: 'velvet-modal velvet-image-modal',
            html: `
                <div class="velvet-modal-header">
                    <div>
                        <h2 class="velvet-modal-title">Draw a picture</h2>
                        <p class="velvet-image-meta">${escapeHtml(sourceLabel)} · ${escapeHtml(modelLabel)}</p>
                    </div>
                    <button type="button" class="velvet-modal-close" data-close aria-label="Close">${icon('close')}</button>
                </div>

                <div class="velvet-modal-body">
                    <details class="velvet-engine-disclosure">
                        <summary class="velvet-engine-summary">
                            <span class="velvet-engine-summary-left">
                                ${icon('zap', 14)}
                                <span>Who draws it</span>
                            </span>
                            <span class="velvet-engine-summary-right">
                                <span class="velvet-engine-badge ${badgeInfo.cls}" data-engine-badge>${escapeHtml(badgeInfo.text)}</span>
                                ${icon('chevronDown', 'velvet-engine-chevron')}
                            </span>
                        </summary>
                        <div class="velvet-engine-body">
                            <div class="velvet-engine-grid">
                                ${IMAGE_ENGINES.map((eng) => `
                                    <button type="button" class="velvet-engine-card${eng.id === initialSelectedEngine ? ' is-selected' : ''}${eng.id === currentSource ? ' is-active' : ''}" data-engine-id="${eng.id}" aria-pressed="${eng.id === initialSelectedEngine ? 'true' : 'false'}">
                                        <span class="velvet-engine-card-top">
                                            <span class="velvet-engine-card-name">${escapeHtml(eng.label)}</span>
                                            <span class="velvet-engine-card-cost">${escapeHtml(eng.cost)}</span>
                                        </span>
                                        <span class="velvet-engine-card-bottom">
                                            <span class="velvet-engine-card-sub">${escapeHtml(eng.badge)}</span>
                                            ${eng.id === currentSource ? '<span class="velvet-engine-active-pill">Active</span>' : ''}
                                        </span>
                                    </button>
                                `).join('')}
                            </div>
                            <div class="velvet-engine-key-box" data-engine-panel></div>
                        </div>
                    </details>

                    <div class="velvet-preview-section">
                        <h3 class="velvet-section-label">Draw from the chat</h3>
                        <div class="velvet-image-quick-row">
                            <button type="button" class="velvet-chip" data-quick-imagine="last">${icon('image', 14)}<span>Last Scene</span></button>
                            <button type="button" class="velvet-chip" data-quick-imagine="you">${icon('sparkles', 14)}<span>Character</span></button>
                            <button type="button" class="velvet-chip" data-quick-imagine="face">${icon('camera', 14)}<span>Portrait</span></button>
                            <button type="button" class="velvet-chip" data-quick-imagine="background">${icon('wallpaper', 14)}<span>Background</span></button>
                        </div>
                    </div>

                    <div class="velvet-preview-section">
                        <label class="velvet-section-label" for="velvet-img-prompt">Or describe it</label>
                        <textarea id="velvet-img-prompt" class="velvet-image-textarea" rows="4" placeholder="Describe the anime scene, pose, outfit, mood, lighting… (e.g. 1girl, rooftop at sunset, wind in hair, smiling)"></textarea>
                    </div>

                    <div class="velvet-image-controls">
                        <div class="velvet-preview-section velvet-image-style-wrap">
                            <label class="velvet-section-label" for="velvet-img-style">Style</label>
                            <select id="velvet-img-style" class="velvet-image-select"${styles.length ? '' : ' disabled'}>${styleOptionsHtml}</select>
                        </div>
                        <button type="button" class="velvet-btn-ghost velvet-image-settings-btn" data-open-sd-settings>
                            ${icon('sliders', 14)}
                            <span>Image Settings</span>
                        </button>
                    </div>

                    <label class="velvet-image-toggle-row" for="velvet-img-extend">
                        <span class="velvet-image-toggle-text">
                            <strong>Fill in the details for me</strong>
                            <small>Your chat AI turns a short description into a full prompt</small>
                        </span>
                        <span class="velvet-switch">
                            <input type="checkbox" id="velvet-img-extend"${sd.free_extend ? ' checked' : ''}>
                            <span class="velvet-switch-track"></span>
                        </span>
                    </label>

                    ${quickNote ? `<label class="velvet-image-toggle-row" for="velvet-img-quick">
                        <span class="velvet-image-toggle-text">
                            <strong>Quick draft</strong>
                            <small>${escapeHtml(quickNote)}</small>
                        </span>
                        <span class="velvet-switch">
                            <input type="checkbox" id="velvet-img-quick"${isQuickDraft(sd) ? ' checked' : ''}>
                            <span class="velvet-switch-track"></span>
                        </span>
                    </label>` : ''}

                    <label class="velvet-image-toggle-row" for="velvet-img-refine">
                        <span class="velvet-image-toggle-text">
                            <strong>Review AI prompt before drawing</strong>
                            <small>Pause to inspect or edit the generated prompt before rendering</small>
                        </span>
                        <span class="velvet-switch">
                            <input type="checkbox" id="velvet-img-refine"${refineEnabled ? ' checked' : ''}>
                            <span class="velvet-switch-track"></span>
                        </span>
                    </label>
                </div>

                <div class="velvet-modal-footer">
                    <button type="button" class="velvet-btn-ghost" data-close>Cancel</button>
                    <button type="button" class="velvet-btn-primary" data-submit-image>
                        ${icon('image', 15)}
                        <span>Generate Image</span>
                    </button>
                </div>
            `,
            onMount: (root, close) => {
                root.querySelectorAll('[data-close]').forEach((btn) => btn.addEventListener('click', close));

                const promptEl = root.querySelector('#velvet-img-prompt');
                const styleEl = root.querySelector('#velvet-img-style');
                const refineEl = root.querySelector('#velvet-img-refine');
                const metaEl = root.querySelector('.velvet-image-meta');
                const badgeEl = root.querySelector('[data-engine-badge]');
                const enginePanel = root.querySelector('[data-engine-panel]');
                let selectedEngineId = initialSelectedEngine;
                let secretMod = null;

                const syncEngineHeader = (source, model) => {
                    const label = labelOf(source) || (source ? String(source) : 'Not set');
                    const mLabel = model ? String(model) : 'Default model';
                    if (metaEl) metaEl.textContent = `${label} · ${mLabel}`;
                    if (badgeEl) {
                        const info = getEngineBadgeInfo(source);
                        badgeEl.textContent = info.text;
                        badgeEl.classList.remove('is-free', 'is-fast');
                        if (info.cls) badgeEl.classList.add(info.cls);
                    }
                    root.querySelectorAll('[data-engine-id]').forEach((card) => {
                        const id = card.dataset.engineId;
                        const active = id === source;
                        card.classList.toggle('is-active', active);
                        const bottom = card.querySelector('.velvet-engine-card-bottom');
                        const existingPill = bottom?.querySelector('.velvet-engine-active-pill');
                        if (active && bottom && !existingPill) {
                            const pill = document.createElement('span');
                            pill.className = 'velvet-engine-active-pill';
                            pill.textContent = 'Active';
                            bottom.appendChild(pill);
                        } else if (!active && existingPill) {
                            existingPill.remove();
                        }
                    });
                };

                const currentLiveSource = () => ctxApi.getContext()?.extensionSettings?.sd?.source || currentSource;

                const renderEnginePanel = () => {
                    if (!enginePanel) return;
                    const eng = IMAGE_ENGINES.find((e) => e.id === selectedEngineId) || IMAGE_ENGINES[0];
                    root.querySelectorAll('[data-engine-id]').forEach((card) => {
                        const selected = card.dataset.engineId === eng.id;
                        card.classList.toggle('is-selected', selected);
                        card.setAttribute('aria-pressed', String(selected));
                    });

                    if (!eng.secretKey) {
                        enginePanel.innerHTML = `
                            <p class="velvet-engine-hint">${escapeHtml(eng.hint)}</p>
                            <button type="button" class="velvet-btn-secondary velvet-engine-action" data-engine-switch>
                                ${escapeHtml(eng.id === currentLiveSource() ? `${eng.label} is active` : `Switch to ${eng.label}`)}
                            </button>
                        `;
                        enginePanel.querySelector('[data-engine-switch]')?.addEventListener('click', () => applyEngineSwitch(eng));
                        return;
                    }

                    const activeSource = ctxApi.getContext()?.extensionSettings?.sd?.source || currentSource;
                    const activeLabel = labelOf(activeSource) || (activeSource ? String(activeSource) : 'Not set');
                    const switchingNote = eng.id !== activeSource
                        ? `<span class="velvet-engine-current-note">Currently active: <strong>${escapeHtml(activeLabel)}</strong></span>`
                        : '';
                    const alreadySaved = hasSavedSecret(eng.secretKey, secretMod);
                    const linkHtml = eng.url
                        ? ` <a href="${escapeHtml(eng.url)}" target="_blank" rel="noopener noreferrer" class="velvet-engine-link">Get key</a>`
                        : '';
                    const savedNote = alreadySaved
                        ? '<span class="velvet-engine-saved">Key already saved — leave blank to switch without overwriting.</span>'
                        : '';
                    const btnLabel = eng.id === activeSource
                        ? 'Update Key'
                        : (alreadySaved ? `Switch to ${eng.label}` : `Save & Switch to ${eng.label}`);

                    enginePanel.innerHTML = `
                        ${switchingNote}
                        <p class="velvet-engine-hint">${escapeHtml(eng.hint)}${linkHtml}</p>
                        ${savedNote}
                        <div class="velvet-engine-input-row">
                            <input type="password" id="velvet-engine-key" class="velvet-engine-input" aria-label="${escapeHtml(eng.label)} API key" autocomplete="off" placeholder="${alreadySaved ? 'Key saved (paste to replace)…' : 'Paste API key here...'}" />
                            <button type="button" class="velvet-btn-primary velvet-engine-action" data-engine-switch>
                                ${escapeHtml(btnLabel)}
                            </button>
                        </div>
                    `;

                    const keyInput = enginePanel.querySelector('#velvet-engine-key');
                    const switchBtn = enginePanel.querySelector('[data-engine-switch]');
                    switchBtn?.addEventListener('click', () => applyEngineSwitch(eng, keyInput, switchBtn));
                    keyInput?.addEventListener('keydown', (e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            applyEngineSwitch(eng, keyInput, switchBtn);
                        }
                    });
                };

                const applyEngineSwitch = async (eng, keyInput = null, actionBtn = null) => {
                    const liveCtx = ctxApi.getContext();
                    const keyVal = String(keyInput?.value || '').trim();

                    if (eng.secretKey) {
                        const alreadySaved = hasSavedSecret(eng.secretKey, secretMod);
                        if (!keyVal && !alreadySaved) {
                            showToast(`Paste your ${eng.label} API key first`, 'warning');
                            keyInput?.focus?.();
                            return;
                        }
                        if (keyVal) {
                            if (actionBtn) actionBtn.disabled = true;
                            try {
                                if (typeof secretMod?.writeSecret === 'function') {
                                    const writtenId = await secretMod.writeSecret(eng.secretKey, keyVal, eng.label);
                                    if (!writtenId) {
                                        showToast(`Failed to save ${eng.label} API key`, 'error');
                                        return;
                                    }
                                    if (keyInput) keyInput.value = '';
                                } else {
                                    const headers = typeof liveCtx?.getRequestHeaders === 'function'
                                        ? liveCtx.getRequestHeaders()
                                        : { 'Content-Type': 'application/json' };
                                    const resp = await fetch('/api/secrets/write', {
                                        method: 'POST',
                                        headers,
                                        body: JSON.stringify({ key: eng.secretKey, value: keyVal, label: eng.label }),
                                    });
                                    if (!resp.ok) {
                                        showToast(`Failed to save ${eng.label} API key (HTTP ${resp.status})`, 'error');
                                        return;
                                    }
                                    if (keyInput) keyInput.value = '';
                                    if (typeof secretMod?.readSecretState === 'function') {
                                        await secretMod.readSecretState();
                                    } else if (typeof globalThis.readSecretState === 'function') {
                                        await globalThis.readSecretState();
                                    }
                                    const secretEvent = liveCtx?.eventTypes?.SECRET_WRITTEN || liveCtx?.event_types?.SECRET_WRITTEN;
                                    if (secretEvent && typeof liveCtx?.eventSource?.emit === 'function') {
                                        await liveCtx.eventSource.emit(secretEvent, eng.secretKey);
                                    }
                                }
                            } catch (err) {
                                console.warn('[Nyaveller’s Tavern] Secret write error:', err);
                                showToast(`Could not save ${eng.label} API key`, 'error');
                                return;
                            } finally {
                                if (actionBtn) actionBtn.disabled = false;
                            }
                        }
                    }

                    preferEngine(liveCtx, eng.id);
                    if (isHomeEngine(eng.id)) {
                        if (actionBtn) actionBtn.disabled = true;
                        await useHomeEngine(liveCtx, eng.id);
                        close();
                        openImagePromptModal();
                        showToast(`Switched image engine to ${eng.label}`, 'success');
                        return;
                    }

                    if (liveCtx?.extensionSettings) {
                        if (!liveCtx.extensionSettings.sd) liveCtx.extensionSettings.sd = {};
                        const liveSd = liveCtx.extensionSettings.sd;
                        liveSd.source = eng.id;
                        liveSd.width = eng.width;
                        liveSd.height = eng.height;
                    }

                    const nativeWidth = document.getElementById('sd_width');
                    const nativeHeight = document.getElementById('sd_height');
                    if (nativeWidth) {
                        nativeWidth.value = String(eng.width);
                        nativeWidth.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                    if (nativeHeight) {
                        nativeHeight.value = String(eng.height);
                        nativeHeight.dispatchEvent(new Event('input', { bubbles: true }));
                    }

                    const nativeSource = document.getElementById('sd_source');
                    if (nativeSource) {
                        const hasOpt = Array.from(nativeSource.options || []).some((o) => o.value === eng.id);
                        if (hasOpt) {
                            nativeSource.value = eng.id;
                            nativeSource.dispatchEvent(new Event('change', { bubbles: true }));
                        }
                    }

                    liveCtx?.saveSettingsDebounced?.();
                    const updatedSd = liveCtx?.extensionSettings?.sd || {};
                    syncEngineHeader(eng.id, updatedSd.model);
                    renderEnginePanel();
                    showToast(`Switched image engine to ${eng.label}`, 'success');
                };

                root.querySelectorAll('[data-engine-id]').forEach((card) => {
                    card.addEventListener('click', () => {
                        const id = card.dataset.engineId;
                        if (!id) return;
                        selectedEngineId = id;
                        renderEnginePanel();
                    });
                });

                renderEnginePanel();
                loadSecretModule().then((mod) => {
                    secretMod = mod;
                    if (root.isConnected) renderEnginePanel();
                });

                setTimeout(() => promptEl?.focus?.(), 30);

                const applyStyle = () => {
                    const liveCtx = ctxApi.getContext();
                    const liveSd = liveCtx?.extensionSettings?.sd;
                    if (!liveSd || !styleEl) return;
                    const chosen = styleEl.value;
                    const match = Array.isArray(liveSd.styles) ? liveSd.styles.find((s) => s?.name === chosen) : null;
                    if (!match) return;
                    liveSd.style = match.name;
                    liveSd.prompt_prefix = match.prefix ?? '';
                    liveSd.negative_prompt = match.negative ?? '';
                    const nativeStyle = document.getElementById('sd_style');
                    const nativePrefix = document.getElementById('sd_prompt_prefix');
                    const nativeNeg = document.getElementById('sd_negative_prompt');
                    if (nativeStyle) {
                        nativeStyle.value = match.name;
                        nativeStyle.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                    if (nativePrefix) {
                        nativePrefix.value = liveSd.prompt_prefix;
                        nativePrefix.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                    if (nativeNeg) {
                        nativeNeg.value = liveSd.negative_prompt;
                        nativeNeg.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                    liveCtx?.saveSettingsDebounced?.();
                };

                styleEl?.addEventListener('change', applyStyle);

                root.querySelector('#velvet-img-quick')?.addEventListener('change', (e) => {
                    const liveCtx = ctxApi.getContext();
                    setQuickDraft(liveCtx, e.target.checked);
                    const liveSd = liveCtx?.extensionSettings?.sd;
                    const model = homeModelLabel(liveSd);
                    if (metaEl && model) metaEl.textContent = `${labelOf(liveSd.source)} · ${model}`;
                });

                root.querySelector('#velvet-img-extend')?.addEventListener('change', (e) => {
                    const liveCtx = ctxApi.getContext();
                    const liveSd = liveCtx?.extensionSettings?.sd;
                    if (liveSd) liveSd.free_extend = e.target.checked;
                    const nativeExtend = document.getElementById('sd_free_extend');
                    if (nativeExtend) nativeExtend.checked = e.target.checked;
                    liveCtx?.saveSettingsDebounced?.();
                });

                refineEl?.addEventListener('change', () => {
                    const liveCtx = ctxApi.getContext();
                    const liveSd = liveCtx?.extensionSettings?.sd;
                    const next = Boolean(refineEl.checked);
                    if (liveSd) liveSd.refine_mode = next;
                    const nativeRefine = document.getElementById('sd_refine_mode');
                    if (nativeRefine && nativeRefine.checked !== next) {
                        nativeRefine.checked = next;
                        nativeRefine.dispatchEvent(new Event('input', { bubbles: true }));
                        nativeRefine.dispatchEvent(new Event('change', { bubbles: true }));
                    } else {
                        liveCtx?.saveSettingsDebounced?.();
                    }
                });

                root.querySelector('[data-open-sd-settings]')?.addEventListener('click', () => {
                    close();
                    ctxApi.openDrawer('extensions', { expandSelector: '#sd_container' });
                });

                root.querySelectorAll('[data-quick-imagine]').forEach((btn) => {
                    btn.addEventListener('click', () => {
                        const mode = btn.dataset.quickImagine;
                        close();
                        drawImage(ctxApi.getContext(), mode);
                    });
                });

                const submitCustom = () => {
                    const raw = String(promptEl?.value || '').trim();
                    if (!raw) {
                        showToast('Describe the picture first, or pick one of the four buttons', 'info');
                        promptEl?.focus?.();
                        return;
                    }
                    const cleaned = raw.replace(/\r?\n+/g, ', ').replace(/\|/g, ',').replace(/\s+/g, ' ').trim();
                    close();
                    drawImage(ctxApi.getContext(), cleaned);
                };

                root.querySelector('[data-submit-image]')?.addEventListener('click', submitCustom);
                promptEl?.addEventListener('keydown', (e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        submitCustom();
                    }
                });
            },
        });
    }

    function openToolsSheet() {
        const ctx = ctxApi.getContext();
        const qrActive = ctxApi.isQrBarShown?.() ?? false;
        const hasGuidedReply = Boolean(document.getElementById('gg_response_button'));
        const hasGuidedSwipe = Boolean(document.getElementById('gg_swipe_button'));
        const hasTimelines = Boolean(document.getElementById('show_timeline_view'));
        const hasMemory = Boolean(document.getElementById('qvink_memory_settings'));
        const renderSection = (label, items) => {
            const visibleItems = items.filter(Boolean);
            if (!visibleItems.length) return '';
            return `
                <div class="velvet-tools-section">
                    <h3 class="velvet-section-label">${label}</h3>
                    <div class="velvet-tools-grid">
                        ${visibleItems.join('')}
                    </div>
                </div>
            `;
        };

        const visualsSection = renderSection('Visuals & Voice', [
            `<button type="button" class="velvet-tool-item" data-tool="imagine-custom" title="Write a custom image prompt or pick style">
                ${icon('penTool')}
                <span>Draw a Picture</span>
            </button>`,
            `<button type="button" class="velvet-tool-item" data-tool="voice-toggle" title="Read replies aloud">
                ${icon(getTtsEnabled() ? 'volumeOff' : 'volumeOn')}
                <span>${getTtsEnabled() ? 'Turn voice off' : 'Turn voice on'}</span>
            </button>`,
            `<button type="button" class="velvet-tool-item" data-tool="imagine-last" title="Generate scene image (/imagine last)">
                ${icon('image')}
                <span>Draw Scene</span>
            </button>`,
            `<button type="button" class="velvet-tool-item" data-tool="imagine-you" title="Generate character image (/imagine you)">
                ${icon('sparkles')}
                <span>Draw Character</span>
            </button>`,
            `<button type="button" class="velvet-tool-item" data-tool="imagine-face" title="Generate portrait (/imagine face)">
                ${icon('camera')}
                <span>Draw Portrait</span>
            </button>`,
            `<button type="button" class="velvet-tool-item" data-tool="narrate-last" title="Play or stop TTS for last message">
                ${icon('volumeOn')}
                <span>Narrate Last</span>
            </button>`,
            `<button type="button" class="velvet-tool-item" data-tool="voice-settings" title="Speech playback & voice settings">
                ${icon('sliders')}
                <span>Voice Settings</span>
            </button>`,
        ]);

        const writingSection = renderSection('Writing & Steering', [
            hasGuidedReply || hasGuidedSwipe ? `<button type="button" class="velvet-tool-item" data-tool="guide" title="Say what should happen next">
                ${icon('wand')}
                <span>Guide the Story</span>
            </button>` : '',
            `<button type="button" class="velvet-tool-item" data-tool="continue" title="Extend the last message">
                ${icon('arrowRight')}
                <span>Continue</span>
            </button>`,
            `<button type="button" class="velvet-tool-item" data-tool="impersonate" title="Draft your next reply">
                ${icon('edit')}
                <span>${ctxApi.isSimple() ? 'Write for Me' : 'Impersonate'}</span>
            </button>`,
            `<button type="button" class="velvet-tool-item ${qrActive ? 'is-active' : ''}" data-tool="toggle-qr" title="${qrActive ? 'Hide Quick Replies bar' : 'Show Quick Replies bar'}">
                ${icon('layers')}
                <span>${qrActive ? 'Hide Quick Replies' : 'Quick Replies'}</span>
            </button>`,
        ]);

        const storySection = renderSection('Chat & Story', [
            `<button type="button" class="velvet-tool-item" data-tool="join" title="Bring another character into this chat">
                ${icon('users')}
                <span>Add a Character</span>
            </button>`,
            `<button type="button" class="velvet-tool-item" data-tool="immersive" title="Hide everything but the story">
                ${icon('expand')}
                <span>Full Screen</span>
            </button>`,
            `<button type="button" class="velvet-tool-item" data-tool="new-chat" title="Start a fresh thread">
                ${icon('plus')}
                <span>New Chat</span>
            </button>`,
            `<button type="button" class="velvet-tool-item" data-tool="manage-chats" title="Switch or delete threads">
                ${icon('messageSquarePlus')}
                <span>Manage Chats</span>
            </button>`,
            `<button type="button" class="velvet-tool-item" data-tool="authors-note" title="Inject persistent guidance">
                ${icon('note')}
                <span>Author’s Note</span>
            </button>`,
            hasTimelines ? `<button type="button" class="velvet-tool-item" data-tool="timelines" title="Explore story branches">
                ${icon('gitBranch')}
                <span>Timelines</span>
            </button>` : '',
            hasMemory ? `<button type="button" class="velvet-tool-item" data-tool="memory-settings" title="Configure auto-summarization & long-term memory">
                ${icon('layers')}
                <span>Memory</span>
            </button>` : '',
            `<button type="button" class="velvet-tool-item" data-tool="persona" title="Change who you play as">
                ${icon('user')}
                <span>Persona</span>
            </button>`,
            `<button type="button" class="velvet-tool-item" data-tool="edit-char" title="Edit character card & lorebook">
                ${icon('book')}
                <span>Character & Lore</span>
            </button>`,
        ]);

        ctxApi.openModal({
            className: 'velvet-sheet velvet-tools-sheet',
            isSheet: true,
            html: `
                <div class="velvet-modal-header">
                    <h2 class="velvet-modal-title">Chat Tools</h2>
                    <button type="button" class="velvet-modal-close" data-close aria-label="Close">${icon('close')}</button>
                </div>

                <div class="velvet-modal-body">
                    ${writingSection}
                    ${storySection}
                    ${visualsSection}
                </div>

                <div class="velvet-modal-footer">
                    <button type="button" class="velvet-btn-ghost" data-tool="native-options">
                        ${icon('moreHorizontal')}
                        <span>More Native Options</span>
                    </button>
                </div>
            `,
            onMount: (root, close) => {
                root.querySelectorAll('[data-close]').forEach((btn) => btn.addEventListener('click', close));

                root.addEventListener('click', (e) => {
                    const target = e.target.closest('[data-tool]');
                    if (!target) return;
                    const action = target.dataset.tool;
                    close();

                    switch (action) {
                        case 'guide':
                            reply('guide');
                            break;
                        case 'join':
                            cast.open();
                            break;
                        case 'immersive':
                            ctxApi.setImmersive(true);
                            break;
                        case 'imagine-custom':
                            openImagePromptModal();
                            break;
                        case 'imagine-last':
                            drawImage(ctx, 'last');
                            break;
                        case 'imagine-you':
                            drawImage(ctx, 'you');
                            break;
                        case 'imagine-face':
                            drawImage(ctx, 'face');
                            break;
                        case 'voice-toggle':
                            toggleVoice();
                            break;
                        case 'narrate-last':
                            narrateLastMessage();
                            break;
                        case 'voice-settings':
                            ctxApi.openDrawer('extensions', { expandSelector: '#tts_container' });
                            break;
                        case 'guided-response':
                            if (!triggerNativeClick('#gg_response_button')) {
                                showToast('Guided Response extension button not active', 'info');
                            }
                            break;
                        case 'guided-swipe':
                            if (!triggerNativeClick('#gg_swipe_button')) {
                                showToast('Guided Swipe extension button not active', 'info');
                            }
                            break;
                        case 'continue':
                            if (!triggerNativeClick('#gg_continue_button') && !triggerNativeClick('#mes_continue')) {
                                runSlashCommand(ctx, '/continue');
                            }
                            break;
                        case 'impersonate':
                            if (!triggerNativeClick('#gg_impersonate_button') && !triggerNativeClick('#mes_impersonate')) {
                                runSlashCommand(ctx, '/impersonate');
                            }
                            break;
                        case 'toggle-qr': {
                            const next = !(ctxApi.isQrBarShown?.() ?? false);
                            ctxApi.applyQrBar?.(next);
                            showToast(next ? 'Quick Replies bar shown' : 'Quick Replies bar hidden', 'info');
                            break;
                        }
                        case 'new-chat':
                            ctxApi.library.open(ctxApi.library.getActiveItem(), { fresh: true });
                            break;
                        case 'manage-chats':
                            triggerNativeClick('#option_select_chat');
                            break;
                        case 'authors-note':
                            triggerNativeClick('#option_toggle_AN');
                            break;
                        case 'timelines':
                            if (!triggerNativeClick('#show_timeline_view')) {
                                runSlashCommand(ctx, '/tl').then((ok) => {
                                    if (!ok) showToast('Timelines extension not found', 'info');
                                });
                            }
                            break;
                        case 'memory-settings':
                            ctxApi.openDrawer('extensions', { expandSelector: '#qvink_memory_settings' });
                            break;
                        case 'persona':
                            ctxApi.openPersonaPicker();
                            break;
                        case 'edit-char':
                            ctxApi.openDrawer('right-nav');
                            break;
                        case 'native-options':
                            triggerNativeClick('#options_button');
                            break;
                    }
                });
            },
        });
    }

    backBtn.addEventListener('click', () => ctxApi.setView('home'));
    subtitleEl.addEventListener('click', () => ctxApi.openAI());
    imageBtn?.addEventListener('click', openImagePromptModal);
    voiceBtn.addEventListener('click', toggleVoice);
    toolsBtn.addEventListener('click', openToolsSheet);
    infoBtn.addEventListener('click', () => ctxApi.setPanel(!ctxApi.isPanelOpen()));
    topbar.querySelector('#velvet-chat-who').addEventListener('click', () => {
        const item = ctxApi.library.getActiveItem();
        if (item) ctxApi.openProfile(item.key);
    });
    topbar.querySelector('#velvet-chat-new').addEventListener('click', () => {
        const item = ctxApi.library.getActiveItem();
        if (item) ctxApi.library.open(item, { fresh: true });
    });
    topbar.querySelector('#velvet-chat-immersive').addEventListener('click', () => ctxApi.setImmersive(true));

    /** Put text at the cursor, wrapping the selection when there is one. */
    function wrapSelection(before, after) {
        const box = document.getElementById('send_textarea');
        if (!box) return;
        const { selectionStart: a, selectionEnd: b, value } = box;
        const picked = value.slice(a, b);
        box.focus();
        box.setRangeText(`${before}${picked}${after}`, a, b, 'end');
        if (!picked) box.selectionStart = box.selectionEnd = a + before.length;
        box.dispatchEvent(new Event('input', { bubbles: true }));
    }

    async function rewriteLast() {
        const ctx = ctxApi.getContext();
        const last = ctx?.chat?.[ctx.chat.length - 1];
        if (!last) return;
        if (last.is_user || last.is_system) {
            triggerNativeClick('#option_regenerate');
            return;
        }
        // A new swipe, so the current reply is kept and can be swiped back to.
        await ctx.swipe.to(null, 'right', { forceSwipeId: last.swipes?.length || 1 });
    }

    function reply(r) {
        if (isComposerDisconnected()) {
            showToast('Connect an AI model first', 'info');
            ctxApi.openAI();
        } else if (r === 'rewrite') rewriteLast();
        else if (r === 'continue') triggerNativeClick('#option_continue');
        else if (r === 'guide') openGuide(ctxApi);
        else triggerNativeClick('#option_impersonate');
    }
    // Ask SillyTavern itself: a missed event must never lock the buttons.
    const busy = () => core.isGenerating() || isGenerationActive();
    const cast = createCast(ctxApi, { busy, disconnected: isComposerDisconnected });
    const messages = createMessages(ctxApi, { busy, rewrite: () => reply('rewrite'), more: () => reply('continue'), guide: () => reply('guide') });

    const replyBar = document.createElement('div');
    replyBar.id = 'velvet-reply-bar';
    replyBar.innerHTML = `
        <button type="button" class="ve-connect" data-ai>${icon('plug', 17)}<span>Connect an AI so they can answer</span></button>
        <div class="vv-replies">
            <button type="button" data-r="rewrite" title="Write another version and keep this one">${icon('refresh', 15)}<span>Rewrite</span></button>
            <button type="button" data-r="continue" title="Extend the last reply">${icon('arrowRight', 15)}<span>Continue</span></button>
            <button type="button" data-r="impersonate" title="Draft your next message for you">${icon('penTool', 15)}<span>Write for me</span></button>
            <button type="button" data-r="guide" title="Say what should happen next">${icon('wand', 15)}<span>Guide</span></button>
        </div>
        <div class="vv-formats">
            <button type="button" class="is-speech" data-w="&quot;|&quot;" title="Say something">Say</button>
            <button type="button" class="is-action" data-w="*|*" title="Do something">Do</button>
            <button type="button" class="is-thought" data-w="&#96;|&#96;" title="Think something">Think</button>
            <button type="button" data-w="(OOC: |)" title="Out of character: talk to the AI, not the character">OOC</button>
        </div>
        <button type="button" id="velvet-jump" hidden aria-label="Jump to latest message" title="Jump to latest message">${icon('arrowDown')}</button>`;
    // Keep the text cursor in the message box when a format button is pressed.
    replyBar.querySelector('.vv-formats').addEventListener('mousedown', (e) => e.preventDefault());
    replyBar.addEventListener('click', (e) => {
        const w = e.target.closest('[data-w]');
        if (w) {
            const [a, b] = w.dataset.w.split('|');
            wrapSelection(a, b);
            return undefined;
        }
        if (e.target.closest('#velvet-jump')) {
            const chat = document.getElementById('chat');
            chat.scrollTo({ top: chat.scrollHeight, behavior: 'smooth' });
            return undefined;
        }
        if (e.target.closest('[data-ai]')) return ctxApi.openAI();
        const r = e.target.closest('[data-r]')?.dataset.r;
        if (r) reply(r);
        return undefined;
    });
    replyBar.prepend(cast.bar);
    replyBar.append(messages.element);

    function mountReplyBar() {
        const form = document.getElementById('form_sheld');
        const send = document.getElementById('send_form');
        if (!form || !send || replyBar.isConnected) return;
        send.before(replyBar);
        messages.mount();
        // On a phone the Say, Do and Think buttons only take up room while you write.
        const box = document.getElementById('send_textarea');
        const writing = () => document.body.classList.toggle('velvet-writing', document.activeElement === box || Boolean(box.value.trim()));
        ['focus', 'blur', 'input'].forEach((n) => box.addEventListener(n, writing));
        const chat = document.getElementById('chat');
        const jump = replyBar.querySelector('#velvet-jump');
        chat.addEventListener('scroll', () => {
            jump.hidden = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 320;
        }, { passive: true });
    }

    function syncReplyBar() {
        const chat = ctxApi.getContext()?.chat || [];
        const open = ctxApi.library.hasActiveChat();
        replyBar.classList.toggle('is-empty', !open);
        // On a lone greeting there is nothing to rewrite: swiping it picks another opening.
        replyBar.querySelector('[data-r="rewrite"]').hidden = chat.length < 2;
        replyBar.querySelector('[data-r="continue"]').hidden = chat.length < 2;
        // Guide only works with the Guided Generations extension.
        const canGuide = Boolean(document.getElementById('gg_response_button'));
        replyBar.querySelector('[data-r="guide"]').hidden = !canGuide;
        document.body.classList.toggle('velvet-no-guide', !canGuide);
        infoBtn.setAttribute('aria-pressed', String(ctxApi.isPanelOpen()));
    }

    /**
     * SillyTavern shows 96px thumbnails beside messages, which blur when enlarged.
     * srcset swaps in the full picture and leaves src alone, which native code reads.
     */
    function sharpenAvatars() {
        document.querySelectorAll('#chat .mes .avatar img:not([srcset])').forEach((img) => {
            const m = /thumbnail\?type=(avatar|persona)&file=([^&]+)/.exec(img.getAttribute('src') || '');
            if (!m) return;
            const file = encodeURIComponent(decodeURIComponent(m[2]));
            img.srcset = `${m[1] === 'avatar' ? '/characters/' : '/User%20Avatars/'}${file} 1x`;
            img.addEventListener('error', () => img.removeAttribute('srcset'), { once: true });
        });
    }

    return {
        topbar,
        refresh: () => {
            injectComposerPlus();
            mountReplyBar();
            updateTopbar();
            syncReplyBar();
            sharpenAvatars();
            cast.sync();
            cast.paintMessages();
            messages.settle();
        },
        cast,
        messages,
        sharpenAvatars,
        syncReplyBar,
        setGenerating: (flag, dryRun = false) => {
            if (dryRun) return;
            isGenerating = Boolean(flag);
            document.body.classList.toggle('velvet-generating', isGenerating);
            updateTopbar();
        },
        openToolsSheet,
        injectComposerPlus,
    };
}
