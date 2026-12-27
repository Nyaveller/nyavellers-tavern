/**
 * Public character libraries. Each source turns its own API into the same two shapes:
 * a summary for the grid, and a full card for the preview and the download.
 */
import { isBlocked, ADULT_TAG } from './safety.mjs';

const TIMEOUT = 9000;
const MAX_JSON = 12 * 1024 * 1024;
const AGENT = 'SillyTavern';

const str = (v, max = 200000) => (typeof v === 'string' ? v : v === null || v === undefined || typeof v === 'object' ? '' : String(v)).slice(0, max);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const list = (v) => (Array.isArray(v) ? v : []);
const objects = (v) => list(v).filter((x) => x && typeof x === 'object');
const tagList = (v) => [...new Set(list(v).map((t) => str(t?.name ?? t, 60).trim()).filter(Boolean))].slice(0, 60);
const day = (v) => {
    const n = Number(v);
    const d = new Date(Number.isFinite(n) && n > 0 ? n * 1000 : v);
    return Number.isNaN(d.getTime()) ? 0 : d.getTime();
};

export async function readCapped(res, max) {
    if (Number(res.headers.get('content-length')) > max) throw new Error('Response is too large');
    const parts = [];
    let size = 0;
    for await (const chunk of res.body) {
        size += chunk.length;
        if (size > max) throw new Error('Response is too large');
        parts.push(chunk);
    }
    return Buffer.concat(parts);
}

async function getJson(url) {
    const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': AGENT },
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
    return JSON.parse((await readCapped(res, MAX_JSON)).toString('utf8'));
}

const isAdult = (tags) => tags.some((t) => ADULT_TAG.test(t));

const chub = {
    label: 'Chub',
    adult: true,
    validId: (id) => /^[\w.-]{1,120}\/[\w.-]{1,200}$/.test(id) && !id.includes('..'),
    async search({ query, page, limit, sort, tag, adult, only, username }) {
        const url = new URL('https://gateway.chub.ai/search');
        const params = {
            search: query, first: limit, page: page + 1, namespace: 'characters', include_forks: 'false',
            nsfw: String(adult), nsfl: 'false', nsfw_only: String(adult && only), min_tokens: 50,
            sort: { trending: 'trending', popular: 'download_count', new: 'created_at', loved: 'n_favorites' }[sort],
        };
        if (tag) params.tags = tag;
        if (username) params.username = username;
        for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
        const nodes = objects((await getJson(url))?.data?.nodes);
        return {
            more: nodes.length >= limit,
            items: nodes.map((n) => {
                const tags = tagList(n.topics).filter((t) => !['ROOT', 'TAVERN'].includes(t));
                const flagged = isAdult(tags) || n.nsfw_image === true;
                return {
                    source: 'chub',
                    id: str(n.fullPath, 400),
                    name: str(n.name, 160),
                    creator: str(n.fullPath, 400).split('/')[0],
                    tagline: str(n.tagline, 400),
                    blurb: str(n.description, 1500),
                    tags,
                    art: str(n.avatar_url, 600),
                    // The small picture is 200px wide, too soft for the large card at the top.
                    big: str(n.max_res_url, 600),
                    downloads: num(n.starCount),
                    chats: num(n.nChats),
                    likes: num(n.n_favorites),
                    tokens: num(n.nTokens),
                    created: day(n.createdAt),
                    adult: flagged,
                    // Chub leaves a few adult cards unlabelled when adult results are on.
                    unrated: adult && !flagged,
                };
            }),
        };
    },
    async card(id) {
        const node = (await getJson(`https://gateway.chub.ai/api/characters/${id}?full=true`))?.node;
        const d = node?.definition;
        if (!d) throw new Error('Card is missing');
        const tags = tagList(node.topics).filter((t) => !['ROOT', 'TAVERN'].includes(t));
        return {
            page: `https://chub.ai/characters/${id}`,
            tagline: str(node.tagline, 400),
            avatar: str(node.max_res_url, 600),
            art: str(node.avatar_url, 600),
            tokens: num(node.nTokens),
            created: day(node.createdAt),
            adult: isAdult(tags) || node.nsfw_image === true,
            data: {
                name: str(d.name || node.name, 160),
                description: str(d.personality),
                personality: str(d.tavern_personality),
                scenario: str(d.scenario),
                first_mes: str(d.first_message),
                mes_example: str(d.example_dialogs),
                creator_notes: str(d.description),
                system_prompt: str(d.system_prompt),
                post_history_instructions: str(d.post_history_instructions),
                alternate_greetings: list(d.alternate_greetings).map((g) => str(g)),
                tags,
                creator: id.split('/')[0],
                character_book: d.embedded_lorebook,
                extensions: d.extensions,
            },
        };
    },
};

