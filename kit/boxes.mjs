import { palette, luminance } from './palette.mjs';

// A field of boxes that build, close, carry a slip on a face and are removed. Renderer-independent.
// Every result is a function of its arguments: no clock, no Math.random, so any frame can be sought in any order.
// World units: a box is `size` wide and stands on the floor y = 0; columns run along +x, rows along +z, y is up.
// Matrices are 4 x 4 arrays in column-major order, the order of WebGL and three.js Matrix4.fromArray.
export const BOX_DEFAULTS = Object.freeze({ size: 1, spacing: 1.7, build: 0.75, dissolve: 0.6, particles: 600, fov: 28 });

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const ease = Object.freeze({
  linear: x => clamp(x),
  quadIn: x => clamp(x) ** 2,
  quadOut: x => 1 - (1 - clamp(x)) ** 2,
  cubicIn: x => clamp(x) ** 3,
  cubicOut: x => 1 - (1 - clamp(x)) ** 3,
  cubicInOut: x => { x = clamp(x); return x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2; },
  smooth: x => { x = clamp(x); return x * x * (3 - 2 * x); }
});
export function easing(name) {
  if (typeof name === 'function') return name;
  if (!Object.hasOwn(ease, name)) throw new Error(`Unknown easing: ${name}. Known: ${Object.keys(ease).join(', ')}`);
  return ease[name];
}

