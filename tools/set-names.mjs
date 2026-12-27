/**
 * Changes the project's names everywhere at once. tools/names.json always holds the current ones.
 *
 *   node tools/set-names.mjs --project "New Name" --short "New" --creator "someone" --repository "https://github.com/someone/new-name" --chub "someone" --support "https://buymeacoffee.com/someone"
 *
 * Give only the ones you want to change. An empty "" clears the Chub name or the support link.
 * Internal ids stay as they are, so nobody loses their settings.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const NAMES = path.join(ROOT, 'tools', 'names.json');
const TEXT = /\.(?:js|mjs|css|json|md|bat|sh|yml)$/;
const SKIP = new Set(['.git', 'node_modules', 'fonts', 'scenes']);
const stop = (text) => {
    console.error(text);
    process.exit(1);
};

const old = JSON.parse(fs.readFileSync(NAMES, 'utf8'));
const next = { ...old };
const args = process.argv.slice(2);
if (!args.length || args.length % 2) stop(`Current names:\n${JSON.stringify(old, null, 4)}\n\nChange them like this: node tools/set-names.mjs --creator "someone"`);
for (let i = 0; i < args.length; i += 2) {
    const key = args[i].replace(/^--/, '');
    if (!Object.hasOwn(old, key)) stop(`Unknown name: ${args[i]}. Use ${Object.keys(old).map((k) => `--${k}`).join(', ')}.`);
    // A straight apostrophe would end a piece of text in the code, a curly one does not.
    next[key] = args[i + 1].trim().replace(/'/g, '’');
}
for (const key of ['project', 'short', 'creator', 'repository']) if (!next[key]) stop(`"${key}" cannot be empty.`);
for (const key of ['project', 'short', 'creator']) if (/["'`<>$\\{}\n]/.test(next[key]) || next[key].length > 60) stop(`"${key}" must be short and without quotes or brackets.`);
if (!/^https:\/\/[^\s"'<>]+[^\s"'<>/]$/.test(next.repository)) stop('"repository" must be a link that starts with https:// and has no / at the end.');
if (next.support && !/^https:\/\/[^\s"'<>]+$/.test(next.support)) stop('"support" must be a link that starts with https://');
if (next.chub && !/^[\w.-]+$/.test(next.chub)) stop('"chub" must be only the name, not a link.');

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (SKIP.has(e.name)) return [];
    const full = path.join(dir, e.name);
    return e.isDirectory() ? files(full) : TEXT.test(e.name) && !['names.json', 'set-names.mjs', 'brand.js'].includes(e.name) ? [full] : [];
});

const folder = (n) => n.repository.split('/').pop();
// Longest first, so a name inside another one is not changed halfway.
const pairs = [[old.repository, next.repository], [folder(old), folder(next)], [old.project, next.project], [`${old.short} Discover`, `${next.short} Discover`],
    ...(old.creator === 'CREATOR_NAME' ? [[old.creator, next.creator]] : [])];
const swap = (text) => pairs.reduce((t, [a, b], i) => t.split(a).join(`\u0000${i}\u0000`), text).replace(/\u0000(\d+)\u0000/g, (_, i) => pairs[i][1]);

/** Buy Me a Coffee and Ko-fi get their own button; any other link gets a plain one. */
const pageOn = (hosts) => new RegExp(`^https://(?:www\\.)?(?:${hosts})/([\\w.-]+)/?$`, 'i').exec(next.support)?.[1];
const coffee = pageOn('buymeacoffee\\.com|coff\\.ee');
const kofi = pageOn('ko-fi\\.com');
const [label, badge, sponsor] = coffee ? ['Buy me a coffee', 'Buy_me_a_coffee-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black', `buy_me_a_coffee: ${coffee}`]
    : kofi ? ['Buy me a coffee on Ko-fi', 'Buy_me_a_coffee-a8555f?style=for-the-badge&logo=kofi&logoColor=white', `ko_fi: ${kofi}`]
        : ['Support this project', 'Support_this_project-a8555f?style=for-the-badge', `custom: ["${next.support}"]`];
const button = next.support ? `\n<a href="${next.support}"><img alt="${label}" src="https://img.shields.io/badge/${badge}"></a>\n` : '';

let changed = 0;
const put = (file, text) => {
    if (fs.readFileSync(file, 'utf8') === text) return;
    fs.writeFileSync(file, text);
    changed += 1;
};
for (const file of files(ROOT)) {
    let text = swap(fs.readFileSync(file, 'utf8'));
    const name = path.relative(ROOT, file);
    if (name === 'manifest.json') text = `${JSON.stringify({ ...JSON.parse(text), author: next.creator }, null, 4)}\n`;
    if (name === path.join('server-plugin', 'creator', 'news.json')) {
        const news = JSON.parse(text);
        news.creator = { ...news.creator, name: next.creator === 'CREATOR_NAME' ? '' : next.creator, chub: next.chub, support: next.support };
        text = `${JSON.stringify(news, null, 4)}\n`;
    }
    if (/^(?:README|CREDITS)\.md$/.test(name)) text = text.replace(/(<!-- by -->).*?(<!-- \/by -->)/g, `$1${next.creator}$2`);
    if (name === 'README.md') text = text.replace(/(<!-- support -->)[\s\S]*?(<!-- \/support -->)/g, (_, start, end) => `${start}${button}${end}`);
    put(file, text);
}
// GitHub shows a Sponsor button for this file.
const funding = path.join(ROOT, '.github', 'FUNDING.yml');
if (next.support) {
    fs.mkdirSync(path.dirname(funding), { recursive: true });
    fs.writeFileSync(funding, `${sponsor}\n`);
} else {
    fs.rmSync(funding, { force: true });
}
const brand = path.join(ROOT, 'src', 'brand.js');
put(brand, fs.readFileSync(brand, 'utf8').replace(/(NAME = ')[^']*(';\nexport const SHORT_NAME = ')[^']*'/, (_, a, b) => `${a}${next.project}${b}${next.short}'`));
put(NAMES, `${JSON.stringify(next, null, 4)}\n`);
console.log(`Done, ${changed} files changed.`);
