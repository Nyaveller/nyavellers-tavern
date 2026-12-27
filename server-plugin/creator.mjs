/**
 * "From the creator": the maker's own characters, listed in one news file.
 *
 * It can also name a Chub account. That account's public bots are then added by themselves.
 *
 * The file sits next to this code for now. To host it online, put its https address in
 * creator/settings.json; everything else stays the same. Any place that serves plain files will do,
 * such as GitHub Pages: there is no server of ours, no account and no database behind it. Whatever is in the file is treated as
 * untrusted: plain text, https links, and picture or card files that really are what they claim.
 */
import { createHash } from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs/promises';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';

import { read as readPng } from '../../src/character-card-parser.js';
import { inspect, isSafeSize } from './pictures.mjs';
import { ADULT_TAG, isBlocked } from './safety.mjs';
import { SOURCES, clean } from './sources.mjs';

const MAX_FEED = 512 * 1024;
const MAX_FILE = 30 * 1024 * 1024;
const MAX_BOTS = 60;
const FRESH = 6 * 60 * 60 * 1000;
const RETRY = 15 * 60 * 1000;
const SAVED = 'last-good.json';
const SAVED_CHUB = 'last-good-chub.json';
const CHUB_BOTS = 48;
const PICTURE = /\.(?:png|jpe?g|webp|gif)$/i;
const CARD = /\.(?:png|json)$/i;

export const validId = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(id);
const text = (v, max) => (typeof v === 'string' ? v : '').trim().slice(0, max);
const words = (v, max, each) => [...new Set((Array.isArray(v) ? v : []).map((t) => text(t, each)).filter(Boolean))].slice(0, max);
const missing = () => Object.assign(new Error('Not in the news file'), { status: 404 });

// ---------- reaching the internet ----------
const PRIVATE = new net.BlockList();
for (const [address, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
    ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]) PRIVATE.addSubnet(address, bits, 'ipv4');