// Seeds may be integers or strings; random(seed, i, k) is a fixed number in [0, 1) for each triple.
export function seedOf(value) {
  if (Number.isInteger(value)) return value >>> 0;
  let h = 2166136261;
  for (const c of String(value)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}
const mix32 = (s, i, k) => {
  let h = s ^ Math.imul(i + 1 | 0, 0x9e3779b1) ^ Math.imul(k + 1 | 0, 0x85ebca77);
  h = Math.imul(h ^ h >>> 16, 0x7feb352d); h = Math.imul(h ^ h >>> 15, 0x846ca68b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
export const random = (seed, i = 0, k = 0) => mix32(seedOf(seed), i, k);

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => times(a, 1 / Math.hypot(...a));
const lerp = (a, b, k) => a * (1 - k) + b * k;
const lerp3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const finite = (v, what) => { if (!Number.isFinite(v)) throw new Error(`${what} must be a finite number`); return v; };

// Slots, row by row from the back left, centred on the origin. bounds covers every box at full height.
export function layout(count, { columns, spacing = BOX_DEFAULTS.spacing, size = BOX_DEFAULTS.size } = {}) {
  if (!Number.isInteger(count) || count < 1) throw new Error('A layout needs a whole number of boxes, at least one');
  columns ??= Math.ceil(Math.sqrt(count));
  if (!Number.isInteger(columns) || columns < 1) throw new Error('columns must be a whole number, at least one');
  if (!(size > 0 && spacing >= size)) throw new Error('size must be positive and spacing at least the size');
  const rows = Math.ceil(count / columns);
  const slots = Array.from({ length: count }, (_, i) => Object.freeze([(i % columns - (columns - 1) / 2) * spacing, 0, (Math.floor(i / columns) - (rows - 1) / 2) * spacing]));
  const hx = ((columns - 1) * spacing + size) / 2, hz = ((rows - 1) * spacing + size) / 2;
  return Object.freeze({ count, columns, rows, spacing, size, slots: Object.freeze(slots), bounds: Object.freeze({ min: [-hx, 0, -hz], max: [hx, size, hz] }) });
}
// Isometric drawing: one world unit is `scale` units along every axis; +x runs down-right, +z down-left, +y straight up.
// The visible faces of a box are top, front (+z, on the left) and right (+x, on the right).
const C30 = Math.cos(Math.PI / 6);
export function isoView({ origin = [0, 0], scale = 100 } = {}) {
  const axis = ([x, y, z]) => [(x - z) * C30 * scale, ((x + z) / 2 - y) * scale];
  const point = p => { const [a, b] = axis(p); return [origin[0] + a, origin[1] + b]; };
  return Object.freeze({ origin, scale, axis, point });
}

const checkRow = (row, defaults = {}) => {
  const { id, created, removed = null, build = defaults.build ?? BOX_DEFAULTS.build, dissolve = defaults.dissolve ?? BOX_DEFAULTS.dissolve } = row ?? {};
  if (id === undefined || id === null || id === '') throw new Error('Every box needs an id');
  if (!Number.isFinite(created)) throw new Error(`Box ${id}: created must be a finite time in seconds`);
  if (removed !== null && !Number.isFinite(removed)) throw new Error(`Box ${id}: removed must be a finite time or null`);
  if (removed !== null && removed < created) throw new Error(`Box ${id}: removed before it was created`);
  if (!(build > 0 && dissolve > 0 && Number.isFinite(build + dissolve))) throw new Error(`Box ${id}: build and dissolve must be positive`);
  return { id, created, removed, build, dissolve };
};
// Rows are { id, created, removed } in seconds, removed null for a box that stays. A box takes the slot of its place
// in creation order (ties by id), so rows added later never move earlier boxes. Removed boxes keep their slot, empty.
export function field(rows, { columns, spacing, size, count, build, dissolve } = {}) {
  const list = rows.map(r => checkRow(r, { build, dissolve })), seen = new Set();
  for (const r of list) { const key = String(r.id); if (seen.has(key)) throw new Error(`Duplicate box id: ${key}`); seen.add(key); }
  const order = [...list].sort((a, b) => a.created - b.created || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
  const grid = layout(count ?? Math.max(1, list.length), { columns, spacing, size });
  if (grid.count < list.length) throw new Error(`${list.length} boxes do not fit in ${grid.count} slots`);
  return Object.freeze({ grid, rows: Object.freeze(order), slot: new Map(order.map((r, i) => [r.id, i])) });
}
const solidOf = built => ease.smooth((built - 0.6) / 0.4);
// One box at time t: absent, building (u 0..1), alive, dissolving (u 0..1, from = how built it was) or removed (an empty slot).
// solid is how much of the closed box shows; cloud is true while its particles are in the air.
export function boxAt(row, t, defaults) {
  finite(t, 't');
  const r = checkRow(row, defaults), built = r.removed === null ? 1 : clamp((r.removed - r.created) / r.build);
  const state = (phase, u, from, solid) => ({ id: r.id, phase, u, from, solid, cloud: phase === 'building' || phase === 'dissolving' });
  if (t < r.created) return state('absent', 0, 0, 0);
  if (r.removed !== null && t >= r.removed) {
    if (t >= r.removed + r.dissolve) return state('removed', 1, built, 0);
    const u = (t - r.removed) / r.dissolve;
    return state('dissolving', u, built, solidOf(built) * (1 - ease.smooth(u / 0.45)));
  }
  if (t < r.created + r.build) { const u = (t - r.created) / r.build; return state('building', u, u, solidOf(u)); }
  return state('alive', 1, 1, 1);
}
// Every box of a field at time t, in slot order, with its slot index and world position.
export function lifecycle(rows, t, options = {}) {
  finite(t, 't');
  const f = rows.grid && rows.slot ? rows : field(rows, options);
  return f.rows.map(r => { const slot = f.slot.get(r.id); return { ...boxAt(r, t), slot, position: f.grid.slots[slot] }; }).sort((a, b) => a.slot - b.slot);
}

const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function multiply(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export const translation = ([x, y, z]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const scaling = s => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
const rotZ = a => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
export const transform = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

// The six faces of a closed unit box standing on the floor. A face is a unit square in its own x, y plane with its
// normal along +z (the shape of a 1 x 1 plane geometry); x and y are its right and up as seen from outside, so content
// on a face reads upright. azimuth and elevation (radians) point a camera at it from outside.
const H = Math.PI / 2;
export const FACES = Object.freeze(Object.fromEntries([
  ['front', [0, 0.5, 0.5], [1, 0, 0], [0, 1, 0], [0, 0, 1], 0, 0],
  ['back', [0, 0.5, -0.5], [-1, 0, 0], [0, 1, 0], [0, 0, -1], Math.PI, 0],
  ['right', [0.5, 0.5, 0], [0, 0, -1], [0, 1, 0], [1, 0, 0], H, 0],
  ['left', [-0.5, 0.5, 0], [0, 0, 1], [0, 1, 0], [-1, 0, 0], -H, 0],
  ['top', [0, 1, 0], [1, 0, 0], [0, 0, -1], [0, 1, 0], 0, H],
  ['bottom', [0, 0, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], 0, -H]
].map(([name, centre, x, y, normal, azimuth, elevation]) => [name, Object.freeze({ name, centre, x, y, normal, azimuth, elevation, matrix: Object.freeze([...x, 0, ...y, 0, ...normal, 0, ...centre, 1]) })])));
const faceOf = name => { if (!Object.hasOwn(FACES, name)) throw new Error(`Unknown face: ${name}. Known: ${Object.keys(FACES).join(', ')}`); return FACES[name]; };
// The four corners of a face matrix, counter-clockwise from bottom left as seen from outside.
export const faceCorners = m => [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]].map(p => transform(m, p));

// Each side face hinges on its bottom edge and the top hinges on the top edge of the back face.
// FOLD gives each face its [start, span] in fold progress, so the net closes front first and the lid last.
export const FOLD = Object.freeze({ front: [0, 0.55], right: [0.1, 0.55], left: [0.2, 0.55], back: [0.3, 0.55], top: [0.45, 0.55] });
const hinge = (pivot, rotation) => multiply(translation(pivot), multiply(rotation, translation(times(pivot, -1))));
// Face matrices for fold progress u: 0 is the flat net on the floor (a cross, inside up), 1 the closed box.
// Unfolding on removal is fold(1 - u). Every face closes with cubic in-out inside its own window.
export function fold(u, { order = FOLD, ease: name = 'cubicInOut' } = {}) {
  const e = easing(name), k = finite(u, 'Fold progress');
  const v = face => k >= 1 ? 1 : k <= 0 ? 0 : e((k - order[face][0]) / order[face][1]);
  const open = face => H * (1 - v(face)), back = hinge([0, 0, -0.5], rotX(-open('back')));
  return {
    bottom: [...FACES.bottom.matrix],
    front: multiply(hinge([0, 0, 0.5], rotX(open('front'))), FACES.front.matrix),
    back: multiply(back, FACES.back.matrix),
    right: multiply(hinge([0.5, 0, 0], rotZ(-open('right'))), FACES.right.matrix),
    left: multiply(hinge([-0.5, 0, 0], rotZ(open('left'))), FACES.left.matrix),
    top: multiply(back, multiply(hinge([0, 1, -0.5], rotX(-open('top'))), FACES.top.matrix))
  };
}
// A closed box whose lid lifts on its back hinge: u 0 shut, 1 open by `angle` degrees.
export function lid(u, { angle = 110 } = {}) {
  const box = fold(1);
  box.top = multiply(hinge([0, 1, -0.5], rotX(-finite(u, 'Lid progress') * angle * Math.PI / 180)), FACES.top.matrix);
  return box;
}
// Place box-local face matrices at a slot: translate to the slot, then scale by the box size.
export const place = (position, size = 1) => multiply(translation(position), scaling(size));

// Points on the shell of a box, more on its edges than its faces, each starting in a loose cloud above and around it.
export function particles(seed, count = BOX_DEFAULTS.particles, { edges = 0.55, spread = [1.2, 3.8] } = {}) {
  if (!Number.isInteger(count) || count < 1) throw new Error('A particle cloud needs a whole number of points');
  const s = seedOf(seed), target = new Float64Array(count * 3), source = new Float64Array(count * 3), jitter = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = k => mix32(s, i, k);
    let x, y, z;
    if (r(0) < edges) {
      const e = Math.floor(r(1) * 12), t = r(2) - 0.5, a = e & 1 ? 0.5 : -0.5, b = e & 2 ? 0.5 : -0.5, axis = e >> 2;
      [x, y, z] = axis === 0 ? [t, a, b] : axis === 1 ? [a, t, b] : [a, b, t];
    } else {
      const f = Math.floor(r(1) * 6), p = r(2) - 0.5, q = r(3) - 0.5, side = f & 1 ? 0.5 : -0.5;
      [x, y, z] = f < 2 ? [side, p, q] : f < 4 ? [p, side, q] : [p, q, side];
    }
    const theta = r(4) * 2 * Math.PI, phi = Math.acos(2 * r(5) - 1), radius = spread[0] + (spread[1] - spread[0]) * r(6);
    target.set([x, y + 0.5, z], i * 3);
    source.set([x + radius * Math.sin(phi) * Math.cos(theta), 0.7 + Math.abs(radius * Math.cos(phi)) * 0.8, z + radius * Math.sin(phi) * Math.sin(theta)], i * 3);
    jitter.set([r(7), r(8), r(9)], i * 3);
  }
  return Object.freeze({ seed: s, count, target, source, jitter });
}
// Box-local positions and alphas of a cloud for a box state: building gathers it from the cloud onto the shell,
// each point a little late by its own jitter; dissolving lifts it away. A settled or absent box shows no points.
export function particleFrame(cloud, { phase, u = 0, from = 1 }, out = { position: new Float32Array(cloud.count * 3), alpha: new Float32Array(cloud.count) }) {
  const { target: T, source: S, jitter: J } = cloud, building = phase === 'building', dissolving = phase === 'dissolving';
  const gather = building ? u : dissolving ? from : phase === 'absent' ? 0 : 1;
  for (let i = 0; i < cloud.count; i++) {
    const o = i * 3, jx = J[o], jy = J[o + 1], jz = J[o + 2];
    const b = ease.smooth((gather - jx * 0.45) / 0.55), g = dissolving ? clamp((u - jy * 0.35) / 0.65) : 0;
    out.position[o] = S[o] + (T[o] - S[o]) * b + (jz - 0.5) * 1.6 * g * g;
    out.position[o + 1] = S[o + 1] + (T[o + 1] - S[o + 1]) * b + (1 + jx * 1.6) * g * g + 0.25 * g;
    out.position[o + 2] = S[o + 2] + (T[o + 2] - S[o + 2]) * b + (jy - 0.5) * 1.6 * g * g;
    out.alpha[i] = building ? (u > 0 ? 0.35 + 0.65 * b : 0) : dissolving ? 1 - g : 0;
  }
  return out;
}

const direction = (az, el) => [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
const upOf = (az, el) => [-Math.sin(el) * Math.sin(az), Math.cos(el), -Math.sin(el) * Math.cos(az)];
// A camera that circles its target. azimuth 0 sits on the +z side, pi/2 on +x; elevation lifts it toward +y. Radians.
// fov is the vertical field of view in degrees and aspect is width over height, as in three.js.
export function orbit({ target = [0, 0, 0], distance, azimuth = 0, elevation = 0, fov = BOX_DEFAULTS.fov, aspect = 1 }) {
  if (!(distance > 0 && Number.isFinite(distance))) throw new Error('distance must be positive');
  if (!(fov > 0 && fov < 180)) throw new Error('fov must be between 0 and 180 degrees');
  if (!(aspect > 0 && Number.isFinite(aspect))) throw new Error('aspect must be positive');
  [azimuth, elevation, ...target].forEach(v => finite(v, 'An orbit angle or target'));
  return Object.freeze({ position: add(target, times(direction(azimuth, elevation), distance)), target: [...target], up: upOf(azimuth, elevation), distance, azimuth, elevation, fov, aspect });
}
// The camera's right, up and forward unit vectors.
export function basis(pose) {
  const forward = unit(sub(pose.target, pose.position)), right = unit(cross(forward, pose.up));
  return { right, up: cross(right, forward), forward };
}
// A world point in normalised device coordinates: x and y are -1..1 across the frame, depth is the distance along the view.
export function project(pose, point) {
  const { right, up, forward } = basis(pose), q = sub(point, pose.position), z = dot(q, forward), k = 1 / Math.tan(pose.fov * Math.PI / 360);
  return [dot(q, right) * k / (pose.aspect * z), dot(q, up) * k / z, z];
}
// Half the frame height, in world units, at which a square face of `size` fills the frame. cover fills the frame and
// lets the face spill past two edges; contain shows the whole face and leaves a margin on two edges.
const halfFrame = (size, aspect, fit) => {
  if (fit !== 'cover' && fit !== 'contain') throw new Error(`Unknown fit: ${fit}. Use cover or contain`);
  return (fit === 'cover') === (aspect <= 1) ? size / 2 : size / (2 * aspect);
};
// The camera at which one face of a box exactly fills a frame of `aspect` at vertical `fov`.
// rect is the part of the face the frame shows, in face units centred on the face: for cover at 4:5 that is 0.8 x 1.
// bleed shrinks the frame by that share so the face overscans; lift moves the target off the face along its normal.
export function facePose({ position = [0, 0, 0], size = BOX_DEFAULTS.size, face = 'front', fov = BOX_DEFAULTS.fov, aspect = 1, fit = 'cover', bleed = 0, lift = 0 } = {}) {
  const f = faceOf(face), half = halfFrame(size, aspect, fit) * (1 - bleed);
  const target = add(add(position, times(f.centre, size)), times(f.normal, lift * size));
  const pose = orbit({ target, distance: half / Math.tan(fov * Math.PI / 360), azimuth: f.azimuth, elevation: f.elevation, fov, aspect });
  return Object.freeze({ ...pose, face, rect: Object.freeze({ width: 2 * half * aspect / size, height: 2 * half / size }) });
}
// A camera that frames the whole grid at the given angles, every box corner inside 1 - margin of the frame.
// Without a target it aims so the grid sits centred in the frame.
export function fieldView(grid, { fov = BOX_DEFAULTS.fov, aspect = 1, azimuth = 0.62, elevation = 0.62, margin = 0.08, target } = {}) {
  const { min, max } = grid.bounds, corners = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) corners.push([x, y, z]);
  let aim = target ?? [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], pose;
  const tan = Math.tan(fov * Math.PI / 360), reach = 4 * Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / tan;
  const at = distance => orbit({ target: aim, distance, azimuth, elevation, fov, aspect });
  const fits = p => corners.every(c => { const [x, y, z] = project(p, c); return z > 0 && Math.abs(x) <= 1 - margin && Math.abs(y) <= 1 - margin; });
  for (let pass = 0; pass < (target ? 1 : 4); pass++) {
    let lo = 0, hi = reach;
    if (!fits(at(hi))) throw new Error('The grid cannot be framed at these angles and margin');
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (mid > 0 && fits(at(mid))) hi = mid; else lo = mid; }
    pose = at(hi);
    if (target) break;
    const ndc = corners.map(c => project(pose, c)), mid = k => (Math.min(...ndc.map(q => q[k])) + Math.max(...ndc.map(q => q[k]))) / 2, { right, up } = basis(pose);
    aim = add(aim, add(times(right, mid(0) * tan * aspect * hi), times(up, mid(1) * tan * hi)));
  }
  return pose;
}
// The camera between two poses at eased progress e: the target slides, the distance scales geometrically and the
// angles turn the short way round. lag above 1 holds the target back (it moves by e ** lag). e 0 and 1 return the poses themselves.
export function flight(from, to, e, { lag = 1 } = {}) {
  finite(e, 'Flight progress');
  if (e <= 0) return from;
  if (e >= 1) return to;
  let turn = to.azimuth - from.azimuth;
  turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
  return orbit({ target: lerp3(from.target, to.target, e ** lag), distance: from.distance * (to.distance / from.distance) ** e, azimuth: from.azimuth + turn * e, elevation: lerp(from.elevation, to.elevation, e), fov: lerp(from.fov, to.fov, e), aspect: lerp(from.aspect, to.aspect, e) });
}

const quaternion = (x, y, z) => {
  const [m00, m10, m20] = x, [m01, m11, m21] = y, [m02, m12, m22] = z, trace = m00 + m11 + m22;
  if (trace > 0) { const s = 0.5 / Math.sqrt(trace + 1); return [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s]; }
  if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11); return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
};
const slerp = (a, b, t) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) { b = b.map(v => -v); d = -d; }
  if (d > 0.9995) { const q = a.map((v, i) => lerp(v, b[i], t)), n = Math.hypot(...q); return q.map(v => v / n); }
  const theta = Math.acos(d), s = Math.sin(theta), wa = Math.sin((1 - t) * theta) / s, wb = Math.sin(t * theta) / s;
  return a.map((v, i) => v * wa + b[i] * wb);
};
// A matrix from a position, a unit quaternion [x, y, z, w] and a uniform scale.
export function compose(position, [x, y, z, w], s = 1) {
  return [(1 - 2 * (y * y + z * z)) * s, 2 * (x * y + z * w) * s, 2 * (x * z - y * w) * s, 0,
    2 * (x * y - z * w) * s, (1 - 2 * (x * x + z * z)) * s, 2 * (y * z + x * w) * s, 0,
    2 * (x * z + y * w) * s, 2 * (y * z - x * w) * s, (1 - 2 * (x * x + y * y)) * s, 0, ...position, 1];
}
const frameOf = (x, y, z, position, s) => [...times(x, s), 0, ...times(y, s), 0, ...times(z, s), 0, ...position, 1];

