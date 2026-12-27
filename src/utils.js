/**
 * Nyaveller’s Tavern shared utilities: safe escaping/sanitization, character helpers,
 * model formatting, timestamps, and lightweight native bridges.
 */
import { DOMPurify } from '../../../../../lib.js';
import { NAME } from './brand.js';

export const FALLBACK_AVATAR = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 260" fill="none">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#2a2238"/>
          <stop offset="100%" stop-color="#15121d"/>
        </linearGradient>
      </defs>
      <rect width="200" height="260" fill="url(#bg)"/>
      <circle cx="100" cy="96" r="34" fill="#463861"/>
      <path d="M40 228c8-44 30-68 60-68s52 24 60 68" fill="#463861"/>
    </svg>`,
)}`;

/**
 * Escape text for safe insertion into HTML.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Strip HTML tags and normalize whitespace for clean plain-text card snippets.
 * @param {unknown} html
 * @returns {string}
 */
export function stripHtml(html) {
    if (!html) return '';
    const raw = String(html);
    try {
        const doc = new DOMParser().parseFromString(raw, 'text/html');
        doc.querySelectorAll('script, style, noscript, template').forEach((el) => el.remove());
        doc.querySelectorAll('br, p, div, li, h1, h2, h3, h4, h5, h6, tr, blockquote').forEach((el) => {
            el.after(' ');
        });
        const text = doc.body?.textContent || '';
        return text.replace(/\s+/g, ' ').trim();
    } catch {
        return raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }
}

