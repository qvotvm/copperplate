// Engrave a raster (photo, scan or generated plate). The image supplies tone only; rulings come from kit/gravure.mjs.
import { gravureGLSL } from './gravure.mjs';
import { palette as preset, luminance } from './palette.mjs';

export const IMAGE_DEFAULTS = Object.freeze({
  low: 0.02, high: 0.995, quantile: 0.75, target: 0.45, minGamma: 0.45,
  toneLod: 2.2, formLod: 5, warp: 40, pitch: 6
});
function merge(options) {
  for (const key of Object.keys(options)) if (!(key in IMAGE_DEFAULTS)) throw new Error(`Unknown image option: ${key}`);
  const o = { ...IMAGE_DEFAULTS, ...options };
  if (!(o.low >= 0 && o.low < o.high && o.high <= 1)) throw new Error('Image levels need 0 <= low < high <= 1');
  if (!(o.target > 0 && o.target < 1 && o.minGamma > 0 && o.minGamma <= 1 && o.pitch > 0)) throw new Error('Invalid image option');
  return o;
}

// Black point, white point and a lifting gamma from luminance samples in 0..1.
// Gamma never darkens: a dark photo is opened up until the chosen quantile reaches target, a bright plate is left alone.
export function levels(lum, options = {}) {
  const o = merge(options), bins = new Float64Array(256);
  let n = 0;
  for (const v of lum) { if (!Number.isFinite(v)) continue; bins[Math.max(0, Math.min(255, Math.round(v * 255)))]++; n++; }
  if (!n) return { black: 0, white: 1, gamma: 1 };
  const at = q => { let acc = 0; for (let i = 0; i < 256; i++) { acc += bins[i]; if (acc >= q * n) return i / 255; } return 1; };
  const black = Math.min(at(o.low), 1 - 4 / 255), white = Math.max(at(o.high), Math.min(1, black + 4 / 255));
  const span = Math.max(white - black, 1e-6), mid = Math.min(1, Math.max(1e-3, (at(o.quantile) - black) / span));
  const gamma = mid >= o.target ? 1 : Math.min(1, Math.max(o.minGamma, Math.log(o.target) / Math.log(mid)));
  return { black, white, gamma };
}

export function lift(l, { black = 0, white = 1, gamma = 1 } = {}) {
  return Math.pow(Math.min(1, Math.max(0, (l - black) / Math.max(white - black, 1e-6))), gamma);
}

// Paper and line for an image plate. Without a palette: night is ivory line on deep, day is indigo ink on ivory.
// With one (a name from kit/palette.mjs or { paper, ink }), the lighter of the two decides night or day.
const LEGACY = Object.freeze({ night: Object.freeze({ paper: '#0f0640', ink: '#fafaf7' }), day: Object.freeze({ paper: '#fafaf7', ink: '#180b51' }) });
export function imageTones({ mode, palette } = {}) {
  if (mode !== undefined && !['night', 'day'].includes(mode)) throw new Error('mode must be night or day');
  if (palette === undefined) { const m = mode ?? 'night'; return { ...LEGACY[m], night: m === 'night' }; }
  const p = typeof palette === 'string' ? preset(palette) : palette;
  if (!p || typeof p.paper !== 'string' || typeof p.ink !== 'string') throw new Error('palette must be a preset name or { paper, ink }');
  const a = luminance(p.paper), b = luminance(p.ink);
  if (a === b) throw new Error('palette paper and ink have the same luminance');
  const night = b > a;
  if (mode !== undefined && (mode === 'night') !== night) throw new Error(`palette is a ${night ? 'night' : 'day'} palette, mode says ${mode}`);
  return { paper: p.paper.toLowerCase(), ink: p.ink.toLowerCase(), night };
}
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return `vec3(${n >> 16}., ${n >> 8 & 255}., ${n & 255}.) / 255.`; };

