import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, findChrome } from './browser.mjs';
import { levels, lift, imageGravureShader, imageGravurePage, imageTones, IMAGE_DEFAULTS } from '../kit/gravure-image.mjs';
import { PALETTES } from '../kit/palette.mjs';

const ramp = n => Array.from({ length: n }, (_, i) => i / (n - 1));
// A dark warm photo: most of the frame under 0.12, a few highlights near white (the generated bell-on-desk case).
const darkPhoto = () => Array.from({ length: 4000 }, (_, i) => i % 10 === 0 ? 0.8 + (i % 7) / 35 : (i % 97) / 97 * 0.12);

test('levels on a full ramp keep gamma at 1 and set percentile black and white points', () => {
  const lv = levels(ramp(1001));
  assert.ok(Math.abs(lv.black - IMAGE_DEFAULTS.low) < 2 / 255);
  assert.ok(Math.abs(lv.white - IMAGE_DEFAULTS.high) < 2 / 255);
  assert.equal(lv.gamma, 1);
});
test('a dark photo is lifted, a bright plate is not darkened', () => {
  const dark = levels(darkPhoto());
  assert.ok(dark.gamma < 1 && dark.gamma >= IMAGE_DEFAULTS.minGamma, `gamma ${dark.gamma}`);
  const median = 0.06;
  assert.ok(lift(median, dark) > 2 * median, `lifted ${lift(median, dark)}`);
  const bright = levels(ramp(500).map(v => 0.3 + 0.7 * v));
  assert.equal(bright.gamma, 1);
});
test('levels survive flat, empty and non-finite input', () => {
  for (const lum of [[], [NaN, Infinity], Array(50).fill(0), Array(50).fill(1), Array(50).fill(0.4)]) {
    const lv = levels(lum);
    for (const v of Object.values(lv)) assert.ok(Number.isFinite(v));
    assert.ok(lv.white > lv.black);
    for (const l of [0, 0.2, 1]) { const y = lift(l, lv); assert.ok(y >= 0 && y <= 1); }
  }
});
test('lift is monotonic and never below the linear stretch when gamma <= 1', () => {
  const lv = { black: 0.05, white: 0.7, gamma: 0.6 };
  let prev = -1;
  for (const l of ramp(200)) {
    const y = lift(l, lv), linear = lift(l, { ...lv, gamma: 1 });
    assert.ok(y >= prev - 1e-12 && y >= linear - 1e-12);
    prev = y;
  }
});
test('options are validated', () => {
  assert.throws(() => levels([0.5], { lows: 0.1 }), /Unknown image option/);
  assert.throws(() => levels([0.5], { low: 0.9, high: 0.5 }), /levels/);
  assert.throws(() => imageGravurePage('x', { mode: 'dusk' }), /mode/);
});

test('tones: legacy pairs without a palette, presets decide night or day by luminance', () => {
  assert.deepEqual(imageTones(), { paper: '#0f0640', ink: '#fafaf7', night: true });
  assert.deepEqual(imageTones({ mode: 'day' }), { paper: '#fafaf7', ink: '#180b51', night: false });
  const night = Object.keys(PALETTES).filter(name => imageTones({ palette: name }).night).sort();
  assert.deepEqual(night, ['box', 'frost', 'night']);
  for (const name of Object.keys(PALETTES)) {
    const t = imageTones({ palette: name });
    assert.equal(t.paper, PALETTES[name].paper);
    assert.equal(t.ink, PALETTES[name].ink);
  }
  assert.deepEqual(imageTones({ palette: { paper: '#FFFFFF', ink: '#000000' } }), { paper: '#ffffff', ink: '#000000', night: false });
  assert.throws(() => imageTones({ palette: 'sepia' }), /Unknown palette/);
  assert.throws(() => imageTones({ palette: { paper: '#fff' } }), /palette must be/);
  assert.throws(() => imageTones({ palette: { paper: '#101010', ink: '#101010' } }), /same luminance/);
  assert.throws(() => imageTones({ palette: 'ledger', mode: 'night' }), /day palette/);
  assert.throws(() => imageTones({ palette: 'box', mode: 'day' }), /night palette/);
});
test('shader and page: default output is unchanged, a palette bakes its own paper and line', () => {
  const legacy = imageGravureShader();
  assert.match(legacy, /vec3\(15\., 6\., 64\.\) \/ 255\./);
  assert.match(legacy, /night > \.5 \? mix\(deep, ivory, c\) : mix\(ivory, ink, c\)/);
  const box = imageGravureShader({}, {}, imageTones({ palette: 'box' }));
  assert.match(box, /mix\(vec3\(24\., 11\., 81\.\) \/ 255\., vec3\(246\., 241\., 228\.\) \/ 255\., c\)/);
  assert.doesNotMatch(box, /deep/);
  const plain = imageGravurePage('x'), ledger = imageGravurePage('x', { palette: 'ledger' });
  assert.match(plain, /background:#0f0640/);
  assert.match(plain, /'night'\), 1\)/);
  assert.equal(plain, imageGravurePage('x', { mode: 'night' }));
  assert.match(ledger, /background:#f6f1e4/);
  assert.match(ledger, /'night'\), 0\)/);
  assert.throws(() => imageGravurePage('x', { palette: 'ledger', mode: 'night' }), /day palette/);
});

