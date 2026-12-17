const pt = new URLSearchParams(location.search).get('lang') === 'pt' || !location.search.includes('lang') && navigator.language.startsWith('pt');
let language = 'en', kind = 'tablet';
const frame = document.querySelector('iframe'), button = document.querySelector('.lang');
const show = () => { frame.src = `app/index.html?kind=${kind}&lang=${language}`; };
function speak(to) {
  language = to; document.documentElement.lang = to; button.textContent = to === 'pt' ? 'EN' : 'PT';
  for (const e of document.querySelectorAll('[data-pt]')) { e.dataset.en ??= e.textContent; e.textContent = e.dataset[to]; }
}
button.onclick = () => { speak(language === 'pt' ? 'en' : 'pt'); show(); };
if (pt) speak('pt');
for (const b of document.querySelectorAll('[data-kind]')) b.onclick = () => { kind = b.dataset.kind; document.querySelectorAll('[data-kind]').forEach(o => o.setAttribute('aria-checked', o === b)); show(); };
new IntersectionObserver((seen, watch) => { if (seen[0].isIntersecting) { show(); watch.disconnect(); } }, { rootMargin: '300px' }).observe(frame);
const ways = { 'Debian, Ubuntu, Mint': 'sudo apt install ./tuxvolt_*_all.deb', 'Fedora, Nobara': 'sudo dnf install ./tuxvolt-*.noarch.rpm', 'Bazzite, Silverblue': 'sudo rpm-ostree install ./tuxvolt-*.noarch.rpm', openSUSE: 'sudo zypper install --allow-unsigned-rpm ./tuxvolt-*.noarch.rpm', 'Arch, CachyOS': 'makepkg -si' };
const tabs = document.querySelector('.tabs'), code = document.querySelector('code');
for (const [name, way] of Object.entries(ways)) { const b = document.createElement('button'); b.role = 'tab'; b.textContent = name; b.onclick = () => { code.textContent = way; for (const o of tabs.children) o.setAttribute('aria-selected', o === b); }; tabs.append(b); }
tabs.firstChild.click();
document.querySelector('.cmd button').onclick = async e => { await navigator.clipboard.writeText(code.textContent); const b = e.currentTarget, was = b.textContent; b.textContent = '✓'; setTimeout(() => { b.textContent = was; }, 1400); };
