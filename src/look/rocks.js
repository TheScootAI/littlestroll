// The stones: boulders, small rocks and the tor's crag. Same instances (matrices and colours
// untouched), a finer, lumpier faceted shape that never reaches past the old one's 1.2 radius,
// and a material that is darker at the foot, takes lichen on upward faces off the beach, and
// lies under the clouds' shadows. Plan: docs/features/look.md, package 2.
import { IcosahedronGeometry, MeshLambertMaterial } from 'three';
import { LOOK_GLSL, glslVec3 } from '../world/look.js';

export const ROCK_MAX_R = 1.2;   // the old shape's limit, before the y squash
export const ROCK_SQUASH = 0.7;

// integer hash to [0, 1)
const ih = (a, b, c) => {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
// smooth 3D value noise on the same hash, 0..1
function noise3(x, y, z, seed) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const s = (t) => t * t * (3 - 2 * t);
  const u = s(x - i), v = s(y - j), w = s(z - k);
  const at = (a, b, c) => ih(i + a + seed, j + b, k + c);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(at(0, 0, 0), at(1, 0, 0), u), l(at(0, 1, 0), at(1, 1, 0), u), v),
           l(l(at(0, 0, 1), at(1, 0, 1), u), l(at(0, 1, 1), at(1, 1, 1), u), v), w);
}

// A lumpy stone: an icosahedron of detail 2, each corner pushed by two octaves of hash (a broad
// smooth one and a fine per-corner one). Corners shared between faces move together, so it stays
// closed. Radius between 0.78 and 1.12 before squashing y by 0.7.
export function stoneGeometry(seed) {
  const g = new IcosahedronGeometry(1, 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const broad = noise3(x * 1.7 + 11.3, y * 1.7 + 5.1, z * 1.7 + 2.7, seed);
    const fine = ih(Math.round(x * 1000) + seed, Math.round(y * 1000) * 7, Math.round(z * 1000));
    const k = Math.min(0.84 + 0.22 * broad + 0.12 * (fine - 0.5), ROCK_MAX_R);
    p.setXYZ(i, x * k, y * k * ROCK_SQUASH, z * k);
  }
  g.deleteAttribute('uv');
  g.computeVertexNormals();   // non-indexed: one normal per face, facets kept
  g.computeBoundingSphere();
  return g;
}

const LICHEN = 0x9fae7a;   // a dry grey-green, never the accent colours

export function stoneMaterial(ctx) {
  const high = ctx.tier === 'high';
  const m = new MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  m.name = 'look-stone';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = ctx.U.time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vLookW;
varying float vLookLocalY;
varying float vLookBaseY;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
{
  mat4 lm = modelMatrix;
#ifdef USE_INSTANCING
  lm = modelMatrix * instanceMatrix;
#endif
  vLookW = (lm * vec4(transformed, 1.0)).xyz;
  vLookBaseY = (lm * vec4(0.0, 0.0, 0.0, 1.0)).y;
  vLookLocalY = position.y;
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
${high ? '#define LOOK_HIGH' : ''}
uniform float uTime;
varying vec3 vLookW;
varying float vLookLocalY;
varying float vLookBaseY;
${LOOK_GLSL}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 lN = (vec4(normal, 0.0) * viewMatrix).xyz;
  float foot = mix(0.7, 1.0, smoothstep(-0.8, -0.38, vLookLocalY));
  diffuseColor.rgb *= foot;
  float up = smoothstep(0.5, 0.85, lN.y) * smoothstep(1.6, 2.4, vLookBaseY);
  float patchy = smoothstep(0.35, 0.7, lookNoise(vLookW.xz * 1.4 + vLookW.y * 0.7));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${glslVec3(LICHEN)} * 0.95, 0.5 * up * patchy);
}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#ifdef LOOK_HIGH
reflectedLight.directDiffuse *= lookCloudShade(vLookW, uTime);
#endif`);
  };
  m.customProgramCacheKey = () => `look-stone-${high ? 'high' : 'low'}`;
  return m;
}

// Old seeds per mesh (terrain.js uses 11, 29, 53), so each kind keeps its own shape family.
const KINDS = [['boulders', 11], ['rocks', 29], ['crag', 53]];

export function dressRocks(ctx) {
  const mat = stoneMaterial(ctx);
  const done = [];
  for (const [name, seed] of KINDS) {
    const mesh = ctx.scene.getObjectByName(name);
    if (!mesh) continue;
    const oldG = mesh.geometry, oldM = mesh.material;
    mesh.geometry = stoneGeometry(seed);
    mesh.material = mat;
    if (mesh.isInstancedMesh) mesh.computeBoundingSphere();
    oldG.dispose?.(); oldM.dispose?.();
    done.push(mesh);
  }
  return done;
}
