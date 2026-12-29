import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { changelogUrl, compareVersions, readChangelog } from './changelog.js';

const LOG = '# Changelog\n\n## 1.10.0\n\n- Ten `new`\n- <b>Bold</b>\n\n## 1.2.0\r\n\r\n- Two\r\n\n## 1.0.1\n\n- Old\n';

test('versions compare as numbers', () => {
    assert.ok(compareVersions('1.10.0', '1.9.9') > 0);
    assert.ok(compareVersions('1.0.1', '1.1.0') < 0);
    assert.equal(compareVersions('1.0', '1.0.0'), 0);
});
test('collects everything since the installed version', () => assert.deepEqual(readChangelog(LOG, '1.0.1'), { version: '1.10.0', notes: ['Ten new', '<b>Bold</b>', 'Two'] }));
test('nothing newer', () => {
    assert.equal(readChangelog(LOG, '1.10.0'), null);
    assert.equal(readChangelog(LOG, '2.0.0'), null);
    assert.equal(readChangelog('<html>404</html>', '1.0.0'), null);
    assert.equal(readChangelog('', '1.0.0'), null);
});
test('only GitHub addresses', () => {
    assert.equal(changelogUrl('https://github.com/a/b-c'), 'https://raw.githubusercontent.com/a/b-c/HEAD/CHANGELOG.md');
    assert.equal(changelogUrl('https://evil.invalid/a/b'), '');
});
// People are told about a version by the changelog and get it from the manifest, so a release must change both.
test('the changelog and the manifest name the same version', () => {
    const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    const { version, homePage } = JSON.parse(read('manifest.json'));
    assert.equal(readChangelog(read('CHANGELOG.md'), '0.0.0').version, version);
    assert.ok(changelogUrl(homePage));
});