test('WebGL2: a palette plate stays between its paper and its line', { skip: !findChrome() && 'Chrome not found; WebGL2 check requires Chrome' }, async () => {
  const b = await browser({ width: 64, height: 64 });
  try {
    for (const name of ['box', 'ledger']) {
      const t = imageTones({ palette: name }), frag = imageGravureShader({}, {}, t);
      const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
      const paper = hex(t.paper), ink = hex(t.ink);
      const range = await b.evaluate(`(() => {
        const W = 160, H = 160, canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
        const gl = canvas.getContext('webgl2', { antialias: false }); if (!gl) throw new Error('WebGL2 unavailable');
        const sh = (k, s) => { const z = gl.createShader(k); gl.shaderSource(z, s); gl.compileShader(z); if (!gl.getShaderParameter(z, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(z)); return z; };
        const p = gl.createProgram();
        gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0.,1.);}'));
        gl.attachShader(p, sh(gl.FRAGMENT_SHADER, ${JSON.stringify(frag)})); gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        gl.useProgram(p); gl.bindVertexArray(gl.createVertexArray());
        const S = 128, px = new Uint8Array(S * S * 4);
        for (let i = 0; i < S * S; i++) { const v = Math.round((i % S) / (S - 1) * 255); px.set([v, v, v, 255], i * 4); }
        const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.viewport(0, 0, W, H); gl.uniform2f(gl.getUniformLocation(p, 'res'), W, H);
        gl.uniform3f(gl.getUniformLocation(p, 'lv'), 0, 1, 1); gl.uniform1f(gl.getUniformLocation(p, 'night'), ${t.night ? 1 : 0});
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const out = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, out);
        const lo = [255, 255, 255], hi = [0, 0, 0];
        for (let i = 0; i < out.length; i += 4) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], out[i + k]); hi[k] = Math.max(hi[k], out[i + k]); }
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return { lo, hi };
      })()`);
      for (let k = 0; k < 3; k++) {
        const a = Math.min(paper[k], ink[k]), z = Math.max(paper[k], ink[k]);
        assert.ok(range.lo[k] >= a - 2 && range.hi[k] <= z + 2, `${name} channel ${k}: ${range.lo[k]}..${range.hi[k]} outside ${a}..${z}`);
        assert.ok(range.hi[k] - range.lo[k] > (z - a) * 0.6, `${name} channel ${k} uses too little of the range: ${range.lo[k]}..${range.hi[k]}`);
      }
    }
    if (b.errors.length) throw new Error(b.errors.join('\n'));
  } finally { await b.close(); }
});

test('WebGL2: shader compiles and the lift opens up a dark image', { skip: !findChrome() && 'Chrome not found; WebGL2 check requires Chrome' }, async () => {
  const b = await browser({ width: 64, height: 64 });
  try {
    const frag = imageGravureShader();
    const dark = levels(darkPhoto());
    const mean = lv => b.evaluate(`(() => {
      const W = 192, H = 192, canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
      const gl = canvas.getContext('webgl2', { antialias: false }); if (!gl) throw new Error('WebGL2 unavailable');
      const sh = (k, s) => { const z = gl.createShader(k); gl.shaderSource(z, s); gl.compileShader(z); if (!gl.getShaderParameter(z, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(z)); return z; };
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0.,1.);}'));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, ${JSON.stringify(frag)})); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      gl.useProgram(p); gl.bindVertexArray(gl.createVertexArray());
      const S = 128, px = new Uint8Array(S * S * 4);
      for (let i = 0; i < S * S; i++) { const v = i % 10 === 0 ? 220 : Math.round((i % 97) / 97 * 30); px.set([v, v * .8, v * .6, 255], i * 4); }
      const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.viewport(0, 0, W, H); gl.uniform2f(gl.getUniformLocation(p, 'res'), W, H);
      gl.uniform3f(gl.getUniformLocation(p, 'lv'), ${lv.black}, ${lv.white}, ${lv.gamma}); gl.uniform1f(gl.getUniformLocation(p, 'night'), 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const out = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, out);
      let sum = 0; for (let i = 0; i < out.length; i += 4) sum += out[i]; gl.getExtension('WEBGL_lose_context')?.loseContext();
      return sum / (W * H) / 255;
    })()`);
    const plain = await mean({ black: 0, white: 1, gamma: 1 }), lifted = await mean(dark);
    assert.ok(lifted > plain * 1.3, `lifted ${lifted} vs plain ${plain}`);
    if (b.errors.length) throw new Error(b.errors.join('\n'));
  } finally { await b.close(); }
});
