// What floats over the hologram, and what goes between it and the program.
import { PRODUCTS, share, Scene } from './scene.js';
import { BACKDROPS } from './backdrops.js';
import { hands } from './hands.js';
import { PALETTES, color, css, forMaker, heatOf, listOf, pick, recount } from './palette.js';

const $ = (q, from = document) => from.querySelector(q), body = document.body;
const el = (tag, set = {}, ...children) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(set)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && k !== 'style' ? e[k] = v : e.setAttribute(k, v); e.append(...children.filter(c => c != null && c !== false)); return e; };
let send = () => {}, hello, config = {}, now, texts = {}, view = 'machine', part = null, refresh = null, keep = {}, digits;
const _ = (key, ...fill) => fill.reduce((t, f) => t.replace('{}', f), texts[key] ?? key);
const num = (v, d = 0) => (digits[d] ??= new Intl.NumberFormat(hello.language.replace('_', '-'), { minimumFractionDigits: d, maximumFractionDigits: d })).format(v);
const size = (b, d) => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (Math.abs(b) >= 1000 && i < 4) { b /= 1024; i++; } return `${num(b, d ?? (b >= 100 || i < 2 ? 0 : 1))} ${u[i]}`; };
const disk = b => b >= 1e12 ? `${num(b / 1e12, Math.round(b / 1e11) % 10 ? 1 : 0)} TB` : `${num(b / 1e9)} GB`;
const warm = t => t == null ? '' : config.fahrenheit ? `${num(t * 9 / 5 + 32)} °F` : `${num(t)} °C`;

const scene = new Scene($('#scene')), bridge = window.webkit?.messageHandlers?.tuxvolt;
/** What is known of the real machine, whatever drawing was chosen for it. */
const maker = () => PRODUCTS[hello.machine.product];
const FORMS = ['tablet', 'laptop', 'desktop', 'tower', 'mini', 'allinone', 'handheld'], form = () => FORMS.includes(config.form) ? config.form : hello.machine.kind;

// ---- numbers that glide, and get wider as they grow ------------------------

const gliding = new Map(); let redrawn = false; // the count from zero is for who arrives: a page drawn again already shows its number
function glide(node, value, unit, share = value / 100, d = 0) {
  if (!gliding.has(node)) { const t = document.createTextNode(''), u = el('small'); node.replaceChildren(t, u); gliding.set(node, { t, u, v: redrawn ? value : 0, s: redrawn ? Math.min(1, Math.max(0, share)) : 0, goal: 0, share: 0 }); }
  Object.assign(gliding.get(node), { goal: value, share: Math.min(1, Math.max(0, share)), d }); const g = gliding.get(node); if (g.u.textContent !== unit) g.u.textContent = unit;
}
function glideAll(dt) {
  const k = config.motion === false ? 1 : 1 - Math.exp(-dt * 4.5);
  for (const [node, g] of gliding) {
    if (!node.isConnected) { gliding.delete(node); continue; }
    g.v += (g.goal - g.v) * k; g.s += (g.share - g.s) * k;
    const words = num(Math.abs(g.goal - g.v) < .05 ? g.goal : g.v, g.d);
    if (g.t.data !== words) g.t.data = words;
    const w = 640, s = 92; // every number alike: how much is shown by the bar, not by the thickness of the figure
    if (g.w !== w || g.x !== s) { g.w = w; g.x = s; node.style.fontWeight = w; node.style.fontStretch = s + '%'; }
  }
}

// ---- the labels around the machine -----------------------------------------

let fastest = 6000;  // the bar of the fans is full at the fastest they were seen
let padState = null; const started = performance.now(), tags = new Map(), lines = $('#lines'), NS = 'http://www.w3.org/2000/svg';
function wanted() {
  const gpu = now.graphics[0] && 'gpu.' + now.graphics[0].card, disk = now.disks[0] && 'disk.' + now.disks[0].name, net = now.network[0] && 'net.' + now.network[0].name, fans = now.fans.length && 'fans', power = now.battery ? 'battery' : net;
  if (scene.product?.quiet) return { left: [now.disks.map(d => 'disk.' + d.name).find(id => id.startsWith('disk.mmc')), 'cpu', disk, 'memory', 'system'].filter(Boolean), right: [fans, gpu, 'screen', legion() && 'pad', power].filter(Boolean) };
  const [left, right] = (['desktop', 'tower', 'allinone'].includes(form()) ? [['cpu', net, disk], ['memory', fans, gpu]] : [['cpu', 'memory', power], [gpu, fans, disk]]).map(side => side.filter(Boolean)); // on the side where the part is, so that the lines do not cross
  return { left, right };
}
/** What kind of disk it is, in the words printed on its box. */
const driveName = d => d.name?.startsWith('mmcblk') ? _('sd_card') : d.kind === 'nvme' ? `SSD ${d === now.disks[0] && maker()?.drive || 'M.2'} NVMe` : { hdd: 'HDD', ssd: 'SSD SATA', usb: 'USB', flash: 'Flash' }[d.kind] || _('disk');
/** How fast it charges, as a phone says it: by how much of the whole battery an hour would give. Near the end every battery slows down. */
function speed(b) {
  if (!b || b.state !== 'charging' || !(b.watts > .5) || !b.capacity) return null;
  const rate = b.watts / b.capacity; return rate < .2 ? b.level >= 80 ? 'speed_end' : 'speed_slow' : rate < .5 ? 'speed_normal' : rate < 1 ? 'speed_fast' : 'speed_ultra';
}
function tell(id) {
  const [kind, ...rest] = id.split('.'), name = rest.join('.');
  if (kind === 'screen') { const c = hello.controls.find(c => c.id === 'screen'), rate = hello.controls.flatMap(c => c.kind === 'items' ? c.value : []).find(i => i.key === 'refresh')?.value; return { title: _('screen'), model: maker()?.panel, n: c ? Math.round(100 * c.value / c.top) : 0, unit: '%', sub: ['', [rate && `${rate} Hz`, _('screen_light')].filter(Boolean).join('  ')] }; }
  if (kind === 'pad') { const p = padState, side = n => padSide(p, n), charge = n => side(n) === 'pad_off' ? '—' : `${num(n ? p.right : p.left)}%`; return p ? { title: _('controller'), model: _('battery'), words: `${charge(0)} ${charge(1)}`, bold: true, share: Math.min(p.left, p.right) / 100, sub: ['', `${_(side(0))}  |  ${_(side(1))}`] } : { title: _('controller'), model: _('battery'), words: '…', share: 0, sub: ['', ''] }; }
  if (kind === 'system') { const up = Math.round(hello.system.up + (performance.now() - started) / 1000), d = Math.floor(up / 86400), h = Math.floor(up % 86400 / 3600), m = Math.floor(up % 3600 / 60); return { title: _('system'), model: hello.system.kernel, words: hello.system.system || 'Linux', share: 0, sub: ['', `${_('running_for')} ${d ? d + ' d ' : ''}${h} h ${m} min`] }; }
  if (kind === 'cpu') return { title: _('processor'), model: hello.cpu.name, n: now.cpu.load, unit: '%', sub: [warm(now.cpu.temperature), now.cpu.clock && `${num(now.cpu.clock, 2)} GHz`], heat: now.cpu.temperature };
  if (kind === 'memory') return { title: _('ram'), model: maker()?.ram, n: now.memory.load, unit: '%', sub: ['', `${size(now.memory.used)} / ${size(now.memory.total, 0)}`] };
  if (kind === 'gpu') { const g = now.graphics.find(g => g.card === name); if (!g) return null; return g.load == null ? { title: _('graphics'), model: g.name, words: _(g.state === 'awake' ? 'no_reading' : g.state), share: 0, sub: ['', ''] } : { title: _('graphics'), model: g.name, n: g.load, unit: '%', sub: [warm(g.temperature), g.watts && `${num(g.watts)} W`], heat: g.temperature }; }
  if (kind === 'disk') { const d = now.disks.find(d => d.name === name); if (!d) return null; return { title: driveName(d), model: d.model, n: d.load, unit: '%', sub: [warm(d.temperature), `${size(d.read + d.write)}/s`], heat: d.temperature }; }
  if (kind === 'fans') { const top = Math.max(...now.fans.map(f => f[1])); return { title: _(now.fans.length > 1 ? 'fans' : 'fan'), n: top, unit: 'rpm', share: top / (fastest = Math.max(fastest, top)), sub: ['', now.fans.length > 1 ? now.fans.slice(0, 3).map(f => num(f[1])).join('  ') : ''] }; }
  if (kind === 'battery') { const b = now.battery; if (!b) return null; return { title: _('battery'), n: b.level, unit: '%', sub: ['', [b.watts > .5 && `${num(b.watts, 1)} W`, _(speed(b) && speed(b) !== 'speed_end' ? speed(b) : { discharging: 'on_battery', charging: 'charging', full: 'full' }[b.state] || 'plugged')].filter(Boolean).join('  ')] }; }
  const n = now.network.find(n => n.name === name); if (!n) return null;
  const amount = size(n.received).split(' '); return { title: `${_(n.kind)}  ${n.name}`, n: parseFloat((n.received / 1024 ** ['B', 'KB', 'MB', 'GB'].indexOf(amount[1])).toFixed(1)), d: 1, unit: amount[1] + '/s', share: Math.min(1, Math.log10(1 + n.received / 1e4) / 4), sub: ['', `↑ ${size(n.sent)}/s`] };
}
function place() {
  const { left, right } = wanted(), ids = [...left, ...right];
  for (const [id, t] of tags) if (!ids.includes(id)) { t.node.remove(); t.line.remove(); t.dot.remove(); tags.delete(id); }
  const tall = innerHeight, side = $('#dock').offsetWidth || 0, narrow = innerWidth <= 760 || innerWidth / tall <= 1, edge = Math.max(18, Math.min(44, innerWidth * .03)), start = edge + side;  // the side bar holds the left
  [left, right].forEach((side, r) => side.forEach((id, n) => {
    let t = tags.get(id);
    if (!t) {
      const node = el('button', { className: 'tag', onclick: () => id === 'pad' ? toPad('test') : id === 'screen' || id === 'system' ? go(id === 'screen' ? 'lights' : 'computer') : go('part', id), onpointerenter: () => node.classList.add('lit'), onpointerleave: () => node.classList.remove('lit') }, el('b'), el('span', { className: 'n' }), el('span', { className: 's' }, el('em'), ' ', el('span')), el('u'));
      const line = document.createElementNS(NS, 'path'), dot = document.createElementNS(NS, 'circle'); dot.setAttribute('r', 2.6); lines.append(line, dot); $('#tags').append(node);
      tags.set(id, t = { node, line, dot, on: 0 }); setTimeout(() => node.classList.add('in'), config.motion === false ? 0 : 900 + (r * 3 + n) * 190);
    }
    t.right = !!r; t.node.classList.toggle('right', !!r);
    const s = t.node.style;
    if (narrow) { s.left = `${start + n * (innerWidth - start - edge) / 3}px`; s.right = 'auto'; s.top = r ? 'auto' : '96px'; s.bottom = r ? '172px' : 'auto'; }
    else { const many = side.length > 4, top = many ? Math.max(104, tall * .13) : tall * .17 + 24, room = tall - top - (many ? 150 : 178); s.top = `${top + (side.length > 1 ? n * room / (side.length - 1) * (many ? 1 : .86) : 0)}px`; s.bottom = 'auto'; s[r ? 'right' : 'left'] = `${r ? edge : start}px`; s[r ? 'left' : 'right'] = 'auto'; }
  }));
}
function tagAll() {
  place();
  for (const [id, t] of tags) {
    const says = tell(id); if (!says) continue;
    const [title, n, sub, bar] = t.node.children, share = says.share ?? says.n / 100;
    if (title.textContent !== says.title) title.textContent = says.title; if ((title.dataset.model || '') !== (says.model || '')) title.dataset.model = says.model || '';
    if (says.words) { gliding.delete(n); if (says.bold) n.replaceChildren(...says.words.split(/(%)/).filter(Boolean).map(w => w === '%' ? el('small', { textContent: '%' }) : document.createTextNode(w))); else n.textContent = says.words; n.style.fontWeight = says.bold ? 640 : 350; n.style.fontStretch = says.bold ? '92%' : '80%'; } else glide(n, says.n, says.unit, share, says.d);
    sub.children[0].textContent = says.sub[0] || ''; sub.children[1].textContent = says.sub[1] || ''; sub.children[0].style.color = says.heat > 62 ? css(heatOf(says.heat)) : '';
    bar.style.setProperty('--v', Math.max(.02, share)); t.node.setAttribute('aria-label', `${says.title}: ${says.words || num(says.n) + says.unit}`);
  }
}
/** Inside a part, each thing says what it is. */
const notes = $('#notes');
function point() {
  const list = view === 'part' || view === 'bios' ? scene.labels() : []; while (notes.childElementCount > list.length) notes.lastChild.remove(); while (notes.childElementCount < list.length) notes.append(el('div', {}, el('span')));
  const edge = list.length && panel.getBoundingClientRect().left, side = list.length && $('#dock').offsetWidth;
  list.forEach(([words, x, y, up, main], n) => { const node = notes.children[n], text = words === '@ssd' ? driveName(now.disks.find(d => 'disk.' + d.name === part) || {}) : words[0] === '#' ? (r => r ? `${part === 'memory' ? _(r.words) : _('ram')}  ${size(r.size)}` : '')(scene.ram?.[words[1]]) : _(words); if (node.firstChild.textContent !== text) node.firstChild.textContent = text;
    node.className = (main ? 'main' : '') + (up < 0 ? ' under' : ''); node.style.setProperty('--h', Math.abs(up) + 'px'); node.style.transform = `translate(${x}px,${y}px)`; node.style.opacity = x > side + 30 && x < edge - 10 && y > 70 && y < innerHeight - 20 ? 1 : 0; });
}
/** A line from each label to the place of its part in the machine, at every frame. */
function connect() {
  point();
  if (view !== 'machine') return;
  for (const [id, t] of tags) {
    const p = scene.where(id); if (!p || !t.node.classList.contains('in')) { t.line.setAttribute('d', ''); continue; }
    t.on = Math.min(1, t.on + .035);
    const r = t.node.getBoundingClientRect(), y = r.top + 11, x = t.right ? r.left + r.width - t.node.children[0].offsetWidth - 10 : r.left + t.node.children[0].offsetWidth + 10;
    const way = t.right ? -1 : 1, drop = Math.abs(p[1] - y), bend = p[0] - way * Math.min(drop, Math.max(0, Math.abs(p[0] - x) - 16)), far = Math.abs(bend - x) + Math.hypot(p[0] - bend, p[1] - y);
    if ((p[0] - x) * way < 20) { t.line.setAttribute('d', ''); t.dot.setAttribute('cx', -9); continue; }
    t.line.setAttribute('d', `M${x} ${y}H${bend}L${p[0]} ${p[1]}`); t.line.style.strokeDasharray = `${far * t.on} ${far}`; t.line.style.opacity = t.node.classList.contains('lit') ? 1 : ''; t.dot.setAttribute('cx', t.on < 1 ? -9 : p[0]); t.dot.setAttribute('cy', p[1]);
  }
}

// ---- charts ----------------------------------------------------------------

const history = {}, KEEP = 240;
const remember = (key, value) => { if (value != null) { const h = history[key] ??= []; h.push(value); if (h.length > KEEP) h.shift(); } };
let beat = performance.now();
/** It flows instead of jumping: between two readings the whole line slides. Its color is how high it goes. */
function chart(node, keys, top, unit) {
  const ratio = Math.min(devicePixelRatio || 1, 2), w = node.clientWidth, h = node.clientHeight; if (!w) return;
  if (node.width !== Math.round(w * ratio)) { node.width = w * ratio; node.height = h * ratio; }
  const g = node.getContext('2d'), shown = 120, pass = config.motion === false ? 1 : Math.min(1, (performance.now() - beat) / (config.every * 1000)), step = w / (shown - 2);
  g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, w, h);
  const rows = keys.map(k => (history[k] || []).slice(-shown)), high = top || Math.max(1, ...rows.flat()) * 1.2; keep.top = keep.top ? keep.top + (high - keep.top) * .08 : high;
  g.lineWidth = 1; g.strokeStyle = 'rgb(255 255 255 / .07)'; g.beginPath(); for (const y of [.25, .5, .75]) { g.moveTo(0, Math.round(h * y) + .5); g.lineTo(w, Math.round(h * y) + .5); } g.stroke();
  rows.forEach((row, n) => {
    if (row.length < 2) return;
    const pts = row.map((v, i) => [w - (row.length - 1 - i) * step + step * (1 - pass), h - 3 - (h - 12) * Math.min(1, v / keep.top)]);
    const line = new Path2D(); line.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], m = (a[0] + b[0]) / 2; line.bezierCurveTo(m, a[1], m, b[1], ...b); }
    const tint = g.createLinearGradient(0, h, 0, 0); for (let i = 0; i <= 5; i++) tint.addColorStop(i / 5, n ? `rgb(241 238 251 / ${.5})` : css(.34 + i * .125));
    const area = new Path2D(line); area.lineTo(pts.at(-1)[0], h); area.lineTo(pts[0][0], h); area.closePath();
    g.globalAlpha = n ? .05 : .22; g.fillStyle = tint; g.fill(area); g.globalAlpha = 1; g.strokeStyle = tint; g.lineJoin = 'round';
    if (!n) { g.lineWidth = 7; g.globalAlpha = .16; g.stroke(line); g.globalAlpha = 1; } g.lineWidth = n ? 1.4 : 2.4; g.stroke(line);
    const last = pts.at(-1), x = Math.min(w - 5, last[0]); if (!n) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, last[1], 3.4, 0, 7); g.fill(); }
  });
  g.fillStyle = 'rgb(167 159 196)'; g.font = '500 12px Saira'; g.fillText(unit(keep.top), 0, 12); g.fillText(_('minutes', num(shown * config.every / 60)), 0, h - 6);
}

// ---- pages -----------------------------------------------------------------

