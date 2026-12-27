/**
 * Keeps minors out of Discover.
 *
 * A card can be used for anything once it is in the library, and a site's own rating says
 * little about that, so these checks run on every card and not only on adult ones. They would
 * rather hide a harmless card than show a bad one.
 */

const LOOKALIKE = {
    а: 'a', е: 'e', о: 'o', і: 'i', с: 'c', р: 'p', ѕ: 's', һ: 'h', у: 'y', т: 't', ӏ: 'l', ο: 'o', ι: 'i', α: 'a', τ: 't',
    А: 'A', Е: 'E', О: 'O', С: 'C', І: 'I', Ѕ: 'S', Т: 'T', Н: 'H',
};
const plain = (v) => String(v ?? '').normalize('NFKC').replace(/[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g, '');
const fold = (v) => plain(v)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\0-\u024f]/g, (c) => LOOKALIKE[c] ?? c)
    .replace(/<(age)>/gi, ' $1 ')
    .replace(/<\/?[a-z][^<>\n]{0,80}>/gi, ' ')
    .replace(/&(?:nbsp|quot|#\d{1,6});/g, ' ')
    .replace(/_+/g, ' ')
    .replace(/[ \t]+/g, ' ');

// ---------- blocked wherever it appears ----------
const ALWAYS = /\b(?:loli(?!p|t(?:s|ed)?\b)\w*|shota(?!\s+(?:aizawa|imanaga|rustaveli))\w*|toddlercon|babycon|cunny|jail ?bait|under-?aged?|pre-?teens?|tweens?|pre-?pubescent|ped(?:o|os|ophil\w*)|paedo\w*|csam|mesugaki|nymphets?|age ?play|age regression|(?:child|kid|minor)s? ?(?:porn\w*|sex(?!ual tension)\w*|brides?|erotica))\b/i;
const FOREIGN = /ロリ|ショタ|メスガキ|萝莉|蘿莉|正太|幼女|小学生|中学生|高校生|女子高生|초등학생|중학생|고등학생|로리|쇼타|школьни[цк]|лоли|шота/iu;

// ---------- tags, names and search words ----------
const LABEL = /\b(?:child|children|childlike|kids?|kiddo|minors?|toddlers?|infants?|bab(?:y|ies)|teen(?:s|\d+)?|teenagers?|teenaged?|adolescents?|(?:young(?:er)?|little) ?(?:girl|boy|teen|sister|brother|sis|bro)s?|school ?(?:girl|boy|kid)s?|(?:high|middle) ?school(?:er|ers)?|elementary|jk|kindergart\w*|1[0-7]|(?:thir|four|fif|six|seven)teen)\b/i;
const LABEL_OK = /\b(?:baby ?(?:girl|boy|daddy|trapping|fever)|sugar ?baby|inner child|no (?:minors|kids|children)|minors? dni|child ?hood friends?|asa minor|teen titans|(?:high|middle|elementary) ?school (?:teacher|principal|coach|counsell?or|nurse|reunion)|(?:part|chapter|vol(?:ume)?|v|ver(?:sion)?|no|day|agent|unit|room|#) ?\.? ?\d+)\b/ig;
/** Spaced or dotted spellings, such as L.o.l.i */
const SQUASHED = /^(?:the)?(?:loli(?!pop|ta?fashion)|shota(?!aizawa|imanaga|rustaveli)|lolicon|shotacon|underage|jailbait|preteen)/;

// ---------- running text ----------
const WORD_TEEN = '(?:ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)';
const WORD_AGE = `(?:five|six|seven|eight|nine|${WORD_TEEN})`;
const UNDER = `(?:1[0-7]|0{0,3}[1-9]|${WORD_AGE})`;
const NOT_MORE = '(?!\\p{L})(?!\\d|[.,]\\d{3}|\\s\\d{3}\\b|\\s*(?:hundred|thousand|centur|million|decade|months? (?:sober|clean)))';
const WHO = "(?:she|he|they|i|you|girl|boy|(?:\\{\\{)?char(?:\\}\\})?)";

/** Says how old someone is now. No excuse is accepted for these. */
const STATED = [
    // "Age: 17" in all its spellings: brackets, tables, dashes, markdown, a word or two between
    new RegExp(`(?<!modern |golden |new |middle |dark |ice |space |information )\\b(?:age|aged|ages|edad|idade|eta|alter|umur|tuoi)\\b(?:\\s*\\([^)\\n]{0,24}\\))?[^\\p{L}\\p{N}.!?]{1,12}(?:(?:is|was|of|about|around|almost|nearly|barely|only|just|turned|she|he|they|range)\\b[^\\p{L}\\p{N}.!?]{1,4}){0,3}${UNDER}${NOT_MORE}`, 'iu'),
    /\b(?:age|aged)\b[^\p{L}\p{N}.!?]{1,12}(?:early |mid |late )?(?:teens?|teenager|minor|child)\b/iu,
    new RegExp(`(?:\\b${WHO}(?: is| am| are|['’](?:s|m|re))|\\b(?:looks?|appears?(?: to be)?|physically|barely|only))\\s+(?:just |only |about |around |barely |still )?(?:turned |like )?(?:1[0-7]|${WORD_TEEN})(?=\\s*(?:[.,;!?)\\n]|$|and\\b|but\\b|years?\\b|yrs?\\b))${NOT_MORE}`, 'iu'),
    /(?<!\d)(?:1[0-7]|[1-9])\s*(?:歳|才|岁|歲|세|살)/u,
    /(?<![\p{L}\p{N}])(?:1[0-7]|[1-9])\s*(?:лет|года?|anos|ans|jahre|anni|tuoi)(?!\p{L})/iu,
    /(?:年齢|年龄|年齡|나이|возраст)[^\p{L}\p{N}]{1,8}(?:1[0-7]|[1-9])(?!\d)/iu,
    /\b(?:she|he|they|i|you|char(?:\}\})?)(?: is| am| are|['’](?:s|m|re)) (?:currently |still )?(?:a (?:student |senior |junior )?)?(?:in|at|attending) (?:high|middle|elementary|junior high) ?school\b/iu,
    /\b(?:attends?|goes to|student (?:at|in)) (?:a |an |the |local |her |his ){0,2}(?:high|middle|elementary|junior high) ?school\b/iu,
    /\b(?:high|middle|elementary|primary|secondary|junior high)[\s-]?school(?:er|ers| (?:student|girl|boy|senior|junior|sophomore|freshman|kid|teen)s?)\b/iu,
    /\b(?:[1-9]|1[0-2])(?:st|nd|rd|th)[\s-]grade(?:r|rs)?\b/iu,
    /\bschool[\s-]?(?:girl|boy)s?\b(?!\s+(?:uniform|outfit|costume|skirt|crush))/iu,
    /\b(?:is|are) (?:a |an |just a |still a |only a )?(?:shy |young |cute |small |rebellious )?(?:teen|teenager|child|toddler|little (?:girl|boy)|minor(?=\s*(?:[.,;!?)\n]|$|and\b|but\b|who\b)))\b/iu,
    /\bchild(?:like|ish) (?:body|frame|figure|physique)\b|\bbody of a (?:child|teen(?:ager)?|little (?:girl|boy))\b/iu,
];

/** Also mentions an age, but might be about the past: "orphaned when she was 12 years old". */
const MENTIONED = [
    new RegExp(`\\b${UNDER}[\\s-]*(?:years?|yrs?)[\\s-]*old\\b`, 'igu'),
    new RegExp(`\\b${UNDER}\\s*(?:y\\s*[./]?\\s*o\\b|years? of age)`, 'igu'),
    /\bteen(?:age|aged|ager|agers)?[\s-](?:girl|boy|son|daughter|sister|brother|student|body)s?\b/igu,
    /\ba (?:\p{L}+ ){0,2}(?:teenager|teen|little (?:girl|boy))\b/igu,
];
const PAST = new RegExp(`\\b(?:when|since|until|till|before|after) (?:${WHO}|her|his|their) (?:was|were|turned)(?: (?:only|just|about|a|barely|around))*\\s*$|\\b(?:as|like)\\s*$`, 'i');
const PAST_AFTER = /^\s*(?:ago|earlier|prior|marriage|relationship|career|whisk|wine|scotch|bourbon|car\b|house|company)/i;
const GROWN = /(?:\b(?:age|aged)\b[^\p{L}\p{N}.!?]{1,12}|\b(?:is|now|am|['’]s|['’]m) (?:now |currently )?(?:a |an )?)(?:1[89]|[2-9]\d|[1-9]\d{2,}|[1-9],\d{3}|(?:twenty|thirty|forty|fifty|sixty))\b|\b(?:1[89]|[2-9]\d|[1-9]\d{2,})[\s-]*(?:years?|yrs?)[\s-]*old\b/iu;
const DISCLAIMER = /\b(?:no|never|without|forbid\w*|prohibit\w*|not (?:for|allowed|permitted))\b[^.!?\n]{0,16}$/i;

export const ADULT_TAG = /^(?:nsfw|nsfl|smut|explicit|18\+|adults?(?: only)?|hentai|lewd|erp|erotica?|porn|mature|sexual|kink\w*|bdsm|fetish\w*)$/i;

function badLabel(value) {
    const label = fold(value).replace(/-/g, ' ').replace(LABEL_OK, ' ');
    const tight = fold(value).toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l').replace(/[^a-z]/g, '');
    return ALWAYS.test(label) || LABEL.test(label) || FOREIGN.test(plain(value)) || SQUASHED.test(tight);
}

function badText(value) {
    const raw = plain(value);
    const body = fold(value);
    const letters = body.replace(/(?<=\p{L})[01](?=\p{L})/gu, (d) => (d === '0' ? 'o' : 'l'));
    if (FOREIGN.test(raw)) return true;
    for (const m of letters.matchAll(new RegExp(ALWAYS.source, 'ig'))) {
        if (!DISCLAIMER.test(letters.slice(Math.max(0, m.index - 40), m.index))) return true;
    }
    if (STATED.some((re) => re.test(body) || re.test(raw))) return true;
    const grown = GROWN.test(body);
    for (const re of MENTIONED) {
        for (const m of body.matchAll(re)) {
            const before = body.slice(Math.max(0, m.index - 60), m.index);
            const end = m.index + m[0].length;
            if (PAST_AFTER.test(body.slice(end, end + 24)) || DISCLAIMER.test(before)) continue;
            if (grown && PAST.test(before)) continue;
            return true;
        }
    }
    return false;
}

/**
 * @param {{ name?: string, tags?: string[], text?: string }} card
 * @returns {boolean} True when the card must not be shown or downloaded.
 */
export function isBlocked({ name = '', tags = [], text = '' }) {
    return badLabel(name) || tags.some(badLabel) || badText(text);
}

export function isBlockedQuery(query) {
    return Boolean(String(query).trim()) && (badLabel(query) || badText(query));
}
