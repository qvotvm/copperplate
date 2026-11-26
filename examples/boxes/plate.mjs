import { Plate } from '../../kit/plate.mjs';
import { isoView, slip } from '../../kit/boxes.mjs';
import { boxField } from '../../kit/boxes-svg.mjs';
import { LINES } from './sample.mjs';

// A static plate without three.js: fifteen sample boxes at one moment. Most stand closed, two are still gathering,
// one is lifting away, one slot is empty, one slot kept its slip tab, and sample-13, front centre, carries lines of code on its face.
export const T = 10;
export const PLATE_ROWS = Object.freeze(Array.from({ length: 15 }, (_, i) => {
  const id = `sample-${String(i + 1).padStart(2, '0')}`, created = i < 13 ? i * 0.6 : 9.48 + (i - 13) * 0.26;
  if (i === 12) return slip({ id, label: 'sample 13', content: { lines: LINES }, created });
  if (i === 9) return slip({ id, label: 'sample 10', content: { mark: 's' }, created, removed: 8 });
  return Object.freeze({ id, created, removed: i === 3 ? 6 : i === 5 ? 9.7 : null });
}));
export function plate({ palette = 'box', width = 1600, height = 1000, grain = true } = {}) {
  const p = new Plate({ palette, width, height, grain });
  p.title = 'Sample box field';
  boxField(p, PLATE_ROWS, T, { view: isoView({ origin: [width / 2, height * 0.53], scale: 118 }), columns: 5, seed: 'sample' });
  return p;
}
