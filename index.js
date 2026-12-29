/**
 * Nyaveller’s Tavern: a modern character-library and chat shell for SillyTavern.
 * Native SillyTavern nodes, listeners and extensions stay in place underneath.
 *
 * Copyright (C) 2026 Nyaveller. AGPL-3.0, with the additional terms in NOTICE.md:
 * https://github.com/Nyaveller/nyavellers-tavern
 */

import { pickScene } from './src/scenes.js';
import { openAddBotModal } from './src/add-bot.js';
import { NAME, SHORT_NAME } from './src/brand.js';
import { applyColor, colorFromUrl, tintFromImage } from './src/ambient.js';
import { createChatShell } from './src/chat-shell.js';
import { applyImageSetup, pickReachableEngine } from './src/image-prompts.js';
import { createChatsView } from './src/chats.js';
import { createClassicMenu } from './src/classic-menu.js';
import { openCommand } from './src/command.js';
import { createCreator } from './src/creator.js';
import { createCreatorPage } from './src/creator-page.js';
import { createDiscoverView } from './src/discover.js';
import { createHomeView } from './src/home.js';
import { icon } from './src/icons.js';
import { createLibrary } from './src/library.js';
import { morph } from './src/morph.js';
import { blendColor, fadePicture, initMotion } from './src/motion.js';
import { holdStillForMemories } from './src/memory-scroll.js';
import { createPanel } from './src/panel.js';
import { softenErrors } from './src/plain-errors.js';
import { getActivePersona, openPersonaPicker } from './src/personas.js';
import { createPostHistory } from './src/post-history.js';
import { createProfileView } from './src/profile.js';
import { createSettingsHub } from './src/settings-hub.js';
import { createUpdates } from './src/updates.js';
import { initVoices } from './src/voices.js';
import { createWelcome, skipNativeWelcome } from './src/welcome.js';
import { FALLBACK_AVATAR, escapeHtml, formatRelativeTime, getActiveModelLabel, isApiConnected, showToast } from './src/utils.js';

const MODULE_NAME = 'velvet_ui';
const MOONLIT_KEY = 'SillyTavernMoonlitEchoesTheme';
const VALID_VIEWS = ['home', 'discover', 'creator', 'profile', 'chats', 'chat', 'settings'];

/** Option values; the first is the default. `css` is the body class prefix it drives. */
const CHOICES = {
    mode: { css: 'velvet-mode', values: ['simple', 'full'] },
    palette: { css: 'velvet-palette', values: ['midnight-violet', 'obsidian-rose', 'warm-ink', 'abyssal-teal', 'forest-dusk', 'true-black'] },
    chatFont: { css: 'velvet-font', values: ['sans', 'cozy', 'serif', 'mono'] },
    rpStyle: { css: 'velvet-rp', values: ['character', 'neon', 'tinted-narration', 'vibrant-dialogue', 'storybook-gold', 'minimal'] },
    chatLayout: { css: 'velvet-layout', values: ['scene', 'story', 'bubbles', 'cards'] },
    portrait: { css: 'velvet-portrait', values: ['large', 'small', 'none'] },
    chatWidth: { css: 'velvet-width', values: ['medium', 'narrow', 'wide'] },
    backdrop: { css: 'velvet-backdrop', values: ['portrait', 'glow', 'wallpaper', 'plain'] },
    phoneBackdrop: { css: 'velvet-phone-bg', values: ['blur', 'scene', 'none'] },
    veil: { css: 'velvet-veil', values: ['off', 'nsfw', 'all'] },
    cardStyle: { css: 'velvet-cards', values: ['detailed', 'gallery'] },
    cardClick: { values: ['page', 'chat'] },
    discoverAdult: { values: ['hide', 'blur', 'show'] },
    librarySort: { values: ['recent', 'newest', 'most-chats', 'name-asc'] },
};
const FLAGS = {
    enabled: { value: true },
    motion: { value: true },
    characterColor: { value: true, css: 'velvet-character-color' },
    railRecents: { value: true, css: 'velvet-rail-recents' },
    showReplyBar: { value: true, css: 'velvet-show-replybar' },
    showMessageStats: { value: false, css: 'velvet-show-stats' },
    showQuickRepliesBar: { value: false, css: 'velvet-show-qr' },
    panelOpen: { value: false },
    welcomed: { value: false },
    resume: { value: false },
    creatorShow: { value: true },
    creatorNews: { value: true },
    creatorAdult: { value: false },
    updateNews: { value: true },
};
/** Raise when the default look changes enough that saved chat choices should move with it. */
const LOOK_VERSION = 2;
const FONT = { value: 15, min: 14, max: 22 };

