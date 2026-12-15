// Plants: fuller trees that sway, grass and flowers, and the soft shade that seats them.
// Dresses the old scenery meshes in place: a new geometry and material on `trunks`, `pines`,
// `roundTrees` and `tufts` (their instance matrices and colours are never rewritten), and adds
// the grass, the flowers and the grounding pools beside them. Nothing a walker touches moves.
// Plan: docs/features/look.md, package 3.
import {
  IcosahedronGeometry, ConeGeometry, CylinderGeometry, BufferGeometry, Float32BufferAttribute,
  MeshLambertMaterial, MeshDepthMaterial, DoubleSide,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { windPatch, buildGrass, buildFlowers } from './grass.js';
import { buildGrounding } from './grounding.js';

// The old shapes' bounds (terrain.js), which the new ones stay inside.
export const ROUND_CROWN = { cy: 2.7, r: 1.35, max: 1.45 };
export const PINE_OUTLINE = { r: 1.25, top: 4.75, bottom: 1.0 };

const hash3 = (x, y, z, s) => {
  let h = Math.imul(Math.round(x * 1000) + s * 7919, 374761393) + Math.imul(Math.round(y * 1000), 668265263) + Math.imul(Math.round(z * 1000), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// Paint each face one shade (flat facets keep the low-poly look), from a function of its centroid.
function shadeFaces(g, fn) {
  const p = g.getAttribute('position'), colr = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const v = fn(cx, cy, cz, i / 3);
    for (let k = 0; k < 3; k++) colr.set([v, v, v], (i + k) * 3);
  }
  g.setAttribute('color', new Float32BufferAttribute(colr, 3));
  return g;
}

const clean = (g) => {   // position only, non-indexed, so geometries merge and facets stay flat
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== 'position') n.deleteAttribute(k);
  return n;
};

// Round tree: five pushed blobs inside the old ball. Darker underneath and inside, light on top.
export function roundCrownGeometry() {
  const { cy, r: R } = ROUND_CROWN;
  const blobs = [
    [0.0, 0.05, 0.0, 0.92],
    [0.52, -0.22, 0.28, 0.7], [-0.48, -0.18, 0.36, 0.68], [0.05, -0.26, -0.55, 0.7],
    [-0.12, 0.48, -0.08, 0.66],
  ];
  const parts = blobs.map(([x, y, z, r], b) => {
    const g = clean(new IcosahedronGeometry(r, 1));
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
      const k = 0.86 + 0.26 * hash3(vx, vy, vz, b + 3);    // same corner, same push: the blob stays closed
      let px = x + vx * k, py = y + vy * k, pz = z + vz * k;
      const d = Math.hypot(px, py, pz);
      if (d > R) { const s = R / d; px *= s; py *= s; pz *= s; }   // never past the old ball
      p.setXYZ(i, px, py + cy, pz);
    }
    return g;
  });
  const g = mergeGeometries(parts);
  shadeFaces(g, (x, y, z, f) => {
    const dy = (y - cy) / R, out = Math.min(1, Math.hypot(x, y - cy, z) / R);
    const top = Math.min(1, Math.max(0, 0.5 + 0.62 * dy));              // underneath 0 .. top 1
    const v = 0.62 + 0.5 * top * (0.45 + 0.55 * out);                    // inside the crown stays dark
    return Math.min(1.12, v) * (0.95 + 0.1 * hash3(f, 1, 2, 7));
  });
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// Pine: five tiers of 8-sided cones inside the old outline, each skirt scalloped, darker under each tier.
export function pineGeometry() {
  const tiers = [[1.0, 1.5, 1.25], [1.65, 1.35, 1.06], [2.3, 1.22, 0.88], [2.95, 1.08, 0.68], [3.55, 1.2, 0.48]];   // [bottom, height, radius]
  const parts = tiers.map(([y0, h, r], t) => {
    const g = clean(new ConeGeometry(r, h, 8, 1, false));
    g.translate(0, y0 + h / 2, 0);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (Math.abs(y - y0) < 1e-4 && Math.hypot(x, z) > 1e-3) {
        const a = Math.round(Math.atan2(z, x) / (Math.PI / 4));
        if (a % 2) p.setY(i, y - 0.12);                     // scallop: alternate rim corners hang lower
      }
    }
    return g;
  });
  const g = mergeGeometries(parts);
  const p = g.getAttribute('position');
  shadeFaces(g, (x, y, z, f) => {
    // which tier, and how far up it this face is
    let t = 0;
    for (let k = tiers.length - 1; k >= 0; k--) if (y >= tiers[k][0] - 0.15) { t = k; break; }
    const [y0, h] = tiers[t];
    const up = Math.min(1, Math.max(0, (y - y0) / h));
    // the face's own normal y: an underside (cap) is dark
    const i = f * 3;
    const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i);
    const ux = p.getX(i + 1) - ax, uy = p.getY(i + 1) - ay, uz = p.getZ(i + 1) - az;
    const vx = p.getX(i + 2) - ax, vy = p.getY(i + 2) - ay, vz = p.getZ(i + 2) - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nyN = ny / (Math.hypot(nx, ny, nz) || 1);
    if (nyN < -0.5) return 0.5;
    return (0.7 + 0.4 * up + 0.03 * t) * (0.95 + 0.1 * hash3(f, 3, 1, 11));
  });
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// Trunk: 8 sides, a slight taper and a root flare of 1.25 x at the base.
export function trunkGeometry() {
  const g = clean(new CylinderGeometry(0.15, 0.24, 1.6, 8, 3));
  g.translate(0, 0.8, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < 0.01) { p.setX(i, p.getX(i) * 1.25); p.setZ(i, p.getZ(i) * 1.25); }
  }
  shadeFaces(g, (x, y) => 0.78 + 0.22 * Math.min(1, y / 1.2));   // the foot darker
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// Tuft: seven curved two-segment blades, root 0.55, tip 1.15, normals mostly up.
export function tuftGeometry() {
  const pos = [], nor = [], colr = [];
  for (let k = 0; k < 7; k++) {
    const yaw = k * 2.39996 + 0.3, h = 0.36 + 0.12 * ((k * 37) % 7) / 6, lean = 0.25 + 0.3 * ((k * 3) % 5) / 4;
    const ox = Math.sin(yaw), oz = Math.cos(yaw), sx = oz, sz = -ox, w0 = 0.04, w1 = 0.026;
    const at = (t) => { const o = lean * h * t * t + 0.02; return [ox * o, h * (t - 0.1 * t * t), oz * o]; };
    const b = at(0), m = at(0.5), t = at(1);
    const L = (q, w) => [q[0] - sx * w, q[1], q[2] - sz * w], R = (q, w) => [q[0] + sx * w, q[1], q[2] + sz * w];
    const cRoot = [0.55, 0.55, 0.55], cMid = [0.9, 0.9, 0.86], cTip = [1.18, 1.14, 0.95];
    const n = [ox * 0.3, 1, oz * 0.3], l = Math.hypot(...n), nn = n.map((c) => c / l);
    const push = (q, c) => { pos.push(...q); nor.push(...nn); colr.push(...c); };
    push(L(b, w0), cRoot); push(R(b, w0), cRoot); push(R(m, w1), cMid);
    push(L(b, w0), cRoot); push(R(m, w1), cMid); push(L(m, w1), cMid);
    push(L(m, w1), cMid); push(R(m, w1), cMid); push(t, cTip);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new Float32BufferAttribute(colr, 3));
  g.computeBoundingSphere();
  return g;
}

