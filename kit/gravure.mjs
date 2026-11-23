// Scene-space engraving for WebGL2. Pitches are output pixels at 1080 high.
export const GRAVURE_DEFAULTS = Object.freeze({
  skyPitch: 8, formPitch: 6.5, cylinderPitch: 7, helixPitch: 6, planePitch: 7, waterPitch: 11,
  paperThreshold: 0.035, secondThreshold: 0.5, thirdThreshold: 0.8,
  primarySlope: 1.3, secondSlope: 1.55, thirdSlope: 2,
  primaryMax: 0.8, secondMax: 0.62, thirdMax: 0.45,
  minStroke: 0.84, moireStart: 0.2, moireEnd: 0.34,
  waterDepth: 0.15, waterScale: 0.6, contourWidth: 1.1
});
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function settings(options) {
  for (const key of Object.keys(options)) if (!(key in GRAVURE_DEFAULTS)) throw new Error(`Unknown gravure option: ${key}`);
  const o = { ...GRAVURE_DEFAULTS, ...options };
  for (const [key, value] of Object.entries(o)) {
    if (!Number.isFinite(value) || value < 0) throw new Error(`Invalid gravure option: ${key}`);
    if ((key.endsWith('Pitch') || ['minStroke', 'waterDepth', 'waterScale', 'contourWidth'].includes(key)) && value === 0) throw new Error(`${key} must be positive`);
  }
  if (!(o.paperThreshold < o.secondThreshold && o.secondThreshold < o.thirdThreshold && o.thirdThreshold <= 1)) throw new Error('Gravure thresholds must increase within 0..1');
  if (!(o.moireStart < o.moireEnd)) throw new Error('moireStart must be below moireEnd');
  for (const key of ['primaryMax', 'secondMax', 'thirdMax']) if (o[key] > 1) throw new Error(`${key} must be within 0..1`);
  return o;
}
function ruling(u, w, fw, o) {
  if (w <= 0.003) return 0;
  const f = Math.max(fw, 1e-4), d = Math.abs(u - Math.floor(u) - 0.5) / f, half = w * 0.5 / f;
  const alpha = clamp(half * 2.4), stroke = clamp(Math.max(half, o.minStroke * 0.5) - d + 0.5) * alpha;
  const fade = smoothstep(o.moireStart, o.moireEnd, fw);
  return stroke * (1 - fade) + w * fade;
}
// u is a line index, w an ink share, fw = fwidth(u), in lines per pixel.
export function rule(u, w, fw, options = {}) { return ruling(u, w, fw, settings(options)); }
// Baseline: one horizontal family, with only the primary width driven by tone.
export function flatEngr(s, u, fw, options = {}) {
  const o = settings(options);
  return ruling(u, clamp((s - o.paperThreshold) * o.primarySlope, 0, o.primaryMax), fw, o);
}
export function engr(s, u1, f1, u2, f2, u3, f3, options = {}) {
  const o = settings(options);
  return Math.max(
    ruling(u1, clamp((s - o.paperThreshold) * o.primarySlope, 0, o.primaryMax), f1, o),
    ruling(u2, clamp((s - o.secondThreshold) * o.secondSlope, 0, o.secondMax), f2, o),
    ruling(u3, clamp((s - o.thirdThreshold) * o.thirdSlope, 0, o.thirdMax), f3, o)
  );
}

