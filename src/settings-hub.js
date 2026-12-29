import { CLASSIC, classicHtml } from './classic-menu.js';
import { NAME } from './brand.js';
import { icon } from './icons.js';
import { escapeHtml, getActiveModelLabel, isApiConnected, isVisible, showToast } from './utils.js';

const ESSENTIAL_DRAWERS = [
    {
        id: 'api',
        title: 'AI Brain & Model',
        desc: 'Connect OpenRouter & choose your chat AI',
        iconName: 'plug',
        toggleSelector: '#API-status-top',
        contentSelector: '#rm_api_block',
    },
    {
        id: 'sd',
        title: 'Image Generation',
        desc: 'Anime style, speed & image provider',
        iconName: 'image',
        toggleSelector: '#extensions-settings-button .drawer-toggle',
        contentSelector: '#rm_extensions_block',
        expandSelector: '#sd_container',
    },
    {
        id: 'tts',
        title: 'Voice & Audio',
        desc: 'Speech playback & character voices',
        iconName: 'volumeOn',
        toggleSelector: '#extensions-settings-button .drawer-toggle',
        contentSelector: '#rm_extensions_block',
        expandSelector: '#tts_container',
    },
    {
        id: 'persona',
        title: 'My Persona',
        desc: 'Who you play as in chats',
        iconName: 'user',
        toggleSelector: '#persona-management-button .drawer-toggle',
        contentSelector: '#PersonaManagement',
    },
    {
        id: 'memory',
        title: 'Memory & Summaries',
        desc: 'Auto-remember long chats',
        iconName: 'layers',
        toggleSelector: '#extensions-settings-button .drawer-toggle',
        contentSelector: '#rm_extensions_block',
        expandSelector: '#qvink_memory_settings',
    },
    {
        id: 'backgrounds',
        title: 'Chat Backgrounds',
        desc: 'Wallpapers & atmosphere',
        iconName: 'wallpaper',
        toggleSelector: '#backgrounds-button .drawer-toggle',
        contentSelector: '#Backgrounds',
    },
];

const ADVANCED_DRAWERS = [
    {
        id: 'left-nav',
        title: 'Presets & Prompts',
        desc: 'Temperature, context & system prompts',
        iconName: 'sliders',
        toggleSelector: '#leftNavDrawerIcon',
        contentSelector: '#left-nav-panel',
    },
    {
        id: 'world-info',
        title: 'Lorebooks / World Info',
        desc: 'Persistent world facts & character books',
        iconName: 'book',
        toggleSelector: '#WIDrawerIcon',
        contentSelector: '#WorldInfo',
    },
    {
        id: 'formatting',
        title: 'Formatting & Reasoning',
        desc: 'Instruct templates & thinking rules',
        iconName: 'type',
        toggleSelector: '#advanced-formatting-button .drawer-toggle',
        contentSelector: '#AdvancedFormatting',
    },
    {
        id: 'extensions',
        title: 'All Extensions & Addons',
        desc: 'Manage every installed addon',
        iconName: 'puzzle',
        toggleSelector: '#extensions-settings-button .drawer-toggle',
        contentSelector: '#rm_extensions_block',
    },
    {
        id: 'user-settings',
        title: 'General App Settings',
        desc: 'Display, hotkeys & core preferences',
        iconName: 'settings',
        toggleSelector: '#user-settings-button .drawer-toggle',
        contentSelector: '#user-settings-block',
    },
];

const DRAWER_DEFINITIONS = [...ESSENTIAL_DRAWERS, ...ADVANCED_DRAWERS];
export const DRAWERS = DRAWER_DEFINITIONS;

const DRAWER_TITLES_BY_CONTENT_ID = {
    'rm_api_block': 'AI Brain & API',
    'left-nav-panel': 'Presets & Prompts',
    'WorldInfo': 'Lorebooks & World Info',
    'PersonaManagement': 'Personas',
    'AdvancedFormatting': 'Formatting & Reasoning',
    'Backgrounds': 'Backgrounds',
    'rm_extensions_block': 'Extensions & Addons',
    'user-settings-block': 'General App Settings',
    'right-nav-panel': 'Character Management',
};

