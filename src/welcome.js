/**
 * The first start, and connecting an AI later. One question at a time, over a full-screen scene:
 * who you are, which AI, who you want to meet. Newcomers get Simple, everyone else can take Full.
 */
import * as core from '../../../../../script.js';
import * as personas from '../../../../personas.js';
import { colorFromUrl, applyColor } from './ambient.js';
import * as ai from './connect.js';
import { icon } from './icons.js';
import { explain } from './plain-errors.js';
import { FALLBACK_AVATAR, escapeHtml, isApiConnected, showToast } from './utils.js';

const SCENE = { mode: 'tavern', name: 'blossom', ai: 'treehouse', key: 'treehouse', services: 'treehouse', horde: 'treehouse', model: 'treehouse', meet: 'royal' };
const HUE = { tavern: 55, blossom: 350, treehouse: 160, royal: 25 };
const STEPS = { name: 1, ai: 2, key: 2, services: 2, horde: 2, model: 2, meet: 3 };
const sceneUrl = (name) => new URL(`../scenes/${name}.jpg`, import.meta.url).href;

/** Signing in sends people away and back again, which only works for this address on the same computer. */
const canSignIn = () => ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol === 'https:';

/** SillyTavern's own first popup asks for a name in the middle of links for experts. Answer it, and ask nicely later. */
export function skipNativeWelcome(ctxApi) {
    return new Promise((resolve) => {
        const timer = setInterval(() => {
            const dialog = document.querySelector('dialog[open]:has(.onboarding)');
            if (!dialog) return;
            clearInterval(timer);
            const power = ctxApi.getContext().powerUserSettings;
            const notify = power.persona_show_notifications;
            power.persona_show_notifications = false;
            dialog.querySelector('.popup-button-ok')?.click();
            setTimeout(() => { power.persona_show_notifications = notify; }, 800);
            resolve(true);
        }, 60);
        setTimeout(() => { clearInterval(timer); resolve(false); }, 60000);
    });
}

function saveName(ctxApi, name) {
    const power = ctxApi.getContext().powerUserSettings;
    const id = personas.user_avatar;
    core.setUserName(name, { toastPersonaNameChange: false });
    power.personas[id] = name;
    power.persona_descriptions[id] ||= { description: '', position: 0 };
    core.saveSettingsDebounced();
}

