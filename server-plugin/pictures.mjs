/** Picture checks done on the raw file, before anything decodes it. */

const MAX_PIXELS = 24_000_000;
const MAX_SIDE = 12_000;

/** @returns {{ type: string, width: number, height: number } | null} Null when it is not a picture we accept. */
export function inspect(b) {
    if (b.length < 32) return null;
    const ascii = (from, to) => b.toString('latin1', from, to);
    if (b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a && ascii(12, 16) === 'IHDR') {
        return { type: 'image/png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    }
    if (/^GIF8[79]a/.test(ascii(0, 6))) return { type: 'image/gif', width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
    if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
        const kind = ascii(12, 16);
        if (kind === 'VP8X') return { type: 'image/webp', width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
        if (kind === 'VP8 ') return { type: 'image/webp', width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
        if (kind === 'VP8L') {
            const bits = b.readUInt32LE(21);
            return { type: 'image/webp', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
        }
        return null;
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
        let at = 2;
        while (at + 9 < b.length) {
            if (b[at] !== 0xff) return null;
            const marker = b[at + 1];
            if (marker === 0xff) {
                at += 1;
            } else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
                return { type: 'image/jpeg', width: b.readUInt16BE(at + 7), height: b.readUInt16BE(at + 5) };
            } else {
                at += 2 + Math.max(2, b.readUInt16BE(at + 2));
            }
        }
    }
    return null;
}

export function isSafeSize({ width, height }) {
    return width > 0 && height > 0 && width <= MAX_SIDE && height <= MAX_SIDE && width * height <= MAX_PIXELS;
}

/** Runs at most `max` jobs at once; the rest wait their turn. */
export function limiter(max) {
    const waiting = [];
    let running = 0;
    return async (job) => {
        if (running >= max) await new Promise((go) => { waiting.push(go); });
        else running += 1;
        try {
            return await job();
        } finally {
            const next = waiting.shift();
            if (next) next();
            else running -= 1;
        }
    };
}

/** Cache limited by age and total bytes. Requests for the same key at the same time share one job. */
export function cache({ bytes, ttl, sizeOf }) {
    const map = new Map();
    const pending = new Map();
    let total = 0;
    const drop = (key) => {
        total -= map.get(key)?.size || 0;
        map.delete(key);
    };
    return (key, make) => {
        const hit = map.get(key);
        if (hit && Date.now() - hit.at < ttl) return Promise.resolve(hit.value);
        if (pending.has(key)) return pending.get(key);
        const job = (async () => {
            try {
                const value = await make();
                const size = sizeOf(value);
                drop(key);
                if (size <= bytes / 8) {
                    map.set(key, { at: Date.now(), value, size });
                    total += size;
                    while (total > bytes) drop(map.keys().next().value);
                }
                return value;
            } finally {
                pending.delete(key);
            }
        })();
        pending.set(key, job);
        return job;
    };
}
