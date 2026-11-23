// Result cards for a feed: a sheet in a social format, a quiet engine-turned frame, text that is measured before it is
// cut, and a status track. A card is data in, plate out: the layout refuses what it cannot hold instead of overlapping.
import { latheBand } from './guilloche.mjs';
import { rect } from './geometry.mjs';
import { caps, panel, reversed } from './type.mjs';

// Units are pixels at scale 1. 4x5 is the tallest picture a timeline shows whole; 16x9 renders at 1920 x 1080.
export const FORMATS = Object.freeze({
  '4x5': Object.freeze({ name: '4x5', width: 1080, height: 1350, scale: 1 }),
  '1x1': Object.freeze({ name: '1x1', width: 1080, height: 1080, scale: 1 }),
  '16x9': Object.freeze({ name: '16x9', width: 1600, height: 900, scale: 1.2 })
});
export function format(name) {
  if (!Object.hasOwn(FORMATS, name)) throw new Error(`Unknown card format: ${name}. Known: ${Object.keys(FORMATS).join(', ')}`);
  return FORMATS[name];
}
// How tall a unit size lands on a phone that shows the card full width. Labels want 11 or more, body text 12.
export const phonePx = (size, fmt, phone = 390) => size * phone / fmt.width;

// Advance widths of the bundled faces in ems, rounded up so estimates err wide. Mono is exact (Martian Mono, 700 / 1000).
const ADVANCE = Object.freeze({ roman: 0.43, bold: 0.5, caps: 0.62, display: 0.68, mono: 0.7 });
export function measure(text, size, kind = 'roman', tracking = 0) {
  if (!Object.hasOwn(ADVANCE, kind)) throw new Error(`Unknown face: ${kind}`);
  return [...String(text)].length * (size * ADVANCE[kind] + tracking);
}
// The largest size from `size` down to `min` at which the text fits `max` units. Throws when even `min` is too wide.
export function fit(text, size, min, max, kind = 'roman', tracking = 0) {
  let s = size;
  while (s > min && measure(text, s, kind, tracking) > max) s -= 0.5;
  if (measure(text, s, kind, tracking) > max) throw new RangeError(`"${text}" does not fit in ${Math.round(max)} units`);
  return s;
}
// Greedy word wrap by measured width. A token wider than the line is cut hard when `hard` is set (hashes, paths, test
// names in mono), otherwise the wrap throws. More than `lines` lines throws. `balance` keeps the line count and evens
// the lines out, so a paragraph never ends on one orphaned word.
export function wrap(text, size, max, { kind = 'roman', tracking = 0, lines = Infinity, hard = false, balance = false } = {}) {
  if (balance) {
    const greedy = wrap(text, size, max, { kind, tracking, lines, hard });
    if (greedy.length < 2) return greedy;
    let lo = max / greedy.length, hi = max, best = greedy;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2; let tried = null;
      try { tried = wrap(text, size, mid, { kind, tracking, hard }); } catch (e) { if (!(e instanceof RangeError)) throw e; }
      if (tried && tried.length === greedy.length) { best = tried; hi = mid; } else lo = mid;
    }
    return best;
  }
  const out = []; let line = '';
  const room = t => measure(t, size, kind, tracking) <= max;
  for (let word of String(text).trim().split(/\s+/).filter(Boolean)) {
    while (!room(word)) {
      if (!hard) throw new RangeError(`"${word}" is wider than a line of ${Math.round(max)} units`);
      if (line) { out.push(line); line = ''; }
      let k = [...word].length - 1;
      while (k > 1 && !room([...word].slice(0, k).join(''))) k--;
      out.push([...word].slice(0, k).join('')); word = [...word].slice(k).join('');
    }
    if (!line) line = word;
    else if (room(`${line} ${word}`)) line += ` ${word}`;
    else { out.push(line); line = word; }
  }
  if (line) out.push(line);
  if (out.length > lines) throw new RangeError(`"${text}" needs ${out.length} lines, the block holds ${lines}`);
  return out;
}
// The largest size at which the text wraps into `lines` lines or fewer.
export function fitWrap(text, size, min, max, options = {}) {
  for (let s = size; s >= min; s -= 0.5) { try { return { size: s, lines: wrap(text, s, max, options) }; } catch (e) { if (!(e instanceof RangeError)) throw e; } }
  throw new RangeError(`"${text}" does not fit ${options.lines ?? 'the'} lines of ${Math.round(max)} units at size ${min}`);
}

// The frame: two rules with an engine-turned band between them, in the second ink. No corner blocks. Returns the box
// that is left for the content.
export function cardFrame(plate, { margin = 14, band = 20, pad = 30, ink = 2, cycles } = {}) {
  const W = plate.width, H = plate.height, inner = margin + band + 12;
  plate.rectangle(margin, margin, W - 2 * margin, H - 2 * margin, { weight: 1.5, category: 'frame', ink, frame: true });
  const bx = margin + 6 + band / 2, n = cycles ?? Math.round((W + H) / 15 / 4) * 4;
  plate.paths(latheBand(bx, bx, W - 2 * bx, H - 2 * bx, band, { cycles: n, loops: 8 }), { category: 'ornament', ink });
  plate.rectangle(inner, inner, W - 2 * inner, H - 2 * inner, { weight: 1.1, category: 'frame', ink, frame: true });
  return { left: inner + pad, right: W - inner - pad, top: inner + pad, bottom: H - inner - pad };
}

// A row of steps with the current one reversed out of a hatched panel and the others as open cells. Engraved, never
// coloured in: the state reads without the second ink, and only the current step takes it.
export function statusTrack(plate, steps, current, x, y, w, h, { size = 30, gap = 14, ink = 2, tracking = 4 } = {}) {
  if (!Array.isArray(steps) || steps.length < 2) throw new RangeError('A status track needs two or more steps');
  if (!steps.includes(current)) throw new RangeError(`"${current}" is not one of ${steps.join(', ')}`);
  const cw = (w - gap * (steps.length - 1)) / steps.length, cells = [];
  steps.forEach((step, i) => {
    const cx = x + i * (cw + gap), label = String(step).toUpperCase(), s = fit(label, size, 10, cw - 24, 'caps', tracking), on = step === current;
    if (on) { panel(plate, cx, y, cw, h, { corner: 8, ink }); reversed(plate, label, cx + cw / 2, y + h / 2 + s * 0.36, { size: s, tracking, ink }); }
    else { plate.path(rect(cx, y, cw, h).d, { weight: 0.9, category: 'panel' }); caps(plate, label, cx + cw / 2, y + h / 2 + s * 0.3, { size: s * 0.82, tracking }); }
    cells.push({ step, x: cx, y, width: cw, height: h, current: on });
  });
  return cells;
}
