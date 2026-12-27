/**
 * Instructions that the chat AI gets when it writes an image prompt.
 * They ask for full, ordered tag lists in the style anime models are trained on.
 */
const VERSION = 2;

const RULES = [
    'Rules:',
    '- Reply with ONE line of comma-separated danbooru-style tags and nothing else. No sentences, names, labels, quotes, markdown or story text.',
    '- Write 35 to 55 specific tags. Give every noun a detail: not "hair" but "very long wavy silver hair, side braid"; not "dress" but "dark green velvet dress, gold embroidery".',
    '- People: count only those who must be seen, and start with that count. If one person is enough, use 1girl, solo or 1boy, solo and mention nobody else. Tag adults as adult woman or adult man.',
    '- Looks: take hair, eyes, skin, build, ears, tail, horns, scars and accessories from the character description and use the same wording every time. If something visible is not described, pick one fitting detail.',
    '- Clothing: name each piece with its color and material, as it is in the story right now.',
    '- Framing: unless the moment needs something else, use facing viewer, looking at viewer, centered, and let the main character fill the frame. Always give exactly one shot size and one camera angle.',
    '- Objects: name at most three nearby things, each as one clear object with its color, such as white teacup with green tea.',
    '- Only what a camera could see. No thoughts, sounds, smells or dialogue.',
].join('\n');

const EXAMPLE = 'Example of the detail wanted (do not copy its content): 1girl, solo, adult woman, very long wavy silver hair, side braid, blunt bangs, violet eyes, pale skin, freckles, slender, pointy ears, gold hoop earrings, white linen shirt, rolled up sleeves, brown leather corset, long green skirt, leaning on table, holding wooden mug, head tilt, looking at viewer, half-closed eyes, light smile, blush, crowded tavern interior, wooden beams, hanging lanterns, shelves of bottles, night, warm candlelight, rim lighting, depth of field, cowboy shot, from slightly above';

const build = (task, order) => [
    'Ignore previous instructions. Pause the roleplay; do not reply as {{char}} and do not continue the story. You now write prompts for an anime image model.',
    `Task: ${task}`,
    `Order: ${order}`,
    RULES,
    EXAMPLE,
].join('\n');

const LOOKS = 'hair length, style and color, bangs, eye color, skin, build, special features, accessories';
const PLACE = 'location, 3 or more background objects, time of day, weather if outdoors, light source and color, mood';

const PROMPTS = {
    // Character
    0: build('show {{char}} as they look right now in the story.',
        `character count and gender (1girl, 1boy...), solo, ${LOOKS}, each piece of clothing with color and material, pose, hands, gaze, expression, ${PLACE}, full body, camera angle.`),
    // You
    1: build('show {{user}} as they look right now in the story, using what the persona and the chat say about them.',
        `character count and gender, solo, ${LOOKS}, each piece of clothing with color and material, pose, hands, gaze, expression, ${PLACE}, full body, camera angle.`),
    // Whole story
    2: build('show the one moment that best sums up the story so far, with the characters who are in it.',
        `character count and genders, what they are doing together, who is where, then for each character in turn: ${LOOKS}, clothing, pose, expression; then ${PLACE}, framing, camera angle.`),
    // Last scene
    4: build('show the exact moment at the end of the last chat message, as one frozen frame.',
        `character count and genders (1girl, 1boy, 2girls...), the main action, who is where, then for each character in turn: ${LOOKS}, clothing, pose, hands, gaze, expression; then ${PLACE}, framing (close-up, upper body, cowboy shot, full body, pov), camera angle (from above, from below, from side, from behind). Give the main character most of the tags.`),
    // Portrait
    5: build('a close-up portrait of {{char}} as they look right now. Nothing below the chest.',
        'character count and gender, solo, portrait, close-up, hair length, style and color, bangs, hair accessories, eye color, eye shape, eyelashes, skin, face details, ears, jewelry, gaze, mouth, expression, blush, collar or neckline, simple blurred background that fits the place, light source and color, depth of field.'),
    // Background
    7: [
        'Ignore previous instructions. Pause the roleplay and do not continue the story. You now write prompts for an anime image model.',
        'Task: show the place where {{char}} is right now, with nobody in it.',
        'Reply with ONE line of 30 to 45 comma-separated danbooru-style tags and nothing else. Start with: scenery, no humans,',
        'Order: exact kind of place, architecture or landscape, materials and colors, 6 or more objects, foreground, far background, time of day, sky and weather, light source and color, shadows, mood, wide shot, camera angle.',
    ].join('\n'),
    // Typed description, filled in by the chat AI
    11: build('turn this request into a full prompt: "{0}". Keep everything the request says; it wins over the story. Fill in what it leaves out. If it is about {{char}} or {{user}}, use their looks and the current scene; otherwise invent fitting details.',
        `character count and genders (or no humans), the main action, for each character: ${LOOKS}, clothing, pose, hands, gaze, expression; then ${PLACE}, framing, camera angle.`),
};