let postHistory = null;
let currentView = 'home';
const viewStack = [];
let initialized = false;
let library = null;
let homeView = null;
let profileView = null;
let discoverView = null;
let creator = null;
let creatorPage = null;
let updates = null;
let chatsView = null;
let chatShell = null;
let panel = null;
let settingsHub = null;
let shellEl = null;
let railModelEl = null;
let railRecentsEl = null;
let railPersonaEl = null;
let backdropEl = null;
let pictureShown = '';
let modalRootEl = null;
let restorePillEl = null;
let activeModalClose = null;
let sheetPanelOpen = false;
let recentsTimer = 0;
let welcome = null;
let isNewInstall = false;
let removed = false;
const spare = {};

const wideScreen = window.matchMedia('(min-width: 1240px)');

function getContext() {
    try {
        return globalThis.SillyTavern?.getContext?.() || null;
    } catch {
        return null;
    }
}

function getSettings() {
    // Once the data was cleaned up, late timers must not write it again.
    const store = (!removed && getContext()?.extensionSettings) || spare;
    if (!store[MODULE_NAME] || typeof store[MODULE_NAME] !== 'object') store[MODULE_NAME] = {};
    const s = store[MODULE_NAME];
    // Someone who had this look before the two modes existed keeps everything they had.
    if (s.mode === undefined && s.look) Object.assign(s, { mode: 'full', welcomed: true });
    if (s.look !== LOOK_VERSION) {
        s.look = LOOK_VERSION;
        for (const key of ['chatLayout', 'backdrop', 'rpStyle']) delete s[key];
    }
    for (const [key, { values }] of Object.entries(CHOICES)) if (!values.includes(s[key])) s[key] = values[0];
    for (const [key, { value }] of Object.entries(FLAGS)) if (typeof s[key] !== 'boolean') s[key] = value;
    s.fontSize = Math.min(FONT.max, Math.max(FONT.min, Number(s.fontSize) || FONT.value));
    return s;
}

function saveSettings() {
    getContext()?.saveSettingsDebounced?.();
}

/** SillyTavern's hint mentions slash commands, which mean nothing to someone new. */
function messageBoxHint(simple) {
    const box = document.getElementById('send_textarea');
    if (!box) return;
    for (const name of ['no_connection_text', 'connected_text']) {
        const kept = `data-velvet-${name}`;
        if (!box.hasAttribute(kept)) box.setAttribute(kept, box.getAttribute(name) || '');
        const text = simple ? 'Write your message' : box.getAttribute(kept);
        if (box.placeholder === box.getAttribute(name)) box.placeholder = text;
        box.setAttribute(name, text);
    }
}

/** Reflect settings as body classes; the stylesheets do the rest. */
function paintSettings() {
    const s = getSettings();
    const on = s.enabled;
    const { classList } = document.body;
    for (const [key, { css, values }] of Object.entries(CHOICES)) {
        if (css) values.forEach((v) => classList.toggle(`${css}-${v}`, on && s[key] === v));
    }
    for (const [key, { css }] of Object.entries(FLAGS)) if (css) classList.toggle(css, on && s[key]);
    classList.toggle('velvet-calm', on && !s.motion);
    messageBoxHint(on && s.mode === 'simple');
    // The portrait stands in front of the same glow.
    if (on && s.backdrop === 'portrait') classList.add('velvet-backdrop-glow');
    if (on) document.documentElement.style.setProperty('--velvet-chat-font-size', `${s.fontSize}px`);
    else document.documentElement.style.removeProperty('--velvet-chat-font-size');
    settingsHub?.syncControls(s);
}

function setSetting(key, value) {
    if (key === 'enabled') return setVelvetEnabled(value);
    const s = getSettings();
    if (CHOICES[key] && !CHOICES[key].values.includes(value)) return undefined;
    s[key] = FLAGS[key] ? Boolean(value) : value;
    getSettings();
    paintSettings();
    saveSettings();
    if (key === 'veil') {
        refreshRail();
        syncCharacterColor();
    }
    if (key === 'discoverAdult') discoverView?.syncSettings();
    if (key === 'updateNews') updates?.load();
    if (key === 'mode') refreshAll();
    if (key.startsWith('creator') || key === 'discoverAdult') creator?.load({ force: true });
    return undefined;
}

/**
 * Auto-disable SillyTavernMoonlitEchoesTheme when Nyaveller’s Tavern is enabled so themes never clash.
 */
