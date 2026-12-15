// Package 3 of the Look (plants and life): decoration is dealt the same every time, keeps its
// clearances, and dressing the scenery moves nothing a walker can touch. Plan: docs/features/look.md.
import { describe, test, expect } from 'vitest';
import { Scene, Box3, Vector3, PerspectiveCamera } from 'three';
import { buildTerrain, meshHeightAt } from '../src/world/terrain.js';
import { placeScenery, placeFarScenery, placeLanternScenery, trailDistance, featureClearance } from '../src/world/scenery.js';
import { heightAt, zoneAt, SITES } from '../src/world/layout.js';
import { SOLIDS } from '../src/world/solids.js';
import { U } from '../src/world/look.js';
import { placeGrass, placeFlowers, GRASS, FLOWERS, FLOWER_SEED, KEEP_POINTS } from '../src/look/grass.js';
import { placeGrounding, GROUNDING } from '../src/look/grounding.js';
import { dressPlants, roundCrownGeometry, pineGeometry, ROUND_CROWN, PINE_OUTLINE } from '../src/look/plants.js';
import { addLife, placeGulls, placeButterflies, LIFE, MOTES, motesFloor } from '../src/look/life.js';

const fixtures = () => [placeScenery(), placeFarScenery(), placeLanternScenery()];
const grass = placeGrass();
const { flowers, patches } = placeFlowers();

function dressed(tier = 'high') {
  const scene = new Scene();
  buildTerrain(scene);
  const frames = [];
  const ctx = { renderer: null, scene, camera: null, tier, pinned: true, U, onFrame: (fn) => frames.push(fn) };
  return { scene, ctx, frames };
}

describe('grass and flowers', () => {
  test('are dealt the same twice running', () => {
    expect(placeGrass()).toEqual(grass);
    expect(placeFlowers(FLOWER_SEED + 0)).toEqual(placeFlowers(FLOWER_SEED + 0));
    expect(placeGrounding()).toEqual(placeGrounding());
  });
  test('the low tier draws a subset of the same clumps, dealt alone', () => {
    const low = placeGrass(undefined, true);
    expect(low).toEqual(grass.filter((c) => c.low));
    expect(low.length).toBeGreaterThan(2000);
    expect(low.length).toBeLessThan(3200);
    expect(grass.length).toBeGreaterThan(8000);
    expect(grass.length).toBeLessThan(10000);
  });
  test('keep their clearances: off the trail, the sites, the finds, the solids, zone A and the water', () => {
    const bad = [];
    const near = (x, z, list, r) => list.some(([fx, fz]) => Math.hypot(x - fx, z - fz) < r);
    for (const c of grass) {
      if (['A', 'T', null].includes(zoneAt(c.x, c.z))) bad.push(['zone', c]);
      if (heightAt(c.x, c.z) <= GRASS.minH) bad.push(['low', c]);
      if (trailDistance(c.x, c.z) <= GRASS.trail) bad.push(['trail', c]);
      if (featureClearance(c.x, c.z) <= GRASS.feature) bad.push(['feature', c]);
      if (near(c.x, c.z, SITES.finds, GRASS.find)) bad.push(['find', c]);
      if (KEEP_POINTS.some(([px, pz, r]) => Math.hypot(c.x - px, c.z - pz) - r < GRASS.site)) bad.push(['site', c]);
    }
    for (const f of flowers) {
      if (trailDistance(f.x, f.z) <= FLOWERS.trail) bad.push(['flower trail', f]);
      if (KEEP_POINTS.some(([px, pz, r]) => Math.hypot(f.x - px, f.z - pz) - r < FLOWERS.site)) bad.push(['flower site', f]);
      if (near(f.x, f.z, SITES.finds, FLOWERS.find)) bad.push(['flower find', f]);
    }
    for (const d of [...grass, ...flowers]) {
      if (SOLIDS.some((s) => Math.hypot(d.x - s.x, d.z - s.z) <= s.r)) bad.push(['solid', d]);
    }
    expect(bad).toEqual([]);
  }, 30000);
  test('flowers: a few patches, no more than the cap, never the accent colours', () => {
    expect(flowers.length).toBeGreaterThan(150);
    expect(flowers.length).toBeLessThanOrEqual(FLOWERS.max);
    expect(patches.length).toBeGreaterThan(10);
    for (const hex of FLOWERS.colours) expect([0xf08a3c, 0x2fb5a6, 0xd9b13a]).not.toContain(hex);
  });
});

describe('grounding', () => {
  const pools = placeGrounding();
  test('one pool per tree, boulder and rock', () => {
    const n = fixtures().reduce((t, s) => t + s.trees.length + s.boulders.length + s.rocks.length, 0);
    expect(pools.length).toBe(n);
  });
  test('no pool hangs over a cliff edge', () => {
    for (const p of pools) {
      const r = p.d / 2, y0 = p.y - GROUNDING.lift;
      const near = [[r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dz]) => Math.abs(heightAt(p.x + dx, p.z + dz) - y0) <= GROUNDING.drop);
      // shrunk until it fits, or as far as twelve steps take it
      if (!near) expect(p.d).toBeLessThan(0.75);
      expect(Math.hypot(p.nx, p.ny, p.nz)).toBeCloseTo(1, 5);
    }
  });
});

