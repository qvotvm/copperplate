import test from 'node:test';
import assert from 'node:assert/strict';
import { arrow, inside, bounds } from '../kit/geometry.mjs';
import { parallel } from '../kit/hatch.mjs';
import { Plate } from '../kit/plate.mjs';

const points = d => [...d.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map(m => [Number(m[1]), Number(m[2])]);
const samples = run => { const p = points(run.d); return p.slice(1).flatMap((b, i) => [0.1, 0.5, 0.9].map(t => [p[i][0] + (b[0] - p[i][0]) * t, p[i][1] + (b[1] - p[i][1]) * t])); };

test('arrow is one closed outline from tail to tip, in any direction', () => {
  const s = arrow(0, 0, 200, 0, { shaft: 12, head: 30, headWidth: 34 });
  assert.equal(s.rings.length, 1);
  for (const x of [2, 60, 120, 168, 185, 198]) assert.ok(inside([x, 0], s), `axis point ${x} inside`);
  assert.ok(!inside([100, 7], s) && !inside([100, -7], s), 'shaft is 12 wide');
  assert.ok(inside([100, 5.5], s) && inside([100, -5.5], s));
  assert.ok(inside([185, 8], s) && !inside([185, 9.5], s), 'head narrows to the tip');
  const b = bounds(s.points);
  assert.deepEqual([b.x, b.right, b.y, b.bottom], [0, 200, -17, 17]);
  const v = bounds(arrow(10, 10, 10, 160, { shaft: 12, head: 30, headWidth: 34 }).points);
  assert.deepEqual([v.x, v.right, v.y, v.bottom], [-7, 27, 10, 160]);
  const back = arrow(200, 50, 0, 50, { shaft: 12, head: 30, headWidth: 34 });
  assert.ok(inside([20, 50 + 7], back) && !inside([188, 50 + 7], back), 'a leftward arrow has its head on the left');
});
test('hatching an arrow stays inside it, and an arrow shorter than its head is refused', () => {
  const s = arrow(20, 30, 260, 110, { shaft: 16, head: 36, headWidth: 44 });
  const runs = parallel(s, { angle: 0, spacing: 3, form: 0, highlight: 0 });
  assert.ok(runs.length > 10);
  for (const run of runs) for (const p of samples(run)) assert.ok(inside(p, s));
  assert.throws(() => arrow(0, 0, 20, 0, { head: 30 }), /longer than its head/);
});

const MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><mask id="m" maskUnits="userSpaceOnUse"><rect width="100" height="100" fill="#fff"/><line x1="0" y1="0" x2="100" y2="100" stroke="#000" stroke-width="6"/></mask><g mask="url(#m)"><path d="M10,10L90,10L90,90Z" fill="#180b51"/></g><circle cx="80" cy="80" r="8" fill="#180B51"/></svg>';

test('a single-colour mark is placed in the plate ink, scaled, with its mask kept and its ids scoped', () => {
  const p = new Plate({ ink: '#f1f4ff', paper: '#180b51', width: 600, height: 300 });
  p.mark(MARK, 40, 20, 50).mark(MARK, 300, 20, 100, { fill: 'paper' });
  const svg = p.svg();
  assert.match(svg, /<g transform="translate\(40 20\) scale\(0\.5\)"[^>]*data-mark="true"/);
  assert.match(svg, /<g transform="translate\(300 20\) scale\(1\)"[^>]*data-mark="true"/);
  assert.equal((svg.match(/fill="#f1f4ff"/g) ?? []).length, 3, 'the first mark group, its path and its circle take the ink');
  assert.equal((svg.match(/<path d="M10,10L90,10L90,90Z" fill="#180b51"\/>/g) ?? []).length, 1, 'the second mark is in the paper colour');
  assert.equal((svg.match(/fill="#fff"/g) ?? []).length, 2, 'mask white kept');
  assert.equal((svg.match(/stroke="#000"/g) ?? []).length, 2, 'mask black kept');
  assert.ok(!/id="m"/.test(svg) && !/url\(#m\)/.test(svg), 'mask id scoped');
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'ids unique across two marks');
  for (const id of ids.filter(i => i.startsWith('mark-'))) assert.ok(svg.includes(`url(#${id})`), `${id} referenced`);
  assert.ok(!/data-mark="true"[^>]*data-engrave|data-engrave[^>]*data-mark="true"/.test(svg), 'marks are not engraved strokes');
  const prefixed = p.svg('', 'demo-2-');
  assert.ok(/id="demo-2-mark-0-m"/.test(prefixed) && /url\(#demo-2-mark-0-m\)/.test(prefixed));
  assert.throws(() => p.mark('<svg><path d="M0,0"/></svg>', 0, 0, 10), /viewBox/);
});

test('panel takes a line weight, so a ground on night paper can read pale', async () => {
  const { panel } = await import('../kit/type.mjs');
  const p = new Plate({ ink: '#f1f4ff', paper: '#180b51', width: 200, height: 100 });
  panel(p, 10, 10, 100, 40, { gap: 2.2, angles: [0], weight: 1.4 });
  const ground = p.items.filter(i => i.kind === 'path' && i.clip === 'shape-0');
  assert.ok(ground.length > 10 && ground.every(r => r.weight === 1.4), 'the ground runs carry the weight');
  const q = new Plate(); panel(q, 0, 0, 50, 20);
  assert.ok(q.items.filter(i => i.clip === 'shape-0').every(r => r.weight === 0.7), 'default unchanged');
});

test('tick is one closed check mark: both arms filled, the notch above the elbow open', async () => {
  const { tick } = await import('../kit/geometry.mjs');
  const s = tick(100, 50, 40);
  assert.equal(s.rings.length, 1);
  const b = bounds(s.points);
  assert.ok(b.x >= 100 - 0.01 && b.right <= 140 + 0.01 && b.y >= 50 - 0.01 && b.bottom <= 50 + 40 + 0.01, 'inside its size box');
  const at = (u, v) => [100 + u * 40, 50 + v * 40];
  for (const [u, v] of [[0.12, 0.56], [0.24, 0.72], [0.36, 0.86], [0.55, 0.6], [0.75, 0.34], [0.9, 0.14]]) assert.ok(inside(at(u, v), s), `arm point ${u},${v}`);
  assert.ok(!inside(at(0.36, 0.55), s), 'notch above the elbow is open');
  assert.ok(!inside(at(0.8, 0.8), s) && !inside(at(0.1, 0.1), s), 'corners are open');
  const runs = parallel(s, { angle: 0, spacing: 1.5, form: 0, highlight: 0 });
  assert.ok(runs.length > 8);
  for (const run of runs) for (const p of samples(run)) assert.ok(inside(p, s));
});

test('crate engraves an isometric box: three faces back to front, each hatched along its own edge and kept inside it', async () => {
  const { crate } = await import('../kit/vignettes.mjs');
  const p = new Plate({ width: 300, height: 300 });
  const box = crate(p, { at: [150, 250], size: 100, height: 80, tones: [0.2, 0.5, 0.8] });
  assert.deepEqual(Object.keys(box), ['top', 'left', 'right']);
  assert.equal(p.items.filter(i => i.kind === 'knockout').length, 3);
  const b = bounds([...box.top.points, ...box.left.points, ...box.right.points]);
  const c = Math.cos(Math.PI / 6) * 100;
  assert.ok(Math.abs(b.bottom - 250) < 0.01 && Math.abs(b.x - (150 - c)) < 0.01 && Math.abs(b.right - (150 + c)) < 0.01, 'bottom vertex at `at`, width from `size`');
  assert.ok(Math.abs(b.y - (250 - 100 - 80)) < 0.01, 'height plus the top face');
  assert.ok(inside([150 - c / 2, 250 - 40 - 25], box.left) && inside([150 + c / 2, 250 - 40 - 25], box.right) && inside([150, 250 - 80 - 50], box.top));
  ['top', 'left', 'right'].forEach((face, k) => {
    const hatched = p.items.filter(i => i.kind === 'path' && i.clip === `shape-${k}`);
    assert.ok(hatched.length > 4, `${face} is hatched`);
    for (const run of hatched) for (const q of samples(run)) assert.ok(inside(q, box[face]), `${face} hatch inside its face`);
  });
  const count = k => p.items.filter(i => i.kind === 'path' && i.clip === `shape-${k}`).length;
  assert.ok(count(2) > count(0), 'the darker face carries more lines');
  const q = new Plate({ width: 300, height: 300, ink: '#f6f1e4', ink2: '#e09a62', paper: '#180b51' });
  crate(q, { at: [150, 250], size: 60, ink: 2, lineInk: 1 });
  assert.ok(q.items.filter(i => i.kind === 'path' && i.clip).every(i => i.ink === 2) && q.items.filter(i => i.kind === 'path' && !i.clip).every(i => i.ink === 1), 'hatch and outline inks are separate');
});

test('a plate can set text in the mono face, and fontCSS embeds it only when asked', async () => {
  const { fontCSS, standaloneHTML } = await import('../kit/export.mjs');
  const p = new Plate({ width: 200, height: 100 });
  p.text('9 s', 20, 40, { font: 'mono', size: 18 });
  assert.match(p.svg(), /font-family="PlateMono"/);
  assert.ok(!fontCSS().includes('PlateMono'), 'default faces unchanged');
  assert.match(fontCSS({ mono: true }), /font-family:PlateMono;font-style:normal;font-weight:100 800;src:url\(data:font\/woff2;base64,/);
  assert.ok(standaloneHTML(p).includes('font-family:PlateMono'), 'a plate that uses mono carries the face');
  assert.ok(!standaloneHTML(new Plate()).includes('font-family:PlateMono'));
});
