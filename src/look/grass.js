// Grass and flowers: decoration only. Instanced clumps of three narrow blades on the green
// plateaus, and small patches of flowers, dealt once from their OWN seeded streams (so both
// browsers see the same meadow and no placement stream of the game is touched). They keep off
// the trail, the puzzle sites, the finds and every tree and boulder, and nothing a walker can
// touch is moved. Also home of the wind patch every swaying plant shares (plants.js uses it).
// Plan: docs/features/look.md, package 3.
import {
  BufferGeometry, Float32BufferAttribute, InstancedMesh, MeshLambertMaterial, Object3D, Color, DoubleSide,
} from 'three';
import { heightAt, zoneAt, SITES, ZONES, WATCH_STONE, LANTERN_ZONES } from '../world/layout.js';
import { terrainExtent, trailDistance, featureClearance, siteAnchors, mulberry32 } from '../world/scenery.js';
import { SOLIDS } from '../world/solids.js';
import { PALETTE } from '../world/terrain.js';
import { LOOK_GLSL } from '../world/look.js';
import { GLOW_GAIN } from './materials.js';

// ------------------------------------------------------------------ the wind patch

// GLSL shared by every swaying plant. Called after the instance transform, in world space.
//   origin   the plant's root in world space (sway phase and the gust front read it)
//   h        0 at the root .. 1 where the plant moves fully
// The plant leans downwind on average, rocks about that, a little across it, and a slow gust
// front rolls over the island with the wind, so neighbours move together but not in lockstep.
const SWAY_GLSL = /* glsl */`
uniform float uTime;
uniform vec2 uWind;
uniform float uGust;
uniform vec3 uSway;      // metres at full height, height where sway starts, height where it is full
uniform vec2 uFade;      // distance where a plant starts to shrink, distance where it is gone
vec2 lookSwayOffset(vec3 origin, float localY) {
  float t = uTime;
  float phase = dot(origin.xz, vec2(0.37, 0.23));
  float sway = 0.5 * sin(t * 1.3 + phase) + 0.25 * sin(t * 2.9 + 1.7 * phase);
  float front = 0.6 + 0.4 * sin(t * 0.45 - dot(origin.xz, uWind) * 0.09);
  float cross = 0.22 * sin(t * 2.1 + 2.3 * phase);
  float h = smoothstep(uSway.y, uSway.z, localY);
  vec2 side = vec2(-uWind.y, uWind.x);
  return (uWind * (0.35 + sway) * front + side * cross) * uSway.x * uGust * h;
}
`;

// Patch a built-in material (Lambert or Depth) so its vertices sway in the wind and, with
// `fade`, shrink to their root with distance from the camera. Shares U by reference.
//   key      a name for the program cache: one program per kind of plant
//   sway     [metres, y0, y1] in the geometry's own units (before the instance scale)
//   fade     [near, far] metres, or null
//   up       true: shade by the normal as given in both faces (blades lit like the ground)
//   head     true: instance colour tints only vertices whose aHead is 1 (flowers)
export function windPatch(material, U, { key, sway, fade = null, up = false, head = false }) {
  const uniforms = {
    uSway: { value: sway.slice() },
    uFade: { value: fade ? fade.slice() : [1e6, 2e6] },
  };
  material.userData.look = uniforms;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = U.time;
    shader.uniforms.uWind = U.wind;
    shader.uniforms.uGust = U.gust;
    shader.uniforms.uSway = uniforms.uSway;
    shader.uniforms.uFade = uniforms.uFade;
    let vs = shader.vertexShader;
    vs = vs.replace('#include <common>', `#include <common>\n${SWAY_GLSL}${head ? 'attribute float aHead;\n' : ''}`);
    vs = vs.replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 lookOrigin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#else
  vec3 lookOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#endif
  float lookLocalY = transformed.y;
  ${fade ? 'transformed *= 1.0 - smoothstep(uFade.x, uFade.y, distance(lookOrigin, cameraPosition));' : ''}
`);
    vs = vs.replace('#include <project_vertex>', /* glsl */`
  vec4 lookWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  lookWorld = instanceMatrix * lookWorld;
#endif
  lookWorld = modelMatrix * lookWorld;
  lookWorld.xz += lookSwayOffset(lookOrigin, lookLocalY);
  vec4 mvPosition = viewMatrix * lookWorld;
  gl_Position = projectionMatrix * mvPosition;
`);
    // the shadow lookup and anything else that wants the world position: the swayed one
    vs = vs.replace('#include <worldpos_vertex>', /* glsl */`
#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
  vec4 worldPosition = lookWorld;
#endif
`);
    if (head) {
      vs = vs.replace('#include <color_vertex>', /* glsl */`
#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
  vColor = vec4(1.0);
#endif
#ifdef USE_COLOR
  vColor.rgb *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aHead);