const wyvernBook = (books) => {
    const entries = objects(books).flatMap((b) => objects(b.entries));
    if (!entries.length) return undefined;
    return {
        entries: entries.map((e, i) => ({
            keys: list(e.keys).map((k) => str(k, 200)),
            secondary_keys: list(e.secondary_keys).map((k) => str(k, 200)),
            content: str(e.content),
            name: str(e.name, 200),
            comment: str(e.comment || e.name, 400),
            enabled: e.enabled !== false,
            constant: e.constant === true,
            selective: e.selective === true,
            insertion_order: num(e.insertion_order) || 100,
            position: e.position === 'after_char' ? 'after_char' : 'before_char',
            id: i + 1,
            extensions: {},
        })),
    };
};
const wyvernArt = (url, w) => str(url, 600).replace(/^(https:\/\/imagedelivery\.net\/[^/]+\/[^/]+)\/public$/, `$1/w=${w}`);

const wyvern = {
    label: 'Wyvern',
    adult: false,
    validId: (id) => /^[\w-]{6,64}$/.test(id),
    async search({ query, page, limit, sort, tag }) {
        const url = new URL('https://api.wyvern.chat/exploreSearch/characters');
        url.searchParams.set('page', String(page + 1));
        url.searchParams.set('limit', String(limit));
        if (query) url.searchParams.set('q', query);
        if (tag) url.searchParams.set('tags', tag);
        url.searchParams.set('sort', { trending: 'popular', popular: 'messages', new: 'created_at', loved: 'votes' }[sort]);
        url.searchParams.set('order', 'DESC');
        const data = await getJson(url);
        return {
            more: data?.hasMore === true && page + 1 < num(data?.totalPages),
            items: objects(data?.results).map((n) => {
                const tags = tagList(n.tags);
                const stats = n.entity_statistics || n.statistics_record || {};
                return {
                    source: 'wyvern',
                    id: str(n.id, 64),
                    name: str(n.name, 160),
                    creator: str(n.creator?.displayName || n.creator?.vanityUrl, 100),
                    tagline: str(n.tagline, 400),
                    blurb: str(n.creator_notes || n.description, 1500),
                    tags,
                    art: wyvernArt(n.avatar, 400),
                    downloads: 0,
                    chats: num(stats.total_chats ?? stats.chats),
                    likes: num(stats.total_likes ?? stats.likes),
                    tokens: num(n.token_count),
                    created: day(n.created_at),
                    adult: isAdult(tags) || ['mature', 'explicit'].includes(n.rating),
                    // Read here for the safety check only; index.mjs drops it.
                    check: `${str(n.description)}\n${str(n.first_mes)}\n${str(n.scenario)}`,
                };
            }),
        };
    },
    async card(id) {
        const n = await getJson(`https://api.wyvern.chat/characters/${id}`);
        const tags = tagList(n.tags);
        return {
            page: `https://app.wyvern.chat/characters/${id}`,
            tagline: str(n.tagline, 400),
            avatar: str(n.avatar, 600),
            art: wyvernArt(n.avatar, 400),
            tokens: num(n.token_count),
            created: day(n.created_at),
            adult: isAdult(tags) || ['mature', 'explicit'].includes(n.rating),
            data: {
                name: str(n.name, 160),
                description: [str(n.description), str(n.visual_description)].filter(Boolean).join('\n\n'),
                personality: str(n.personality),
                scenario: str(n.scenario),
                first_mes: str(n.first_mes),
                mes_example: str(n.mes_example),
                creator_notes: str(n.creator_notes),
                system_prompt: str(n.pre_history_instructions),
                post_history_instructions: str(n.post_history_instructions),
                alternate_greetings: list(n.alternate_greetings).map((g) => str(g)),
                tags,
                creator: str(n.creator?.displayName || n.creator?.vanityUrl, 100),
                character_book: wyvernBook(n.lorebooks),
                extensions: n.character_note ? { depth_prompt: { prompt: str(n.character_note), depth: 4, role: 'system' } } : {},
            },
        };
    },
};

