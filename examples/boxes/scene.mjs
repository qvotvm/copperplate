import * as THREE from 'three';
import { GRAVURE_GLSL } from '../../kit/gravure.mjs';
import { BOX_DEFAULTS, HOPS, FACES, boxTones, field, lifecycle, fold, place, multiply, translation, particles, particleFrame, fieldView, facePose, faceOpens, slotReveals, hopProgress, slipAt, tabQuad, ease } from '../../kit/boxes.mjs';
import { COLUMNS, DURATION, TIMES, HERO, ROWS } from './sample.mjs';

// A field of sample boxes builds from particles. sample-23 closes from its net with lines of code on its face,
// the face opens into the frame (hop A), the box goes while the slip fills the frame, and the empty slot
// reveals the field again (hop E). All maths comes from kit/boxes.mjs; every frame is a function of t.
const canvas = document.querySelector('canvas'), params = new URLSearchParams(location.search);
const tones = boxTones('box'), fov = BOX_DEFAULTS.fov, BLEED = 0.01, start = Number(params.get('t') ?? 3.4);
document.documentElement.style.background = tones.paper;
document.getElementById('error').style.color = tones.ink;

const vertexShader = `varying vec2 vUv; varying vec3 vWorld;
void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
// Faces are engraved by the kit's gravure rulings, anchored to the face so the lines travel with it: front and back
// ruled upright, the other faces along their horizontal edge, as crate does on the plate. The line count
// doubles by level as a face comes closer, with line centres at k / n, so the coarse lines stay put and the finer ones
// fade in between them; the pitch stays near uPitch pixels from the far field to a face that fills the frame.
// On night paper the tone is light: the lit top carries the most line. Gravure tone is ink share, so the shader
// takes the kit's face tones at about a third.
const fragmentShader = `${GRAVURE_GLSL}
uniform vec3 uPaper, uInk, uInk2; uniform float uTone, uAlpha, uGlow, uPitch, uFloor, uHasMap, uAxis; uniform sampler2D uMap;
varying vec2 vUv; varying vec3 vWorld;
float ruled(float n, vec2 uv, vec3 fw) {
  float d = .72 * n;
  return engr(uTone, uv.x * n + .5, fw.x * n, (uv.x + uv.y) * d + .5, fw.y * d, (uv.x - uv.y) * d + .5, fw.z * d);
}
void main() {
  vec2 uv = uAxis > .5 ? vUv.yx : vUv;
  vec3 fw = vec3(fwidth(uv.x), fwidth(uv.x + uv.y), fwidth(uv.x - uv.y));
  float g = length(vec2(dFdx(uv.x), dFdy(uv.x)));
  float level = clamp(log2(1. / max(g * uPitch * 4., 1e-6)), 0., 9.), n = 4. * exp2(floor(level));
  float e = min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y)), fe = fwidth(e);
  vec4 t = texture2D(uMap, vUv);
  if (vWorld.y < uFloor) discard;
  float ink = mix(ruled(n, uv, fw), ruled(2. * n, uv, fw), smoothstep(.2, .8, fract(level)));
  vec3 c = mix(uPaper, mix(uInk, uInk2, uGlow), ink);
  c = mix(c, t.rgb, t.a * uHasMap);
  c = mix(c, uInk, 1. - smoothstep(1.1 * fe, 2.3 * fe, e));
  gl_FragColor = vec4(c, uAlpha);
  #include <colorspace_fragment>
}`;
const pointVertex = `attribute float aAlpha, aSize; uniform float uSize; varying float vA;
void main() { vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = uSize * aSize / -mv.z; }`;
const pointFragment = `uniform vec3 uInk; varying float vA;
void main() {
  vec2 q = gl_PointCoord - .5;
  if (max(abs(q.x), abs(q.y)) > .5 || vA <= 0.) discard;
  gl_FragColor = vec4(uInk, vA);
  #include <colorspace_fragment>
}`;

window.__duration = DURATION;
window.ready = window.__ready = (async () => {
  if (!Number.isFinite(start)) throw new Error('t must be a finite time in seconds');
  await document.fonts.load('400 64px PlateMono');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setClearColor(tones.paper, 1);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(fov, 1, 0.05, 400);
  const colour = c => ({ value: new THREE.Color(c) }), paper = colour(tones.paper), ink = colour(tones.ink), ink2 = colour(tones.ink2);
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
  const faceMaterial = (tone, axis) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, transparent: true, side: THREE.DoubleSide,
    uniforms: { uPaper: paper, uInk: ink, uInk2: ink2, uTone: { value: 0.03 + tone * 0.36 }, uAlpha: { value: 1 }, uGlow: { value: 0 }, uPitch: pitch, uAxis: { value: axis }, uFloor: { value: -1e6 }, uHasMap: { value: 0 }, uMap: { value: blank } } });
  const pitch = { value: 4.5 }, pointSize = { value: 1 }, pointMaterial = new THREE.ShaderMaterial({ vertexShader: pointVertex, fragmentShader: pointFragment, transparent: true, depthWrite: false, uniforms: { uInk: ink, uSize: pointSize } });

  const F = field(ROWS, { columns: COLUMNS }), grid = F.grid, rows = new Map(F.rows.map(r => [r.id, r]));
  const heroSlot = F.slot.get(HERO.id), heroAt = grid.slots[heroSlot], plane = new THREE.PlaneGeometry(1, 1);
  const toneOf = { top: tones.tones.top, front: tones.tones.front, right: tones.tones.right, back: tones.tones.inside, left: tones.tones.inside, bottom: tones.tones.inside };
  const foot = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]].map(p => new THREE.Vector3(...p));
  const footprints = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(grid.slots.flatMap(([x, , z]) => foot.flatMap((p, i) => [p, foot[(i + 1) % 4]].map(q => q.clone().add(new THREE.Vector3(x, 0.001, z)))))), new THREE.LineBasicMaterial({ color: tones.dim }));
  scene.add(footprints);
  const boxes = F.rows.map(row => {
    const slot = F.slot.get(row.id), faces = {};
    for (const name of Object.keys(FACES)) { const m = new THREE.Mesh(plane, faceMaterial(toneOf[name], name === 'front' || name === 'back' ? 0 : 1)); m.matrixAutoUpdate = false; m.visible = false; scene.add(m); faces[name] = m; }
    const cloud = particles(`sample:${row.id}`, 360), buffers = { position: new Float32Array(cloud.count * 3), alpha: new Float32Array(cloud.count) };
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(buffers.position, 3)); geometry.setAttribute('aAlpha', new THREE.BufferAttribute(buffers.alpha, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(Float32Array.from({ length: cloud.count }, (_, i) => 0.7 + 0.6 * cloud.jitter[i * 3 + 2]), 1));
    const points = new THREE.Points(geometry, pointMaterial); points.matrixAutoUpdate = false; points.frustumCulled = false; points.matrix.fromArray(place(grid.slots[slot])); points.visible = false; scene.add(points);
    const dash = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(foot), new THREE.LineDashedMaterial({ color: tones.ink2, dashSize: 0.09, gapSize: 0.07, transparent: true }));
    dash.computeLineDistances(); dash.position.set(grid.slots[slot][0], 0.002, grid.slots[slot][2]); dash.visible = false; scene.add(dash);
    return { row, slot, faces, cloud, buffers, geometry, points, dash };
  });
  const hero = boxes.find(b => b.row.id === HERO.id);

  // The slip on the hero's front face, laid out inside the part of the face the frame shows when it opens.
  const sheet = document.createElement('canvas'); sheet.width = sheet.height = 1024;
  const slipMap = new THREE.CanvasTexture(sheet); slipMap.colorSpace = THREE.SRGBColorSpace; slipMap.anisotropy = 8;
  hero.faces.front.material.uniforms.uMap.value = slipMap;
  let drawnFor = null;
  const drawSlip = rect => {
    const S = 1024, x = S * (1 - Math.min(1, rect.width)) / 2, y = S * (1 - Math.min(1, rect.height)) / 2, w = S - 2 * x, h = S - 2 * y, pad = 0.07 * w, g = sheet.getContext('2d');
    g.clearRect(0, 0, S, S); g.fillStyle = tones.paper; g.fillRect(x + pad, y + pad, w - 2 * pad, h - 2 * pad);
    g.strokeStyle = tones.ink2; g.lineWidth = 4; g.strokeRect(x + pad, y + pad, w - 2 * pad, h - 2 * pad);
    const left = x + 2 * pad, room = w - 4 * pad, lines = HERO.content.lines;
    g.textBaseline = 'alphabetic'; g.font = '500 100px PlateMono';
    const size = Math.min(54, 100 * room / Math.max(...lines.map(l => g.measureText(l.text).width)), (h - 6 * pad) / (lines.length + 2.4) / 1.5);
    g.fillStyle = tones.ink2; g.font = `500 ${size * 0.9}px PlateMono`; g.fillText(HERO.label, left, y + 2 * pad + size);
    g.beginPath(); g.arc(left + room - size * 0.55, y + 2 * pad + size * 0.62, size * 0.55, 0, 2 * Math.PI); g.lineWidth = 3; g.stroke();
    g.textAlign = 'center'; g.fillText('s', left + room - size * 0.55, y + 2 * pad + size * 0.86); g.textAlign = 'start';
    g.fillRect(left, y + 2 * pad + size * 1.55, room, 3);
    g.font = `400 ${size}px PlateMono`;
    lines.forEach((l, i) => { g.fillStyle = l.ink === 2 ? tones.ink2 : tones.ink; g.fillText(l.text, left, y + 2 * pad + size * (3.1 + 1.5 * i)); });
    slipMap.needsUpdate = true;
  };
  // The tab that stays in the slot once the box is gone.
  const tq = tabQuad(heroAt), tabSheet = document.createElement('canvas'); tabSheet.width = 720; tabSheet.height = Math.round(720 * tq.depth / tq.width);
  { const g = tabSheet.getContext('2d'), m = 6, w = tabSheet.width, h = tabSheet.height; g.fillStyle = tones.paper; g.fillRect(m, m, w - 2 * m, h - 2 * m);
    g.strokeStyle = g.fillStyle = tones.ink2; g.lineWidth = 8; g.strokeRect(m, m, w - 2 * m, h - 2 * m); g.font = '500 100px PlateMono';
    g.font = `500 ${Math.min(h * 0.5, 100 * (w - 80) / g.measureText(HERO.tab).width)}px PlateMono`; g.textBaseline = 'middle'; g.fillText(HERO.tab, 40, h * 0.54); }
  const tabMap = new THREE.CanvasTexture(tabSheet); tabMap.colorSpace = THREE.SRGBColorSpace; tabMap.anisotropy = 8;
  const tab = new THREE.Mesh(new THREE.PlaneGeometry(tq.width, tq.depth), new THREE.MeshBasicMaterial({ map: tabMap, transparent: true, depthWrite: false }));
  tab.rotation.x = -Math.PI / 2; tab.position.set(tq.centre[0], 0.003, tq.centre[2]); scene.add(tab);

  const setMatrix = (mesh, m) => { mesh.matrix.fromArray(m); mesh.matrixWorldNeedsUpdate = true; };
  const glowOf = (row, s, t) => s.phase === 'building' ? 0.7 * ease.smooth((s.u - 0.4) / 0.6) : s.phase === 'alive' ? 0.7 * (1 - ease.smooth((t - row.created - row.build) / 0.9)) : 0;
  let size = [0, 0], fieldPose, heroPose, current = start;
  const seek = seconds => {
    const t = Math.max(0, Math.min(DURATION, Number(seconds)));
    if (!Number.isFinite(t)) throw new Error('Seek time must be finite');
    if (size[0] !== innerWidth || size[1] !== innerHeight) {
      size = [innerWidth, innerHeight]; renderer.setSize(size[0], size[1], false);
      const aspect = size[0] / size[1];
      fieldPose = fieldView(grid, { fov, aspect, azimuth: 0.62, elevation: 0.95, margin: 0.1 });
      heroPose = facePose({ position: heroAt, face: HERO.face, fov, aspect, bleed: BLEED });
      pointSize.value = 2.3 * fieldPose.distance * renderer.domElement.height / 1350; pitch.value = Math.max(3.5, 4.5 * renderer.domElement.height / 1350);
    }
    if (drawnFor !== heroPose) { drawSlip(heroPose.rect); drawnFor = heroPose; }
    const states = lifecycle(F, t), uA = hopProgress(t, TIMES.A, HOPS.A.duration), uE = hopProgress(t, TIMES.E, HOPS.E.duration);
    const reveal = t >= TIMES.E ? slotReveals(uE, { from: heroPose, to: fieldPose }) : null;
    for (const s of states) {
      const b = boxes.find(x => x.slot === s.slot), row = rows.get(s.id);
      b.dash.visible = s.phase === 'removed' || s.phase === 'dissolving';
      b.dash.material.opacity = s.phase === 'removed' ? 1 : ease.smooth(s.u);
      if (b === hero) continue;
      b.points.visible = s.cloud;
      if (s.cloud) { particleFrame(b.cloud, s, b.buffers); b.geometry.attributes.position.needsUpdate = b.geometry.attributes.aAlpha.needsUpdate = true; }
      const at = place(s.position, s.phase === 'building' ? 0.92 + 0.08 * ease.cubicOut(s.u) : 1), glow = glowOf(row, s, t);
      for (const [name, mesh] of Object.entries(b.faces)) {
        mesh.visible = s.solid > 0.003; setMatrix(mesh, multiply(at, FACES[name].matrix));
        mesh.material.uniforms.uAlpha.value = s.solid; mesh.material.uniforms.uGlow.value = glow;
      }
    }
    // The hero folds up from its net, opens its face into the frame, then its face withdraws into the empty slot.
    const hs = states.find(s => s.id === HERO.id), rs = slipAt(HERO, t), at = place(heroAt);
    const net = hs.phase === 'building' ? fold(hs.u) : fold(1), front = hero.faces.front.material.uniforms;
    for (const [name, mesh] of Object.entries(hero.faces)) {
      const u = mesh.material.uniforms;
      mesh.visible = t < TIMES.held ? hs.phase !== 'absent' : name === 'front' && t < TIMES.settled;
      setMatrix(mesh, multiply(at, net[name]));
      u.uAlpha.value = hs.phase === 'building' ? ease.smooth(hs.u / 0.08) : 1;
      u.uGlow.value = glowOf(HERO, hs, t); u.uFloor.value = t >= TIMES.held ? 0 : -1e6;
    }
    front.uHasMap.value = t < TIMES.A ? rs.content : 1;
    if (t >= TIMES.A && t < TIMES.held) setMatrix(hero.faces.front, faceOpens(uA, { camera: fieldPose, position: heroAt, face: HERO.face, bleed: BLEED }).matrix);
    if (reveal) setMatrix(hero.faces.front, multiply(translation([0, reveal.drop, 0]), multiply(at, FACES.front.matrix)));
    tab.visible = rs.tab > 0; tab.material.opacity = rs.tab;
    const pose = t >= TIMES.held && t < TIMES.E ? heroPose : reveal && t < TIMES.settled ? reveal.camera : fieldPose;
    camera.position.set(...pose.position); camera.up.set(...pose.up); camera.lookAt(...pose.target);
    camera.fov = pose.fov; camera.aspect = pose.aspect; camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    current = t; return t;
  };
  let raf = 0;
  window.__seek = t => { cancelAnimationFrame(raf); return seek(t); };
  window.__frame = n => window.__seek(n / 30);
  const play = () => {
    cancelAnimationFrame(raf);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { seek(TIMES.settled); return; }
    const t0 = performance.now(), frame = now => { const t = (now - t0) / 1000; seek(t); if (t < DURATION) raf = requestAnimationFrame(frame); };
    raf = requestAnimationFrame(frame);
  };
  canvas.addEventListener('click', play);
  addEventListener('keydown', e => { if (e.key === ' ') play(); });
  addEventListener('resize', () => seek(current));
  seek(start);
  return true;
})();
window.ready.catch(error => {
  const message = document.getElementById('error'); message.hidden = false; message.textContent = error.message;
  console.error(error);
});
