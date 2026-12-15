// Life: gulls, butterflies and drifting motes: small things that move and touch nothing.
// All of it is placed once from its OWN seeded stream (20261203) and moved by U.time in the
// vertex shader: no buffer is rewritten per frame. Nothing flies below 2.5 m over the trail, and
// no gull crosses the Signal wall as seen from the lookout. Plan: docs/features/look.md, package 3.
import {
  InstancedBufferGeometry, InstancedBufferAttribute, Float32BufferAttribute, BufferGeometry, Mesh, Points,
  ShaderMaterial, UniformsUtils, UniformsLib, DoubleSide, Color, Vector3,
} from 'three';
import { heightAt, zoneAt, SITES } from '../world/layout.js';
import { mulberry32 } from '../world/scenery.js';
import { placeFlowers } from './grass.js';

export const LIFE_SEED = 20261203;
export const LIFE = { gulls: 6, spots: 3, gullY: [25, 40], gullR: [9, 17], butterflies: 6, motes: 60 };

// ------------------------------------------------------------------ placement

// The lookout reads the Signal wall looking +X: keep every gull out of that slice of sky.
const L = SITES.signal.lookout, W = SITES.signal.wall;
const LOOK_EYE = heightAt(L[0], L[1]) + 1.8;
function crossesWall(x, y, z) {
  const dx = x - L[0], dz = z - L[1];
  const toWall = Math.atan2(W.z - L[1], W.x - L[0]);
  let da = Math.atan2(dz, dx) - toWall;
  da = Math.atan2(Math.sin(da), Math.cos(da));
  const elev = Math.atan2(y - LOOK_EYE, Math.hypot(dx, dz));
  return Math.abs(da) < 0.75 && elev < 0.6;
}

// Circling spots over open sea, one in each of three windows: ahead of the walkers at the start
// (seen from the beach), off the summit and the causeway, and off the Lantern Isle's tor.
// Each is [centre x, z, nearest, farthest, from bearing, to bearing (radians, 0 = +x, toward +z)].
const WINDOWS = [
  [0, 124, 85, 125, -Math.PI * 0.5 - 0.8, -Math.PI * 0.5 + 0.8],
  [SITES.beacon[0], SITES.beacon[1], 35, 70, -Math.PI, Math.PI],
  [SITES.lanterns.lamp[0], SITES.lanterns.lamp[1], 45, 80, -Math.PI, Math.PI],
];
function overSea(x, z, y, r) {
  if (heightAt(x, z) > -2) return false;
  for (let k = 0; k < 24; k++) {                                      // the whole circle over sea, off the wall
    const a = (k / 24) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    if (heightAt(px, pz) > -0.5 || crossesWall(px, y - 3, pz)) return false;
  }
  return true;
}
export function placeGulls(seed = LIFE_SEED) {
  const rnd = mulberry32(seed);
  const spots = [];
  for (const [cx, cz, d0, d1, b0, b1] of WINDOWS) {
    for (let tries = 0; tries < 200; tries++) {
      const b = b0 + rnd() * (b1 - b0), d = d0 + rnd() * (d1 - d0);
      const y = LIFE.gullY[0] + rnd() * (LIFE.gullY[1] - LIFE.gullY[0]) * (spots.length ? 1 : 0.35);
      const r = LIFE.gullR[0] + rnd() * (LIFE.gullR[1] - LIFE.gullR[0]);
      const x = cx + Math.cos(b) * d, z = cz + Math.sin(b) * d;
      if (!overSea(x, z, y, r)) continue;
      spots.push({ x, y, z, r });
      break;
    }
  }
  const gulls = [];
  for (let i = 0; i < LIFE.gulls && spots.length; i++) {
    const s = spots[i % spots.length];
    gulls.push({
      x: s.x, y: s.y + (rnd() - 0.5) * 5, z: s.z, r: s.r * (0.75 + 0.5 * rnd()),
      phase: rnd() * Math.PI * 2, speed: (rnd() < 0.5 ? -1 : 1) * (0.11 + 0.06 * rnd()), flap: rnd() * 10,
    });
  }
  return { spots, gulls };
}