const PALETTES = [
    { id: 'midnight-violet', name: 'Midnight Violet', colors: ['#0b0b0f', '#1a1a24', '#6d4ee0', '#bfb0f2'] },
    { id: 'obsidian-rose', name: 'Obsidian Rose', colors: ['#0c0b0d', '#1d181f', '#b94362', '#e5b5c7'] },
    { id: 'warm-ink', name: 'Warm Ink', colors: ['#0c0b0a', '#1e1b18', '#d99052', '#e2be94'] },
    { id: 'abyssal-teal', name: 'Abyssal Teal', colors: ['#0a0f12', '#19242c', '#0c726b', '#95dcd6'] },
    { id: 'forest-dusk', name: 'Forest Dusk', colors: ['#0b0f0c', '#1b251e', '#276e42', '#a5d9b7'] },
    { id: 'true-black', name: 'True Black', colors: ['#000000', '#141414', '#3f62d7', '#b4c5ff'] },
];

/** Every Velvet option. `type` is choice, switch or range; choices list [value, label]. `full` ones are left out of Simple. */
const LOOK = [
    { key: 'characterColor', type: 'switch', label: 'Color from artwork', desc: 'The whole app takes on the main color of whoever you are with. Turn off to pick one theme for everything' },
    { key: 'veil', type: 'choice', label: 'Blur pictures', desc: 'Pictures clear up when you point at them', options: [['off', 'Never'], ['nsfw', 'Tagged NSFW'], ['all', 'Always']] },
    { key: 'discoverAdult', type: 'choice', label: '18+ characters in Discover', desc: 'Only affects online results, not your library', options: [['hide', 'Hidden'], ['blur', 'Blurred'], ['show', 'Shown']] },
    { key: 'cardClick', full: true, type: 'choice', label: 'Clicking a character opens', desc: 'The other one is always a button on the card', options: [['page', 'Their page'], ['chat', 'The chat']] },
    { key: 'motion', type: 'switch', label: 'Lively motion', desc: 'Drifting lights, card tilt and gentle animations' },
    { key: 'railRecents', full: true, type: 'switch', label: 'Recent chats in the sidebar', desc: 'Jump between conversations without going back to the library' },
];
const CREATOR = [
    { key: 'creatorShow', type: 'switch', label: 'Bots from the creator', desc: 'A page of their own, reached from Discover. When this is off, nothing is loaded' },
    { key: 'creatorNews', type: 'switch', label: 'News about new bots', desc: 'A small note in your library, shown once. Never inside chats' },
    { key: 'creatorAdult', type: 'switch', label: 'Include 18+ bots from the creator', desc: 'They follow the 18+ choice for Discover above, so they stay blurred if that is set to Blurred' },
];
const UPDATES = [
    { key: 'updateNews', type: 'switch', label: 'Tell me about new versions', desc: 'Asks GitHub once a day and shows a small note in your library. Nothing installs by itself' },
];
const CHAT = [
    { key: 'chatLayout', full: true, type: 'choice', label: 'Message layout', desc: 'How each turn is laid out', options: [['scene', 'Scene'], ['story', 'Story'], ['bubbles', 'Bubbles'], ['cards', 'Cards']] },
    { key: 'portrait', full: true, type: 'choice', label: 'Portrait size', desc: 'Pictures beside messages. Scene always keeps them small', options: [['small', 'Small'], ['large', 'Large'], ['none', 'Hidden']] },
    { key: 'chatWidth', full: true, type: 'choice', label: 'Column width', desc: 'Shorter lines are easier to read', options: [['narrow', 'Narrow'], ['medium', 'Medium'], ['wide', 'Wide']] },
    { key: 'backdrop', full: true, type: 'choice', label: 'Chat background', desc: 'Wallpaper uses the one picked in Chat Backgrounds', options: [['portrait', 'Character'], ['glow', 'Soft glow'], ['wallpaper', 'Wallpaper'], ['plain', 'Plain']] },
    { key: 'phoneBackdrop', type: 'choice', label: 'Chat background on the phone', desc: 'A scene is picked to fit each character. Used when the one above is set to Character', options: [['blur', 'Blurred character'], ['scene', 'Blurred scene'], ['none', 'Just color']] },
    { key: 'chatFont', type: 'choice', label: 'Reading font', desc: 'Used for messages only', options: [['sans', 'Modern'], ['serif', 'Book'], ['cozy', 'Rounded'], ['mono', 'Mono']] },
    { key: 'rpStyle', full: true, type: 'choice', label: 'Roleplay colors', desc: 'How speech, actions and thoughts are told apart', options: [['character', 'From picture'], ['neon', 'Neon'], ['tinted-narration', 'Actions'], ['vibrant-dialogue', 'Speech'], ['storybook-gold', 'Gold speech'], ['minimal', 'Neither']] },
    { key: 'fontSize', type: 'range', label: 'Text size', desc: 'Used for messages only', min: 14, max: 22 },
    { key: 'showReplyBar', full: true, type: 'switch', label: 'Reply shortcuts', desc: 'Rewrite, continue and formatting buttons above the message box' },
    { key: 'showMessageStats', full: true, type: 'switch', label: 'Message details', desc: 'Message number, token count and generation time' },
    { key: 'showQuickRepliesBar', full: true, type: 'switch', label: 'Quick Replies bar', desc: 'Buttons from Quick Replies and Guided Generations' },
];

