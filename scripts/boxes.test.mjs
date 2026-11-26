import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  BOX_DEFAULTS, HOPS, FACES, FOLD, ease, layout, field, boxAt, lifecycle, fold, lid, faceCorners, multiply, place, transform,
  particles, particleFrame, orbit, project, facePose, fieldView, flight, faceOpens, slipDocks, slotReveals, hopProgress,
  slip, slipAt, tabQuad, isoView, boxTones, random, seedOf
} from '../kit/boxes.mjs';
import { boxField, faceMatrix } from '../kit/boxes-svg.mjs';
import { Plate } from '../kit/plate.mjs';
import { palette } from '../kit/palette.mjs';
import { browser, findChrome } from './browser.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const close = (a, b, eps, what) => a.forEach((v, i) => assert.ok(near(v, b[i], eps), `${what}[${i}]: ${v} vs ${b[i]}`));
const ROWS = [
  { id: 'sample-a', created: 0, removed: 4 },
  { id: 'sample-b', created: 0.5, removed: null },
  { id: 'sample-c', created: 1, removed: 1.3 },
  { id: 'sample-d', created: 2, removed: 6, build: 1.2, dissolve: 0.3 }
];

test('same seed and t give identical output, a different seed a different cloud', () => {
  for (const t of [-1, 0, 0.37, 1.15, 2.5, 4.2, 9]) assert.deepEqual(lifecycle(ROWS, t), lifecycle(ROWS, t));
  const a = particles('sample', 200), b = particles('sample', 200), c = particles('other', 200);
  assert.deepEqual([a.target, a.source, a.jitter], [b.target, b.source, b.jitter]);
  assert.notDeepEqual(a.source, c.source);
  for (const state of [boxAt(ROWS[3], 2.6), boxAt(ROWS[3], 6.1), boxAt(ROWS[0], 1)]) assert.deepEqual(particleFrame(a, state), particleFrame(b, state));
  assert.equal(seedOf('sample'), seedOf('sample')); assert.equal(random(7, 3, 1), random(7, 3, 1)); assert.notEqual(random(7, 3, 1), random(8, 3, 1));
  for (const u of [0, 0.3, 0.71, 1]) assert.deepEqual(fold(u), fold(u));
  const grid = layout(25, { columns: 5 }), camera = fieldView(grid, { aspect: 0.8 });
  assert.deepEqual(fieldView(grid, { aspect: 0.8 }), camera);
  for (const u of [0, 0.42, 1]) {
    assert.deepEqual(faceOpens(u, { camera, position: grid.slots[22] }), faceOpens(u, { camera, position: grid.slots[22] }));
    assert.deepEqual(slotReveals(u, { from: facePose({ position: grid.slots[22], aspect: 0.8 }), to: camera }), slotReveals(u, { from: facePose({ position: grid.slots[22], aspect: 0.8 }), to: camera }));
  }
  const source = readFileSync(resolve(root, 'kit/boxes.mjs'), 'utf8');
  assert.ok(!/Math\.random|Date\.now|performance\.now|new Date/.test(source.replace(/\/\/.*$/gm, '')), 'no clocks or Math.random in the core');
});

