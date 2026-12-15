import { describe, test, expect } from 'vitest';
import { Scene } from 'three';
import { LOOK, TIER, SUN_DIR, SKY, U, LOOK_GLSL, readLook, readTier, lin, glslVec3 } from '../src/world/look.js';
import { createLook } from '../src/look/index.js';
import { buildTerrain } from '../src/world/terrain.js';

describe('the Look switch', () => {
  test('on by default, ?look=0 turns it off', () => {
    expect(readLook('')).toBe(true);
    expect(readLook('?debug&look=1')).toBe(true);
    expect(readLook('?look=0')).toBe(false);
    expect(readLook('?debug&look=0&q=high')).toBe(false);
  });
  test('in Node it is off unless LOOK=1, so the other tests see the old scene', () => {
    expect(readLook('', {})).toBe(false);
    expect(readLook('', { LOOK: '1' })).toBe(true);
    if (process.env.LOOK !== '1') {
      expect(LOOK).toBe(false);
      expect(createLook({ renderer: null, scene: new Scene(), camera: null })).toBe(null);
    }
  });
  test('phones get the low tier, ?q pins either', () => {
    expect(readTier('', false)).toBe('high');
    expect(readTier('', true)).toBe('low');
    expect(readTier('?q=high', true)).toBe('high');
    expect(readTier('?q=low', false)).toBe('low');
    expect(readTier('?q=ultra', true)).toBe('low');
    expect(['low', 'high']).toContain(TIER);
  });
});

describe('shared facts', () => {
  test('SUN_DIR is the direction terrain.js keeps the sun in', () => {
    const scene = new Scene();
    buildTerrain(scene);
    const sun = scene.getObjectByName('sun');
    const d = sun.position.clone().sub(sun.target.position).normalize();
    expect(d.x).toBeCloseTo(SUN_DIR[0], 5);
    expect(d.y).toBeCloseTo(SUN_DIR[1], 5);
    expect(d.z).toBeCloseTo(SUN_DIR[2], 5);
    expect(Math.hypot(...U.sunDir.value)).toBeCloseTo(1, 6);
    expect(Math.hypot(...U.wind.value)).toBeCloseTo(1, 3);
  });
  test('lin converts sRGB hex to linear as three does', () => {
    expect(lin(0xffffff)).toEqual([1, 1, 1]);
    expect(lin(0x000000)).toEqual([0, 0, 0]);
    expect(lin(0x808080)[0]).toBeCloseTo(0.2158605, 5);
    expect(glslVec3(SKY.haze)).toMatch(/^vec3\(0\.\d{5}, 0\.\d{5}, 0\.\d{5}\)$/);
  });
  test('the shared GLSL declares what the packages call, and no uniforms', () => {
    for (const f of ['lookHash', 'lookNoise', 'lookFbm', 'lookHaze', 'lookSky', 'lookCloud', 'lookCloudShade', 'lookSwash']) {
      expect(LOOK_GLSL).toMatch(new RegExp(`\\b(float|vec3) ${f}\\(`));
    }
    expect(LOOK_GLSL).not.toMatch(/\buniform\b/);
    expect(LOOK_GLSL).not.toMatch(/NaN|undefined/);
  });
});
