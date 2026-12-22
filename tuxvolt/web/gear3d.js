// The gear of the kit, drawn in the same ink as the machine, to the millimetre of the ASUS drawings:
// ROG Falchion Ace 75 HE (QSG M705), ROG Spatha X with its dock (UM P707), ROG Cetra True Wireless (QSG Q19312).
// Drawings are in millimetres, seen from above: x to the right, y towards the person. 100 mm = 1 unit of the scene.

const U = 19.05; // one key unit

/** The keys of the Falchion Ace 75 HE, row by row: [code of the key (KeyboardEvent.code), width in units], gaps as numbers. */
const ROWS = [
  [['Escape', 1], .25, ['F1', 1], ['F2', 1], ['F3', 1], ['F4', 1], .25, ['F5', 1], ['F6', 1], ['F7', 1], ['F8', 1], .25, ['F9', 1], ['F10', 1], ['F11', 1], ['F12', 1], .25, ['Home', 1], ['End', 1]],
  [['Backquote', 1], ...'1234567890'.split('').map(d => ['Digit' + d, 1]), ['Minus', 1], ['Equal', 1], ['Backspace', 2], ['Insert', 1]],
  [['Tab', 1.5], ...'QWERTYUIOP'.split('').map(k => ['Key' + k, 1]), ['BracketLeft', 1], ['BracketRight', 1], ['Backslash', 1.5], ['Delete', 1]],
  [['CapsLock', 1.75], ...'ASDFGHJKL'.split('').map(k => ['Key' + k, 1]), ['Semicolon', 1], ['Quote', 1], ['Enter', 2.25], ['PageUp', 1]],
  [['ShiftLeft', 2.25], ...'ZXCVBNM'.split('').map(k => ['Key' + k, 1]), ['Comma', 1], ['Period', 1], ['Slash', 1], ['ShiftRight', 1.75], ['ArrowUp', 1], ['PageDown', 1]],
  [['ControlLeft', 1.25], ['MetaLeft', 1.25], ['AltLeft', 1.25], ['Space', 6.25], ['AltRight', 1], ['Fn', 1], ['ROG', 1], ['ArrowLeft', 1], ['ArrowDown', 1], ['ArrowRight', 1]],
];

