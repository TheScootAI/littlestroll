// The Look: one switch for the whole graphics upgrade, the quality tier, and the few facts every
// part of it must agree on (sun direction, sky and haze colours, time, wind, the cloud field and
// the shoreline's swash). Pure: no three.js, no DOM at import. Plan: docs/features/look.md.
//
// FROZEN API. The parallel packages import from here and nobody changes an export's name or
// meaning. Only the sky-and-air package may retune the numbers in SKY, CLOUD and SWASH.

const search = typeof location !== 'undefined' ? location.search : '';
const env = typeof process !== 'undefined' && process.env ? process.env : {};
const coarse = () => {
  try { return typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches; } catch { return false; }
};

// ?look=0 is the off switch for that load: the old look, nothing of the new one built or fetched.
// In Node (tests) there is no address bar: off unless LOOK=1, so the existing tests see the old scene.
export function readLook(query, nodeEnv = null) {
  if (nodeEnv) return nodeEnv.LOOK === '1';
  return new URLSearchParams(query).get('look') !== '0';
}

// 'low' for phones and tablets (a finger is the main pointer: the same rule as ui/touch.js touchFirst),
// 'high' otherwise. ?q=low or ?q=high pins it (and switches the frame governor off).
export function readTier(query, isCoarse = false) {
  const q = new URLSearchParams(query).get('q');
  if (q === 'low' || q === 'high') return q;
  return isCoarse ? 'low' : 'high';
}

export const LOOK = readLook(search, typeof location === 'undefined' ? env : null);
export const TIER = readTier(search, coarse());
export const TIER_PINNED = /[?&]q=(low|high)(&|$)/.test(search);

// ------------------------------------------------------------------ colour helpers

// 0xrrggbb (sRGB) -> [r, g, b] in the linear working space, as three's Color does.
export function lin(hex) {
  const f = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
}
// The same colour as a GLSL literal.
export const glslVec3 = (hex) => `vec3(${lin(hex).map((c) => c.toFixed(5)).join(', ')})`;

// ------------------------------------------------------------------ shared facts

// The direction TO the sun (unit). terrain.js keeps the sun at SUN_OFFSET [28, 55, 38] from the
// walker; tests/look.test.js checks the two agree. The Look does not move the sun.
const SUN_OFFSET = [28, 55, 38];
const sunLen = Math.hypot(...SUN_OFFSET);
export const SUN_DIR = SUN_OFFSET.map((c) => c / sunLen);

// Sky and air (sRGB hex). `haze` is also scene.fog.color and scene.background with the Look on.
export const SKY = {
  zenith: 0x4f93d6,     // overhead
  mid: 0x9ccbe8,        // a quarter of the way up
  haze: 0xcbdde8,       // the horizon away from the sun: pale, cool
  hazeSun: 0xf7e6c8,    // the horizon under the sun: the old cream sky lives on here
  sun: 0xffe2b0,        // sunlight; also the glow round the sun
  cloud: 0xfff6e8,      // a cloud's lit side
  cloudShade: 0xb9c6d8, // its underside
};

// The cloud field: a sheet of noise at CLOUD.height metres, drifting with the wind. The sky draws
// it, the ground and the sea take its shadow, from the same function, so shadows sit under clouds.
export const CLOUD = { height: 140, scale: 1 / 95, drift: 2.2, lo: 0.50, hi: 0.74, shadow: 0.14 };

// The swash: the sea's edge breathes down the sand and back. The water plane cannot rise above
// WATER_Y, so the waterline only retreats: its height is between -2 * amp and 0 (metres from WATER_Y),
// out of step from place to place along the shore. The water hides itself where the ground is above
// lookSwash(xz, t); the ground is wet up to a little above it. Both read the one function, so the
// foam always sits at the edge of the wet sand.
export const SWASH = { amp: 0.05, rate: 0.7, along: 0.06 };

