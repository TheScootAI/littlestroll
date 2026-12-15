// The ground: the terrain's shading and colour, the cliffs, the wet sand, the stones.
// Keeps the `terrain` mesh and every position in it bit for bit (non-indexed, sampled from
// meshHeightAt): only its normals and colours are rewritten, so walking and collision cannot
// change. Ground rolls (smooth normals); cliffs keep their facets and take soft strata and a damp
// foot; sand darkens where the swash has just been; cloud shadows cross it all.
// Plan: docs/features/look.md, package 2.
import { MeshLambertMaterial, Float32BufferAttribute } from 'three';
import { LOOK_GLSL, glslVec3 } from '../world/look.js';
import { dressRocks } from './rocks.js';
import { SEABED } from './sea.js';

const WALKABLE = 0.72;   // terrain.js's walkable test on a face's normal y
const EDGE_BLEND = 0.7;   // 0: grass and trail keep apart (hard teeth); 1: one blended colour per corner
const lerp = (a, b, t) => a + (b - a) * t;

// Smooth the ground's normals and blend its colours across faces of the same class.
// Classes: cliff, green ground (grass) and warm ground (sand, trail, bare rock, sea bed). Colours
// blend only within a class, so the trail's edge against grass stays as crisp as it was.
// Rewrites `normal` and `color` in place, adds `aCliff`, `aSpill`, `aFoot`. Positions are only read.
export function smoothTerrain(geo) {
  const pos = geo.getAttribute('position'), col = geo.getAttribute('color');
  const n = pos.count, faces = n / 3;
  const key = (i) => (Math.round(pos.getX(i) * 4) + 4096) * 8192 + (Math.round(pos.getZ(i) * 4) + 4096);
  // per corner: [gnx, gny, gnz, gr, gg, gb, gCount (all ground), cr, cg, cb, cCount, wr, wg, wb, wCount (warm ground)]
  const acc = new Map();
  const slot = (k) => { let a = acc.get(k); if (!a) { a = new Float64Array(15); acc.set(k, a); } return a; };
  const fn = new Float64Array(faces * 3), cliff = new Uint8Array(faces), warm = new Uint8Array(faces);
  for (let f = 0; f < faces; f++) {
    const a = f * 3, b = a + 1, c = a + 2;
    const ux = pos.getX(b) - pos.getX(a), uy = pos.getY(b) - pos.getY(a), uz = pos.getZ(b) - pos.getZ(a);
    const vx = pos.getX(c) - pos.getX(a), vy = pos.getY(c) - pos.getY(a), vz = pos.getZ(c) - pos.getZ(a);
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    fn[f * 3] = nx; fn[f * 3 + 1] = ny; fn[f * 3 + 2] = nz;
    const isCliff = ny < WALKABLE;
    cliff[f] = isCliff ? 1 : 0;
    const r = col.getX(a), g = col.getY(a), bl = col.getZ(a);
    const isWarm = r >= g;
    warm[f] = isWarm ? 1 : 0;
    for (let k = 0; k < 3; k++) {
      const s = slot(key(a + k));
      if (isCliff) { s[7] += r; s[8] += g; s[9] += bl; s[10] += 1; } else {
        s[0] += nx; s[1] += ny; s[2] += nz; s[3] += r; s[4] += g; s[5] += bl; s[6] += 1;
        if (isWarm) { s[11] += r; s[12] += g; s[13] += bl; s[14] += 1; }
      }
    }
  }
  const nrm = new Float32Array(n * 3), cl = new Float32Array(n), spill = new Float32Array(n * 4), foot = new Float32Array(n);
  for (let f = 0; f < faces; f++) {
    const a = f * 3;
    let top = -Infinity, bot = Infinity;
    for (let k = 0; k < 3; k++) { top = Math.max(top, pos.getY(a + k)); bot = Math.min(bot, pos.getY(a + k)); }
    // the ground colour at a cliff face's top corners: it spills a little way down the face (shader)
    let sr = 0, sg = 0, sb = 0, sn = 0;
    if (cliff[f]) {
      for (let k = 0; k < 3; k++) {
        const s = acc.get(key(a + k));
        if (pos.getY(a + k) > top - 0.05 && s[6] > 0) { sr += s[3] / s[6]; sg += s[4] / s[6]; sb += s[5] / s[6]; sn++; }
      }
    }
    for (let k = 0; k < 3; k++) {
      const i = a + k, s = acc.get(key(i));
      foot[i] = bot;
      if (cliff[f]) {
        nrm[i * 3] = fn[f * 3]; nrm[i * 3 + 1] = fn[f * 3 + 1]; nrm[i * 3 + 2] = fn[f * 3 + 2];
        col.setXYZ(i, s[7] / s[10], s[8] / s[10], s[9] / s[10]);
        cl[i] = 1;
        if (sn) { spill[i * 4] = sr / sn; spill[i * 4 + 1] = sg / sn; spill[i * 4 + 2] = sb / sn; spill[i * 4 + 3] = top; }
        else spill[i * 4 + 3] = -100;
      } else {
        const l = Math.hypot(s[0], s[1], s[2]) || 1;
        nrm[i * 3] = s[0] / l; nrm[i * 3 + 1] = s[1] / l; nrm[i * 3 + 2] = s[2] / l;
        // its own class's colour, eased toward the colour of all the ground meeting here: where trail
        // or sand meets grass the edge still follows the mesh, but as a soft-toothed blend half a
        // cell wide rather than a hard saw-tooth of flat triangles
        const ar = s[3] / s[6], ag = s[4] / s[6], ab = s[5] / s[6], e = EDGE_BLEND;
        if (warm[f]) col.setXYZ(i, lerp(s[11] / s[14], ar, e), lerp(s[12] / s[14], ag, e), lerp(s[13] / s[14], ab, e));
        else {
          const gn = s[6] - s[14];   // green faces only: all ground minus warm ground
          col.setXYZ(i, lerp((s[3] - s[11]) / gn, ar, e), lerp((s[4] - s[12]) / gn, ag, e), lerp((s[5] - s[13]) / gn, ab, e));
        }
        spill[i * 4 + 3] = -100;
      }
    }
  }
  col.needsUpdate = true;
  geo.setAttribute('normal', new Float32BufferAttribute(nrm, 3));
  geo.setAttribute('aCliff', new Float32BufferAttribute(cl, 1));
  geo.setAttribute('aSpill', new Float32BufferAttribute(spill, 4));
  geo.setAttribute('aFoot', new Float32BufferAttribute(foot, 1));
  return geo;
}

