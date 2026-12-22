// Colors are temperatures, as in a thermal camera: each palette goes from cold to hot.
export const PALETTES = {
  ironbow: ['#0f0a3a', '#2c25c0', '#a01ea6', '#f2485a', '#ffa02e', '#fff2b8'],
  arctic: ['#071433', '#0e4aa8', '#1a9be6', '#66e3f0', '#ffd27a', '#fff7de'],
  lava: ['#22060a', '#6d0d16', '#cf1a28', '#ff5226', '#ffae2b', '#fff0c4'],
  phosphor: ['#04170f', '#08562f', '#12a557', '#62e884', '#dcf771', '#ffffff'],
  ultraviolet: ['#0d0828', '#34188a', '#6a3cff', '#b06bff', '#ff80d6', '#ffe9f8'],
  whitehot: ['#101216', '#3a4049', '#828b95', '#c4cbd2', '#eef2f5', '#ffffff'],
  turbo: ['#30123b', '#4686fb', '#1be5b5', '#a4fc3c', '#fb7e21', '#d02f05'],
  viridis: ['#440154', '#3e4a89', '#26828e', '#35b779', '#b5de2b', '#fde725'],
  plasma: ['#0d0887', '#6a00a8', '#b12a90', '#e16462', '#fca636', '#f0f921'],
  inferno: ['#0c0826', '#420a68', '#932667', '#dd513a', '#fca50a', '#fcffa4'],
  magma: ['#0b0924', '#3b0f70', '#8c2981', '#de4968', '#fe9f6d', '#fcfdbf'],
  synthwave: ['#120a33', '#3d1a8f', '#a020c8', '#ff2e97', '#ff8a5c', '#ffe66d'],
};
const BY_MAKER = { Lenovo: 'arctic', Dell: 'arctic', HP: 'arctic', Samsung: 'arctic', Alienware: 'arctic', Razer: 'phosphor', Acer: 'phosphor', MSI: 'lava', Gigabyte: 'lava', Valve: 'ultraviolet', Framework: 'whitehot', Apple: 'whitehot' };
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
/** What a name or a list of the person's own ('#112233,#445566') stands for. */
export const listOf = name => PALETTES[name] || (/^#/.test(name) ? name.split(',') : PALETTES.ironbow);
const FINE = 16;  // steps of every palette, however many colors it has, mixed in linear light as the drawing mixes them
const spread = (list, many) => Array.from({ length: many }, (_, n) => { const at = n / (many - 1) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(at)), f = at - i; return list[i].map((v, c) => Math.sqrt(v * v + (list[i + 1][c] ** 2 - v * v) * f)); });
/** The same colors told with more or fewer of them. */
export const recount = (list, many) => many === list.length ? list : spread(list.map(rgb), many).map(one => '#' + one.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join(''));
let stops = spread(PALETTES.ironbow.map(rgb), FINE), goal = stops;

export const forMaker = maker => BY_MAKER[maker] || 'ironbow';
export function pick(name) { goal = spread(listOf(name).map(rgb), FINE); }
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
