import test from 'node:test';
import assert from 'node:assert/strict';
import { PALETTES, palette, contrast, luminance } from '../kit/palette.mjs';
import { Plate } from '../kit/plate.mjs';
import { rect } from '../kit/geometry.mjs';

test('every preset is three #rrggbb tones with a readable line ink and a visible second ink', () => {
  for (const [name, p] of Object.entries(PALETTES)) {
    assert.deepEqual(Object.keys(p).sort(), ['ink', 'ink2', 'paper'], name);
    for (const v of Object.values(p)) assert.match(v, /^#[0-9a-f]{6}$/, name);
    assert.ok(contrast(p.ink, p.paper) >= 7, `${name}: ink on paper ${contrast(p.ink, p.paper).toFixed(2)}`);
    assert.ok(contrast(p.ink2, p.paper) >= 3, `${name}: ink2 on paper ${contrast(p.ink2, p.paper).toFixed(2)}`);
    assert.notEqual(p.ink, p.ink2, name);
  }
});
test('contrast is symmetric and spans 1..21', () => {
  assert.equal(contrast('#000000', '#ffffff'), 21);
  assert.equal(contrast('#ffffff', '#000000'), 21);
  assert.equal(contrast('#180b51', '#180b51'), 1);
  assert.ok(luminance('#f6f1e4') > luminance('#e09a62') && luminance('#e09a62') > luminance('#180b51'));
  assert.throws(() => luminance('indigo'), /#rrggbb/);
});
test('palette returns a copy and refuses unknown names', () => {
  const p = palette('box'); p.ink = '#000000';
  assert.equal(PALETTES.box.ink, '#f6f1e4');
  assert.throws(() => palette('sepia'), /Unknown palette: sepia/);
  assert.throws(() => palette('toString'), /Unknown palette/);
});
test('a plate takes its paper and both inks from a preset, and explicit colours override it', () => {
  const draw = options => { const p = new Plate({ width: 200, height: 100, grain: false, ...options }); p.shape(rect(20, 20, 60, 40), { tone: 0.5 }); p.line(0, 90, 200, 90, { ink: 2 }); return p; };
  const box = draw({ palette: 'box' }), svg = box.svg();
  assert.deepEqual([box.paper, box.ink, box.ink2], ['#180b51', '#f6f1e4', '#e09a62']);
  assert.match(svg, /data-inks="#f6f1e4 #e09a62" data-paper-colour="#180b51"/);
  assert.match(svg, /<rect width="100%" height="100%" fill="#180b51"\/>/);
  assert.match(svg, /data-knockout="true"[^>]*fill="#180b51"/);
  assert.match(svg, /stroke="#e09a62"/);
  const mixed = draw({ palette: 'box', ink2: '#ffffff' });
  assert.deepEqual([mixed.paper, mixed.ink, mixed.ink2], ['#180b51', '#f6f1e4', '#ffffff']);
  const plain = draw({});
  assert.deepEqual([plain.paper, plain.ink, plain.ink2], ['#f3ecd8', '#132636', undefined]);
  assert.throws(() => new Plate({ palette: 'sepia' }), /Unknown palette/);
});
test('the same drawing in two presets differs only in colour', () => {
  const draw = name => { const p = new Plate({ palette: name, width: 200, height: 100, grain: false }); p.shape(rect(20, 20, 60, 40), { tone: 0.5 }); p.line(0, 90, 200, 90, { ink: 2 }); return p.svg(); };
  const strip = s => s.replace(/#[0-9a-f]{6}/gi, '#');
  assert.equal(strip(draw('box')), strip(draw('bond')));
  assert.notEqual(draw('box'), draw('bond'));
});