// Uniform objects shared by reference: put U.time itself (not a copy) in a material's uniforms.
// look/index.js advances time once a frame; nothing else writes to these.
export const U = {
  time: { value: 0 },                              // seconds since the Look started
  wind: { value: [0.866, 0.5] },                    // unit direction the wind blows TO, (x, z)
  gust: { value: 0.6 },                            // 0..1 strength for sway
  sunDir: { value: SUN_DIR.slice() },              // vec3, unit, toward the sun
};

// GLSL every custom shader of the Look shares. Paste it in before main(). It guards itself, so a
// shader that gets it twice (its own copy and the one in the fog chunk) still compiles:
//   float lookHash(vec2), lookNoise(vec2) 0..1, lookFbm(vec2) 0..~0.94
//   vec3  lookHaze(vec3 dir)             horizon colour toward `dir` (the fog's colour that way)
//   vec3  lookSky(vec3 dir)              clear-sky colour (no clouds, no disc); dir.y <= 0 gives the haze
//   float lookCloud(vec2 xz, float t)    cloud cover 0..1 over world (x, z) on the cloud sheet
//   float lookCloudShade(vec3 world, float t)   multiplier for direct sunlight at a world point
//   float lookSwash(vec2 xz, float t)    waterline height at world (x, z), metres from WATER_Y (<= 0)
// It declares no uniforms: pass the time in (bind U.time as `uniform float uTime`).
export const LOOK_GLSL = /* glsl */`
#ifndef LOOK_GLSL_ONCE
#define LOOK_GLSL_ONCE
const vec3 LOOK_SUN_DIR = vec3(${SUN_DIR.map((c) => c.toFixed(5)).join(', ')});
const vec2 LOOK_WIND = vec2(${U.wind.value.map((c) => c.toFixed(5)).join(', ')});
const vec3 LOOK_ZENITH = ${glslVec3(SKY.zenith)};
const vec3 LOOK_MID = ${glslVec3(SKY.mid)};
const vec3 LOOK_HAZE = ${glslVec3(SKY.haze)};
const vec3 LOOK_HAZE_SUN = ${glslVec3(SKY.hazeSun)};
const vec3 LOOK_SUN_COL = ${glslVec3(SKY.sun)};
float lookHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float lookNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lookHash(i), lookHash(i + vec2(1.0, 0.0)), f.x),
             mix(lookHash(i + vec2(0.0, 1.0)), lookHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float lookFbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * lookNoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return s;
}
vec3 lookHaze(vec3 dir) {
  vec2 h = dir.xz / max(length(dir.xz), 1e-4);
  float s = max(dot(h, normalize(LOOK_SUN_DIR.xz)), 0.0);
  return mix(LOOK_HAZE, LOOK_HAZE_SUN, s * s * (0.35 + 0.65 * s));
}
vec3 lookSky(vec3 dir) {
  float y = max(dir.y, 0.0);
  vec3 c = mix(lookHaze(dir), LOOK_MID, smoothstep(0.0, 0.20, y));
  c = mix(c, LOOK_ZENITH, smoothstep(0.16, 0.95, y));
  float g = max(dot(normalize(vec3(dir.x, y, dir.z)), LOOK_SUN_DIR), 0.0);
  return c + LOOK_SUN_COL * (0.10 * pow(g, 6.0) + 0.35 * pow(g, 48.0));
}
float lookCloud(vec2 xz, float t) {
  float d = lookFbm((xz + LOOK_WIND * (t * ${CLOUD.drift.toFixed(2)})) * ${CLOUD.scale.toFixed(6)});
  return smoothstep(${CLOUD.lo.toFixed(3)}, ${CLOUD.hi.toFixed(3)}, d);
}
float lookCloudShade(vec3 world, float t) {
  vec2 xz = world.xz + LOOK_SUN_DIR.xz * ((${CLOUD.height.toFixed(1)} - world.y) / LOOK_SUN_DIR.y);
  return 1.0 - ${CLOUD.shadow.toFixed(3)} * lookCloud(xz, t);
}
float lookSwash(vec2 xz, float t) {
  float a = ${SWASH.amp.toFixed(3)};
  return a * sin(t * ${SWASH.rate.toFixed(3)} + 6.2832 * lookNoise(xz * ${SWASH.along.toFixed(3)})) - a;
}
#endif
`;