function disableConflictingThemes() {
    const ctx = getContext();
    const moonlit = ctx?.extensionSettings?.[MOONLIT_KEY];
    if (moonlit && moonlit.enabled !== false) {
        moonlit.enabled = false;
        getSettings().moonlitWasOn = true;
        saveSettings();
    }

    const moonlitMatcher = /moonlit|SillyTavern-MoonlitEchoesTheme/i;
    document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => {
        const id = node.id || '';
        const href = node.getAttribute?.('href') || '';
        const isMoonlit =
            moonlitMatcher.test(id) ||
            moonlitMatcher.test(href) ||
            id === 'dynamic-theme-styles';
        if (isMoonlit) {
            if ('disabled' in node) node.disabled = true;
            node.setAttribute('data-velvet-disabled', 'true');
        }
    });
}

function restoreConflictingThemeLinks() {
    const moonlit = getContext()?.extensionSettings?.[MOONLIT_KEY];
    if (moonlit && getSettings().moonlitWasOn) {
        moonlit.enabled = true;
        delete getSettings().moonlitWasOn;
        saveSettings();
    }
    document.querySelectorAll('[data-velvet-disabled="true"]').forEach((node) => {
        if ('disabled' in node) node.disabled = false;
        node.removeAttribute('data-velvet-disabled');
    });
}

function closeModal() {
    if (activeModalClose) {
        const fn = activeModalClose;
        activeModalClose = null;
        fn();
        return true;
    }
    if (modalRootEl && modalRootEl.children.length > 0) {
        modalRootEl.innerHTML = '';
        return true;
    }
    return false;
}

function openModal({ html, className = 'velvet-modal', isSheet = false, onMount, onClose }) {
    if (!modalRootEl) return null;
    closeModal();

    const backdrop = document.createElement('div');
    backdrop.className = `velvet-modal-backdrop ${isSheet ? 'is-sheet' : ''}`;

    const dialog = document.createElement('div');
    dialog.className = className;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.innerHTML = html;

    backdrop.appendChild(dialog);
    modalRootEl.appendChild(backdrop);

    let closed = false;
    let restoreFocusTo = null;
    const close = () => {
        if (closed) return;
        closed = true;
        backdrop.remove();
        if (activeModalClose === close) activeModalClose = null;
        if (typeof onClose === 'function') onClose();
        if (restoreFocusTo?.isConnected) restoreFocusTo.focus({ preventScroll: true });
    };
    activeModalClose = close;

    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) close();
    });

    const opener = document.activeElement;
    if (typeof onMount === 'function') {
        onMount(dialog, close);
    }
    if (!dialog.contains(document.activeElement)) {
        dialog.tabIndex = -1;
        dialog.focus({ preventScroll: true });
    }
    dialog.addEventListener('keydown', (e) => {
        if (e.key !== 'Tab') return;
        const stops = [...dialog.querySelectorAll('button, input, select, textarea, a[href], summary')].filter((n) => !n.disabled && n.tabIndex >= 0 && n.offsetParent);
        if (!stops.length) return;
        const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
        if (document.activeElement === edge || document.activeElement === dialog) {
            e.preventDefault();
            (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
        }
    });
    restoreFocusTo = opener;

    return dialog;
}

function updateModelIndicator() {
    if (!railModelEl) return;
    const ctx = getContext();
    const label = getActiveModelLabel(ctx);
    const connected = isApiConnected(ctx);
    document.body.classList.toggle('velvet-no-ai', !connected);
    const pillEl = railModelEl.closest('.velvet-status-pill');
    railModelEl.textContent = label;
    if (pillEl) {
        pillEl.classList.toggle('is-online', connected);
        pillEl.classList.toggle('is-offline', !connected);
        pillEl.setAttribute('title', `AI model: ${label}. Click to change`);
    }
}


function setVelvetEnabled(enabled) {
    const flag = Boolean(enabled);
    getSettings().enabled = flag;
    saveSettings();
    document.documentElement.classList.toggle('velvet-html-active', flag);
    document.body.classList.toggle('velvet-ui-active', flag);
    if (restorePillEl) restorePillEl.hidden = flag;
    paintSettings();
    if (flag) {
        disableConflictingThemes();
        setView(currentView, { push: false });
        refreshAll();
        return;
    }
    closeModal();
    setImmersive(false);
    settingsHub?.closeOpenDrawers();
    document.body.classList.remove('velvet-drawer-open', 'velvet-generating', 'velvet-panel-open', 'velvet-tinted');
    VALID_VIEWS.forEach((v) => document.body.classList.remove(`velvet-view-${v}`));
    restoreConflictingThemeLinks();
}

// ---------- views ----------

