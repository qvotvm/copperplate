import { polygon, polyline, f } from './geometry.mjs';
import { crate } from './vignettes.mjs';
import { BOX_DEFAULTS, FACES, boxTones, field, lifecycle, slipAt, particles, particleFrame, tabQuad } from './boxes.mjs';

// Engraves a box field from kit/boxes.mjs on a Plate in isometric drawing: hatched faces lit top, front and right,
// slips on a face, particles for boxes in the air, dashed empty slots and the tabs that outlive their boxes.
// view is an isoView from kit/boxes.mjs. Only the top, front and right faces are seen.
const SEEN = ['top', 'front', 'right'], ADVANCE = 0.7;
const shift = (p, q, k = 1) => [p[0] + q[0] * k, p[1] + q[1] * k, p[2] + q[2] * k];
const apply = (m, [u, v]) => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]];
const tonesOf = p => boxTones('box', { paper: p.paper, ink: p.ink, ink2: p.ink2 ?? p.ink });

// The SVG matrix that sets face-local units on a face: 0..units across, 0..units down from its top left as seen from outside.
export function faceMatrix(view, position, size, face, units = 100) {
  const fc = FACES[face], corner = shift(position, shift(shift(fc.centre, fc.x, -0.5), fc.y, 0.5), size);
  const [ox, oy] = view.point(corner), [ux, uy] = view.axis(fc.x.map(v => v * size / units)), [vx, vy] = view.axis(fc.y.map(v => -v * size / units));
  return [ux, uy, vx, vy, ox, oy];
}
// What a slip carries on its face: a paper panel, the label over a rule, then text lines, a monogram or an empty frame for an image.
export function faceContent(p, { view, position, size = BOX_DEFAULTS.size, record, category = 'vignette' }) {
  if (!SEEN.includes(record.face) || record.content.kind === 'none') return;
  const m = faceMatrix(view, position, size, record.face), at = (u, v) => apply(m, [u, v]);
  p.shape(polygon([at(7, 7), at(93, 7), at(93, 93), at(7, 93)]), { tone: 0, outline: 0.8, category });
  const text = (s, x, y, options) => p.text(s, x, y, { font: 'mono', anchor: 'start', matrix: m, label: false, category: 'lettering', ...options });
  text(record.label, 13, 19, { size: 6.4, ink: 2 });
  p.path(polyline([at(13, 24), at(87, 24)]), { weight: 0.7, ink: 2, category });
  const { content } = record;
  if (content.kind === 'lines') {
    const step = Math.min(9.5, 60 / Math.max(1, content.lines.length)), longest = Math.max(...content.lines.map(l => l.text.length));
    const fontSize = Math.min(step * 0.74, 74 / (Math.max(longest, 1) * ADVANCE)), room = Math.floor(74 / (Math.max(fontSize, 4) * ADVANCE));
    content.lines.forEach((line, i) => text(line.text.slice(0, room), 13, 36 + i * step, { size: Number(Math.max(fontSize, 4).toFixed(2)), ink: line.ink }));
  } else if (content.kind === 'mark') p.text(content.mark, 50, 74, { font: 'display', size: 46, matrix: m, label: false, category: 'lettering' });
  else p.shape(polygon([at(18, 34), at(82, 34), at(82, 84), at(18, 84)]), { tone: 0, outline: 0.7, category });
}
// One closed box: three faces back to front, each hatched along its own edge in the tone its light gives it.
export function box(p, { view, position, size = BOX_DEFAULTS.size, tones = tonesOf(p).tones, angles = [30, 90, -30], mode = 'cross', record, outline = 1.1, weight = 1, category = 'vignette' }) {
  const [x, , z] = position, s = view.scale * size;
  const faces = crate(p, { at: view.point([x + size / 2, 0, z + size / 2]), size: s, height: s, tones: [tones.top, tones.front, tones.right], angles, mode, outline, weight, category, ink: 1, lineInk: 1 });
  if (record) faceContent(p, { view, position, size, record, category });
  return faces;
}
// An empty slot: its footprint dashed in the second ink, and the slip tab if one was left.
export function emptySlot(p, { view, position, size = BOX_DEFAULTS.size, dash = 0.09, gap = 0.07, weight = 0.9, tab, category = 'vignette' }) {
  const [x, , z] = position, h = size / 2, ring = [[x - h, 0, z - h], [x + h, 0, z - h], [x + h, 0, z + h], [x - h, 0, z + h]];
  const d = ring.map((a, i) => {
    const b = ring[(i + 1) % 4], parts = [];
    for (let t = 0; t < size - 1e-9; t += (dash + gap) * size) parts.push(polyline([view.point(shift(a, shift(b, a, -1), t / size)), view.point(shift(a, shift(b, a, -1), Math.min(size, t + dash * size) / size))]));
    return parts.join('');
  }).join('');
  p.path(d, { weight, ink: 2, category });
  if (tab) slotTab(p, { view, position, size, label: tab, category });
}
// The slip tab on the floor in front of a slot, its label set on the floor plane.
export function slotTab(p, { view, position, size = BOX_DEFAULTS.size, label, category = 'vignette' }) {
  const q = tabQuad(position, size), units = 100, k = q.width / units;
  p.shape(polygon(q.corners.map(view.point)), { tone: 0, outline: 0.9, ink: 2, category });
  const [ox, oy] = view.point(q.corners[3]), [ux, uy] = view.axis([k, 0, 0]), [vx, vy] = view.axis([0, 0, k]), deep = q.depth / k;
  p.text(label, 8, deep * 0.68, { font: 'mono', size: Number(Math.min(deep * 0.5, 84 / (Math.max(label.length, 1) * ADVANCE)).toFixed(2)), anchor: 'start', matrix: [ux, uy, vx, vy, ox, oy], ink: 2, label: false, category: 'lettering' });
}
// The points of a box in the air, as dots sized by their alpha.
export function cloud(p, { view, position, size = BOX_DEFAULTS.size, points, state, swell = [0.9, 2], category = 'vignette' }) {
  const frame = particleFrame(points, state), runs = [];
  for (let i = 0; i < points.count; i++) {
    const a = frame.alpha[i];
    if (a < 0.12) continue;
    const [sx, sy] = view.point(shift(position, [frame.position[i * 3], frame.position[i * 3 + 1], frame.position[i * 3 + 2]], size));
    runs.push({ d: `M${f(sx)},${f(sy)}l0.2,0`, weight: Number((swell[0] + (swell[1] - swell[0]) * Math.round(a * 4) / 4).toFixed(2)) });
  }
  p.paths(runs, { category });
}
// A whole field at time t, back to front. Rows are lifecycle rows or slip records; a record's face carries its content
// and its tab stays in the slot once the box is removed. Every slot that is not empty shows a fine footprint unless footprints is false.
export function boxField(p, rows, t, { view, columns, spacing, size = BOX_DEFAULTS.size, seed = 'field', count = 320, spread = [0.8, 2.4], tones = tonesOf(p).tones, angles, footprints = true, category = 'vignette' } = {}) {
  const fl = field(rows, { columns, spacing, size }), states = lifecycle(fl, t), records = new Map(fl.rows.map(r => [r.id, rows.find(q => q.id === r.id)]));
  const empty = new Set(states.filter(s => s.phase === 'removed').map(s => s.slot));
  if (footprints) p.path(fl.grid.slots.filter((_, i) => !empty.has(i)).map(([x, , z]) => { const h = size / 2; return polyline([[x - h, 0, z - h], [x + h, 0, z - h], [x + h, 0, z + h], [x - h, 0, z + h], [x - h, 0, z - h]].map(view.point)); }).join(''), { weight: 0.6, category });
  for (const s of [...states].sort((a, b) => a.position[0] + a.position[2] - b.position[0] - b.position[2] || a.slot - b.slot)) {
    const record = records.get(s.id), bears = record?.content && record.face, rs = bears ? slipAt(record, t) : null;
    if (s.phase === 'removed') { emptySlot(p, { view, position: s.position, size, tab: rs?.tab ? record.tab : null, category }); continue; }
    if (s.cloud) cloud(p, { view, position: s.position, size, points: particles(`${seed}:${s.id}`, count, { spread }), state: s, category });
    if (s.solid >= 0.5) box(p, { view, position: s.position, size, tones, angles, record: bears ? record : null, category });
    if (rs?.tab >= 0.5) slotTab(p, { view, position: s.position, size, label: record.tab, category });
  }
  return { field: fl, states };
}