test('lifecycle: phases at their boundaries, removal mid-build, t outside every row, and bad rows refused', () => {
  const d = ROWS[3];
  assert.equal(boxAt(d, 1.999).phase, 'absent');
  assert.deepEqual([boxAt(d, 2).phase, boxAt(d, 2).u], ['building', 0]);
  assert.ok(near(boxAt(d, 2.6).u, 0.5));
  assert.deepEqual([boxAt(d, 3.2).phase, boxAt(d, 3.2).solid], ['alive', 1]);
  assert.deepEqual([boxAt(d, 6).phase, boxAt(d, 6).u], ['dissolving', 0]);
  assert.equal(boxAt(d, 6.3).phase, 'removed');
  const c = boxAt(ROWS[2], 1.4);
  assert.equal(c.phase, 'dissolving'); assert.ok(near(c.from, 0.3 / BOX_DEFAULTS.build), 'a box removed mid-build dissolves from how far it got');
  assert.ok(lifecycle(ROWS, -5).every(s => s.phase === 'absent' && s.solid === 0 && !s.cloud), 'before every row');
  assert.deepEqual(lifecycle(ROWS, 1e6).map(s => s.phase), ['removed', 'alive', 'removed', 'removed'], 'after every row; a null removal stays');
  assert.equal(boxAt({ id: 'z', created: 3, removed: 3 }, 3).phase, 'dissolving', 'removed at the instant of creation is allowed');
  assert.throws(() => boxAt({ id: 'x', created: 2, removed: 1 }, 0), /removed before it was created/);
  assert.throws(() => field([{ id: 'x', created: 2, removed: 1.999 }]), /removed before it was created/);
  assert.throws(() => field([{ id: 'x', created: 0 }, { id: 'x', created: 1 }]), /Duplicate box id: x/);
  assert.throws(() => field([{ created: 0 }]), /needs an id/);
  assert.throws(() => boxAt({ id: 'x', created: NaN }, 0), /created must be a finite/);
  for (const t of [NaN, Infinity, -Infinity, undefined]) assert.throws(() => lifecycle(ROWS, t), /t must be a finite/);
  assert.throws(() => field(ROWS, { count: 3 }), /do not fit/);
  assert.equal(hopProgress(-3, 1, 0.5), 0); assert.equal(hopProgress(99, 1, 0.5), 1); assert.equal(hopProgress(1.25, 1, 0.5), 0.5);
});

test('slots follow creation order and never move when later rows arrive', () => {
  const first = field(ROWS, { count: 9, columns: 3 }), later = field([...ROWS, { id: 'sample-e', created: 7, removed: null }, { id: 'sample-0', created: 9 }], { count: 9, columns: 3 });
  for (const r of ROWS) assert.equal(later.slot.get(r.id), first.slot.get(r.id));
  assert.deepEqual([...first.slot.keys()], ['sample-a', 'sample-b', 'sample-c', 'sample-d']);
  const tie = field([{ id: 'b', created: 1 }, { id: 'a', created: 1 }]);
  assert.deepEqual([tie.slot.get('a'), tie.slot.get('b')], [0, 1], 'ties go by id');
  const g = layout(6, { columns: 3, spacing: 2 });
  assert.deepEqual(g.slots.map(s => [...s]), [[-2, 0, -1], [0, 0, -1], [2, 0, -1], [-2, 0, 1], [0, 0, 1], [2, 0, 1]]);
  assert.deepEqual(g.bounds, { min: [-2.5, 0, -1.5], max: [2.5, 1, 1.5] });
  const view = isoView({ origin: [100, 50], scale: 10 });
  close(view.point([1, 0, 0]), [100 + 10 * Math.cos(Math.PI / 6), 55], 1e-12, 'x runs down right');
  close(view.point([0, 0, 1]), [100 - 10 * Math.cos(Math.PI / 6), 55], 1e-12, 'z runs down left');
  close(view.point([0, 1, 0]), [100, 40], 1e-12, 'y runs up');
});