function setView(view, { push = true } = {}) {
    let target = VALID_VIEWS.includes(view) ? view : 'home';
    if (target === 'creator' && !creator?.bots().length) target = 'discover';
    if (push && target !== currentView) {
        viewStack.push(currentView === 'profile' ? { view: 'profile', key: profileView?.current() } : { view: currentView });
        if (viewStack.length > 40) viewStack.shift();
    }
    const changed = target !== currentView;
    currentView = target;
    if (changed) document.body.classList.remove('velvet-morphed');

    closeModal();
    settingsHub?.closeOpenDrawers();
    if (target !== 'chat') setImmersive(false);
    if (sheetPanelOpen) setPanel(false);

    VALID_VIEWS.forEach((v) => document.body.classList.toggle(`velvet-view-${v}`, v === target));
    document.querySelectorAll('#velvet-rail [data-view], #velvet-bottom-nav [data-view]').forEach((btn) => {
        const active = btn.dataset.view === target || (btn.dataset.view === 'home' && target === 'profile') || (target === 'creator' && btn.dataset.view === 'discover' && Boolean(btn.closest('#velvet-bottom-nav')));
        btn.classList.toggle('is-active', active);
        if (active) btn.setAttribute('aria-current', 'page');
        else btn.removeAttribute('aria-current');
    });

    document.body.classList.toggle('velvet-no-star', !library?.getItems().length);
    if (target === 'home' && changed) homeView?.refresh();
    if (target === 'discover') {
        discoverView?.refresh();
        creator?.load();
    }
    if (target === 'creator') {
        creatorPage.refresh();
        creator.visited();
        creator.load();
    }
    if (target === 'chats') chatsView?.refresh();
    if (target === 'settings') settingsHub?.syncControls(getSettings());
    if (target === 'chat') {
        chatShell?.refresh();
        const chatEl = document.getElementById('chat');
        if (chatEl && chatEl.scrollTop === 0) chatEl.scrollTop = chatEl.scrollHeight;
    }
    syncPanel();
    syncCharacterColor();
    refreshRail();
}

async function openProfile(key, { push = true } = {}) {
    const from = currentView === 'profile' ? { view: 'profile', key: profileView.current() } : { view: currentView };
    if (!await profileView.show(key)) return;
    if (push && !(from.view === 'profile' && from.key === key)) viewStack.push(from);
    morph.run(() => setView('profile', { push: false }), () => document.querySelector('.vv-profile-art'));
}

function goBack() {
    const last = viewStack.pop();
    if (!last) setView('home', { push: false });
    else if (last.view === 'profile' && last.key) openProfile(last.key, { push: false });
    else setView(last.view, { push: false });
}

// ---------- character colour ----------

function setCharacterColor(color, view) {
    if (view !== currentView) return;
    blendColor(document.body, color, applyColor);
    document.body.classList.add('velvet-tinted');
}

/** Whoever lights the room: the open chat, whoever is on stage at home, or the last one you talked to. */
function getStar() {
    const active = library?.getActiveItem();
    if (currentView === 'chat') return active;
    if (currentView === 'home') return homeView?.star() || active;
    if (currentView === 'creator') return creatorPage?.star() || active;
    return active || library?.getRecents()[0]?.item || null;
}

async function syncCharacterColor() {
    const view = currentView;
    const item = getStar();
    const art = item?.art || '';
    // Someone who asked for blurred pictures does not want one filling the screen.
    const figure = art && !library.isVeiled(item);
    const cast = figure && item.type === 'group' ? (item.raw.members || []).slice(0, 3) : [];
    const artKey = `${art}|${figure}|${cast.join()}`;
    if (backdropEl && backdropEl.dataset.art !== artKey) {
        backdropEl.dataset.art = artKey;
        const img = `<img src="${escapeHtml(art)}" alt="" />`;
        backdropEl.innerHTML = art ? img + (figure ? `<div class="vb-figure${cast.length > 1 ? ` is-cast is-${cast.length}` : ''}">${cast.length > 1 ? cast.map((a) => `<img src="/characters/${encodeURIComponent(a)}" alt="" data-who="${escapeHtml(a)}" />`).join('') : img}</div>` : '') : '';
    }
    // Only on arriving in a chat, or when somebody else takes their place.
    const showing = view === 'chat' ? artKey : '';
    if (showing && showing !== pictureShown) fadePicture(backdropEl?.querySelector('.vb-figure'));
    pictureShown = showing;
    if (view === 'profile') {
        const shown = library.getItem(profileView?.current());
        if (shown) colorFromUrl(shown.art).then((c) => profileView.current() === shown.key && setCharacterColor(c, 'profile'));
        return;
    }
    if (view === 'chat') {
        const name = String(item?.name || '');
        document.body.style.setProperty('--who', JSON.stringify(name));
        document.body.style.setProperty('--who-n', String(Math.min(16, Math.max(5, ...name.split(/[\s-]+/).map((w) => w.length)))));
    }
    if (!item) {
        document.body.classList.remove('velvet-tinted');
        return;
    }
    const color = await colorFromUrl(art);
    if (getStar()?.key !== item.key) return;
    setCharacterColor(color, view);
    if (view === 'chat') {
        document.body.style.setProperty('--scene', `url("${new URL(`./scenes/${pickScene(item.tags, color.h)}.jpg`, import.meta.url).href}")`);
        document.body.style.setProperty('--art', figure && item.type !== 'group' ? `url("${new URL(art, location.href).href}")` : 'none');
    }
}