const chunk = `
// Insert after #version 300 es and the fragment shader's precision declaration.
float rule(float u, float w, float fw) {
  if (w <= .003) return 0.;
  float f = max(fw, 1e-4), d = abs(fract(u) - .5) / f, hw = w * .5 / f;
  float a = clamp(hw * 2.4, 0., 1.);
  hw = max(hw, GRAVURE_MIN_STROKE * .5);
  return mix(clamp(hw - d + .5, 0., 1.) * a, w, smoothstep(GRAVURE_MOIRE_START, GRAVURE_MOIRE_END, fw));
}
float engr(float s, float u1, float f1, float u2, float f2, float u3, float f3) {
  float w1 = clamp((s - GRAVURE_PAPER_THRESHOLD) * GRAVURE_PRIMARY_SLOPE, 0., GRAVURE_PRIMARY_MAX);
  float w2 = clamp((s - GRAVURE_SECOND_THRESHOLD) * GRAVURE_SECOND_SLOPE, 0., GRAVURE_SECOND_MAX);
  float w3 = clamp((s - GRAVURE_THIRD_THRESHOLD) * GRAVURE_THIRD_SLOPE, 0., GRAVURE_THIRD_MAX);
  return max(max(rule(u1, w1, f1), rule(u2, w2, f2)), rule(u3, w3, f3));
}
float gravureDensity(float zb, float pitch) { return 1080. * zb / pitch; }
float flatEngr(float s, float u, float fw) {
  return rule(u, clamp((s - GRAVURE_PAPER_THRESHOLD) * GRAVURE_PRIMARY_SLOPE, 0., GRAVURE_PRIMARY_MAX), fw);
}
vec2 planeCoords(vec2 p, float zb) { return p * gravureDensity(zb, GRAVURE_PLANE_PITCH); }
// Local p, ellipse radii. Arc length closes up at the limb.
vec2 sphereCoords(vec2 p, vec2 radii, float zb) {
  vec2 q = p / radii;
  float lat = asin(clamp(q.y, -1., 1.));
  float lon = asin(clamp(q.x / sqrt(max(1. - q.y * q.y, .03)), -1., 1.));
  return vec2(lon, lat) * radii * gravureDensity(zb, GRAVURE_FORM_PITCH);
}
vec3 sphereNormal(vec2 p, vec2 radii) {
  vec2 q = p / radii;
  return normalize(vec3(q, sqrt(max(1. - dot(q, q), 1e-6))));
}
// Rotate into local coordinates first: local y is the cylinder axis.
vec3 cylinderCoords(vec2 p, float radius, float helixLead, float zb) {
  float angle = asin(clamp(p.x / radius, -1., 1.));
  return vec3(angle * radius * gravureDensity(zb, GRAVURE_CYLINDER_PITCH),
    (p.y + angle / 3.14159265 * helixLead) * gravureDensity(zb, GRAVURE_HELIX_PITCH),
    p.y * gravureDensity(zb, GRAVURE_CYLINDER_PITCH));
}
vec3 cylinderNormal(float across, float radius) {
  float angle = asin(clamp(across / radius, -1., 1.));
  return vec3(sin(angle), 0., cos(angle));
}
float skyCoord(float height, float graduation, float zb) {
  float g = max(graduation, 1e-4);
  return g * log(1. + max(height, 0.) / g) * gravureDensity(zb, GRAVURE_SKY_PITCH);
}
float waterCoord(float depth, float zb) {
  return gravureDensity(zb, GRAVURE_WATER_PITCH) * GRAVURE_WATER_SCALE * log(1. + max(depth, 0.) / GRAVURE_WATER_DEPTH);
}
float formShade(vec3 normal, vec3 light, float lit, float shaded) {
  return mix(shaded, lit, max(0., dot(normalize(normal), normalize(light))));
}
float gravureHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gravureNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(gravureHash(i), gravureHash(i + vec2(1, 0)), f.x),
    mix(gravureHash(i + vec2(0, 1)), gravureHash(i + vec2(1, 1)), f.x), f.y);
}
// Puffs joined to a flat base. Negative distance is inside the bank.
float cloudBank(vec2 p, vec2 c, float width, float radius, float seed) {
  float d = 1e3;
  for (int i = 0; i < 7; i++) {
    float fi = float(i), k = fi / 6. - .5;
    float r = radius * (.6 + .55 * gravureHash(vec2(fi, seed))) * (1. - abs(k));
    d = min(d, length((p - vec2(c.x + k * width, c.y + r * .3)) * vec2(.75, 1.)) - r);
  }
  return max(d, c.y - p.y);
}
float cloudTone(vec2 p, vec2 c, float width, float radius, float seed, bool night) {
  float d = cloudBank(p, c, width, radius, seed);
  float underside = 1. - smoothstep(-radius * .75, 0., cloudBank(p + vec2(-radius * .25, radius * .8), c, width, radius, seed));
  float rim = smoothstep(-radius * .3, 0., d) * (1. - underside);
  return night ? .03 + .45 * rim : .015 + .62 * underside;
}
// A single 1.1 px contour, with a one-pixel coverage ramp across each edge.
float contour(float distance, float px) {
  return clamp(GRAVURE_CONTOUR_WIDTH * .5 + .5 - abs(distance) / max(px, 1e-8), 0., 1.);
}
// Local p; alternating long/short rays taper to zero. px is scene units per pixel.
float sunburst(vec2 p, float radius, float longRay, float shortRay, float count, float px, float zb) {
  float r = length(p), u = (atan(p.y, p.x) / 6.2831853 + .5) * count;
  float end = mix(shortRay, longRay, mod(floor(u), 2.));
  float root = radius * 1.2;
  float width = .2 * smoothstep(root, root + radius * .12, r) * (1. - smoothstep(root + radius * .12, end, r));
  float rays = rule(u, width, count / 6.2831853 * px / max(r, 1e-4));
  float discU = p.y * gravureDensity(zb, GRAVURE_SKY_PITCH);
  float disc = rule(discU, .16, fwidth(discU)) * (1. - smoothstep(-px, px, r - radius));
  return max(max(disc, rays), contour(r - radius, px));
}
// Per-line slip and a smooth noise gate. Neither helper depends on frame time.
vec2 reflectionPoint(vec2 p, float uWater, float slip) {
  float line = floor(uWater), depth = max(-p.y, 0.);
  float shift = (gravureHash(vec2(line, 1.)) - .5) * slip * (1. + depth * 4.) * smoothstep(0., .06, depth);
  return vec2(p.x + shift, -p.y);
}
float reflectionGate(float x, float uWater, float zb) {
  float line = floor(uWater);
  float n = gravureNoise(vec2(x * 1080. * zb / 46. + gravureHash(vec2(line, 9.)) * 40., line * .71));
  return smoothstep(.28, .42, n);
}
// Fixed on the output sheet, with no time input. Keep amplitude small for video.
float paperGrain(vec2 outputPixel) { return gravureHash(floor(outputPixel)) - .5; }
`;

// The returned string includes numeric #defines, with no uniforms or main().
export function gravureGLSL(options = {}) {
  return Object.entries(settings(options)).map(([key, value]) => {
    const name = key.replace(/[A-Z]/g, c => `_${c}`).toUpperCase();
    const literal = /[.eE]/.test(String(value)) ? String(value) : `${value}.0`;
    return `#define GRAVURE_${name} ${literal}`;
  }).join('\n') + '\n' + chunk;
}
export const GRAVURE_GLSL = gravureGLSL();
