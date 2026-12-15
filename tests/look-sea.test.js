import { describe, test, expect } from 'vitest';
import { Scene } from 'three';
import { U } from '../src/world/look.js';
import { buildTerrain, mulberry32 } from '../src/world/terrain.js';
import { terrainExtent } from '../src/world/scenery.js';
import { heightAt, DYN_NONE } from '../src/world/layout.js';
import { WATER_Y } from '../src/config.js';
import { bakeShoreMap, sampleShoreMap, shoreByte, SHORE_LO, SHORE_SPAN } from '../src/look/shoremap.js';
import { dressSea } from '../src/look/sea.js';

const fakeCtx = (scene, tier = 'high') => ({ renderer: null, scene, camera: null, tier, pinned: true, U, onFrame: () => {} });
const map = bakeShoreMap(1);

describe('shore map', () => {
  test('covers the terrain plus a margin, one byte a texel', () => {
    const e = terrainExtent();
    expect(map.x0).toBeLessThan(e.x0);
    expect(map.z0).toBeLessThan(e.z0);
    expect(map.x0 + (map.width - 1) * map.step).toBeGreaterThan(e.x1);
    expect(map.z0 + (map.height - 1) * map.step).toBeGreaterThan(e.z1);
    expect(map.data.length).toBe(map.width * map.height);
    expect(map.texture.image.width).toBe(map.width);
  });
  test('holds heightAt at 200 seeded points (within the byte step, clamped to -4..+2)', () => {
    const e = terrainExtent(), rnd = mulberry32(4242);
    for (let k = 0; k < 200; k++) {
      // on texel centres the map is exact to one byte step
      const x = map.x0 + Math.round((e.x0 - map.x0 + rnd() * (e.x1 - e.x0)) / map.step) * map.step;
      const z = map.z0 + Math.round((e.z0 - map.z0 + rnd() * (e.z1 - e.z0)) / map.step) * map.step;
      const h = Math.min(Math.max(heightAt(x, z, DYN_NONE), SHORE_LO), SHORE_LO + SHORE_SPAN);
      expect(Math.abs(sampleShoreMap(map, x, z) - h)).toBeLessThanOrEqual(SHORE_SPAN / 255 / 2 + 1e-9);
    }
  });
  test('the byte encoding', () => {
    expect(shoreByte(-4)).toBe(0);
    expect(shoreByte(-10)).toBe(0);
    expect(shoreByte(2)).toBe(255);
    expect(shoreByte(30)).toBe(255);
  });
  test('outside the drawn terrain it is sea floor', () => {
    expect(sampleShoreMap(map, map.x0, map.z0)).toBe(SHORE_LO);
  });
});

describe('dressSea', () => {
  test('keeps the water mesh as it was, swaps only its material', () => {
    const scene = new Scene();
    buildTerrain(scene);
    const water = scene.getObjectByName('water');
    const geo = water.geometry, order = water.renderOrder;
    dressSea(fakeCtx(scene));
    expect(scene.getObjectByName('water')).toBe(water);
    expect(water.name).toBe('water');
    expect(water.position.y).toBe(WATER_Y);
    expect(water.geometry).toBe(geo);
    expect(water.geometry.parameters.width).toBe(2000);
    expect(water.renderOrder).toBe(order);
    expect(water.material.isShaderMaterial).toBe(true);
    expect(water.material.transparent).toBe(true);
    expect(water.material.depthWrite).toBe(false);
    expect(water.material.fog).toBe(true);
    expect(water.material.uniforms.uTime).toBe(U.time);
    expect(water.material.defines.LOOK_HIGH).toBeDefined();
  });
  test('the light contract: tone mapping and colour space before the fog', () => {
    const scene = new Scene();
    buildTerrain(scene);
    dressSea(fakeCtx(scene, 'low'));
    const fs = scene.getObjectByName('water').material.fragmentShader;
    const iT = fs.indexOf('#include <tonemapping_fragment>'), iC = fs.indexOf('#include <colorspace_fragment>'), iF = fs.indexOf('#include <fog_fragment>');
    expect(iT).toBeGreaterThan(0);
    expect(iC).toBeGreaterThan(iT);
    expect(iF).toBeGreaterThan(iC);
    expect(scene.getObjectByName('water').material.defines.LOOK_HIGH).toBeUndefined();
  });
});
