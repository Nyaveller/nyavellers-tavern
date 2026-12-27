/** AI services answer with things like "402 Payment Required". Say what happened and what to do. */
const KNOWN = [
    [/data policy|privacy settings|No endpoints found matching/i, 'OpenRouter only allows free models if you agree to its data settings.', 'Allow free models there, then try again.', { label: 'Open OpenRouter settings', url: 'https://openrouter.ai/settings/privacy' }],
    [/\b402\b|insufficient|payment required|requires more credits|out of credits|quota.*billing|exceeded your current quota/i, 'Your AI account has no credit left.', 'Add some, or switch to a free AI.', { label: 'Change AI', ai: true }],
    [/\b401\b|unauthori[sz]ed|invalid.{0,12}key|incorrect api key|no auth|user not found|api key not/i, 'The AI service didn’t accept your key.', 'It may be mistyped or switched off. Sign in again or paste a new one.', { label: 'Fix it', ai: true }],
    [/free-models-per-day|per-day/i, 'You’ve used up today’s free replies.', 'They come back tomorrow, or you can switch to a cheap AI.', { label: 'Change AI', ai: true }],
    [/\b429\b|too many requests|rate.?limit|overloaded|\b503\b|temporarily/i, 'The AI is busy right now.', 'Wait a minute and send it again, or pick another AI.', { label: 'Change AI', ai: true }],
    [/No Horde|no horde|horde models?.*selected|Horde.*(fail|error)/i, 'The volunteer computers couldn’t take that.', 'Try again in a minute, or connect a faster AI.', { label: 'Change AI', ai: true }],
    [/no endpoints|model.{0,30}not (found|exist)|not a valid model|\b404\b/i, 'This AI model isn’t offered any more.', 'Pick another one.', { label: 'Change AI', ai: true }],
    [/context (size|length)|maximum context|too long/i, 'This chat is longer than the AI can read at once.', 'Pick an AI with a longer memory, or start a new chat.', { label: 'Change AI', ai: true }],
    [/moderation|flagged|content.?(policy|filter)|safety|prohibited/i, 'The AI refused to write that.', 'Rewrite your last message, or pick another AI.', { label: 'Change AI', ai: true }],
    [/Could not get a reply|cannot be reached|Failed to fetch|NetworkError|ECONN|ENOTFOUND/i, 'Couldn’t reach the AI.', 'Check your internet, and that SillyTavern is still running.', null],
];

export function explain(raw) {
    const text = typeof raw === 'string' ? raw : String(raw?.error?.message || raw?.message || raw || '');
    const hit = KNOWN.find(([re]) => re.test(text));
    return hit ? { what: hit[1], todo: hit[2], act: hit[3], raw: text } : null;
}

/** In Simple mode, AI errors shown by SillyTavern come out in plain words, with the original under them. */
export function softenErrors(ctxApi) {
    const t = globalThis.toastr;
    if (!t || t.velvetPlain) return;
    t.velvetPlain = true;
    const original = t.error.bind(t);
    t.error = (message, title, options) => {
        const isAi = /API|generation|Horde/i.test(String(title || '')) || /API|Horde/.test(String(message || ''));
        const hit = ctxApi.isSimple() && isAi && explain(message);
        if (!hit) return original(message, title, options);
        const raw = document.createElement('div');
        raw.textContent = hit.raw.slice(0, 160);
        const body = `${hit.todo}${hit.act ? ` <u>${hit.act.label}</u>` : ''}<small class="ve-raw">${raw.innerHTML}</small>`;
        return original(body, hit.what, {
            ...options,
            escapeHtml: false,
            timeOut: 12000,
            onclick: hit.act && (() => (hit.act.ai ? ctxApi.openAI() : window.open(hit.act.url, '_blank', 'noopener'))),
        });
    };
}