test('fold: u = 0 is the flat net on the floor, u = 1 a closed unit box whose face corners coincide', () => {
  const flat = fold(0), shut = fold(1), key = p => p.map(v => Math.round(v * 1e6) / 1e6).join(',');
  for (const m of Object.values(flat)) for (const p of faceCorners(m)) assert.ok(near(p[1], 0), `flat corner y ${p[1]}`);
  const centres = Object.fromEntries(Object.entries(flat).map(([k, m]) => [k, transform(m, [0, 0, 0]).map(v => Math.round(v * 1e9) / 1e9 + 0)]));
  assert.deepEqual(centres, { bottom: [0, 0, 0], front: [0, 0, 1], back: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0], top: [0, 0, -2] }, 'a cross of six unit squares');
  const vertices = new Map();
  for (const [name, m] of Object.entries(shut)) {
    for (const p of faceCorners(m)) {
      const cube = p.map((v, i) => (i === 1 ? [0, 1] : [-0.5, 0.5]).find(c => near(v, c)));
      assert.ok(cube.every(v => v !== undefined), `${name} corner ${p} is a cube vertex`);
      vertices.set(key(cube), (vertices.get(key(cube)) ?? 0) + 1);
    }
    close(m.slice(8, 11), FACES[name].normal, 1e-12, `${name} normal`);
    close(m, FACES[name].matrix, 1e-12, `${name} closed`);
  }
  assert.equal(vertices.size, 8); assert.ok([...vertices.values()].every(n => n === 3), 'every vertex shared by three faces');
  const mid = fold(0.5);
  assert.ok(mid.front[13] > 0 && transform(mid.top, [0, 0, 0])[1] < 1, 'part way: the front is up, the lid not yet shut');
  assert.deepEqual(Object.keys(FOLD), ['front', 'right', 'left', 'back', 'top']);
  const shutLid = lid(0), open = lid(1, { angle: 90 });
  close(shutLid.top, FACES.top.matrix, 1e-12, 'lid shut');
  const [, , c3, c4] = faceCorners(open.top);
  close(c3, [0.5, 1, -0.5], 1e-12, 'hinge corner stays'); close(c4, [-0.5, 1, -0.5], 1e-12, 'hinge corner stays');
  close(faceCorners(open.top)[0], [-0.5, 2, -0.5], 1e-12, 'lid stands upright at 90 degrees');
});

test('face pose fills a 4:5, 1:1 and 16:9 frame: cover lands the face on two edges and its rect on all four corners', () => {
  for (const aspect of [4 / 5, 1, 16 / 9]) for (const face of Object.keys(FACES)) for (const fit of ['cover', 'contain']) for (const size of [1, 0.6]) {
    const position = [1.7, 0, -3.4], pose = facePose({ position, size, face, aspect, fit, fov: 28 });
    const corners = faceCorners(multiply(place(position, size), FACES[face].matrix)).map(p => project(pose, p));
    for (const [x, y, z] of corners) {
      assert.ok(z > 0, 'in front of the camera');
      const edge = fit === 'cover' ? Math.min(Math.abs(x), Math.abs(y)) : Math.max(Math.abs(x), Math.abs(y));
      assert.ok(near(edge, 1), `${face} ${fit} ${aspect.toFixed(2)}: corner at ${x}, ${y}`);
    }
    assert.ok(corners[0][0] < 0 && corners[0][1] < 0 && corners[2][0] > 0 && corners[2][1] > 0, `${face} reads upright, not mirrored`);
    if (fit === 'cover') {
      const { width, height } = pose.rect;
      assert.ok(near(width / height, aspect) && Math.max(width, height) <= 1 + 1e-12, 'the rect is the frame shape inside the face');
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = transform(multiply(place(position, size), FACES[face].matrix), [sx * width / 2, sy * height / 2, 0]);
        close(project(pose, p).slice(0, 2), [sx, sy], 1e-9, `${face} rect corner`);
      }
    }
  }
  const bled = facePose({ aspect: 1, bleed: 0.01 });
  assert.ok(faceCorners(FACES.front.matrix).every(p => Math.abs(project(bled, p)[0]) > 1), 'bleed overscans');
  assert.throws(() => facePose({ face: 'side' }), /Unknown face/);
  assert.throws(() => facePose({ fit: 'fill' }), /Unknown fit/);
});

