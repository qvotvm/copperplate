import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rule, engr, flatEngr, GRAVURE_GLSL, GRAVURE_DEFAULTS, gravureGLSL } from '../kit/gravure.mjs';

test('rule is monotonic in ink share at every phase and pixel pitch', () => {
  for (const fw of [0, .001, .05, .12, .2, .27, .34, .8, 2]) for (let j = -20; j <= 20; j++) {
    let previous = 0;
    for (let i = 0; i <= 100; i++) {
      const value = rule(j / 17, i / 100, fw);
      assert.ok(value >= previous - 1e-12 && value >= 0 && value <= 1);
      previous = value;
    }
  }
});
test('rule drops tiny ink shares and fades unresolved rulings to mean tone', () => {
  for (const u of [-1.7, 0, .25, .5, 13.999]) for (const fw of [0, .1, .27, .35, 2]) {
    for (const w of [-.2, 0, .001, .003]) assert.equal(rule(u, w, fw), 0);
    if (fw > .34) for (const w of [.004, .1, .4, .9]) assert.equal(rule(u, w, fw), w);
  }
});
test('subpixel strokes keep a minimum footprint and fade in alpha', () => {
  // At the centre, a very thin line still spans .84 pixels, with reduced alpha.
  assert.ok(Math.abs(rule(.5, .01, .1) - .92 * .12) < 1e-12);
  assert.ok(rule(.5, .02, .1) > rule(.5, .01, .1));
  assert.equal(rule(0, .1, .1), 0);
  assert.equal(rule(-.5, .4, .1), rule(.5, .4, .1));
});
test('JS twins retain the source ruling and swelling math', () => {
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const sourceRule = (u, w, fw) => {
    if (w <= .003) return 0;
    const f = Math.max(fw, 1e-4), d = Math.abs(u - Math.floor(u) - .5) / f;
    let hw = w * .5 / f;
    const a = clamp(hw * 2.4); hw = Math.max(hw, .42);
    const t = clamp((fw - .2) / (.34 - .2)), fade = t * t * (3 - 2 * t);
    return clamp(hw - d + .5) * a * (1 - fade) + w * fade;
  };
  let seed = 42;
  const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  for (let i = 0; i < 300; i++) {
    const u = [next() * 8 - 4, next() * 8 - 4, next() * 8 - 4], f = [next() * .4, next() * .4, next() * .4], s = next();
    assert.ok(Math.abs(rule(u[0], s, f[0]) - sourceRule(u[0], s, f[0])) < 1e-12);
    const expected = Math.max(sourceRule(u[0], clamp((s - .035) * 1.3, 0, .8), f[0]),
      sourceRule(u[1], clamp((s - .5) * 1.55, 0, .62), f[1]), sourceRule(u[2], clamp((s - .8) * 2, 0, .45), f[2]));
    assert.ok(Math.abs(engr(s, u[0], f[0], u[1], f[1], u[2], f[2]) - expected) < 1e-12);
  }
});
test('engr leaves highlights bare and gates the crossing families independently', () => {
  for (const s of [-1, 0, .02, .034999, .035]) assert.equal(engr(s, .5, .05, .5, .05, .5, .05), 0);
  assert.ok(engr(.1, .5, .1, 0, .001, 0, .001) > 0);
  // The other families sit in a gap, so they cannot mask the tested family.
  for (const s of [.1, .4, .5]) assert.equal(engr(s, 0, .001, .5, .1, 0, .001), 0);
  assert.ok(engr(.51, 0, .001, .5, .1, 0, .001) > 0);
  for (const s of [.1, .5, .79, .8]) assert.equal(engr(s, 0, .001, 0, .001, .5, .1), 0);
  assert.ok(engr(.81, 0, .001, 0, .001, .5, .1) > 0);
});
test('options parameterize both GLSL defines and CPU swelling without mutation', () => {
  const options = Object.freeze({ skyPitch: 12, secondThreshold: .6, secondSlope: 2, moireStart: .1, moireEnd: .2 });
  const glsl = gravureGLSL(options);
  assert.ok(glsl.includes('#define GRAVURE_SKY_PITCH 12.0'));
  assert.ok(glsl.includes('#define GRAVURE_SECOND_THRESHOLD 0.6'));
  assert.equal(engr(.55, 0, .001, .5, .1, 0, .001, options), 0);
  assert.ok(engr(.65, 0, .001, .5, .1, 0, .001, options) > 0);
  assert.equal(rule(0, .4, .21, options), .4);
  assert.equal(GRAVURE_DEFAULTS.secondThreshold, .5);
  for (const bad of [{ skyPitch: 0 }, { moireEnd: .1 }, { paperThreshold: .6 }, { thirdMax: 2 }, { primarySlope: NaN }, { unknown: 1 }]) {
    assert.throws(() => gravureGLSL(bad)); assert.throws(() => rule(.5, .2, .1, bad));
  }
});
test('GLSL provides the reusable helpers and the standalone demo embeds it exactly', () => {
  for (const name of ['rule', 'engr', 'flatEngr', 'gravureDensity', 'planeCoords', 'sphereCoords', 'sphereNormal', 'cylinderCoords', 'cylinderNormal',
    'skyCoord', 'waterCoord', 'formShade', 'cloudBank', 'cloudTone', 'sunburst', 'contour', 'reflectionPoint', 'reflectionGate', 'paperGrain']) {
    assert.match(GRAVURE_GLSL, new RegExp(`(?:float|vec[234]) ${name}\\(`));
  }
  assert.equal(GRAVURE_GLSL, gravureGLSL());
  const html = readFileSync(new URL('../examples/gravure/index.html', import.meta.url), 'utf8');
  assert.equal(html.match(/<script id="gravure-glsl" type="x-shader\/x-fragment">\n([\s\S]*?)<\/script>/)[1], GRAVURE_GLSL + '\n');
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=|\bfetch\(/);
});

test('flat baseline uses only the primary width curve across thresholds and options', () => {
  for (const options of [{}, { paperThreshold: .1, primarySlope: .8, primaryMax: .4, minStroke: 1.2 }]) {
    const o = { ...GRAVURE_DEFAULTS, ...options };
    for (const s of [-1, 0, .035, .04, .5, .8, 1, 2]) for (const u of [-1.5, -.1, 0, .25, .5, .9, 2.5]) for (const fw of [0, .01, .12, .27, .34, 1]) {
      assert.equal(flatEngr(s, u, fw, options), rule(u, Math.max(0, Math.min(o.primaryMax, (s - o.paperThreshold) * o.primarySlope)), fw, options));
    }
  }
  assert.throws(() => flatEngr(.5, .5, .1, { unknown: 1 }));
});
test('harbor embeds the kit verbatim and stays local and deterministic', () => {
  const html = readFileSync(new URL('../examples/gravure-harbor/index.html', import.meta.url), 'utf8');
  assert.equal(html.match(/<script id="gravure-glsl" type="x-shader\/x-fragment">\n([\s\S]*?)<\/script>/)[1], GRAVURE_GLSL + '\n');
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=|\bfetch\(|Math\.random|Date\.now|requestAnimationFrame/);
});