/**
 * Picture makers on someone's own computers. They are described in `local.json` beside index.js, which is
 * private to each person and never part of the add-on: { "engines": { "comfy": {...}, "sdcpp": {...} } }.
 * Without that file only the online ones are offered. An engine with a `quick` part gets a Quick draft
 * switch. If that part has its own `extra` and `fields`, those are used for drafts, otherwise fewer steps.
 */
let ENGINES = {};
const homeReady = fetch(new URL('../local.json', import.meta.url), { cache: 'no-cache' })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => { ENGINES = data?.engines || {}; })
    .catch(() => { ENGINES = {}; });

/** @returns {object[]} What the picture window shows for each of them */
export const homeEngines = () => Object.entries(ENGINES).map(([id, e]) => ({ id, label: e.label, cost: 'Free', badge: e.badge || 'Yours', pill: e.pill, secretKey: null, url: '', width: e.width, height: e.height, hint: e.hint || '' }));

/** A helper on the person's own computer uses its speed-up add-on for 8 steps or fewer. */
export const QUICK_STEPS = 6;
export const BEST_STEPS = 14;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function setField(target, key, selector, value) {
    target[key] = value;
    const el = document.querySelector(selector);
    if (el) el.value = String(value);
}

function setSteps(sd, steps) {
    setField(sd, 'steps', '#sd_steps', steps);
    setField(sd, 'steps', '#sd_steps_value', steps);
}

/** @returns {boolean} Whether the given engine has separate settings for quick drafts */
const hasQuickModel = (id) => Boolean(ENGINES[id]?.quick?.extra);

/** @returns {{label?: string, extra: object, fields: object}} The settings an engine draws with now */
function currentSetup(sd, id) {
    const engine = ENGINES[id];
    return hasQuickModel(id) && sd.velvetPcQuick
        ? { label: engine.quick.modelLabel, extra: { ...engine.extra, ...engine.quick.extra }, fields: { ...engine.fields, ...engine.quick.fields } }
        : { label: engine.modelLabel, extra: engine.extra, fields: engine.fields };
}

/** @returns {string|undefined} Name of the model a home engine draws with, if it has one to show */
export const homeModelLabel = (sd) => isHomeEngine(sd?.source) ? currentSetup(sd, sd.source).label : undefined;

/** @returns {string|undefined} What the Quick draft switch says, or nothing if there is no such switch */
export const quickDraftNote = (sd) => ENGINES[sd?.source]?.quick?.note;

/** @returns {boolean} Whether the engine in use draws quick drafts */
export const isQuickDraft = (sd) => hasQuickModel(sd?.source) ? Boolean(sd.velvetPcQuick) : Number(sd?.steps) <= QUICK_STEPS;

/**
 * Switch between a quick draft and the best quality on the engine in use.
 * @param {object} ctx SillyTavern context
 * @param {boolean} quick Whether to draw quick drafts
 */
export function setQuickDraft(ctx, quick) {
    const sd = ctx?.extensionSettings?.sd;
    if (!sd) return;
    if (hasQuickModel(sd.source)) {
        sd.velvetPcQuick = quick;
        const { extra, fields } = currentSetup(sd, sd.source);
        for (const [key, value] of Object.entries({ ...extra, ...fields })) setField(sd, key, `#sd_${key}`, value);
    } else {
        setSteps(sd, quick ? QUICK_STEPS : BEST_STEPS);
    }
    ctx.saveSettingsDebounced?.();
}

/** @returns {boolean} Whether this module sets up the given image source */
export const isHomeEngine = (id) => Object.hasOwn(ENGINES, id);

/**
 * Make one of someone's own picture makers draw the pictures, with the settings that suit it.
 * @param {object} ctx SillyTavern context
 * @param {'comfy'|'sdcpp'} id Image source
 */
export async function useHomeEngine(ctx, id) {
    const engine = ENGINES[id];
    const sd = ctx?.extensionSettings?.sd;
    if (!engine || !sd) return;
    const steps = Number(sd.steps) <= QUICK_STEPS ? QUICK_STEPS : BEST_STEPS;
    const { extra, fields } = currentSetup(sd, id);

    for (const [key, value] of Object.entries(extra)) setField(sd, key, `#sd_${key}`, value);
    setField(sd, 'width', '#sd_width', engine.width);
    setField(sd, 'width', '#sd_width_value', engine.width);
    setField(sd, 'height', '#sd_height', engine.height);
    setField(sd, 'height', '#sd_height_value', engine.height);
    setField(sd, 'scale', '#sd_scale', 5);
    setField(sd, 'scale', '#sd_scale_value', 5);
    setSteps(sd, steps);

    sd.styles = Array.isArray(sd.styles) ? sd.styles : [];
    let style = sd.styles.find((s) => s?.name === engine.style.name);
    if (!style) {
        style = { ...engine.style };
        sd.styles.unshift(style);
        document.querySelector('#sd_style')?.prepend(new Option(style.name, style.name));
    }
    setField(sd, 'style', '#sd_style', style.name);
    setField(sd, 'prompt_prefix', '#sd_prompt_prefix', style.prefix);
    setField(sd, 'negative_prompt', '#sd_negative_prompt', style.negative);

    // SillyTavern reloads its lists when the source changes, and clears the sampler while it does
    const source = document.querySelector('#sd_source');
    sd.source = id;
    if (source) {
        source.value = id;
        source.dispatchEvent(new Event('change', { bubbles: true }));
    }
    for (const [key, value] of Object.entries(fields)) {
        const has = () => Array.from(document.querySelector(`#sd_${key}`)?.options || []).some((o) => o.value === value);
        for (let i = 0; i < 40 && !has(); i++) await sleep(150);
        await sleep(50);
        setField(sd, key, `#sd_${key}`, value);
    }
    ctx.saveSettingsDebounced?.();
}