test('field view frames the grid and flights meet their poses exactly', () => {
  for (const aspect of [4 / 5, 1, 16 / 9]) {
    const grid = layout(25, { columns: 5 }), pose = fieldView(grid, { aspect, margin: 0.1 }), { min, max } = grid.bounds;
    const ndc = [min[0], max[0]].flatMap(x => [0, 1].flatMap(y => [min[2], max[2]].map(z => project(pose, [x, y, z]))));
    assert.ok(ndc.every(([x, y, z]) => z > 0 && Math.abs(x) <= 0.9 + 1e-9 && Math.abs(y) <= 0.9 + 1e-9));
    assert.ok(ndc.some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) > 0.89), 'tight on the limiting edge');
    const xs = ndc.map(q => q[0]), ys = ndc.map(q => q[1]);
    assert.ok(Math.abs(Math.min(...xs) + Math.max(...xs)) < 0.02 && Math.abs(Math.min(...ys) + Math.max(...ys)) < 0.02, 'centred');
  }
  const a = orbit({ distance: 4, azimuth: 3, elevation: 0.2 }), b = orbit({ target: [1, 0, 1], distance: 9, azimuth: -3, elevation: 0.8 });
  assert.equal(flight(a, b, 0), a); assert.equal(flight(a, b, 1), b);
  const mid = flight(a, b, 0.5);
  assert.ok(near(mid.distance, 6, 1e-12), 'distance scales geometrically');
  assert.ok(near(Math.abs(mid.azimuth), Math.PI, 1e-12), 'azimuth turns the short way, across pi');
});

test('hops are monotone and exact at u = 0 and u = 1, with the brief\'s durations and easings', () => {
  assert.deepEqual([HOPS.A.duration, HOPS.A.ease, HOPS.D.duration, HOPS.D.ease, HOPS.E.duration, HOPS.E.overlap, [...HOPS.E.ease]], [0.5, 'cubicInOut', 0.47, 'cubicInOut', 0.67, 0.2, ['quadIn', 'cubicOut']]);
  const us = Array.from({ length: 101 }, (_, i) => i / 100), grid = layout(25, { columns: 5 });
  for (const [aspect, at] of [[4 / 5, grid.slots[22]], [1, grid.slots[20]], [16 / 9, grid.slots[24]], [16 / 9, grid.slots[22]]]) {
    const camera = fieldView(grid, { aspect }), A = us.map(u => faceOpens(u, { camera, position: at, face: 'front' }));
    for (let i = 1; i < A.length; i++) assert.ok(A[i].e >= A[i - 1].e && A[i].distance <= A[i - 1].distance + 1e-12, 'A comes toward the camera');
    assert.deepEqual(A[0].matrix, multiply(place(at), FACES.front.matrix), 'A starts on the box');
    const pose = facePose({ position: at, aspect }), { width, height } = pose.rect;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) close(project(camera, transform(A[100].matrix, [sx * width / 2, sy * height / 2, 0])).slice(0, 2), [sx, sy], 1e-9, 'A ends as a full-frame slip');
    for (const i of [25, 50, 75]) { const m = A[i].matrix; assert.ok(near(Math.hypot(m[0], m[1], m[2]), 1, 1e-12), 'A keeps the face unscaled'); }
    const E = us.map(u => slotReveals(u, { from: pose, to: camera }));
    for (let i = 1; i < E.length; i++) {
      assert.ok(E[i].drop <= E[i - 1].drop && E[i].camera.distance >= E[i - 1].camera.distance - 1e-12 && E[i].camera.position[1] >= E[i - 1].camera.position[1] - 1e-12, 'E withdraws down, pulls back and up');
    }
    assert.equal(E[0].camera, pose); assert.equal(E[100].camera, camera); assert.ok(E[0].drop === 0); assert.ok(near(E[100].drop, -1.1));
    const start = (HOPS.E.withdraw - HOPS.E.overlap) / HOPS.E.duration;
    assert.equal(slotReveals(start - 0.001, { from: pose, to: camera }).pull, 0); assert.ok(slotReveals(start + 0.01, { from: pose, to: camera }).pull > 0, 'the pull starts 0.2 s before the withdraw ends');
    assert.equal(slotReveals(HOPS.E.withdraw / HOPS.E.duration, { from: pose, to: camera }).withdraw, 1);
  }
  const from = { x: 0, y: 0, width: 1080, height: 1350 }, to = { x: 600, y: 900, width: 400, height: 60 }, D = us.map(u => slipDocks(u, { from, to, align: [0, 0.5] }));
  assert.deepEqual(D[0].rect, from); assert.equal(D[0].still, false); assert.equal(D[100].still, false); assert.ok(D[50].still, 'the content is a still in travel');
  const s = 60 / 1350;
  close([D[100].rect.x, D[100].rect.y, D[100].rect.width, D[100].rect.height], [600, 900, 1080 * s, 60], 1e-9, 'D lands in the row, aspect kept');
  for (let i = 1; i < D.length; i++) assert.ok(D[i].scale <= D[i - 1].scale + 1e-12 && Math.hypot(D[i].rect.x - 600, D[i].rect.y - 900) <= Math.hypot(D[i - 1].rect.x - 600, D[i - 1].rect.y - 900) + 1e-9, 'D shrinks toward the row');
  for (const d of D) assert.ok(near(d.rect.width / d.rect.height, 1080 / 1350, 1e-12));
  for (const [name, f] of Object.entries(ease)) { assert.equal(f(0), 0, name); assert.equal(f(1), 1, name); for (let i = 1; i <= 100; i++) assert.ok(f(i / 100) >= f((i - 1) / 100), name); }
});