#endif
`);
    }
    shader.vertexShader = vs;
    if (up) {
      // blades are thin and two-sided: both faces take the normal they were given (mostly up),
      // so a blade is lit like the ground it stands on instead of going dark when it turns away
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\n  normal = normalize( vNormal );')
        // blades mark themselves in the frame's spare alpha (0; everything else writes 1) while the
        // post chain draws the frame: its contact shade skips them, or every gap between two blades is
        // taken for a crease and stippled. Straight to the canvas (low tier, or after the governor's
        // fall-back) alpha must stay 1: the canvas has an alpha channel and 0 would punch a hole in it.
        .replace('#include <common>', '#include <common>\nuniform float uLookPost;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a = 1.0 - uLookPost;');
      shader.uniforms.uLookPost = GLOW_GAIN;   // 1 while the post chain draws, 0 otherwise (frame.js writes it)
    }
  };
  material.customProgramCacheKey = () => `look-sway-${key}`;
  return material;
}

// ------------------------------------------------------------------ where grass may grow

export const GRASS_SEED = 20261201, FLOWER_SEED = 20261202;
export const GRASS = {
  cell: 0.52,                  // jittered grid spacing, metres
  lowShare: 0.3,               // the share of clumps the low tier draws (each a little larger)
  fade: { high: [35, 45], low: [18, 24] },
  minH: 1.5, trail: 2.0, feature: 1.2, site: 2.0, find: 1.5, solid: 0.15, marsh: 1.2,
};
export const FLOWERS = {
  patches: [3, 6], per: [12, 20], max: 700,
  site: 3, trail: 2.6, find: 6, solid: 0.4,
  fade: { high: [30, 40], low: [16, 22] },
  // petals: white (kept under 0.8 albedo: the knee), butter yellow, pink, lilac. Never orange, teal or gold.
  colours: [0xf5f1e6, 0xf2c84b, 0xe89aa8, 0xb9a2e0],
};

const NOT_GRASS = new Set(['A', 'T']);
const grassZone = (z) => z !== null && !NOT_GRASS.has(z);

// Every point a decoration keeps off: the site anchors, plus the props that are not anchors.
// Each is [x, z, r]: keep `r` + the clearance away.
export const KEEP_POINTS = (() => {
  const S = SITES, pts = siteAnchors().map(([x, z]) => [x, z, 0]);
  const add = (p, r = 0) => pts.push([p[0], p[1], r]);
  add([S.signal.plate.x, S.signal.plate.z], S.signal.plate.r);
  add([S.signal.dialZone.x, S.signal.dialZone.z], S.signal.dialZone.r);
  add([S.marsh.plate.x, S.marsh.plate.z], S.marsh.plate.r);
  add(S.marsh.lever);
  add([WATCH_STONE.x, WATCH_STONE.z], WATCH_STONE.r + 0.5);
  add(S.relay.small, 1); add(S.relay.great, 1.5);
  S.ring.stones.forEach((p) => add(p, 0.6));
  S.ring.seeing.forEach((s) => { add(s.stone, 0.7); add([s.spot.x, s.spot.z], s.spot.r); });
  S.lanterns.posts.forEach((p) => add(p, 0.5));
  add(S.lanterns.tally, 0.8);
  add(S.wreck.rock, 2); add([S.wreck.hull.x, S.wreck.hull.z], 4);
  S.wreck.pieces.forEach((p) => { add(p.a); add(p.b); });
  S.checkpoints.flat().forEach((p) => add(p, 0.5));
  return pts;
})();

const keepDistance = (x, z) => {
  let d = Infinity;
  for (const [px, pz, r] of KEEP_POINTS) d = Math.min(d, Math.hypot(x - px, z - pz) - r);
  return d;
};
const findDistance = (x, z) => Math.min(...SITES.finds.map(([fx, fz]) => Math.hypot(x - fx, z - fz)));

// The marsh's grid of tiles as a rectangle: decoration stays off it and its rim.
function marshDistance(x, z) {
  const { origin, right, fwd, tile, cols, rows } = SITES.marsh;
  const u = (x - origin[0]) * right[0] + (z - origin[1]) * right[1];
  const v = (x - origin[0]) * fwd[0] + (z - origin[1]) * fwd[1];
  return Math.hypot(Math.max(0, -u, u - cols * tile), Math.max(0, -v, v - rows * tile));
}

// Solids by 8 m bucket, so a candidate checks only the few near it.
const BUCKET = 8;
const SOLID_GRID = (() => {
  const g = new Map();
  for (const s of SOLIDS) {
    const reach = Math.ceil((s.r + 1) / BUCKET);
    const bi = Math.floor(s.x / BUCKET), bj = Math.floor(s.z / BUCKET);
    for (let i = bi - reach; i <= bi + reach; i++) for (let j = bj - reach; j <= bj + reach; j++) {
      const k = `${i},${j}`;
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(s);
    }
  }
  return g;
})();
export function solidDistance(x, z) {
  let d = Infinity;
  for (const s of SOLID_GRID.get(`${Math.floor(x / BUCKET)},${Math.floor(z / BUCKET)}`) || []) d = Math.min(d, Math.hypot(x - s.x, z - s.z) - s.r);
  return d;
}

// Ground within `tol` of the centre's height at four points `r` away (no cliff edge, gentle slope).
function level(x, z, h, r, tol) {
  return [[r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dz]) => Math.abs(heightAt(x + dx, z + dz) - h) < tol);
}

// Cheap smooth value noise for patchiness (deterministic, not a random stream).
const hash = (i, j, s = 0) => {
  let h = Math.imul(i + s * 7919, 374761393) + Math.imul(j - s * 104729, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function vnoise(x, z, s = 0) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Which mesh a point's decoration goes in: one per island, so each culls on its own.
export function islandOf(x, z) {
  if (LANTERN_ZONES.some((d) => (x - d.x) ** 2 + (z - d.z) ** 2 <= d.r * d.r)) return 2;
  return x >= 66 ? 1 : 0;
}

// Grass may grow at (x, z)? Returns the ground height there, or null.
// A distance function's value is cached at the centre of 2 m cells. Distances change no faster
// than the point moves, so the cached value decides "far enough" or "too near" at once unless
// the point is within a cell's half-diagonal of the limit; only then is it asked exactly.
function cachedDistance(fn, cell = 2) {
  const cache = new Map(), slack = cell * Math.SQRT1_2 + 1e-6;
  return (x, z, limit) => {
    const i = Math.floor(x / cell), j = Math.floor(z / cell), k = i * 100003 + j;
    let v = cache.get(k);
    if (v === undefined) { v = fn((i + 0.5) * cell, (j + 0.5) * cell); cache.set(k, v); }
    if (v - slack > limit) return true;
    if (v + slack <= limit) return false;
    return fn(x, z) > limit;
  };
}
const farFromFeatures = cachedDistance(featureClearance);
const farFromTrail = cachedDistance(trailDistance);
const farFromKeep = cachedDistance(keepDistance);

export function grassOk(x, z) {
  const zone = zoneAt(x, z);
  if (!grassZone(zone)) return null;
  const h = heightAt(x, z);
  if (h <= GRASS.minH) return null;
  if (solidDistance(x, z) < GRASS.solid) return null;
  if (marshDistance(x, z) < GRASS.marsh) return null;
  if (findDistance(x, z) < GRASS.find) return null;
  if (!farFromFeatures(x, z, GRASS.feature)) return null;
  if (!farFromTrail(x, z, GRASS.trail)) return null;
  if (!farFromKeep(x, z, GRASS.site - 1e-9)) return null;
  if (!level(x, z, h, 0.35, 0.15)) return null;
  return h;
}

// The grass colour the ground has at a height in a zone (terrain.js faceColour's rule), as linear RGB.
const col = (hex) => new Color(hex);
const PC = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, col(v)]));
export function groundGreen(zone, h, out = new Color()) {
  const t = Math.min(1, Math.max(0, (h - 4) / 9.5));
  out.copy(PC.grassLow).lerp(PC.grassMid, Math.min(1, t * 2)).lerp(PC.grassHigh, Math.min(1, Math.max(0, t * 2 - 1)));
  if (zone === 'C') out.lerp(PC.grassHigh, 0.25);
  if (zone === 'K') out.copy(PC.lanternGrass);
  if (zone === 'L') out.copy(PC.lanternGrass).lerp(PC.lanternGrassHigh, 0.5);
  return out;
}

// The clumps: a jittered grid over the whole map, thinned by a patch noise so the meadow has
// tussocks and bare gaps. Every cell draws the same six numbers whether it is kept or not, so a
// rule changing in one place never moves a clump anywhere else.
export function placeGrass(seed = GRASS_SEED, lowOnly = false) {
  const rnd = mulberry32(seed);
  const e = terrainExtent(), c = GRASS.cell;
  const out = [];
  // a coarse mask of 4 m cells near a grass zone's disc: the open sea is skipped without asking
  const M = 4, mw = Math.ceil((e.x1 - e.x0) / M) + 1, mh = Math.ceil((e.z1 - e.z0) / M) + 1;
  const mask = new Uint8Array(mw * mh);
  for (const d of ZONES) {
    if (!grassZone(d.zone)) continue;
    for (let j = Math.floor((d.z - d.r - e.z0) / M) - 1; j <= Math.ceil((d.z + d.r - e.z0) / M) + 1; j++) {
      for (let i = Math.floor((d.x - d.r - e.x0) / M) - 1; i <= Math.ceil((d.x + d.r - e.x0) / M) + 1; i++) {
        if (i >= 0 && j >= 0 && i < mw && j < mh) mask[j * mw + i] = 1;
      }
    }
  }
  for (let z = e.z0; z < e.z1; z += c) {
    for (let x = e.x0; x < e.x1; x += c) {
      const jx = rnd(), jz = rnd(), r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();
      const px = x + jx * c, pz = z + jz * c;
      if (!mask[Math.floor((pz - e.z0) / M) * mw + Math.floor((px - e.x0) / M)]) continue;
      // patches: dense tussocks, thin lawn, bare gaps (big soft noise plus a finer one)
      const n = 0.7 * vnoise(px * 0.16, pz * 0.16, 1) + 0.3 * vnoise(px * 0.55, pz * 0.55, 2);
      let keep = Math.min(1, Math.max(0, (n - 0.26) / 0.3)) ** 1.3;
      if (r4 >= keep || (lowOnly && r4 >= keep * GRASS.lowShare)) continue;
      const h = grassOk(px, pz);
      if (h === null) continue;
      // full density where walkers and the camera go, thinner far from the trail (seen only from afar)
      const td = farFromTrail(px, pz, 20) ? 20 : trailDistance(px, pz);
      keep *= td < 12 ? 1 : td < 20 ? 1 - 0.6 * (td - 12) / 8 : 0.4;
      if (r4 >= keep || (lowOnly && r4 >= keep * GRASS.lowShare)) continue;
      out.push({ x: px, y: h, z: pz, rot: r1 * Math.PI * 2, s: 0.8 + 0.45 * r2, tall: 0.8 + 0.5 * vnoise(px * 0.4, pz * 0.4, 3), tint: r3, low: r4 < keep * GRASS.lowShare, zone: zoneAt(px, pz), n });
    }
  }
  return out;
}

// Flowers: a few patches per grass zone, each a loose cluster of one or two colours.
let flowerCache = null;
export function placeFlowers(seed = FLOWER_SEED) {
  if (seed === FLOWER_SEED && flowerCache) return flowerCache;
  const rnd = mulberry32(seed);
  const letters = [...new Set(ZONE_LETTERS())];
  const out = [], patches = [];
  for (const letter of letters) {
    const discs = ZONE_DISCS(letter);
    const nPatch = FLOWERS.patches[0] + Math.floor(rnd() * (FLOWERS.patches[1] - FLOWERS.patches[0] + 1));
    for (let p = 0, tries = 0; p < nPatch && tries < 60; tries++) {
      const d = discs[Math.floor(rnd() * discs.length)];
      const a = rnd() * Math.PI * 2, f = Math.sqrt(rnd()) * d.r * 0.9;
      const cx = d.x + Math.cos(a) * f, cz = d.z + Math.sin(a) * f;
      const colour = Math.floor(rnd() * FLOWERS.colours.length), second = Math.floor(rnd() * FLOWERS.colours.length), mixShare = rnd() * 0.35;
      const n = FLOWERS.per[0] + Math.floor(rnd() * (FLOWERS.per[1] - FLOWERS.per[0] + 1));
      const spread = 0.9 + rnd() * 1.1;
      if (zoneAt(cx, cz) !== letter || !flowerOk(cx, cz, spread) || patches.some((q) => Math.hypot(q.x - cx, q.z - cz) < q.r + spread + 4)) continue;
      const patch = { x: cx, z: cz, y: heightAt(cx, cz), r: spread, colour };
      patches.push(patch);
      for (let k = 0; k < n; k++) {
        const b = rnd() * Math.PI * 2, g = Math.sqrt(rnd()) * spread, r1 = rnd(), r2 = rnd(), r3 = rnd();
        const x = cx + Math.cos(b) * g, z = cz + Math.sin(b) * g;
        if (out.length >= FLOWERS.max || grassOk(x, z) === null || !flowerOk(x, z, 0)) continue;
        out.push({ x, y: heightAt(x, z), z, rot: r1 * Math.PI * 2, s: 1.05 + 0.5 * r2, colour: r3 < mixShare ? second : colour });
      }
      p++;
    }
  }
  const result = { flowers: out, patches };
  if (seed === FLOWER_SEED) flowerCache = result;
  return result;
}
function flowerOk(x, z, spread) {
  if (grassOk(x, z) === null) return false;
  return keepDistance(x, z) >= FLOWERS.site + spread && trailDistance(x, z) >= FLOWERS.trail + spread &&
    findDistance(x, z) >= FLOWERS.find + spread && solidDistance(x, z) >= FLOWERS.solid;
}
const ZONE_LETTERS = () => ZONES.map((d) => d.zone).filter((z) => grassZone(z));
const ZONE_DISCS = (letter) => ZONES.filter((d) => d.zone === letter);

// ------------------------------------------------------------------ geometry

// One clump: three narrow blades, each a quad and a tip, curving out from a shared root.
// Colours: root 0.8 of the instance's green, tip 1.15 and yellower. Normals mostly up.
export function clumpGeometry() {
  const pos = [], nor = [], colr = [];
  const blades = [[0.0, 0.34, 0.34], [2.15, 0.27, 0.48], [4.2, 0.30, 0.26]];   // [yaw, height, outward lean]
  const root = [0.72, 0.72, 0.72], mid = [0.96, 0.97, 0.92], tip = [1.04, 1.05, 0.88];
  for (const [yaw, hgt, lean] of blades) {
    const ox = Math.sin(yaw), oz = Math.cos(yaw);       // outward
    const sx = oz, sz = -ox;                            // across the blade
    const w0 = 0.042, w1 = 0.028;
    const at = (t) => {                                  // the blade's spine bends out as it rises
      const out = lean * hgt * (t * t * 0.9 + t * 0.1) + 0.04;
      return [ox * out, hgt * (t - 0.12 * t * t), oz * out];
    };
    const b = at(0), m = at(0.55), t = at(1);
    const L = (p, w) => [p[0] - sx * w, p[1], p[2] - sz * w], R = (p, w) => [p[0] + sx * w, p[1], p[2] + sz * w];
    const quads = [[L(b, w0), R(b, w0), R(m, w1), L(m, w1)]];
    const n = [ox * 0.25, 1, oz * 0.25];
    const push = (p, c) => { pos.push(...p); nor.push(...n); colr.push(...c); };
    for (const [a, bb, cc, d] of quads) {
      push(a, root); push(bb, root); push(cc, mid);
      push(a, root); push(cc, mid); push(d, mid);
    }
    push(L(m, w1), mid); push(R(m, w1), mid); push(t, tip);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new Float32BufferAttribute(colr, 3));
  normaliseNormals(g);
  return g;
}

// One flower: a thin stem (stem green, untinted) and a five-petal head tilted to the sun.
export function flowerGeometry() {
  const pos = [], nor = [], colr = [], head = [];
  const stem = [0.36, 0.52, 0.27], H = 0.32, w = 0.014;
  const push = (p, c, hd) => { pos.push(...p); nor.push(0, 1, 0); colr.push(...c); head.push(hd); };
  // stem: two crossed thin triangles
  for (const [sx, sz] of [[1, 0], [0, 1]]) {
    push([-sx * w, 0, -sz * w], stem, 0); push([sx * w, 0, sz * w], stem, 0); push([0, H, 0], stem, 0);
  }
  // head: five petals, each a small kite round the top of the stem
  const cy = H, r = 0.095, inner = 0.032;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2, a0 = a - 0.62, a1 = a + 0.62;
    const tilt = (x) => x * 0.25;
    const c = [0, cy + 0.005, 0];
    const p0 = [Math.cos(a0) * inner, cy + tilt(inner), Math.sin(a0) * inner];
    const p1 = [Math.cos(a) * r, cy + 0.012, Math.sin(a) * r];
    const p2 = [Math.cos(a1) * inner, cy + tilt(inner), Math.sin(a1) * inner];
    const centre = [0.78, 0.78, 0.78], petal = [1, 1, 1];
    push(c, centre, 1); push(p0, petal, 1); push(p1, petal, 1);
    push(c, centre, 1); push(p1, petal, 1); push(p2, petal, 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new Float32BufferAttribute(colr, 3));
  g.setAttribute('aHead', new Float32BufferAttribute(head, 1));
  return g;
}

function normaliseNormals(g) {
  const n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i), l = Math.hypot(x, y, z) || 1;
    n.setXYZ(i, x / l, y / l, z / l);
  }
}

// ------------------------------------------------------------------ meshes

const dummy = new Object3D();
const tmp = new Color(), yellowish = new Color(1.07, 1.05, 0.84), bluish = new Color(0.9, 0.98, 0.98);

// The grass, as one InstancedMesh per island. Low tier: the low share of clumps, each larger.
export function buildGrass(U, tier = 'high', clumps = placeGrass(GRASS_SEED, tier === 'low')) {
  const low = tier === 'low';
  const fade = GRASS.fade[low ? 'low' : 'high'];
  const mat = windPatch(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), U,
    { key: `grass-${tier}`, sway: [0.10, 0.0, 0.42], fade, up: true });
  const geo = clumpGeometry();
  const groups = [[], [], []];
  for (const c of clumps) if (!low || c.low) groups[islandOf(c.x, c.z)].push(c);
  const meshes = [];
  groups.forEach((list, island) => {
    if (!list.length) return;
    const m = new InstancedMesh(geo, mat, list.length);
    list.forEach((c, i) => {
      const k = low ? 1.25 : 1;
      dummy.position.set(c.x, c.y - 0.02, c.z);
      dummy.rotation.set(0, c.rot, 0);
      dummy.scale.set(c.s * k, c.s * c.tall * k, c.s * k);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      // the ground's own green, varied in soft patches: some yellower, some cooler, a little per clump
      groundGreen(c.zone, c.y, tmp);
      const v = vnoise(c.x * 0.09, c.z * 0.09, 5);
      if (v > 0.5) tmp.lerp(tmp.clone().multiply(yellowish), (v - 0.5) * 1.6);
      else tmp.lerp(tmp.clone().multiply(bluish), (0.5 - v) * 1.4);
      const l = (tmp.r + tmp.g + tmp.b) / 3;
      tmp.setRGB(l + (tmp.r - l) * 1.2, l + (tmp.g - l) * 1.2, l + (tmp.b - l) * 1.2);   // a touch richer than the ground
      tmp.multiplyScalar(0.88 + 0.16 * c.tint);
      m.setColorAt(i, tmp);
    });
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    m.name = `grass${island}`;
    m.castShadow = false;
    m.receiveShadow = true;
    meshes.push(m);
  });
  return meshes;
}

// The flowers, one InstancedMesh. Petal colours from FLOWERS.colours; white kept under the knee.
export function buildFlowers(U, tier = 'high', placed = placeFlowers()) {
  const fade = FLOWERS.fade[tier === 'low' ? 'low' : 'high'];
  const mat = windPatch(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), U,
    { key: `flowers-${tier}`, sway: [0.07, 0.05, 0.32], fade, up: true, head: true });
  const list = placed.flowers;
  const m = new InstancedMesh(flowerGeometry(), mat, Math.max(1, list.length));
  m.count = list.length;
  const petals = FLOWERS.colours.map((h) => { const c = new Color(h); const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; return c.multiplyScalar(Math.min(1, 0.78 / Math.max(l, 1e-3))); });
  list.forEach((f, i) => {
    dummy.position.set(f.x, f.y - 0.01, f.z);
    dummy.rotation.set(0, f.rot, 0);
    dummy.scale.setScalar(f.s);
    dummy.updateMatrix();
    m.setMatrixAt(i, dummy.matrix);
    m.setColorAt(i, petals[f.colour]);
  });
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  m.computeBoundingSphere();
  m.name = 'flowers';
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}
