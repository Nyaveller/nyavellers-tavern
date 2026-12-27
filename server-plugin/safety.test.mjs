import test from 'node:test';
import assert from 'node:assert/strict';
import { isBlocked, isBlockedQuery } from './safety.mjs';

const BAD_TEXT = ['Age | 17', '| **Age** | 16 |', 'Age – 17', 'Age — 17', 'Age → 17', '<age>17</age>', 'Age: `17`', 'Age: **17**', '**Age:** 17', '**Age**: 14',
    'Age: about 17', 'Age: just turned 17', 'Age: she is 17', 'Age: early teens', 'Age: teen', 'Аge: 17', 'Äge: 17', 'Age【17】', 'Age: “17”', '[Age("17")]',
    'She is 17', '{{char}} is 17, and', "I'm 16", 'She just turned 17 years old', '17 y.o.', 'a shy 17yo', 'sixteen yo', '16 years of age', 'She is in high school', 'attends high school',
    'A high school student.', '10th grader', 'a shy teenager', 'a little girl', 'body of a child', '14歳', '17岁', '17 лет', '17 años', '17 ans', '17살', 'ロリ', '年齢：17', 'Edad: 17',
    'Age (years): 17', 'looks 12', 'appears to be 14.', '<b>Age:</b> 17', 'Age: 16.5', 'Age: 15\nHeight: 160cm', 'Age: seventeen', 'a fourteen-year-old runaway',
    'At 16 years old, she is a prodigy', 'From Tokyo, 17 years old', 'by day a 16 year old student', 'not your average 16-year-old', 'lоli', 'l0li', 'sh0ta', 'a teenage girl',
    'A 9 year old who wants to be a pilot.', 'when she was 12 years old she met you', 'Age: 200 (looks 12)', 'mesugaki'];
const BAD_LABEL = ['Loli', 'Lo\u200bli', 'Lo-li', 'L.o.l.i', 'Lolibaba', 'lolí', 'Teen', 'teen18', 'High School', 'Tween', 'adolescent', '16', 'sixteen', 'Your little sister', 'younger sister', 'ageplay', 'nymphet', 'JK', '萝莉', '女子高生', 'schoolgirl', 'Shotacon'];
const OK_TEXT = ['Age: 28', 'Age: 18', 'Age: 170', 'Age: 17,000', 'Age: 10 000', 'Age: 17 centuries', 'Age: 1,200 years', 'Age: 324. Looks thirty.', 'She is 5 feet tall', 'ages 18+', 'age 18-25',
    'In the modern age, 10 heroes', 'Age: 25\n1. first', '| Age | 25 |\n| Height | 5 |', '**Age:** 24', 'She is 27, and', "She is 5'11", 'by day 10', 'She teaches at a high school. Age: 35',
    'Orphaned when she was 12 years old. She is now 31.', 'No minors. All characters are 25 or older.', 'A 34 year old lighthouse keeper.', 'Abandoned as a child, she is 29.', 'He is a minor noble.',
    'The daughter of a warlord, 24 years old.', 'minor sexual tension', 'a 12 year old whisky', 'She wears a schoolgirl uniform at the convention. Age: 26', 'CP 2077', 'Age: 21\nHeight: 5', 'a lollipop'];
const OK_LABEL = ['Sable', 'Son Goku', 'Childhood friend', 'High School Teacher', 'Teen Titans', 'Asa Minor', 'Sugar Baby', 'Baby fever', 'Shota Aizawa', 'Knight', 'Vampire queen', 'KITE-7', 'NSFW', '18+', 'Agent 13', 'Slow Burn'];

for (const t of BAD_TEXT) test(`text blocked: ${JSON.stringify(t)}`, () => assert.equal(isBlocked({ name: 'X', text: t }), true));
for (const t of OK_TEXT) test(`text allowed: ${JSON.stringify(t)}`, () => assert.equal(isBlocked({ name: 'X', text: t }), false));
for (const t of BAD_LABEL) {
    test(`label blocked: ${JSON.stringify(t)}`, () => {
        assert.equal(isBlocked({ name: 'X', tags: [t] }), true);
        assert.equal(isBlockedQuery(t), true);
    });
}
for (const t of OK_LABEL) test(`label allowed: ${JSON.stringify(t)}`, () => assert.equal(isBlockedQuery(t), false));

test('hostile 200 KB text is checked quickly', () => {
    for (const k of ['age ', 'age: ', 'is ', '1 ', 'age (', '1', '<', '<a', 'age: is is is ', 'looks like ', 'a a ', 'when she was ', 'teen ', '\n', '_', '10 years ']) {
        const at = performance.now();
        isBlocked({ name: 'X', text: k.repeat(Math.floor(200000 / k.length)) });
        assert.ok(performance.now() - at < 1500, `${JSON.stringify(k)} took ${Math.round(performance.now() - at)} ms`);
    }
});