test('a slip carries a label, one kind of face content and a tab that outlives its box', () => {
  const r = slip({ id: 'sample-9', label: 'sample 9', face: 'right', content: { lines: ['$ ls', { text: 'ok', ink: 2 }] }, created: 1, removed: 3 });
  assert.deepEqual(r.content, { kind: 'lines', lines: [{ text: '$ ls', ink: 1 }, { text: 'ok', ink: 2 }] });
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.content.lines));
  assert.equal(slip({ id: 1, created: 0, content: { mark: 's' } }).content.kind, 'mark');
  assert.equal(slip({ id: 1, created: 0, content: { image: 'face.png' } }).content.src, 'face.png');
  assert.throws(() => slip({ id: 1, created: 0, content: { mark: 's', lines: [] } }), /one of lines, mark or image/);
  assert.throws(() => slip({ id: 1, created: 0, face: 'inside' }), /Unknown face/);
  assert.equal(slipAt(r, 0).tab, 0);
  assert.deepEqual([slipAt(r, 2).tab, slipAt(r, 2).content, slipAt(r, 2).survives], [1, 1, false]);
  assert.deepEqual([slipAt(r, 10).phase, slipAt(r, 10).tab, slipAt(r, 10).content, slipAt(r, 10).survives], ['removed', 1, 0, true]);
  assert.equal(slipAt(slip({ id: 2, created: 0, removed: 1, tab: false }), 5).tab, 0);
  const q = tabQuad([2, 0, 3]);
  assert.ok(q.corners.every(p => p[1] === 0 && p[2] > 3.5), 'the tab lies on the floor in front of the slot');
});

