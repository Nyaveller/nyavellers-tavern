/** Reading versions and notes out of CHANGELOG.md, for updates.js. */
const MAX_NOTES = 20;

/** Above 0 when a is newer than b. */
export function compareVersions(a, b) {
    const [x, y] = [a, b].map((v) => String(v || '').split('.').map((n) => parseInt(n, 10) || 0));
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    return 0;
}

/** The newest version in the changelog and every note since `installed`, or null when there is nothing newer. */
export function readChangelog(text, installed) {
    let version = '';
    let reading = false;
    const notes = [];
    for (const line of String(text || '').slice(0, 100000).split(/\r?\n/)) {
        const heading = /^##\s+v?(\d+\.\d+\.\d+)\s*$/.exec(line);
        if (heading) {
            reading = compareVersions(heading[1], installed) > 0;
            if (reading && (!version || compareVersions(heading[1], version) > 0)) version = heading[1];
        } else if (reading && /^[-*]\s+\S/.test(line) && notes.length < MAX_NOTES) {
            notes.push(line.replace(/^[-*]\s+/, '').replace(/[`*]/g, '').trim().slice(0, 300));
        }
    }
    return version ? { version, notes } : null;
}

/** https://github.com/someone/project becomes the address of its changelog. */
export function changelogUrl(repository) {
    const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(repository || '');
    return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/HEAD/CHANGELOG.md` : '';
}