// ---------- side panel and immersive mode ----------

function isPanelOpen() {
    return wideScreen.matches ? getSettings().panelOpen : sheetPanelOpen;
}

function syncPanel() {
    const show = currentView === 'chat' && isPanelOpen();
    const was = document.body.classList.contains('velvet-panel-open');
    document.body.classList.toggle('velvet-panel-open', show);
    if (panel) panel.element.inert = !show;
    if (show) panel?.refresh();
    if (was !== show) chatShell?.syncReplyBar();
}

function setPanel(open) {
    if (wideScreen.matches) {
        getSettings().panelOpen = open;
        saveSettings();
        sheetPanelOpen = false;
    } else {
        sheetPanelOpen = open;
    }
    syncPanel();
}

function setImmersive(on) {
    document.body.classList.toggle('velvet-immersive', Boolean(on));
}

// ---------- rail ----------

function refreshRail() {
    if (!railRecentsEl || !library) return;
    const activeKey = library.getActiveItem()?.key;
    const activeChat = String(getContext()?.getCurrentChatId?.() || '');
    const seen = new Set();
    const rows = library.getRecents().filter((r) => !seen.has(r.key) && seen.add(r.key)).slice(0, 14);
    railRecentsEl.innerHTML = rows.map((r, i) => {
        const current = currentView === 'chat' && r.key === activeKey;
        return `<button type="button" class="vv-rail-chat vv-tint${library.isVeiled(r.item) ? ' is-veiled' : ''}" data-i="${i}" ${current ? 'aria-current="true"' : ''} title="${escapeHtml(r.item.name)}">
            <span class="vv-rail-art"><img src="${escapeHtml(r.item.art)}" alt="" loading="lazy" /></span>
            <span class="vv-rail-name">${escapeHtml(r.item.name)}</span><small>${escapeHtml(formatRelativeTime(r.time).replace(' ago', ''))}</small></button>`;
    }).join('');
    railRecentsEl.hidden = !rows.length;
    railRecentsEl.querySelectorAll('.vv-rail-chat').forEach((btn) => {
        const img = btn.querySelector('img');
        img.addEventListener('error', () => { img.src = FALLBACK_AVATAR; }, { once: true });
        tintFromImage(btn, img);
        btn.addEventListener('click', () => {
            const r = rows[Number(btn.dataset.i)];
            if (r.key === activeKey && activeChat) setView('chat');
            else library.open(r.item, { file: r.file });
        });
    });
    const me = getActivePersona(getContext());
    railPersonaEl.innerHTML = `<img src="${escapeHtml(me.art)}" alt="" /><span class="vv-rail-name">${escapeHtml(me.name)}</span>`;
    railPersonaEl.querySelector('img').addEventListener('error', (e) => { e.target.src = FALLBACK_AVATAR; }, { once: true });
}

function queueRecents(delay = 1500) {
    clearTimeout(recentsTimer);
    recentsTimer = setTimeout(() => library?.refreshRecents(), delay);
}

function refreshAll() {
    updateModelIndicator();
    if (currentView === 'home') homeView?.refresh();
    if (currentView === 'profile') profileView?.refresh();
    if (currentView === 'chats') chatsView?.refresh();
    chatShell?.refresh();
    refreshRail();
    syncPanel();
    settingsHub?.syncControls(getSettings());
    settingsHub?.syncDrawerState();
}

