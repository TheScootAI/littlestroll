// A guard for three upgrades: the Look patches three's own programs by replacing chunk includes
// (onBeforeCompile ... .replace('#include <x>', ...)). If a three release renames or drops one of
// those includes, .replace quietly does nothing and the patch is lost without an error. So every
// include the Look anchors on must still be in three's Lambert program (rocks, ground, grass and
// props are all Lambert), exactly once, and glow()'s anchors in the other programs it patches.
import { describe, test, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ShaderLib, ShaderChunk } from 'three';

const dir = path.resolve(__dirname, '../src/look');
const anchors = new Set();
for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8');
  for (const m of src.matchAll(/replace\(\s*'#include <([a-z_]+)>'/g)) anchors.add(m[1]);
}

const count = (s, x) => s.split(`#include <${x}>`).length - 1;

describe('the Look\'s shader anchors exist in this three', () => {
  test('found the anchors', () => {
    expect(anchors.size).toBeGreaterThanOrEqual(10);
    expect(anchors.has('lights_fragment_end')).toBe(true);
  });

  test('each is a chunk, included exactly once in the Lambert program', () => {
    const { vertexShader: vs, fragmentShader: fs2 } = ShaderLib.lambert;
    for (const a of anchors) {
      expect(ShaderChunk[a], a).toBeTypeOf('string');
      const n = a === 'common' ? count(fs2, a) : count(vs, a) + count(fs2, a);
      expect(n, a).toBe(1);
    }
    expect(count(vs, 'common'), 'common (vertex)').toBe(1);
  });

  test('glow()\'s anchors are in every program it patches', () => {
    for (const p of ['basic', 'sprite', 'points', 'lambert']) {
      expect(count(ShaderLib[p].fragmentShader, 'common'), p).toBe(1);
      expect(count(ShaderLib[p].fragmentShader, 'opaque_fragment'), p).toBe(1);
    }
  });
});