export function buildGear(kind, kit) {
  const { T, pen, rim, ink, shell } = kit, M = v => v / 100, P = list => list.map(([x, y]) => [M(x), M(y)]);
  const group = new T.Group(), live = { keys: {}, buttons: {}, lights: {} };
  const strong = rim(.6, 1.15), fine = rim(.5, .8), glow = rim(.72, 1.7), red = rim(.95, 1.3), dark = ink(), darker = ink(.6);
  for (const m of [strong, fine, glow, red]) m.side = T.DoubleSide;
  const draw = (to, list, y, width = .008, closed = true, material = fine) => { const m = new T.Mesh(pen(P(list), width * 1.8, closed), material); m.position.y = y; to.add(m); return m; };
  const round = (x, y, w, h, r) => [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]].flatMap(([cx, cy, from]) => Array.from({ length: 6 }, (_, i) => { const a = (from + i * 18) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }));
  const circle = (x, y, r, n = 40) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * 2 * Math.PI), y + r * Math.sin(i / n * 2 * Math.PI)]);
  const block = (list, low, high, material = dark) => { const s = new T.Shape(P(list).map(([x, z]) => new T.Vector2(x, -z))), g = new T.ExtrudeGeometry(s, { depth: high - low, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, low, 0); return new T.Mesh(g, material); };
  const walls = (list, low, high, material = shell(.5, .7)) => { const g = new T.BufferGeometry(), at = [], idx = [], n = list.length; P(list).forEach(([x, z]) => at.push(x, low, z, x, high, z)); for (let i = 0; i < n; i++) { const a = i * 2, b = (i + 1) % n * 2; idx.push(a, b, a + 1, b, b + 1, a + 1); } g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.setIndex(idx); g.computeVertexNormals(); return new T.Mesh(g, material); };
  const scale = (list, k, cx = 0, cy = 0) => list.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
  const eye = (x, y, s) => [[x - 9 * s, y + 3 * s], [x - 2 * s, y - 2.5 * s], [x + 9 * s, y - 4 * s], [x + 3 * s, y], [x + 7 * s, y + 1 * s], [x - 1 * s, y + 3.5 * s], [x - 4 * s, y + 1.5 * s]]; // the ROG eye, as a stroke

  if (kind === 'keyboard') {
    // 320 x 145 mm; 35 mm high at the back with the feet; the plate is a 16-unit 75% with a light bar above it
    const W = 160, H = 72.5, top = .2, frame = round(-W, -H, 320, 145, 7);
    group.add(block(frame, 0, top, darker)); draw(group, frame, top + .002, .011, true, strong); draw(group, frame, 0, .008, true, fine);
    group.add(walls(frame, 0, top));
    const plate = round(-W + 6, -H + 23, 308, 117, 3); draw(group, plate, top + .003, .006);
    // the light bar, with Caps, Win lock and Fn at its left and the three Multiwheel modes at its right
    const bar = [[-W + 10, -H + 12], [W - 40, -H + 12]]; live.bar = draw(group, bar, top + .004, .012, false, glow);
    for (let x = -W + 34; x < W - 46; x += 8.2) draw(group, [[x, -H + 15], [x + 2.4, -H + 18]], top + .004, .004, false);
    [-W + 12, -W + 17, -W + 22, W - 58, W - 53, W - 48].forEach(x => draw(group, circle(x, -H + 17, .9, 10), top + .004, .004, true, strong));
    // the Multiwheel and the printed ROG eye at the top right
    live.wheel = draw(group, round(W - 40, -H + 8, 14, 9, 3), top + .006, .008, true, strong); for (let x = W - 38; x < W - 27; x += 2) draw(group, [[x, -H + 9], [x, -H + 16]], top + .007, .004, false);
    draw(group, eye(W - 15, -H + 13, .9), top + .004, .007, true, red);
    // the keys, each its own: a key pressed sinks and lights
    let y = -H + 25.5;
    for (const row of ROWS) {
      let x = -W + 8;
      for (const item of row) {
        if (typeof item === 'number') { x += item * U; continue; }
        const [code, w] = item, cap = new T.Group(), shape = round(x + 1, y + 1, w * U - 2, U - 2, 2.5), inner = round(x + 3, y + 2.4, w * U - 6, U - 6.2, 2);
        cap.add(block(shape, 0, .07, dark)); const edge = draw(cap, shape, .072, .006, true, fine); draw(cap, inner, .073, .004, true, fine);
        cap.position.y = top; group.add(cap); live.keys[code] = { cap, edge, up: top, press: 0 };
        x += w * U;
      }
      y += U;
    }
    // the back face: Trigger mode switch, USB-C in the middle, the touch slider and the Function button (mirrored, as seen from the front)
    const back = new T.Group(); back.rotation.x = Math.PI / 2; back.position.set(0, top / 2, M(-H) - .002); group.add(back);
    draw(back, circle(-W + 10, 0, 6), 0, .007, true, strong); draw(back, circle(-W + 10, 0, 2.5, 16), 0, .005, true, fine);   // Trigger mode switch (user's right seen from behind = left here)
    draw(back, round(-6, -3, 12, 6, 3), 0, .007, true, strong);                                                               // USB-C
    live.slider = draw(back, round(14, -4, W - 34, 8, 4), 0, .008, true, glow);                                              // touch slider bar
    draw(back, circle(W - 10, 0, 6), 0, .007, true, strong); draw(back, eye(W - 10, 0, .45), 0, .004, true, red);              // Function switch button
    draw(back, round(-W + 22, -4, W - 34, 8, 4), 0, .006, true, fine);                                                       // the ACE plate
    live.frame = { far: 11.8, tilt: 1.0, pivot: 0, turn: 0 };
  }

  if (kind === 'mouse') {
    // 137 x 89 x 45 mm, traced from the official top view; the dock 81 x 141 x 22 mm beside it
    const body = [[-25, -66.5], [-7, -68.5], [9.7, -68], [33.4, -64.1], [36.1, -34.1], [43.1, -28], [45.3, 2.7], [42.5, 24.8], [37.5, 45.7], [27.8, 61.6], [9.7, 68], [-11.1, 68.5], [-27.8, 62.8], [-31.4, 45.7], [-37.5, 42.5], [-44.5, 37.1], [-45, 2.7], [-37.5, -22.3], [-30.6, -26.3], [-29.2, -43.9]];
    const mouse = new T.Group(); mouse.position.x = M(-34); group.add(mouse);
    // its shell: 45 mm at the top of the palm, lower over the buttons and at the sides (mm)
    const h = (x, y) => 17 + 28 * Math.exp(-(((x - 3) / 36) ** 2) - (((y - 16) / 60) ** 2));
    const drape = (list, lift = .6, width = .007, closed = true, material = fine) => { const g = pen(P(list), width * 1.8, closed), a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, M(h(a.getX(i) * 100, a.getZ(i) * 100) + lift)); const m = new T.Mesh(g, material); mouse.add(m); return m; };
    const inside = (x, y) => { let c = false; for (let i = 0, j = body.length - 1; i < body.length; j = i++) { const [xi, yi] = body[i], [xj, yj] = body[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
    { // the top, as a skin over a grid, only where the mouse is
      const g = new T.PlaneGeometry(M(92), M(140), 46, 70); g.rotateX(-Math.PI / 2); const a = g.attributes.position;
      for (let i = 0; i < a.count; i++) a.setY(i, M(h(a.getX(i) * 100, a.getZ(i) * 100)));
      const keep = [], idx = g.index.array; for (let i = 0; i < idx.length; i += 3) { const c = [0, 1, 2].map(k => [a.getX(idx[i + k]) * 100, a.getZ(idx[i + k]) * 100]); if (c.every(([x, y]) => inside(x, y))) keep.push(idx[i], idx[i + 1], idx[i + 2]); }
      g.setIndex(keep); g.computeVertexNormals(); mouse.add(new T.Mesh(g, dark));
    }
    { // the sides, from the desk up to the shell
      const at = [], idx = [], n = body.length, many = []; for (let i = 0; i < n; i++) { const [x0, y0] = body[i], [x1, y1] = body[(i + 1) % n]; for (let s = 0; s < 6; s++) many.push([x0 + (x1 - x0) * s / 6, y0 + (y1 - y0) * s / 6]); }
      many.forEach(([x, y]) => at.push(M(x), 0, M(y), M(x), M(h(x, y)), M(y))); for (let i = 0; i < many.length; i++) { const a = i * 2, b = (i + 1) % many.length * 2; idx.push(a, b, a + 1, b, b + 1, a + 1); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(at, 3)); g.setIndex(idx); g.computeVertexNormals(); mouse.add(new T.Mesh(g, shell(.5, .7)));
      draw(mouse, body, 0, .008, true, fine); drape(many, 0, .011, true, strong);
    }
    for (const k of [.78, .52]) drape(scale(body, k, 3, 16), .2, .005); // the shape, in contours
    // the two main buttons and the seam where the palm begins; the wheel and the DPI button between them
    live.buttons[0] = drape([[-25, -66], [-1, -68], [-1, -18], [-29, -6]], .8, .008, true, strong);
    live.buttons[2] = drape([[11, -68], [33, -64], [34, -16], [11, -18]], .8, .008, true, strong);
    drape([[-29, -6], [-5, -17], [10, -18], [34, -16]], .9, .007, false);
    live.buttons[1] = drape(round(1.5, -52, 7, 22, 3), 3.5, .009, true, glow); live.lights.wheel = live.buttons[1];
    for (let y = -50; y < -32; y += 2.4) drape([[2, y], [8.5, y]], 3.6, .003, false);
    live.dpi = drape(round(2, -27, 6, 7, 2), 1.4, .007, true, strong);
    // forward and backward, along the left edge of the left button
    live.buttons[4] = drape(round(-31, -46, 4.5, 15, 1.8), .9, .007, true, strong); live.buttons[3] = drape(round(-30, -29.5, 4.5, 13, 1.8), .9, .007, true, strong);
    // the thumb panel, with its maze, and six buttons in the shape of the ROG eye
    const thumb = [[-37, -21], [-29, -22], [-29, 40], [-37, 42], [-44, 36], [-44.5, 4]];
    drape(thumb, .4, .008, true, strong);
    for (let y = -17; y < 37; y += 5) drape([[-42, y], [-37, y + 2], [-35, y], [-31, y + 2]], .5, .003, false);
    [[-41, -8], [-37, -2], [-33, 4], [-38, 12], [-34, 20], [-40, 27]].forEach(([x, y], n) => { live.buttons['t' + n] = drape(round(x - 2.6, y - 3, 5.2, 6, 1.6), .7, .006, true, glow); });
    // the right side seam, the ROG eye on the palm (a light zone), the light line along the thumb panel
    drape([[34, -16], [38, 10], [33, 40], [25, 60]], .6, .006, false);
    live.lights.logo = drape(eye(1, 44, 1.1), .8, .008, true, red);
    live.lights.underglow = drape([[-28.6, -22], [-28.4, 40]], .5, .008, false, glow);
    // USB-C at the front, between its fins
    const front = new T.Group(); front.rotation.x = Math.PI / 2; front.position.set(0, .1, M(-68.5) - .002); mouse.add(front);
    draw(front, round(-5, -1.6, 10, 3.2, 1.5), 0, .006, true, strong); for (const x of [-12, -9, 9, 12]) draw(front, [[x, -3], [x, 3]], 0, .004, false);
    // the dock: a slanted plate on its base, charging pins at its top, the LED slot in front
    const dock = new T.Group(); dock.position.set(M(62), 0, M(-10)); group.add(dock);
    const foot = [[-40.5, 30], [40.5, 30], [40.5, 70.5], [-40.5, 70.5]]; dock.add(block(foot, 0, .05, darker)); draw(dock, foot, .052, .008, true, strong); dock.add(walls(foot, 0, .05));
    const slab = new T.Group(); slab.rotation.x = 1.2; slab.position.set(0, .03, M(66)); dock.add(slab);
    const face = [[-34, -141], [34, -141], [40.5, -122], [40.5, 0], [-40.5, 0], [-40.5, -122]];
    slab.add(block(face, -.03, 0, darker)); draw(slab, face, .002, .01, true, strong); slab.add(walls(face, -.03, 0)); draw(slab, face, -.032, .007, true, fine);
    draw(slab, [[-40.5, -122], [-30, -110], [30, -110], [40.5, -122]], .002, .006, false);
    draw(slab, circle(-14, -128, 2.6, 16), .003, .006, true, glow); draw(slab, circle(-7, -128, 2.6, 16), .003, .006, true, glow); // the pins that charge the mouse
    live.lights.dock = draw(slab, eye(0, -66, 2.2), .003, .01, true, red);
    draw(slab, round(-8, -8, 16, 3, 1.4), .003, .006, true, glow);
    live.frame = { far: 6.6, tilt: .95, pivot: .1, turn: -.45 };
  }

  if (kind === 'earbuds') {
    // the case standing, its front to the person (about 57 x 54 x 32.5 mm), with the two buds beside it, also standing
    const front = new T.Group(); front.rotation.x = Math.PI / 2; front.position.set(0, .0, 0); group.add(front);
    const bell = [[-28.5, 54], [28.5, 54], [28.5, 30], [26, 16], [19, 5], [8, 0], [-8, 0], [-19, 5], [-26, 16], [-28.5, 30]].map(([x, y]) => [x, y - 54]);
    for (const [d, k] of [[-.16, 1], [-.08, 1], [0, 1]]) draw(front, scale(bell, k, 0, -27), d, d ? .006 : .011, true, d ? fine : strong);
    front.add(block(bell, -.16, 0, darker));
    draw(front, [[-28.5, -16], [28.5, -16]], .001, .006, false);                                       // where the lid opens
    live.lights.case = draw(front, round(-11, -9, 22, 2.4, 1.2), .002, .008, true, glow);               // the light of the battery
    draw(front, eye(0, -36, 1.3), .002, .008, true, red);
    // a bud: the head with the ROG eye (its touch panel), the tip towards the ear, the long stem with the microphone at its end
    const bud = (x, side) => {
      const g = new T.Group(); g.position.x = M(x); front.add(g);
      const head = circle(0, -50, 10, 36); draw(g, head, 0, .009, true, strong); g.add(block(head, -.08, 0, darker));
      live.buttons[side] = draw(g, circle(0, -50, 6.5, 28), .002, .008, true, glow);
      draw(g, eye(0, -50, .45), .003, .005, true, red);
      const tip = [[side === 'left' ? 8 : -8, -56], [side === 'left' ? 15 : -15, -60], [side === 'left' ? 17 : -17, -52], [side === 'left' ? 10 : -10, -46]]; draw(g, tip, -.04, .007, true, fine);
      const stem = round(-4, -41, 8, 31, 3.6); draw(g, stem, 0, .009, true, strong); g.add(block(stem, -.06, 0, darker));
      live.lights[side] = draw(g, [[side === 'left' ? 2.4 : -2.4, -36], [side === 'left' ? 2.4 : -2.4, -16]], .002, .006, false, glow);
      draw(g, circle(0, -13, .9, 10), .002, .004, true, fine);
    };
    bud(-52, 'left'); bud(52, 'right');
    live.frame = { far: 5.8, tilt: .22, pivot: .27 };
  }

  if (kind === 'gamepad') {
    // the Kunai 3 has no drawing of its own here yet: a plain controller outline
    const g = [[-55, -20], [55, -20], [70, 5], [62, 35], [45, 38], [30, 20], [-30, 20], [-45, 38], [-62, 35], [-70, 5]];
    group.add(block(g, 0, .08, darker)); draw(group, g, .082, .01, true, strong);
    [[-35, -2], [35, 8]].forEach(([x, y]) => draw(group, circle(x, y, 9), .083, .008, true, glow));
    live.frame = { far: 5.6, tilt: .9, pivot: 0 };
  }
  return { group, live };
}

/** What the person does shows on the drawing: a key down, a mouse button, the wheel, the lights the mouse was told to show. */
export function pressGear(live, what, on) {
  const k = live.keys?.[what];
  if (k) { k.press = on ? 1 : 0; k.edge.material = on ? k.lit || (k.lit = k.edge.material.clone()) : k.base || (k.base = k.edge.material); if (on) k.lit.uniforms.uStrength.value = 3; return true; }
  const b = live.buttons?.[what];
  if (b) { b.userData.base ||= b.material; if (on) { b.userData.lit ||= b.material.clone(); b.userData.lit.uniforms.uStrength.value = 3.2; } b.material = on ? b.userData.lit : b.userData.base; return true; }
  return false;
}
export function moveGear(live, dt) {
  for (const k of Object.values(live.keys || {})) { const goal = k.up - k.press * .035; k.cap.position.y += (goal - k.cap.position.y) * Math.min(1, dt * 30); }
}