function buildRail(api) {
    const rail = document.createElement('aside');
    rail.id = 'velvet-rail';
    rail.setAttribute('aria-label', 'Navigation');
    const nav = (view, name, label) => `<button type="button" class="velvet-nav-btn" data-view="${view}" title="${label}">${icon(name)}<span class="velvet-nav-label">${label}</span></button>`;
    rail.innerHTML = `
        <button type="button" class="velvet-brand" aria-label="${SHORT_NAME}, go to library"><span class="velvet-brand-mark" aria-hidden="true">${icon('velvetMark')}</span><span class="velvet-brand-name">${SHORT_NAME}</span></button>
        <button type="button" class="vv-rail-search" title="Go to anything (Ctrl+K)">${icon('search')}<span>Go to</span><kbd>Ctrl K</kbd></button>
        <nav class="velvet-rail-nav">${nav('home', 'library', 'Library')}${nav('discover', 'compass', 'Discover')}${nav('creator', 'sparkles', 'Creator')}${nav('chats', 'inbox', 'Chats')}${nav('settings', 'settings', 'Settings')}</nav>
        <div class="vv-rail-chats" aria-label="Recent chats"></div>
        <div class="vv-rail-foot">
            <button type="button" class="vv-rail-persona" title="Switch persona"></button>
            <button type="button" class="velvet-status-pill is-offline"><span class="velvet-status-dot"></span><span id="velvet-rail-model" class="velvet-status-text">Not connected</span></button>
        </div>`;
    railModelEl = rail.querySelector('#velvet-rail-model');
    railRecentsEl = rail.querySelector('.vv-rail-chats');
    railPersonaEl = rail.querySelector('.vv-rail-persona');
    rail.querySelector('.velvet-brand').addEventListener('click', () => setView('home'));
    rail.querySelector('.vv-rail-search').addEventListener('click', () => openCommand(api));
    rail.querySelector('.velvet-status-pill').addEventListener('click', api.openAI);
    rail.querySelector('.velvet-rail-nav').append(createClassicMenu(api));
    railPersonaEl.addEventListener('click', api.openPersonaPicker);
    rail.querySelectorAll('[data-view]').forEach((btn) => btn.addEventListener('click', () => setView(btn.dataset.view)));
    return rail;
}

function buildBottomNav(api) {
    const nav = document.createElement('nav');
    nav.id = 'velvet-bottom-nav';
    nav.setAttribute('aria-label', 'Navigation');
    const tab = (view, name, label) => `<button type="button" class="velvet-tab-btn" data-view="${view}">${icon(name)}<span>${label}</span></button>`;
    nav.innerHTML = `${tab('home', 'library', 'Library')}${tab('discover', 'compass', 'Discover')}${tab('chats', 'inbox', 'Chats')}
        <button type="button" class="velvet-tab-btn" data-add>${icon('plus')}<span>Add</span></button>${tab('settings', 'settings', 'Settings')}`;
    nav.querySelectorAll('[data-view]').forEach((btn) => btn.addEventListener('click', () => setView(btn.dataset.view)));
    nav.querySelector('[data-add]').addEventListener('click', () => api.openAddBotModal());
    return nav;
}

function isTyping(node) {
    return Boolean(node?.closest?.('input, textarea, select, [contenteditable="true"]'));
}

function onKeydown(e, api) {
    if (!document.body.classList.contains('velvet-ui-active') || document.querySelector('dialog[open]')) return;
    if (welcome?.isOpen() && !document.body.classList.contains('velvet-drawer-open')) return;
    if (e.key === 'Escape') {
        if (closeModal() || (currentView === 'home' && homeView.closeMenus())) e.stopPropagation();
        else if (document.body.classList.contains('velvet-drawer-open')) {
            settingsHub.closeOpenDrawers();
            e.stopPropagation();
        } else if (document.body.classList.contains('velvet-immersive')) {
            setImmersive(false);
            e.stopPropagation();
        } else if (sheetPanelOpen) setPanel(false);
        else if (currentView === 'profile' && !isTyping(e.target)) goBack();
        return;
    }
    // Ctrl+K is SillyTavern's own formatting hotkey inside its text boxes, so leave it alone there.
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k' && !e.target.closest?.('.mdHotkeys')) {
        e.preventDefault();
        if (!closeModal()) openCommand(api);
        return;
    }
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target) && !modalRootEl.children.length && ['home', 'discover', 'chats'].includes(currentView)) {
        e.preventDefault();
        ({ home: homeView, discover: discoverView, chats: chatsView })[currentView].focusSearch();
    }
}