const panel = $('#panel');
const facts = list => { const dl = el('dl', { className: 'facts' }); return Object.assign(dl, { fill(rows) { const have = rows.filter(r => r[1]); if (dl.childElementCount !== have.length) dl.replaceChildren(...have.map(() => el('div', {}, el('dt'), el('dd')))); have.forEach(([k, v], n) => { const [a, b] = dl.children[n].children; if (a.textContent !== k) a.textContent = k; if (b.textContent !== v) { b.textContent = v; b.title = v; } }); } }); };
const order = () => [...tags.keys(), ...now.network.slice(0, 2).map(n => 'net.' + n.name), ...now.disks.slice(1, 4).map(d => 'disk.' + d.name), ...now.graphics.slice(1).map(g => 'gpu.' + g.card)].filter((v, n, a) => a.indexOf(v) === n);

function partPage(id) {
  const [kind, ...rest] = id.split('.'), name = rest.join('.'), n = el('span', { className: 'n' }), side = el('div', {}, el('b'), el('span')), line = el('canvas', { className: 'chart' }), dl = facts(), title = el('h2'), what = el('p'), turn = el('div', { className: 'turn' }, el('button', { textContent: '‹', ariaLabel: _('previous'), onclick: () => jump(-1) }), el('button', { textContent: '›', ariaLabel: _('next'), onclick: () => jump(1) }));
  const jump = by => { const all = order(); go('part', all[(all.indexOf(id) + by + all.length) % all.length]); };
  title.textContent = tell(id)?.title ?? '';
  const grid = kind === 'cpu' && el('div', { className: 'threads' }, ...now.cpu.threads.map((v, i) => el('i', {}, el('span', { textContent: hello.cpu.efficient.includes(i) ? `${i} E` : i }))));
  const hero = card(el('div', { className: 'big' }, n, side), line, grid), sheet = card(dl);
  panel.replaceChildren(turn, title, what, hero, sheet);
  keep = {}; what.textContent = ((kind === 'cpu' ? hello.cpu.full || hello.cpu.name : tell(id)?.model) || '').replace(/\((R|TM)\)/g, '');
  const split = kind === 'memory' && el('div', { className: 'split' }, el('div', { className: 'bar4' }, ...[1, 2, 3, 4].map(() => el('i'))), el('ul', {}, ...[1, 2, 3, 4].map(() => el('li', {}, el('i'), el('span'), el('b')))));
  if (split) hero.after(card(split));
  const plate = hello.profile?.find(one => one[2] === id)?.[1], about = plate && facts(); 
  const series = { cpu: ['cpu'], memory: ['memory'], battery: ['battery'], fans: now.fans.slice(0, 2).map((f, i) => 'fan.' + i) }[kind] || (kind === 'net' ? [`${id}.received`, `${id}.sent`] : [id]);
  const top = ['net', 'battery', 'fans'].includes(kind) ? null : 100, unit = { net: v => `${size(v)}/s`, battery: v => `${num(v)} W`, fans: v => `${num(v)} rpm` }[kind] || (v => `${num(v)}%`);
  const pieces = kind === 'disk' && el('div', { className: 'pieces' }); const parted = pieces && card(pieces); if (parted) { parted.hidden = true; hero.after(parted); }
  let drawn = '';
  const divide = () => {
    const found = hello.profile?.find(one => one[2] === id)?.[3], same = JSON.stringify(found); if (!found?.parts.length || same === drawn) return; drawn = same; parted.hidden = false; const all = found.parts.reduce((t, p) => t + p.size, 0);
    pieces.replaceChildren(el('h4', { textContent: `${_('partitions')}  ${found.table}` }), el('div', { className: 'bar4' }, ...found.parts.map(p => { const i = el('i', {}, el('u')); i.style.flex = Math.max(.02, p.size / all); i.firstChild.style.width = `${p.room ? 100 * p.used / p.room : 0}%`; return i; })),
      ...found.parts.map(p => { const full = p.room ? p.used / p.room : 0, one = el('div', { className: 'piece' + (full > .9 ? ' full' : '') }, el('b', { textContent: p.label || p.name }), el('span', { textContent: p.room ? `${size(p.used)} / ${size(p.room)}  ${num(100 * full)}%` : size(p.size) }), el('small', { textContent: [p.name, p.system, p.where].filter(Boolean).join('  ·  ') })); return one; }));
  };
  const days = Object.entries(hello.battery_days || {}), past = kind === 'battery' && days.length > 1 && block(_('battery_history'), null, el('p', { textContent: _('battery_history_text', days[0][0].split('-').reverse().join('/'), num(days[0][1][0], 1), num(days[days.length - 1][1][0], 1), days.length) }));
  const modes = kind === 'cpu' && hello.controls.find(c => c.kind === 'choice');
  sheet.before(...[...made(kind), ...itemBlocks(kind), modes && automations(modes.options)].filter(Boolean)); // what can be changed comes before what can only be read
  const lists = { cpu: ['cpu'], gpu: ['gpu'], memory: ['cpu', 'gpu'] }[kind]?.map(of => { const list = el('ul', { className: 'users' }); list.of = of; return [list, el('section', { className: 'ctl card plain owners' }, el('h4', { textContent: `${_('ram')}: ${_(of === 'cpu' ? 'ram_programs' : 'ram_graphics')}` }), list)]; }) || [];
  if (lists.length) sheet.after(...lists.map(l => l[1]));
  panel.append(...[about && card(about), past].filter(Boolean));
  const owners = () => lists.forEach(([list, box]) => { const all = (borrowers?.[list.of] || []), top = all[0]?.[1] || 1; box.hidden = !all.length; list.replaceChildren(...all.map(([name, amount]) => { const li = el('li', {}, el('span', { textContent: name }), el('b', { textContent: size(amount) })); li.style.setProperty('--v', amount / top); li.className = list.of; return li; })); }); owners();
  const tellMore = () => { if (pieces) divide(); if (about) { const said = new Set([...dl.querySelectorAll('dt')].map(t => t.textContent)); about.fill(plate.filter(r => !said.has(r[0]) && r[1] !== what.textContent)); } };
  return { owners, frame: () => line.hidden || chart(line, series, top, unit), now() {
    const says = tell(id); if (!says) return go('machine');
    line.hidden = !!says.words;
    says.words ? (gliding.delete(n), n.textContent = says.words, n.style.fontWeight = 350, n.style.fontSize = '54px') : glide(n, says.n, says.unit, says.share ?? says.n / 100, says.d);
    side.children[0].textContent = says.sub[0] || says.sub[1]; side.children[1].textContent = says.sub[0] ? says.sub[1] : ''; side.children[0].style.color = says.heat > 62 ? css(heatOf(says.heat)) : '';
    if (grid) [...grid.children].forEach((c, i) => { const v = now.cpu.threads[i] / 100; c.style.setProperty('--v', v); c.style.setProperty('--c', css(.3 + v * .6)); });
    if (split) share(now).forEach((r, n) => { const [bar4, list] = split.children, paint = `rgb(${r.color.map(v => Math.round(255 * Math.min(1, v) ** .4545 * (r.lit < .2 ? .45 : 1))).join(' ')})`; bar4.children[n].style.cssText = `flex:${r.part};background:${paint}`; const [dot, words, amount] = list.children[n].children; dot.style.background = paint; words.textContent = _(r.words); amount.textContent = size(r.size); });
    const c = now.cpu, m = now.memory, b = now.battery, g = now.graphics.find(g => g.card === name), d = now.disks.find(d => d.name === name), w = now.network.find(w => w.name === name), hours = b?.hours && b.hours < 48 ? `${Math.floor(b.hours)} h ${String(Math.floor(b.hours % 1 * 60)).padStart(2, '0')} min` : '';
    dl.fill(kind === 'cpu' ? [[_('top_clock'), hello.cpu.top && `${num(hello.cpu.top, 2)} GHz`], [_('cores'), `${hello.cpu.cores} / ${hello.cpu.threads}`], [_('average'), c.average.map(v => num(+v, 2)).join('  ')], [_('governor'), now.governor?.governor], [_('preference'), now.governor?.preference?.replaceAll('_', ' ')], [_('driver'), now.governor?.driver]]
      : kind === 'memory' ? [[_('used'), size(m.used)], [_('total'), size(m.total)], [_('ram_reserved'), (g => g && size(g.memory, 0))(now.graphics.find(g => g.shared != null && g.memory && g.memory <= 4 * 1024 ** 3))], [_('swap'), m.swap && `${size(m.swap_used)} / ${size(m.swap, 0)}`]]
      : kind === 'battery' ? [[_('charge_speed'), speed(b) && _(speed(b))], [_('power'), b.watts != null && `${num(b.watts, 1)} W`], [_(b.state === 'discharging' ? 'time_to_empty' : 'time_to_full'), hours], [_('health'), b.health && `${num(b.health)}%`], [_('cycles'), b.cycles && num(b.cycles)], [_('capacity'), b.capacity && `${num(b.capacity, 1)} Wh`], [_('when_new'), b.design && `${num(b.design, 1)} Wh`], [_('now_stored'), b.energy && `${num(b.energy, 1)} Wh`], [_('voltage'), b.volts && `${num(b.volts, 2)} V`], [_('charger'), b.online != null && _(b.online ? 'plugged' : 'i_off')], [_('charge_limit'), (l => `${l}%`)(b.limit && b.limit < 100 ? b.limit : (c => c?.value && c.limit || 100)(hello.controls.find(c => c.id === 'charge')))], [_('serial'), b.serial]]
      : kind === 'gpu' ? [[_('video_memory'), g.memory && g.memory_used != null && `${size(g.memory_used)} / ${size(g.memory, 0)}`], [_('ram'), g.shared && size(g.shared)], [_('clock'), g.clock && `${num(g.clock, 2)} GHz`], [_('power'), g.watts && `${num(g.watts)} W${g.limit ? ` / ${num(g.limit)} W` : ''}`], [_('driver'), g.driver], [_('state'), _(g.state)], ['', '']]
      : kind === 'disk' ? [...(h => h ? [[_('disk_worn'), h.worn != null && `${h.worn}%`], [_('disk_hours'), h.hours && num(h.hours)], [_('disk_state'), _(h.healthy ? 'disk_ok' : 'disk_warning')]] : [])(hello.disk_health?.[d.name]), [_('reading'), `${size(d.read)}/s`], [_('writing'), `${size(d.write)}/s`], [_('used'), d.room && `${size(d.used)} / ${size(d.room)}  (${num(100 * d.used / d.room)}%)`], [_('capacity'), `${disk(d.size)} (${size(d.size)})`], [_('kind'), { nvme: 'NVMe', hdd: 'HDD', ssd: 'SSD', usb: 'USB', flash: 'Flash' }[d.kind]]]
      : kind === 'fans' ? now.fans.map((f, i) => [(now.fans.length > 1 ? fanName(f[0], i) : _('fan')), `${num(f[1])} rpm`])
      : [[_('received'), `${size(w.received)}/s`], [_('sent'), `${size(w.sent)}/s`], [_('total_received'), size(w.total_down)], [_('total_sent'), size(w.total_up)], [_('link'), w.speed && `${num(w.speed)} Mb/s`]]);
    tellMore();
  } };
}
const fanName = (label, n) => /cpu/i.test(label) ? _('processor') : /gpu/i.test(label) ? _('graphics') : `${_('fan')} ${label.replaceAll('_', ' ') || n + 1}`;

function processes() {
  let sort = 'load', up = false, chosen = null, mine = false;
  const find = el('input', { type: 'search', placeholder: _('search'), oninput: () => api.now() }), only = el('button', { className: 'key', textContent: _('only_mine'), ariaPressed: 'false', onclick: () => { mine = !mine; only.ariaPressed = mine; api.now(); } }), count = el('span');
  const heads = [['name', 'name'], ['load', 'processor'], ['memory', 'memory'], ['user', 'user'], ['pid', 'PID']].map(([key, words]) => { const th = el('th', { textContent: texts[words] || words, onclick: () => { up = sort === key ? !up : key === 'name' || key === 'user'; sort = key; api.now(); } }); th.key = key; return th; });
  const rows = el('tbody');
  panel.replaceChildren(el('h2', { textContent: _('processes') }, count), el('div', { className: 'tools' }, find, only), card(el('table', {}, el('thead', {}, el('tr', {}, ...heads)), rows)));
  send({ do: 'want', processes: true });
  const api = { leave: () => send({ do: 'want', processes: false }), now() {
    if (!now.processes) return;
    const words = find.value.toLowerCase(), list = now.processes.filter(p => (!mine || p.mine) && (!words || p.name.toLowerCase().includes(words) || p.command.toLowerCase().includes(words) || String(p.pid) === words)).sort((a, b) => (a[sort] > b[sort] ? 1 : a[sort] < b[sort] ? -1 : 0) * (up ? 1 : -1)).slice(0, 120);
    count.textContent = _('running', num(now.processes.length)); heads.forEach(h => h.key === sort ? h.setAttribute('aria-sort', up ? 'ascending' : 'descending') : h.removeAttribute('aria-sort'));
    while (rows.childElementCount > list.length) rows.lastChild.remove();
    while (rows.childElementCount < list.length) { const tr = el('tr', { onclick: e => { if (e.target.closest('.key')) return; chosen = chosen === tr.pid ? null : tr.pid; api.now(); } }, el('td'), el('td'), el('td'), el('td', {}, el('span'), el('span', { className: 'end' }, el('button', { className: 'key', textContent: _('end'), onclick: () => stop(tr.pid, false) }), el('button', { className: 'key', textContent: _('force'), onclick: () => stop(tr.pid, true) }))), el('td')); rows.append(tr); }
    list.forEach((p, n) => { const tr = rows.children[n], [a, b, c, d, e] = tr.children, on = p.pid === chosen && p.mine; tr.pid = p.pid; tr.classList.toggle('on', on); tr.style.setProperty('--v', Math.min(1, p.load / 40)); a.textContent = p.name; a.title = p.command; b.textContent = p.load >= .05 ? `${num(p.load, 1)}%` : ''; c.textContent = size(p.memory); d.children[0].textContent = on ? '' : p.user; e.textContent = p.pid; });
  } };
  const stop = (pid, force) => { const p = now.processes.find(p => p.pid === pid); if (p) send({ do: 'stop', pid, born: p.born, name: p.name, force }); chosen = null; };
  return api;
}

const named3 = key => key && _(key);
function sensors() {
  const list = el('div'); let shape = '';
  panel.replaceChildren(el('h2', { textContent: _('sensors') }), now.sensors.length ? '' : el('p', { textContent: _('no_sensors') }), list);
  return { now() {
    const same = now.sensors.map(c => c.chip + c.sensors.length).join();
    if (same !== shape) { shape = same; list.replaceChildren(...now.sensors.map(c => el('section', { className: 'ctl card plain' }, el('h3', {}, named3({ cpu: 'processor', gpu: 'graphics', disk: 'disk', board: 'motherboard', wifi: 'wifi', battery: 'battery', fans: 'fans' }[c.part]) || (c.part === 'usb' ? `USB-C ${+c.chip.match(/(\d+)$/)?.[1] || ''}` : c.chip), el('small', { textContent: `  ${c.chip}`, style: 'color:var(--faint);font-weight:400' })), ...c.sensors.map((s, n) => el('div', { className: 'sense' }, el('b', { textContent: s.kind === 'fan' ? c.sensors.length > 1 ? fanName(s.label, n) : _('fan') : s.label || (c.sensors.filter(o => o.kind === s.kind).length > 1 ? `${_(s.kind)} ${s.number}` : _(s.kind)) }), el('s'), el('em')))))); }
    const rows = [...list.querySelectorAll('.sense')];
    now.sensors.flatMap(c => c.sensors).forEach((s, n) => { const [low, high] = s.kind === 'temperature' ? [20, Math.max(100, s.high)] : [0, Math.max(s.high * 1.15, .001)], at = v => Math.min(1, Math.max(0, (v - low) / (high - low))), bar = rows[n].children[1].style; bar.setProperty('--v', at(s.value)); bar.setProperty('--a', at(s.low)); bar.setProperty('--b', at(s.high)); bar.setProperty('--c', css(s.kind === 'temperature' ? Math.max(.4, heatOf(s.value)) : .62)); rows[n].children[2].textContent = { temperature: () => warm(s.value), fan: () => `${num(s.value)} rpm`, power: () => `${num(s.value, 1)} W`, voltage: () => `${num(s.value, 2)} V`, current: () => `${num(s.value, 2)} A` }[s.kind](); });
  } };
}

const toggle = (on, act) => { const b = el('button', { className: 'sw', role: 'switch', ariaChecked: String(!!on), onclick: () => { b.ariaChecked = String(b.ariaChecked !== 'true'); act(b.ariaChecked === 'true'); } }); return b; };
const choice = (options, value, act, words = v => v) => { const row = el('div', { className: 'keys', role: 'radiogroup' }, ...options.map(o => el('button', { className: 'key', role: 'radio', ariaChecked: String(o === value), textContent: words(o), onclick: e => { [...row.children].forEach(c => c.ariaChecked = String(c === e.currentTarget)); act(o); } }))); return row; };
const block = (title, aside, ...more) => el('section', { className: 'ctl card' }, el('header', {}, el('h3', { textContent: title }), aside), ...more);
/** A card with no title of its own, and a block of several settings: its name on top and a card for each of them. */
const card = (...inside) => el('section', { className: 'ctl card plain' }, ...inside.filter(Boolean));
const each = (section, alone = '') => { section.className = [...section.children].filter(c => c.classList.contains('rule')).length > 1 ? 'ctl group' : `ctl card ${alone}`; return section; };

