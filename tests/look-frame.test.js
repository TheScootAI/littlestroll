import { describe, test, expect, vi } from 'vitest';
import {
  MeshLambertMaterial, MeshBasicMaterial, SpriteMaterial, Material, Color, NeutralToneMapping, NoToneMapping, ShaderLib, Scene,
} from 'three';
import { prop, glow, kindOf, RIM } from '../src/look/materials.js';
import { createFrame } from '../src/look/frame.js';
import { createAvatar } from '../src/player/avatar.js';

const fakeRenderer = () => ({ toneMapping: NoToneMapping, toneMappingExposure: 2, calls: 0, render() { this.calls++; } });

// three's own lambert / basic / sprite / points programs, as onBeforeCompile receives them
const shaderOf = (name) => ({ uniforms: {}, vertexShader: ShaderLib[name].vertexShader, fragmentShader: ShaderLib[name].fragmentShader });

describe('props with the Look off (Node: LOOK is off)', () => {
  test('prop and glow hand back the same material, untouched', () => {
    const m = new MeshLambertMaterial({ color: 0xa9774c, flatShading: true });
    const b = new MeshBasicMaterial({ color: 0xffe3a0, toneMapped: true });
    expect(prop(m, 'wood')).toBe(m);
    expect(glow(b)).toBe(b);
    for (const x of [m, b]) {
      expect(Object.hasOwn(x, 'onBeforeCompile')).toBe(false);
      expect(x.onBeforeCompile).toBe(Material.prototype.onBeforeCompile);
      expect(x.customProgramCacheKey).toBe(Material.prototype.customProgramCacheKey);
    }
    expect(m.color.equals(new Color(0xa9774c))).toBe(true);
    expect(b.color.equals(new Color(0xffe3a0))).toBe(true);
    expect(b.toneMapped).toBe(true);
  });
  test('an avatar has no pool of shade', () => {
    const a = createAvatar(0xf08a3c);
    expect(a.group.getObjectByName('pool')).toBeUndefined();
  });
  test('kinds by colour', () => {
    expect(kindOf(0xa9774c)).toBe('wood');
    expect(kindOf(0xb9b0bf)).toBe('stone');
    expect(kindOf(0xd9a441)).toBe('metal');
    expect(kindOf(0xf08a3c)).toBe('plain');
    expect(Object.keys(RIM).sort()).toEqual(['cloth', 'metal', 'plain', 'skin', 'stone', 'wood']);
  });
});

describe('the frame', () => {
  test('low tier: Neutral tone mapping, straight to the canvas, no post chain', () => {
    const r = fakeRenderer();
    const f = createFrame({ renderer: r, scene: new Scene(), camera: {}, tier: 'low', pinned: false });
    expect(r.toneMapping).toBe(NeutralToneMapping);
    expect(r.toneMappingExposure).toBe(1);
    expect(f.post).toBe(null);
    expect(f.mode).toBe('low');
    f.render();
    f.setSize(100, 100);
    expect(r.calls).toBe(1);
  });
  test('high tier builds the chain without touching WebGL', () => {
    const r = fakeRenderer();
    const f = createFrame({ renderer: r, scene: new Scene(), camera: {}, tier: 'high', pinned: true });
    expect(f.mode).toBe('post');
    expect(f.post).not.toBe(null);
    expect(f.post.contact).toBe(true);
    expect(r.calls).toBe(0);
  });
});

describe('props with the Look on (LOOK=1)', async () => {
  vi.resetModules();
  vi.stubEnv('LOOK', '1');
  const mats = await import('../src/look/materials.js');
  const { createAvatar: avatarOn } = await import('../src/player/avatar.js');
  vi.unstubAllEnvs();

  test('prop patches a lambert material per kind, and leaves its colour alone', () => {
    for (const kind of ['stone', 'wood', 'cloth', 'metal', 'skin', 'plain']) {
      const m = new MeshLambertMaterial({ color: 0x8f8880, flatShading: true });
      expect(mats.prop(m, kind)).toBe(m);
      expect(m.color.equals(new Color(0x8f8880))).toBe(true);
      expect(m.customProgramCacheKey()).toBe(`look-prop-${kind}`);
      const sh = shaderOf('lambert');
      m.onBeforeCompile(sh);
      expect(sh.fragmentShader).toContain('lkRim');            // the anchors were found
      expect(sh.fragmentShader).toContain('0.8 / lkA');
      expect(sh.fragmentShader).toContain('#include <aomap_fragment>');
      if (kind === 'stone' || kind === 'skin') expect(sh.vertexShader).toContain('vLookLocal = transformed');
    }
    const basic = new MeshBasicMaterial();
    expect(mats.prop(basic, 'stone')).toBe(basic);
    expect(Object.hasOwn(basic, 'onBeforeCompile')).toBe(false);
  });

  test('glow: not tone mapped; on the high tier a gain on the bright parts, shared and switchable', () => {
    for (const [M, lib] of [[MeshBasicMaterial, 'basic'], [SpriteMaterial, 'sprite']]) {
      const m = new M({ color: 0xffd070 });
      expect(mats.glow(m)).toBe(m);
      expect(m.toneMapped).toBe(false);
      const sh = shaderOf(lib);
      m.onBeforeCompile(sh);
      expect(sh.fragmentShader).toContain('uLookGlow');
      expect(sh.uniforms.uLookGlow).toBe(mats.GLOW_GAIN);
    }
    // strength 1: no gain, and an earlier patch is taken off
    const m = mats.glow(new MeshBasicMaterial(), 2.5);
    mats.glow(m, 1);
    expect(Object.hasOwn(m, 'onBeforeCompile')).toBe(false);
    expect(m.toneMapped).toBe(false);
  });

  test('an avatar gets a pool of shade on the group (not the lifter) that shrinks in a hop', () => {
    const a = avatarOn(0x2fb5a6);
    const pool = a.group.getObjectByName('pool');
    expect(pool).toBeDefined();
    expect(pool.parent).toBe(a.group);
    expect(pool.castShadow).toBe(false);
    const v = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, aim: [0, 0, -1], waveN: 0, jumpN: 0 };
    a.update(v, 1 / 60);
    expect(pool.scale.x).toBeCloseTo(1, 6);
    a.update({ ...v, jumpN: 1 }, 1 / 60);
    for (let i = 0; i < 10; i++) a.update({ ...v, jumpN: 1 }, 1 / 60);
    expect(pool.scale.x).toBeLessThan(1);
    expect(a.group.getObjectByName('scarf').material.color.equals(new Color(0x2fb5a6))).toBe(true);
  });
});