function buildShell() {
    if (document.getElementById('velvet-shell')) return;

    postHistory = createPostHistory({ getContext, getSettings, saveSettings });
    const api = {
        getContext, getSettings, setSetting, setView, getView: () => currentView, goBack, openProfile,
        openDrawer: (id, options) => settingsHub?.openDrawer(id, options),
        closeDrawers: () => settingsHub?.closeOpenDrawers(),
        drawersClosed: () => welcome?.online(),
        isSimple: () => getSettings().mode === 'simple',
        openAI: () => (getSettings().mode === 'simple' ? welcome.openAI() : settingsHub?.openDrawer('api')),
        openModal, closeModal, setVelvetEnabled, setCharacterColor, setImmersive,
        isPanelOpen, setPanel, refresh: refreshAll,
        openPersonaPicker: () => openPersonaPicker(api),
        openJoin: (item) => chatShell.cast.open(item),
        getCast: () => chatShell.cast,
        postHistory,
        openAddBotModal: () => openAddBotModal(api),
        showTag: (tag) => homeView.showTag(tag),
        surprise: () => homeView.surprise(),
        starChanged: () => ['home', 'creator'].includes(currentView) && syncCharacterColor(),
        morphTo: (view) => morph.run(() => setView(view), () => document.querySelector('#velvet-backdrop .vb-figure')),
        isQrBarShown: () => getSettings().showQuickRepliesBar,
        applyQrBar: (on) => setSetting('showQuickRepliesBar', on),
    };
    api.library = library = createLibrary(api);
    api.creator = creator = createCreator(api);
    api.previewOnline = (item) => discoverView.preview(item);

    backdropEl = document.createElement('div');
    backdropEl.id = 'velvet-backdrop';
    backdropEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(backdropEl);

    shellEl = document.createElement('div');
    shellEl.id = 'velvet-shell';
    homeView = createHomeView(api);
    profileView = createProfileView(api);
    discoverView = createDiscoverView(api);
    creatorPage = createCreatorPage(api, discoverView);
    chatsView = createChatsView(api);
    chatShell = createChatShell(api);
    settingsHub = createSettingsHub(api);
    panel = createPanel(api);
    panel.element.inert = true;

    const leaveImmersive = document.createElement('button');
    leaveImmersive.type = 'button';
    leaveImmersive.id = 'velvet-leave-immersive';
    leaveImmersive.className = 'velvet-icon-btn';
    leaveImmersive.title = 'Leave immersive mode (Esc)';
    leaveImmersive.setAttribute('aria-label', 'Leave immersive mode');
    leaveImmersive.innerHTML = icon('shrink');
    leaveImmersive.addEventListener('click', () => setImmersive(false));

    const scrim = document.createElement('div');
    scrim.id = 'velvet-panel-scrim';
    scrim.addEventListener('click', () => setPanel(false));

    shellEl.append(buildRail(api), homeView.element, discoverView.element, creatorPage.element, profileView.element, chatsView.element, chatShell.topbar,
        settingsHub.element, scrim, panel.element, leaveImmersive, buildBottomNav(api));
    document.body.appendChild(shellEl);
    creator.mountStrip(homeView.element.querySelector('.vv-home-body'));
    updates = createUpdates(api);
    updates.mountStrip(homeView.element.querySelector('.vv-home-body'));
    updates.mountSettings(settingsHub.element);

    modalRootEl = document.createElement('div');
    modalRootEl.id = 'velvet-modal-root';
    document.body.appendChild(modalRootEl);

    restorePillEl = document.createElement('button');
    restorePillEl.type = 'button';
    restorePillEl.id = 'velvet-restore-pill';
    restorePillEl.hidden = true;
    restorePillEl.innerHTML = `${icon('velvetMark')}<span>${NAME}</span>`;
    restorePillEl.addEventListener('click', () => setVelvetEnabled(true));
    document.body.appendChild(restorePillEl);

    document.addEventListener('keydown', (e) => onKeydown(e, api));
    wideScreen.addEventListener('change', () => {
        sheetPanelOpen = false;
        syncPanel();
    });
    settingsHub.startDrawerObserver();
    welcome = createWelcome(api);
    softenErrors(api);
    if (getSettings().enabled) skipNativeWelcome(api).then((seen) => { isNewInstall = seen; });
    initMotion(api);
    holdStillForMemories();
}

let lastEngineCheck = 0;
/** For people with their own picture computer: keep using it while it is on, also for requests typed in the chat. */
function checkImageEngine() {
    if (document.hidden || Date.now() - lastEngineCheck < 60000) return;
    lastEngineCheck = Date.now();
    pickReachableEngine(getContext(), showToast).catch((err) => console.warn('[Nyaveller’s Tavern] Image engine check failed:', err));
}

