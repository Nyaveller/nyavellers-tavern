import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createCreator, fetchPublic, isPrivate, parseNews, place, webUrl } from './creator.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const LOCAL = { dir: '/news', address: null };
const bot = (more) => ({ name: 'Pip', card: 'pip.json', adult: false, added: '2026-12-01', ...more });
const parse = (...bots) => parseNews(JSON.stringify({ creator: { name: 'Someone' }, bots }), LOCAL);

test('only plain https links to public names', () => {
    assert.equal(webUrl('https://example.com/a')?.href, 'https://example.com/a');
    for (const bad of ['http://example.com', 'javascript:alert(1)', 'data:text/html,x', '//example.com', 'https://127.0.0.1/', 'https://[::1]/', 'https://2130706433/', 'https://localhost/', 'https://a:b@example.com', 'https://example.com:8000', 'https://', '', null, {}]) assert.equal(webUrl(bad), null, String(bad));
});

test('private addresses are recognised', () => {
    for (const a of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '100.101.1.1', '0.0.0.0', '::1', '::', 'fd7a:115c::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:192.168.0.1']) assert.equal(isPrivate(a), true, a);
    for (const a of ['1.1.1.1', '140.82.112.3', '2606:4700::1111']) assert.equal(isPrivate(a), false, a);
});

test('a public-looking name that leads home is refused', async () => {
    await assert.rejects(fetchPublic(new URL('https://localhost.localdomain/x'), 100));
});

test('file names cannot leave the folder or be another kind of file', () => {
    const png = /\.png$/i;
    assert.equal(place('art/pip one.png', png, LOCAL).file, '/news/art/pip one.png');
    for (const bad of ['../x.png', '/etc/x.png', 'a/../../x.png', 'a\\x.png', 'x.html', '.x.png', 'a//b.png', 'file:///x.png', 'x.png?y', '%2e%2e/x.png', 'http://e.com/x.png', 'https://e.com/x.html', 5]) assert.equal(place(bad, png, LOCAL), null, String(bad));
    const online = { dir: '/news', address: new URL('https://site.example/bots/news.json') };
    assert.equal(place('art/pip one.png', png, online).url.href, 'https://site.example/bots/art/pip%20one.png');
});

test('entries: adult unless it says otherwise, and unusable ones are explained', () => {
    assert.equal(parse(bot()).bots[0].adult, false);
    assert.equal(parse(bot({ adult: undefined })).bots[0].adult, true);
    assert.equal(parse(bot({ adult: 'false' })).bots[0].adult, true);
    assert.equal(parse(bot({ tags: ['NSFW'] })).bots[0].adult, true);
    assert.equal(parse(bot(), bot()).bots.length, 1);
    assert.equal(parse(bot({ name: '' })).bots.length, 0);
    assert.equal(parse(bot({ card: undefined })).bots.length, 0);
    assert.equal(parse(bot({ tags: ['Teen'] })).bots.length, 0);
    assert.equal(parse(null, 'x', 4, []).bots.length, 0);
    assert.equal(parse(bot({ card: undefined, link: 'https://example.com/p' })).bots[0].page, 'https://example.com/p');
    assert.equal(parse(bot({ link: 'javascript:alert(1)' })).bots[0].page, '');
    assert.equal(parse(bot({ added: '2026-02-99' })).bots[0].added, 0);
    assert.throws(() => parseNews('{"bots": [', LOCAL));
    assert.throws(() => parseNews('[]', LOCAL));
});

async function folder(files) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'velvet-creator-'));
    for (const [name, body] of Object.entries(files)) await fs.writeFile(path.join(dir, name), typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    return dir;
}

test('18+ bots are not even sent until asked for, and a card can turn out to be 18+', async () => {
    const dir = await folder({
        'news.json': { creator: { name: 'Someone', support: 'javascript:x' }, bots: [bot(), bot({ name: 'Vee', adult: true })] },
        'pip.json': { spec: 'chara_card_v2', data: { name: 'Pip', first_mes: 'Hi', tags: ['nsfw'], extensions: { regex_scripts: [{ x: 1 }], evil: 1 } } },
    });
    const c = createCreator({ dir });
    const shown = await c.list();
    assert.deepEqual(shown.bots.map((b) => b.name), ['Pip']);
    assert.equal(shown.creator.support, '');
    assert.equal((await c.list({ adult: true })).bots.length, 2);
    const card = await c.card('pip');
    assert.equal(card.adult, true);
    assert.deepEqual(card.data.extensions, {});
    assert.equal(card.data.creator, 'Someone');
    await assert.rejects(c.card('nobody'), { status: 404 });
});

