import { describe, test, expect } from 'vitest';
import { Scene } from 'three';
import { U } from '../src/world/look.js';
import { buildTerrain } from '../src/world/terrain.js';
import { dressGround } from '../src/look/ground.js';
import { stoneGeometry, ROCK_MAX_R, ROCK_SQUASH } from '../src/look/rocks.js';

const fakeCtx = (scene, tier = 'high') => ({ renderer: null, scene, camera: null, tier, pinned: true, U, onFrame: () => {} });

describe('dressGround', () => {
  const scene = new Scene();
  buildTerrain(scene);
  const terrain = scene.getObjectByName('terrain');
  const before = Float32Array.from(terrain.geometry.getAttribute('position').array);
  const colourCount = terrain.geometry.getAttribute('color').count;
  const mats = {};
  for (const n of ['boulders', 'rocks', 'crag']) {
    const m = scene.getObjectByName(n);
    mats[n] = { matrix: Float32Array.from(m.instanceMatrix.array), colour: Float32Array.from(m.instanceColor.array), count: m.count };
  }
  dressGround(fakeCtx(scene));

  test('every position bit-identical, still non-indexed, colours of the same count', () => {
    const g = terrain.geometry;
    expect(g.index).toBe(null);
    const after = g.getAttribute('position').array;
    expect(after.length).toBe(before.length);
    expect(Buffer.compare(Buffer.from(after.buffer, after.byteOffset, after.byteLength), Buffer.from(before.buffer))).toBe(0);
    expect(g.getAttribute('color').count).toBe(colourCount);
    expect(g.getAttribute('aCliff').count).toBe(colourCount);
  });
  test('unit normals; walkable ground smoothed, cliffs keep their facets', () => {
    const n = terrain.geometry.getAttribute('normal'), cl = terrain.geometry.getAttribute('aCliff');
    let cliffs = 0;
    for (let i = 0; i < n.count; i += 7) {
      expect(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1)).toBeLessThan(1e-5);
      if (cl.getX(i) > 0.5) { cliffs++; expect(n.getY(i)).toBeLessThan(0.72); }
    }
    expect(cliffs).toBeGreaterThan(0);
  });
  test('the stones keep their instances and get the new shape and material', () => {
    for (const nme of ['boulders', 'rocks', 'crag']) {
      const m = scene.getObjectByName(nme);
      expect(m.count).toBe(mats[nme].count);
      expect(Array.from(m.instanceMatrix.array)).toEqual(Array.from(mats[nme].matrix));
      expect(Array.from(m.instanceColor.array)).toEqual(Array.from(mats[nme].colour));
      expect(m.material.name).toBe('look-stone');
    }
    expect(terrain.material.name).toBe('look-ground');
  });
});

describe('stone geometry', () => {
  test('stays within the old radius before the squash', () => {
    for (const seed of [11, 29, 53]) {
      const p = stoneGeometry(seed).getAttribute('position');
      let min = Infinity;
      for (let i = 0; i < p.count; i++) {
        const r = Math.hypot(p.getX(i), p.getY(i) / ROCK_SQUASH, p.getZ(i));
        expect(r).toBeLessThanOrEqual(ROCK_MAX_R + 1e-6);
        min = Math.min(min, r);
      }
      expect(min).toBeGreaterThan(0.7);
    }
  });
  test('the same twice (closed: shared corners moved together)', () => {
    const a = stoneGeometry(11).getAttribute('position').array, b = stoneGeometry(11).getAttribute('position').array;
    expect(Array.from(a)).toEqual(Array.from(b));
  });
});