export function createWelcome(ctxApi) {
    const lib = ctxApi.library;
    const el = document.createElement('div');
    el.id = 'velvet-welcome';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 've-title');
    el.innerHTML = `<div class="ve-scenes" aria-hidden="true"></div>
        <button type="button" class="velvet-icon-btn ve-close" data-w="close" aria-label="Close">${icon('close')}</button>
        <div class="ve-step"></div>`;
    document.body.appendChild(el);
    const box = el.querySelector('.ve-step');

    let step = '';
    let firstRun = false;
    let service = null;
    let busy = false;
    let wentNative = false;
    let returnFocus = null;

    const back = (to, label = 'Back') => `<button type="button" class="ve-link" data-go="${to}">${icon('chevronLeft', 16)}<span>${label}</span></button>`;
    const choice = (attrs, title, text, side = '', cls = '') => `<button type="button" class="ve-choice ${cls}" ${attrs}><span><strong>${title}</strong><small>${text}</small></span>${side ? `<em>${side}</em>` : ''}</button>`;
    const oops = '<div class="ve-error" role="alert" hidden></div>';

    const VIEWS = {
        mode: () => `
            <h1 id="ve-title">Welcome in</h1>
            <p>Pick a character, say something, and they answer. Have you used SillyTavern before?</p>
            <div class="ve-choices">
                ${choice('data-mode="simple"', 'No, I’m new', 'A two-minute setup, then only the settings you’ll actually use.', '', guess() === 'simple' ? 'is-lead' : '')}
                ${choice('data-mode="full"', 'Yes, I know my way around', 'Every original setting under the name you know, and all your extensions.', '', guess() === 'full' ? 'is-lead' : '')}
            </div>
            <p class="ve-fine">Nothing is lost either way. You can switch whenever you like in Settings.</p>`,
        name: () => `
            <h1 id="ve-title">What should characters call you?</h1>
            <form class="ve-form" data-form="name">
                <input class="ve-input" name="name" maxlength="40" autocomplete="off" aria-label="Your name" placeholder="A name or nickname" value="${escapeHtml(/^(user|you)$/i.test(core.name1) ? '' : core.name1)}" />
                <button type="submit" class="vv-btn is-primary is-big"><span>Next</span></button>
            </form>
            <p class="ve-fine">It stays on this computer, except that the AI sees it in your chats.</p>
            ${back('mode')}`,
        ai: () => `
            <h1 id="ve-title">Give them a voice</h1>
            <p>An AI service writes what characters say. This is the only part that can cost money, and you can start for free.</p>
            <div class="ve-choices">
                ${choice(canSignIn() ? 'data-w="signin"' : 'data-key="openrouter"', 'OpenRouter', canSignIn() ? 'Sign in on their website and you’re done. One account, hundreds of AIs, free ones included.' : 'One account, hundreds of AIs, free ones included. On this device you paste a key once.', 'Recommended', 'is-lead')}
                ${choice('data-go="horde"', 'Try it without an account', 'Free. Volunteers’ computers write the replies, so expect to wait a minute or two and get simpler writing.', 'Free')}
                ${choice('data-go="services"', 'I already have a key', 'Google Gemini, DeepSeek, OpenAI, Claude and others.')}
            </div>
            <div class="ve-foot">${firstRun ? back('name') : ''}
                <button type="button" class="ve-link" data-w="native"><span>Use an AI on my own computer</span></button>
                ${firstRun ? '<button type="button" class="ve-link" data-go="meet"><span>Skip for now</span></button>' : ''}</div>`,
        services: () => `
            <h1 id="ve-title">Which service is your key from?</h1>
            <div class="ve-services">${ai.SERVICES.map((s) => `<button type="button" data-key="${s.id}"><span>${s.name}</span>${ai.hasKey(s) ? '<small>Key saved</small>' : ''}</button>`).join('')}</div>
            <div class="ve-foot">${back('ai')}<button type="button" class="ve-link" data-w="native"><span>Another service</span></button></div>`,
        key: () => `
            <h1 id="ve-title">Paste your ${service.name} key</h1>
            <p>A key is a long password that lets this app use your account. <a href="${service.url}" target="_blank" rel="noopener noreferrer">Get one from ${service.name}</a>, copy it, and paste it here.</p>
            <form class="ve-form" data-form="key">
                <input class="ve-input" name="key" type="password" autocomplete="off" spellcheck="false" aria-label="${service.name} key" placeholder="${ai.hasKey(service) ? 'Leave empty to use the saved key' : 'Paste it here'}" />
                <button type="submit" class="vv-btn is-primary is-big"><span>Connect</span></button>
            </form>${oops}
            <p class="ve-fine">The key is saved on the computer that runs SillyTavern and only sent to ${service.name}.</p>
            ${back(service.id === 'openrouter' ? 'ai' : 'services')}`,
        horde: () => `
            <h1 id="ve-title">Borrow a volunteer’s computer</h1>
            <p>AI Horde is a group of people who lend out their graphics cards. It’s free and needs no account.</p>
            <ul class="ve-facts"><li>A reply often takes a minute or two.</li><li>Characters forget more and write more simply.</li><li>The volunteer’s computer reads your chat, so keep private things out of it.</li></ul>
            <button type="button" class="vv-btn is-primary is-big" data-w="horde"><span>Connect for free</span></button>${oops}
            ${back('ai')}`,
        model: () => (service.id === 'openrouter' ? tierHtml() : listHtml()),
        meet: () => {
            const people = lib.getItems().filter((i) => i.type === 'char').sort((a, b) => b.added - a.added).slice(0, 6);
            return `
            <h1 id="ve-title">Who do you want to meet?</h1>
            <div class="ve-people">
                ${people.map((p) => `<button type="button" class="ve-person${lib.isVeiled(p) ? ' is-veiled' : ''}" data-meet="${escapeHtml(p.key)}"><img src="${escapeHtml(p.art)}" alt="" /><span><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(p.snippet)}</small></span></button>`).join('')}
                <button type="button" class="ve-person is-more" data-w="discover">${icon('compass', 30)}<span><strong>Find someone else</strong><small>Browse thousands of characters and add one with a tap.</small></span></button>
            </div>
            <div class="ve-foot">${back('ai')}<button type="button" class="ve-link" data-w="close"><span>Just look around</span></button></div>`;
        },
    };

    function tierHtml() {
        const tiers = ai.openRouterTiers();
        const money = ai.credit();
        let now = ctxApi.getContext().chatCompletionSettings.openrouter_model;
        if (now === 'OR_Website' && tiers.length) {
            // So that leaving here still leaves an AI that works.
            now = (money > 0 && tiers.find((t) => t.id === 'everyday') || tiers[0]).model;
            ai.pickModel(service, now);
            ai.setThinking(ctxApi.getContext(), false);
        }
        return `
            <h1 id="ve-title">You’re connected. How good should the replies be?</h1>
            <p>${money > 0 ? `You have $${money.toFixed(2)} of credit on OpenRouter.` : 'Your OpenRouter account has no credit yet, so start with the free one. The others need a little credit first.'}</p>
            <div class="ve-choices">
                ${tiers.map((t) => choice(`data-tier="${t.model}" ${!t.free && money <= 0 ? 'data-poor' : ''}`, t.name, t.about, t.cost, (money > 0 ? t.id === 'everyday' : t.free) ? 'is-lead' : '')).join('')}
            </div>${oops}
            <p class="ve-fine">Prices are estimates from OpenRouter’s current list. Longer chats cost more.</p>
            <div class="ve-foot">${back('ai')}<a class="ve-link" href="https://openrouter.ai/settings/credits" target="_blank" rel="noopener noreferrer">Add credit</a>
                <label class="ve-more">All AIs ${selectHtml(now)}</label></div>`;
    }
    function selectHtml(now) {
        const list = ai.modelsOf(service);
        return `<select data-w="model" aria-label="Choose an AI"><option value="">Choose</option>${list.map((m) => `<option value="${escapeHtml(m.id)}"${m.id === now ? ' selected' : ''}>${escapeHtml(m.name)}</option>`).join('')}</select>`;
    }
    function listHtml() {
        const on = ai.modelsOf(service).find((m) => m.on)?.id;
        return `
            <h1 id="ve-title">${service.name} is connected</h1>
            <p>Pick which of their AIs writes the replies. Prices are on ${service.name}’s website.</p>
            <div class="ve-form"><label class="ve-more is-wide">${selectHtml(on)}</label>
            <button type="button" class="vv-btn is-primary is-big" data-w="test"><span>Try it</span></button></div>${oops}
            ${back('services')}`;
    }

    /** People with characters or a working AI already know SillyTavern. */
    function guess() {
        const chars = lib.getItems().filter((i) => i.avatar !== 'default_Seraphina.png');
        return !newInstall && (chars.length || isApiConnected(ctxApi.getContext())) ? 'full' : 'simple';
    }
    let newInstall = false;

    function show(next) {
        step = next;
        const scene = SCENE[step];
        const holder = el.querySelector('.ve-scenes');
        if (holder.dataset.scene !== scene) {
            holder.dataset.scene = scene;
            const old = [...holder.children];
            const img = new Image();
            img.alt = '';
            img.src = sceneUrl(scene);
            holder.append(img);
            setTimeout(() => old.forEach((n) => n.remove()), 900);
            applyColor(el, { h: HUE[scene], c: 0.11 });
        }
        box.innerHTML = `${firstRun && STEPS[step] ? `<div class="ve-progress" role="img" aria-label="Step ${STEPS[step]} of 3">${[1, 2, 3].map((n) => `<i class="${n <= STEPS[step] ? 'is-on' : ''}"></i>`).join('')}</div>` : ''}${VIEWS[step]()}`;
        el.dataset.step = step;
        el.scrollTop = 0;
        el.querySelector('.ve-close').hidden = firstRun;
        box.querySelectorAll('img').forEach((i) => i.addEventListener('error', () => { i.src = FALLBACK_AVATAR; }, { once: true }));
        if (step === 'meet') {
            const first = box.querySelector('.ve-person img');
            if (first) colorFromUrl(first.getAttribute('src')).then((c) => step === 'meet' && applyColor(el, c));
        }
        const focus = box.querySelector('input') || box.querySelector('h1');
        if (focus.tagName === 'H1') focus.tabIndex = -1;
        if (!(focus.tagName === 'INPUT' && matchMedia('(pointer: coarse)').matches)) focus.focus({ preventScroll: true });
    }

    function open(at) {
        returnFocus = document.activeElement;
        el.hidden = false;
        document.body.classList.add('velvet-welcoming');
        show(at);
    }

    function close() {
        el.hidden = true;
        busy = false;
        document.body.classList.remove('velvet-welcoming');
        ctxApi.setSetting('welcomed', true);
        ctxApi.setSetting('resume', false);
        firstRun = false;
        ctxApi.refresh();
        returnFocus?.isConnected && returnFocus.focus({ preventScroll: true });
    }

    /** Run something slow with the pressed button showing it, and say plainly when it fails. */
    async function work(button, label, job) {
        if (busy) return;
        busy = true;
        const text = button.querySelector('strong, span');
        const before = text?.textContent;
        if (text) text.textContent = label;
        button.classList.add('is-working');
        const err = box.querySelector('.ve-error');
        if (err) err.hidden = true;
        const at = step;
        try {
            await job();
        } catch (e) {
            console.warn('[Nyaveller’s Tavern] AI setup:', e);
            if (step === at && err?.isConnected) {
                const hit = explain(e);
                const link = hit?.act?.url ? ` <a href="${hit.act.url}" target="_blank" rel="noopener noreferrer">${hit.act.label}</a>` : '';
                const raw = String(e?.error?.message || e?.message || e).slice(0, 200);
                err.innerHTML = hit ? `<strong>${hit.what}</strong> ${hit.todo}${link}` : `<strong>That didn’t work.</strong> ${escapeHtml(raw)}`;
                err.hidden = false;
                err.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
        } finally {
            busy = false;
            button.classList.remove('is-working');
            if (text?.isConnected) text.textContent = before;
        }
    }

    function connected() {
        if (firstRun) return show('meet');
        close();
        return showToast('Connected. Characters can answer now.', 'success');
    }

    const test = (button, model) => work(button, 'Trying it out…', async () => {
        ai.pickModel(service, model);
        ai.setThinking(ctxApi.getContext(), false);
        await ai.tryReply(ctxApi);
        connected();
    });

    function native() {
        wentNative = true;
        ctxApi.openDrawer('api');
    }

    box.addEventListener('submit', (e) => {
        e.preventDefault();
        const form = e.target;
        if (form.dataset.form === 'name') {
            const name = form.elements.name.value.trim().replace(/\s+/g, ' ');
            if (!name) return form.elements.name.focus();
            saveName(ctxApi, name);
            return show('ai');
        }
        return work(form.querySelector('button'), 'Connecting…', async () => {
            await ai.connectService(ctxApi, service, form.elements.key.value);
            show('model');
        });
    });
    box.addEventListener('change', (e) => {
        if (e.target.matches('select') && service?.id === 'openrouter' && e.target.value) test(e.target.closest('label'), e.target.value);
    });
    el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || busy) return undefined;
        const { go, mode, key, tier, meet, w } = b.dataset;
        if (mode) {
            ctxApi.setSetting('mode', mode);
            if (mode === 'simple') return show('name');
            close();
            return showToast('Every original menu is under Menus, or in Settings on a phone.', 'info');
        }
        if (go) return show(go);
        if (key) {
            service = ai.serviceOf(key);
            return show('key');
        }
        if (tier) return test(b, tier);
        if (meet) {
            const item = lib.getItem(meet);
            close();
            return lib.open(item);
        }
        if (w === 'signin') {
            service = ai.serviceOf('openrouter');
            if (ai.hasKey(service)) {
                return work(b, 'Connecting…', async () => {
                    try {
                        await ai.connectService(ctxApi, service);
                        show('model');
                    } catch {
                        show('key');
                    }
                });
            }
            ctxApi.setSetting('resume', true);
            document.querySelector('.openrouter_authorize')?.click();
            return undefined;
        }
        if (w === 'horde') {
            return work(b, 'Looking for free computers…', async () => {
                await ai.connectHorde(ctxApi);
                connected();
            });
        }
        if (w === 'test') {
            const model = box.querySelector('select').value;
            return model ? test(b, model) : box.querySelector('select').focus();
        }
        if (w === 'native') return native();
        if (w === 'discover') {
            close();
            return ctxApi.setView('discover');
        }
        if (w === 'close') return close();
        return undefined;
    });
    el.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !firstRun && !document.body.classList.contains('velvet-drawer-open')) {
            e.stopPropagation();
            close();
            return;
        }
        if (e.key !== 'Tab') return;
        const stops = [...el.querySelectorAll('button, input, select, a[href]')].filter((n) => n.offsetParent);
        const [first, last] = [stops[0], stops[stops.length - 1]];
        if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
            e.preventDefault();
            (e.shiftKey ? last : first).focus();
        }
    });

    return {
        /** On every start: finish a sign-in, or welcome someone new. */
        async begin(isNewInstall) {
            newInstall = isNewInstall;
            const s = ctxApi.getSettings();
            if (s.resume) {
                firstRun = !s.welcomed;
                service = ai.serviceOf('openrouter');
                open('ai');
                if (!ai.hasKey(service)) return ctxApi.setSetting('resume', false);
                const button = box.querySelector('[data-w="signin"], [data-key="openrouter"]');
                await work(button, 'Connecting…', async () => {
                    await ai.connectService(ctxApi, service);
                    ctxApi.setSetting('resume', false);
                    show('model');
                });
                return undefined;
            }
            if (!s.welcomed) {
                firstRun = true;
                open('mode');
            }
            return undefined;
        },
        openAI() {
            firstRun = false;
            open('ai');
        },
        isOpen: () => !el.hidden,
        /** Connected through SillyTavern's own panel while the question was still open. */
        online() {
            if (el.hidden || busy || !wentNative || document.body.classList.contains('velvet-drawer-open')) return;
            if (!isApiConnected(ctxApi.getContext())) return;
            wentNative = false;
            connected();
        },
    };
}
