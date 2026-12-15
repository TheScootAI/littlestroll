import { describe, test, expect } from 'vitest';
import { Scene, ShaderChunk } from 'three';
import { buildTerrain } from '../src/world/terrain.js';
import { dressAir, FOG_CHUNKS, LIGHT } from '../src/look/air.js';
import { makeSky } from '../src/look/sky.js';
import { U, SKY } from '../src/world/look.js';

const ctx = (scene, tier = 'high') => ({ renderer: null, scene, camera: null, tier, pinned: true, U, onFrame() {} });

describe('dressAir', () => {
  const scene = new Scene();
  buildTerrain(scene);
  const sun = scene.getObjectByName('sun');
  const before = {
    pos: sun.position.clone(), target: sun.target.position.clone(),
    box: [sun.shadow.camera.left, sun.shadow.camera.right, sun.shadow.camera.top, sun.shadow.camera.bottom, sun.shadow.camera.near, sun.shadow.camera.far],
    map: sun.shadow.mapSize.clone(), bias: sun.shadow.bias, normalBias: sun.shadow.normalBias,
    fog: scene.fog, near: scene.fog.near, far: scene.fog.far, children: scene.children.length,
  };
  dressAir(ctx(scene));

  test('background and fog share the haze colour; the Fog object and its near/far are kept', () => {
    expect(scene.background.equals(scene.fog.color)).toBe(true);
    expect(scene.fog.color.getHex()).toBe(SKY.haze);
    expect(scene.fog).toBe(before.fog);
    expect(scene.fog.near).toBe(before.near);
    expect(scene.fog.far).toBe(before.far);
  });

  test('the sun keeps its place and shadow; only its colour and strength change', () => {
    expect(sun.position.equals(before.pos)).toBe(true);
    expect(sun.target.position.equals(before.target)).toBe(true);
    const c = sun.shadow.camera;
    expect([c.left, c.right, c.top, c.bottom, c.near, c.far]).toEqual(before.box);
    expect(sun.shadow.mapSize.equals(before.map)).toBe(true);
    expect(sun.shadow.bias).toBe(before.bias);
    expect(sun.shadow.normalBias).toBe(before.normalBias);
    expect(sun.color.getHex()).toBe(LIGHT.sun.color);
    expect(sun.intensity).toBe(LIGHT.sun.intensity);
    const hemi = scene.getObjectByName('hemi');
    expect(hemi.color.getHex()).toBe(LIGHT.hemi.sky);
    expect(hemi.groundColor.getHex()).toBe(LIGHT.hemi.ground);
  });

  test('adds exactly one mesh, named sky, that casts no shadow and is never culled', () => {
    expect(scene.children.length).toBe(before.children + 1);
    const skies = [];
    scene.traverse((o) => { if (o.name === 'sky') skies.push(o); });
    expect(skies.length).toBe(1);
    const sky = skies[0];
    expect(sky.isMesh).toBe(true);
    expect(sky.castShadow).toBe(false);
    expect(sky.frustumCulled).toBe(false);
    expect(sky.material.fog).toBe(false);
    expect(sky.material.depthWrite).toBe(false);
    expect(sky.material.uniforms.uTime).toBe(U.time);
  });

  test('the four fog chunks are replaced and still carry vFogDepth and the exp2 branch', () => {
    for (const k of ['fog_pars_vertex', 'fog_vertex', 'fog_pars_fragment', 'fog_fragment']) {
      expect(ShaderChunk[k]).toBe(FOG_CHUNKS[k]);
      expect(ShaderChunk[k]).toMatch(/vFogDepth/);
      expect(ShaderChunk[k]).toMatch(/#ifdef USE_FOG/);
    }
    expect(ShaderChunk.fog_vertex).toMatch(/vLookRay/);
    expect(ShaderChunk.fog_fragment).toMatch(/FOG_EXP2/);
    expect(ShaderChunk.fog_fragment).toMatch(/lookHaze/);
    expect(ShaderChunk.fog_pars_fragment).toMatch(/vec3 lookHaze\(/);
  });
});

describe('sky dome', () => {
  test('low tier skips the self-shading fbm, high has it; both end with the light contract includes', () => {
    const hi = makeSky('high').material.fragmentShader;
    const lo = makeSky('low').material.fragmentShader;
    const calls = (s) => (s.split('void main()')[1].match(/lookCloud\(/g) || []).length;
    expect(calls(hi)).toBe(2);
    expect(calls(lo)).toBe(1);
    for (const s of [hi, lo]) {
      expect(s).toMatch(/#include <tonemapping_fragment>/);
      expect(s).toMatch(/#include <colorspace_fragment>/);
      expect(s).not.toMatch(/NaN|undefined/);
    }
  });
});