const SAFE_LINK = /^(?:https?:\/\/|#)/i;
const SAFE_IMAGE = /^(?:https?:\/\/|\/(?!\/)|data:image\/(?:png|jpeg|jpg|gif|webp|avif);base64,)/i;
/** Enough for colored, centered notes. Nothing that can move, cover the app, or load something. */
const SAFE_STYLES = new Set(['color', 'background-color', 'text-align', 'font-size', 'font-style', 'font-weight', 'font-family', 'text-decoration-line',
    'letter-spacing', 'line-height', 'text-transform', 'border-radius', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left']);

const isElsewhere = (url) => {
    try {
        const to = new URL(url, location.href);
        return to.protocol !== 'data:' && to.origin !== location.origin;
    } catch {
        return true;
    }
};

/**
 * Clean up HTML that came with a card, such as the creator's notes.
 * Pictures on other websites tell those websites who is looking, so they are left out unless allowed.
 * @param {unknown} html
 * @param {{ media?: boolean }} [options] Whether pictures from other websites may load
 * @returns {{ html: string, blocked: number }} The clean HTML and how many pictures were left out
 */
export function sanitizeHtml(html, { media = false } = {}) {
    if (!html) return { html: '', blocked: 0 };
    const box = DOMPurify.sanitize(String(html), {
        USE_PROFILES: { html: true },
        FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'option', 'dialog', 'audio', 'video', 'source', 'track', 'picture', 'map', 'area'],
        // A card must not borrow the app's own classes, ids or data attributes.
        FORBID_ATTR: ['class', 'id', 'name', 'srcset', 'background', 'popover', 'popovertarget', 'tabindex', 'autofocus', 'accesskey', 'contenteditable'],
        ALLOW_DATA_ATTR: false,
        RETURN_DOM: true,
    });
    // Moved to a page that is not shown, so nothing loads while this is still being checked.
    const page = document.implementation.createHTMLDocument('');
    page.body.append(...[...box.childNodes].map((n) => page.adoptNode(n)));
    let blocked = 0;
    page.querySelectorAll('img').forEach((img) => {
        const src = (img.getAttribute('src') || '').trim();
        if (!SAFE_IMAGE.test(src)) return img.remove();
        if (!media && isElsewhere(src)) {
            blocked += 1;
            return img.remove();
        }
        img.setAttribute('loading', 'lazy');
        return img.setAttribute('referrerpolicy', 'no-referrer');
    });
    page.querySelectorAll('a').forEach((a) => {
        if (!SAFE_LINK.test((a.getAttribute('href') || '').trim())) return a.removeAttribute('href');
        a.setAttribute('target', '_blank');
        return a.setAttribute('rel', 'noopener noreferrer');
    });
    page.querySelectorAll('[style]').forEach((el) => {
        const keep = [...el.style].filter((p) => SAFE_STYLES.has(p) && !/url|image|var\(|expression/i.test(el.style.getPropertyValue(p)))
            .map((p) => `${p}: ${el.style.getPropertyValue(p)}`);
        if (keep.length) el.setAttribute('style', keep.join('; '));
        else el.removeAttribute('style');
    });
    return { html: page.body.innerHTML, blocked };
}

/**
 * Full-resolution character portrait URL with safe encoding.
 * @param {string|undefined} avatar
 * @returns {string}
 */
export function getCharAvatarUrl(avatar) {
    if (!avatar || typeof avatar !== 'string') return FALLBACK_AVATAR;
    if (avatar.startsWith('data:') || avatar.startsWith('http://') || avatar.startsWith('https://')) {
        return avatar;
    }
    return `/characters/${encodeURIComponent(avatar)}`;
}

/**
 * Resolve a group's display avatar or member collage URLs.
 * @param {object} group
 * @param {Array<object>} characters
 * @returns {{ primary: string, collage: string[] }}
 */
export function getGroupAvatars(group, characters = []) {
    // SillyTavern stores a stock picture when nobody chose one; the members' faces say more.
    if (/^(data:|https?:|\/?user\/)/.test(group?.avatar_url || '')) {
        const url = group.avatar_url;
        return { primary: url, collage: [] };
    }
    const members = Array.isArray(group?.members) ? group.members : [];
    const collage = [];
    for (const memberAvatar of members.slice(0, 4)) {
        const match = characters.find((c) => c?.avatar === memberAvatar);
        collage.push(getCharAvatarUrl(match?.avatar || memberAvatar));
    }
    return {
        primary: collage[0] || FALLBACK_AVATAR,
        collage,
    };
}

const BRAND_CASING = {
    deepseek: 'DeepSeek',
    openai: 'OpenAI',
    gpt: 'GPT',
    claude: 'Claude',
    gemini: 'Gemini',
    llama: 'Llama',
    mistral: 'Mistral',
    mixtral: 'Mixtral',
    qwen: 'Qwen',
    gemma: 'Gemma',
    command: 'Command',
    grok: 'Grok',
    nous: 'Nous',
    hermes: 'Hermes',
    mythomax: 'MythoMax',
    magnum: 'Magnum',
    cydonia: 'Cydonia',
    rocinante: 'Rocinante',
    glm: 'GLM',
    phi: 'Phi',
    yi: 'Yi',
    sonnet: 'Sonnet',
    opus: 'Opus',
    haiku: 'Haiku',
    pro: 'Pro',
    flash: 'Flash',
    mini: 'Mini',
    turbo: 'Turbo',
    ultra: 'Ultra',
    nano: 'Nano',
    lite: 'Lite',
    instruct: 'Instruct',
    chat: 'Chat',
    vision: 'Vision',
    thinking: 'Thinking',
    reasoning: 'Reasoning',
    free: 'Free',
};

/**
 * Format raw model identifiers (e.g. `deepseek/deepseek-v4-pro-0813`) into friendly labels.
 * @param {string|undefined} raw
 * @returns {string}
 */
export function formatModelName(raw) {
    if (!raw || typeof raw !== 'string') return '';
    let model = raw.trim();
    if (!model) return '';

    let suffix = '';
    if (/:free$/i.test(model)) {
        suffix = ' (Free)';
        model = model.replace(/:free$/i, '');
    } else if (/:extended$/i.test(model)) {
        model = model.replace(/:extended$/i, '');
    } else if (/:nitro$/i.test(model)) {
        suffix = ' Nitro';
        model = model.replace(/:nitro$/i, '');
    }

    // Strip provider prefix like "deepseek/", "anthropic/", "openrouter/"
    const parts = model.split('/');
    let slug = parts[parts.length - 1] || model;

    // Strip trailing date stamps like -0813, -20250219, -2025-05-14
    slug = slug.replace(/-\d{4}-\d{2}-\d{2}$/, '');
    slug = slug.replace(/-\d{8}$/, '');
    slug = slug.replace(/-\d{4}$/, '');

    // Split into tokens on dash/underscore
    const tokens = slug.split(/[-_]+/).filter(Boolean);
    const formatted = tokens.map((tok) => {
        const lower = tok.toLowerCase();
        if (BRAND_CASING[lower]) return BRAND_CASING[lower];
        if (/^v\d+(\.\d+)*$/i.test(tok)) return tok.toUpperCase();
        if (/^\d+(\.\d+)*[bkmt]$/i.test(tok)) return tok.toUpperCase();
        if (/^\d+o$/i.test(tok)) return tok.toLowerCase();
        if (/^[a-z]\d/i.test(tok) && tok.length <= 4) return tok.toUpperCase();
        if (/^\d/.test(tok)) return tok;
        return tok.charAt(0).toUpperCase() + tok.slice(1);
    });

    return `${formatted.join(' ')}${suffix}`.trim();
}

/**
 * Determine whether an LLM backend is currently connected.
 * @param {object} context
 * @returns {boolean}
 */
export function isApiConnected(context) {
    if (!context) return false;
    // The volunteer service counts as online before anyone has picked an AI on it, and then nothing answers.
    if (context.mainApi === 'koboldhorde' && !document.querySelector('#horde_model option:checked')) return false;
    const status = String(context.onlineStatus || '').trim().toLowerCase();
    return Boolean(status && status !== 'no_connection' && status !== 'none' && status !== 'offline');
}

/**
 * Get a human-friendly label for the active AI model.
 * @param {object} context
 * @returns {string}
 */
export function getActiveModelLabel(context) {
    if (!context) return 'Not connected';
    if (!isApiConnected(context)) return 'Not connected';

    let rawModel = '';
    const mainApi = context.mainApi || '';

    if (mainApi === 'openai') {
        if (typeof context.getChatCompletionModel === 'function') {
            try {
                rawModel = context.getChatCompletionModel() || '';
            } catch {
                rawModel = '';
            }
        }
        if (!rawModel && context.chatCompletionSettings) {
            const src = context.chatCompletionSettings.chat_completion_source;
            if (src === 'openrouter') rawModel = context.chatCompletionSettings.openrouter_model || '';
            else if (src === 'claude') rawModel = context.chatCompletionSettings.claude_model || '';
            else if (src === 'openai') rawModel = context.chatCompletionSettings.openai_model || '';
            else if (src === 'deepseek') rawModel = context.chatCompletionSettings.deepseek_model || '';
            else if (src === 'makersuite' || src === 'vertexai') rawModel = context.chatCompletionSettings.google_model || '';
            else if (src === 'custom') rawModel = context.chatCompletionSettings.custom_model || '';
            else if (src === 'groq') rawModel = context.chatCompletionSettings.groq_model || '';
            else if (src === 'mistralai') rawModel = context.chatCompletionSettings.mistralai_model || '';
            else if (src === 'xai') rawModel = context.chatCompletionSettings.xai_model || '';
            else if (src === 'cohere') rawModel = context.chatCompletionSettings.cohere_model || '';
        }
    }

    if (!rawModel && context.onlineStatus && context.onlineStatus !== 'no_connection') {
        rawModel = String(context.onlineStatus);
    }

    const formatted = formatModelName(rawModel);
    return formatted || 'Connected';
}

/**
 * Check if a character is favorited across ST's legacy and V2 fields.
 * @param {object} char
 * @returns {boolean}
 */
export function isFavoriteChar(char) {
    if (!char) return false;
    return (
        char.fav === true ||
        char.fav === 'true' ||
        char.data?.extensions?.fav === true ||
        char.data?.extensions?.fav === 'true'
    );
}

/**
 * Merge tags from character card data and SillyTavern's tagMap/tags registry.
 * @param {object} entity Character or group object
 * @param {object} context SillyTavern context
 * @param {boolean} [isGroup=false]
 * @returns {string[]}
 */
export function getCharTags(entity, context, isGroup = false) {
    const seen = new Set();
    const result = [];
    const push = (tagName) => {
        if (!tagName || typeof tagName !== 'string') return;
        const clean = tagName.trim();
        if (!clean) return;
        const key = clean.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        result.push(clean);
    };

    if (!isGroup) {
        if (Array.isArray(entity?.data?.tags)) entity.data.tags.forEach(push);
        if (Array.isArray(entity?.tags)) entity.tags.forEach(push);
    }

    const tagMap = context?.tagMap;
    const tagList = Array.isArray(context?.tags) ? context.tags : [];
    const mapKey = isGroup ? entity?.id : entity?.avatar;

    if (tagMap && mapKey && Array.isArray(tagMap[mapKey])) {
        const idToName = new Map();
        for (const t of tagList) {
            if (t?.id && t?.name) idToName.set(String(t.id), String(t.name));
        }
        for (const tagId of tagMap[mapKey]) {
            push(idToName.get(String(tagId)));
        }
    }

    return result;
}

/**
 * Extract creator handle/name from character metadata.
 * @param {object} char
 * @returns {string}
 */
export function getCharCreator(char) {
    const raw = char?.data?.creator || char?.creator || '';
    return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * Count non-empty alternate greetings on a character card.
 * @param {object} char
 * @returns {number}
 */
export function getAltGreetingsCount(char) {
    const list = char?.data?.alternate_greetings;
    if (!Array.isArray(list)) return 0;
    return list.filter((g) => typeof g === 'string' && g.trim().length > 0).length;
}

/**
 * Build a clean plain-text preview snippet for a character card.
 * @param {object} char
 * @param {number} [maxLen=140]
 * @returns {string}
 */
export function getCharSnippet(char, maxLen = 140) {
    if (!char) return '';
    // The character that comes with SillyTavern is described by a note about a contest.
    if (char.avatar === 'default_Seraphina.png' && /contest/i.test(char.data?.creator_notes || char.creatorcomment || '')) return 'A gentle guardian of the forest. She found you hurt among the trees and is nursing you back to health.';
    const candidates = [
        char.data?.creator_notes,
        char.creatorcomment,
        char.data?.description,
        char.description,
        char.data?.first_mes,
        char.first_mes,
    ];
    let text = '';
    for (const candidate of candidates) {
        if (!candidate) continue;
        const stripped = stripHtml(candidate);
        if (stripped.length > 0) {
            text = stripped;
            break;
        }
    }
    if (!text) return '';

    const charName = char.name || 'Character';
    text = text
        .replace(/\{\{char\}\}/gi, charName)
        .replace(/\{\{user\}\}/gi, 'you')
        .replace(/[*_`~#]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    if (text.length <= maxLen) return text;
    return `${text.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Parse timestamps in ms, seconds, ISO strings, or ST's `YYYY-M-D @HHh MMm SSs` format.
 * @param {unknown} val
 * @returns {number} Milliseconds since epoch, or 0 if invalid.
 */
export function parseTimestamp(val) {
    if (!val) return 0;
    if (typeof val === 'number' && Number.isFinite(val)) {
        if (val <= 0) return 0;
        return val < 1e12 ? val * 1000 : val;
    }
    const str = String(val).trim();
    if (!str) return 0;
    if (/^\d+$/.test(str)) {
        const num = Number(str);
        return num < 1e12 ? num * 1000 : num;
    }
    const stMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\s*@?(\d{1,2})h\s*(\d{1,2})m\s*(\d{1,2})s/i);
    if (stMatch) {
        const [, y, mo, d, h, mi, s] = stMatch;
        return new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)).getTime();
    }
    // ST also writes "December 25, 2026 8:34pm", which Date.parse rejects without a space.
    const parsed = Date.parse(str.replace(/(\d)\s*([ap]m)\b/i, '$1 $2'));
    return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Format a timestamp into a compact relative label.
 * @param {unknown} ts
 * @returns {string}
 */
export function formatRelativeTime(ts) {
    const ms = parseTimestamp(ts);
    if (!ms) return '';
    const diff = Date.now() - ms;
    if (diff < 60_000) return 'Just now';
    const mins = Math.floor(diff / 60_000);
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    const d = new Date(ms);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/**
 * Show a non-blocking toast using toastr when available, with a clean fallback.
 * @param {string} message
 * @param {'info'|'success'|'warning'|'error'} [type='info']
 */
export function showToast(message, type = 'info') {
    if (typeof window !== 'undefined' && window.toastr && typeof window.toastr[type] === 'function') {
        window.toastr[type](message, NAME);
        return;
    }
    const toast = document.createElement('div');
    toast.className = `velvet-toast velvet-toast-${type}`;
    toast.textContent = message;
    Object.assign(toast.style, {
        position: 'fixed',
        bottom: '84px',
        left: '50%',
        transform: 'translateX(-50%)',
        background: 'var(--v-bg-elevated)',
        color: 'var(--v-text)',
        border: '1px solid var(--v-border-strong)',
        borderRadius: '999px',
        padding: '10px 18px',
        fontSize: '13px',
        zIndex: '10060',
        boxShadow: 'var(--v-shadow-md)',
        pointerEvents: 'none',
    });
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2600);
}

/**
 * Safely click a native DOM element by selector.
 * @param {string} selector
 * @returns {boolean}
 */
export function triggerNativeClick(selector) {
    const el = document.querySelector(selector);
    if (!el || typeof el.click !== 'function') return false;
    el.click();
    return true;
}

/**
 * Safely execute a SillyTavern slash command.
 * @param {object} context
 * @param {string} command
 * @returns {Promise<boolean>}
 */
export async function runSlashCommand(context, command) {
    if (!context || !command) return false;
    try {
        if (typeof context.executeSlashCommandsWithOptions === 'function') {
            await context.executeSlashCommandsWithOptions(command, { showOutput: false });
            return true;
        }
        if (typeof context.executeSlashCommands === 'function') {
            await context.executeSlashCommands(command);
            return true;
        }
    } catch (err) {
        console.warn('[Nyaveller’s Tavern] Slash command failed:', command, err);
        showToast(`Could not run ${command}`, 'warning');
    }
    return false;
}

/**
 * Check whether an HTML element is effectively visible in layout.
 * @param {Element|null} el
 * @returns {boolean}
 */
export function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && (el.offsetWidth > 0 || el.offsetHeight > 0);
}
