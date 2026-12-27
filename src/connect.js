/**
 * Connecting an AI in plain steps. SillyTavern's own controls do the work, so everything
 * set here is also what its own API Connections panel shows.
 */
import * as horde from '../../../../horde.js';
import * as openai from '../../../../openai.js';
import { SECRET_KEYS, deleteSecret, secret_state, writeSecret } from '../../../../secrets.js';

const $id = (id) => document.getElementById(id);
let lastCredit = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Services people often already have a key for. `select` is SillyTavern's own model list. */
export const SERVICES = [
    { id: 'openrouter', name: 'OpenRouter', secret: SECRET_KEYS.OPENROUTER, url: 'https://openrouter.ai/keys', select: 'model_openrouter_select' },
    { id: 'makersuite', name: 'Google Gemini', secret: SECRET_KEYS.MAKERSUITE, url: 'https://aistudio.google.com/apikey', select: 'model_google_select' },
    { id: 'deepseek', name: 'DeepSeek', secret: SECRET_KEYS.DEEPSEEK, url: 'https://platform.deepseek.com/api_keys', select: 'model_deepseek_select' },
    { id: 'nanogpt', name: 'NanoGPT', secret: SECRET_KEYS.NANOGPT, url: 'https://nano-gpt.com/api', select: 'model_nanogpt_select' },
    { id: 'openai', name: 'OpenAI', secret: SECRET_KEYS.OPENAI, url: 'https://platform.openai.com/api-keys', select: 'model_openai_select' },
    { id: 'claude', name: 'Claude', secret: SECRET_KEYS.CLAUDE, url: 'https://console.anthropic.com/account/keys', select: 'model_claude_select' },
    { id: 'mistralai', name: 'Mistral', secret: SECRET_KEYS.MISTRALAI, url: 'https://console.mistral.ai/api-keys', select: 'model_mistralai_select' },
    { id: 'xai', name: 'Grok', secret: SECRET_KEYS.XAI, url: 'https://console.x.ai/', select: 'model_xai_select' },
];
export const serviceOf = (id) => SERVICES.find((s) => s.id === id);
export const hasKey = (service) => Boolean(secret_state[service.secret]);

/** First one that OpenRouter still offers wins, so a retired model never leaves a choice empty. */
const TIERS = [
    { id: 'free', name: 'Free', about: 'Fine for trying things out. Can be busy, and new accounts get about 50 replies a day.', want: ['z-ai/glm-5.3:free', '~z-ai/glm-latest:free', 'google/gemma-4-31b-it:free', 'openrouter/free'], free: true },
    { id: 'everyday', name: 'Everyday', about: 'Quick, good at staying in character, and very cheap.', want: ['deepseek/deepseek-v4.1-flash', '~deepseek/deepseek-flash-latest', 'deepseek/deepseek-v4-flash'] },
    { id: 'best', name: 'Richer', about: 'Better writing and memory for long stories.', want: ['z-ai/glm-5.3', '~z-ai/glm-latest', 'moonshotai/kimi-k3.1-pro'] },
];

function change(el, value) {
    if (!el) return;
    el.value = value;
    globalThis.jQuery(el).trigger('change');
}

function setNumber(id, value) {
    const el = $id(id);
    if (!el) return;
    if (Number(el.max) && Number(el.max) < value) value = Number(el.max);
    el.value = String(value);
    globalThis.jQuery(el).trigger('input');
}

/** Without this SillyTavern starts disconnected every time. */
function reconnectOnStart(ctx) {
    ctx.powerUserSettings.auto_connect = true;
    const box = $id('auto-connect-checkbox');
    if (box) box.checked = true;
}

function online(ctxApi) {
    const s = String(ctxApi.getContext().onlineStatus || '');
    return Boolean(s) && s !== 'no_connection';
}

/** Factory settings remember about two pages and cut replies short. Values someone chose are left alone. */
function roomyDefaults(ctx) {
    const s = ctx.chatCompletionSettings;
    if (Number(s.openai_max_context) <= 4096) setNumber('openai_max_context', 32000);
    if (Number(s.openai_max_tokens) <= 300) setNumber('openai_max_tokens', 1000);
}

/** Thinking eats the reply length and is slow. Some models refuse to go without it. */
export function setThinking(ctx, on) {
    const s = ctx.chatCompletionSettings;
    s.reasoning_effort = on ? 'low' : 'min';
    s.show_thoughts = on;
    const effort = $id('openai_reasoning_effort');
    const show = $id('openai_show_thoughts');
    if (effort) effort.value = s.reasoning_effort;
    if (show) show.checked = on;
    if (on && Number(s.openai_max_tokens) < 2500) setNumber('openai_max_tokens', 2500);
    ctx.saveSettingsDebounced();
}

/**
 * Save a key if one was given, and connect.
 * @returns {Promise<void>} Rejects with a message when it does not work
 */