// ───── ASUS: settings, fan curves and lights. The same safety rules as hardware/asus.py, so a bad curve never leaves. ─────
const curveWrong = p => { const t = p.map(x => x[0]), s = p.map(x => x[1]); if (t.some((v, i) => v < 20 || v > 110 || i && v <= t[i - 1])) return 'curve_temps'; if (s.some((v, i) => v < 0 || v > 100 || i && v < s[i - 1])) return 'curve_speeds'; return p.some(([a, b]) => a >= 75 && b < 40) || s[7] < 60 ? 'curve_too_slow' : null; };
function curveEditor(start, changed) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), X = t => 34 + (t - 20) * 276 / 90, Y = s => 166 - s * 1.5, pts = start.map(p => [...p]);
  svg.setAttribute('viewBox', '0 0 320 190'); svg.setAttribute('class', 'curve'); svg.setAttribute('role', 'img');
  const make = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); svg.append(e); return e; };
  for (const s of [0, 25, 50, 75, 100]) { make('line', { x1: 34, x2: 310, y1: Y(s), y2: Y(s), class: 'grid' }); make('text', { x: 28, y: Y(s) + 4, 'text-anchor': 'end' }).textContent = s + '%'; }
  for (const t of [30, 50, 70, 90, 110]) make('text', { x: X(t), y: 184, 'text-anchor': 'middle' }).textContent = t + '°';
  const area = make('path', { class: 'area' }), line = make('polyline', { class: 'line' }), dots = pts.map((_p, i) => make('circle', { r: 9, class: 'dot', tabindex: 0, 'aria-label': `${i + 1}` }));
  const draw = () => { const xy = pts.map(([t, s]) => `${X(t)},${Y(s)}`); line.setAttribute('points', xy.join(' ')); area.setAttribute('d', `M${X(pts[0][0])},166L${xy.join('L')}L${X(pts[7][0])},166Z`); dots.forEach((d, i) => { d.setAttribute('cx', X(pts[i][0])); d.setAttribute('cy', Y(pts[i][1])); d.setAttribute('aria-valuetext', `${pts[i][0]}° ${pts[i][1]}%`); }); changed(pts); };
  dots.forEach((d, i) => d.addEventListener('pointerdown', e => { d.setPointerCapture(e.pointerId); const move = m => { const b = svg.getBoundingClientRect(), x = (m.clientX - b.left) * 320 / b.width, y = (m.clientY - b.top) * 190 / b.height;
    pts[i][0] = Math.round(Math.min(i < 7 ? pts[i + 1][0] - 1 : 110, Math.max(i ? pts[i - 1][0] + 1 : 20, 20 + (x - 34) * 90 / 276))); pts[i][1] = Math.round(Math.min(i < 7 ? pts[i + 1][1] : 100, Math.max(i ? pts[i - 1][1] : 0, (166 - y) / 1.5))); draw(); };
    d.addEventListener('pointermove', move); d.addEventListener('pointerup', () => d.removeEventListener('pointermove', move), { once: true }); }));
  dots.forEach((d, i) => d.addEventListener('nudge', e => { const [t, s] = e.detail; pts[i][0] = Math.min(i < 7 ? pts[i + 1][0] - 1 : 110, Math.max(i ? pts[i - 1][0] + 1 : 20, pts[i][0] + t)); pts[i][1] = Math.min(i < 7 ? pts[i + 1][1] : 100, Math.max(i ? pts[i - 1][1] : 0, pts[i][1] + s)); draw(); }));  // from a controller
  draw(); return { svg, points: () => pts.map(p => [...p]) };
}
const SCREEN = ['panel_overdrive', 'screen_auto_brightness', 'mini_led_mode'];
function asusBlocks(c, which) {
  const a = c.value, set = value => { c.said = _('waiting'); send({ do: 'control', id: c.id, value }); rerender(); }, locked = a.owner === 'none';
  const mine = which === 'fans' ? Object.keys(a.fans).length : which === 'lights' ? a.lights.length + Object.keys(a.settings).filter(n => SCREEN.includes(n)).length : Object.keys(a.settings).filter(n => !SCREEN.includes(n)).length;
  if (!mine) return [];
  const out = [block(_('asus_title'), null, el('p', { textContent: _('asus_by_' + a.owner) }), el('p', { textContent: _('asus_untested') }), el('p', { className: 'note', textContent: c.said || '' }))];
  for (const [name, s] of Object.entries(a.settings).filter(([n, s]) => s.changes && (which === 'lights') === SCREEN.includes(n) && which !== 'fans')) {
    const two = s.options && s.options.length === 2 && s.options.includes(0) && s.options.includes(1);
    const tool = two ? toggle(s.value === 1, on => set({ what: 'setting', name, value: on ? 1 : 0 })) : null;
    out.push(block(_('a_' + name), tool, !two && choice(s.options || [], s.value, v => set({ what: 'setting', name, value: v }), v => _('mode_n', v))));
    if (locked && tool) tool.disabled = true;
  }
  for (const [fan, f] of which === 'fans' ? Object.entries(a.fans) : []) {
    const said = el('p', { className: 'note' }), apply = el('button', { className: 'key main', textContent: _('fan_apply'), disabled: locked, onclick: () => set({ what: 'curve', fan, points: editor.points() }) });
    const editor = curveEditor(f.points, p => { const wrong = curveWrong(p); said.textContent = wrong ? _(wrong) : ''; apply.disabled = locked || !!wrong; });
    out.push(block(_('fan_' + fan), el('small', { className: 'tag', textContent: _(f.own ? 'fan_own' : 'fan_factory') }), editor.svg, el('div', { className: 'keys' }, apply, el('button', { className: 'key', textContent: _('fan_back'), disabled: locked || !f.own, onclick: () => set({ what: 'factory', fan }) })), said));
  }
  for (const l of which === 'lights' ? a.lights : []) {
    const [effect, color, speed] = a.chosen[l.product] || ['static', 'ff8a1e', 'medium'], now = { effect, color, speed };
    const go = more => { Object.assign(now, more); set({ what: 'light', device: l.device, ...now }); };
    const swatches = ['ff2d2d', 'ff8a1e', 'ffd23f', '3ddc84', '2ec5ff', '5b5bff', 'c04bff', 'ffffff'].map(h => el('button', { className: 'swatch', style: `--c:#${h}`, ariaLabel: '#' + h, ariaPressed: String(h === now.color), disabled: locked, onclick: () => go({ color: h }) }));
    const pick = el('input', { type: 'color', value: '#' + now.color, ariaLabel: _('light_color'), disabled: locked, onchange: e => go({ color: e.target.value.slice(1) }) });
    out.push(block(_('light_' + l.part), null, choice(['static', 'breathe', 'cycle', 'pulse'], now.effect, v => go({ effect: v }), v => _('e_' + v)), el('div', { className: 'keys' }, ...swatches, pick),
      now.effect !== 'static' && choice(['slow', 'medium', 'fast'], now.speed, v => go({ speed: v }), _)));
  }
  const shown = which === 'cpu' ? Object.entries(a.settings).filter(([, s]) => !s.changes) : [];
  if (shown.length) out.push(block(_('asus_more'), null, (d => (d.fill(shown.map(([name, s]) => [_('a_' + name), s.options && s.options.length === 2 ? _(s.value ? 'yes' : 'no') : String(s.value)])), d))(facts())));
  return out;
}

// ───── automations: the profile follows the charger and the games (rules.py) ─────
function automations(options) {
  const keep = values => { config = { ...config, ...values }; send({ do: 'config', values }); }, pick = key => choice(['', ...options], config[key] || '', v => keep({ [key]: v }), v => v ? _(v) : _('auto_none'));
  const row = (key, title) => el('div', { className: 'rule' }, el('b', { textContent: _(title) }), pick(key));
  return block(_('automations'), null, row('auto_ac', 'auto_ac'), row('auto_battery', 'auto_battery'), row('auto_game', 'auto_game'),
    el('div', { className: 'rule line' }, el('b', { textContent: _('auto_notify') }), toggle(config.auto_notify, on => keep({ auto_notify: on }))),
    hello.panel?.length > 1 && el('div', { className: 'rule line' }, el('b', { textContent: _('auto_refresh', Math.min(...hello.panel.filter(r => r >= 60)), Math.max(...hello.panel)) }), toggle(config.auto_refresh, on => keep({ auto_refresh: on }))),
    el('div', { className: 'rule line' }, el('b', { textContent: _('auto_background') }), toggle(config.auto_background, on => keep({ auto_background: on }))));
}

// ───── Handheld Daemon: its own description of the settings, drawn as it comes (hhd.py) ─────
function hhdBlocks(c) {
  const set = (path, value) => { c.said = _('waiting'); send({ do: 'control', id: c.id, value: { path, value } }); }, out = [];
  const at = (state, path) => path.split('.').reduce((n, k) => n?.[k], state);
  const slider = (node, path, now) => {
    const step = node.step || (node.type === 'int' ? 1 : .1), out = el('output'), range = el('input', { type: 'range', min: node.min ?? 0, max: node.max ?? 100, step, value: now ?? node.default ?? node.min ?? 0, ariaLabel: node.title,
      oninput: () => { show(); clearTimeout(range.wait); range.wait = setTimeout(() => set(path, node.type === 'int' ? Math.round(+range.value) : +range.value), 450); } });
    const show = () => { out.textContent = `${num(+range.value, node.type === 'int' ? 0 : 1)}${node.unit ? ' ' + node.unit : ''}`; range.style.setProperty('--v', (range.value - range.min) / ((range.max - range.min) || 1)); };
    show(); return [out, range];
  };
  const draw = (node, path, state, depth) => {
    if (!node || (node.tags || []).includes('hidden')) return [];
    const now = at(state, path), hint = false;
    switch (node.type) {
      case 'container': return [depth && node.title ? el('h4', { className: 'hhd', textContent: node.title }) : null, ...Object.entries(node.children || {}).flatMap(([k, v]) => draw(v, `${path}.${k}`, state, depth + 1))];
      case 'mode': { const chosen = now?.mode ?? node.default, inner = node.modes?.[chosen];
        return [el('div', { className: 'rule' }, el('b', { textContent: node.title }), choice(Object.keys(node.modes || {}), chosen, v => set(`${path}.mode`, v), v => node.modes[v]?.title || v), hint), ...(inner ? Object.entries(inner.children || {}).flatMap(([k, v]) => draw(v, `${path}.${chosen}.${k}`, state, depth + 1)) : [])]; }
      case 'bool': return [el('div', { className: 'rule line' }, el('b', { textContent: node.title }), toggle(!!now, v => set(path, v))), hint];
      case 'multiple': return [el('div', { className: 'rule' }, el('b', { textContent: node.title }), choice(Object.keys(node.options || {}), now, v => set(path, v), v => node.options[v]), hint)];
      case 'discrete': return [el('div', { className: 'rule' }, el('b', { textContent: node.title }), choice(node.options || [], now, v => set(path, v), v => `${v}${node.unit ? ' ' + node.unit : ''}`), hint)];
      case 'int': case 'float': { const [o, r] = slider(node, path, now); return [el('div', { className: 'rule' }, el('header', { className: 'row' }, el('b', { textContent: node.title }), o), r, hint)]; }
      case 'action': return [el('div', { className: 'keys' }, el('button', { className: 'key', textContent: node.title, onclick: () => set(path, true) })), hint];
      default: return [];
    }
  };
  for (const [name, tree] of Object.entries(c.value.tree)) out.push(each(block(_('power_title'), el('small', { className: 'tag', textContent: 'Handheld Daemon' }), el('p', { className: 'note', textContent: c.said || '' }), ...draw(tree, name, c.value.state, 0))));
  return out;
}

// ───── PowerStation: power limit of handhelds (powerstation.py) ─────
function powerBlocks(c, only = null) {
  const v = c.value, set = (what, value) => { c.said = _('waiting'); send({ do: 'control', id: c.id, value: { what, value } }); };
  // the boost comes on top of the power limit, and the firmware has a top for the two together
  const both = { tdp: Math.round(v.tdp || 0), boost: Math.round(v.boost || 0) }, watts = {}, tile = (name, title) => el('div', { className: name }, el('small', { textContent: title }), watts[name] = el('output'));
  const cells = el('div', { className: 'cells' }), peak = el('div', { className: 'rule power' }, el('header', { className: 'row' }, el('b', { textContent: _('power_peak') }), v.peak ? el('small', { textContent: `${_('at_most')} ${v.peak} W` }) : ''),
    el('div', { className: 'tiles' }, tile('limit', 'TDP'), el('i', { textContent: '+' }), tile('extra', _('tdp_boost')), el('i', { textContent: '=' }), tile('total', _('total'))), cells);
  const add = () => { // a light for each watt: first the power that stays, then the boost on top of it
    const all = both.tdp + both.boost, room = Math.max(all, v.peak || 0); for (const [name, w] of [['limit', both.tdp], ['extra', both.boost], ['total', all]]) watts[name].replaceChildren(String(w), el('small', { textContent: ' W' }));
    while (cells.childElementCount > room) cells.lastChild.remove(); while (cells.childElementCount < room) cells.append(el('i')); [...cells.children].forEach((one, n) => { one.className = n < both.tdp ? 'limit' : n < all ? 'extra' : ''; one.style.setProperty('--n', n); });
    peak.classList.toggle('over', !!v.peak && all > v.peak);
  };
  const slider = (what, title, now, low, high, unit) => { const out = el('output'), r = el('input', { type: 'range', min: low, max: high, step: 1, value: now, ariaLabel: title,
    oninput: () => { show(); clearTimeout(r.wait); r.wait = setTimeout(() => set(what, +r.value), 450); } }), show = () => { out.textContent = `${num(+r.value)} ${unit}`; r.style.setProperty('--v', (r.value - low) / ((high - low) || 1)); if (what in both) { both[what] = +r.value; add(); } };
    show(); return el('div', { className: 'rule' }, el('header', { className: 'row' }, el('b', { textContent: title }), out), r); };
  const want = kind => !only || only.includes(kind);
  return [each(block(_('power_title'), el('small', { className: 'tag', textContent: 'PowerStation' }), el('p', { className: 'note', textContent: c.said || '' }),
    want('tdp') && v.tdp != null && slider('tdp', _('tdp'), Math.round(v.tdp), Math.round(v.min || 3), Math.round(v.max || 30), 'W'),
    want('tdp') && (v.max_boost > 0 || v.boost != null) && slider('boost', _('tdp_boost'), Math.round(v.boost || 0), 0, Math.round(v.max_boost), 'W'),
    want('tdp') && v.tdp != null && v.boost != null && peak,
    want('tdp') && v.profile && el('div', { className: 'rule' }, el('b', { textContent: _('ps_profile') }), choice(v.profiles || [], v.profile, x => set('profile', x), x => _({ 'low-power': 'power-saver', 'power-saving': 'power-saver', 'max-performance': 'performance', custom: 'ps_custom' }[x] || x))),
    want('tdp') && v.throttle != null && slider('throttle', _('ps_throttle'), Math.round(v.throttle), 60, 100, '°C'),
    want('cpu') && v.cpu_boost != null && el('div', { className: 'rule line' }, el('b', { textContent: _('cpu_boost') }), toggle(v.cpu_boost, on => set('cpu_boost', on))),
    want('cpu') && v.smt != null && el('div', { className: 'rule line' }, el('b', { textContent: _('smt') }), toggle(v.smt, on => set('smt', on))),
    want('gpu') && v.manual_clock != null && el('div', { className: 'rule line' }, el('b', { textContent: _('gpu_clock_manual') }), toggle(v.manual_clock, on => set('manual_clock', on))),
    want('gpu') && v.manual_clock && v.clock_high > v.clock_low && slider('clock', _('gpu_clock'), Math.round(v.clock), Math.round(v.clock_low), Math.round(v.clock_high), 'MHz')), only ? 'alone' : '')];
}