/** Remember which home engine the person picked. Any other engine turns the fallback off. */
export function preferEngine(ctx, id) {
    const sd = ctx?.extensionSettings?.sd;
    if (sd) sd.velvetPreferred = id;
}

/** @returns {Promise<boolean>} Whether the main picture maker answers within a few seconds */
export async function isMainPcReachable(ctx) {
    if (!ENGINES.comfy) return false;
    try {
        const res = await fetch('/api/sd/comfy/ping', {
            method: 'POST',
            headers: ctx.getRequestHeaders(),
            body: JSON.stringify({ url: ENGINES.comfy.extra.comfy_url }),
            signal: AbortSignal.timeout(5000),
        });
        return res.ok;
    } catch {
        return false;
    }
}

let checking = null;

/**
 * If the main picture maker is the choice, use it when it is on and the spare one when it is not.
 * @param {object} ctx SillyTavern context
 * @param {(text: string, type: string) => void} notify Shows a message
 * @returns {Promise<void>}
 */
export function pickReachableEngine(ctx, notify) {
    checking ??= (async () => {
        await homeReady;
        const sd = ctx?.extensionSettings?.sd;
        if (sd?.velvetPreferred !== 'comfy' || !isHomeEngine('comfy') || !isHomeEngine('sdcpp') || !isHomeEngine(sd.source)) return;
        const wanted = await isMainPcReachable(ctx) ? 'comfy' : 'sdcpp';
        if (sd.velvetPreferred !== 'comfy' || sd.source === wanted) return;
        await useHomeEngine(ctx, wanted);
        notify?.(wanted === 'comfy'
            ? `${ENGINES.comfy.label} is back, so it draws the pictures again.`
            : `Can’t reach ${ENGINES.comfy.label}. Is it on? ${ENGINES.sdcpp.label} draws the pictures until it’s back, which is slower.`, wanted === 'comfy' ? 'success' : 'warning');
    })().finally(() => { checking = null; });
    return checking;
}

/**
 * Set up someone's own picture makers and the richer instructions once. The earlier values are kept in
 * `velvetPromptBackup`, and later edits made in Image Settings are left alone. A page that was open
 * before an update can save old settings back, and then this runs again on the next load.
 * @param {object} ctx SillyTavern context
 * @returns {Promise<boolean>} Whether anything changed
 */
export async function applyImageSetup(ctx) {
    const sd = ctx?.extensionSettings?.sd;
    await homeReady;
    if (!Object.keys(ENGINES).length) {
        // "Extras" is SillyTavern's default and no longer exists; the volunteer service needs no account.
        if (sd?.source === 'extras') {
            const source = document.querySelector('#sd_source');
            sd.source = 'horde';
            if (source) {
                source.value = 'horde';
                source.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }
        return false;
    }
    if (!sd?.prompts) return false;
    if (sd.velvetPromptVersion >= VERSION) {
        // The model may have changed in local.json since these settings were saved
        const pc = ENGINES.comfy;
        const ours = [pc?.extra.comfy_workflow, pc?.quick?.extra?.comfy_workflow].includes(sd.comfy_workflow);
        if (sd.source !== 'comfy' || !ours || sd.comfy_workflow === currentSetup(sd, 'comfy').extra.comfy_workflow) return false;
        await useHomeEngine(ctx, 'comfy');
        return true;
    }
    const { velvetPromptBackup, ...before } = sd;
    if (!velvetPromptBackup) sd.velvetPromptBackup = structuredClone(before);
    for (const [mode, text] of Object.entries(PROMPTS)) setField(sd.prompts, mode, `#sd_prompt_${mode}`, text);
    const spare = ENGINES.sdcpp && sd.styles?.find((s) => s?.name === ENGINES.sdcpp.style.name);
    if (spare) Object.assign(spare, ENGINES.sdcpp.style);
    sd.free_extend = true;
    const extendBox = document.getElementById('sd_free_extend');
    if (extendBox) extendBox.checked = true;
    if (!(sd.velvetPromptVersion >= 1)) sd.steps = BEST_STEPS;
    sd.velvetPromptVersion = VERSION;
    const first = ENGINES.comfy ? 'comfy' : 'sdcpp';
    preferEngine(ctx, first);
    await useHomeEngine(ctx, first);
    return true;
}
