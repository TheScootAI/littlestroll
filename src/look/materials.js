// Materials for walkers, clothes and puzzle props: the one place their Look is added.
// Plan: docs/features/look.md, package 4. With the Look off (?look=0, and in Node) both functions
// hand back the material exactly as they got it: no onBeforeCompile, no cache key, no colour change.
//
// prop(material, kind): returns the SAME material, dressed when the Look is on, untouched when it
// is off. kind: 'stone' | 'wood' | 'cloth' | 'metal' | 'skin' (a walker's body) | 'plain'.
// Only MeshLambertMaterial is dressed (a basic material takes no light, so there is nothing to add).
//   - sky light at grazing angles on faces turned up (a cool rim, scaled by the material's own
//     brightness so dark things stay dark; no outline),
//   - a warm bounce from the sand on faces turned down,
//   - a knee: no albedo brighter than 0.8 (so a lit white never passes luminance 1.0 and blooms),
//   - stone: a faint speckle; skin: a soft belly gradient (darker low on the body).
//
// glow(material, strength): an emitter (flame, beam, lit glyph). With the Look on and the post chain
// running, its bright parts are multiplied by `strength` so they pass luminance 1.0 and the bloom
// finds them; its dim parts (an unlit pip, the faint edge of a halo) are left as they are, so
// lit/unlit still reads the same. On the low tier (no bloom) it adds no gain. Either way the
// material is no longer tone mapped, as most of the game's glows already were.
import { glslVec3, LOOK, TIER, SKY, LOOK_GLSL } from '../world/look.js';

// The kinds' sky-rim strengths (docs/features/look.md, package 4).
export const RIM = { skin: 0.5, metal: 0.40, cloth: 0.25, stone: 0.20, wood: 0.15, plain: 0.15 };

// Shared by every glow() material: 1 while the post chain (and its bloom) draws the frame, 0 when
// the picture goes straight to the canvas (low tier, or the frame governor fell back to it), where
// a colour above 1.0 would only clip to white. frame.js writes it.
export const GLOW_GAIN = { value: TIER === 'high' ? 1 : 0 };

// The colours of the game's props, by what they are made of. A colour not listed is 'plain'.
const KINDS = {
  stone: [0xb9b0bf, 0x9d93a8, 0xb5ada4, 0x8f8880, 0x4a4540, 0x9a948c, 0x7d776f, 0xb9b0a4, 0x857b91,
    0x8a847c, 0x6f6a63, 0xc9bfae, 0xa69b8a, 0x8f98a0, 0x3a312e],
  wood: [0xa9774c, 0x7d5638, 0x6f4d33, 0x93673f, 0x5b4636, 0xd8b98a, 0xb48a58, 0x5f4430, 0xa27c4d, 0x9c7249, 0x8f6240],
  cloth: [0xd8c48f, 0xc9b48a, 0xd9ceb0],
  metal: [0xd9a441, 0xb5874a, 0x4a4350, 0x3d3f46, 0x4a4a52],
};
const BY_HEX = new Map();
for (const [kind, list] of Object.entries(KINDS)) for (const hex of list) BY_HEX.set(hex, kind);
// What a prop colour is made of: 'stone', 'wood', 'cloth', 'metal' or 'plain'.
export const kindOf = (hex) => BY_HEX.get(hex) ?? 'plain';

const LUMA = 'vec3(0.2126, 0.7152, 0.0722)';
const MID = glslVec3(SKY.mid);
const BOUNCE = glslVec3(0xe6cf9f);

function propShader(shader, kind) {
  const k = (RIM[kind] ?? RIM.plain).toFixed(3);
  const local = kind === 'stone' || kind === 'skin';
  if (local) {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLookLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLookLocal = transformed;');
  }
  let albedo = `
  {
    float lkA = dot(diffuseColor.rgb, ${LUMA});
    if (lkA > 0.8) diffuseColor.rgb *= 0.8 / lkA;   // the knee: lit white stays under 1.0
  }`;
  if (kind === 'stone') {
    albedo += `
  diffuseColor.rgb *= 0.94 + 0.12 * (0.5 * lookNoise(vLookLocal.xy * 6.0 + 7.1) + 0.5 * lookNoise(vLookLocal.zy * 6.0 - 3.7));`;
  } else if (kind === 'skin') {
    // the pebble's own y runs -0.42..0.42 about its centre 0.66 m up: darker toward the belly and legs
    albedo += `
  diffuseColor.rgb *= mix(0.82, 1.0, smoothstep(-0.33, 0.22, vLookLocal.y));`;
  }
  const light = `
  #include <aomap_fragment>
  {
    vec3 lkN = normalize(normal);
    vec3 lkV = normalize(vViewPosition);
    vec3 lkW = inverseTransformDirection(lkN, viewMatrix);
    float lkL = dot(diffuseColor.rgb, ${LUMA});
    float lkRim = pow(1.0 - saturate(dot(lkN, lkV)), 2.5) * saturate(0.6 + 0.5 * lkW.y);
    reflectedLight.indirectDiffuse += ${MID} * lkRim * ${k} * mix(0.4, 1.0, lkL);
    reflectedLight.indirectDiffuse += ${BOUNCE} * saturate(-lkW.y) * 0.12 * diffuseColor.rgb;
  }`;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${local ? 'varying vec3 vLookLocal;\n' : ''}${kind === 'stone' ? LOOK_GLSL : ''}`)
    .replace('#include <color_fragment>', `#include <color_fragment>${albedo}`)
    .replace('#include <aomap_fragment>', light);
}

export function prop(material, kind = 'plain') {
  if (!LOOK || !material?.isMeshLambertMaterial) return material;
  if (!(kind in RIM)) kind = 'plain';
  material.onBeforeCompile = (shader) => propShader(shader, kind);
  material.customProgramCacheKey = () => `look-prop-${kind}`;
  material.userData.lookKind = kind;
  return material;
}

export function glow(material, strength = 2.5) {
  if (!LOOK || !material) return material;
  material.toneMapped = false;
  const s = Math.max(1, strength);
  if (TIER !== 'high' || s === 1) {   // 1: an emitter that should not bloom (a soft halo or column is its own glow)
    if (material.userData.lookGlow) { delete material.onBeforeCompile; delete material.customProgramCacheKey; delete material.userData.lookGlow; }
    return material;
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLookGlow = GLOW_GAIN;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLookGlow;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
  {
    // bright parts pass 1.0 (and bloom); dim parts (an unlit pip, a halo's faint edge) stay as they are
    float lkG = smoothstep(0.25, 0.7, dot(gl_FragColor.rgb, ${LUMA}));
    gl_FragColor.rgb *= 1.0 + ${(s - 1).toFixed(3)} * uLookGlow * lkG;
  }`);
  };
  material.customProgramCacheKey = () => `look-glow-${s.toFixed(2)}`;
  material.userData.lookGlow = s;
  return material;
}