// Fragment shader: uniforms img (sampler2D with mipmaps), res (output px), lv (black, white, gamma), night (1 = light line on dark paper).
// tones = imageTones(...) bakes one paper and one line colour; without it both legacy pairs are kept and night picks.
export function imageGravureShader(options = {}, gravure = {}, tones) {
  const o = merge(options), f = n => (Number.isInteger(n) ? `${n}.0` : String(n));
  const out = tones
    ? `color = vec4(mix(${rgb(tones.paper)}, ${rgb(tones.ink)}, c), 1.);`
    : `vec3 deep = vec3(15., 6., 64.) / 255., ivory = vec3(250., 250., 247.) / 255., ink = vec3(24., 11., 81.) / 255.;
  color = vec4(night > .5 ? mix(deep, ivory, c) : mix(ivory, ink, c), 1.);`;
  return `#version 300 es
precision highp float;
${gravureGLSL({ formPitch: o.pitch, paperThreshold: 0.06, secondThreshold: 0.55, thirdThreshold: 0.82, ...gravure })}
uniform sampler2D img; uniform vec2 res; uniform vec3 lv; uniform float night;
out vec4 color;
float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
float liftTone(float l) { return pow(clamp((l - lv.x) / max(lv.y - lv.x, 1e-6), 0., 1.), lv.z); }
void main() {
  vec2 px = gl_FragCoord.xy, uv = vec2(px.x / res.x, 1. - px.y / res.y);
  float sc = res.y / 1080., k = 1.5 / res.y, pitch = ${f(o.pitch)} * sc;
  float L = smoothstep(.04, .9, liftTone(luma(textureLod(img, uv, ${f(o.toneLod)}).rgb)));
  float F = liftTone(luma(textureLod(img, uv, ${f(o.formLod)}).rgb));
  float gy = luma(textureLod(img, uv + vec2(0., 4. * k), 4.).rgb) - luma(textureLod(img, uv - vec2(0., 4. * k), 4.).rgb);
  float s = night > .5 ? pow(L, .7) : 1. - pow(L, .9);
  float x = px.x, y = res.y - px.y;
  float u1 = (y + (F - .5) * ${f(o.warp)} * sc + gy * 12. * sc) / pitch;
  float u2 = (x * .866 + y * .5 + (F - .5) * ${f(o.warp * 1.5)} * sc) / (pitch * 1.15);
  float u3 = (x * .5 - y * .866) / (pitch * 1.3);
  float c = clamp(engr(s, u1, fwidth(u1), u2, fwidth(u2), u3, fwidth(u3)) + paperGrain(px) * .05, 0., 1.);
  ${out}
}`;
}

// Standalone page for scripts/render.mjs. Levels are measured in the page from a 256 px copy of the image.
export function imageGravurePage(src, { mode, palette, lift: useLift = true, ...options } = {}, gravure = {}) {
  const tones = imageTones({ mode, palette });
  const o = merge(options), frag = imageGravureShader(options, gravure, palette === undefined ? undefined : tones);
  return `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:${palette === undefined ? '#0f0640' : tones.paper}}canvas{display:block;width:100vw;height:100vh}</style>
<canvas id="c"></canvas><script>
const IMAGE_OPTIONS = ${JSON.stringify(o)};
${levels.toString()}
const merge = x => x;
const FRAG = ${JSON.stringify(frag)};
let draw;
window.ready = new Promise((done, fail) => { const im = new Image(); im.onerror = () => fail(new Error('image failed to load')); im.onload = () => {
  const t = document.createElement('canvas'), r = 256 / Math.max(im.width, im.height); t.width = Math.max(1, Math.round(im.width * r)); t.height = Math.max(1, Math.round(im.height * r));
  const x = t.getContext('2d'); x.drawImage(im, 0, 0, t.width, t.height); const d = x.getImageData(0, 0, t.width, t.height).data, lum = [];
  for (let i = 0; i < d.length; i += 4) lum.push((.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]) / 255);
  const lv = ${useLift ? 'levels(lum, IMAGE_OPTIONS)' : '{ black: 0, white: 1, gamma: 1 }'}; window.__levels = lv;
  const cv = document.getElementById('c'), gl = cv.getContext('webgl2', { preserveDrawingBuffer: true });
  const sh = (k, s) => { const z = gl.createShader(k); gl.shaderSource(z, s); gl.compileShader(z); if (!gl.getShaderParameter(z, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(z)); return z; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0.,1.);}')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); gl.useProgram(p);
  gl.bindVertexArray(gl.createVertexArray());
  const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  draw = () => { const s = devicePixelRatio; cv.width = innerWidth * s; cv.height = innerHeight * s; gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(gl.getUniformLocation(p, 'res'), cv.width, cv.height); gl.uniform3f(gl.getUniformLocation(p, 'lv'), lv.black, lv.white, lv.gamma);
    gl.uniform1f(gl.getUniformLocation(p, 'night'), ${tones.night ? 1 : 0}); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  draw(); done(); }; im.src = ${JSON.stringify(src)}; });
window.__ready = window.ready;
window.__seek = window.__frame = () => draw && draw();
</script>`;
}
