// Colors are temperatures, as in a thermal camera: each palette goes from cold to hot.
export const PALETTES = {
  ironbow: ['#150a3c', '#4a1fb8', '#b01fa0', '#f2485a', '#ffa02e', '#fff2b8'],
  arctic: ['#071433', '#0e4aa8', '#1a9be6', '#66e3f0', '#ffd27a', '#fff7de'],
  lava: ['#22060a', '#6d0d16', '#cf1a28', '#ff5226', '#ffae2b', '#fff0c4'],
  phosphor: ['#04170f', '#08562f', '#12a557', '#62e884', '#dcf771', '#ffffff'],
  ultraviolet: ['#0d0828', '#34188a', '#6a3cff', '#b06bff', '#ff80d6', '#ffe9f8'],
  whitehot: ['#101216', '#3a4049', '#828b95', '#c4cbd2', '#eef2f5', '#ffffff'],
};
const BY_MAKER = { Lenovo: 'arctic', Dell: 'arctic', HP: 'arctic', Samsung: 'arctic', Alienware: 'arctic', Razer: 'phosphor', Acer: 'phosphor', MSI: 'lava', Gigabyte: 'lava', Valve: 'ultraviolet', Framework: 'whitehot', Apple: 'whitehot' };
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
let stops = PALETTES.ironbow.map(rgb), goal = stops;

export const forMaker = maker => BY_MAKER[maker] || 'ironbow';
export function pick(name) { goal = (PALETTES[name] || PALETTES.ironbow).map(rgb); }
/** One palette melts into the next. Returns whether it is still changing. */
export function melt(share) {
  let far = 0;
  stops = stops.map((stop, i) => stop.map((v, c) => { const d = goal[i][c] - v; far = Math.max(far, Math.abs(d)); return v + d * share; }));
  return far > .002;
}
export function color(heat) {
  const at = Math.min(.9999, Math.max(0, heat)) * (stops.length - 1), i = Math.floor(at), f = at - i;
  return stops[i].map((v, c) => v + (stops[i + 1][c] - v) * f);
}
export const css = (heat, alpha = 1) => `rgb(${color(heat).map(v => Math.round(v * 255)).join(' ')} / ${alpha})`;
/** Of a chip: 30 °C is cold, 95 °C is the hottest color. */
export const heatOf = degrees => degrees == null ? .42 : Math.min(1, Math.max(0, (degrees - 30) / 60));
export const all = () => stops.flat();