for (const [address, bits] of [['::', 127], ['64:ff9b::', 96], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) PRIVATE.addSubnet(address, bits, 'ipv6');
export const isPrivate = (address) => PRIVATE.check(address, net.isIPv6(address) ? 'ipv6' : 'ipv4');

/** A plain https address on a named public site, or null. */
export function webUrl(value) {
    const raw = text(value, 2001);
    if (!/^https:\/\//i.test(raw) || raw.length > 2000) return null;
    try {
        const url = new URL(raw);
        const plain = url.protocol === 'https:' && !url.port && !url.username && !url.password;
        return plain && url.hostname.includes('.') && !net.isIP(url.hostname) && !url.hostname.startsWith('[') ? url : null;
    } catch {
        return null;
    }
}

/** Looks the name up once and connects to exactly that address, so it cannot lead into the home network. */
function publicLookup(host, options, done) {
    dns.lookup(host, { ...options, all: true }, (err, found) => {
        if (err) return done(err);
        if (!found.length || found.some((a) => isPrivate(a.address))) return done(new Error('That address is not on the public internet'));
        return options.all ? done(null, found) : done(null, found[0].address, found[0].family);
    });
}

export function fetchPublic(url, max) {
    return new Promise((resolve, reject) => {
        const req = https.get(url, { agent: false, lookup: publicLookup, signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'SillyTavern' } }, (res) => {
            if (res.statusCode !== 200) {
                res.destroy();
                return reject(new Error(`HTTP ${res.statusCode}`));
            }
            const parts = [];
            let size = 0;
            res.on('data', (chunk) => {
                size += chunk.length;
                if (size > max) return req.destroy(new Error('File is too large'));
                return parts.push(chunk);
            });
            res.on('error', reject);
            return res.on('end', () => resolve(Buffer.concat(parts)));
        });
        req.on('error', reject);
    });
}

// ---------- reading the news file ----------
/** A file named in the news file: an https link, or a name next to the news file itself. */
export function place(value, kind, { dir, address }) {
    const raw = text(value, 2001);
    if (/^[a-z][a-z\d+.-]*:/i.test(raw)) {
        const url = webUrl(raw);
        return url && kind.test(url.pathname) ? { url } : null;
    }
    const parts = raw.split('/');
    if (!raw || raw.length > 300 || !kind.test(raw) || parts.some((p) => !/^[^.\\:?#%\0][^\\:?#%\0]*$/.test(p))) return null;
    return address ? { url: new URL(parts.map(encodeURIComponent).join('/'), address) } : { file: path.join(dir, ...parts) };
}

/** @returns {{ creator: object, bots: object[], problems: string[] }} Entries that are not usable are left out and explained. */
export function parseNews(raw, where) {
    const news = JSON.parse(String(raw).replace(/^\ufeff/, ''));
    if (!news || typeof news !== 'object' || !Array.isArray(news.bots)) throw new Error('The file needs a "bots" list');
    const problems = [];
    const from = news.creator && typeof news.creator === 'object' ? news.creator : {};
    const support = webUrl(from.support);
    if (text(from.support, 10) && !support) problems.push('The support link was ignored: it must start with https://');
    const chub = text(from.chub, 60).replace(/^@/, '');
    if (chub && !/^[\w.-]+$/.test(chub)) problems.push('The Chub name was ignored: write only the name, not a link');
    const creator = { name: text(from.name, 60), support: support?.href || '', chub: /^[\w.-]+$/.test(chub) ? chub : '' };
    const bots = [];
    news.bots.slice(0, MAX_BOTS).forEach((b, i) => {
        const name = text(b?.name, 100);
        const label = name || `Bot number ${i + 1}`;
        const skip = (why) => problems.push(`${label} is not shown: ${why}`);
        if (!name) return skip('it has no name');
        const id = b.id === undefined ? name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) : b.id;
        if (!validId(id)) return skip('its id may only have small letters, numbers and dashes');
        if (bots.some((x) => x.id === id)) return skip(`another bot already uses the id "${id}"`);
        const bot = { id, name, description: text(b.description, 2000), tags: words(b.tags, 14, 40) };
        if (isBlocked({ name, tags: bot.tags, text: bot.description })) return skip('the safety check thinks it may be about a minor');
        bot.card = place(b.card, CARD, where);
        bot.page = webUrl(b.link)?.href || '';
        bot.picture = place(b.picture, PICTURE, where);
        if (text(b.card, 10) && !bot.card) problems.push(`${label}: "card" must be a .png or .json file, or an https link to one`);
        if (text(b.link, 10) && !bot.page) problems.push(`${label}: "link" must be a link that starts with https://`);
        if (text(b.picture, 10) && !bot.picture) problems.push(`${label}: "picture" must be a png, jpg, webp or gif file, or an https link to one`);
        if (!bot.card && !bot.page) return skip('it needs a "link" to its page, or a "card" people can add');
        // Leaving "adult" out must never show something it should not.
        bot.adult = b.adult !== false || bot.tags.some((t) => ADULT_TAG.test(t));
        if (typeof b.adult !== 'boolean') problems.push(`${label} counts as 18+ until it says "adult": false`);
        const date = /^\d{4}-\d{2}-\d{2}$/.test(b.added) ? Date.parse(b.added) : NaN;
        bot.added = Number.isNaN(date) ? 0 : date;
        if (b.added !== undefined && !bot.added) problems.push(`${label}: "added" must be a date like 2027-01-31, so this one is not announced`);
        return bots.push(bot);
    });
    if (news.bots.length > MAX_BOTS) problems.push(`Only the first ${MAX_BOTS} bots are used`);
    return { creator, bots, problems };
}

/** One account's newest public bots, checked like any search result. */
async function fromChub(username, adult) {
    const { items } = await SOURCES.chub.search({ query: '', tag: '', page: 0, limit: CHUB_BOTS, sort: 'new', adult, only: false, username });
    return items
        // Never show someone else's bots as the creator's, even if the site stops understanding the question.
        .filter((i) => i.creator.toLowerCase() === username.toLowerCase() && i.name && SOURCES.chub.validId(i.id))
        .filter((i) => adult || !i.adult)
        .filter((i) => !isBlocked({ name: i.name, tags: i.tags, text: `${i.tagline}\n${i.blurb}` }));
}

export function createCreator({ chub = fromChub, dir, get = fetchPublic, now = Date.now }) {
    let last = { address: null, at: 0, news: null, failed: false };
    let pending = null;
    let account = null;
    const asking = new Map();

    /** The usual address, then the backup, so the file can move without breaking copies people already have. */
    async function addresses() {
        const raw = await fs.readFile(path.join(dir, 'settings.json'), 'utf8').catch(() => '{}');
        const { address, backup } = JSON.parse(raw.replace(/^\ufeff/, ''));
        const given = [address, backup].map((v) => text(v, 2001)).filter(Boolean);
        const urls = given.map(webUrl).filter(Boolean);
        if (given.length && !urls.length) throw new Error('The address in settings.json must start with https://');
        return urls;
    }

    /** The copy kept on this computer, so a restart without internet still has something to show. */
    async function saved(urls) {
        try {
            const copy = JSON.parse(await fs.readFile(path.join(dir, SAVED), 'utf8'));
            const from = urls.find((u) => u.href === copy.address);
            return from ? parseNews(copy.body, { dir, address: from }) : null;
        } catch {
            return null;
        }
    }

    async function refresh(urls, key) {
        const before = last.address === key ? last.news : null;
        for (const url of urls) {
            try {
                const body = await get(url, MAX_FEED);
                last = { address: key, at: now(), news: parseNews(body, { dir, address: url }), failed: false };
                await fs.writeFile(path.join(dir, SAVED), JSON.stringify({ address: url.href, body: body.toString('utf8') })).catch(() => {});
                return;
            } catch (err) {
                console.warn(`[Nyaveller Discover] creator news: ${err.message}`);
            }
        }
        last = { address: key, at: now(), news: before || await saved(urls), failed: true };
    }

    /** Local edits show at once. An online file is asked for every six hours at most, and the last good copy stays. */
    async function news() {
        const urls = await addresses();
        if (!urls.length) return parseNews(await fs.readFile(path.join(dir, 'news.json'), 'utf8'), { dir, address: null });
        const key = urls.join(' ');
        if (last.address !== key || now() - last.at > (last.failed ? RETRY : FRESH)) {
            pending ||= refresh(urls, key).finally(() => { pending = null; });
            await pending;
        }
        if (!last.news) throw new Error('The news file could not be loaded');
        return last.news;
    }

    /** Asked every six hours at most. The answer is kept on this computer, so a restart does not ask again. */
    async function chubBots(username, adult) {
        if (!username) return [];
        const file = path.join(dir, SAVED_CHUB);
        account ||= await fs.readFile(file, 'utf8').then(JSON.parse).catch(() => ({})) || {};
        const key = `${username.toLowerCase()}|${adult ? 'all' : 'safe'}`;
        const had = Array.isArray(account[key]?.items) ? account[key] : null;
        const age = now() - (had?.at || 0);
        if (had && age >= 0 && age < (had.failed ? RETRY : FRESH)) return had.items;
        if (!asking.has(key)) {
            asking.set(key, chub(username, adult).then((items) => ({ at: now(), items }), (err) => {
                console.warn(`[Nyaveller Discover] creator on Chub: ${err.message}`);
                return { at: now(), items: had?.items || [], failed: true };
            }).then(async (result) => {
                // Only this account: an old one is of no use once the name changes.
                account = { ...Object.fromEntries(Object.entries(account).filter(([k]) => k.startsWith(`${username.toLowerCase()}|`))), [key]: result };
                await fs.writeFile(file, JSON.stringify(account)).catch(() => {});
                return result.items;
            }).finally(() => asking.delete(key)));
        }
        return asking.get(key);
    }

    async function load(at) {
        if (at.url) return get(at.url, MAX_FILE);
        if ((await fs.stat(at.file)).size > MAX_FILE) throw new Error('File is too large');
        return fs.readFile(at.file);
    }

    async function find(id) {
        const all = await news();
        const bot = all.bots.find((b) => b.id === id);
        if (!bot) throw missing();
        return { bot, creator: all.creator };
    }

    /** Changes when the picture does, so a phone never keeps showing an old one. */
    async function version(at) {
        const stamp = at?.file ? await fs.stat(at.file).then((s) => `${s.mtimeMs}:${s.size}`, () => '') : '';
        return createHash('sha256').update(`${at?.url?.href || at?.file || ''}|${stamp}`).digest('hex').slice(0, 12);
    }

    async function picture(at) {
        const body = await load(at);
        const seen = inspect(body);
        if (!seen || !isSafeSize(seen)) throw new Error('That is not a picture this app accepts');
        return { type: seen.type, body };
    }

    /** The picture for the screen, or for the saved character, where the card's own picture comes first. */
    async function art(id, { saving = false } = {}) {
        const { bot } = await find(id);
        const own = bot.card && /\.png$/i.test(bot.card.url?.pathname || bot.card.file) ? bot.card : null;
        const order = (saving ? [own, bot.picture] : [bot.picture, own]).filter(Boolean);
        for (const at of order) {
            try {
                return await picture(at);
            } catch (err) {
                console.warn(`[Nyaveller Discover] creator picture for ${id}: ${err.message}`);
            }
        }
        throw missing();
    }

    async function list({ adult = false } = {}) {
        const { creator, bots } = await news();
        const shown = bots.filter((b) => adult || !b.adult);
        // A bot in the news file wins over the same one on Chub, so it can be pinned with other words or a safe cover.
        const pinned = new Set(bots.map((b) => b.name.toLowerCase()));
        const online = (await chubBots(creator.chub, adult)).filter((b) => !pinned.has(b.name.toLowerCase()));
        return {
            creator: { name: creator.name || creator.chub, support: creator.support },
            bots: [...await Promise.all(shown.map(async (b) => ({
                source: 'creator', id: b.id, name: b.name, creator: creator.name, tagline: b.description, blurb: '', tags: b.tags,
                adult: b.adult, free: Boolean(b.card), page: b.page, added: b.added,
                v: await version(b.picture || b.card),
            }))), ...online.map((b) => ({ ...b, added: b.created }))],
        };
    }

    async function card(id) {
        const { bot, creator } = await find(id);
        const base = { page: bot.page, tagline: bot.description, tokens: 0, created: bot.added, adult: bot.adult, free: Boolean(bot.card) };
        if (!bot.card) {
            return { ...base, data: { name: bot.name, creator: creator.name, tags: bot.tags, creator_notes: '', description: '', personality: '', scenario: '', first_mes: '', alternate_greetings: [], extensions: {} } };
        }
        const body = await load(bot.card);
        const found = JSON.parse(inspect(body)?.type === 'image/png' ? readPng(body) : body.toString('utf8').replace(/^\ufeff/, ''));
        const d = found?.data && typeof found.data === 'object' ? found.data : found;
        const part = (key) => text(d?.[key], 200000);
        if (!part('name')) throw new Error('That file is not a character card');
        const tags = words(d.tags, 60, 60);
        return clean({
            ...base,
            adult: bot.adult || tags.some((t) => ADULT_TAG.test(t)),
            data: {
                name: part('name').slice(0, 160), description: part('description'), personality: part('personality'), scenario: part('scenario'),
                first_mes: part('first_mes'), mes_example: part('mes_example'), creator_notes: part('creator_notes'),
                system_prompt: part('system_prompt'), post_history_instructions: part('post_history_instructions'),
                alternate_greetings: words(d.alternate_greetings, 100, 200000), tags, creator: part('creator').slice(0, 100) || creator.name,
                character_book: d.character_book, extensions: d.extensions,
            },
        }, 'creator', id);
    }

    return { list, card, art, news, chubBots };
}
