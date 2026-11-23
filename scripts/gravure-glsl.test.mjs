import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, findChrome } from './browser.mjs';
import { rule, engr, flatEngr, gravureGLSL } from '../kit/gravure.mjs';

// Read normalized RGBA8 coverage from a real WebGL2 shader, not a JS translation.
test('CPU and WebGL2 agree on ruling, crossing and flat baseline coverage', { skip: !findChrome() && 'Chrome not found; GLSL parity requires Chrome' }, async () => {
  const b = await browser({ width: 32, height: 32 });
  try {
    const cases = [];
    for (const options of [{}, { paperThreshold: .1, primarySlope: .8, primaryMax: .4, minStroke: 1.2, moireStart: .1, moireEnd: .25 }]) {
      for (const [s, u, fw] of [[0, .5, .1], [.035, .5, .1], [.037, .5, .1], [.04, .5, .1], [.08, -.5, .1], [.5, .37, .12], [.51, .5, .27], [.81, .5, .34], [1, -.1, .01], [1, .25, 1], [.9, .5, 0]]) {
        cases.push({ options, s, u, fw });
      }
    }
    for (const { options, s, u, fw } of cases) {
      const literal = n => Number.isInteger(n) ? `${n}.0` : String(n);
      const n = [s, u, fw].map(literal);
      const expected = [rule(u, s, fw, options), engr(s, u, fw, .5, .1, .5, .1, options), flatEngr(s, u, fw, options)];
      const fragment = `#version 300 es\nprecision highp float;\nout vec4 color;\n${gravureGLSL(options)}\nvoid main(){color=vec4(rule(${n[1]},${n[0]},${n[2]}),engr(${n.join(',')},.5,.1,.5,.1),flatEngr(${n.join(',')}),1.);}`;
      const actual = await b.evaluate(`(() => {
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
        const gl = canvas.getContext('webgl2', {antialias:false});
        if (!gl) throw new Error('WebGL2 unavailable');
        const shader = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
        const p = gl.createProgram();
        gl.attachShader(p,shader(gl.VERTEX_SHADER,'#version 300 es\\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0.,1.);}'));
        gl.attachShader(p,shader(gl.FRAGMENT_SHADER,${JSON.stringify(fragment)})); gl.linkProgram(p);
        if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        gl.useProgram(p); gl.bindVertexArray(gl.createVertexArray()); gl.disable(gl.DITHER); gl.drawArrays(gl.TRIANGLES,0,3);
        const bytes = new Uint8Array(4); gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
        if(gl.getError()!==gl.NO_ERROR) throw new Error('Coverage readback failed');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return [...bytes].slice(0,3).map(v=>v/255);
      })()`);
      actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) <= 1 / 255 + 1e-5,
        `channel ${i}: GPU ${value}, CPU ${expected[i]}, case ${JSON.stringify({options,s,u,fw})}`));
    }
    if (b.errors.length) throw new Error(b.errors.join('\n'));
  } finally { await b.close(); }
});
