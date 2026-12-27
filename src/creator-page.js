/**
 * The creator's page: their bots on the same full-screen stage as your own characters at home.
 * The bots come from creator.js. Cards, previews and adding are Discover's, so they behave the same.
 */
import { tintFromImage } from './ambient.js';
import { icon } from './icons.js';
import { FALLBACK_AVATAR, escapeHtml, formatRelativeTime, showToast, stripHtml } from './utils.js';

const NEW_FOR = 14 * 86400000;
const STRIP = 14;

export function createCreatorPage(ctxApi, discover) {
    const { creator } = ctxApi;
    let cast = [];
    let star = null;
    let shown = '';

    const el = document.createElement('section');
    el.id = 'velvet-creator';
    el.className = 'vv-page';
    el.setAttribute('aria-label', 'From the creator');
    el.innerHTML = `
        <header class="vv-home-bar">
            <div class="vc-brand"><h1></h1><small>From the creator of this look</small></div>
            <a class="vv-btn" data-support target="_blank" rel="noopener noreferrer" aria-label="Support the creator" hidden>${icon('heart')}<span>Support</span></a>
            <button type="button" class="vv-btn" data-do="hide" aria-label="Hide the creator's page">${icon('eyeOff')}<span>Hide</span></button>
        </header>
        <section class="vs-stage vv-tint" aria-label="Newest bots">
            <div class="vs-pics" aria-hidden="true"></div>
            <div class="vs-copy"></div>
            <div class="vs-strip" role="group" aria-label="Choose who is on stage"></div>
        </section>
        <div class="vv-home-body">
            <header class="vc-all"><h2>All bots</h2><span class="vv-count"></span></header>
            <div class="vv-grid vc-grid"></div>
        </div>`;
    const $ = (s) => el.querySelector(s);
    const stage = $('.vs-stage');
    const strip = $('.vs-strip');
    const grid = $('.vc-grid');
    discover.attach(el);

    const isNew = (b) => b.added && Date.now() - b.added < NEW_FOR;
    const find = (key) => cast.find((b) => discover.keyOf(b) === key);
    const calm = () => document.body.classList.contains('velvet-calm') || matchMedia('(prefers-reduced-motion: reduce)').matches;

    function paintPicture(bot, step) {
        const url = discover.picture(bot.big || bot.art);
        if (shown === url) return;
        const moving = Boolean(shown);
        shown = url;
        const pics = $('.vs-pics');
        const old = [...pics.children];
        const pic = document.createElement('div');
        pic.className = 'vs-pic';
        const img = new Image();
        img.alt = '';
        img.addEventListener('error', () => { if (img.src !== FALLBACK_AVATAR) img.src = FALLBACK_AVATAR; });
        img.src = url;
        pic.append(img);
        pics.append(pic);
        stage.style.removeProperty('--ch');
        tintFromImage(stage, img);
        // The small one is there at once; the sharp one takes its place when it has arrived.
        const sharp = new Image();
        sharp.onload = () => { if (img.isConnected) img.src = sharp.src; };
        sharp.src = discover.picture(bot.big || bot.art, true);
        const clear = () => old.forEach((n) => n.remove());
        if (!moving || calm() || !pic.animate) return clear();
        pic.animate([{ opacity: 0, transform: `translateX(${step * 7}%) scale(1.05)` }, { opacity: 1, transform: 'none' }], { duration: 620, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
        return setTimeout(clear, 430);
    }

    function showStar(bot, step = 0) {
        const moving = star && discover.keyOf(star) !== discover.keyOf(bot);
        star = bot;
        stage.dataset.key = discover.keyOf(bot);
        stage.classList.toggle('is-veiled', discover.veiled(bot));
        stage.style.setProperty('--n', String(Math.min(16, Math.max(5, ...bot.name.split(/[\s-]+/).map((w) => w.length)))));
        paintPicture(bot, step);
        const facts = [bot.added ? `Added ${formatRelativeTime(bot.added)}` : '', bot.chats ? `${bot.chats.toLocaleString('en')} ${bot.chats === 1 ? 'chat' : 'chats'}` : ''].filter(Boolean).join(', ');
        const line = stripHtml(bot.tagline || bot.blurb).slice(0, 300);
        const copy = $('.vs-copy');
        copy.innerHTML = `
            ${isNew(bot) || bot.adult ? `<div class="vc-marks">${isNew(bot) ? '<span class="vc-new">New</span>' : ''}${bot.adult ? '<span>18+</span>' : ''}</div>` : ''}
            <h2 class="vs-name">${escapeHtml(bot.name)}</h2>
            ${facts ? `<div class="vs-when">${escapeHtml(facts)}</div>` : ''}
            <div class="vs-line">${line ? `<p>${escapeHtml(line)}</p>` : ''}</div>
            <div class="vs-actions">${discover.addButton(bot, true)}<button type="button" class="vv-btn is-glass is-big" data-do="peek">${icon('userPortrait')}<span>Meet them</span></button></div>`;
        if (moving) {
            copy.classList.remove('is-in');
            void copy.offsetWidth;
        }
        copy.classList.add('is-in');
        strip.querySelectorAll('[data-star]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.star === discover.keyOf(bot))));
        const chosen = strip.querySelector('[aria-pressed="true"]');
        if (chosen) strip.scrollTo({ left: chosen.offsetLeft - strip.clientWidth / 2 + chosen.offsetWidth / 2, behavior: moving ? 'smooth' : 'auto' });
        ctxApi.starChanged();
    }

    function step(by) {
        const reel = cast.slice(0, STRIP);
        const at = reel.findIndex((b) => discover.keyOf(b) === discover.keyOf(star));
        if (reel.length > 1) showStar(reel[(at + by + reel.length) % reel.length], by);
    }

    function render() {
        cast = creator.bots();
        if (!cast.length) {
            star = null;
            shown = '';
            $('.vs-pics').innerHTML = '';
            return;
        }
        $('.vc-brand h1').textContent = creator.maker();
        const support = $('[data-support]');
        support.hidden = !creator.support();
        if (creator.support()) support.href = creator.support();
        else support.removeAttribute('href');
        strip.innerHTML = cast.slice(0, STRIP).map((b) => `
            <button type="button" class="vs-face vv-tint${discover.veiled(b) ? ' is-veiled' : ''}" data-star="${escapeHtml(discover.keyOf(b))}" aria-label="${escapeHtml(b.name)}" title="${escapeHtml(b.name)}"><img src="${escapeHtml(discover.picture(b.art))}" alt="" /></button>`).join('');
        strip.hidden = cast.length < 2;
        discover.hydrate(strip);
        $('.vv-count').textContent = `${cast.length} ${cast.length === 1 ? 'bot' : 'bots'}`;
        $('.vv-home-body').hidden = cast.length < 2;
        grid.innerHTML = cast.map((b, i) => discover.cardHtml(b, { lead: cast.length > 6 && i % 9 === 0, mark: isNew(b) ? 'New' : '', sharp: true })).join('');
        discover.hydrate(grid);
        showStar((star && find(discover.keyOf(star))) || cast[0]);
    }

    el.addEventListener('click', (e) => {
        const act = e.target.closest('[data-do]')?.dataset.do;
        if (act === 'hide') {
            ctxApi.setSetting('creatorShow', false);
            showToast('Hidden. You can turn it back on in Settings', 'info');
            return undefined;
        }
        const face = e.target.closest('[data-star]');
        if (face) {
            const next = find(face.dataset.star);
            if (next === star) return discover.preview(star);
            return showStar(next, cast.indexOf(next) > cast.indexOf(star) ? 1 : -1);
        }
        const tag = e.target.closest('[data-tag]');
        if (tag) return discover.showTag(tag.dataset.tag);
        const bot = find(e.target.closest('[data-key]')?.dataset.key);
        if (!bot) return undefined;
        if (e.target.closest('[data-add]')) return discover.press(bot);
        return act === 'peek' || e.target.closest('.vv-card-hit') ? discover.preview(bot) : undefined;
    });
    strip.addEventListener('keydown', (e) => {
        if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        step(e.key === 'ArrowRight' ? 1 : -1);
        strip.querySelector('[aria-pressed="true"]')?.focus();
    });
    let touch = null;
    stage.addEventListener('touchstart', (e) => {
        touch = e.touches.length === 1 && !e.target.closest('.vs-strip') ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    }, { passive: true });
    stage.addEventListener('touchend', (e) => {
        if (!touch) return;
        const dx = e.changedTouches[0].clientX - touch.x;
        const dy = e.changedTouches[0].clientY - touch.y;
        touch = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.6) step(dx < 0 ? 1 : -1);
    }, { passive: true });
    el.addEventListener('scroll', () => el.classList.toggle('is-scrolled', el.scrollTop > 24), { passive: true });

    creator.onChange(() => {
        if (ctxApi.getView() !== 'creator') return;
        if (creator.bots().length) render();
        else ctxApi.setView('discover', { push: false });
    });

    return {
        element: el,
        refresh: render,
        /** Someone to light the room with, in the shape the library uses. */
        star: () => (star ? { type: 'online', key: discover.keyOf(star), name: star.name, art: discover.picture(star.art), tags: star.tags, raw: {} } : null),
    };
}
