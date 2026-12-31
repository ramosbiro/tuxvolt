// Without the program behind it, the page makes up a computer. It is how the website shows TuxVolt, and how it is designed.
const G = 2 ** 30, ask = new URLSearchParams(location.search);
export async function demo(receive) {
  const lang = ask.get('lang') || (/^(pt|es)/.exec(navigator.language) || ['en'])[0], texts = { ...await (await fetch('../i18n/en.json')).json(), ...await (await fetch(`../i18n/${lang}.json`)).json() };
  const kind = ask.get('kind') || 'tablet', big = ['desktop', 'tower'].includes(kind), wired = big || ['mini', 'allinone'].includes(kind), threads = big ? 24 : 20;
  const names = { tablet: ['ASUS ROG Flow Z13', 'ASUS'], laptop: ['Lenovo Legion Pro 7', 'Lenovo'], desktop: ['MSI MAG X670E Tomahawk', 'MSI'], handheld: ['Valve Steam Deck', 'Valve'], tower: ['ASUS ROG Crosshair X870E', 'ASUS'], mini: ['Intel NUC 14 Pro', 'Intel'], allinone: ['HP Envy 34', 'HP'] }[kind];
  const controls = [{ id: 'profile', kind: 'choice', options: ['power-saver', 'balanced', 'performance'], value: 'balanced' }, ...(wired ? [] : [{ id: 'charge', kind: 'switch', value: true, limit: 80 }, { id: 'keyboard', kind: 'range', value: 2, top: 3 }, { id: 'screen', kind: 'range', value: 320, top: 400 }])];
  let config = { palette: 'auto', form: 'auto', fahrenheit: false, every: 1, motion: true, updates: true, hud: true, hud_level: 'full', hud_place: 'top-right', hud_bg: '#000000', hud_alpha: 80, hud_text: '#ffffff', hud_graph: 'color', hud_scale: 100, hud_border: true, hud_border_color: '#ffffff', hud_border_alpha: 18, hud_margin: 4, colors: [] }, turn = 0, heat = 46, level = 78, wanted = false;
  receive({ hello: { version: 'demo', language: lang, texts, config, mangohud: true, machine: { name: names[0], maker: names[1], kind, virtual: false }, system: { system: 'Bazzite 45', kernel: '7.0.9' },
    cpu: { name: big ? 'AMD Ryzen 9 7900X' : 'Intel Core i9-12900H', full: big ? 'AMD Ryzen 9 7900X 12-Core Processor' : '12th Gen Intel(R) Core(TM) i9-12900H', cores: big ? 12 : 14, threads, efficient: big ? [] : [12, 13, 14, 15, 16, 17, 18, 19], top: big ? 5.7 : 5 }, controls,
    facts: [[texts.processor, big ? 'AMD Ryzen 9 7900X' : 'Intel Core i9-12900H'], [texts.memory, big ? '64 GB' : '16 GB'], [texts.graphics, big ? 'AMD Radeon RX 7900 XT' : 'NVIDIA GeForce RTX 3050 Ti'], [texts.disk, 'WD_BLACK SN770M  2 TB'], [texts.system, 'Bazzite 45'], [texts.kernel, '7.0.9']] } });
  const apps = [['blender', 24, 3.1], ['firefox', 6.5, 1.4], ['kwin_wayland', 2.4, .23], ['code', 2.2, .87], ['spotify', 1.4, .4], ['plasmashell', 1.2, .41], ['steam', 1.1, .6], ['Xwayland', .7, .11], ['pipewire', .6, .04], ['konsole', .2, .09], ['dolphin', .1, .14], ['NetworkManager', .1, .02], ['systemd', .1, .01], ['bluetoothd', 0, .01]];
  const step = () => {
    turn++; const mode = controls[0].value, strong = { 'power-saver': .35, balanced: .7, performance: 1.15 }[mode], load = Math.min(1, (.42 + .3 * Math.sin(turn / 7) + .12 * Math.sin(turn / 2.3)) * strong);
    heat += (40 + 52 * load - heat) * .16; level = Math.max(8, level - .004);
    const each = Array.from({ length: threads }, (_, n) => Math.min(100, Math.max(1, 100 * load * (1 + .6 * Math.sin(turn / 2.6 + n * 1.7)) * (big || n < 12 ? 1 : .55) + Math.random() * 6)));
    const gpu = Math.min(99, 100 * load * 1.1), rush = Math.max(0, Math.sin(turn / 3)) ** 3 * load;
    receive({ now: { cpu: { load: each.reduce((a, b) => a + b) / threads, threads: each, clock: 1.4 + 3.2 * load, temperature: heat, average: ['3.10', '2.80', '1.90'] }, governor: { governor: 'powersave', preference: 'balance_performance', driver: big ? 'amd-pstate-epp' : 'intel_pstate' },
      memory: { total: (big ? 64 : 16) * G, used: (big ? 64 : 16) * G * (.38 + .22 * load), load: 38 + 22 * load, cached: 3 * G, swap: 8 * G, swap_used: .2 * G },
      graphics: [{ card: 'card1', name: big ? 'AMD Radeon RX 7900 XT' : 'NVIDIA GeForce RTX 3050 Ti', vendor: 'NVIDIA', state: 'awake', load: gpu, temperature: 42 + 34 * load, memory: (big ? 20 : 4) * G, memory_used: (big ? 20 : 4) * G * (.15 + .5 * load), clock: .4 + 1.5 * load, watts: (big ? 260 : 46) * load + 5, limit: big ? 315 : 50, fan: null, driver: '595.64' }],
      disks: [{ name: 'nvme0n1', model: 'WD_BLACK SN770M 2TB', kind: 'nvme', size: 2e12, used: 780 * G, room: 1860 * G, read: rush * 9e8, write: rush * 2.6e8 + 2e6, load: rush * 70 + 1, temperature: 41 + 9 * load }, ...(kind === 'tower' ? ['sda', 'sdb', 'sdc'].map((name, n) => ({ name, model: 'Seagate IronWolf 8TB', kind: 'hdd', size: 8e12, used: (2.1 + n) * 1e3 * G, room: 7450 * G, read: rush * 9e7 * (n + 1), write: 1e6, load: rush * 30 * (n + 1), temperature: 36 + n })) : [])],
      network: [{ name: wired ? 'enp14s0' : 'wlan0', kind: wired ? 'cable' : 'wifi', received: 2e6 + 14e6 * load, sent: 3e5 + 1e6 * load, total_down: 9.2 * G, total_up: 1.1 * G, speed: big ? 2500 : null, up: true }],
      battery: wired ? null : { level: Math.round(level), state: 'discharging', online: false, watts: 8 + 40 * load, health: 92.6, cycles: 214, hours: 40 / (8 + 40 * load), capacity: 51.9, design: 56, limit: 80, name: 'ASUSTeK' },
      fans: big ? [['', 900 + 800 * load], ['', 1100 + 700 * load], ['', 700 + 500 * load], ...(kind === 'tower' ? [['', 820 + 400 * load], ['', 790 + 420 * load], ['', 1010 + 600 * load]] : [])] : [['cpu_fan', 1700 + 3900 * load], ['gpu_fan', 1600 + 3600 * load]],
      sensors: [{ chip: big ? 'k10temp' : 'coretemp', part: 'cpu', sensors: [{ label: big ? 'Tctl' : 'Package id 0', number: 1, kind: 'temperature', value: heat, low: 41, high: 88 }] }, { chip: big ? 'nct6799' : 'asus', part: 'board', sensors: [{ label: 'cpu_fan', number: 1, kind: 'fan', value: 1700 + 3900 * load, low: 1700, high: 5100 }, { label: 'gpu_fan', number: 2, kind: 'fan', value: 1600 + 3600 * load, low: 1600, high: 4800 }] }, { chip: 'nvme', part: 'disk', sensors: [{ label: 'Composite', number: 1, kind: 'temperature', value: 41 + 9 * load, low: 39, high: 52 }] }],
      processes: wanted ? apps.map(([name, share, memory], n) => ({ pid: 1000 + 137 * n, name, command: '/usr/bin/' + name, user: 'ana', mine: n < 11, memory: memory * G, load: share * load * 1.6 * (.8 + Math.random() * .4), born: '1' })) : undefined, cost: .8 } });
  };
  // the ROG kit plugged in, as on the computer this was made on
  let mouse = { model: 'spatha-x', battery: 87, charging: false, sleep: 5, low_warning: 20, profile: 0, dpi_slot: 2, dpi: [400, 800, 1600, 3200], rate: 1000, angle_snap: false, dpi_colors: ['#3b5bff', '#2fd46b', '#ffd23f', '#ff3b3b'], lights: { logo: { mode: 'static', brightness: 80, color: '#ff2a55', speed: 0 } } };
  if (!wired) receive({ gear: [{ kind: 'keyboard', model: 'falchion-ace-75-he', name: 'ROG Falchion Ace 75 HE', links: ['USB'], battery: null }, { kind: 'mouse', model: 'spatha-x', name: 'ROG Spatha X', links: ['2.4 GHz'], battery: null },
    { kind: 'earbuds', model: 'cetra-tw', name: 'ROG Cetra True Wireless', links: ['Bluetooth'], battery: 64 }] });
  for (let n = 0; n < 90; n++) step();
  setInterval(step, 1000);
  return what => {
    if (what.do === 'open' && what.link === 'support') window.open('https://ramosbiro.github.io/apoio/', '_blank', 'noopener');
    if (what.do === 'control') { const c = controls.find(c => c.id === what.id); c.value = what.value; receive({ control: { id: c.id, value: c.value, worked: true, note: '' } }); }
    if (what.do === 'config') { config = { ...config, ...what.values }; receive({ config }); }
    if (what.do === 'want') { wanted = what.processes; }
    if (what.do === 'mouse') { const c = what.change || {}; if (c.dpi) { mouse.dpi[c.dpi[0]] = c.dpi[1]; if (c.dpi[2]) mouse.dpi_colors[c.dpi[0]] = c.dpi[2]; } if (c.rate) mouse.rate = c.rate; if ('angle_snap' in c) mouse.angle_snap = c.angle_snap; if ('profile' in c) mouse.profile = c.profile;
      if (c.lights) mouse.lights.logo = { ...mouse.lights.logo, ...c.lights }; if (c.energy) Object.assign(mouse, c.energy); setTimeout(() => receive({ mouse: { ...mouse } }), 120); }
    if (what.do === 'gear_site') window.open('https://gearlink.asus.com/', '_blank', 'noopener');
    if (what.do === 'stop') receive({ stopped: { name: what.name, worked: true } });
  };
}
