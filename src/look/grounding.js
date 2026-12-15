// Grounding: a soft dark pool on the ground under every tree, boulder and stone, so nothing
// floats (the sun's shadow alone seats only what it falls behind). One InstancedMesh of flat
// quads with a radial alpha, tilted to the ground's slope and lifted a hair above it. On phones
// this is the only contact shade there is. Decoration only: it reads the same seeded placement
// the game deals (perches.js SCENES) and writes nothing. Plan: docs/features/look.md, package 3.
import {
  PlaneGeometry, InstancedMesh, MeshBasicMaterial, DataTexture, RGBAFormat, LinearFilter,
  ClampToEdgeWrapping, Object3D, Vector3, Quaternion,
} from 'three';
import { heightAt } from '../world/layout.js';
import { meshHeightAt } from '../world/terrain.js';
import { SCENES } from '../world/perches.js';

// Width of the pool, times the item's s (a diameter). Trees: the trunk's foot and the crown's
// shade nearest it; boulders and rocks: a little past their own edge.
export const GROUNDING = { round: 1.6, pine: 2.4, boulder: 3.6, rock: 0.9, opacity: 0.32, lift: 0.03, drop: 0.4 };

const RING = Array.from({ length: 16 }, (_, k) => [Math.cos(k * Math.PI / 8), Math.sin(k * Math.PI / 8)]);

// Where each pool lies: { x, y, z, d, nx, ny, nz }. Shrunk until the ground all over it is within
// GROUNDING.drop of its centre, so no dark disc hangs over a cliff edge.
export function placeGrounding(scenes = SCENES) {
  const out = [];
  const add = (it, width) => {
    const y0 = heightAt(it.x, it.z);
    let d = width;
    for (let k = 0; k < 12; k++) {
      const r = d / 2;
      // sixteen spokes, three points on each (four edge points alone missed a cliff cutting a pool's
      // corner: three pools hung up to 20 m over the sea), on the ground as it is walked and as it is
      // drawn (the mesh cuts a cliff's edge up to a grid cell from where heightAt has it)
      const ok = RING.every(([cx, cz]) => [1, 0.7, 0.4].every((f) => {
        const x = it.x + cx * r * f, z = it.z + cz * r * f;
        return Math.abs(heightAt(x, z) - y0) <= GROUNDING.drop && Math.abs(meshHeightAt(x, z) - y0) <= GROUNDING.drop;
      }));
      if (ok) break;
      d *= 0.85;
    }
    // the ground's slope under the pool, from its own edge points
    const e = Math.max(0.25, d / 2);
    const hx = heightAt(it.x + e, it.z) - heightAt(it.x - e, it.z);
    const hz = heightAt(it.x, it.z + e) - heightAt(it.x, it.z - e);
    const n = new Vector3(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
    out.push({ x: it.x, y: y0 + GROUNDING.lift, z: it.z, d, nx: n.x, ny: n.y, nz: n.z });
  };
  for (const sc of scenes) {
    for (const t of sc.trees) add(t, GROUNDING[t.kind] * t.s);
    for (const b of sc.boulders) add(b, GROUNDING.boulder * b.s);
    for (const r of sc.rocks) add(r, GROUNDING.rock * r.s);
  }
  return out;
}

// 64 x 64 soft radial falloff (all four channels: alphaMap reads green).
export function poolTexture(size = 64) {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = (i + 0.5) / size * 2 - 1, v = (j + 0.5) / size * 2 - 1;
    const r = Math.min(1, Math.hypot(u, v));
    const k = Math.min(1, Math.max(0, (1 - r) / 0.42));
    const a = k * k * (3 - 2 * k);                          // flat in the middle, a long soft edge, no rim
    const b = Math.round(255 * Math.max(0, a));
    data.set([b, b, b, b], (j * size + i) * 4);
  }
  const t = new DataTexture(data, size, size, RGBAFormat);
  t.magFilter = LinearFilter; t.minFilter = LinearFilter;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

const dummy = new Object3D(), up = new Vector3(0, 1, 0), nrm = new Vector3(), q = new Quaternion();

export function buildGrounding(pools = placeGrounding()) {
  const geo = new PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new MeshBasicMaterial({
    color: 0x000000, transparent: true, opacity: GROUNDING.opacity, alphaMap: poolTexture(),
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: true,
  });
  const m = new InstancedMesh(geo, mat, Math.max(1, pools.length));
  m.count = pools.length;
  pools.forEach((p, i) => {
    q.setFromUnitVectors(up, nrm.set(p.nx, p.ny, p.nz));
    dummy.position.set(p.x, p.y, p.z);
    dummy.quaternion.copy(q);
    dummy.scale.set(p.d, 1, p.d);
    dummy.updateMatrix();
    m.setMatrixAt(i, dummy.matrix);
  });
  m.instanceMatrix.needsUpdate = true;
  m.computeBoundingSphere();
  m.name = 'grounding';
  m.castShadow = false;
  m.receiveShadow = false;
  m.renderOrder = 0;
  return m;
}
