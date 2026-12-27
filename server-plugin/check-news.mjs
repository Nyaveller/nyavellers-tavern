/** Checks the creator news file and says in plain words what is wrong. Run: node check-news.mjs */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardBlocked } from './sources.mjs';
import { createCreator } from './creator.mjs';

const creator = createCreator({ dir: path.join(path.dirname(fileURLToPath(import.meta.url)), 'creator') });
console.warn = () => {};
let bad = 0;
const say = (ok, line) => {
    if (!ok) bad += 1;
    console.log(`${ok ? '  ok  ' : '  FIX '} ${line}`);
};
try {
    const { creator: maker, bots, problems } = await creator.news();
    problems.forEach((p) => say(false, p));
    for (const bot of bots) {
        const kind = `${bot.adult ? '18+, ' : ''}${bot.card ? 'free' : 'link'}${bot.added ? ', announced' : ''}`;
        try {
            if (bot.adult && bot.card?.file) console.log(`  note ${bot.name}: GitHub does not allow 18+ cards. Use a "link" to its page before you upload this`);
            const card = await creator.card(bot.id);
            if (cardBlocked(card)) say(false, `${bot.name}: the safety check thinks the card may be about a minor, so it can't be added`);
            else if (card.adult && !bot.adult) say(false, `${bot.name}: the card is tagged 18+, so set "adult": true here`);
            else say(true, `${bot.name} (${kind})`);
        } catch (err) {
            say(false, `${bot.name}: the card file could not be read (${err.message})`);
        }
        await creator.art(bot.id).catch(() => say(false, `${bot.name}: no usable picture`));
    }
    if (maker.chub) {
        const found = await creator.chubBots(maker.chub, true);
        say(found.length > 0, found.length ? `Chub account "${maker.chub}": ${found.length} newest public bots show up by themselves` : `Chub account "${maker.chub}": no public bots found, or Chub did not answer`);
    }
    console.log(bad ? `\n${bad} thing${bad === 1 ? '' : 's'} to fix.` : `\nAll good, ${bots.length} bot${bots.length === 1 ? '' : 's'}.`);
} catch (err) {
    say(false, `The news file could not be read: ${err.message}`);
    console.log('\nA missing comma or quote mark is the usual reason.');
}
process.exitCode = bad ? 1 : 0;