const pygmalion = {
    label: 'Pygmalion',
    adult: false,
    validId: (id) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id),
    async search({ query, page, limit, sort, tag }) {
        const url = new URL('https://server.pygmalion.chat/galatea.v1.PublicCharacterService/CharacterSearch');
        const message = {
            query, page, pageSize: limit, orderDescending: true,
            orderBy: { trending: 'approved_at', popular: 'downloads', new: 'approved_at', loved: 'stars' }[sort],
        };
        if (tag) message.tagsNamesInclude = [tag];
        url.searchParams.set('connect', 'v1');
        url.searchParams.set('encoding', 'json');
        url.searchParams.set('message', JSON.stringify(message));
        const data = await getJson(url);
        const found = objects(data?.characters);
        return {
            more: (page + 1) * limit < num(data?.totalItems) && found.length > 0,
            items: found.map((n) => {
                const tags = tagList(n.tags);
                return {
                    source: 'pygmalion',
                    id: str(n.id, 64),
                    name: str(n.displayName, 160),
                    creator: str(n.owner?.displayName || n.owner?.username, 100),
                    tagline: '',
                    blurb: str(n.description, 1500),
                    tags,
                    art: str(n.avatarUrl, 600),
                    downloads: num(n.downloads),
                    chats: num(n.chatCount),
                    likes: num(n.stars),
                    tokens: num(n.personalityTokenCount),
                    created: day(n.approvedAt || n.createdAt),
                    adult: isAdult(tags),
                };
            }),
        };
    },
    async card(id) {
        const d = (await getJson(`https://server.pygmalion.chat/api/export/character/${id}/v2`))?.character?.data;
        if (!d) throw new Error('Card is missing');
        const tags = tagList(d.tags);
        return {
            page: `https://pygmalion.chat/character/${id}`,
            tagline: '',
            avatar: str(d.avatar, 600),
            art: str(d.avatar, 600),
            tokens: 0,
            created: 0,
            adult: isAdult(tags),
            data: {
                name: str(d.name, 160),
                description: str(d.description),
                personality: str(d.personality),
                scenario: str(d.scenario),
                first_mes: str(d.first_mes),
                mes_example: str(d.mes_example),
                creator_notes: str(d.creator_notes),
                system_prompt: str(d.system_prompt),
                post_history_instructions: str(d.post_history_instructions),
                alternate_greetings: list(d.alternate_greetings).map((g) => str(g)),
                tags,
                creator: str(d.creator, 100),
                character_book: d.character_book,
                extensions: d.extensions,
            },
        };
    },
};

/**
 * A card can carry more than words: scripts, picture files that SillyTavern writes to disk, links
 * to lorebooks it does not own. Keep only the parts a chat needs, in the types they should have.
 */
export function clean(card, source, id) {
    const ext = card.data.extensions && typeof card.data.extensions === 'object' ? card.data.extensions : {};
    const extensions = {};
    if (typeof ext.depth_prompt?.prompt === 'string' && ext.depth_prompt.prompt.trim()) {
        extensions.depth_prompt = {
            prompt: str(ext.depth_prompt.prompt),
            depth: Math.min(100, Math.max(0, Math.round(num(ext.depth_prompt.depth ?? 4)))),
            role: ['system', 'user', 'assistant'].includes(ext.depth_prompt.role) ? ext.depth_prompt.role : 'system',
        };
    }
    const raw = card.data.character_book?.entries;
    const entries = objects(Array.isArray(raw) ? raw : Object.values(raw && typeof raw === 'object' ? raw : {})).slice(0, 2000);
    const book = entries.length ? {
        // A name of its own, so it can never replace one of the owner's lorebooks.
        name: `${card.data.name} (${source} ${id.split('/').pop()})`.slice(0, 180),
        extensions: {},
        entries: entries.map((e, i) => ({
            id: i + 1,
            keys: list(e.keys).map((k) => str(k, 300)).filter(Boolean),
            secondary_keys: list(e.secondary_keys).map((k) => str(k, 300)).filter(Boolean),
            content: str(e.content),
            name: str(e.name, 300),
            comment: str(e.comment || e.name, 600),
            enabled: e.enabled !== false,
            constant: e.constant === true,
            selective: e.selective === true,
            case_sensitive: e.case_sensitive === true,
            insertion_order: num(e.insertion_order) || 100,
            position: e.position === 'after_char' ? 'after_char' : 'before_char',
            extensions: {},
        })),
    } : undefined;
    return { ...card, data: { ...card.data, character_version: '', character_book: book, extensions } };
}

export const SOURCES = { chub, wyvern, pygmalion };
for (const [source, s] of Object.entries(SOURCES)) {
    const load = s.card;
    s.card = async (id) => clean(await load(id), source, id);
}

/** Every piece of text in the card that will be saved, for the safety check. */
export function cardText({ tagline, data }) {
    const out = [tagline];
    const walk = (v) => {
        if (typeof v === 'string') out.push(v);
        else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk({ ...data, tags: [], creator: '', character_book: data.character_book && { ...data.character_book, name: '' } });
    return out.filter(Boolean).join('\n');
}

export function cardBlocked(card) {
    return isBlocked({ name: card.data.name, tags: card.data.tags, text: cardText(card) });
}
