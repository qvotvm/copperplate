import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMATS, format, phonePx, measure, fit, wrap, fitWrap, cardFrame, statusTrack } from '../kit/card.mjs';
import { brandInk, contrast, PALETTES } from '../kit/palette.mjs';
import { Plate } from '../kit/plate.mjs';

test('formats render to even pixel sizes and 4x5 is the tall one', () => {
  for (const f of Object.values(FORMATS)) { assert.equal(f.width * f.scale % 2, 0, f.name); assert.equal(f.height * f.scale % 2, 0, f.name); }
  assert.equal(format('4x5').width / format('4x5').height, 0.8);
  assert.deepEqual([format('16x9').width * format('16x9').scale, format('16x9').height * format('16x9').scale], [1920, 1080]);
  assert.throws(() => format('9x16'), /Unknown card format/);
  assert.ok(Math.abs(phonePx(36, format('4x5')) - 13) < 0.01);
});

test('fit shrinks to the room and refuses below the minimum', () => {
  assert.equal(fit('short', 40, 20, 1000), 40);
  const s = fit('a longer line of roman text', 40, 12, 300);
  assert.ok(s < 40 && measure('a longer line of roman text', s) <= 300);
  assert.throws(() => fit('this can not fit at all', 40, 30, 50), RangeError);
});

test('wrap keeps every word, respects the width and the line budget', () => {
  const text = 'read fifteen locked positions from the saved feed and matched each to its pair';
  const lines = wrap(text, 30, 400);
  assert.equal(lines.join(' '), text);
  for (const l of lines) assert.ok(measure(l, 30) <= 400, l);
  assert.throws(() => wrap(text, 30, 400, { lines: 1 }), RangeError);
  assert.throws(() => wrap('0123456789abcdef0123456789abcdef', 30, 200, { kind: 'mono' }), RangeError);
  const hard = wrap('tests/test_lp.py::test_lock_line_drops_the_note', 30, 400, { kind: 'mono', hard: true });
  assert.equal(hard.join(''), 'tests/test_lp.py::test_lock_line_drops_the_note');
  for (const l of hard) assert.ok(measure(l, 30, 'mono') <= 400, l);
  const orphan = 'printed pair, pool version and unlock date per lock', greedy = wrap(orphan, 30, 600), even = wrap(orphan, 30, 600, { balance: true });
  assert.deepEqual(greedy, ['printed pair, pool version and unlock date per', 'lock']);
  assert.equal(even.length, 2); assert.equal(even.join(' '), orphan);
  assert.ok(even[1].split(' ').length >= 3, even[1]);
  for (const l of even) assert.ok(measure(l, 30) <= 600, l);
  const fitted = fitWrap(text, 40, 20, 400, { lines: 3 });
  assert.ok(fitted.lines.length <= 3 && fitted.size < 40);
});

test('brandInk keeps a colour that already prints and darkens one that does not', () => {
  const paper = PALETTES.ledger.paper;
  assert.equal(brandInk('#471b20', { paper }), '#471b20');
  for (const hex of ['#24da76', '#ffd400', '#ff5a1f', '#7ad7ff']) {
    const ink = brandInk(hex, { paper });
    assert.match(ink, /^#[0-9a-f]{6}$/);
    assert.ok(contrast(ink, paper) >= 3.5, `${hex} -> ${ink}`);
    assert.notEqual(ink, hex);
  }
  assert.ok(contrast(brandInk('#1b3a2a', { paper: PALETTES.box.paper }), PALETTES.box.paper) >= 3.5);
  assert.throws(() => brandInk('green'), /#rrggbb/);
});

test('frame leaves a content box inside the sheet and the track marks one step', () => {
  const f = format('4x5'), p = new Plate({ palette: 'ledger', width: f.width, height: f.height });
  const box = cardFrame(p);
  assert.ok(box.left > 0 && box.right < f.width && box.top > 0 && box.bottom < f.height && box.right - box.left > f.width * 0.8);
  const cells = statusTrack(p, ['sketch', 'running', 'shipped'], 'running', box.left, 300, box.right - box.left, 70);
  assert.deepEqual(cells.map(c => c.current), [false, true, false]);
  assert.ok(Math.abs(cells[2].x + cells[2].width - box.right) < 1e-6);
  assert.throws(() => statusTrack(p, ['sketch', 'running', 'shipped'], 'done', 0, 0, 900, 70), RangeError);
  assert.match(p.svg(), /<svg/);
});