export async function connectService(ctxApi, service, key = '') {
    const ctx = ctxApi.getContext();
    const before = { api: ctx.mainApi, source: ctx.chatCompletionSettings.chat_completion_source };
    try {
        await connect(ctxApi, ctx, service, key);
    } catch (err) {
        // A key that does not work is not kept, and whatever was in use before comes back.
        if (key && /unauthori/i.test(String(err.message))) await deleteSecret(service.secret);
        if (before.source !== service.id) change($id('chat_completion_source'), before.source);
        else if (before.api === 'openai') globalThis.jQuery('#chat_completion_source').trigger('change');
        if (before.api !== 'openai') change($id('main_api'), before.api);
        throw err;
    }
}

async function connect(ctxApi, ctx, service, key) {
    if (key) {
        const saved = await writeSecret(service.secret, key.trim(), service.name);
        if (!saved) throw new Error('The key could not be saved. Is SillyTavern still running?');
    }
    if (!hasKey(service)) throw new Error('Paste your key first.');
    if (ctx.mainApi !== 'openai') change($id('main_api'), 'openai');
    if (ctx.chatCompletionSettings.chat_completion_source !== service.id) change($id('chat_completion_source'), service.id);
    reconnectOnStart(ctx);
    roomyDefaults(ctx);
    globalThis.jQuery('#api_button_openai').trigger('click');
    await sleep(400);
    for (let i = 0; i < 80 && !online(ctxApi); i++) await sleep(200);
    if (!online(ctxApi)) throw new Error('Unauthorized');
    if (service.id === 'openrouter') {
        // The model list is public, so only an account question tells whether the key is good.
        const res = await fetch('/api/openrouter/credits', { method: 'POST', headers: ctx.getRequestHeaders() });
        if (!res.ok) throw new Error('Unauthorized');
        lastCredit = Number((await res.json()).remaining) || 0;
        for (let i = 0; i < 40 && !openai.model_list.length; i++) await sleep(150);
    }
    ctx.saveSettingsDebounced();
}

export const credit = () => lastCredit;

/** What 100 replies cost with about 6,000 tokens of story and 350 per reply. */
function hundredReplies(model) {
    return 100 * (6000 * Number(model.pricing?.prompt || 0) + 350 * Number(model.pricing?.completion || 0));
}
const money = (n) => (n < 0.01 ? 'under $0.01' : `about $${n.toFixed(2)}`);

export function openRouterTiers() {
    return TIERS.map((t) => {
        const model = t.want.map((id) => openai.model_list.find((m) => m.id === id)).find(Boolean);
        return model && { ...t, model: model.id, cost: t.free ? 'Free' : `${money(hundredReplies(model))} per 100 replies` };
    }).filter(Boolean);
}

export function pickModel(service, model) {
    const el = $id(service.select);
    if (el && ![...el.options].some((o) => o.value === model)) el.add(new Option(model, model));
    change(el, model);
}

export function modelsOf(service) {
    const el = $id(service.select);
    return [...(el?.options || [])].filter((o) => o.value && o.value !== 'OR_Website').map((o) => ({ id: o.value, name: o.textContent.trim(), on: o.selected }));
}

/** A real, tiny reply. The only check that covers the key, the credit and the model together. */
export async function tryReply(ctxApi) {
    const ctx = ctxApi.getContext();
    const ask = () => ctx.generateRaw({ prompt: 'Say hello in three words.', responseLength: ctx.chatCompletionSettings.show_thoughts ? 400 : 60 });
    try {
        return await ask();
    } catch (err) {
        if (!/reasoning|thinking|No message generated/i.test(String(err?.message || err?.error?.message || err)) || ctx.chatCompletionSettings.show_thoughts) throw err;
        setThinking(ctx, true);
        return ask();
    }
}

const STORY = /stheno|lunaris|cydonia|skyfall|magnum|lumimaid|rocinante|mythomax|super-nova|nemo|gemma-\d+-(12|26|27|31)b|qwen3\.[58]-(27|35)b/i;

/** Volunteers' computers, no account. Several models at once, so whichever is free first answers. */
export async function connectHorde(ctxApi) {
    const ctx = ctxApi.getContext();
    if (ctx.mainApi !== 'koboldhorde') change($id('main_api'), 'koboldhorde');
    reconnectOnStart(ctx);
    for (const id of ['horde_auto_adjust_response_length', 'horde_auto_adjust_context_length']) {
        const box = $id(id);
        if (box && !box.checked) box.click();
    }
    await horde.getHordeModels(true);
    const res = await fetch('/api/horde/text-models', { method: 'POST', headers: ctx.getRequestHeaders(), body: JSON.stringify({ force: false }) });
    if (!res.ok) throw new Error('The volunteer service did not answer. Try again in a minute.');
    const all = (await res.json()).filter((m) => m?.name);
    const fit = all.filter((m) => STORY.test(m.name)).sort((a, b) => (a.eta || 0) - (b.eta || 0));
    const names = (fit.length ? fit : all).slice(0, 6).map((m) => m.name);
    if (!names.length) throw new Error('No volunteer computers are online right now. Try again later, or use OpenRouter.');
    globalThis.jQuery('#horde_model').val(names).trigger('change');
    ctx.saveSettingsDebounced();
}
