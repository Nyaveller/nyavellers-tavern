/**
 * Tells people when a newer version is out, shows what changed and installs it when they ask.
 * It reads one public file, this project's CHANGELOG.md on GitHub, at most once a day. Nothing is sent, and nothing installs by itself.
 * A new version is announced once CHANGELOG.md starts with a higher "## 1.2.3" than the installed manifest.json.
 */
import { NAME } from './brand.js';
import { changelogUrl, compareVersions, readChangelog } from './changelog.js';
import { icon } from './icons.js';
import { escapeHtml } from './utils.js';

const DAY = 24 * 60 * 60 * 1000;
const RETRY = 60 * 60 * 1000;

export function createUpdates(ctxApi) {
    const strips = [];
    let manifest = null;
    let triedAt = 0;
    let checking = false;
    let failed = false;
    /** '' until someone asks for the update, then 'working', 'ready' or 'error'. */
    let step = '';
    let problem = '';
    let dialog = null;

    const settings = () => ctxApi.getSettings();
    const save = () => ctxApi.getContext()?.saveSettingsDebounced?.();
    const on = () => settings().enabled && settings().updateNews;
    const readManifest = async () => (await fetch(new URL('../manifest.json', import.meta.url), { cache: 'no-store' })).json();

    function found() {
        const f = settings().updateFound;
        return manifest && f && Array.isArray(f.notes) && compareVersions(f.version, manifest.version) > 0 ? f : null;
    }

    async function load({ force = false } = {}) {
        if (checking || (!force && !on())) return paint();
        checking = true;
        failed = false;
        try {
            // Read once: this is the version that is running, also after a newer one was put in place.
            manifest ||= await readManifest();
            const now = Date.now();
            const last = Number(settings().updateChecked) || 0;
            const due = (now - last >= DAY || last > now) && now - triedAt >= RETRY;
            const url = changelogUrl(manifest.homePage);
            if (url && (force || due)) {
                triedAt = now;
                paint();
                const res = await fetch(url, { cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const news = readChangelog(await res.text(), manifest.version);
                if (news) settings().updateFound = news;
                else delete settings().updateFound;
                settings().updateChecked = now;
                save();
            }
        } catch (err) {
            failed = true;
            console.debug('[Nyaveller’s Tavern] Could not look for a new version:', err.message);
        }
        checking = false;
        return paint();
    }

    async function install() {
        const target = found();
        if (!target || step === 'working') return;
        step = 'working';
        paint();
        try {
            const folder = decodeURIComponent(new URL('..', import.meta.url).pathname.split('/').filter(Boolean).pop());
            const { extensionTypes } = await import('../../../../extensions.js');
            const res = await fetch('/api/extensions/update', {
                method: 'POST',
                headers: ctxApi.getContext().getRequestHeaders(),
                body: JSON.stringify({ extensionName: folder, global: extensionTypes[`third-party/${folder}`] === 'global' }),
            });
            if (res.status === 403) throw new Error('Only the person who runs this SillyTavern can update it, because it was installed for everyone.');
            if (!res.ok || compareVersions((await readManifest()).version, target.version) < 0) throw new Error('');
            step = 'ready';
        } catch (err) {
            step = 'error';
            problem = err.message && /^Only the person/.test(err.message) ? err.message
                : 'The update did not go through, and your current version still works. Try again, or open Extensions, Manage extensions and update it there.';
            console.warn('[Nyaveller’s Tavern] Update failed:', err);
        }
        paint();
    }

    /** Put away until there is an even newer one. It can still be found in Settings. */
    function dismiss() {
        const f = found();
        if (!f) return;
        settings().updateSkipped = f.version;
        save();
        paint();
    }

    function paintDialog() {
        const f = found();
        if (!dialog || !f) return;
        const label = { working: 'Updating…', ready: 'Reload to finish', error: 'Try again' }[step] || 'Update now';
        const status = { working: 'This takes a few seconds.', ready: 'The new version is in place. Reload the page to start using it.', error: problem }[step] || 'Your characters, chats and settings stay as they are.';
        dialog.querySelector('.vu-status').textContent = status;
        const go = dialog.querySelector('[data-update="go"]');
        go.querySelector('span').textContent = label;
        go.disabled = step === 'working';
    }

    function openDialog() {
        const f = found();
        if (!f) return;
        ctxApi.openModal({
            className: 'velvet-modal vu-dialog',
            html: `
                <div class="velvet-modal-header"><h2 class="velvet-modal-title">What’s new in ${escapeHtml(f.version)}</h2>
                    <button type="button" class="velvet-modal-close" data-update="close" aria-label="Close">${icon('close')}</button></div>
                <div class="velvet-modal-body">
                    ${f.notes.length ? `<ul class="vu-notes">${f.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>` : ''}
                    <p class="vu-status" role="status"></p>
                </div>
                <div class="velvet-modal-footer">
                    <a class="vv-btn" href="${escapeHtml(manifest.homePage)}" target="_blank" rel="noopener noreferrer"><span>See it on GitHub</span></a>
                    <button type="button" class="vv-btn is-primary" data-update="go"><span></span></button>
                </div>`,
            onMount: (root, close) => {
                dialog = root;
                paintDialog();
                root.addEventListener('click', (e) => {
                    const act = e.target.closest('[data-update]')?.dataset.update;
                    if (act === 'close') close();
                    else if (act === 'go' && step === 'ready') location.reload();
                    else if (act === 'go') install();
                });
            },
            onClose: () => { dialog = null; },
        });
    }

    function paintRow() {
        const row = document.querySelector('[data-row="updateVersion"]');
        if (!row || !manifest) return;
        const f = found();
        row.querySelector('.vv-row-label').textContent = `Version ${manifest.version}`;
        row.querySelector('small').textContent = checking ? 'Looking for a newer one…' : step === 'ready' ? 'Updated. Reload the page to finish'
            : f ? `Version ${f.version} is available` : failed ? 'Could not reach GitHub. Try again later'
                : settings().updateChecked ? 'This is the newest version' : 'Not checked yet';
        const btn = row.querySelector('button');
        btn.textContent = f ? 'See what’s new' : 'Check now';
        btn.disabled = checking;
    }

    function paint() {
        const f = found();
        const show = Boolean(f && on() && (settings().updateSkipped !== f.version || step === 'ready'));
        for (const strip of strips) {
            strip.hidden = !show;
            const first = f?.notes[0];
            strip.innerHTML = !show ? '' : `
                <span class="vc-news-art vu-mark" aria-hidden="true">${icon('velvetMark')}</span>
                <div class="vc-news-text"><small>${step === 'ready' ? 'Reload the page to finish' : 'Update available'}</small>
                    <strong>${NAME} ${escapeHtml(f.version)}</strong>${first ? `<p>${escapeHtml(first)}</p>` : ''}</div>
                <button type="button" class="vv-btn" data-update="${step === 'ready' ? 'reload' : 'open'}"><span>${step === 'ready' ? 'Reload' : 'See what’s new'}</span></button>
                <button type="button" class="velvet-icon-btn vc-news-close" data-update="dismiss" aria-label="Hide this update">${icon('close')}</button>`;
        }
        document.querySelectorAll('#velvet-rail [data-view="settings"], #velvet-bottom-nav [data-view="settings"]').forEach((b) => {
            b.classList.toggle('has-news', show);
            if (show) b.setAttribute('aria-description', 'Update available');
            else b.removeAttribute('aria-description');
        });
        paintRow();
        paintDialog();
    }

    function mountStrip(parent, before = parent.firstChild) {
        const strip = document.createElement('aside');
        strip.className = 'vc-news vu-news';
        strip.setAttribute('aria-label', 'Update available');
        strip.hidden = true;
        parent.insertBefore(strip, before);
        strip.addEventListener('click', (e) => {
            const act = e.target.closest('[data-update]')?.dataset.update;
            if (act === 'open') openDialog();
            if (act === 'reload') location.reload();
            if (act === 'dismiss') {
                step = step === 'ready' ? '' : step;
                dismiss();
            }
        });
        strips.push(strip);
    }

    function mountSettings(page) {
        mountStrip(page.querySelector('.vv-settings'), page.querySelector('.vv-pagehead').nextSibling);
        page.querySelector('[data-row="updateVersion"] button').addEventListener('click', () => (found() ? openDialog() : load({ force: true })));
    }

    return { load, mountStrip, mountSettings };
}