// Hops: seekable transitions, each a function of u in 0..1, with their durations (seconds) and easings as defaults.
export const HOPS = Object.freeze({
  A: Object.freeze({ name: 'face opens', duration: 0.5, ease: 'cubicInOut' }),
  D: Object.freeze({ name: 'slip docks', duration: 0.47, ease: 'cubicInOut' }),
  E: Object.freeze({ name: 'empty slot reveals the field', duration: 0.67, withdraw: 0.3, overlap: 0.2, ease: Object.freeze(['quadIn', 'cubicOut']) })
});
// Progress u of a hop that starts at `start`, clamped to 0..1.
export const hopProgress = (t, start, duration) => clamp((finite(t, 't') - start) / duration);
// A: the face of a box leaves it and comes toward the camera until it lies square in front of it as a flat
// full-frame slip, at the distance where facePose would put the camera. The camera does not move; the
// renderer can swap to facePose (same fit and bleed) at u = 1 and the frame is the same.
export function faceOpens(u, { camera, position = [0, 0, 0], size = BOX_DEFAULTS.size, face = 'front', fit = 'cover', bleed = 0, ease: name = HOPS.A.ease } = {}) {
  const f = faceOf(face), e = easing(name)(finite(u, 'Hop progress'));
  const start = multiply(place(position, size), FACES[face].matrix), from = add(position, times(f.centre, size));
  const { right, up, forward } = basis(camera), distance = halfFrame(size, camera.aspect, fit) * (1 - bleed) / Math.tan(camera.fov * Math.PI / 360);
  const to = add(camera.position, times(forward, distance)), back = times(forward, -1);
  const end = frameOf(right, up, back, to, size);
  const q = slerp(quaternion(f.x, f.y, f.normal), quaternion(right, up, back), e), centre = lerp3(from, to, e);
  const matrix = e <= 0 ? start : e >= 1 ? end : compose(centre, q, size);
  return { u, e, matrix, position: e <= 0 ? from : e >= 1 ? to : centre, quaternion: q, scale: size, distance: Math.hypot(...sub(e >= 1 ? to : centre, camera.position)) };
}
// D: a full slip shrinks into a target rect such as a table row, keeping its aspect, placed in the rect by `align`.
// Rects are { x, y, width, height } in frame pixels. The content is a still while it travels (still is true for 0 < u < 1):
// draw it once at the start and move the picture. scale and translate place the from rect, top-left origin.
export function slipDocks(u, { from, to, align = [0.5, 0.5], ease: name = HOPS.D.ease } = {}) {
  for (const r of [from, to]) if (!(r && r.width > 0 && r.height > 0 && Number.isFinite(r.x + r.y))) throw new Error('Dock rects need x, y and a positive width and height');
  const e = easing(name)(finite(u, 'Hop progress')), s = Math.min(to.width / from.width, to.height / from.height);
  const end = { x: to.x + (to.width - from.width * s) * align[0], y: to.y + (to.height - from.height * s) * align[1], width: from.width * s, height: from.height * s };
  const rect = e <= 0 ? { ...from } : e >= 1 ? end : { x: lerp(from.x, end.x, e), y: lerp(from.y, end.y, e), width: lerp(from.width, end.width, e), height: lerp(from.height, end.height, e) };
  return { u, e, rect, scale: rect.width / from.width, translate: [rect.x - from.x, rect.y - from.y], still: e > 0 && e < 1 };
}
// E: the faces left in an emptied slot withdraw downward (quad in) while the camera pulls back and up to the field
// (cubic out). The pull starts `overlap` seconds before the withdraw ends; the camera leaves before its target turns
// (lag 2), so it rises from the first frame. drop is the faces' y offset in world units.
export function slotReveals(u, { from, to, size = BOX_DEFAULTS.size, depth = 1.1, duration = HOPS.E.duration, withdraw = HOPS.E.withdraw, overlap = HOPS.E.overlap, ease: names = HOPS.E.ease } = {}) {
  if (!(withdraw > 0 && overlap >= 0 && overlap <= withdraw && withdraw <= duration)) throw new Error('Hop E needs 0 < withdraw <= duration and 0 <= overlap <= withdraw');
  const t = clamp(finite(u, 'Hop progress')) * duration, start = withdraw - overlap;
  const w = easing(names[0])(t / withdraw), c = easing(names[1])((t - start) / (duration - start));
  return { u, withdraw: w, drop: -depth * size * w, pull: c, camera: flight(from, to, c, { lag: 2 }) };
}

