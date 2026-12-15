// The shore map: the island's height field baked once into a one-byte texture, so the water
// can read the depth of the sea bed under each of its pixels without a depth pre-pass.
// One texel per metre over terrainExtent() plus a margin; value (h + 4) / 6, so -4 m (open
// sea floor) is 0 and +2 m and above is 1, in 2.4 cm steps. Read-only use of heightAt.
// Plan: docs/features/look.md, package 2.
import { DataTexture, RedFormat, UnsignedByteType, LinearFilter, ClampToEdgeWrapping } from 'three';
import { heightAt, DYN_NONE } from '../world/layout.js';
import { terrainExtent } from '../world/scenery.js';

export const SHORE_LO = -4;     // metres: value 0
export const SHORE_SPAN = 6;    // metres from value 0 to value 1
export const SHORE_MARGIN = 8;  // metres of open sea round terrainExtent()

// The byte stored for a height (exported for the test).
export const shoreByte = (h) => Math.round(Math.min(Math.max((h - SHORE_LO) / SHORE_SPAN, 0), 1) * 255);

// Bake. `step` is metres per texel (1 by default; 0.5 if the foam line ever looks blocky).
// Returns { texture, data, width, height, x0, z0, step, rect } where texel (i, j) holds the height
// at (x0 + i * step, z0 + j * step) and `rect` = [x0, z0, 1 / (width * step), 1 / (height * step)]
// maps a world (x, z) to the texture's uv in the shader as uv = ((xz - rect.xy) + 0.5 * step) * rect.zw.
export function bakeShoreMap(step = 1) {
  const e = terrainExtent();
  const x0 = e.x0 - SHORE_MARGIN, z0 = e.z0 - SHORE_MARGIN;
  const width = Math.ceil((e.x1 - e.x0 + 2 * SHORE_MARGIN) / step) + 1;
  const height = Math.ceil((e.z1 - e.z0 + 2 * SHORE_MARGIN) / step) + 1;
  const data = new Uint8Array(width * height);
  // Outside terrainExtent() no ground is drawn (only the sea-bed plane at the sea floor), so the
  // map says sea floor there too: the water must not paint shallows over a bed that is not drawn.
  for (let j = 0; j < height; j++) {
    const z = z0 + j * step;
    const zIn = z >= e.z0 && z <= e.z1;
    for (let i = 0; i < width; i++) {
      const x = x0 + i * step;
      data[j * width + i] = zIn && x >= e.x0 && x <= e.x1 ? shoreByte(heightAt(x, z, DYN_NONE)) : 0;
    }
  }
  const texture = new DataTexture(data, width, height, RedFormat, UnsignedByteType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.flipY = false;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  const rect = [x0, z0, 1 / (width * step), 1 / (height * step)];
  return { texture, data, width, height, x0, z0, step, rect };
}

// The height the map gives at world (x, z), bilinear as the GPU reads it (for tests and tools).
export function sampleShoreMap(map, x, z) {
  const fx = Math.min(Math.max((x - map.x0) / map.step, 0), map.width - 1);
  const fz = Math.min(Math.max((z - map.z0) / map.step, 0), map.height - 1);
  const i = Math.min(Math.floor(fx), map.width - 2), j = Math.min(Math.floor(fz), map.height - 2);
  const u = fx - i, v = fz - j;
  const at = (a, b) => map.data[b * map.width + a] / 255;
  const s = (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  return SHORE_LO + s * SHORE_SPAN;
}

// GLSL to read it: `uniform sampler2D uShore; uniform vec4 uShoreRect; uniform float uShoreStep;`
// lookShoreH(xz) is the sea bed's height in metres at world (x, z).
export const SHORE_GLSL = /* glsl */`
uniform sampler2D uShore;
uniform vec4 uShoreRect;
uniform float uShoreStep;
float lookShoreH(vec2 xz) {
  vec2 uv = (xz - uShoreRect.xy + 0.5 * uShoreStep) * uShoreRect.zw;
  return ${SHORE_LO.toFixed(1)} + ${SHORE_SPAN.toFixed(1)} * texture2D(uShore, uv).r;
}
`;