function bindEvents() {
    document.addEventListener('visibilitychange', checkImageEngine);
    // For people who leave the page open for days. It only asks GitHub when a day has passed.
    document.addEventListener('visibilitychange', () => !document.hidden && updates?.load());
    const ctx = getContext();
    const es = ctx?.eventSource;
    const et = ctx?.eventTypes || ctx?.event_types;
    if (!es || !et) return;

    const on = (names, handler) => [].concat(names).filter(Boolean).forEach((name) => es.on(name, (...args) => {
        try {
            handler(...args);
        } catch (err) {
            console.warn(`[Nyaveller’s Tavern] Event handler error (${name}):`, err);
        }
    }));

    on(et.APP_READY, () => {
        applyImageSetup(getContext())
            .then(() => checkImageEngine())
            .catch((err) => console.warn('[Nyaveller’s Tavern] Image setup failed:', err));
        if (getSettings().enabled) disableConflictingThemes();
        refreshAll();
        if (getSettings().enabled) setView(library.hasActiveChat() ? 'chat' : 'home', { push: false });
        queueRecents(0);
        if (getSettings().enabled) welcome.begin(isNewInstall);
        creator.load();
        updates.load();
    });
    on(et.CHAT_CHANGED, () => {
        checkImageEngine();
        chatShell.setGenerating(false);
        chatShell.refresh();
        updateModelIndicator();
        syncCharacterColor();
        syncPanel();
        refreshRail();
        queueRecents();
    });
    on([et.CHARACTER_EDITED, et.CHARACTER_DELETED, et.CHARACTER_DUPLICATED, et.CHARACTER_RENAMED, et.CHARACTER_PAGE_LOADED,
        et.GROUP_UPDATED, et.GROUP_CHAT_CREATED, et.GROUP_CHAT_DELETED, et.CHAT_DELETED], () => {
        refreshAll();
        queueRecents();
    });
    on([et.USER_MESSAGE_RENDERED, et.CHARACTER_MESSAGE_RENDERED, et.MORE_MESSAGES_LOADED, et.MESSAGE_SWIPED, et.MESSAGE_UPDATED, et.MESSAGE_DELETED], () => {
        chatShell.sharpenAvatars();
        chatShell.syncReplyBar();
        chatShell.cast.paintMessages();
        chatShell.messages.settle();
        queueRecents(4000);
    });
    // After commands: a message that was only a command never gets a reply, so nothing would end it.
    on(et.GENERATION_AFTER_COMMANDS, (_type, _options, dryRun) => !dryRun && chatShell.setGenerating(true));
    on([et.GENERATION_ENDED, et.GENERATION_STOPPED], () => chatShell.setGenerating(false));
    on(et.GROUP_MEMBER_DRAFTED, (index) => chatShell.cast.setSpeaker(index));
    on(et.GROUP_WRAPPER_FINISHED, () => {
        chatShell.cast.setSpeaker(null);
        // With "Only when I tap" nobody answers a message, so SillyTavern never says a reply ended.
        chatShell.setGenerating(false);
    });
    on(et.CHARACTER_RENAMED, (from, to) => postHistory.renamed(from, to));
    on(et.GENERATION_AFTER_COMMANDS, () => chatShell.messages.settle());
    on(et.PERSONA_CHANGED, () => {
        refreshRail();
        syncPanel();
    });
    on([et.MAIN_API_CHANGED, et.CHATCOMPLETION_MODEL_CHANGED, et.CHATCOMPLETION_SOURCE_CHANGED, et.ONLINE_STATUS_CHANGED, et.SETTINGS_LOADED_AFTER], () => {
        updateModelIndicator();
        chatShell.refresh();
        settingsHub.syncControls(getSettings());
        welcome.online();
    });
}

function bootstrap() {
    if (initialized) return;
    if (!getContext()) {
        setTimeout(bootstrap, 150);
        return;
    }
    initialized = true;
    buildShell();
    initVoices({ getContext, getSettings });
    bindEvents();

    globalThis.VelvetUI = {
        setView, getView: () => currentView, openProfile, setSetting, getSettings,
        openDrawer: (id, options) => settingsHub?.openDrawer(id, options),
        openToolsSheet: () => chatShell?.openToolsSheet(),
        toggleEnabled: () => setVelvetEnabled(!getSettings().enabled),
        setEnabled: setVelvetEnabled,
        setPalette: (v) => setSetting('palette', v),
        setImmersive, setPanel, refresh: refreshAll,
    };

    currentView = library.hasActiveChat() ? 'chat' : 'home';
    setVelvetEnabled(getSettings().enabled);
    queueRecents(0);
}

/** SillyTavern calls this when someone removes the add-on and ticks the cleanup box. It saves the settings itself afterwards. */
export function cleanUp() {
    const ctx = getContext();
    if (!ctx) return;
    restoreConflictingThemeLinks();
    removed = true;
    delete ctx.extensionSettings[MODULE_NAME];
}

if (typeof jQuery !== 'undefined') {
    jQuery(() => bootstrap());
} else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
    bootstrap();
}