describe('grounding against the drawn ground (joint review)', () => {
  test('no pool floats over a drop or sinks into a slope: within 25 cm of the mesh all over', () => {
    for (const p of placeGrounding()) {
      for (let k = 0; k < 32; k++) for (const f of [0.2, 0.5, 0.85]) {
        const a = (k / 32) * Math.PI * 2 + 0.05, r = (p.d / 2) * f, dx = Math.cos(a) * r, dz = Math.sin(a) * r;
        const y = p.y - (p.nx * dx + p.nz * dz) / p.ny;          // the tilted quad at this point
        const gap = y - meshHeightAt(p.x + dx, p.z + dz);
        expect(gap).toBeGreaterThan(-0.05);
        expect(gap).toBeLessThan(0.25);
      }
    }
  });
});

describe('life', () => {
  test('motes keep MOTES.clear above the ground by the camera and where the walker stands', () => {
    const cam = new PerspectiveCamera();
    for (const [x, z, tx, tz] of [[0, 129, 0, 124], [4, 89, 4, 84], [140, -127, 140, -132], [6, -45, 6, -50]]) {
      cam.position.set(x, heightAt(x, z) + 2, z);
      cam.lookAt(tx, heightAt(tx, tz) + 1.3, tz);
      cam.updateMatrixWorld();
      const floor = motesFloor(cam);
      expect(floor).toBeGreaterThanOrEqual(heightAt(x, z) + MOTES.clear - 1e-9);
      expect(floor).toBeGreaterThanOrEqual(heightAt(tx, tz) + MOTES.clear - 1e-9);
    }
    expect(MOTES.clear).toBeGreaterThanOrEqual(2.5);
  });
  test('gulls circle over open sea, high up, off the signal wall as seen from the lookout', () => {
    const { spots, gulls } = placeGulls();
    expect(gulls.length).toBe(LIFE.gulls);
    expect(spots.length).toBeGreaterThanOrEqual(2);
    for (const s of spots) {
      expect(heightAt(s.x, s.z)).toBeLessThan(-1);
      expect(s.y).toBeGreaterThanOrEqual(LIFE.gullY[0]);
    }
    expect(placeGulls()).toEqual(placeGulls());
  });
  test('butterflies stay over flower patches, off the trail below 2.5 m', () => {
    const b = placeButterflies();
    expect(b.length).toBe(LIFE.butterflies);
    for (const it of b) expect(trailDistance(it.x, it.z) - it.r).toBeGreaterThan(0.5);
  });
});

describe('dressing the scene', () => {
  test('moves nothing: scenery placement and every instance matrix and colour are unchanged', () => {
    const before = fixtures();
    const { scene, ctx } = dressed('high');
    const names = ['trunks', 'pines', 'roundTrees', 'tufts', 'boulders', 'rocks', 'crag'];
    const snap = Object.fromEntries(names.map((n) => {
      const m = scene.getObjectByName(n);
      return [n, { m: m.instanceMatrix.array.slice(), c: m.instanceColor?.array.slice(), count: m.count }];
    }));
    dressPlants(ctx);
    addLife(ctx);
    for (const n of names) {
      const m = scene.getObjectByName(n);
      expect(m.instanceMatrix.array).toEqual(snap[n].m);
      if (snap[n].c) expect(m.instanceColor.array).toEqual(snap[n].c);
      expect(m.count).toBe(snap[n].count);
    }
    expect(fixtures()).toEqual(before);
    for (const n of ['grass0', 'grass2', 'flowers', 'grounding', 'gulls', 'butterflies', 'motes']) expect(scene.getObjectByName(n)).toBeTruthy();
    expect(scene.getObjectByName('pines').customDepthMaterial).toBeTruthy();
  });
  test('the low tier: fewer clumps, no motes, no swaying shadow material', () => {
    const { scene, ctx } = dressed('low');
    dressPlants(ctx);
    addLife(ctx);
    const n = [0, 1, 2].reduce((t, i) => t + (scene.getObjectByName(`grass${i}`)?.count || 0), 0);
    expect(n).toBe(grass.filter((c) => c.low).length);
    expect(scene.getObjectByName('motes')).toBeUndefined();
    expect(scene.getObjectByName('pines').customDepthMaterial).toBeUndefined();
  });
  test('the new tree shapes stay inside the old ones', () => {
    const c = new Vector3(0, ROUND_CROWN.cy, 0);
    const p = roundCrownGeometry().getAttribute('position'), v = new Vector3();
    for (let i = 0; i < p.count; i++) expect(v.fromBufferAttribute(p, i).distanceTo(c)).toBeLessThanOrEqual(ROUND_CROWN.max);
    const b = new Box3().setFromBufferAttribute(pineGeometry().getAttribute('position'));
    expect(b.max.y).toBeLessThanOrEqual(PINE_OUTLINE.top + 1e-6);
    expect(b.min.y).toBeGreaterThanOrEqual(PINE_OUTLINE.bottom - 0.12 - 1e-6);
    expect(Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z)).toBeLessThanOrEqual(PINE_OUTLINE.r + 1e-6);
  });
});
