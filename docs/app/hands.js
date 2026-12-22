// Fingers and game controllers: everything in the window can be reached without a mouse or a keyboard.
// Some sessions, as the game mode of handhelds, deliver the finger as if it were a mouse: that is why dragging is done here.

const $ = q => document.querySelector(q), body = document.body;
const FIRST = 400, AGAIN = 95, DEAD = .5, SLACK = 10;
const REACH = 'button,input,.dot,tbody tr,th';

/** `does`: go(page), step(by) to the page beside, back(), view(), turn(x, y, near). */
export function hands(does) {
  const panel = $('#panel'), dock = $('#dock');

  // ---- dragging: the page follows the finger, and goes on a little after it ----

  let drag = null, glide = 0, swallow = 0;
  // the engine moves a slider as soon as a finger lands on it, whatever the page says: where there are fingers it never hears of them
  // (style.css) and the slider is looked for by its place
  if (matchMedia('(any-pointer: coarse)').matches) body.classList.add('direct');
  // two fingers belong to the machine on the screen: the engine would enlarge the whole page with them
  for (const kind of ['touchstart', 'touchmove']) addEventListener(kind, e => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { capture: true, passive: false });
  const direct = () => body.classList.contains('direct') || body.classList.contains('fingers');
  const under = e => e.target.closest?.('input[type=range]') || direct() && [...panel.querySelectorAll('input[type=range]:not(:disabled)')].find(one => { const b = one.getBoundingClientRect(); return b.width && e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; }) || null;
  const box = t => t.closest?.('#panel,#dock');
  const own = t => t.closest?.('.curve,.square,input[type=search],input[type=color]');
  const slide = (range, x) => {
    const b = range.getBoundingClientRect(), half = 13, low = +range.min, high = +range.max, step = +range.step || 1;
    let share = Math.min(1, Math.max(0, (x - b.left - half) / Math.max(1, b.width - 2 * half)));
    if (document.documentElement.dir === 'rtl') share = 1 - share;
    give(range, low + Math.round(share * (high - low) / step) * step);
  };
  const give = (range, value) => { const before = range.value; range.value = value; if (range.value !== before) range.dispatchEvent(new Event('input', { bubbles: true })); };

  addEventListener('pointerdown', e => {
    body.classList.remove('pad');
    cancelAnimationFrame(glide);
    if (e.button || !e.isPrimary || drag || own(e.target)) return;
    const mouse = e.pointerType === 'mouse' && !body.classList.contains('fingers'), where = box(e.target), range = where && under(e);
    if (!where || mouse && !(range && direct())) return;
    if (range) e.preventDefault();
    drag = { id: e.pointerId, where, range, x: e.clientX, y: e.clientY, last: e.clientY, at: e.timeStamp, speed: 0, way: null };
  }, true);
  // a finger that only wanted to scroll never changes a slider on the way: the slider waits to know where the finger goes
  addEventListener('mousedown', e => { if (drag?.range) e.preventDefault(); }, true);
  // a finger that presses slowly presses all the same
  let tardy = 0, resting = null;
  addEventListener('pointerdown', e => { resting = e.pointerType === 'touch' && e.isPrimary ? { x: e.clientX, y: e.clientY, at: e.timeStamp, on: e.target.closest?.(REACH) } : null; }, true);
  addEventListener('pointerup', e => {
    const on = resting?.on; if (!on || e.timeStamp - resting.at < 350 || Math.hypot(e.clientX - resting.x, e.clientY - resting.y) > SLACK || on.matches('input')) return;
    tardy = setTimeout(() => on.isConnected && on.click(), 90);
  }, true);
  addEventListener('click', () => clearTimeout(tardy), true);
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
    if (!drag.way && Math.max(dx, dy) > SLACK) { drag.way = drag.range && dx > dy ? 'slide' : 'scroll'; drag.last = e.clientY; }
    if (drag.way === 'slide') slide(drag.range, e.clientX);
    if (drag.way === 'scroll') {
      const by = drag.last - e.clientY, dt = Math.max(1, e.timeStamp - drag.at);
      drag.where.scrollTop += by; drag.speed = drag.speed * .6 + by / dt * .4; drag.last = e.clientY; drag.at = e.timeStamp;
    }
    if (drag.way) e.preventDefault();
  }, true);
  const drop = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { way, where, range } = drag; let { speed } = drag;
    if (e.type === 'pointerup' && range && !way) slide(range, e.clientX);
    if (way) swallow = e.timeStamp;  // lifting the finger after a drag is not a touch on what is below it
    if (way === 'scroll' && e.timeStamp - drag.at < 90 && Math.abs(speed) > .05) {
      let then = performance.now();
      const on = now => { const dt = Math.min(40, now - then); then = now; where.scrollTop += speed * dt; speed *= Math.exp(-dt / 320); if (Math.abs(speed) > .02) glide = requestAnimationFrame(on); };
      glide = requestAnimationFrame(on);
    }
    drag = null;
  };
  addEventListener('pointerup', drop, true); addEventListener('pointercancel', drop, true);
  addEventListener('click', e => { if (swallow && e.timeStamp - swallow < 350 && box(e.target)) { e.preventDefault(); e.stopPropagation(); } swallow = 0; }, true);
  addEventListener('dragstart', e => e.preventDefault());

  // ---- the arrow of the mouse: only for who is using one ----

  // a finger goes straight to its place and presses; a mouse gets there little by little, with nothing pressed
  let steps = 0, moved = 0;
  const bare = () => { steps = 0; body.classList.add('bare'); };
  addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || body.classList.contains('fingers') && steps < 4) bare(); steps = 0; }, true);
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons) { steps = 0; return; }
    steps = e.timeStamp - moved < 120 ? steps + 1 : 1; moved = e.timeStamp;
    if (steps > 6) body.classList.remove('bare');
  }, true);

  // ---- where the controller is ----

  const seen = e => { const b = e.getBoundingClientRect(), s = getComputedStyle(e); return !e.disabled && b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0'; };  // not by pointer-events: sliders and the parts of the first page have none, and are reached all the same
  const all = root => [...root.querySelectorAll(REACH)].filter(seen);
  const home = () => ['machine', 'part'].includes(does.view());
  const zone = () => does.view() === 'machine' ? [...all($('#tags')), ...all($('#modes')), ...all($('#pose'))] : does.view() === 'part' ? [$('#back'), ...all(panel)].filter(seen) : all(panel);
  const here = () => { const a = document.activeElement; return a && a !== body && a !== panel && a.matches(REACH) ? a : null; };
  let held = null;  // a point of a fan curve, picked up with A

  function to(e) {
    if (!e) return;
    if (!e.hasAttribute('tabindex') && e.tabIndex < 0) e.setAttribute('tabindex', '-1');
    e.focus({ preventScroll: true });
    const where = box(e); if (!where) return;
    const b = e.getBoundingClientRect(), w = where.getBoundingClientRect(), room = where === panel ? 96 : 12;
    const by = b.top < w.top + room ? b.top - w.top - room : b.bottom > w.bottom - room ? b.bottom - w.bottom + room : 0;
    if (by) smooth(where, by);
  }
  const smooth = (where, by) => where.scrollBy({ top: by, behavior: body.classList.contains('still') ? 'auto' : 'smooth' });
  const toDock = () => to(dock.querySelector('[aria-current]') || dock.querySelector('button'));
  const inside = () => { const list = zone(), b = panel.getBoundingClientRect(); const e = list.find(e => !panel.contains(e) || e.getBoundingClientRect().top >= b.top) || list[0]; to(e && marked(e)); };

  // the choices of one setting are one stop on the way down, at the one that is marked; sideways goes through them all, also when they fill two lines
  const set = e => e.closest('[role=radiogroup],.lamps,.keys:not(.options)');
  const marked = e => { const group = set(e) || e.closest('.options'), one = group?.querySelector('[aria-checked=true],[aria-pressed=true]'); return one && seen(one) ? one : e; };
  let lane = null;  // the column where the walk began: a switch on the far right does not drag it there
  /** Up and down in a page: the next row, whatever it has, and in it what is nearest to the column. */
  function row(from, list, dy) {
    const a = from.getBoundingClientRect(), x = lane?.on === from ? lane.x : (a.left + a.right) / 2;
    const ahead = b => dy > 0 ? b.top - a.bottom : a.top - b.bottom;
    const next = list.filter(e => e !== from && panel.contains(e) && !(set(from) && set(e) === set(from))).map(e => [e, e.getBoundingClientRect()]).filter(([, b]) => ahead(b) >= -4).sort((p, q) => ahead(p[1]) - ahead(q[1]));
    if (!next.length) return null;
    const first = next[0][1], off = b => Math.max(0, b.left - x, x - b.right) + Math.abs(b.left + b.right - 2 * x) / 1e4;
    const best = next.filter(([, b]) => b.top < first.bottom - 4 && b.bottom > first.top + 4).sort((p, q) => off(p[1]) - off(q[1]))[0][0], stop = from.closest('.options')?.contains(best) ? best : marked(best);
    lane = { on: stop, x }; return stop;
  }
  /** The nearest one that way: first what is straight ahead, then what is closer. */
  function beside(from, list, dx, dy) {
    const a = from.getBoundingClientRect(); let best = null, least = 1e9;
    for (const e of list) {
      if (e === from) continue;
      const b = e.getBoundingClientRect();
      const ahead = dx ? (dx > 0 ? b.left - a.right : a.left - b.right) : dy > 0 ? b.top - a.bottom : a.top - b.bottom;
      if (ahead < (dy && does.view() === 'machine' ? -24 : -4)) continue;  // on the first page the last names and the small keys below them touch each other
      const apart = dx ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
      if (dx && apart > 0 && panel.contains(from)) continue;  // sideways stays in the same row
      const off = dx ? Math.abs(b.top + b.bottom - a.top - a.bottom) / 2 : Math.abs(b.left + b.right - a.left - a.right) / 2;
      const far = Math.max(0, ahead) + apart * 2 + off * .08;
      if (far < least) { least = far; best = e; }
    }
    return best;
  }
  function adjust(range, way, times) {
    const wide = +range.max - +range.min, step = +range.step || 1, jump = Math.max(step, Math.round(wide / 60 / step) * step);
    give(range, +range.value + way * jump * (times > 12 ? 3 : 1));
  }
  function move(dx, dy, times = 0) {
    const a = here();
    if (held && held !== a) held = null;
    if (held) { held.dispatchEvent(new CustomEvent('nudge', { detail: [dx, -dy * (times > 10 ? 4 : 1)] })); return; }
    if (!a) { const list = zone(); list.length ? inside() : dy ? smooth(panel, dy * 160) : toDock(); return; }
    if (dock.contains(a)) { if (dy) to(beside(a, all(dock), 0, dy)); else if (dx === side()) { const list = zone(); list.length ? inside() : panel.focus({ preventScroll: true }); } return; }
    if (dx && a.type === 'range') { adjust(a, dx * side(), times); return; }
    const group = dx && set(a), kin = group ? [...group.querySelectorAll(REACH)].filter(seen) : [], sister = kin[kin.indexOf(a) + dx * side()]; if (sister) { to(sister); return; }
    const next = dy && (panel.contains(a) || does.view() === 'part') && row(a, zone(), dy) || beside(a, zone(), dx, dy);
    if (dy && panel.contains(a)) {  // long stretches of text are read on the way, not skipped
      const tall = panel.clientHeight, edge = next && next.getBoundingClientRect(), w = panel.getBoundingClientRect();
      if (!next || (dy > 0 ? edge.top - w.bottom : w.top - edge.bottom) > tall * .35) { smooth(panel, dy * tall * .4); return; }
    }
    if (next) to(next); else if (dx === -side()) toDock();
  }
  const side = () => document.documentElement.dir === 'rtl' ? -1 : 1;

  const press = {
    ok() { const a = here(); if (!a) return inside(); if (a.matches('.dot')) { held = held === a ? null : a; a.classList.toggle('held', !!held); return; } if (a.type === 'range') return; a.click(); if (dock.contains(a) && does.view() !== 'machine') inside(); },
    back() { const a = here(); if (held) { held.classList.remove('held'); held = null; return; } if (does.view() === 'part') return does.back(); if (a && !dock.contains(a) || !a) return toDock(); if (!home()) { does.back(); toDock(); } },
    center() { does.center(); },
    left() { does.step(-1); toDock(); }, right() { does.step(1); toDock(); },
  };

  // ---- the controller ----

  // the numbers of the standard layout: https://w3c.github.io/gamepad/#remapping
  const BUTTONS = { 0: 'ok', 1: 'back', 4: 'left', 5: 'right', 11: 'center' }, MOVES = { 12: [0, -1], 13: [0, 1], 14: [-1, 0], 15: [1, 0] };
  let down = new Set(), walk = null, polling = false, then = 0;
  let told = null;  // what the program reads by itself (pad.py); in a browser, the browser knows
  let quiet = false;  // the controller is being tested: it walks nowhere
  const pads = () => quiet ? [] : told || [...(navigator.getGamepads?.() || [])].filter(p => p && p.connected);
  const amount = b => typeof b === 'number' ? b : b?.value || 0;
  const idle = p => !p.buttons.some(b => amount(b) > .05) && !p.axes.some(a => Math.abs(a) > .15);
  function poll(now) {
    const list = pads();
    if (!list.length || told && list.every(idle)) { polling = false; down = new Set(); walk = null; return; }  // the program wakes it up again
    requestAnimationFrame(poll);
    const dt = Math.min(50, now - then); then = now;
    const on = new Set(); let x = 0, y = 0, rx = 0, ry = 0, zoom = 0;
    for (const p of list) {
      p.buttons.forEach((b, n) => { if (amount(b) > .5) on.add(n); });
      const strong = (a, b) => Math.abs(b || 0) > Math.abs(a) ? b : a;
      x = strong(x, p.axes[0]); y = strong(y, p.axes[1]); rx = strong(rx, p.axes[2]); ry = strong(ry, p.axes[3]); zoom += amount(p.buttons[7]) - amount(p.buttons[6]);
    }
    if (!told && !document.hasFocus()) { down = on; walk = null; return; }
    const fresh = [...on].filter(n => !down.has(n)); down = on;
    if (fresh.length || Math.hypot(x, y) > DEAD || Math.hypot(rx, ry) > .25) { body.classList.add('pad'); bare(); panel.style.scrollBehavior = ''; }
    for (const n of fresh) if (BUTTONS[n]) press[BUTTONS[n]]();
    const arrow = Object.keys(MOVES).find(n => on.has(+n)), way = arrow ? MOVES[arrow] : Math.hypot(x, y) > DEAD ? Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)] : null, name = way && way.join();
    if (!name) walk = null;
    else if (walk?.name !== name) { walk = { name, next: now + FIRST, times: 0 }; move(...way); }
    else if (now >= walk.next) { walk.next = now + AGAIN; walk.times++; move(...way, walk.times); }
    const soft = v => Math.abs(v) < .2 ? 0 : v;
    if (home()) does.turn(soft(rx) * dt, soft(ry) * dt, (Math.abs(zoom) < .1 ? 0 : zoom) * dt);
    if (does.view() !== 'machine' && soft(ry)) panel.scrollTop += ry * Math.abs(ry) * dt * 1.6;
  }
  const start = () => { if (!polling) { polling = true; then = performance.now(); requestAnimationFrame(poll); } };
  const tell = list => {  // a button pressed and let go between two frames still counts
    const was = told || []; told = list; if (quiet) return;
    list.forEach((p, i) => p.buttons.forEach((b, n) => { if (b > .5 && !(was[i]?.buttons[n] > .5) && !polling && BUTTONS[n]) { body.classList.add('pad'); bare(); press[BUTTONS[n]](); down.add(n); } }));
    if (list.length) start();
  };
  addEventListener('gamepadconnected', start); if (pads().length) start();

  // the arrows of a keyboard walk the same way
  addEventListener('keydown', e => {
    const way = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!way || e.altKey || e.ctrlKey || e.target.matches?.('input:not([type=range])') || does.view() === 'part' && way[0]) return;
    e.preventDefault(); body.classList.add('pad'); move(...way, e.repeat ? 5 : 0);
  });

  return {
    pads: tell, bare, quiet: on => { quiet = on; down = new Set([0, 1, 4, 5]); if (!on) start(); },
    /** Before the page is made again; what it gives back puts the focus and the scroll where they were. */
    keep() {
      const a = here(), n = a && panel.contains(a) ? [...panel.querySelectorAll(REACH)].indexOf(a) : -1, top = panel.scrollTop;
      return () => { panel.scrollTop = top; if (n >= 0) { const e = panel.querySelectorAll(REACH)[n]; if (e && seen(e)) { if (!e.hasAttribute('tabindex') && e.tabIndex < 0) e.setAttribute('tabindex', '-1'); e.focus({ preventScroll: true }); } } };
    },
    /** A slider in the finger: the page waits for it. */
    busy: () => !!drag?.range,
  };
}
