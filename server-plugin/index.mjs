/**
 * Nyaveller Discover: the server half of the character browser in Nyaveller’s Tavern.
 * It searches public character libraries, passes their pictures through, and turns a chosen
 * character into an ordinary card file. It never reads or writes anything in the user's data.
 *
 * Copyright (C) 2026 Nyaveller. AGPL-3.0, with the additional terms in NOTICE.md:
 * https://github.com/Nyaveller/nyavellers-tavern
 */
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { write } from '../../src/character-card-parser.js';
import { Jimp } from '../../src/jimp.js';
import { createCreator, validId as validCreatorId } from './creator.mjs';
import { cache, inspect, isSafeSize, limiter } from './pictures.mjs';
import { SOURCES, cardBlocked, readCapped } from './sources.mjs';
import { isBlocked, isBlockedQuery } from './safety.mjs';

export const info = {
    id: 'velvet-discover',
    name: 'Nyaveller Discover',
    description: 'Search public character libraries and add characters without leaving SillyTavern.',
};

/** Goes up when the add-on needs a newer helper. Raise HELPER_VERSION in src/brand.js with it. */
export const VERSION = 1;

const IMAGE_HOSTS = new Set(['avatars.charhub.io', 'imagedelivery.net', 'assets.pygmalion.chat']);
const MAX_THUMB = 12 * 1024 * 1024;
const MAX_ART = 30 * 1024 * 1024;
const SORTS = ['trending', 'popular', 'new', 'loved'];

const MB = 1024 * 1024;
const jsonSize = (v) => JSON.stringify(v).length * 2;
const searches = cache({ bytes: 32 * MB, ttl: 5 * 60 * 1000, sizeOf: jsonSize });
const cards = cache({ bytes: 32 * MB, ttl: 20 * 60 * 1000, sizeOf: jsonSize });
const thumbs = cache({ bytes: 48 * MB, ttl: 60 * 60 * 1000, sizeOf: (v) => v.body.length });
const decoding = limiter(2);
const fetching = limiter(8);
const THUMB_WIDTH = 420;
const THUMB_KEEP = 160 * 1024;

function imageUrl(value) {
    try {
        const url = new URL(String(value));
        const plain = url.protocol === 'https:' && !url.port && !url.username && !url.password;
        return plain && IMAGE_HOSTS.has(url.hostname) ? url : null;
    } catch {
        return null;
    }
}

/** One more try for a dropped connection; an answer from the site is final. */
async function retry(run) {
    try {
        return await run();
    } catch (err) {
        // fetch() reports a dropped connection as a TypeError.
        if (err.name !== 'TypeError' || err.message !== 'fetch failed') throw err;
        return run();
    }
}

/** Pictures can be several megabytes, which is slow on a phone. Shrink the big ones for the grid. */
async function shrink({ type, body }) {
    if (body.length <= THUMB_KEEP) return { type, body };
    try {
        return await decoding(async () => {
            const img = await Jimp.read(body);
            if (img.bitmap.width > THUMB_WIDTH) img.resize({ w: THUMB_WIDTH });
            return { type: 'image/jpeg', body: await img.getBuffer('image/jpeg', { quality: 82, jpegColorSpace: 'ycbcr' }) };
        });
    } catch (err) {
        console.warn(`[Nyaveller Discover] could not shrink a picture: ${err.message}`);
        return { type, body };
    }
}
const thumbnail = async (url) => shrink(await fetchImage(url, MAX_THUMB));