const TINT_UNDER = 0x9fd8c8, DAMP_GREEN = 0x7f9a84;

// Patch a MeshLambertMaterial into the ground's shader.
export function groundMaterial(ctx) {
  const high = ctx.tier === 'high';
  const m = new MeshLambertMaterial({ vertexColors: true });
  m.name = 'look-ground';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = ctx.U.time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aCliff;
attribute vec4 aSpill;
attribute float aFoot;
varying vec3 vLookW;
varying float vLookCliff;
varying vec4 vLookSpill;
varying float vLookFoot;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vLookW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vLookCliff = aCliff;
vLookSpill = aSpill;
vLookFoot = aFoot;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
${high ? '#define LOOK_HIGH' : ''}
uniform float uTime;
varying vec3 vLookW;
varying float vLookCliff;
varying vec4 vLookSpill;
varying float vLookFoot;
${LOOK_GLSL}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
vec2 lxz = vLookW.xz;
float ly = vLookW.y;
float lDist = length(cameraPosition - vLookW);
float lW = lookSwash(lxz, uTime);
float lWet = 0.0;
vec3 lAlb = diffuseColor.rgb;
float ln1 = lookNoise(lxz * 0.035);
if (vLookCliff < 0.5) {
  // ground: broad patches lighter and darker; grass pulled a little toward yellow-green
  float mv = 0.88 + 0.18 * ln1;
#ifdef LOOK_HIGH
  mv += 0.06 * lookNoise(lxz * 0.31);
  mv += 0.08 * (lookNoise(lxz * 7.0) - 0.5) * (1.0 - smoothstep(10.0, 25.0, lDist));
#else
  mv += 0.03;
#endif
  lAlb *= mv;
  float grassy = smoothstep(0.02, 0.10, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
  lAlb *= mix(vec3(1.0), vec3(1.08, 1.02, 0.82), 0.5 * ln1 * grassy);
  // wet sand: darker just above the swash, with a little sky sheen
  if (ly < 0.4) {
    lWet = 1.0 - smoothstep(lW + 0.03, lW + 0.55, ly);
    lAlb *= mix(1.0, 0.58, lWet);
  }
} else {
  // cliffs: soft strata, damp and a little green toward the waterline
  float warp = 1.5 * lookNoise(lxz * 0.2);
  float st = lookNoise(vec2(ly * 1.7 + warp, 3.1));
#ifdef LOOK_HIGH
  st = 0.7 * st + 0.3 * lookNoise(vec2(ly * 5.3 + 2.0 * warp, 7.7));
#endif
  lAlb *= mix(0.74, 1.14, st);
  float up = ly - lW;
  lAlb *= mix(0.72, 1.0, smoothstep(0.0, 2.5, up));
  // a darker foot where the face meets the ground below (the tor against its meadow)
  lAlb *= mix(0.78, 1.0, smoothstep(0.0, 1.6, ly - max(vLookFoot, lW)));
  lAlb = mix(lAlb, ${glslVec3(DAMP_GREEN)} * 0.8, 0.25 * (1.0 - smoothstep(0.0, 0.35, up)));
  // grass and sand spill a little way over the top edge, ragged
  float lip = vLookSpill.w - ly + 0.25 * (lookNoise(lxz * 1.9 + ly) - 0.5);
  lAlb = mix(lAlb, vLookSpill.rgb, 0.5 * (1.0 - smoothstep(0.05, 0.45, lip)));
}
// under the water: toward the pale turquoise of the shallows, with caustics on high
if (ly < lW) {
  float uw = smoothstep(lW, lW - 0.6, ly);
  lAlb = mix(lAlb, ${glslVec3(TINT_UNDER)} * 0.9, 0.35 * uw);
  // deeper, the slope takes the sea bed's own colour, so the mesh's stepped outer edge (it stops
  // where the flat sea-bed plane takes over) does not show through the water as a pale staircase
  lAlb = mix(lAlb, ${glslVec3(SEABED)}, smoothstep(-0.9, -3.6, ly));
#ifdef LOOK_HIGH
  float cf = smoothstep(-0.02, -0.15, ly) * (1.0 - smoothstep(-1.0, -2.5, ly)) * (1.0 - smoothstep(25.0, 50.0, lDist));
  if (cf > 0.0) {
    float r1 = 1.0 - abs(2.0 * lookNoise(lxz * 1.2 + vec2(uTime * 0.35, uTime * 0.12)) - 1.0);
    float r2 = 1.0 - abs(2.0 * lookNoise(mat2(0.8, 0.6, -0.6, 0.8) * lxz * 1.5 - vec2(uTime * 0.2, uTime * 0.3)) - 1.0);
    lAlb *= 1.0 + 0.25 * cf * smoothstep(0.55, 0.95, r1 * r2);
  }
#endif
}
diffuseColor.rgb = lAlb;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#ifdef LOOK_HIGH
reflectedLight.directDiffuse *= lookCloudShade(vLookW, uTime);
#endif
if (lWet > 0.0) {
  vec3 lV = normalize(vViewPosition);
  vec3 lR = (vec4(reflect(-lV, normal), 0.0) * viewMatrix).xyz;
  float lF = 0.02 + 0.98 * pow(1.0 - clamp(dot(normal, lV), 0.0, 1.0), 5.0);
  totalEmissiveRadiance += lookSky(lR) * lF * 0.5 * lWet;
}`);
  };
  m.customProgramCacheKey = () => `look-ground-${high ? 'high' : 'low'}`;
  return m;
}

export function dressGround(ctx) {
  const terrain = ctx.scene.getObjectByName('terrain');
  if (terrain) {
    smoothTerrain(terrain.geometry);
    const old = terrain.material;
    terrain.material = groundMaterial(ctx);
    old.dispose?.();
  }
  // the stones are dressed here too (look/index.js calls dressSea and dressGround only)
  try { dressRocks(ctx); } catch (e) { console.warn('look: rocks failed, left as they were', e); }
  return terrain || null;
}
