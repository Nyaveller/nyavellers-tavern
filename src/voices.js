/**
 * Voices: tell speech, actions, thoughts and out-of-character notes apart in a message, so
 * the stylesheet can colour them. Characters mark these up in many ways, so the style of the
 * whole message is worked out first. Only the displayed copy is annotated, never the chat.
 *
 * SillyTavern prefixes classes inside messages with "custom-", so the stylesheets see
 * .custom-vt-speech, .custom-vt-action, .custom-vt-thought and .custom-vt-ooc.
 */

const SKIP = 'pre, code, style, custom-style, script, table, h1, h2, h3, h4, h5, h6, a, button, summary, svg, math';
const THOUGHT_TAGS = 'thought, thoughts, inner_thought, inner_thoughts, inner-thoughts, monologue';
const FIRST_PERSON = /\b(I|I['’](m|ve|ll|d)|my|me|myself)\b/;
const THIRD_START = /^(he|she|they|his|her|their|it|its)\b/i;
const THOUGHT_LABEL = /^[\s*_]*((inner|internal|private|secret)\s+)?(thoughts?|monologue|thinking)\s*:/i;
const THOUGHT_BEFORE = /\b(thought|thinks?|thinking|wondered|wonders|mused|realized|realised)( to (him|her|them|my)sel(f|ves))?\s*[:,]\s*$/i;
const THOUGHT_AFTER = /^\s*,?\s*((he|she|they|I|\p{Lu}[\p{L}'’-]*)\s+)?(thought|thinks?|wondered|wonders|mused)\b/u;
const INWARD = /^I\s+(did not|didn['’]t|do not|don['’]t|never|wonder|hope|wish|should|shouldn['’]t|could|couldn['’]t|must|need|want|can['’]t|cannot|know|hate|love|miss|think|guess|swear)\b/i;
const SCENERY = /^(the|a|an|as|with|there|outside|somewhere|silence|rain|wind)\b/i;
const OOC = /^\(\(|^\(\s*(ooc|out of character|a\/?n|note)\b|^\[\s*ooc\b/i;

const words = (text) => (text.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) || []).length;
const wrapped = (text, open, close) => text.length > 2 && open.includes(text[0]) && close.includes(text.replace(/[.,!?…]+$/, '').slice(-1));

function textNodes(root, skip) {
    const out = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const node = walker.currentNode;
        if (/[\p{L}\p{N}]/u.test(node.data) && !node.parentElement?.closest(skip)) out.push(node);
    }
    return out;
}

function beside(el, side) {
    let node = el[side];
    while (node && node.nodeType !== 3 && !node.textContent.trim() && node.nodeName !== 'BR') node = node[side];
    return node?.textContent || '';
}

function rename(el, tag, name) {
    const next = document.createElement(tag);
    next.className = name;
    next.append(...el.childNodes);
    el.replaceWith(next);
    return next;
}

/** Wrap each part of the text node that `pick` names. */
function split(node, pattern, pick) {
    const text = node.data;
    const parts = [];
    let from = 0;
    for (const m of text.matchAll(pattern)) {
        const lead = m[1] ?? '';
        const start = m.index + lead.length;
        const body = m[0].slice(lead.length);
        const name = pick(body);
        if (!name) continue;
        if (start > from) parts.push(text.slice(from, start));
        const span = document.createElement('span');
        span.className = name;
        span.textContent = body;
        parts.push(span);
        from = start + body.length;
    }
    if (!parts.length) return;
    if (from < text.length) parts.push(text.slice(from));
    node.replaceWith(...parts);
}

/** @param {DocumentFragment} root @param {string} name The speaker's name. */
export function annotate(root, name = '') {
    const first = name.trim().split(/\s+/)[0] || '';
    const named = (text) => first.length > 1 && text.toLowerCase().startsWith(first.toLowerCase());

    // Explicit markup is the easy part.
    root.querySelectorAll(THOUGHT_TAGS).forEach((el) => rename(el, el.querySelector('p, div') ? 'div' : 'span', 'vt-thought'));
    root.querySelectorAll('p').forEach((p) => {
        if (THOUGHT_LABEL.test(p.textContent) && words(p.textContent) > 3) p.className = 'vt-thought';
    });
    root.querySelectorAll('code').forEach((el) => {
        if (el.closest('pre')) return;
        const text = el.textContent.trim();
        // `Thoughts in backticks`, but not real code or a status line such as `Time: 9 PM | Mood: calm`.
        if (words(text) >= 3 && !/[{}<>=|;\\$#]|\(\)|^[^.!?]{0,24}:/.test(text)) rename(el, 'span', 'vt-thought');
    });

    const done = '.vt-thought, .vt-ooc, .vt-speech';
    for (const node of textNodes(root, `${SKIP}, ${done}`)) split(node, /\(\([\s\S]+?\)\)|\([^()]{3,}\)|\[\s*ooc[^\]]*\]/gi, (t) => {
        if (OOC.test(t)) return 'vt-ooc';
        return words(t) >= 3 && FIRST_PERSON.test(t) && !node.parentElement?.closest('q') ? 'vt-thought' : '';
    });

    const quotes = root.querySelectorAll('q').length > 0;
    for (const node of textNodes(root, `${SKIP}, ${done}, q`)) split(node, /(^|[\s(—–-])['‘](?:[^'‘’"\n]|[\p{L}]['’](?=\p{L}))+['’](?![\p{L}])/gu, (t) => {
        if (words(t) < 3 || !/[.!?…,~—-]['’]$/.test(t)) return '';
        // With double quotes about, single ones are thoughts. Without, they are how this writer does speech.
        return quotes || node.parentElement?.closest('em, i') ? 'vt-thought' : 'vt-speech';
    });

    const ems = [...root.querySelectorAll('em, i')].filter((el) => !el.closest(`q, ${SKIP}, ${done}`) && !el.parentElement?.closest('em, i') && /\p{L}/u.test(el.textContent));
    const plain = textNodes(root, `${SKIP}, ${done}, q, em, i`);
    const plainText = plain.map((n) => n.data).join(' ');
    const plainWords = words(plainText);
    const emWords = ems.reduce((n, el) => n + words(el.textContent), 0);
    const acts = (text) => /^[\p{Ll}]/u.test(text) || THIRD_START.test(text) || named(text);
    const third = ems.some((el) => acts(el.textContent.trim()));

    // *does something* Says something. No quotation marks anywhere, so what is left over is speech.
    const spoken = plain.filter((n) => words(n.data) > 0);
    const narrated = spoken.filter((n) => THIRD_START.test(n.data.trim()) || named(n.data.trim())).length;
    const bare = !quotes && !root.querySelector('.vt-speech') && plainWords > 0 && narrated * 2 < spoken.length
        && ems.some((el) => (words(el.textContent) >= 2 || (el.parentElement?.nodeName === 'P' && !beside(el, 'previousSibling').trim())) && (acts(el.textContent.trim()) || /^I\b/.test(el.textContent.trim())));
    // Plain sentences carry the story, so italics are what somebody thinks, or stress on a word.
    const prose = !bare && plainWords >= Math.max(8, emWords * 0.5);

    for (const el of ems) {
        const text = el.textContent.trim();
        const count = words(text);
        const inner = FIRST_PERSON.test(text);
        const thought = (wrapped(text, '(', ')') && count > 1)
            || (wrapped(text, '\'‘', '\'’') && count > 1)
            || THOUGHT_BEFORE.test(beside(el, 'previousSibling'))
            || (count > 1 && !el.querySelector('q') && THOUGHT_AFTER.test(beside(el, 'nextSibling')))
            || (prose && count >= 3 && !/^\p{Ll}/u.test(text) && /[.!?…~—]["'’)]*$/.test(text) && (inner || !(acts(text) || SCENERY.test(text))))
            || (!prose && (third || INWARD.test(text)) && inner && count >= 3 && !acts(text) && (INWARD.test(text) || !/^I\s+\p{L}+/u.test(text)));
        if (OOC.test(text)) el.className = 'vt-ooc';
        else if (thought) el.className = 'vt-thought';
        else if (!prose || count >= 3) el.className = 'vt-action';
    }

    if (bare) {
        for (const node of plain) {
            const span = document.createElement('span');
            span.className = 'vt-speech';
            node.replaceWith(span);
            span.append(node);
        }
    }

    // A thought with a paragraph to itself gets set apart.
    root.querySelectorAll('p').forEach((p) => {
        const inside = [...p.childNodes].filter((n) => n.textContent.trim());
        if (inside.length === 1 && inside[0].nodeType === 1 && inside[0].classList.contains('vt-thought')) p.classList.add('vt-aside');
        else if (p.classList.contains('vt-thought')) p.classList.add('vt-aside');
    });
}

export function voiceHtml(html, name) {
    const box = document.createElement('template');
    box.innerHTML = html;
    annotate(box.content, name);
    return box.innerHTML;
}

/** Register with SillyTavern's own formatting pipeline; its sanitizer still runs afterwards. */
export function initVoices(api) {
    const formatter = api.getContext()?.messageFormatter;
    if (!formatter?.addHook) return;
    formatter.addHook((html, ctx) => {
        if (ctx.isSystem || ctx.isReasoning || !api.getSettings().enabled || html.length > 60000) return html;
        try {
            return voiceHtml(html, ctx.ch_name || ctx.characterName || '');
        } catch (err) {
            console.warn('[Nyaveller’s Tavern] Voices:', err);
            return html;
        }
    }, { stage: formatter.stage.AFTER_MARKDOWN, order: formatter.order.LATEST });
}
