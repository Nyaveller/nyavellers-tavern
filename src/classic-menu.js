/** Full mode: SillyTavern's own menus, in the order and with the icons and names people know from its top bar. */
export const CLASSIC = [
    ['left-nav', 'fa-sliders', 'AI Response Configuration'],
    ['api', 'fa-plug', 'API Connections'],
    ['formatting', 'fa-font', 'AI Response Formatting'],
    ['world-info', 'fa-book-atlas', 'World Info'],
    ['user-settings', 'fa-user-cog', 'User Settings'],
    ['backgrounds', 'fa-panorama', 'Backgrounds'],
    ['extensions', 'fa-cubes', 'Extensions'],
    ['persona', 'fa-face-smile', 'Persona Management'],
    ['right-nav', 'fa-address-card', 'Character Management'],
];
export const classicHtml = () => CLASSIC.map(([id, fa, name]) => `<button type="button" data-classic="${id}"><i class="fa-solid ${fa} fa-fw" aria-hidden="true"></i><span>${name}</span></button>`).join('');

/** A button in the side menu that opens them beside it. */
export function createClassicMenu(ctxApi) {
    const el = document.createElement('div');
    el.className = 've-classic';
    el.innerHTML = `<button type="button" class="velvet-nav-btn" aria-expanded="false" aria-controls="ve-classic-list" title="SillyTavern’s own menus"><i class="fa-solid fa-bars" aria-hidden="true"></i><span class="velvet-nav-label">Menus</span></button>
        <div id="ve-classic-list" class="ve-classic-list" hidden>${classicHtml()}</div>`;
    const button = el.querySelector('.velvet-nav-btn');
    const list = el.querySelector('.ve-classic-list');
    const set = (open) => {
        list.hidden = !open;
        button.setAttribute('aria-expanded', String(open));
        if (open) list.style.top = `${Math.max(12, Math.min(button.getBoundingClientRect().top - 60, innerHeight - list.offsetHeight - 12))}px`;
    };
    button.addEventListener('click', () => set(list.hidden));
    list.addEventListener('click', (e) => {
        const id = e.target.closest('[data-classic]')?.dataset.classic;
        if (!id) return;
        set(false);
        ctxApi.closeDrawers();
        ctxApi.openDrawer(id);
    });
    document.addEventListener('click', (e) => !el.contains(e.target) && set(false));
    el.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || list.hidden) return;
        e.stopPropagation();
        set(false);
        button.focus();
    });
    return el;
}