// Swap a scenery mesh's geometry and material; its instance matrices and colours stay as they are.
function swap(mesh, geometry, material) {
  const old = mesh.geometry;
  mesh.geometry = geometry;
  mesh.material = material;
  old.dispose();
  mesh.computeBoundingSphere();
}

export function dressPlants(ctx) {
  const { scene, U, tier } = ctx;
  const high = tier !== 'low';
  const step = (name, fn) => { try { fn(); } catch (e) { console.warn(`look: plants/${name} failed, left as it was`, e); } };

  step('trees', () => {
    const trunks = scene.getObjectByName('trunks');
    if (trunks) swap(trunks, trunkGeometry(), new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    const crowns = [['pines', pineGeometry(), [0.045, 1.2, 4.75]], ['roundTrees', roundCrownGeometry(), [0.04, 1.4, 4.1]]];
    for (const [name, geo, sway] of crowns) {
      const m = scene.getObjectByName(name);
      if (!m) continue;
      // the sway grows with height: offset = sway[0] * localY at the top, about 0.2 m on a big tree
      const opts = { key: name, sway: [sway[0] * sway[2], sway[1], sway[2]] };
      swap(m, geo, windPatch(new MeshLambertMaterial({ vertexColors: true, flatShading: true }), U, opts));
      if (high) m.customDepthMaterial = windPatch(new MeshDepthMaterial(), U, { ...opts, key: `${name}-depth` });
    }
  });

  step('tufts', () => {
    const tufts = scene.getObjectByName('tufts');
    if (tufts) swap(tufts, tuftGeometry(), windPatch(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), U, { key: 'tufts', sway: [0.09, 0.0, 0.45], up: true }));
  });

  step('grass', () => { for (const m of buildGrass(U, tier)) scene.add(m); });
  step('flowers', () => scene.add(buildFlowers(U, tier)));
  step('grounding', () => scene.add(buildGrounding()));
}