const wellFormed = svg => {
  const body = svg.replace(/<style>[\s\S]*?<\/style>/g, ''), stack = [];
  for (const m of body.matchAll(/<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g)) {
    if (m[1]) assert.equal(stack.pop(), m[2], `closing ${m[2]}`);
    else if (!m[4]) stack.push(m[2]);
  }
  assert.equal(stack.length, 0, 'every element closed');
  assert.equal((body.match(/</g) ?? []).length, [...body.matchAll(/<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g)].length, 'every tag parses with quoted attributes');
  assert.ok(!/NaN|undefined|Infinity/.test(svg), 'no NaN, undefined or Infinity');
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'unique ids');
  for (const ref of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(ref[1]), `${ref[1]} defined`);
};
const SVG_ROWS = [
  { id: 's1', created: 0 }, { id: 's2', created: 1, removed: 4 }, { id: 's3', created: 2, removed: 9.6 },
  slip({ id: 's4', label: 'sample 4', content: { lines: ['$ make', { text: 'exit 0', ink: 2 }] }, created: 3 }),
  slip({ id: 's5', label: 'sample 5', content: { mark: 's' }, created: 4, removed: 6 }), { id: 's6', created: 9.7 }
];
const svgPlate = (options = {}) => {
  const p = new Plate({ width: 640, height: 400, grain: false, ink: '#f6f1e4', ink2: '#e09a62', paper: '#180b51', ...options });
  boxField(p, SVG_ROWS, 10, { view: isoView({ origin: [320, 210], scale: 64 }), columns: 3, seed: 'sample', count: 120 });
  return p.svg();
};

