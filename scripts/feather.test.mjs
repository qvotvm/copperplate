import test from 'node:test';
import assert from 'node:assert/strict';
import { Plate } from '../kit/plate.mjs';
import { inside, edgeDistance, bounds } from '../kit/geometry.mjs';
import { featherShape, feather, wing } from '../kit/vignettes.mjs';

const points = d => [...d.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map(m => [Number(m[1]), Number(m[2])]);
const strokes = p => p.items.filter(i => i.kind === 'path');

test('a feather outline is closed, deterministic and as long and wide as asked', () => {
  const spec = { at: [100, 400], dir: -40, length: 300, width: 70, seed: 3 }, a = featherShape(spec), b = featherShape(spec);
  assert.equal(a.outline.d, b.outline.d); assert.ok(a.outline.d.endsWith('Z'));
  const tip = a.spine(1), root = a.spine(0);
  assert.ok(Math.abs(Math.hypot(tip[0] - root[0], tip[1] - root[1]) - 300) < 12, 'the bend adds little to the length');
  const widest = Math.max(...Array.from({ length: 50 }, (_, i) => a.half(1, i / 49) + a.half(-1, i / 49)));
  assert.ok(widest > 62 && widest <= 70.001);
  assert.equal(a.half(1, 0.05), 0, 'the quill is bare');
  assert.notEqual(featherShape({ ...spec, seed: 4 }).outline.d, a.outline.d, 'splits move with the seed');
});
test('barbs stay inside the vane, part at the splits and never drop below the audit minimum', () => {
  const draw = splits => { const p = new Plate(); return [p, feather(p, { at: [100, 400], dir: -40, length: 300, width: 70, splits })]; };
  const [p, g] = draw(2), barbs = strokes(p).filter(i => i.clip === 'shape-0');
  assert.ok(barbs.length > 100);
  for (const b of barbs) { assert.ok(b.weight >= 0.6); for (const q of points(b.d)) assert.ok(inside(q, g.outline) || edgeDistance(q, g.outline) < 1.5); }
  assert.ok(new Set(barbs.map(b => b.weight)).size >= 3, 'barbs swell with shade');
  const [whole] = draw(0);
  assert.ok(strokes(whole).length > strokes(p).length, 'a split removes barbs');
});
test('the second ink prints the barbs and leaves the outline in the first', () => {
  const p = new Plate({ ink: '#14202b', ink2: '#a5521f' });
  feather(p, { ink: 2, lineInk: 1 });
  const svg = p.svg('');
  assert.ok((svg.match(/stroke="#a5521f"/g) ?? []).length > 100);
  const outline = strokes(p).find(i => !i.clip && i.d.endsWith('Z'));
  assert.equal(outline.ink, 1);
});
test('a wing lays flight feathers then coverts, keeps them under the leading edge and mirrors exactly', () => {
  const p = new Plate(), w = wing(p, { at: [200, 600], size: 300 });
  assert.equal(w.feathers.length, 15 + 15 + 17 + 22);
  assert.ok(w.feathers[0].length > w.feathers[14].length, 'the tip primary is drawn first and is the longest');
  const all = bounds(w.feathers.flatMap(f => f.outline.points));
  assert.ok(all.x > 200 - 60 && all.right > 200 + 300 * 1.4 && all.bottom < 600 + 300 * 0.5);
  // Every covert root sits on or below the arm: no vane bulges far above the leading edge.
  for (let i = 0; i <= 20; i++) { const b = w.bone(i / 20); for (const f of w.feathers.slice(15)) for (const q of f.outline.points) if (Math.abs(q[0] - b[0]) < 2) assert.ok(q[1] > b[1] - 300 * 0.03); }
  const q = new Plate(), m = wing(q, { at: [200, 600], size: 300, mirror: true });
  for (const i of [0, 14, 20, 40, 68]) {
    // The vanes swap sides in a mirror, so the outline is walked the other way: compare extents, not point order.
    const a = bounds(w.feathers[i].outline.points), c = bounds(m.feathers[i].outline.points);
    assert.ok(Math.abs(a.x + c.right - 400) < 1e-6 && Math.abs(a.right + c.x - 400) < 1e-6 && Math.abs(a.y - c.y) < 1e-6 && Math.abs(a.bottom - c.bottom) < 1e-6);
  }
  const again = new Plate(); wing(again, { at: [200, 600], size: 300 });
  assert.equal(again.svg(''), p.svg(''));
});