async function fetchImageOnce(url, max) {
    const res = await fetch(url, { headers: { 'User-Agent': 'SillyTavern', Accept: 'image/*' }, redirect: 'error', signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw Object.assign(new Error(`Picture unavailable (${res.status})`), { status: res.status });
    const body = await readCapped(res, max);
    // Trust what the file is, not what the site says it is, and never decode an enormous one.
    const seen = inspect(body);
    if (!seen || !isSafeSize(seen)) throw Object.assign(new Error('Picture refused'), { status: 415 });
    return { type: seen.type, body };
}
const fetchImage = (url, max) => fetching(() => retry(() => fetchImageOnce(url, max)));

const creator = createCreator({ dir: path.join(path.dirname(fileURLToPath(import.meta.url)), 'creator') });
const loadCard = (source, id) => (source === 'creator' ? creator.card(id) : cards(`${source}:${id}`, () => retry(() => SOURCES[source].card(id))));

function target(input) {
    const source = String(input?.source || '');
    const id = String(input?.id || '');
    if (source === 'creator') return validCreatorId(id) ? { source, id, adult: String(input.adult) === '1' } : null;
    return Object.hasOwn(SOURCES, source) && SOURCES[source].validId(id) ? { source, id } : null;
}

/** The site's own cards are filtered by the search; the creator's say so themselves, or their card does. */
const notAsked = (t, card) => t.source === 'creator' && card.adult && !t.adult;
const sendImage = (res, { type, body }) => res.set({ 'Content-Type': type, 'Cache-Control': 'private, max-age=604800', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" }).send(body);

const fail = (res, status, error) => res.status(status).send({ error });

export async function init(router) {
    // Node drops a connection attempt after 250 ms by default, which fails on slower networks.
    if (net.getDefaultAutoSelectFamilyAttemptTimeout() < 2500) net.setDefaultAutoSelectFamilyAttemptTimeout(2500);

    router.get('/sources', (_req, res) => {
        res.send(Object.entries(SOURCES).map(([id, s]) => ({ id, label: s.label, adult: s.adult })));
    });

    router.get('/search', async (req, res) => {
        const query = String(req.query.q || '').trim().slice(0, 120);
        const tag = String(req.query.tag || '').trim().slice(0, 60);
        const page = Math.min(200, Math.max(0, Math.floor(Number(req.query.page)) || 0));
        const sort = SORTS.includes(req.query.sort) ? req.query.sort : 'trending';
        const adult = req.query.adult === '1';
        const only = adult && req.query.only === '1';
        if (isBlockedQuery(query) || isBlockedQuery(tag)) return res.send({ items: [], more: false, failed: [], refused: true, helper: VERSION });

        const asked = Object.hasOwn(SOURCES, String(req.query.source)) ? [String(req.query.source)] : Object.keys(SOURCES);
        const use = only ? asked.filter((s) => SOURCES[s].adult) : asked;
        // Wyvern's and Pygmalion's hot lists are short, so a mixed page leans on Chub.
        const limit = (s) => (use.length === 1 ? 36 : s === 'chub' ? 24 : 10);
        const args = { query, tag, page, sort, adult, only };
        const results = await Promise.allSettled(use.map((s) => searches(JSON.stringify([s, limit(s), args]), () => retry(() => SOURCES[s].search({ ...args, limit: limit(s) })))));

        const failed = [];
        const lanes = [];
        let more = false;
        results.forEach((r, i) => {
            if (r.status === 'rejected') {
                console.warn(`[Nyaveller Discover] ${use[i]} search failed: ${r.reason?.message}`);
                more = true;
                failed.push(SOURCES[use[i]].label);
                return;
            }
            more ||= r.value.more;
            lanes.push(r.value.items
                .filter((item) => SOURCES[item.source].validId(item.id) && item.name)
                .filter((item) => adult || !item.adult)
                .filter((item) => !isBlocked({ name: item.name, tags: item.tags, text: `${item.tagline}\n${item.blurb}\n${item.check || ''}` }))
                .map(({ check, ...item }) => ({ ...item, art: imageUrl(item.art) ? item.art : '', big: imageUrl(item.big) ? item.big : '' })));
        });

        // Spread each source evenly through the page.
        const items = lanes
            .flatMap((lane) => lane.map((item, i) => ({ item, at: (i + 0.5) / lane.length })))
            .sort((a, b) => a.at - b.at)
            .map((x) => x.item);
        return res.send({ items, more, failed, helper: VERSION });
    });

    router.get('/card', async (req, res) => {
        const t = target(req.query);
        if (!t) return fail(res, 400, 'That is not a valid character.');
        try {
            const card = await loadCard(t.source, t.id);
            if (cardBlocked(card)) return fail(res, 451, 'This character is not available here.');
            if (notAsked(t, card)) return fail(res, 403, 'This one is 18+. Turn on 18+ bots from the creator in Settings first.');
            const { data } = card;
            return res.send({
                source: t.source,
                id: t.id,
                page: card.page,
                tagline: card.tagline,
                art: imageUrl(card.avatar) ? card.avatar : imageUrl(card.art) ? card.art : '',
                tokens: card.tokens,
                created: card.created,
                adult: card.adult,
                name: data.name,
                creator: data.creator,
                tags: data.tags,
                notes: data.creator_notes,
                description: data.description,
                personality: data.personality,
                scenario: data.scenario,
                greetings: [data.first_mes, ...data.alternate_greetings].filter((g) => g.trim()),
                lore: Object.keys(data.character_book?.entries || {}).length,
            });
        } catch (err) {
            console.warn(`[Nyaveller Discover] card failed: ${err.message}`);
            return fail(res, err.status === 404 ? 404 : 502, err.status === 404 ? 'That character was removed from the site.' : 'The site did not answer. Try again in a moment.');
        }
    });

    router.get('/image', async (req, res) => {
        const url = imageUrl(req.query.url);
        if (!url) return res.sendStatus(400);
        try {
            return sendImage(res, req.query.full === '1' ? await fetchImage(url, MAX_THUMB) : await thumbs(url.href, () => thumbnail(url)));
        } catch {
            return res.sendStatus(502);
        }
    });

    // ---------- From the creator ----------
    router.get('/creator', async (req, res) => {
        try {
            return res.set('Cache-Control', 'no-store').send(await creator.list({ adult: req.query.adult === '1' }));
        } catch (err) {
            console.warn(`[Nyaveller Discover] creator news: ${err.message}`);
            return fail(res, 502, 'The news could not be loaded.');
        }
    });

    router.get('/creator/image', async (req, res) => {
        const id = String(req.query.id || '');
        if (!validCreatorId(id)) return res.sendStatus(400);
        try {
            const v = String(req.query.v || '').slice(0, 12);
            return sendImage(res, req.query.full === '1' ? await creator.art(id) : await thumbs(`creator:${id}:${v}`, async () => shrink(await creator.art(id))));
        } catch {
            return res.sendStatus(404);
        }
    });

    router.post('/download', async (req, res) => {
        const t = target(req.body);
        if (!t) return fail(res, 400, 'That is not a valid character.');
        try {
            const card = await loadCard(t.source, t.id);
            if (cardBlocked(card)) return fail(res, 451, 'This character is not available here.');
            if (notAsked(t, card)) return fail(res, 403, 'This one is 18+. Turn on 18+ bots from the creator in Settings first.');
            if (card.free === false) return fail(res, 400, 'This one is not a free download.');
            const data = { ...card.data, extensions: { ...card.data.extensions, velvet: { source: t.source, id: t.id, page: card.page } } };
            const json = JSON.stringify({ spec: 'chara_card_v2', spec_version: '2.0', data });
            let png = null;
            if (t.source === 'creator') {
                try {
                    const { type, body } = await creator.art(t.id, { saving: true });
                    png = write(type === 'image/png' ? body : await decoding(async () => (await Jimp.read(body)).getBuffer('image/png')), json);
                } catch (err) {
                    console.warn(`[Nyaveller Discover] picture failed: ${err.message}`);
                }
            }
            for (const candidate of new Set([card.avatar, card.art])) {
                const url = imageUrl(candidate);
                if (!url || png) continue;
                try {
                    const { type, body } = await fetchImage(url, MAX_ART);
                    png = write(type === 'image/png' ? body : await decoding(async () => (await Jimp.read(body)).getBuffer('image/png')), json);
                } catch (err) {
                    console.warn(`[Nyaveller Discover] picture failed: ${err.message}`);
                }
            }
            png ||= write(await new Jimp({ width: 400, height: 600, color: 0x2a2140ff }).getBuffer('image/png'), json);
            res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
            return res.send(png);
        } catch (err) {
            console.warn(`[Nyaveller Discover] download failed: ${err.message}`);
            return fail(res, err.status === 404 ? 404 : 502, err.status === 404 ? 'That character was removed from the site.' : 'The download did not finish. Try again in a moment.');
        }
    });

    console.log('[Nyaveller Discover] ready');
}
