import test from 'node:test';
import assert from 'node:assert/strict';
import { compareFrames, phoneCheck } from './phone-check.mjs';

const frame = (time, aliasingIndex) => ({ time, aliasingIndex });
test('phone criteria use each time, the baseline and the absolute limit', () => {
  const compared = compareFrames([frame(2, 4), frame(0, 5), frame(7, 6.01), frame(9, 6)],
    [frame(2, 4.2), frame(0, 4.9), frame(7, 7), frame(9, 6)]);
  assert.deepEqual(compared.map(f => f.time), [2, 0, 7, 9]);
  assert.deepEqual(compared.map(f => f.pass), [true, false, false, true]);
  assert.ok(Math.abs(compared[0].delta + .2) < 1e-12);
  assert.equal(compared[1].baselineAliasingIndex, 4.9);
  assert.deepEqual(compareFrames([frame(0, 6), frame(1, 6.001)]).map(f => f.pass), [true, false]);
  assert.throws(() => compareFrames([frame(0, 1)], [frame(1, 1)]), /sample times/);
  assert.throws(() => compareFrames([frame(0, 1)], []), /sample times/);
});
test('invalid sampling is rejected before encoding', async () => {
  for (const times of [[], [-1], [NaN], [Infinity]]) await assert.rejects(phoneCheck('unused.mp4', { times }), /finite times/);
  await assert.rejects(phoneCheck('unused.mp4', { times: [0], fps: 0 }), /fps/);
});

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const ffmpeg = process.env.FFMPEG_PATH ?? 'ffmpeg';
const hasFFmpeg = spawnSync(ffmpeg, ['-version'], { stdio: 'ignore' }).status === 0;
test('CLI keeps paired artifacts on a strict failure and succeeds for an equal baseline', { skip: !hasFFmpeg && 'ffmpeg unavailable' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'copperplate-phone-test-'));
  try {
    for (const [file, source] of [['flat.mp4', 'color=c=black:s=780x438:r=2:d=1'], ['pattern.mp4', 'testsrc2=size=780x438:rate=2:duration=1']]) {
      const made = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', source, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, file)], { encoding: 'utf8' });
      assert.equal(made.status, 0, made.stderr);
    }
    const run = (input, baseline, out, extra = []) => spawnSync(process.execPath,
      ['scripts/phone-check.mjs', join(dir, input), '--baseline', join(dir, baseline), '--times', '0,.5', '--out', join(dir, out), ...extra], { encoding: 'utf8' });
    const failed = run('pattern.mp4', 'flat.mp4', 'fail', ['--strict']);
    assert.equal(failed.status, 1, failed.stderr);
    const result = JSON.parse(readFileSync(join(dir, 'fail/phone-check.json')));
    assert.equal(result.pass, false);
    assert.ok(result.frames.every(f => f.delta > 0 && f.baselineAliasingIndex === 0));
    assert.ok(existsSync(join(dir, 'fail/baseline/contact-sheet.png')));
    assert.match(failed.stdout, /gravure=.*baseline=.*delta=/);
    assert.equal(run('pattern.mp4', 'flat.mp4', 'informational').status, 0);
    const equal = run('flat.mp4', 'flat.mp4', 'equal', ['--strict']);
    assert.equal(equal.status, 0, equal.stderr);
    const passed = JSON.parse(readFileSync(join(dir, 'equal/phone-check.json')));
    assert.equal(passed.pass, true);
    assert.ok(passed.frames.every(f => f.delta === 0));
    const missing = run('flat.mp4', 'flat.mp4', 'short', ['--times', '2']);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /No frame/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