function rangeBlock(c, set, said) {
  const out = el('output'), range = el('input', { type: 'range', min: 0, max: c.top, value: c.value, ariaLabel: _(c.id + '_light'), oninput: () => { show(); clearTimeout(range.wait); range.wait = setTimeout(() => set(+range.value), 110); } }), show = () => { out.textContent = `${num(100 * range.value / c.top)}%`; range.style.setProperty('--v', range.value / c.top); };
  show(); return block(_(c.id + '_light'), out, range, said);
}
/** The settings that belong to somebody else (items.py), all drawn the same way. */
const says = words => texts[words] ? _(words) : words;
const clockOf = v => `${String(Math.floor(v)).padStart(2, '0')}:${String(Math.round(v % 1 * 60)).padStart(2, '0')}`;
function itemRow(c, i) {
  const set = value => send({ do: 'control', id: c.id, value: { key: i.key, value } }), title = _(i.title), note = false;
  if (i.kind === 'toggle') return el('div', { className: 'rule' }, el('div', { className: 'line' }, el('b', { textContent: title }), toggle(i.value, on => { set(on); if (i.key === 'touch' && !on) touchOff(); })), note);
  if (i.kind === 'choice') return el('div', { className: 'rule' }, el('b', { textContent: title }), choice(i.options.map(o => o[0]), i.value, set, v => says(i.options.find(o => o[0] === v)[1])), note);
  if (i.kind === 'color') { const row = el('div', { className: 'lamps' }, ...[[100, 0, 0], [100, 35, 0], [100, 80, 0], [20, 100, 0], [0, 100, 45], [0, 90, 100], [0, 35, 100], [45, 0, 100], [100, 0, 70], [100, 100, 100]].map(rgb => { const b = el('button', { className: 'swatch', ariaLabel: rgb.join(' '), onclick: () => { [...row.children].forEach(o => o.ariaChecked = String(o === b)); set(rgb); scene.lamp = { ...scene.lamp, color: rgb }; } }); b.ariaChecked = String(rgb.every((v, n) => Math.abs(v - i.value[n]) < 4)); b.style.background = `rgb(${rgb.map(v => v * 2.55).join(' ')})`; return b; })); return el('div', { className: 'rule' }, el('b', { textContent: title }), row); }
  if (i.kind === 'calibrate') { const state = el('small', { className: 'tag', textContent: _('calibrated_' + i.value) }), button = el('button', { className: 'key', textContent: _('start'), onclick: () => { const on = calibrating !== i.key; calibrating = on ? i.key : null; set(on ? 'start' : 'stop'); button.textContent = _(on ? 'finish' : 'start'); button.classList.toggle('main', on); hint.hidden = !on; } }), hint = el('p', { className: 'note', textContent: _(i.note), hidden: calibrating !== i.key }); if (calibrating === i.key) { button.textContent = _('finish'); button.classList.add('main'); } return el('div', { className: 'rule' }, el('div', { className: 'line' }, el('b', { textContent: title }), state, button), hint); }
  const out = el('output'), range = el('input', { type: 'range', min: i.low, max: i.high, step: i.step, value: i.value, ariaLabel: title, oninput: () => { show(); clearTimeout(range.wait); range.wait = setTimeout(() => set(+range.value), 300); } });
  const show = () => { const v = +range.value; out.textContent = i.full && v >= i.high ? _(i.full) : i.nothing && v === 0 ? _(i.nothing) : i.unit === 'h' ? clockOf(v) : i.unit === '%' ? `${num(v * 100)}%` : i.unit === '%%' ? `${num(v)}%` : `${num(v)} ${i.unit}`; range.style.setProperty('--v', (v - i.low) / (i.high - i.low)); };
  show(); return el('div', { className: 'rule' }, el('header', { className: 'row' }, el('b', { textContent: title }), i.plain != null && Math.abs(i.value - i.plain) > .01 && el('button', { className: 'key small', textContent: _('restore'), onclick: () => { range.value = i.plain; show(); set(i.plain); } }), out), range, note);
}
let calibrating = null, borrowers = null;
function itemBlocks(page) {
  const groups = new Map(); for (const c of hello.controls) if (c.kind === 'items') for (const i of c.value) if (i.on.includes(page) || page === 'cpu' && i.on.includes('performance')) { if (!groups.has(i.group)) groups.set(i.group, []); groups.get(i.group).push(itemRow(c, i)); }
  const first = ['g_panel', 'g_colors', 'g_night', 'g_lamps', 'g_picture', 'g_touch'], place = g => (first.indexOf(g) + 99) % 99;
  return [...groups].sort((a, b) => page === 'lights' ? place(a[0]) - place(b[0]) : 0).map(([group, rows]) => Object.assign(each(block(_(group), null, ...rows)), { group, from: group }));
}
/** Without the touch nobody could turn it on again with a finger: it stays off only when the controller says so. */
function touchOff() {
  let left = 15; const keepOff = el('button', { className: 'key main', textContent: _('touch_stays_off'), onclick: () => { send({ do: 'touch_stays_off' }); done(); } }), words = el('p'), box = el('div', { id: 'ask' }, el('div', {}, el('h3', { textContent: _('touch_is_off') }), words, keepOff)), tick = () => { words.textContent = _('touch_comes_back', left); if (left-- <= 0) done(); }, clock = setInterval(tick, 1000), done = () => { clearInterval(clock); box.remove(); };
  document.body.append(box); tick(); keepOff.focus();
}
/** The drawing has the light of the sticks and of the screen as they are. */
function paint() {
  const get = key => hello.controls.flatMap(c => c.kind === 'items' ? c.value : []).find(i => i.key === key)?.value, screen = hello.controls.find(c => c.id === 'screen'), warm = get('warmth');
  scene.lamp = { on: get('lamp') ?? get('lamp_light') != null, effect: get('lamp_effect'), color: get('lamp_color') || scene.lamp?.color, light: get('lamp_light') ?? 0, speed: get('lamp_speed') ?? 50 };
  scene.light = { share: screen ? screen.value / screen.top : 1, warm: Math.max(-1, Math.min(1, (warm ? (6500 - warm) / 3500 : 0) + (get('night') ? (get('night_strength') ?? .5) : 0))) };
}
/** The blocks of one page, made from the controls this machine has. */
function made(page) {
  return hello.controls.flatMap(c => blocksOf(c, page).filter(Boolean).map((b, n) => Object.assign(b, { from: `${c.id} ${n}` })));
}
function blocksOf(c, page) {
  const set = value => send({ do: 'control', id: c.id, value }), said = el('p', { className: 'note', textContent: c.said || '' });
  if (c.kind === 'asus') return asusBlocks(c, page);
  if (c.kind === 'powerstation' && page === 'gpu') return powerBlocks(c, ['gpu']);
  if (page === 'cpu') { // all of the performance is with the processor
    if (c.kind === 'choice') return [block(_('profile'), null, choice(c.options, c.value, set, _), said)];
    if (c.kind === 'powerstation') return powerBlocks(c);
    if (c.kind === 'hhd') return hhdBlocks(c);
  }
  if (page === 'battery') {
    if (c.kind === 'switch') return [block(_('charge_limit'), el('output', { textContent: c.value ? `${c.limit || ''}%` : '100%' }), c.limit && c.limit < 100 ? choice([true, false], !!c.value, set, v => v ? `${c.limit}%` : '100%') : toggle(c.value, set), said)];
    if (c.kind === 'care') return [careBlock(c, set, said)];
  }
  if (page === 'lights' && c.kind === 'range') return [rangeBlock(c, set, said)];
  return [];
}
function page(name, blocks, extra = []) {
  panel.replaceChildren(el('h2', { textContent: _(name) }), ...blocks.filter(Boolean), ...extra.filter(Boolean));
  return {};
}
function fansPage() {
  const list = facts(); list.fill(now.fans.map((f, i) => [(now.fans.length > 1 ? fanName(f[0], i) : _('fan')), `${num(f[1])} rpm`]));
  const curves = made('fans');
  return page('fans', curves, [block(_('fans_now'), null, list)]);
}
function batteryPage() {
  const b = now.battery, list = facts();
  if (b) list.fill([[_('level'), `${num(b.level)}%`], [_('power'), b.watts != null && `${num(b.watts, 1)} W`], [_('health'), b.health && `${num(b.health)}%`], [_('cycles'), b.cycles && num(b.cycles)], [_('capacity'), b.capacity && `${num(b.capacity, 1)} Wh`], [_('when_new'), b.design && `${num(b.design, 1)} Wh`]]);
  const days = Object.entries(hello.battery_days || {});
  const history = days.length > 1 && block(_('battery_history'), null, el('p', { textContent: _('battery_history_text', days[0][0].split('-').reverse().join('/'), num(days[0][1][0], 1), num(days[days.length - 1][1][0], 1), days.length) }));
  panel.replaceChildren(el('h2', { textContent: _('battery') }), ...[b && block(_('battery_now'), null, list), ...made('battery'), history].filter(Boolean));
  return {};
}
function lightsPage() { paint(); return page('screen_lights', [...made('lights'), ...itemBlocks('lights')]); }
// ───── the controller: its test on the drawing itself, and its settings ─────
let testing = false;
const KEYS = { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', UP: '↑', DOWN: '↓', LEFT: '←', RIGHT: '→', MENU: 'Menu', VIEW: 'View', LL: 'Legion L', LR: 'Legion R' }, STANDARD = ['A', 'B', 'X', 'Y', 'LB', 'RB', '', '', 'VIEW', 'MENU', 'L3', 'R3', 'UP', 'DOWN', 'LEFT', 'RIGHT'];
let sinceB = 0, proof = null;
/** What was proved so far: each button once, each stick all around, each trigger to its end, the touchpad, the movement and the whole screen. */
const FULL = .8, SECTORS = 32, CELLS = [20, 12], legion = () => hello.controls.some(c => c.id === 'controller');
const fresh = () => ({ keys: new Set(), sticks: [0, 1].map(() => ({ far: Array(SECTORS).fill(0), ends: [0, 0, 0, 0], rest: null })), pulls: [0, 1].map(() => ({ rest: null, end: 0 })), pad: [1, 0, 1, 0], tilt: [0, 0, 0], cells: new Set(), fingers: 0 });
const needed = () => ['A', 'B', 'X', 'Y', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'LB', 'RB', 'LT', 'RT', 'L3', 'R3', 'SL', 'SR', 'VIEW', 'MENU', ...legion() ? ['LL', 'LR', 'Y1', 'Y2', 'Y3', 'M1', 'M2', 'M3', 'WHEEL', 'ROLL', 'PAD', 'GYRO'] : [], ...hello.fingers ? ['SCREEN'] : []];
const proved = k => !proof ? false : k === 'SL' || k === 'SR' ? proof.sticks[+(k === 'SR')].far.every(v => v > FULL) : k === 'LT' || k === 'RT' ? proof.pulls[+(k === 'RT')].end >= .97 : k === 'PAD' ? proof.pad[1] - proof.pad[0] > .75 && proof.pad[3] - proof.pad[2] > .75 : k === 'GYRO' ? proof.tilt.every(v => v > 15) : k === 'SCREEN' ? proof.cells.size >= CELLS[0] * CELLS[1] : proof.keys.has(k);
const named = k => ({ SL: `${_('stick_left')} ⟳`, SR: `${_('stick_right')} ⟳`, WHEEL: _('wheel'), ROLL: `${_('wheel')} ↕`, PAD: 'Touchpad', GYRO: _('g_gyro'), SCREEN: _('g_panel') })[k] || KEYS[k] || k;
const isTested = name => proved(name), wound = name => testing && proof ? proof.sticks[+(name === 'R3')].far.map(v => v > FULL) : null;
function test(on) { if (on === testing) return; testing = on; sinceB = 0; if (on) again(); else $('#paint')?.remove(); hand.quiet(on); scene.hands = null; send({ do: 'pad', on }); if (view === 'pad') rerender(); }
function again() { proof = fresh(); printed(); refresh?.felt?.(scene.hands); }
function felt(said) {
  if (said.state && JSON.stringify(said.state) !== JSON.stringify(padState)) { padState = said.state; refresh?.state?.(); }
  if (!testing || said.error) return; scene.hands = said; proof.ran = true;
  for (const k of said.on) proof.keys.add(k);
  if (said.wheel) proof.keys.add('ROLL');
  for (const axes of said.way?.length ? said.way : [said.axes]) proof.sticks.forEach((s, n) => { const [x, y] = axes.slice(n * 2), far = Math.hypot(x, y); s.rest ||= far < .25 ? [x, y] : null; s.ends = [Math.max(s.ends[0], -x), Math.max(s.ends[1], x), Math.max(s.ends[2], -y), Math.max(s.ends[3], y)];
    if (far > .3) { const at = (Math.atan2(y, x) / (2 * Math.PI) + 1) * SECTORS; for (const by of [-.5, 0, .5]) { const i = Math.round(at + by) % SECTORS; s.far[i] = Math.max(s.far[i], far); } } });
  proof.pulls.forEach((p, n) => { const v = n ? said.rt : said.lt; p.rest = Math.min(p.rest ?? 1, v); p.end = Math.max(p.end, v); });
  if (said.touch) { const [x, y] = said.touch, p = proof.pad; proof.pad = [Math.min(p[0], x), Math.max(p[1], x), Math.min(p[2], y), Math.max(p[3], y)]; }
  said.held?.forEach((v, n) => { proof.tilt[n] = Math.max(proof.tilt[n], Math.abs(v)); });
  if (catching) { const name = said.lt > .6 ? 'LT' : said.rt > .6 ? 'RT' : said.on.find(k => doer()?.value.buttons.includes(k)); if (name) pickKey(name); return; }
  if (said.on.includes('B')) { sinceB ||= performance.now(); if (performance.now() - sinceB > 2000) return test(false); } else sinceB = 0;
  refresh?.felt?.(said);
}
// ---- what each button does ----
const doer = () => hello.controls.find(c => c.kind === 'buttons');
const KEYCAPS = { Enter: 'Enter', Space: '␣', Up: '↑', Down: '↓', Left: '←', Right: '→', LeftCtrl: 'Ctrl', LeftShift: 'Shift', LeftAlt: 'Alt', LeftMeta: 'Super', VolumeUp: 'Vol +', VolumeDown: 'Vol −', Mute: 'Mute', PlayPause: '⏯', NextSong: '⏭', PreviousSong: '⏮', PageUp: 'Page Up', PageDown: 'Page Down' };
const said = does => { const [kind, name] = does.split(':'); return kind === 'pad' ? named(name) : kind === 'mouse' ? _('mouse_' + name) : KEYCAPS[name.slice(3)] || name.slice(3); };
const READY = [['do_shot', ['pad:LL', 'pad:RB']], ['do_keyboard', ['pad:LL', 'pad:X']], ['do_copy', ['key:KeyLeftCtrl', 'key:KeyC']], ['do_paste', ['key:KeyLeftCtrl', 'key:KeyV']], ['do_windows', ['key:KeyLeftAlt', 'key:KeyTab']]];
let chosen = null, kind = 'pad', together = null, catching = false;
const BEHIND = ['Y1', 'Y2', 'Y3', 'M3'];
function pickKey(name) { chosen = name; together = null; catching = false; test(false); rerender(); }
function buttonBlocks() {
  const c = doer(); if (!c) return [block(_('tab_buttons'), null, el('p', { textContent: _('buttons_none') }))];
  const v = c.value, tell = (name, does) => send({ do: 'control', id: c.id, value: { key: name, does } });
  const board = el('div', { className: 'board' }, ...v.buttons.map(name => { const does = v.changes[name], b = el('button', { className: (does ? 'changed ' : '') + (name === chosen ? 'on' : ''), onclick: () => pickKey(name === chosen ? null : name) }, el('b', { textContent: named(name) }), el('span', { textContent: does ? does.map(said).join(' + ') || _('do_nothing') : '' })); return b; }));
  const find = el('button', { className: 'key' + (catching ? ' main' : ''), textContent: _(catching ? 'press_it_now' : 'find_by_press'), onclick: () => { catching = !catching; chosen = null; const on = catching; test(on); catching = on; rerender(); } }), any = Object.keys(v.changes).length, home = any > 0 && el('button', { className: 'key', textContent: _('buttons_all_back'), onclick: () => send({ do: 'control', id: c.id, value: { all: null } }) });
  const first = block(_('tab_buttons'), null, el('div', { className: 'line wrap' }, find, home), !chosen && board, c.note && el('p', { textContent: c.note }));
  if (!chosen) return [first];
  const now = v.changes[chosen], add = does => { if (!together) return tell(chosen, [does]); together = together.includes(does) ? together.filter(d => d !== does) : [...together, does].slice(-v.most); rerender(); }, has = does => (together || now || []).includes(does), all = { pad: v.buttons.filter(n => n !== 'M2').map(n => 'pad:' + n), key: v.keys.map(k => 'key:' + k), mouse: v.mouse.map(m => 'mouse:' + m) };
  const options = kind === 'ready' ? READY.filter(([, does]) => does.every(d => all.pad.includes(d) || all.key.includes(d))).map(([words, does]) => el('button', { className: 'key', textContent: _(words), ariaChecked: String(JSON.stringify(now) === JSON.stringify(does)), onclick: () => { together = null; tell(chosen, does); } })) : all[kind].map(does => el('button', { className: 'key', textContent: said(does), ariaChecked: String(has(does)), onclick: () => add(does) }));
  return [block(`${named(chosen)}  →  ${together ? together.map(said).join(' + ') || '…' : now ? now.map(said).join(' + ') || _('do_nothing') : named(chosen)}`, el('button', { className: 'key small', textContent: _('other_button'), onclick: () => pickKey(null) }),
    el('div', { className: 'keys' }, el('button', { className: 'key', textContent: _('as_it_came'), ariaChecked: String(!now && !together), onclick: () => { together = null; tell(chosen, null); } }), el('button', { className: 'key', textContent: _('do_nothing'), ariaChecked: String(!!now && !now.length), onclick: () => { together = null; tell(chosen, []); } })),
    choice(['pad', 'key', 'mouse', 'ready'], kind, k => { kind = k; rerender(); }, k => _('as_' + k)),
    kind !== 'ready' && el('div', { className: 'line' }, el('b', { textContent: _('together', v.most) }), toggle(!!together, on => { together = on ? [...now || []] : null; rerender(); }), together && el('button', { className: 'key main', textContent: _('apply'), disabled: !together.length, onclick: () => { const all = together; together = null; tell(chosen, all); } })),
    el('div', { className: 'keys options' }, ...options))];
}
// ---- what can be put right, each with how it did in the test ----
function calibrateBlocks() {
  const done = proof?.ran ? proof : null;
  const rows = new Map(); for (const c of hello.controls) if (c.kind === 'items') for (const i of c.value) if (i.group === 'g_calibrate') rows.set(i.key, itemRow(c, i));
  const how = words => done && el('p', { textContent: words }), off = done?.sticks.map(s => s.rest ? Math.round(Math.hypot(...s.rest) * 100) : null), go2 = t => () => { step = t; rerender(); };
  const go = (words, act) => el('button', { className: 'key', textContent: _(words), onclick: act });
  return [!done && block(_('test_before'), go('tab_test', go2('test'))),
    rows.get('calibrate_joystick') && block(_('s_calibrate_joystick'), null, how(done && [0, 1].map(n => `${_(n ? 'stick_right' : 'stick_left')}: ${off[n] == null ? '?' : _('rest_at', num(off[n]))}, ${_('reach')} ${num(Math.round(Math.min(1, ...proof.sticks[n].ends) * 100))}%`).join('.  ')), rows.get('calibrate_joystick')),
    rows.get('calibrate_trigger') && block(_('s_calibrate_trigger'), null, how(done && ['LT', 'RT'].map((k, n) => `${k}: ${num(Math.round((proof.pulls[n].rest || 0) * 100))}% → ${num(Math.round(proof.pulls[n].end * 100))}%`).join('   ')), rows.get('calibrate_trigger')),
    rows.get('calibrate_gyro') && block(_('s_calibrate_gyro'), null, how(done && proof.tilt.map(v => `${num(Math.round(v))}°`).join('   ')), rows.get('calibrate_gyro')),
    hello.fingers && block(_('g_touch'), null, aimed && el('p', { textContent: _('touch_aim_said', num(aimed[0]), num(aimed[1])) }), el('div', { className: 'line wrap' }, go('screen_test', () => { testing || (proof ||= fresh()); paintScreen(); }), go('touch_aim', aimScreen))),
    block(_('g_panel'), null, el('div', { className: 'line wrap' }, go('colors_test', showColors), hello.controls.some(c => c.kind === 'items' && c.value.some(i => i.group === 'g_colors')) && go('colors_set', () => window.tuxvolt.go('lights'))))].filter(Boolean);
}
/** A button opens what it does; a stick, and what cannot become another button, opens its test, already running. */
function toPad(tab, name = null) { step = tab; chosen = name; together = null; catching = false; scene.hands = null; if (view === 'pad') { rerender(); panel.scrollTop = 0; } else go('pad'); }
function toKey(name) {
  if (!HAS.pad()) return; if (!/^[LR]3$/.test(name) && doer()?.value.buttons.includes(name)) return toPad('buttons', name);
  toPad('test'); test(true); if (/^[LR]3$/.test(name)) panel.querySelectorAll('.stick')[+(name === 'R3')]?.scrollIntoView({ block: 'center' });
}
let aimed = null;
/** Five crosses to be touched: how far from each the finger was felt. */
function aimScreen() {
  const spots = [[.5, .5], [.1, .12], [.9, .12], [.9, .88], [.1, .88]], miss = [], mark = el('i'), box = el('div', { id: 'aim' }, mark, el('p', { textContent: _('touch_aim_do') })); let n = 0;
  const put = () => { mark.style.left = `${spots[n][0] * 100}%`; mark.style.top = `${spots[n][1] * 100}%`; }, feel = e => { e.preventDefault(); e.stopPropagation(); miss.push(Math.hypot(e.clientX - spots[n][0] * innerWidth, e.clientY - spots[n][1] * innerHeight)); if (++n < spots.length) return put(); removeEventListener('pointerdown', feel, true); aimed = [miss.reduce((a, b) => a + b) / miss.length, Math.max(...miss)]; setTimeout(() => { box.remove(); rerender(); }, 350); };
  document.body.append(box); put(); addEventListener('pointerdown', feel, true);
}
/** Plain colors, one after the other: a dead dot, a stain or an uneven light is seen at once. */
function showColors() {
  const all = ['#f00', '#0f0', '#00f', '#fff', '#000', '#777', 'linear-gradient(90deg,#000,#fff)', 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)'], box = el('div', { id: 'colors' }, el('p', { textContent: _('colors_next') })); let n = 0;
  const put = () => { box.style.background = all[n]; box.firstChild.hidden = n > 0; }, next = e => { e.preventDefault(); e.stopPropagation(); if (++n < all.length) return put(); removeEventListener('pointerdown', next, true); setTimeout(() => box.remove(), 350); };
  document.body.append(box); put(); addEventListener('pointerdown', next, true);
}
let step = 'test';
function tabs(...more) { const row = choice(['test', 'calibrate', 'buttons', 'settings'], step, t => { if (t !== 'test') test(false); step = t; chosen = null; catching = false; scene.hands = null; rerender(); panel.scrollTop = 0; }, t => _('tab_' + t)); row.classList.add('tabs'); return [row, ...more]; }
/** The same cells, small, on the screen of the drawing. */
function printed() { const p = scene.print; if (!p) return; const g = p.paper.getContext('2d'), w = p.paper.width / CELLS[0], h = p.paper.height / CELLS[1]; g.clearRect(0, 0, p.paper.width, p.paper.height); g.fillStyle = 'rgb(40 230 130)'; for (const c of proof?.cells || []) g.fillRect(c % CELLS[0] * w + .6, Math.floor(c / CELLS[0]) * h + .6, w - 1.2, h - 1.2); p.map.needsUpdate = true; }
/** The whole screen to be painted with the fingers: where it stays dark, it does not feel. */
function paintScreen() {
  proof ||= fresh(); proof.cells.clear(); const canvas = el('canvas'), words = el('b'), many = el('span'), box = el('div', { id: 'paint' }, canvas, el('div', {}, el('h3', { textContent: _('screen_test_note') }), words, many, el('button', { className: 'key', textContent: _('leave'), onclick: () => done() }))), on = new Map(); document.body.append(box); canvas.width = innerWidth; canvas.height = innerHeight;
  const g = canvas.getContext('2d'), w = canvas.width / CELLS[0], h = canvas.height / CELLS[1], all = CELLS[0] * CELLS[1];
  const draw = () => { g.clearRect(0, 0, canvas.width, canvas.height); for (let c = 0; c < all; c++) { g.fillStyle = proof.cells.has(c) ? 'rgb(30 190 110/.75)' : 'rgb(255 255 255/.05)'; g.fillRect(c % CELLS[0] * w + 1, Math.floor(c / CELLS[0]) * h + 1, w - 2, h - 2); } for (const [x, y] of on.values()) { g.fillStyle = '#ffd27a'; g.beginPath(); g.arc(x, y, 34, 0, 7); g.fill(); } words.textContent = `${num(Math.floor(100 * proof.cells.size / all))}%`; many.textContent = `${_('fingers_at_once')}: ${proof.fingers}`; };
  const feel = e => { if (e.type === 'pointermove' && !on.has(e.pointerId)) return; for (const p of [...e.getCoalescedEvents?.() || [], e]) proof.cells.add(Math.min(CELLS[0] - 1, Math.max(0, Math.floor(p.clientX / w))) + CELLS[0] * Math.min(CELLS[1] - 1, Math.max(0, Math.floor(p.clientY / h)))); on.set(e.pointerId, [e.clientX, e.clientY]); proof.fingers = Math.max(proof.fingers, on.size); draw(); };
  const lift = e => { on.delete(e.pointerId); draw(); if (proof.cells.size >= all && !on.size) setTimeout(done, 500); };
  const done = () => { removeEventListener('pointerdown', feel, true); removeEventListener('pointermove', feel, true); removeEventListener('pointerup', lift, true); removeEventListener('pointercancel', lift, true); box.remove(); printed(); refresh?.felt?.(scene.hands); };
  addEventListener('pointerdown', feel, true); addEventListener('pointermove', feel, true); addEventListener('pointerup', lift, true); addEventListener('pointercancel', lift, true); draw();
}
function dial(canvas, s, x, y) {
  const g = canvas.getContext('2d'), r = canvas.width / 2, R = r - 10, whole = s.far.every(v => v > FULL); g.clearRect(0, 0, 2 * r, 2 * r); g.lineWidth = 2; g.strokeStyle = 'rgb(255 255 255/.22)'; g.beginPath(); g.arc(r, r, R, 0, 7); g.moveTo(r - R, r); g.lineTo(r + R, r); g.moveTo(r, r - R); g.lineTo(r, r + R); g.stroke();
  g.beginPath(); if (whole) g.arc(r, r, R, 0, 7); else s.far.forEach((v, n) => { const a = n / SECTORS * 2 * Math.PI, d = (v > FULL ? 1 : v) * R; g[n ? 'lineTo' : 'moveTo'](r + Math.cos(a) * d, r + Math.sin(a) * d); }); g.closePath(); g.fillStyle = whole ? 'rgb(40 210 120/.35)' : 'rgb(59 175 255/.28)'; g.strokeStyle = whole ? 'rgb(60 235 140)' : 'rgb(59 175 255)'; g.fill(); g.stroke();
  g.fillStyle = '#ffcf6b'; g.beginPath(); g.arc(r + x * R, r + y * R, 10, 0, 7); g.fill();
}
/** How each side of the controller is: on the machine or loose, its charge, and how it talks to the machine. */
function padCard() {
  const sides = [0, 1].map(n => el('div', { className: 'side' }, el('b', { textContent: _(n ? 'pad_right' : 'pad_left') }), el('span', { className: 'n' }), el('small'), el('em', { textContent: _('battery') })));
  const card = Object.assign(block(_('pad_state'), null, el('div', { className: 'sides' }, ...sides)), { className: 'ctl card pads' });
  card.state = () => { const p = padState; sides.forEach((one, n) => { const how = p && padSide(p, n); one.children[1].textContent = !p ? '…' : how === 'pad_off' ? '—' : `${num(n ? p.right : p.left)}%`; one.children[2].textContent = how ? _(how) : ''; one.classList.toggle('off', how === 'pad_off'); }); };
  card.state(); return card;
}
const padSide = (p, n) => ({ 2: 'pad_docked', 3: 'pad_wireless' })[p.bytes?.[9 + n]] || 'pad_off'; // measured: 2 on the machine, 3 through the receiver, 1 while it changes
function padPage() {
  paint(); if (step !== 'test') {
    const status = legion() && padCard(); page('controller', [status, ...tabs(...step === 'calibrate' ? calibrateBlocks() : step === 'buttons' ? buttonBlocks() : [...itemBlocks('pad').filter(b => b.group !== 'g_calibrate'), ...hello.controls.filter(c => c.facts?.length).map(c => { const list = facts(); list.fill(c.facts.map(([k, v]) => [says(k), v])); return block(_('firmware'), null, list); })])]);
    const show = step === 'buttons' && chosen && { on: [chosen], axes: [0, 0, 0, 0], lt: +(chosen === 'LT'), rt: +(chosen === 'RT') }; if (!catching) { scene.hands = show || null; scene.tested = () => false; }
    return { state: () => status?.state?.(), leave: () => { if (view !== 'pad') { scene.hands = null; test(false); chosen = null; catching = false; } } };
  }
  scene.tested = isTested; scene.wound = wound; printed(); const stick = n => { const c = el('canvas', { width: 220, height: 220 }), bars = ['←', '→', '↑', '↓'].map(a => el('div', { className: 'pull' }, el('b', { textContent: a }), el('i', {}, el('u'), el('s')), el('output'))), rest = el('small'); const one = el('div', { className: 'stick' }, c, el('div', {}, el('b', { textContent: _(n ? 'stick_right' : 'stick_left') }), ...bars, rest)); return Object.assign(one, { c, bars, rest }); };
  const sticks = [stick(0), stick(1)], pulls = ['LT', 'RT'].map(name => el('div', { className: 'pull big' }, el('b', { textContent: name }), el('i', {}, el('u'), el('s')), el('output'))), keys = el('div', { className: 'pressed' }), held = el('output'), count = el('output'), bar = el('div', { className: 'proof' }, el('i')), state = el('p'), follow = toggle(!!scene.follow, on => { scene.follow = on; scene.settle(); if (scene.star) scene.goal.tilt = on ? 1.565 : 1; if (on) send({ do: 'pad', zero: true }); });
  const card = (title, ...more) => Object.assign(block(title, null, ...more), { className: 'ctl card' }), both = card(_('s_calibrate_joystick'), el('div', { className: 'both' }, ...sticks)), triggers = card(_('s_calibrate_trigger'), ...pulls);
  /** The page goes to what the hands are on: the sticks, the triggers, or the buttons. Not while a finger is moving it, nor for what is being let go of. */
  let on = null, touched = -9e9; panel.onpointerdown = () => { touched = performance.now(); on = null; };
  let hot = {}; const follows = h => { const out = n => Math.hypot(h.axes[n], h.axes[n + 1]) > (hot.both ? .15 : .3), side = k => ['LT', 'RT', 'LB', 'RB', 'LT_END', 'RT_END'].includes(k);
    const now = { triggers: h.lt > (hot.triggers ? .02 : .05) || h.rt > (hot.triggers ? .02 : .05) || h.on.some(side), both: out(0) || out(2) || h.on.some(k => k === 'L3' || k === 'R3') }; now.keys = h.on.some(k => !side(k) && k !== 'L3' && k !== 'R3') || !now.triggers && !now.both && !!(h.touch || h.wheel);
    const fresh = ['triggers', 'both', 'keys'].find(k => now[k] && !hot[k]); hot = now; if (!fresh || performance.now() - touched < 1200) return; // only what has just been pressed moves the page: letting go never does
    const to = { triggers, both, keys }[fresh]; if (to === on) return; on = to; const a = to.getBoundingClientRect(), b = panel.getBoundingClientRect(); panel.scrollTo({ top: to === keys ? 0 : panel.scrollTop + a.top - b.top - Math.max(16, (b.height - a.height) / 2), behavior: scene.motion ? 'smooth' : 'auto' }); };
  const live = testing && el('div', { className: 'live' }, el('header', { className: 'row' }, state, count), bar, keys, el('p', { className: 'legend' }, ...['st_now', 'st_done', 'st_left'].map(k => el('span', { className: k, textContent: _(k) }))), el('div', { className: 'line' }, hello.fingers && el('button', { className: 'key main', textContent: _('screen_test'), onclick: paintScreen }), el('button', { className: 'key', textContent: _('test_again'), onclick: again })));
  const gyro = testing && legion() && card(_('g_gyro'), el('div', { className: 'line' }, held), el('div', { className: 'line' }, el('b', { textContent: _('drawing_follows') }), follow), el('div', { className: 'line' }, el('button', { className: 'key', textContent: _('center'), onclick: () => send({ do: 'pad', zero: true }) })));
  const status = legion() && padCard(); page('controller', [status, ...tabs(Object.assign(block(_('pad_test'), toggle(testing, test), testing && el('p', { textContent: _('pad_test_out') }), live), { className: 'ctl card' }), testing && both, testing && triggers, gyro)]);
  const list = needed(), chips = list.map(k => el('span', { textContent: named(k) })); keys.append(...chips);
  const fill = (row, v, end, rest) => { row.children[1].children[0].style.width = `${Math.min(1, v) * 100}%`; row.children[1].children[1].style.left = `${Math.min(1, end) * 100}%`; row.children[1].children[1].hidden = !end; row.classList.toggle('ok', end >= .97); row.children[2].textContent = `${num(Math.round(v * 100))}%${end ? `  ${_('reach')} ${num(Math.round(end * 100))}%` : ''}`; };
  const api = { state: () => status?.state?.(), leave: () => { panel.onpointerdown = null; scene.hands = null; if (view !== 'pad') { scene.follow = false; test(false); } }, felt(h) {
    if (!testing || !proof) return; if (h) follows(h); h ||= { on: [], axes: [0, 0, 0, 0], lt: 0, rt: 0 };
    sticks.forEach((one, n) => { const s = proof.sticks[n], [x, y] = h.axes.slice(n * 2); dial(one.c, s, x, y); [-x, x, -y, y].forEach((v, i) => fill(one.bars[i], Math.max(0, v), s.ends[i])); one.rest.textContent = s.rest ? _('rest_at', num(Math.round(Math.hypot(...s.rest) * 100))) : ''; });
    pulls.forEach((p, n) => fill(p, n ? h.rt : h.lt, proof.pulls[n].end));
    let done = 0; list.forEach((k, n) => { const ok = proved(k), now = h.on.includes(k) || k === 'LT' && h.lt > .05 || k === 'RT' && h.rt > .05 || k === 'PAD' && h.touch || k === 'ROLL' && h.wheel || k === 'SL' && Math.hypot(h.axes[0], h.axes[1]) > .3 || k === 'SR' && Math.hypot(h.axes[2], h.axes[3]) > .3; done += +ok; chips[n].className = now ? 'on' : ok ? 'ok' : ''; });
    count.textContent = `${done} / ${list.length}`; bar.firstChild.style.width = `${100 * done / list.length}%`; bar.classList.toggle('ok', done === list.length); state.textContent = _(done === list.length ? 'test_all_good' : 'test_to_go');
    held.textContent = h.held ? h.held.map(v => `${num(Math.round(v) || 0)}°`).join('   ') : '…';
  } };
  api.felt(scene.hands); return api;
}
// ───── the HUD: a panel over every window, and MangoHud in the games, with the same level and corner (hud.py) ─────
const HUD_PLACES = ['top-left', 'top-center', 'top-right', 'middle-left', null, 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'];
const HUD_BG = ['#000000', '#0d1117', '#1a1f2e', '#0b2a3a', '#2a0b1e', '#26262b', '#ffffff'], HUD_INK = ['#ffffff', '#d9d9d9', '#ffd23f', '#ffa02e', '#3ddc84', '#2ec5ff', '#ff5fb0', '#000000'];
const HUD_PLAIN = { hud_bg: '#000000', hud_alpha: 80, hud_text: '#ffffff', hud_graph: 'color', hud_scale: 100, hud_border: true, hud_border_color: '#ffffff', hud_border_alpha: 18, hud_margin: 4 };
let hudMixing = null, hudLate = 0;
function hudPage() {
  const keep = values => { config = { ...config, ...values }; send({ do: 'config', values }); rerender(); }, on = config.hud;
  const late = values => { config = { ...config, ...values }; clearTimeout(hudLate); hudLate = setTimeout(() => send({ do: 'config', values }), 150); };
  const small = (words, act, main) => el('button', { className: 'key' + (main ? ' main' : ''), textContent: _(words), onclick: act });
  // a color: the ones that come, the ones saved in TuxVolt, and one's own with the picker
  const colorRow = (key, presets) => {
    const mine = config[key] || presets[0], saved = config.colors || [], known = [...presets, ...saved.filter(c => !presets.includes(c))], lone = !known.includes(mine), open = hudMixing === key;
    const pot = c => el('button', { className: 'swatch', role: 'radio', ariaLabel: c, style: `--c:${c}`, ariaChecked: String(mine === c), ariaPressed: String(mine === c), onclick: () => { hudMixing = null; keep({ [key]: c }); } });
    const other = el('button', { className: 'swatch mix', role: 'radio', ariaLabel: _('light_color'), ariaChecked: String(lone || open), ariaPressed: String(lone || open), textContent: '+', onclick: () => { hudMixing = open ? null : key; rerender(); } });
    const out = [el('div', { className: 'keys', role: 'radiogroup' }, ...known.map(pot), other)];
    if (open) out.push(picker(mine, hex => late({ [key]: hex })), el('div', { className: 'tools' }, small('save', () => { const c = config[key]; hudMixing = null; keep({ colors: known.includes(c) ? saved : [...saved, c].slice(-24) }); }, true), saved.includes(mine) && small('erase', () => { hudMixing = null; keep({ colors: saved.filter(c => c !== mine), [key]: presets[0] }); })));
    return out;
  };
  const slider = (key, low, high, words) => { const out = el('output'), range = el('input', { type: 'range', min: low, max: high, step: 1, value: config[key], ariaLabel: _(words), oninput: () => { show(); late({ [key]: Math.round(+range.value) }); } }), show = () => { out.textContent = key === 'hud_margin' ? (+range.value === 0 ? _('hud_glued') : `${range.value} px`) : key.endsWith('alpha') && +range.value === 0 ? _('hud_clear') : `${range.value}%`; range.style.setProperty('--v', (range.value - low) / (high - low)); }; show(); return el('div', { className: 'rule' }, el('header', { className: 'row' }, el('b', { textContent: _(words) }), out), range); };
  const row = (words, ...inside) => el('div', { className: 'rule' }, el('b', { textContent: _(words) }), ...inside);
  const grid = el('div', { className: 'spots', role: 'radiogroup', ariaLabel: _('hud_place') }, ...HUD_PLACES.map(p => p ? el('button', { className: 'spot', role: 'radio', ariaChecked: String(p === config.hud_place), ariaLabel: _('hud_' + p.replace('-', '_')), title: _('hud_' + p.replace('-', '_')), disabled: !on, onclick: () => keep({ hud_place: p }) }, el('i')) : el('span', { className: 'spot screen' })));
  const level = choice(['fps', 'line', 'mid', 'full'], config.hud_level, v => keep({ hud_level: v }), v => _('hud_' + v));
  if (!on) [...level.children].forEach(b => b.disabled = true);
  panel.replaceChildren(el('h2', { textContent: _('hud') }),
    block(_('hud_title'), toggle(on, v => keep({ hud: v })), el('p', { className: 'note', textContent: _('hud_about') })),
    block(_('hud_level'), null, level, el('p', { className: 'note', textContent: _('hud_' + config.hud_level + '_about') })),
    block(_('hud_place'), null, grid, slider('hud_margin', 0, 48, 'hud_margin'), el('p', { className: 'note', textContent: _('hud_place_about') })),
    block(_('hud_look'), small('hud_reset', () => { hudMixing = null; keep(HUD_PLAIN); }),
      row('hud_bg', ...colorRow('hud_bg', HUD_BG)), slider('hud_alpha', 0, 100, 'hud_alpha'),
      row('hud_text', ...colorRow('hud_text', HUD_INK)),
      row('hud_graph', choice(['color', 'text'], config.hud_graph, v => keep({ hud_graph: v }), v => _('hud_graph_' + v))),
      slider('hud_scale', 40, 200, 'hud_scale'),
      el('div', { className: 'rule line' }, el('b', { textContent: _('hud_border') }), toggle(config.hud_border, v => keep({ hud_border: v }))),
      config.hud_border && row('hud_border_color', ...colorRow('hud_border_color', HUD_INK)), config.hud_border && slider('hud_border_alpha', 0, 100, 'hud_border_alpha'),
      el('p', { className: 'note', textContent: _('hud_look_about') })),
    block(_('hud_games'), null, el('p', { textContent: _(hello.mangohud ? 'hud_games_yes' : 'hud_games_no') }), el('p', { className: 'note', textContent: _('hud_games_when') })));
}
let tab = 'sensors';
function monitor() {
  const pick = choice(['sensors', 'processes', 'hud'], tab, v => { tab = v; rerender(); }, _);
  pick.classList.add('tabs');
  const inner = { sensors, processes, hud: hudPage }[tab]();
  panel.prepend(pick);
  return inner;
}
let late = 0, soon = 0;
/** A setting changed, here or elsewhere: only what looks different now is drawn again, the rest of the page is not touched. */
const face = node => node.outerHTML.replace(/ tabindex="[^"]*"/g, '') + [...node.querySelectorAll('input')].map(i => i.value).join();
function renew() {
  if (hand.busy()) { clearTimeout(soon); soon = setTimeout(renew, 250); return; }
  if (!PAGES[view] && view !== 'part') return;
  const page = view === 'part' ? part.split('.')[0] : view, old = [...panel.querySelectorAll('section.ctl')].filter(b => b.from), fresh = [...made(page), ...itemBlocks(page)].filter(b => b && (page !== 'pad' || b.group !== 'g_calibrate'));
  if (old.length !== fresh.length || old.some((b, n) => b.from !== fresh[n].from)) return rerender(); // a block came or went
  const back = hand.keep(); let any = false;
  const swap = (a, b) => { if (face(a) !== face(b)) { a.replaceWith(b); any = true; } };
  old.forEach((b, n) => { const rows = [...b.children], next = [...fresh[n].children]; b.group && rows.length === next.length ? rows.forEach((row, i) => swap(row, next[i])) : swap(b, fresh[n]); });
  if (any) back();
}
function rerender() {
  if (hand.busy()) { clearTimeout(late); late = setTimeout(rerender, 250); return; }  // not under the finger
  if (PAGES[view] || view === 'part') { const back = hand.keep(); refresh?.leave?.(); redrawn = true; try { refresh = view === 'part' ? partPage(part) : PAGES[view](); refresh?.now?.(); } finally { redrawn = false; } back(); }
}

// ───── the battery, the way the kernel offers it for every maker (hardware/firmware.py) ─────
function careBlock(c, set, said) {
  const v = c.value, go = (what, value) => { c.said = _('waiting'); set({ what, value }); }, near = (list, now) => [...new Set([...list, now].filter(x => x != null))].sort((a, b) => a - b);
  return each(block(_('battery_care'), null,
    v.types && el('div', { className: 'rule' }, el('b', { textContent: _('charge_how') }), choice(v.types.options, v.types.value, x => go('charge_type', x), x => _('ct_' + x))),
    v.end != null && el('div', { className: 'rule' }, el('b', { textContent: _('charge_level') }), choice(near([60, 70, 80, 90, 100], v.end), v.end, x => go('charge', x), x => `${x}%`)),
    v.start != null && el('div', { className: 'rule' }, el('b', { textContent: _('charge_start') }), choice(near([40, 50, 60, 70, 75, 85, 95], v.start).filter(x => x <= v.end - 5), v.start, x => go('charge_start', x), x => `${x}%`)),
    v.behaviour && el('div', { className: 'rule line' }, el('b', { textContent: _('charge_hold') }), toggle(v.behaviour.value !== 'auto', on => go('charge_behaviour', on ? (v.behaviour.options.includes('inhibit-charge') ? 'inhibit-charge' : 'inhibit-charge-awake') : 'auto'))),
    said));
}
// ───── the computer page: settings of the firmware and its updates ─────
/** Into the BIOS at the next start: pressed twice, because it restarts. */
function setupButton() {
  if (!hello.setup) return [];
  let sure = 0, since = 0; const b = el('button', { className: 'key', textContent: _('bios_open'), onclick: () => {
    if (performance.now() - since < 900) return; since = performance.now(); // a press that counts twice restarts nothing
    if (sure) { clearTimeout(sure); sure = 0; b.disabled = true; return send({ do: 'setup', sure: true }); }
    b.textContent = _('bios_sure'); b.classList.add('main'); sure = setTimeout(() => { sure = 0; b.textContent = _('bios_open'); b.classList.remove('main'); }, 6000);
  } });
  return [el('p', { className: 'note', textContent: _('bios_open_note') }), el('div', { className: 'tools' }, b)];
}
/** The BIOS: what it is, the way in, and what is worth changing in it. The names are the ones on its own screen, as the maker writes them. */
function biosPage() {
  const sheet = hello.profile?.find(([title]) => title === 'BIOS'), dl = facts(), known = maker()?.quiet, set = now?.graphics?.[0]?.memory, one = (name, words, value) => block(name, null, value && el('p', { className: 'note', textContent: value }), el('p', { textContent: words }));
  if (sheet) { dl.classList.add('sheet'); dl.fill(sheet[1]); }
  panel.replaceChildren(...[el('h2', { textContent: 'BIOS' }), card(el('p', { textContent: _('bios_what') }), ...setupButton()), sheet && card(dl),
    ...known ? [one('Charging Speed Selection', _('speed_bios_note')), one('UMA Frame Buffer Size', _('bios_uma'), set && _('bios_now', size(set))), one('Maximum Memory Data Clock Speed', _('bios_mem')), one('Core Number', _('bios_core'), _('bios_now', hello.cpu.cores || '')), block(_('settings'), null, el('p', { textContent: _('bios_leave') }), el('p', { textContent: _('bios_hands') }))] : []].filter(Boolean));
}
function firmwareBlocks() {
  const out = [];
  if (hello.firmware) {
    const rows = hello.firmware.devices.map(d => [d.name, d.update ? _('fw_update', d.version, d.update) : d.version]);
    out.push(block(_('fw_title'), hello.firmware.security && el('small', { className: 'tag', textContent: hello.firmware.security }), (d => (d.fill(rows), d))(facts())));
  }
  for (const f of hello.bios || []) {
    const rows = f.items.map(i => [i.label, i.value == null ? _('bios_locked') : i.kind === 'enumeration' || i.options.length ? i.value : i.low != null ? `${i.value} (${i.low}–${i.high})` : i.value]);
    out.push(block(_('bios_title', f.driver), f.reboot && el('small', { className: 'tag', textContent: _('bios_reboot') }), (d => (d.fill(rows), d))(facts()), el('p', { textContent: _('bios_note') })));
  }
  if (hello.peripherals?.length) out.push(block(_('devices_title'), null, (d => (d.fill(hello.peripherals.map(p => [`${_(p.kind)}`, `${p.name}  ${p.level != null ? p.level + '%' : ''}`])), d))(facts())));
  return out;
}

function computer() {
  const sheet = hello.profile?.length ? hello.profile : [[_('computer'), hello.facts]];
  const copy = el('button', { className: 'key', textContent: _('copy'), onclick: () => { send({ do: 'copy', text: [hello.machine.name, ...sheet.flatMap(([title, rows]) => ['', title, ...rows.map(r => '  ' + r.join(': '))])].join('\n') }); toast(_('copied')); } });
  panel.replaceChildren(el('h2', { textContent: hello.machine.name || _('computer') }), ...sheet.map(([title, rows]) => { const dl = facts(); dl.classList.add('sheet'); dl.fill(rows); return block(title, null, dl); }), el('div', { className: 'tools', style: 'margin-top:24px' }, copy), ...firmwareBlocks());
}

/** What this machine is called by whoever bought it, when its drawing is its own. */
const device = () => maker()?.called && [maker().called, (hello.cpu.full || hello.cpu.name || '').match(/Z\d( Extreme)?/)?.[0]].filter(Boolean).join(' ');
// ---- a color of one's own: the square says how strong and how light, the bar says which ----
const toHsv = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), v = Math.max(r, g, b), d = v - Math.min(r, g, b); return [d ? (v === r ? (g - b) / d + 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4) % 6 * 60 : 0, v ? d / v : 0, v]; };
const toHex = (h, s, v) => '#' + [5, 3, 1].map(n => { const k = (n + h / 60) % 6; return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
function picker(from, change) {
  let [h, s, v] = toHsv(from);
  const point = el('button', { className: 'dot', ariaLabel: _('light_color') }), square = el('div', { className: 'square' }, point), said = el('output'), hue = el('input', { type: 'range', className: 'hue', min: 0, max: 359, step: 1, value: Math.round(h), ariaLabel: _('light_color') });
  const show = () => { const hex = toHex(h, s, v), [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); square.style.setProperty('--h', toHex(h, 1, 1)); point.style.cssText = `left:${s * 100}%;top:${(1 - v) * 100}%;--c:${hex}`; said.textContent = `R ${r}   G ${g}   B ${b}   ${hex.toUpperCase()}`; return hex; };
  const told = () => change(show()), put = e => { const b = square.getBoundingClientRect(); s = Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)); v = 1 - Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)); told(); };
  square.addEventListener('pointerdown', e => { e.preventDefault(); square.setPointerCapture(e.pointerId); put(e); const move = m => put(m), end = () => { square.removeEventListener('pointermove', move); }; square.addEventListener('pointermove', move); square.addEventListener('pointerup', end, { once: true }); square.addEventListener('pointercancel', end, { once: true }); });
  point.addEventListener('nudge', e => { s = Math.min(1, Math.max(0, s + e.detail[0] * .025)); v = Math.min(1, Math.max(0, v + e.detail[1] * .025)); told(); });
  hue.addEventListener('input', () => { h = +hue.value; told(); });
  show(); return el('div', { className: 'picker' }, square, el('div', { className: 'rule' }, hue), said);
}
const ACCENTS = ['auto', '#ffa02e', '#ff6b2c', '#ff3b5c', '#e2001a', '#ff5fb0', '#b36bff', '#5f7dff', '#2ec5ff', '#17d4b6', '#3ddc84', '#a8e62e', '#ffd23f', '#ffffff'];
const FILMS = { turbo: 'Turbo', viridis: 'Viridis', plasma: 'Plasma', inferno: 'Inferno', magma: 'Magma', synthwave: 'Synthwave' }; // these are their names everywhere
const opened = new Set();  // the long lists the person opened
/** A long list shows its first two rows, the marked choice always among them; the button below shows all of it, and puts it away again. */
function folding(row, key) {
  const b = el('button', { className: 'key more', onclick: () => { if (!opened.delete(key)) opened.add(key); lay(); const card = row.closest('.card'); if (!opened.has(key) && card.getBoundingClientRect().top < panel.getBoundingClientRect().top) card.scrollIntoView({ block: 'start' }); } }), said = el('span'); b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>'; b.prepend(said);
  const lay = () => {
    const all = [...row.children]; all.forEach(c => c.classList.remove('away')); if (!row.clientWidth) return;
    const second = () => { let top = -99, lines = 0; return all.findIndex(c => { if (c.classList.contains('away')) return false; if (c.offsetTop > top + 12) { top = c.offsetTop; lines++; } return lines > 2; }); };
    const over = second(), open = opened.has(key); b.hidden = over < 0; said.textContent = _(open ? 'show_less' : 'show_all'); b.ariaExpanded = String(open); if (over < 0 || open) return;
    const on = all.findIndex(c => c.ariaChecked === 'true'); all.forEach((c, n) => c.classList.toggle('away', n >= over && n !== on)); for (let n = over - 1; n > 0 && second() >= 0; n--) all[n].classList.add('away');
  };
  let wide = 0; new ResizeObserver(() => { if (row.clientWidth !== wide) { wide = row.clientWidth; lay(); } }).observe(row); return b;
}
let mixing = null, stopAt = 0;  // which color is being mixed, and which one of the gradient
const support = () => send({ do: 'open', link: 'support' }), heart = () => { const s = el('i', { className: 'heart' }); s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.500 12.572 12 20l-7.500-7.428A5 5 0 1 1 12 6.006a5 5 0 1 1 7.500 6.572"/></svg>'; return s; };
/** Asked once, after some weeks of use. */
function invite() {
  const done = () => box.remove(), no = el('button', { className: 'key', textContent: _('sup_no'), onclick: done }), box = el('div', { id: 'ask', className: 'love' }, el('div', {}, heart(), el('h3', { textContent: _('sup_ask') }), el('p', { textContent: _('sup_d') }), el('div', { className: 'both' }, no, el('button', { className: 'key main', textContent: _('sup_yes'), onclick: () => { support(); done(); } }))));
  document.body.append(box); no.focus();
}
function settings() {
  let late = 0; const keep = values => { config = { ...config, ...values }; dress(); clearTimeout(late); late = setTimeout(() => send({ do: 'config', values }), 200); };
  const set = values => { clearTimeout(late); config = { ...config, ...values }; send({ do: 'config', values: { ...values, palette: config.palette, accent: config.accent, backdrop_color: config.backdrop_color, backdrop_light: config.backdrop_light } }); dress(); }, news = el('p', { className: 'note' }), bar = el('div', { className: 'bar', hidden: true }, el('i')), look = el('button', { className: 'key', textContent: _('look_now'), onclick: () => send({ do: 'update' }) });
  const again = (values, open) => { set(values); mixing = open; tint(); rerender(); }, small = (words, act, main) => el('button', { className: 'key' + (main ? ' main' : ''), textContent: _(words), onclick: act });
  // one color: the ones that come, the saved ones, and one's own
  const colorRow = (key, words, plain) => {
    const mine = config[key] || 'auto', known = [...ACCENTS, ...config.colors || []], lone = !known.includes(mine), kept = mixing === key ? key : null;
    const pot = c => el('button', { className: 'swatch', role: 'radio', ariaLabel: c, style: `--c:${c}`, ariaChecked: String(mine === c), ariaPressed: String(mine === c), onclick: () => again({ [key]: c }, kept) });
    const other = el('button', { className: 'swatch mix', role: 'radio', ariaLabel: _('light_color'), ariaChecked: String(lone), ariaPressed: String(lone), textContent: '+', onclick: () => { mixing = kept ? null : key; rerender(); } });
    const row = [el('div', { className: 'keys', role: 'radiogroup' }, el('button', { className: 'key', role: 'radio', textContent: words, ariaChecked: String(mine === 'auto'), onclick: () => again({ [key]: 'auto' }, null) }), ...known.slice(1).map(pot), other)]; row.push(folding(row[0], key));
    if (kept) row.push(picker(mine === 'auto' ? plain() : mine, hex => { [...row[0].children].forEach(c => c.ariaChecked = c.ariaPressed = String(c === other)); keep({ [key]: hex }); tint(); }), el('div', { className: 'tools' }, small('save', () => { const c = config[key]; again({ colors: known.includes(c) || c === 'auto' ? config.colors || [] : [...config.colors || [], c].slice(-24) }, null); }, true), (config.colors || []).includes(mine) && small('erase', () => again({ colors: config.colors.filter(c => c !== mine), [key]: 'auto' }, null))));
    return row;
  };
  const warm = at => () => '#' + color(at).map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  // behind the machine: small pictures of each, made one at a time
  const views = el('div', { className: 'film behind', role: 'radiogroup' }, ...BACKDROPS.map(name => el('button', { role: 'radio', ariaChecked: String((config.backdrop || 'contours') === name), onclick: e => { [...views.children].forEach(c => c.ariaChecked = String(c === e.currentTarget)); set({ backdrop: name }); } }, el('canvas', { width: 156, height: 96 }), _('bd_' + name))));
  let turn = 0; const draw = (n, mine) => { const c = views.children[n]?.firstChild; if (!c?.isConnected || mine !== turn) return; scene.sample(BACKDROPS[n], c, !!config.backdrop_full); requestAnimationFrame(() => draw(n + 1, mine)); }; setTimeout(() => draw(0, turn), 60);
  const place = choice([false, true], !!config.backdrop_full, v => { set({ backdrop_full: v }); draw(0, ++turn); }, v => _(v ? 'bd_full' : 'bd_under'));
  const force = el('input', { type: 'range', min: .2, max: 2, step: .05, value: config.backdrop_light ?? 1, ariaLabel: _('s_night_strength'), oninput: () => { felt2(); keep({ backdrop_light: +force.value }); } }), much = el('output'), felt2 = () => { much.textContent = `${num(force.value * 100)}%`; force.style.setProperty('--v', (force.value - .2) / 1.8); }; felt2();
  // the colors of the heat
  const own = config.gradients || [], real = config.palette === 'auto' ? forMaker(hello.machine.maker) : config.palette, band = list => `background:linear-gradient(90deg,${list.join()})`;
  const strip = (name, words) => el('button', { role: 'radio', ariaChecked: String(config.palette === name), onclick: () => { stopAt = 0; again({ palette: name }, mixing === 'heat' && /^#/.test(name) ? 'heat' : null); scene.pulse(); } }, el('i', { style: band(listOf(name === 'auto' ? forMaker(hello.machine.maker) : name)) }), words);
  const loose = /^#/.test(config.palette) && !own.includes(config.palette);
  const mix = el('button', { className: 'mix', role: 'radio', ariaChecked: String(loose), onclick: () => { if (mixing === 'heat') mixing = null; else { mixing = 'heat'; stopAt = 0; if (!/^#/.test(config.palette)) set({ palette: listOf(real).join() }); } rerender(); } }, el('i', { textContent: '+', style: loose ? band(listOf(real)) : '' }), _('own_gradient'));
  const film = [el('div', { className: 'film', role: 'radiogroup' }, strip('auto', _('auto_color')), ...Object.keys(PALETTES).map(name => strip(name, FILMS[name] || _('film_' + name))), ...own.map((g, n) => strip(g, `${_('own_gradient')} ${n + 1}`)), mix)]; film.push(folding(film[0], 'film'));
  if (mixing === 'heat' && /^#/.test(config.palette)) {
    let list = listOf(config.palette); stopAt = Math.min(stopAt, list.length - 1);
    const wide = el('i', { className: 'band', style: band(list) }), pots = el('div', { className: 'keys', role: 'radiogroup' }, ...list.map((c, n) => el('button', { className: 'swatch', role: 'radio', ariaLabel: `${n + 1}`, style: `--c:${c}`, ariaChecked: String(n === stopAt), ariaPressed: String(n === stopAt), onclick: () => { stopAt = n; rerender(); } })));
    film.push(wide, el('div', { className: 'rule bare2 many' }, el('b', { textContent: _('how_many_colors') }), choice([2, 3, 4, 5, 6, 7, 8], list.length, n => { stopAt = Math.min(stopAt, n - 1); again({ palette: recount(list, n).join() }, 'heat'); }, String)), pots,
      picker(list[stopAt], hex => { list = list.map((c, n) => n === stopAt ? hex : c); pots.children[stopAt].style.setProperty('--c', hex); wide.style.cssText = band(list); keep({ palette: list.join() }); }),
      el('div', { className: 'tools' }, small('save', () => again({ gradients: own.includes(config.palette) ? own : [...own, config.palette].slice(-24) }, null), true), own.includes(config.palette) && small('erase', () => again({ gradients: own.filter(g => g !== config.palette), palette: 'auto' }, null))));
  }
  const part = words => el('h3', { className: 'part', textContent: _(words) });
  const love = hello.support !== false && el('section', { className: 'ctl card love' }, heart(), el('div', {}, el('b', { textContent: _('sup') }), el('p', { className: 'note', textContent: _('sup_d') })), el('button', { className: 'key', textContent: _('sup_yes'), onclick: support }));
  panel.replaceChildren(el('h2', { textContent: _('settings') }), ...[love].filter(Boolean), ...(hello.tray == null ? [] : [block(_('tray'), toggle(hello.tray, on => { hello.tray = on; send({ do: 'tray', on }); }), el('p', { className: 'note', textContent: _('tray_note') }), ...(hello.gnome ? [el('div', { className: 'tools' }, el('button', { className: 'key', textContent: 'GNOME: AppIndicator', onclick: () => send({ do: 'open', link: 'appindicator' }) }))] : []))]), part('look'), block(_('accent'), null, ...colorRow('accent', _('accent_auto'), warm(.8))), block(_('film'), null, ...film), block(_('backdrop'), null, place, views, folding(views, 'backdrop')), block(_('backdrop_color'), null, ...colorRow('backdrop_color', _('film'), warm(.5))), el('section', { className: 'ctl card' }, el('div', { className: 'rule bare2' }, el('header', { className: 'row' }, el('b', { textContent: `${_('backdrop')}: ${_('s_night_strength').toLowerCase()}` }), much), force)), block(_('form'), null, choice(['auto', ...FORMS], config.form || 'auto', v => { set({ form: v }); built = ''; receive({ now }); scene.pulse(); }, v => v === 'auto' ? device() || _('form_auto') : _(v))), block(_('motion'), toggle(config.motion, v => { set({ motion: v }); poses(view); })),
    part('readings'), block(_('every'), choice([.5, 1, 2, 5], config.every, v => set({ every: v }), v => `${num(v, v < 1 ? 1 : 0)} s`)), block(_('temperature'), choice([false, true], !!config.fahrenheit, v => set({ fahrenheit: v }), v => v ? 'Fahrenheit °F' : 'Celsius °C')),
    part('system'), block(_('updates'), toggle(config.updates, v => set({ updates: v })), el('div', { className: 'rule line' }, el('b', { textContent: _('test_builds') }), toggle(!!config.test_builds, v => set({ test_builds: v }))), el('div', { className: 'tools' }, look, news), bar), block(`TuxVolt ${hello.version}`, null, el('p', { textContent: _('about') }), el('p', { textContent: _('independent'), style: 'margin:8px 0' }), el('p', { textContent: _('no_warranty') }), el('div', { className: 'tools' }, ...['website', 'code', 'report'].map(l => el('button', { className: 'key', textContent: _(l), onclick: () => send({ do: 'open', link: l }) })))));
  return { now: () => {}, update(u) { const busy = ['looking', 'downloading', 'installing'].includes(u.state); look.textContent = _(u.state === 'ready' ? 'install' : 'look_now'); look.disabled = busy; look.classList.toggle('main', u.state === 'ready'); news.textContent = !u.state ? '' : (u.state === 'other' ? _('updates_other') : _('update_' + u.state, u.version)) + (busy && u.progress != null ? ` ${num(100 * u.progress)}%` : ''); bar.hidden = !busy; bar.classList.toggle('busy', u.progress == null); bar.style.setProperty('--v', u.progress ?? 0); } };
}

// ---- the gear plugged in: keyboard, mouse, headset, controller (gear.py) ------------------------

let gearList = [];
const GEAR_ICONS = { keyboard: '<rect x="2.500" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7 14h10"/>', mouse: '<rect x="6.500" y="3" width="11" height="18" rx="5.500"/><path d="M12 7v3"/>',
  earbuds: '<path d="M7 4a3.500 3.500 0 0 1 3.500 3.500V13H8a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2zM7 13v7M17 4a3.500 3.500 0 0 0-3.500 3.500V13H16a3 3 0 0 0 3-3V6a2 2 0 0 0-2-2zM17 13v7"/>',
  gamepad: '<path d="M7 8h10a5 5 0 0 1 5 5.200c0 3-1 4.800-2.600 4.800S16.500 15.500 15 15H9c-1.500 0-2.800 3-4.400 3S2 16.200 2 13.200A5 5 0 0 1 7 8z"/><path d="M7 11v3M5.500 12.500h3M16 12h.01M18 13.500h.01"/>', other: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 12h6"/>' };
/** The gear, below the parts of the machine: each one opens its own page. */
function gearShelf() {
  const box = $('#dock section.gear'); if (!box) return;
  box.hidden = !gearList.length;
  box.replaceChildren(el('small', { textContent: _('gear') }), ...gearList.map((g, n) => { const b = el('button', { onclick: () => go('gear', n), ariaLabel: g.name }); b.dataset.page = 'gear'; b.dataset.part = n; b.innerHTML = `<svg viewBox="0 0 24 24">${GEAR_ICONS[g.kind] || GEAR_ICONS.other}</svg>`; b.append(el('span', { textContent: g.name.replace(/^ROG /, '') })); return b; }));
  light();
}
let mouseState = null;
/** The mouse, as Armoury Crate shows it: profile, the DPI steps with their colours, polling rate, lights and sleep. */
function mouseBlocks() {
  const m = mouseState, change = c => send({ do: 'mouse', change: c });
  if (!m) return block(_('gear_setup'), null, el('p', { className: 'note', textContent: _('gear_mouse_reading') }));
  if (m.denied) return block(_('gear_setup'), null, el('p', { className: 'note', textContent: _(m.command ? 'gear_denied_home' : 'gear_denied') }), m.command && el('pre', { className: 'command', textContent: m.command }), m.command && el('div', { className: 'tools' }, el('button', { className: 'key', textContent: _('gear_copy'), onclick: () => navigator.clipboard?.writeText(m.command).then(() => toast(_('gear_copied'))) })));
  if (m.missing || m.error) return block(_('gear_setup'), null, el('p', { className: 'note', textContent: _('gear_mouse_silent') }));
  const dpiRow = (v, n) => {
    const out = el('output', { textContent: num(v) }), pick = el('input', { type: 'color', value: m.dpi_colors?.[n] || '#ffffff', ariaLabel: _('light_color'), onchange: () => change({ dpi: [n, +range.value, pick.value] }) });
    const range = el('input', { type: 'range', min: 100, max: 19000, step: 50, value: v, ariaLabel: `DPI ${n + 1}`, oninput: () => { out.textContent = num(+range.value); range.style.setProperty('--v', (range.value - 100) / 18900); clearTimeout(range.wait); range.wait = setTimeout(() => change({ dpi: [n, +range.value, pick.value] }), 400); } });
    range.style.setProperty('--v', (v - 100) / 18900);
    return el('div', { className: 'rule line dpi' + (n + 1 === m.dpi_slot ? ' on' : '') }, pick, el('b', { textContent: `${n + 1}` }), range, out);
  };
  const zone = m.lights?.logo || Object.values(m.lights || {})[0] || { mode: 'static', color: '#ff0000', brightness: 100 };
  let where = 'all';
  const lightChange = more => change({ lights: { zone: where, mode: zone.mode, color: zone.color, brightness: zone.brightness, ...more } });
  const bright = el('input', { type: 'range', min: 0, max: 100, value: zone.brightness, ariaLabel: _('gear_brightness'), oninput: () => { bright.style.setProperty('--v', bright.value / 100); clearTimeout(bright.wait); bright.wait = setTimeout(() => { zone.brightness = +bright.value; lightChange({}); }, 300); } });
  bright.style.setProperty('--v', zone.brightness / 100);
  return [
    block(_('gear_profile'), null, choice([0, 1, 2, 3, 4], m.profile, v => change({ profile: v }), v => `${v + 1}`)),
    block('DPI', el('output', { textContent: m.dpi?.[m.dpi_slot - 1] ? `${num(m.dpi[m.dpi_slot - 1])}` : '' }), ...(m.dpi || []).map(dpiRow)),
    block(_('gear_rate'), null, choice([250, 500, 1000], m.rate, v => change({ rate: v }), v => `${v} Hz`),
      el('div', { className: 'rule line' }, el('b', { textContent: _('gear_angle_snap') }), toggle(m.angle_snap, v => change({ angle_snap: v })))),
    block(_('gear_lights'), el('input', { type: 'color', value: zone.color, ariaLabel: _('light_color'), onchange: e => { zone.color = e.target.value; lightChange({}); } }),
      choice(['all', 'logo', 'wheel', 'underglow'], 'all', v => { where = v; }, v => _('gear_zone_' + v)),
      choice(['static', 'breathing', 'cycle', 'rainbow', 'react', 'comet', 'battery', 'off'], zone.mode, v => { zone.mode = v; lightChange({}); }, v => _('gear_mode_' + v)), bright),
    m.battery != null && block(_('gear_energy'), null, el('small', { textContent: _('gear_sleep') }), choice([1, 2, 3, 5, 10, 0], m.sleep, v => change({ energy: { sleep: v, low_warning: m.low_warning ?? 20 } }), v => v ? `${v} min` : _('gear_never')),
      el('small', { textContent: _('gear_low_warning') }), choice([0, 10, 20, 30, 50], m.low_warning, v => change({ energy: { sleep: m.sleep ?? 10, low_warning: v } }), v => v ? `${v}%` : _('gear_never'))),
  ];
}
/** One piece of gear: how it is connected, its battery and where it is set up. */
function gearPage() {
  const g = gearList[part]; if (!g) { panel.replaceChildren(); return {}; }
  const facts = card(el('dl', { className: 'facts' }, ...[[_('gear_link'), g.links.join(' · ')], [_('battery'), (g.kind === 'mouse' && mouseState?.battery != null ? mouseState.battery : g.battery) == null ? '—' : `${num(g.kind === 'mouse' && mouseState?.battery != null ? mouseState.battery : g.battery)}%${g.kind === 'mouse' && mouseState?.charging ? ' ⚡' : ''}`]].map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v })))));
  const more = { keyboard: () => block(_('gear_setup'), null, el('p', { className: 'note', textContent: _('gear_keyboard_note') }), el('div', { className: 'tools' }, el('button', { className: 'key main', textContent: _('gear_open_site'), onclick: () => send({ do: 'gear_site' }) }))),
    mouse: () => mouseBlocks(),
    earbuds: () => block(_('gear_setup'), null, el('p', { className: 'note', textContent: _('gear_earbuds_note') })),
    gamepad: () => block(_('gear_setup'), null, el('p', { className: 'note', textContent: _('gear_gamepad_note') })) }[g.kind];
  if (scene.gearKind !== g.kind) { scene.showGear(g.kind); scene.gearKind = g.kind; }
  if (g.kind === 'mouse' && !mouseState) send({ do: 'mouse' });
  const hint = ['keyboard', 'mouse'].includes(g.kind) && el('p', { className: 'note', textContent: _('gear_try') });
  panel.replaceChildren(el('h2', { textContent: g.name }), facts, ...[more?.()].flat().filter(Boolean), hint || '');
  return {};
}

// ---- moving between them ---------------------------------------------------

const PAGES = { gear: gearPage, machine: null, fans: fansPage, battery: batteryPage, lights: lightsPage, pad: padPage, monitor, computer, bios: biosPage, settings };
const ICONS = { bios: '<rect x="6" y="4" width="12" height="16" rx="1.500"/><path d="M3 7h3M3 10.300h3M3 13.700h3M3 17h3M18 7h3M18 10.300h3M18 13.700h3M18 17h3M9 7.500v.1"/>', pad: '<path d="M7 8h10a5 5 0 0 1 5 5.200c0 3-1 4.800-2.600 4.800S16.500 15.500 15 15.500H9C7.500 15.500 6.200 18 4.600 18S2 16.200 2 13.200A5 5 0 0 1 7 8z"/><path d="M8 10.500v3M6.500 12h3M16 11v.1M18 13v.1"/>', cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M10 10h4v4h-4zM9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>', gpu: '<rect x="2" y="6" width="20" height="11" rx="2"/><circle cx="9" cy="11.500" r="2.600"/><circle cx="16" cy="11.500" r="2.600"/><path d="M5 17v3"/>', memory: '<rect x="2" y="7" width="20" height="9" rx="1"/><path d="M6 10v3M10 10v3M14 10v3M18 10v3M5 16v3M9 16v3M15 16v3M19 16v3"/>', disk: '<rect x="3" y="8" width="18" height="8" rx="1.500"/><path d="M6 11h4v2H6zM13 11h5v2h-5z"/>', card: '<path d="M6 3h8l4 4v14H6z"/><path d="M9 6v3M12 6v3"/>', net: '<path d="M3 9a14 14 0 0 1 18 0M6 12.500a9 9 0 0 1 12 0M9 16a4.500 4.500 0 0 1 6 0M12 19.500v.1"/>', computer: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.6v.1"/>', machine: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>', fans: '<circle cx="12" cy="12" r="2"/><path d="M12 10c0-4 1-7 4-7 2 0 3 2 2 4l-4 4M14 12c4 0 7 1 7 4 0 2-2 3-4 2l-4-4M12 14c0 4-1 7-4 7-2 0-3-2-2-4l4-4M10 12c-4 0-7-1-7-4 0-2 2-3 4-2l4 4"/>', battery: '<rect x="2" y="7" width="17" height="10" rx="2"/><path d="M22 11v2M6 10v4M10 10v4"/>', lights: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.900 4.900l1.400 1.400M17.700 17.700l1.400 1.400M19.100 4.900l-1.400 1.400M6.300 17.700l-1.400 1.400"/>', monitor: '<path d="M3 12h4l3-8 4 16 3-8h4"/>', settings: '<circle cx="12" cy="12" r="3"/><path d="M10.24 5.12L10.52 2.52L13.48 2.52L13.76 5.12L15.62 5.89L17.66 4.25L19.75 6.34L18.11 8.38L18.88 10.24L21.48 10.52L21.48 13.48L18.88 13.76L18.11 15.62L19.75 17.66L17.66 19.75L15.62 18.11L13.76 18.88L13.48 21.48L10.52 21.48L10.24 18.88L8.38 18.11L6.34 19.75L4.25 17.66L5.89 15.62L5.12 13.76L2.52 13.48L2.52 10.52L5.12 10.24L5.89 8.38L4.25 6.34L6.34 4.25L8.38 5.89z"/>' };
/** A page only shows up when this machine has something for it. */
const HAS = { bios: () => hello.setup, pad: () => hello.controls.some(c => c.id === 'controller'), fans: () => now?.fans?.length || hello.controls.some(c => c.kind === 'asus' && Object.keys(c.value.fans).length), battery: () => now?.battery || hello.controls.some(c => ['switch', 'care'].includes(c.kind)), lights: () => hello.controls.some(c => c.kind === 'range' || c.kind === 'items' || c.kind === 'asus' && (c.value.lights.length || Object.keys(c.value.settings).some(n => SCREEN.includes(n)))) };
/** Below the pages, the parts of this machine: each with its drawing, its numbers and what can be changed in it. */
const has = p => p in PAGES && (!HAS[p] || HAS[p]());
function loveButton() { const b = el('button', { className: 'love', ariaLabel: _('sup'), onclick: support }); b.append(heart().firstChild, el('span', { textContent: _('sup_yes') })); return b; }
function pageButton(p) { const words = p === 'bios' ? 'BIOS' : _({ machine: 'home', lights: 'screen_lights', pad: 'controller' }[p] || p), b = el('button', { onclick: () => go(p), ariaLabel: words }); b.dataset.page = p; b.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[p]}</svg>`; b.append(el('span', { textContent: words })); return b; }
/** The parts, in the order of what matters in a machine: what thinks, what draws, what remembers, what keeps, what feeds and cools, what shows and what is held, and last what starts it all. */
const RANK = ['cpu', 'gpu', 'memory', 'disk', 'card', 'battery', 'fans', 'lights', 'pad', 'net', 'bios', 'computer'];
function shelf() {
  const all = order().filter(id => scene.parts[id] || id.startsWith('net.')), box = $('#dock section'); if (!box || box.dataset.all === all.join() + hello.controls.length) return; box.dataset.all = all.join() + hello.controls.length;
  const asus = hello.controls.some(c => c.kind === 'asus'), pages = ['battery', 'fans', 'lights', 'pad', 'bios', 'computer'].filter(p => has(p) && (!['battery', 'fans'].includes(p) || !all.includes(p) || p === 'fans' && asus));
  const rank = id => { const kind = id.startsWith('disk.mmc') ? 'card' : id.split('.')[0]; return RANK.indexOf(kind) * 100 + (all.indexOf(id) + 1) / 10 + (all.includes(id) ? 0 : .05); };
  const items = [...all, ...pages].sort((a, b) => rank(a) - rank(b));
  box.replaceChildren(el('small', { textContent: _('parts') }), ...items.map((id, n) => { if (pages.includes(id) && (!all.includes(id) || items.indexOf(id) !== n)) return pageButton(id); const kind = id.split('.')[0], words = tell(id)?.title || _(kind === 'net' ? 'network' : kind), b = el('button', { onclick: () => go('part', id), ariaLabel: words }); b.dataset.part = id; b.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[id.startsWith('disk.mmc') ? 'card' : kind]}</svg>`; b.append(el('span', { textContent: words })); return b; }));
  light();
}
function go(where, id = null) {
  poses(where);
  if (where === 'battery' && scene.parts.battery && !$('#dock [data-page=battery]')) return go('part', 'battery');
  if (where === view && id === part) { if (where === 'machine') scene.focus(null); return; }
  const left = refresh; refresh = null; view = where; part = id; left?.leave?.(); body.dataset.view = where; panel.scrollTop = 0;
  back.hidden = where !== 'part'; back.lastChild.textContent = _('overview');
  if (where === 'part') { scene.focus(id); refresh = partPage(id); } else if (where === 'machine') { scene.focus(null); } else { scene.focus(where === 'bios' && scene.parts.bios ? 'bios' : null, where); refresh = PAGES[where](); }
  refresh?.now?.(); light(); if (where !== 'machine') { panel.focus({ preventScroll: true }); send({ do: 'page', page: where, part: id }); }
}
// back to the whole machine: the button, Esc, the back button of a mouse, Alt+Left, and a pinch that closes past the end
/** Wherever a finger left it, one touch puts it straight again; the other shows its back. */
function center() { scene.zoom = 1; scene.flip(false); }
const caption = (q, words) => { const b = $(q); b.ariaLabel = words; if (!hello.fingers) b.title = words; };
scene.moved = on => { $('#center').hidden = !on; if (texts.see_back) caption('#flip', _(scene.flipped ? 'see_front' : 'see_back')); };
/** What each page has in the corner of the drawing: straight again, the other side, and the turning by itself that stops and goes on. */
function poses(where) {
  $('#flip').hidden = !scene.product?.back || !['machine', 'lights', 'pad'].includes(where); $('#spin').hidden = !scene.product?.back || where !== 'machine' || config.motion === false;
  caption('#center', _('center')); spins(); scene.astray = null;
}
function spins() { scene.parked = config.spin === false; $('#spin').classList.toggle('off', scene.parked); caption('#spin', _(scene.parked ? 'spin_go' : 'spin_stop')); }
$('#spin').onclick = () => { config.spin = config.spin === false; send({ do: 'config', values: { spin: config.spin } }); spins(); if (config.spin) scene.calm = 60; else scene.stay(); };
$('#center').onclick = center; $('#flip').onclick = () => { scene.zoom = 1; scene.flip(); scene.moved(scene.flipped); };
const back = $('#back');
back.addEventListener('click', () => go('machine'));
scene.back = () => go('machine');
addEventListener('mouseup', e => { if (e.button === 3 && trying() !== 'mouse') go('machine'); });
// on the page of a keyboard or a mouse, what is pressed lights on its drawing (and does not leave the page)
const trying = () => view === 'gear' && ['keyboard', 'mouse'].includes(gearList[part]?.kind) ? gearList[part].kind : null;
addEventListener('keydown', e => { if (trying() === 'keyboard') scene.pressGear(e.code, true); }, true);
addEventListener('keyup', e => { if (trying() === 'keyboard') scene.pressGear(e.code, false); }, true);
addEventListener('mousedown', e => { if (trying() === 'mouse') scene.pressGear(e.button, true); }, true);
addEventListener('mouseup', e => { if (trying() === 'mouse') scene.pressGear(e.button, false); }, true);
addEventListener('wheel', e => { if (trying() !== 'mouse') return; scene.pressGear(1, true); clearTimeout(scene.wheelOff); scene.wheelOff = setTimeout(() => scene.pressGear(1, false), 160); }, { passive: true });
for (const kind of ['touchmove', 'gesturestart', 'gesturechange']) addEventListener(kind, e => { if (kind !== 'touchmove' || e.touches.length > 1) e.preventDefault(); }, { passive: false });  // a pinch never zooms the page: only the 3D
addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
/** The wheel of the controller comes as the one of a mouse: while it is tried it turns in the drawing, and moves nothing else. */
let fingerAt = -9e9; for (const kind of ['pointerdown', 'pointermove', 'pointerup', 'touchmove']) addEventListener(kind, e => { if (e.pointerType !== 'mouse' || e.buttons || kind !== 'pointermove') fingerAt = performance.now(); }, { capture: true, passive: true }); // a finger dragging the page is not the wheel
addEventListener('wheel', e => { if (!testing || view !== 'pad' || !legion() || !e.deltaY || performance.now() - fingerAt < 700) return; e.preventDefault(); e.stopPropagation(); const way = -Math.sign(e.deltaY); scene.rolled(way); felt({ on: [], axes: [0, 0, 0, 0], lt: 0, rt: 0, ...scene.hands, wheel: way }); }, { passive: false, capture: true });
/** The bar at the side, whole or only its icons: two taps on it, or the arrow on its edge. */
function slim() { config = { ...config, slim: !config.slim }; body.classList.toggle('slim', config.slim); send({ do: 'config', values: { slim: config.slim } }); resized = true; setTimeout(() => { resized = true; }, 380); }
let tapped = 0, pressed = null; // the presses themselves are counted: the clicks of a finger come late, or not at all
$('#dock').addEventListener('pointerdown', e => { pressed = [e.clientX, e.clientY]; });
addEventListener('pointerup', e => {
  if (!pressed) return; const still = Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) < 24; pressed = null; if (!still) { tapped = 0; return; }
  const when = performance.now(), twice = when - tapped < 650; tapped = twice ? 0 : when; if (twice) slim();
}, true);
function light() { const b = (view === 'gear' && $(`#dock button[data-page=gear][data-part="${part}"]`)) || (view === 'part' && [...document.querySelectorAll('#dock [data-part]')].find(o => o.dataset.part === part)) || $(`#dock button[data-page=${view === 'part' ? 'machine' : view}]`), i = $('#dock>i'); if (!b) return; document.querySelectorAll('#dock button').forEach(o => o.toggleAttribute('aria-current', o === b)); requestAnimationFrame(() => { i.style.transform = `translateY(${b.offsetTop}px)`; i.style.height = `${b.offsetHeight}px`; b.scrollIntoView({ block: 'nearest' }); }); }
let gone; const toast = words => { const t = $('#toast'); t.textContent = words; t.classList.add('on'); clearTimeout(gone); gone = setTimeout(() => t.classList.remove('on'), 2600); };

function modes() {
  const c = hello.controls.find(c => c.id === 'profile'), row = $('#modes');
  row.replaceChildren(...(c ? c.options.map(o => el('button', { role: 'radio', ariaChecked: String(c.value === o), textContent: _(o), onclick: () => { if (c.value !== o) { scene.pulse(); send({ do: 'control', id: 'profile', value: o }); } } })) : []));
}
/** The colors of the letters come from the same palette as the machine. */
function dress() {
  pick(config.palette === 'auto' ? forMaker(hello.machine.maker) : config.palette); scene.backdrop(config.backdrop || 'contours', /^#/.test(config.backdrop_color) ? config.backdrop_color : '', config.backdrop_light ?? 1, !!config.backdrop_full); scene.motion = config.motion !== false; body.classList.toggle('still', !scene.motion); still = -1; due = true;
}
let still = 0;
function tint() { const s = document.documentElement.style, light = color(.8); s.setProperty('--light', css(.8)); s.setProperty('--warm', css(.6)); s.setProperty('--cold', css(.26)); const b = /^#/.test(config.backdrop_color) ? [1, 3, 5].map(i => parseInt(config.backdrop_color.slice(i, i + 2), 16) / 255 * .4) : color(.02); s.setProperty('--back', `rgb(${b.map(v => Math.round(v * 46)).join(' ')})`); s.setProperty('--on', light[0] * .3 + light[1] * .6 + light[2] * .1 > .45 ? '#140b06' : '#fff');
  if (/^#[0-9a-f]{6}$/.test(config.accent || '')) { const [r, g, b2] = [1, 3, 5].map(i => parseInt(config.accent.slice(i, i + 2), 16) / 255); s.setProperty('--light', config.accent); s.setProperty('--on', r * .3 + g * .6 + b2 * .1 > .45 ? '#140b06' : '#fff'); } }

// ---- what the program says -------------------------------------------------

let built = '';
function receive(message) {
  due = true;
  if (message.hello) {
    hello = message.hello; config = hello.config; texts = hello.texts; digits = {}; body.classList.toggle('fingers', !!hello.fingers); if (hello.fingers) { hand.bare(); scene.budget = 1.7e6; scene.resize(); } document.documentElement.lang = hello.language.replace('_', '-'); document.documentElement.dir = /^(ar|fa|he|ur)/.test(hello.language) ? 'rtl' : 'ltr';
    $('#who h1').textContent = hello.machine.name || hello.system.host || _('computer'); $('#who p').textContent = [hello.system.system, hello.system.kernel].filter(Boolean).join('   ');
    const top = ['machine', 'monitor'].filter(has).map(pageButton); $('#dock').append(...top, el('section'), el('section', { className: 'gear' }), el('section', { className: 'end' }, pageButton('settings'), ...hello.support !== false ? [loveButton()] : [])); gearShelf(); paint(); if (hello.invite) invite();
    const fold = el('button', { id: 'fold', ariaLabel: _('side_bar'), onclick: e => { e.stopPropagation(); slim(); } }); fold.innerHTML = '<svg viewBox="0 0 24 24"><path d="M14 6l-6 6 6 6"/></svg>'; $('#dock').after(fold); body.classList.toggle('slim', !!config.slim);
    dress(); modes(); light();
  }
  if (message.now) {
    now = message.now; beat = performance.now(); if ('cover' in now) scene.covered(now.cover);
    remember('cpu', now.cpu.load); remember('memory', now.memory.load); remember('battery', now.battery?.watts); now.fans.forEach((f, n) => remember('fan.' + n, f[1])); now.graphics.forEach(g => remember('gpu.' + g.card, g.load ?? 0)); now.disks.forEach(d => remember('disk.' + d.name, d.load)); now.network.forEach(n => { remember(`net.${n.name}.received`, n.received); remember(`net.${n.name}.sent`, n.sent); });
    const info = { threads: hello.cpu.threads, efficient: hello.cpu.efficient, graphics: now.graphics.map(g => g.card), joined: !!now.graphics[0]?.inside, disks: now.disks.map(d => d.name), battery: !!now.battery, net: now.network[0]?.name, fans: now.fans.length }, same = JSON.stringify(info);
    if (same !== built) { built = same; queueMicrotask(() => { poses(view); shelf(); light(); paint(); }); scene.build(form(), { ...info, product: (config.form || 'auto') === 'auto' ? hello.machine.product : null }); resized = true; }
    scene.feed(now); scene.history(history.cpu); tagAll(); refresh?.now?.();
  }
  if (message.control) { const c = hello.controls.find(c => c.id === message.control.id); if (c) { const said = c.said || '', changed = JSON.stringify(c.value) !== JSON.stringify(message.control.value); Object.assign(c, { value: message.control.value, said: ['asus', 'hhd', 'powerstation'].includes(c.kind) && message.control.worked ? _('asus_done') : message.control.worked === false ? _('did_not_take') : message.control.note ? _('holding_back', message.control.note) : '' }); if (message.control.worked === false) toast(_('did_not_take')); modes(); paint(); if (['fans', 'battery', 'lights', 'pad', 'part'].includes(view) && (changed || 'worked' in message.control || said !== c.said) && c.kind !== 'range') ['asus', 'hhd', 'buttons'].includes(c.kind) ? rerender() : renew(); } }
  if (message.raw) felt(message.raw);
  if (message.borrowers) { borrowers = message.borrowers; refresh?.owners?.(); }
  if (message.pad_state) { padState = message.pad_state; tagAll(); refresh?.state?.(); }
  if (message.pads) { hand.pads(message.pads); if (testing && !hello.controls.some(c => c.id === 'controller') && message.pads[0]) felt({ on: STANDARD.filter((n, i) => n && message.pads[0].buttons[i] > .5), axes: message.pads[0].axes, lt: message.pads[0].buttons[6] || 0, rt: message.pads[0].buttons[7] || 0 }); }
  if (message.mouse) { mouseState = message.mouse; if (view === 'gear' && gearList[part]?.kind === 'mouse') refresh = gearPage(); }
  if (message.gear) { gearList = message.gear; gearShelf(); if (view === 'gear') go('machine'); }
  if (message.config) config = message.config;
  if ('firmware' in message && hello) { hello.firmware = message.firmware; if (view === 'computer') rerender(); }
  if ('profile' in message && hello) { const first = !hello.profile; hello.profile = message.profile; if (['computer', 'bios'].includes(view) || first && view === 'part') rerender(); }
  if (message.update && view === 'settings') refresh?.update?.(message.update);
  if (message.setup_failed) { toast(_('did_not_take')); rerender(); }
  if (message.stopped) toast(_(message.stopped.worked ? 'asked_to_end' : 'could_not_end', message.stopped.name));
}

let last = performance.now(), pace = 0, heavy = 0, easy = 0, room = 4, skip = 0, due = true, resized = false, shape = 0;
/** In the same frame that draws: a canvas that changes size is empty until the next drawing, and the page would blink. */
function fit() {
  resized = false; scene.side = innerWidth > 760 && innerWidth > innerHeight ? parseFloat(getComputedStyle(body).getPropertyValue('--side')) / innerWidth : null; scene.resize(); if (!now) return;
  tagAll(); light();
  const is = Math.round(innerWidth / innerHeight * 4); if (is !== shape) { shape = is; scene.focus(part, ['part', 'machine'].includes(view) ? null : view); } // the bar of a phone that comes and goes does not move the camera
}
function frame(time) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (time - last) / 1000);
  if (resized) fit(); else if (config.motion === false && scene.calm > 0 && !scene.held && !testing && !due) return; // without movement it is drawn when there is something new: a reading, a finger, another page
  else if (document.hidden || bridge && (!document.hasFocus() || !hello?.fingers && now?.battery?.state === 'discharging' && scene.calm > 5) && !scene.held && !scene.fixed && (skip ^= 1)) return; // half as often on battery, or behind another window
  if (hello?.fingers && !resized && !scene.held && !(testing && scene.follow) && time - last < 12) return; // 60 a second are enough on a fast screen; fewer, and the slow turn is seen to stutter
  last = time; if (!now) return;
  if (config.motion === false) pace = heavy = easy = 0; else pace += (dt - pace) * .12; // still: the time between two pictures says nothing of the card
  if (!scene.fixed && config.motion !== false && scene.revealed > 1.5) { // a modest card gets a lighter picture, but only when it lasts; and it comes back whole once there is room
    heavy = pace > .042 ? heavy + dt : 0; easy = pace < .028 ? easy + dt : 0;
    if (heavy > 2.5 && scene.quality > (hello?.fingers ? .75 : .5)) { scene.lighter(); heavy = easy = 0; room *= 2; pace = .02; scene.resize(); }
    else if (easy > room && scene.quality < scene.whole) { scene.fuller(); heavy = easy = 0; scene.resize(); }
  }
  due = false; const still2 = config.motion === false && !scene.held && !testing; scene.frame(still2 ? 5 : dt, dt); glideAll(dt); connect(); if (view !== 'machine') refresh?.frame?.(); if (still < 60) { tint(); still++; }
}
addEventListener('resize', () => { resized = true; });
addEventListener('keydown', e => { if ((e.key === 'Escape' || e.altKey && e.key === 'ArrowLeft') && trying() !== 'keyboard') go('machine'); if (e.ctrlKey && e.key >= '1' && e.key <= '9' && Object.keys(PAGES)[e.key - 1]) { e.preventDefault(); go(Object.keys(PAGES)[e.key - 1]); } if (view === 'part' && /^Arrow(Left|Right)$/.test(e.key)) { const all = order(); go('part', all[(all.indexOf(part) + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length]); } });
/** Every place of the drawing leads to its own page. */
scene.touched = ({ part: id, key, place }) => {
  if (testing) return; // the fingers are trying the controllers
  if (key) return toKey(key);
  if (id) return id === 'bios' ? hello.setup && go('bios') : go('part', id);
  if (place) return place === 'pad' ? view !== 'pad' && toPad('test') : go(place === 'screen' ? 'lights' : 'computer');
  if (view !== 'machine') go('machine');
};
scene.turned = away => body.classList.toggle('behind', away);
scene.approached = near => body.classList.toggle('near', near);
scene.over = id => { $('#scene').classList.toggle('over', !!id); for (const [k, t] of tags) t.node.classList.toggle('lit', k === id); };

const hand = hands({
  go, center, view: () => view, back: () => go('machine'),
  step(by) { const all = [...document.querySelectorAll('#dock [data-page]')].map(b => b.dataset.page); go(all[(all.indexOf(view === 'part' ? 'machine' : view) + by + all.length) % all.length]); },
  turn(x, y, near) { if (x || y) { scene.roll(x * .003, y * .003); } if (near) scene.zoom = Math.min(1.6, Math.max(.55, (scene.zoom || 1) * Math.exp(-near * .0012))); },
});
window.tuxvolt = { receive, go, scene };
scene.fixed = /fixed/.test(location.search);
if (bridge) { send = what => bridge.postMessage(JSON.stringify(what)); send({ do: 'hello' }); } else send = await (await import('./demo.js')).demo(receive);
requestAnimationFrame(frame);
