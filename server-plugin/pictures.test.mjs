import test from 'node:test';
import assert from 'node:assert/strict';
import { cache, inspect, isSafeSize, limiter } from './pictures.mjs';

const png = (w, h) => {
    const b = Buffer.alloc(40);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(b);
    b.write('IHDR', 12);
    b.writeUInt32BE(w, 16);
    b.writeUInt32BE(h, 20);
    return b;
};
test('normal picture passes, huge one does not', () => {
    assert.equal(isSafeSize(inspect(png(2432, 4096))), true);
    assert.equal(isSafeSize(inspect(png(16000, 16000))), false);
    assert.equal(isSafeSize(inspect(png(0, 10))), false);
});
test('other files are refused', () => {
    assert.equal(inspect(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
    assert.equal(inspect(Buffer.concat([Buffer.from('BM'), Buffer.alloc(60)])), null);
    assert.equal(inspect(Buffer.alloc(4)), null);
});
test('limiter never exceeds its limit and finishes everything', async () => {
    const run = limiter(2);
    let now = 0;
    let peak = 0;
    let done = 0;
    await Promise.all(Array.from({ length: 9 }, () => run(async () => {
        now += 1;
        peak = Math.max(peak, now);
        await new Promise((r) => setTimeout(r, 3));
        now -= 1;
        done += 1;
    })));
    assert.deepEqual([peak, done], [2, 9]);
});
test('cache shares work, respects bytes, and does not keep failures', async () => {
    let made = 0;
    const c = cache({ bytes: 80, ttl: 1e6, sizeOf: () => 10 });
    const make = async () => { made += 1; return made; };
    assert.deepEqual(await Promise.all([c('a', make), c('a', make)]), [1, 1]);
    for (let i = 0; i < 9; i++) await c(`k${i}`, make);
    await c('a', make);
    assert.equal(made, 11);
    await assert.rejects(c('bad', async () => { throw new Error('no'); }));
    assert.equal(await c('bad', async () => 'ok'), 'ok');
});
