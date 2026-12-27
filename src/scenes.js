/** A place to stand behind the phone chat: by what the character is tagged as, otherwise by their color. */
const BY_TAG = [
    [/sci-?fi|cyber|robot|android|space|futur|mecha/, 'neon'],
    [/apocal|zombie|dystop|surviv|war\b/, 'ruins'],
    [/school|student|teacher|college|classmate/, 'school'],
    [/vampir|goth|noble|royal|prince|queen|king|maid|butler|mansion/, 'royal'],
    [/samurai|ninja|kimono|shrine|kitsune|geisha/, 'tatami'],
    [/ocean|beach|pirate|mermaid|sea\b|summer/, 'beach'],
    [/winter|snow|ice\b|christmas/, 'winter'],
    [/noir|detective|mystery|horror|crime|mafia/, 'oldtown'],
    [/fairy|elf|forest|witch|magic|druid/, 'treehouse'],
    [/tavern|medieval|adventur|knight|fantasy|rpg/, 'tavern'],
    [/anime|japan|slice of life|cozy|wholesome/, 'blossom'],
];
const BY_HUE = [[15, 'red'], [55, 'autumn'], [80, 'tavern'], [165, 'treehouse'], [245, 'neon'], [300, 'beach']];

export function pickScene(tags, hue) {
    const text = (tags || []).join(' | ').toLowerCase();
    const tagged = BY_TAG.find(([re]) => re.test(text));
    if (tagged) return tagged[1];
    const away = (h) => Math.abs(((Number(hue) - h + 540) % 360) - 180);
    return BY_HUE.reduce((best, s) => (away(s[0]) < away(best[0]) ? s : best))[1];
}
