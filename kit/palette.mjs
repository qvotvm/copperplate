// Tonal presets: one paper and two inks per look, so a plate is recoloured by name instead of by hand.
// Use new Plate({ palette: 'box' }), or spread palette('box') into your own options. Explicit colours still win.
export const PALETTES = Object.freeze({
  bond: Object.freeze({ paper: '#f3ecd8', ink: '#132636', ink2: '#471b20' }),    // cream stock, blue-black line, oxblood second ink
  night: Object.freeze({ paper: '#0f0640', ink: '#f6f1e4', ink2: '#c49a5a' }),   // deep indigo plate, ivory line, brass
  box: Object.freeze({ paper: '#180b51', ink: '#f6f1e4', ink2: '#e09a62' }),     // the cool box field: indigo, ivory line, warm brass
  frost: Object.freeze({ paper: '#120840', ink: '#cfc8ff', ink2: '#f6f1e4' }),   // lavender line on the deepest indigo, ivory for the one accent
  ledger: Object.freeze({ paper: '#f6f1e4', ink: '#180b51', ink2: '#a8642f' })   // ivory page, indigo line, burnt brass that still reads on paper
});
export function palette(name) {
  if (!Object.hasOwn(PALETTES, name)) throw new Error(`Unknown palette: ${name}. Known: ${Object.keys(PALETTES).join(', ')}`);
  return { ...PALETTES[name] };
}
const channel = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export function luminance(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`Expected #rrggbb, got ${hex}`);
  const n = parseInt(m[1], 16);
  return 0.2126 * channel(n >> 16) + 0.7152 * channel(n >> 8 & 255) + 0.0722 * channel(n & 255);
}
// WCAG contrast ratio, 1..21. A line ink wants 7 or more against its paper; a second ink 3 or more.
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
// A brand colour as a printable second ink: the hue is kept and the colour is darkened (or, on a dark plate, lightened)
// in small steps until it stands off the paper by `min`. A colour that already passes comes back unchanged, so a card
// can take a partner's published colour as a parameter and still keep its lines readable.
export function brandInk(hex, { paper = PALETTES.ledger.paper, min = 3.5 } = {}) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`Expected #rrggbb, got ${hex}`);
  if (!(min >= 1 && min <= 12)) throw new RangeError('brandInk min is a contrast ratio from 1 to 12');
  const n = parseInt(m[1], 16), rgb = [n >> 16, n >> 8 & 255, n & 255], dark = luminance(paper) < 0.18;
  const at = k => '#' + rgb.map(v => Math.round(dark ? v + (255 - v) * k : v * (1 - k)).toString(16).padStart(2, '0')).join('');
  for (let k = 0; k <= 1.0001; k += 0.02) if (contrast(at(k), paper) >= min) return at(k);
  throw new RangeError(`No shade of ${hex} reaches contrast ${min} on ${paper}`);
}