test('the SVG field is well formed, engraved in the plate inks, and byte-stable', () => {
  const svg = svgPlate();
  wellFormed(svg);
  assert.equal(svg, svgPlate(), 'two builds give the same bytes');
  assert.match(svg, /<text [^>]*font-family="PlateMono"[^>]*transform="matrix\([^)]+\)"[^>]*>\$ make<\/text>/, 'code lines set on the face with a matrix');
  assert.ok(svg.includes('>sample 5</text>') && !svg.includes('>s</text>'), 'the removed mark box left its tab, not its face');
  assert.ok((svg.match(/stroke="#e09a62"/g) ?? []).length >= 3, 'dashed slots and tabs in the second ink');
  assert.ok((svg.match(/<g clip-path="url\(#shape-/g) ?? []).length >= 6, 'three hatched faces for each of the two standing boxes');
  assert.ok(/l0\.2,0/.test(svg), 'boxes in the air are dotted');
  const hash = createHash('sha256').update(svg).digest('hex').slice(0, 16);
  assert.equal(hash, 'e468774eed4ddd0b', `the boxes plate changed; if that is intended, pin ${hash}`);
  const box = new Plate({ palette: 'box', width: 640, height: 400, grain: false });
  boxField(box, SVG_ROWS, 10, { view: isoView({ origin: [320, 210], scale: 64 }), columns: 3, seed: 'sample', count: 120 });
  assert.equal(box.svg().replace(/#[0-9a-f]{6}/gi, '#'), svg.replace(/#[0-9a-f]{6}/gi, '#'), 'palette box draws the same plate');
});

test('plate text takes an affine matrix, and the boxes modules hard-code no colour', () => {
  const p = new Plate({ width: 100, height: 100, grain: false });
  p.text('x', 1, 2, { matrix: [0.866, 0.5, 0, 1, 10, 20] }).text('y', 1, 2, { rotate: 30 });
  assert.match(p.svg(), /<text [^>]*transform="matrix\(0\.866 0\.5 0 1 10 20\)"[^>]*>x<\/text>/);
  assert.match(p.svg(), /transform="rotate\(30 1 2\)"/);
  const m = faceMatrix(isoView({ origin: [0, 0], scale: 100 }), [0, 0, 0], 1, 'front');
  close([m[0], m[1], m[2], m[3]], [Math.cos(Math.PI / 6), 0.5, 0, 1], 1e-12, 'front face shear');
  for (const file of ['kit/boxes.mjs', 'kit/boxes-svg.mjs', 'examples/boxes/scene.mjs']) assert.ok(!/#[0-9a-f]{6}\b|0x[0-9a-f]{6}\b/i.test(readFileSync(resolve(root, file), 'utf8')), `${file} takes its colours from the palette`);
  const t = boxTones('box'), pal = palette('box');
  assert.deepEqual([t.paper, t.ink, t.ink2, t.night], [pal.paper, pal.ink, pal.ink2, true]);
  assert.ok(t.tones.top > t.tones.front && t.tones.front > t.tones.right, 'night: the lit top carries the most line');
  const day = boxTones('ledger');
  assert.ok(!day.night && day.tones.top < day.tones.right, 'day: the lit top carries the least line');
});

test('the example page loads every module from this repository and three.js keeps its licence', async () => {
  const { standalone } = await import('../examples/boxes/build.mjs');
  const html = standalone(), map = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1]).imports;
  assert.deepEqual(Object.keys(map).sort(), ['copperplate/examples/boxes/sample.mjs', 'copperplate/examples/boxes/scene.mjs', 'copperplate/examples/boxes/vendor/three.core.min.js', 'copperplate/examples/boxes/vendor/three.module.min.js', 'copperplate/kit/boxes.mjs', 'copperplate/kit/gravure.mjs', 'copperplate/kit/palette.mjs']);
  assert.ok(!/https?:\/\//.test(html.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '')), 'no network URLs');
  assert.ok(Object.values(map).every(u => u.startsWith('data:text/javascript;base64,')));
  for (const file of ['three.core.min.js', 'three.module.min.js']) assert.ok(readFileSync(resolve(root, 'examples/boxes/vendor', file), 'utf8').startsWith('/**\n * @license\n * Copyright 2010-2025 Three.js Authors\n * SPDX-License-Identifier: MIT\n */'), `${file} licence header`);
  assert.match(readFileSync(resolve(root, 'examples/boxes/vendor/LICENSE'), 'utf8'), /^The MIT License\n\nCopyright © 2010-2025 three.js authors/);
  const scene = readFileSync(resolve(root, 'examples/boxes/scene.mjs'), 'utf8');
  for (const name of ['field', 'lifecycle', 'fold', 'particleFrame', 'fieldView', 'facePose', 'faceOpens', 'slotReveals', 'slipAt', 'tabQuad']) assert.match(scene, new RegExp(`\\b${name}\\(`), `the page uses ${name} from the kit`);
});

test('the example page seeks backwards exactly and its hop seams match pixel for pixel', { skip: !findChrome() && 'Chrome not found' }, async () => {
  const { standalone } = await import('../examples/boxes/build.mjs');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os');
  const dir = mkdtempSync(resolve(tmpdir(), 'boxes-test-')), page = resolve(dir, 'index.html');
  writeFileSync(page, standalone());
  const b = await browser({ width: 270, height: 338 });
  try {
    await b.open(page);
    await b.evaluate(`window.__px = t => { window.__seek(t); const c = document.querySelector('canvas'), g = document.createElement('canvas'); g.width = c.width; g.height = c.height; const x = g.getContext('2d'); x.drawImage(c, 0, 0); return x.getImageData(0, 0, g.width, g.height).data; };
      window.__diff = (a, b) => { const p = window.__px(a), q = window.__px(b); let m = 0; for (let i = 0; i < p.length; i++) m = Math.max(m, Math.abs(p[i] - q[i])); return m; }; true`);
    assert.equal(await b.evaluate('window.__duration'), 9);
    assert.equal(await b.evaluate('(() => { const a = window.__px(6.3); window.__px(1.2); window.__px(8.7); const c = window.__px(6.3); let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - c[i])); return m; })()'), 0, 'backward seek');
    assert.ok(await b.evaluate('window.__diff(4.4 - 1e-6, 4.4)') <= 2, 'hop A end and the face pose are the same frame');
    assert.ok(await b.evaluate('window.__diff(5.15 - 1e-6, 5.15)') <= 2, 'the held slip and the start of hop E are the same frame');
    assert.ok(await b.evaluate('window.__diff(0.4, 2.6)') > 0, 'the field moves');
    if (b.errors.length) throw new Error(b.errors.join('\n'));
  } finally { await b.close(); rmSync(dir, { recursive: true, force: true }); }
});