function controlHtml(o) {
    const id = `vv-set-${o.key}`;
    let control = '';
    if (o.type === 'switch') {
        control = `<label class="velvet-switch"><input id="${id}" type="checkbox" data-set="${o.key}" /><span class="velvet-switch-track"></span></label>`;
    } else if (o.type === 'range') {
        control = `<div class="velvet-slider-wrap"><input id="${id}" class="velvet-slider" type="range" min="${o.min}" max="${o.max}" step="1" data-set="${o.key}" /><span class="velvet-slider-value"></span></div>`;
    } else {
        control = `<div class="vv-seg is-text" role="group" aria-label="${o.label}">${o.options.map(([v, l]) => `<button type="button" data-set="${o.key}" data-value="${v}">${l}</button>`).join('')}</div>`;
    }
    const label = o.type === 'choice' ? `<span class="vv-row-label">${o.label}</span>` : `<label class="vv-row-label" for="${id}">${o.label}</label>`;
    return `<div class="vv-row${o.full ? ' is-full' : ''}" data-row="${o.key}"><div>${label}<small>${o.desc}</small></div>${control}</div>`;
}

/**
 * Create the Velvet Settings Hub + native drawer slide-over observer & sticky headers.
 * @param {object} ctxApi
 */
export function createSettingsHub(ctxApi) {
    let observer = null;
    let backdrop = document.getElementById('velvet-drawer-backdrop');
    if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'velvet-drawer-backdrop';
        backdrop.setAttribute('aria-hidden', 'true');
        document.body.appendChild(backdrop);
    }

    const el = document.createElement('section');
    el.id = 'velvet-settings';
    el.setAttribute('aria-label', 'Settings');
    const renderDrawerTile = (d) => `
        <button type="button" class="velvet-setting-tile" data-drawer-id="${d.id}">
            <span class="velvet-setting-tile-icon">${icon(d.iconName)}</span>
            <span class="velvet-setting-tile-body">
                <span class="velvet-setting-tile-title">${escapeHtml(d.title)}</span>
                <span class="velvet-setting-tile-desc">${escapeHtml(d.desc)}</span>
            </span>
            <span class="velvet-setting-tile-chevron">${icon('chevronRight')}</span>
        </button>
    `;

    el.className = 'vv-page';
    el.innerHTML = `
        <div class="vv-narrow vv-settings">
            <header class="vv-pagehead"><h1>Settings</h1>
                <div class="ve-mode"><div class="vv-seg is-text" role="group" aria-label="How much to show"><button type="button" data-set="mode" data-value="simple">Simple</button><button type="button" data-set="mode" data-value="full">Full</button></div>
                    <small class="is-simple">Just the essentials. Full has every SillyTavern setting.</small><small class="is-full">Everything SillyTavern can do.</small></div></header>
            <section class="is-simple">
                <h2>You and your AI</h2>
                <div class="vv-rows">
                    <div class="vv-row"><div><span class="vv-row-label ve-ai-name"></span><small class="ve-ai-note"></small></div><button type="button" class="vv-btn" data-open="ai"></button></div>
                    <div class="vv-row"><div><span class="vv-row-label">Who you play as</span><small class="ve-me"></small></div><button type="button" class="vv-btn" data-open="persona">Change</button></div>
                </div>
            </section>
            <section class="is-full">
                <h2>SillyTavern’s menus</h2>
                <div class="ve-classic-grid">${classicHtml()}</div>
            </section>
            <section>
                <h2>Look</h2>
                <div class="vv-palettes">
                    ${PALETTES.map((p) => `<button type="button" class="vv-palette" data-set="palette" data-value="${p.id}">
                        <span class="vv-palette-chip" aria-hidden="true">${p.colors.map((c) => `<i style="background:${c}"></i>`).join('')}</span><span>${p.name}</span></button>`).join('')}
                </div>
                <div class="vv-rows">${LOOK.map(controlHtml).join('')}</div>
            </section>
            <section data-creator-part>
                <h2>From the creator</h2>
                <div class="vv-rows">${CREATOR.map(controlHtml).join('')}
                    <div class="vv-row" data-creator-support hidden><div><span class="vv-row-label">Support the creator</span><small>Opens their page in a new tab</small></div>
                        <a class="vv-btn" target="_blank" rel="noopener noreferrer">${icon('heart')}<span>Support</span></a></div></div>
            </section>
            <section>
                <h2>Chat</h2>
                <div class="vv-preview velvet-preview-bubble" aria-label="Preview of your chat text">
                    <p><em class="custom-vt-action">The lantern gutters as the door swings open.</em> <q>"You’re late,"</q> she says, sliding a cup across the counter. <q>"Sit. And <strong>don’t</strong> look at the window."</q></p>
                    <p class="custom-vt-aside"><em class="custom-vt-thought">Please let them listen, just this once.</em></p>
                </div>
                <div class="vv-rows">${CHAT.map(controlHtml).join('')}</div>
            </section>
            <section class="is-full">
                <h2>Pictures, voice and memory</h2>
                <div class="velvet-settings-grid">${ESSENTIAL_DRAWERS.filter((d) => d.expandSelector).map(renderDrawerTile).join('')}</div>
            </section>
            <section>
                <h2>Updates</h2>
                <div class="vv-rows"><div class="vv-row" data-row="updateVersion"><div><span class="vv-row-label">Version</span><small></small></div><button type="button" class="vv-btn">Check now</button></div>
                    ${UPDATES.map(controlHtml).join('')}</div>
            </section>
            <section class="is-full">
                <h2>Classic SillyTavern</h2>
                <div class="vv-rows"><div class="vv-row"><div><span class="vv-row-label">Use the original interface</span><small>A button in the corner brings ${NAME} back</small></div>
                    <button type="button" id="velvet-switch-classic" class="vv-btn">${icon('layoutClassic')}<span>Switch to classic</span></button></div></div>
            </section>
        </div>
    `;

    const classicBtn = el.querySelector('#velvet-switch-classic');

    function syncFontSliderPct(slider) {
        if (!slider) return;
        const min = Number(slider.min);
        const max = Number(slider.max);
        const val = Number(slider.value);
        const range = max - min;
        const pct = range > 0 ? Math.max(0, Math.min(100, ((val - min) / range) * 100)) : 0;
        slider.style.setProperty('--v-slider-pct', `${pct}%`);
    }

    function getOwningToggle(contentEl) {
        if (!contentEl) return null;
        const drawer = contentEl.closest('.drawer');
        return drawer?.querySelector(':scope > .drawer-toggle') || null;
    }

    function closeOpenDrawers() {
        const openDrawers = document.querySelectorAll('#top-settings-holder .drawer-content.openDrawer');
        openDrawers.forEach((contentEl) => {
            const toggle = getOwningToggle(contentEl);
            if (toggle) {
                toggle.click();
            } else {
                contentEl.classList.remove('openDrawer');
                contentEl.classList.add('closedDrawer');
            }
        });
        syncDrawerState();
    }

    function ensureDrawerTopbar(contentEl, titleOverride = '') {
        if (!contentEl) return;
        const def = DRAWER_DEFINITIONS.find((d) => !d.expandSelector && d.contentSelector === `#${contentEl.id}`);
        const known = !ctxApi.isSimple() && CLASSIC.find(([id]) => id === (def?.id || 'right-nav'))?.[2];
        const title = known || titleOverride || DRAWER_TITLES_BY_CONTENT_ID[contentEl.id] || 'Settings';
        let bar = contentEl.querySelector(':scope > .velvet-drawer-topbar');
        if (!bar) {
            bar = document.createElement('div');
            bar.className = 'velvet-drawer-topbar';
            bar.innerHTML = `
                <button type="button" class="velvet-drawer-done" aria-label="Close drawer">
                    ${icon('chevronLeft')}
                    <span>Done</span>
                </button>
                <span class="velvet-drawer-title"></span>
            `;
            bar.querySelector('.velvet-drawer-done').addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const toggle = getOwningToggle(contentEl);
                if (toggle) {
                    toggle.click();
                } else {
                    contentEl.classList.remove('openDrawer');
                    contentEl.classList.add('closedDrawer');
                }
                syncDrawerState();
            });
            contentEl.insertBefore(bar, contentEl.firstChild);
        }
        const titleEl = bar.querySelector('.velvet-drawer-title');
        if (titleEl) titleEl.textContent = title;
    }

    function syncDrawerState() {
        const isActive = document.body.classList.contains('velvet-ui-active');
        const openDrawers = Array.from(document.querySelectorAll('#top-settings-holder .drawer-content.openDrawer'));
        const hasOpen = isActive && openDrawers.length > 0;

        document.body.classList.toggle('velvet-drawer-open', hasOpen);
        backdrop.setAttribute('aria-hidden', String(!hasOpen));

        if (hasOpen) {
            openDrawers.forEach((d) => ensureDrawerTopbar(d));
        } else ctxApi.drawersClosed?.();
    }

    function expandAndScroll(contentEl, expandSelector) {
        if (!contentEl || !expandSelector) return;
        const target = contentEl.querySelector(expandSelector) || document.querySelector(expandSelector);
        if (!target) {
            showToast('That extension section is not loaded yet', 'info');
            return;
        }
        const drawerToggle = target.querySelector('.inline-drawer-toggle');
        const drawerBody = target.querySelector('.inline-drawer-content');
        if (drawerToggle && drawerBody && !isVisible(drawerBody)) {
            drawerToggle.click();
        }
        setTimeout(() => {
            try {
                target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            } catch {
                target.scrollIntoView();
            }
        }, 120);
    }

    /**
     * Open a native SillyTavern drawer inside Velvet's slide-over overlay.
     * @param {string} id Logical drawer ID (e.g. 'api', 'right-nav', 'extensions', 'persona', 'tts', 'sd')
     * @param {{ expandSelector?: string }} [options]
     */
    function openDrawer(id, options = {}) {
        let def = DRAWER_DEFINITIONS.find((d) => d.id === id);
        if (id === 'right-nav') {
            def = {
                id: 'right-nav',
                title: 'Character Management',
                toggleSelector: '#rightNavDrawerIcon',
                contentSelector: '#right-nav-panel',
            };
        }
        if (!def) {
            console.warn('[Nyaveller’s Tavern] Unknown drawer ID:', id);
            return false;
        }

        const contentEl = document.querySelector(def.contentSelector);
        const toggleEl = document.querySelector(def.toggleSelector) || getOwningToggle(contentEl);

        if (!contentEl || !toggleEl) {
            showToast(`${def.title} panel is unavailable`, 'warning');
            return false;
        }

        if (!contentEl.classList.contains('openDrawer')) {
            toggleEl.click();
        }

        setTimeout(() => {
            ensureDrawerTopbar(contentEl, def.title);
            syncDrawerState();
            const expandSel = options.expandSelector || def.expandSelector;
            if (expandSel) {
                expandAndScroll(contentEl, expandSel);
            }
        }, 60);

        return true;
    }

    function startDrawerObserver() {
        const holder = document.getElementById('top-settings-holder');
        if (!holder || observer) return;

        observer = new MutationObserver((mutations) => {
            for (const m of mutations) {
                if (m.type === 'attributes' && m.attributeName === 'class') {
                    const target = m.target;
                    if (target?.classList?.contains('drawer-content')) {
                        syncDrawerState();
                        return;
                    }
                }
            }
        });
        observer.observe(holder, {
            subtree: true,
            attributes: true,
            attributeFilter: ['class'],
        });
        syncDrawerState();
    }

    function syncControls(settings) {
        const ctx = ctxApi.getContext();
        const on = isApiConnected(ctx);
        const volunteers = ctx?.mainApi === 'koboldhorde';
        el.querySelector('.ve-ai-name').textContent = on ? (volunteers ? 'Volunteers’ computers' : getActiveModelLabel(ctx)) : 'No AI connected';
        el.querySelector('.ve-ai-note').textContent = on ? (volunteers ? 'Free. Replies take a minute or two' : 'Writes what characters say') : 'Characters can’t answer until you connect one';
        const aiBtn = el.querySelector('[data-open="ai"]');
        aiBtn.textContent = on ? 'Change' : 'Connect';
        aiBtn.classList.toggle('is-primary', !on);
        el.querySelector('.ve-me').textContent = ctx?.name1 || 'You';
        el.querySelectorAll('[data-set]').forEach((node) => {
            const value = settings[node.dataset.set];
            if (node.type === 'checkbox') node.checked = Boolean(value);
            else if (node.type === 'range') {
                node.value = String(value);
                syncFontSliderPct(node);
                node.nextElementSibling.textContent = `${value}px`;
            } else node.setAttribute('aria-pressed', String(node.dataset.value === value));
        });
    }

    el.addEventListener('click', (e) => {
        const classic = e.target.closest('[data-classic]')?.dataset.classic;
        if (classic) return openDrawer(classic);
        const open = e.target.closest('[data-open]')?.dataset.open;
        if (open === 'ai') return ctxApi.openAI();
        if (open === 'persona') return ctxApi.openPersonaPicker();
        const btn = e.target.closest('button[data-set]');
        if (btn) ctxApi.setSetting(btn.dataset.set, btn.dataset.value);
        return undefined;
    });
    el.addEventListener('input', (e) => {
        const node = e.target;
        if (!node.dataset?.set) return;
        ctxApi.setSetting(node.dataset.set, node.type === 'checkbox' ? node.checked : Number(node.value));
    });

    classicBtn.addEventListener('click', () => {
        closeOpenDrawers();
        ctxApi.setVelvetEnabled?.(false);
    });

    el.querySelectorAll('.velvet-setting-tile').forEach((tile) => {
        tile.addEventListener('click', () => {
            const id = tile.dataset.drawerId;
            if (id) openDrawer(id);
        });
    });

    backdrop.addEventListener('click', closeOpenDrawers);

    return {
        element: el,
        openDrawer,
        closeOpenDrawers,
        syncDrawerState,
        syncControls,
        startDrawerObserver,
    };
}
