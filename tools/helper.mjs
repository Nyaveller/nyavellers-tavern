/**
 * Sets up, updates or removes the Discover helper, a small server plugin that SillyTavern runs itself.
 *
 *   node tools/helper.mjs install [SillyTavern folder]
 *   node tools/helper.mjs remove  [SillyTavern folder]
 *
 * It only touches plugins/velvet-discover and the enableServerPlugins line in config.yaml.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FROM = path.join(HERE, 'server-plugin');
const NAME = 'velvet-discover';
const RECORD = 'installed.json';
/** Written by the helper while it runs. */
const MADE = ['creator/last-good.json', 'creator/last-good-chub.json'];
/** People may have put their own things in these. */
const OWN = ['creator/news.json', 'creator/settings.json'];

const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const stop = (text) => {
    console.error(`\n${text}\n`);
    process.exit(1);
};

function isSillyTavern(dir) {
    try {
        return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).name === 'sillytavern' && fs.existsSync(path.join(dir, 'server.js'));
    } catch {
        return false;
    }
}

function findSillyTavern(given) {
    if (given) {
        const dir = path.resolve(given);
        return isSillyTavern(dir) ? dir : stop(`This is not a SillyTavern folder: ${dir}`);
    }
    for (const start of [HERE, process.cwd()]) {
        for (let dir = start; ; dir = path.dirname(dir)) {
            if (isSillyTavern(dir)) return dir;
            if (dir === path.dirname(dir)) break;
        }
    }
    return stop('SillyTavern was not found above this folder. Give its folder yourself, like this:\n  node tools/helper.mjs install "/path/to/SillyTavern"');
}

function filesIn(dir, base = '') {
    return fs.readdirSync(path.join(dir, base), { withFileTypes: true }).flatMap((e) => {
        const name = base ? `${base}/${e.name}` : e.name;
        return e.isDirectory() ? filesIn(dir, name) : e.isFile() ? [name] : [];
    });
}

/** Changes one line and leaves the rest of the file, with its comments, alone. Returns whether it changed. */
function setPlugins(root, on) {
    const file = path.join(root, 'config.yaml');
    if (!fs.existsSync(file)) stop('SillyTavern has no config.yaml yet. Start SillyTavern once, close it, and run this again.');
    const before = fs.readFileSync(file, 'utf8');
    const line = /^(enableServerPlugins:[ \t]*)(true|false)/m;
    const found = line.exec(before);
    if (found ? found[2] === String(on) : !on) return false;
    const after = found ? before.replace(line, `$1${on}`) : `${before.replace(/\s*$/, '\n')}enableServerPlugins: true\n`;
    fs.writeFileSync(file, after);
    return true;
}

function readRecord(to) {
    try {
        const { files, turnedOn } = JSON.parse(fs.readFileSync(path.join(to, RECORD), 'utf8'));
        return { files: files && typeof files === 'object' ? files : {}, turnedOn: turnedOn === true };
    } catch {
        return { files: {}, turnedOn: false };
    }
}

/** A name from the record, only if it stays inside the helper's folder. */
const inside = (to, name) => {
    const file = path.resolve(to, name);
    return file.startsWith(to + path.sep) ? file : null;
};

function install(root) {
    const to = path.join(root, 'plugins', NAME);
    const old = readRecord(to);
    const ship = filesIn(FROM).filter((f) => !f.endsWith('.test.mjs') && !MADE.includes(f));
    const isNew = !fs.existsSync(to);
    const files = {};
    const kept = [];
    for (const name of ship) {
        const target = path.join(to, name);
        const next = hash(path.join(FROM, name));
        if (OWN.includes(name) && fs.existsSync(target)) {
            const now = hash(target);
            if (now !== next && now !== old.files[name]) {
                kept.push(name);
                continue;
            }
        }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(path.join(FROM, name), target);
        files[name] = next;
    }
    for (const name of Object.keys(old.files)) {
        const file = inside(to, name);
        if (file && !ship.includes(name)) fs.rmSync(file, { force: true });
    }
    const turnedOn = setPlugins(root, true) || old.turnedOn;
    fs.writeFileSync(path.join(to, RECORD), `${JSON.stringify({ turnedOn, files }, null, 4)}\n`);
    console.log(`\nThe Discover helper is ${isNew ? 'set up' : 'up to date'} in:\n  ${to}`);
    if (kept.length) console.log(`Kept your own version of: ${kept.join(', ')}`);
    if (turnedOn && !old.turnedOn) console.log('Server plugins were off in config.yaml and are now on. SillyTavern will run everything in its plugins folder, so only put things there that you trust.');
    console.log('\nNow restart SillyTavern.\n');
}

function remove(root) {
    const to = path.join(root, 'plugins', NAME);
    if (!fs.existsSync(to)) return console.log('\nThe Discover helper is not installed, so there is nothing to remove.\n');
    const old = readRecord(to);
    if (!Object.keys(old.files).length) stop(`This helper was not set up by this tool, so nothing was removed. You can delete the folder yourself:\n  ${to}`);
    for (const [name, was] of Object.entries(old.files)) {
        const file = inside(to, name);
        if (!file || !fs.existsSync(file)) continue;
        if (OWN.includes(name) && hash(file) !== was) continue;
        fs.rmSync(file);
    }
    for (const name of [...MADE, RECORD]) fs.rmSync(path.join(to, name), { force: true });
    for (const dir of [path.join(to, 'creator'), to]) if (fs.existsSync(dir) && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
    const left = fs.existsSync(to) ? filesIn(to) : [];
    console.log('\nThe Discover helper was removed.');
    if (left.length) console.log(`These are your own files, so they stayed in ${to}:\n  ${left.join('\n  ')}`);
    // Other plugins may count on the setting by now.
    const others = fs.readdirSync(path.join(root, 'plugins')).filter((f) => ![NAME, 'package.json', '.gitkeep'].includes(f));
    if (old.turnedOn && !others.length && setPlugins(root, false)) console.log('Server plugins are off again in config.yaml, as they were before.');
    return console.log('\nNow restart SillyTavern.\n');
}

const [action = 'install', given] = process.argv.slice(2);
if (action === 'install') install(findSillyTavern(given));
else if (action === 'remove') remove(findSillyTavern(given));
else stop('Use "install" or "remove".');