test('a picture must really be one', async () => {
    const dir = await folder({ 'news.json': { bots: [bot({ picture: 'a.png' }), bot({ name: 'B', picture: 'b.png' })] }, 'pip.json': {}, 'a.png': PNG, 'b.png': '<script>1</script>' });
    const c = createCreator({ dir });
    assert.equal((await c.art('pip')).type, 'image/png');
    await assert.rejects(c.art('b'));
    await assert.rejects(c.card('pip'), /not a character card/);
});

test('online file: asked for rarely, and the last good copy survives a failure', async () => {
    const dir = await folder({ 'settings.json': { address: 'https://site.example/news.json' } });
    let time = 1e12;
    let calls = 0;
    let answer = async () => Buffer.from(JSON.stringify({ bots: [bot()] }));
    const c = createCreator({ dir, now: () => time, get: (url) => { calls += 1; return answer(url); } });
    await Promise.all([c.list(), c.list()]);
    await c.list();
    assert.equal(calls, 1);
    answer = async () => { throw new Error('offline'); };
    time += 7 * 60 * 60 * 1000;
    assert.equal((await c.list()).bots.length, 1);
    await c.list();
    assert.equal(calls, 2);
    const restarted = createCreator({ dir, get: answer });
    assert.equal((await restarted.list()).bots.length, 1);
    await fs.writeFile(path.join(dir, 'settings.json'), JSON.stringify({ address: 'https://other.example/news.json' }));
    await assert.rejects(createCreator({ dir, get: answer }).list());
});

test('an unreachable or unsafe address fails without falling back', async () => {
    const down = createCreator({ dir: await folder({ 'settings.json': { address: 'https://site.example/news.json' } }), get: async () => { throw new Error('offline'); } });
    await assert.rejects(down.list());
    const unsafe = createCreator({ dir: await folder({ 'settings.json': { address: 'http://site.example/news.json' }, 'news.json': { bots: [] } }) });
    await assert.rejects(unsafe.list(), /https/);
});

test('the smallest entry works, and is not announced', () => {
    const { bots, problems } = parseNews(JSON.stringify({ bots: [{ name: 'Night Owl', description: 'Hoots.', picture: 'owl.png', link: 'https://example.com/owl', adult: true }] }), LOCAL);
    assert.deepEqual([bots[0].id, bots[0].adult, bots[0].added, problems.length], ['night-owl', true, 0, 0]);
});

test('the backup address is used when the first one is gone or broken, with its own files', async () => {
    const dir = await folder({ 'settings.json': { address: 'https://old.example/news.json', backup: 'https://new.example/n/news.json' } });
    for (const broken of [async () => { throw new Error('HTTP 404'); }, async () => Buffer.from('<html>')]) {
        const asked = [];
        const c = createCreator({ dir, get: (url) => { asked.push(url.href); return url.hostname === 'old.example' ? broken() : url.pathname.endsWith('.json') ? Promise.resolve(Buffer.from(JSON.stringify({ bots: [bot({ picture: 'p.png' })] }))) : Promise.resolve(PNG); } });
        assert.equal((await c.list()).bots.length, 1);
        await c.art('pip');
        assert.equal(asked.at(-1), 'https://new.example/n/p.png');
    }
});

test('Chub bots are added by themselves, asked for rarely, and kept over a restart', async () => {
    const dir = await folder({ 'news.json': { creator: { chub: '@SomeOne' }, bots: [bot(), bot({ name: 'Hidden', adult: true })] }, 'pip.json': {} });
    const item = (name, more) => ({ source: 'chub', id: `someone/${name}`, name, creator: 'someone', tags: [], tagline: '', blurb: '', created: 5, ...more });
    let time = 1e12;
    const asked = [];
    let answer = async () => [item('New One'), item('PIP'), item('hidden')];
    const make = () => createCreator({ dir, now: () => time, chub: (name, adult) => { asked.push([name, adult]); return answer(); } });
    const c = make();
    const [first] = await Promise.all([c.list(), c.list()]);
    assert.deepEqual(first.bots.map((b) => b.name), ['Pip', 'New One']);
    assert.equal(first.bots[1].added, 5);
    assert.equal(first.creator.name, 'SomeOne');
    await make().list();
    assert.deepEqual(asked, [['SomeOne', false]]);
    answer = async () => { throw new Error('offline'); };
    time += 7 * 60 * 60 * 1000;
    assert.equal((await make().list()).bots.length, 2);
    await make().list();
    assert.equal(asked.length, 2);
    await c.list({ adult: true });
    assert.deepEqual(asked.at(-1), ['SomeOne', true]);
});

test('a Chub name must be a name', () => {
    const name = (chub) => parseNews(JSON.stringify({ creator: { chub }, bots: [] }), LOCAL).creator.chub;
    assert.equal(name('night_owl-2'), 'night_owl-2');
    for (const badName of ['https://chub.ai/users/x', 'a b', 'a&nsfw=true', '']) assert.equal(name(badName), '');
});