// Butterflies: one each over six flower patches, never over the trail.
export function placeButterflies(seed = LIFE_SEED + 1) {
  const rnd = mulberry32(seed);
  const patches = placeFlowers().patches.slice();
  const out = [];
  while (out.length < LIFE.butterflies && patches.length) {
    const p = patches.splice(Math.floor(rnd() * patches.length), 1)[0];
    out.push({ x: p.x, y: p.y + 0.7, z: p.z, r: p.r + 0.5, phase: rnd() * 100, colour: Math.floor(rnd() * BUTTERFLY.length) });
  }
  return out;
}
// pale wings: cream, lilac white, pale lemon (never the accent orange, teal or gold)
const BUTTERFLY = [0xf3efdc, 0xe4dcf2, 0xf1eab0];

// ------------------------------------------------------------------ shaders

const FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
varying vec3 vCol;
void main() {
  gl_FragColor = vec4(vCol, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

// a flier's frame: forward f, banked up u, right r; p in its own axes (x right, y up, z forward)
const FRAME = /* glsl */`
uniform float uTime;
uniform vec3 uSun;
varying vec3 vCol;
vec3 lookLight(vec3 albedo, vec3 n, vec3 world) {
  vec3 v = normalize(cameraPosition - world);
  if (dot(n, v) < 0.0) n = -n;
  float sun = max(dot(n, uSun), 0.0);
  return albedo * (0.42 + 0.62 * sun);       // sky light plus sun, as the Lambert scene has it
}
`;

const GULL_VERT = /* glsl */`
${FRAME}
attribute vec4 aCircle;   // centre xyz, radius
attribute vec4 aMove;     // phase, angular speed (sign: direction), flap phase
attribute float aW;       // 0 wing root, 1 elbow, 2 tip
#include <fog_pars_vertex>
void main() {
  float t = uTime;
  float a = aMove.x + aMove.y * t;
  float dir = sign(aMove.y);
  vec3 c = vec3(aCircle.x, aCircle.y + 1.2 * sin(t * 0.21 + aMove.z), aCircle.z);
  vec3 world0 = c + vec3(cos(a), 0.0, sin(a)) * aCircle.w;
  vec3 f = normalize(vec3(-sin(a), 0.0, cos(a)) * dir);
  vec3 inward = -vec3(cos(a), 0.0, sin(a));
  vec3 u = normalize(vec3(0.0, 1.0, 0.0) + inward * 0.32);
  vec3 r = normalize(cross(u, f));
  // glide most of the time, a burst of flaps now and then
  float flapping = smoothstep(0.55, 0.85, sin(t * 0.37 + aMove.z));
  float beat = sin(t * 6.5 + aMove.z * 3.0);
  float elbow = 0.07 + 0.2 * flapping * beat;
  float tip = elbow - 0.06 + 0.32 * flapping * sin(t * 6.5 + aMove.z * 3.0 - 0.6);
  vec3 p = position;
  p.y += aW < 0.5 ? 0.0 : (aW < 1.5 ? elbow : tip);
  vec3 world = world0 + r * p.x + u * p.y + f * p.z;
  vec4 mvPosition = viewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vCol = lookLight(color, u, world);
  #include <fog_vertex>
}
`;

const BUTTERFLY_VERT = /* glsl */`
${FRAME}
attribute vec4 aCentre;   // xyz, radius
attribute vec4 aPal;      // rgb (linear), phase
#include <fog_pars_vertex>
vec3 path(float t, float ph, float r) {
  return vec3(r * sin(t * 0.43 + ph), 0.22 * sin(t * 1.7 + ph) + 0.12 * sin(t * 4.1 + 2.0 * ph), 0.8 * r * sin(t * 0.67 + 1.3 * ph));
}
void main() {
  float t = uTime, ph = aPal.w;
  vec3 c = aCentre.xyz + path(t, ph, aCentre.w);
  vec3 ahead = aCentre.xyz + path(t + 0.1, ph, aCentre.w);
  vec3 f = ahead - c; f.y = 0.0;
  f = length(f) > 1e-4 ? normalize(f) : vec3(0.0, 0.0, 1.0);
  vec3 u = vec3(0.0, 1.0, 0.0);
  vec3 r = normalize(cross(u, f));
  float ang = 0.25 + 1.05 * (0.5 + 0.5 * sin(t * 15.0 + ph * 7.0));
  vec3 p = position;
  float side = sign(p.x);
  vec3 q = vec3(side * abs(p.x) * cos(ang), abs(p.x) * sin(ang), p.z);
  vec3 world = c + r * q.x + u * q.y + f * q.z;
  vec4 mvPosition = viewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vec3 n = normalize(u * cos(ang) - r * side * sin(ang));
  vCol = lookLight(aPal.rgb * color, n, world);
  #include <fog_vertex>
}
`;

const MOTE_VERT = /* glsl */`
uniform float uTime;
uniform float uOn;
uniform float uPx;
uniform float uFloor;     // world height of the box's floor: MOTES.clear above the ground by the camera
attribute vec3 aSeed;
varying float vA;
void main() {
  vec3 box = vec3(18.0, 5.0, 18.0);
  vec3 lo = vec3(cameraPosition.x - box.x * 0.5, uFloor, cameraPosition.z - box.z * 0.5);
  vec3 drift = vec3(0.23, 0.05, 0.13) * uTime + vec3(0.4 * sin(uTime * 0.3 + aSeed.x * 20.0), 0.25 * sin(uTime * 0.5 + aSeed.y * 30.0), 0.4 * cos(uTime * 0.27 + aSeed.z * 20.0));
  vec3 p = lo + mod(aSeed * box + drift - lo, box);
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vec3 e = abs((p - lo) / box * 2.0 - 1.0);              // 0 middle, 1 at the box's faces
  float edge = 1.0 - smoothstep(0.65, 1.0, max(e.x, max(e.y, e.z)));
  float d = -mvPosition.z;
  vA = uOn * edge * smoothstep(1.5, 3.0, d) * (0.55 + 0.45 * sin(uTime * 1.3 + aSeed.x * 40.0));
  gl_PointSize = clamp(uPx * 22.0 / d, 1.0, 3.5 * uPx);
}
`;
const MOTE_FRAG = /* glsl */`
varying float vA;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float a = vA * (1.0 - smoothstep(0.3, 1.0, dot(c, c)));
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(0.95, 0.9, 0.78), a * 0.6);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function fliers(U, vert) {
  const uniforms = UniformsUtils.merge([UniformsLib.fog, { uSun: { value: null } }]);
  uniforms.uTime = U.time;           // after the merge: shared by reference
  uniforms.uSun = U.sunDir;
  return new ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: FRAG, vertexColors: true, fog: true, side: DoubleSide });
}

// ------------------------------------------------------------------ meshes

export function buildGulls(U, placed = placeGulls()) {
  // per side: a quad from the root to the elbow and a triangle out to the tip. Forward is +z.
  const pos = [], colr = [], w = [];
  const pale = new Color(0xe6e9ec), dark = new Color(0x3d4248), body = new Color(0xf1f1ee);
  for (const s of [-1, 1]) {
    const rootF = [0, 0, 0.2], rootB = [0, 0, -0.22], elbF = [0.38 * s, 0, 0.1], elbB = [0.38 * s, 0, -0.1], tip = [0.82 * s, 0, -0.2];
    const P = (p, c, k) => { pos.push(...p); colr.push(c.r, c.g, c.b); w.push(k); };
    P(rootF, body, 0); P(rootB, body, 0); P(elbB, pale, 1);
    P(rootF, body, 0); P(elbB, pale, 1); P(elbF, pale, 1);
    P(elbF, pale, 1); P(elbB, pale, 1); P(tip, dark, 2);
  }
  // body and tail: a slim diamond along the axis
  const P = (p, c, k) => { pos.push(...p); colr.push(c.r, c.g, c.b); w.push(k); };
  P([0, 0.02, 0.36], body, 0); P([-0.06, 0, 0], body, 0); P([0, 0.02, -0.34], body, 0);
  P([0, 0.02, 0.36], body, 0); P([0, 0.02, -0.34], body, 0); P([0.06, 0, 0], body, 0);
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(colr, 3));
  g.setAttribute('aW', new Float32BufferAttribute(w, 1));
  const list = placed.gulls;
  g.setAttribute('aCircle', new InstancedBufferAttribute(new Float32Array(list.flatMap((b) => [b.x, b.y, b.z, b.r])), 4));
  g.setAttribute('aMove', new InstancedBufferAttribute(new Float32Array(list.flatMap((b) => [b.phase, b.speed, b.flap, 0])), 4));
  g.instanceCount = list.length;
  const m = new Mesh(g, fliers(U, GULL_VERT));
  m.scale.setScalar(1);
  m.frustumCulled = false;   // they move in the shader; six of them cost nothing
  m.name = 'gulls';
  return m;
}

export function buildButterflies(U, placed = placeButterflies()) {
  const pos = [], colr = [];
  const P = (p, v) => { pos.push(...p); colr.push(v, v, v); };
  for (const s of [-1, 1]) {
    const a = [0.005 * s, 0, 0.05], b = [0.005 * s, 0, -0.07], c = [0.14 * s, 0, -0.1], d = [0.155 * s, 0, 0.09];
    P(a, 0.8); P(b, 0.8); P(c, 1.0);
    P(a, 0.8); P(c, 1.0); P(d, 1.0);
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(colr, 3));
  const col = new Color();
  g.setAttribute('aCentre', new InstancedBufferAttribute(new Float32Array(placed.flatMap((b) => [b.x, b.y, b.z, b.r])), 4));
  g.setAttribute('aPal', new InstancedBufferAttribute(new Float32Array(placed.flatMap((b) => { col.set(BUTTERFLY[b.colour]); return [col.r * 0.85, col.g * 0.85, col.b * 0.85, b.phase]; })), 4));
  g.instanceCount = placed.length;
  const m = new Mesh(g, fliers(U, BUTTERFLY_VERT));
  m.frustumCulled = false;
  m.name = 'butterflies';
  return m;
}

// The floor of the motes' box: MOTES.clear above the higher of the ground under the camera and the
// ground where the walker stands (CAM_DIST ahead of it), so nothing drifts below 2.5 m on the trail
// (the plan's rule for everything that flies): the motes are pollen overhead, not specks round the
// walker's feet that could pass for something to find.
export const MOTES = { clear: 2.5, ahead: 5 };
const fwd = new Vector3();
export function motesFloor(cam) {
  cam.getWorldDirection(fwd);
  const l = Math.hypot(fwd.x, fwd.z) || 1;
  const here = heightAt(cam.position.x, cam.position.z);
  const there = heightAt(cam.position.x + (fwd.x / l) * MOTES.ahead, cam.position.z + (fwd.z / l) * MOTES.ahead);
  return Math.max(here, there, 0) + MOTES.clear;
}

const GREEN_ZONES = new Set(['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L']);
export function buildMotes(U, ctx, seed = LIFE_SEED + 2) {
  const rnd = mulberry32(seed);
  const seeds = new Float32Array(LIFE.motes * 3).map(() => rnd());
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(new Float32Array(LIFE.motes * 3), 3));
  g.setAttribute('aSeed', new Float32BufferAttribute(seeds, 3));
  const uniforms = { uOn: { value: 0 }, uPx: { value: 1 }, uFloor: { value: 0 } };
  uniforms.uTime = U.time;
  const mat = new ShaderMaterial({ uniforms, vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG, transparent: true, depthWrite: false });
  const m = new Points(g, mat);
  m.frustumCulled = false;
  m.name = 'motes';
  // in the air only over the meadows: eased in and out as the camera crosses onto grass
  let check = 0, target = 0, floor = 0, first = true;
  ctx.onFrame((dt) => {
    const cam = ctx.camera;
    if (!cam) return;
    if ((check -= dt) <= 0) {
      check = 0.5;
      target = GREEN_ZONES.has(zoneAt(cam.position.x, cam.position.z)) ? 1 : 0;
      floor = motesFloor(cam);
      if (first) { uniforms.uFloor.value = floor; first = false; }
      if (ctx.renderer?.getPixelRatio) uniforms.uPx.value = ctx.renderer.getPixelRatio();
    }
    uniforms.uOn.value += (target - uniforms.uOn.value) * Math.min(1, dt * 0.8);
    uniforms.uFloor.value += (floor - uniforms.uFloor.value) * Math.min(1, dt * 1.5);
  });
  return m;
}

export function addLife(ctx) {
  const { scene, U, tier } = ctx;
  const step = (name, fn) => { try { fn(); } catch (e) { console.warn(`look: life/${name} failed, left out`, e); } };
  step('gulls', () => scene.add(buildGulls(U)));
  step('butterflies', () => scene.add(buildButterflies(U)));
  if (tier !== 'low') step('motes', () => scene.add(buildMotes(U, ctx)));
}