// A slip-bearing box: a lifecycle row with a label (the run id), the face its content is on, the content
// (text lines, a monogram mark or an image), and a tab that stays in the slot after the box is gone.
// Lines are strings or { text, ink: 1 | 2 }.
export function slip({ id, label = String(id), face = 'front', content = {}, created, removed = null, build, dissolve, tab = label } = {}) {
  const row = checkRow({ id, created, removed, build, dissolve });
  faceOf(face);
  const kinds = ['lines', 'mark', 'image'].filter(k => content[k] !== undefined);
  if (kinds.length > 1) throw new Error(`Box ${id}: a face carries one of lines, mark or image`);
  const kind = kinds[0] ?? 'none';
  const body = kind === 'lines' ? { lines: Object.freeze(content.lines.map(l => Object.freeze(typeof l === 'string' ? { text: l, ink: 1 } : { text: String(l.text), ink: l.ink === 2 ? 2 : 1 }))) }
    : kind === 'mark' ? { mark: String(content.mark) } : kind === 'image' ? { src: String(content.image) } : {};
  return Object.freeze({ ...(build === undefined ? {} : { build }), ...(dissolve === undefined ? {} : { dissolve }), id, created: row.created, removed: row.removed, label: String(label), face, content: Object.freeze({ kind, ...body }), tab: tab === false || tab === null ? null : String(tab) });
}
// The slip at time t: the box state, how much of the face content shows (with the solid box), and the tab,
// which comes in as the box closes and survives it.
export function slipAt(record, t, defaults) {
  const state = boxAt(record, t, defaults);
  const tab = !record.tab || state.phase === 'absent' ? 0 : state.phase === 'building' ? state.solid : 1;
  return { ...state, content: state.solid, tab, survives: tab > 0 && (state.phase === 'dissolving' || state.phase === 'removed') };
}
// A tab lying on the floor in front of a slot's front face: four world corners, front-left first, and its local axes.
export function tabQuad(position, size = BOX_DEFAULTS.size, { width = 0.72, depth = 0.26, gap = 0.08 } = {}) {
  const [x, , z] = position, near = z + size * (0.5 + gap + depth), far = z + size * (0.5 + gap), half = size * width / 2;
  return { corners: [[x - half, 0, near], [x + half, 0, near], [x + half, 0, far], [x - half, 0, far]], centre: [x, 0, (near + far) / 2], width: size * width, depth: size * depth };
}

// The field's colours, all from a palette preset: paper, line ink, second ink, and a dim line between paper and ink.
// tones are the hatch tones per face; on night paper more line reads lighter, so the lit top gets the most.
const hex = n => '#' + n.toString(16).padStart(6, '0');
export function mixColour(a, b, k) {
  luminance(a); luminance(b);
  const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16), c = s => Math.round(lerp(p >> s & 255, q >> s & 255, k));
  return hex(c(16) << 16 | c(8) << 8 | c(0));
}
export function boxTones(name = 'box', { ink, ink2, paper } = {}) {
  const p = { ...palette(name), ...(ink ? { ink } : {}), ...(ink2 ? { ink2 } : {}), ...(paper ? { paper } : {}) };
  const night = luminance(p.paper) < luminance(p.ink);
  return Object.freeze({ ...p, dim: mixColour(p.paper, p.ink, 0.38), night, tones: Object.freeze(night ? { top: 0.8, front: 0.46, right: 0.16, inside: 0.34 } : { top: 0.12, front: 0.45, right: 0.78, inside: 0.6 }) });
}
