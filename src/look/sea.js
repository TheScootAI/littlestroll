// The sea: the water's surface, its foam, shallows and glints, and the sea bed.
// Keeps the `water` mesh (geometry, name, position, renderOrder, transparency, DoubleSide) and
// swaps its material for one shader: depth from the baked shore map, the waterline breathing by
// lookSwash, sky reflection by angle, a glitter path toward the sun and foam on every edge.
// Plan: docs/features/look.md, package 2.
import { ShaderMaterial, UniformsLib, UniformsUtils, DoubleSide, Color } from 'three';
import { LOOK_GLSL, SKY, CLOUD, glslVec3 } from '../world/look.js';
import { bakeShoreMap, SHORE_GLSL } from './shoremap.js';

const SHALLOW = 0x8fe0cf, DEEP = 0x1f7f93, FOAM = 0xfbf7ec, SEABED = 0x2f7f86;

const vertexShader = /* glsl */`
varying vec3 vWorld;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const fragmentShader = /* glsl */`
uniform float uTime;
varying vec3 vWorld;
#include <common>
#include <fog_pars_fragment>
${LOOK_GLSL}
${SHORE_GLSL}

// value noise on lookHash's lattice with its gradient: (n, dn/dx, dn/dy). Quintic fade, so the
// gradient is smooth across cells (no square creases in the glints).
vec3 seaNoiseD(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float a = lookHash(i), b = lookHash(i + vec2(1.0, 0.0)), c = lookHash(i + vec2(0.0, 1.0)), d = lookHash(i + vec2(1.0, 1.0));
  float k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y,
              du.x * ((b - a) + k * u.y),
              du.y * ((c - a) + k * u.x));
}

void main() {
  vec2 xz = vWorld.xz;
  float t = uTime;
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 1e-4);

  // ---- the sea bed under this pixel, and the breathing waterline
  float h = lookShoreH(xz);
  float w = lookSwash(xz, t);
  float below = w - h;                       // metres of water at this moment (< 0: drawn back off the sand)
  if (below <= 0.0) discard;
  float d = max(-h, 0.0);                    // depth below the still surface
  // horizontal distance to the waterline, from the slope of the bed (two more texture reads)
  float hx = lookShoreH(xz + vec2(uShoreStep, 0.0)), hz = lookShoreH(xz + vec2(0.0, uShoreStep));
  float slope = length(vec2(hx - h, hz - h)) / uShoreStep;
  float reach = below / max(slope, 0.06);

  // ---- the surface's normal: scrolling noise, faded with distance and where it would alias
  vec2 wind = LOOK_WIND, across = vec2(-LOOK_WIND.y, LOOK_WIND.x);
  vec2 pA = mat2(0.94, -0.34, 0.34, 0.94) * (xz - wind * 0.5 * t) * 0.35;
  vec3 nA = seaNoiseD(pA);
  float aaA = 1.0 - smoothstep(0.25, 0.7, length(fwidth(pA)));
  vec2 g = nA.yz * aaA;
#ifdef LOOK_HIGH
  vec2 pB = mat2(0.8, 0.6, -0.6, 0.8) * (xz - across * 0.3 * t) * 1.1;
  vec3 nB = seaNoiseD(pB);
  float aaB = 1.0 - smoothstep(0.25, 0.7, length(fwidth(pB)));
  g += 0.6 * mat2(0.8, -0.6, 0.6, 0.8) * nB.yz * aaB;
#endif
  float strength = 0.10 / (1.0 + dist / 40.0);
  vec3 N = normalize(vec3(-g.x * strength, 1.0, -g.y * strength));
  if (!gl_FrontFacing) N = -N;

  // ---- reflection of the sky by angle
  float NV = clamp(dot(N, V), 0.0, 1.0);
  float F = 0.02 + 0.98 * pow(1.0 - NV, 5.0);
  vec3 R = reflect(-V, N);
  vec3 refl = lookSky(R);
  float shade = 1.0;
#ifdef LOOK_HIGH
  if (R.y > 0.015) {
    vec2 cxz = vWorld.xz + R.xz * (${CLOUD.height.toFixed(1)} - vWorld.y) / R.y;
    float k = smoothstep(0.12, 0.55, lookCloud(cxz, t));
    refl = mix(refl, ${glslVec3(SKY.cloud)}, k * smoothstep(0.02, 0.16, R.y) * 0.85);
  }
  shade = lookCloudShade(vWorld, t);
#endif

  // ---- the water's body: pale turquoise over sand, deep teal a few metres out
  float deep = 1.0 - exp(-d / 1.6);
  vec3 body = mix(${glslVec3(SHALLOW)}, ${glslVec3(DEEP)}, deep) * shade;
  float alpha = mix(0.35, 0.88, 1.0 - exp(-d / 0.9));

  // ---- glitter toward the sun: the same ripples, steeper, so the sun's image breaks into a path
  // of sparks; the ripples fade where they would alias, so far off it settles to one steady streak
  vec2 gg = nA.yz * aaA;
#ifdef LOOK_HIGH
  gg = 0.5 * gg + 1.1 * mat2(0.8, -0.6, 0.6, 0.8) * nB.yz * aaB;
#endif
  vec3 Ng = normalize(vec3(-gg.x * 0.30, 1.0, -gg.y * 0.30) * vec3(1.0 / (1.0 + dist / 90.0), 1.0, 1.0 / (1.0 + dist / 90.0)));
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 Rg = reflect(-V, Ng);
  float sparkle = smoothstep(0.25, 0.75, nA.x);
#ifdef LOOK_HIGH
  sparkle *= 0.4 + 0.9 * nB.x;
#endif
  sparkle = mix(sparkle, 0.5, smoothstep(30.0, 90.0, dist));
  float glint = 6.0 * pow(max(dot(Rg, LOOK_SUN_DIR), 0.0), 220.0) * shade * sparkle;

  // ---- foam: a band along the waterline, and a thinner line running in to the shore
  float fn = lookNoise(xz * 1.7 + vec2(t * 0.15, -t * 0.11));
  float edge = 1.0 - smoothstep(0.15, 0.75, reach + 0.45 * (fn - 0.5));
  edge *= 1.0 - smoothstep(0.12, 0.3, below);
  float run = smoothstep(0.82, 0.98, sin(d * 14.0 + t * 1.4)) * smoothstep(0.5, 0.8, fn);
  run *= smoothstep(0.12, 0.3, d) * (1.0 - smoothstep(0.45, 0.9, d)) * smoothstep(0.05, 0.25, reach);
  float foam = clamp(max(edge, 0.55 * run), 0.0, 1.0);
  foam *= 1.0 - smoothstep(60.0, 140.0, dist) * 0.6;

  // ---- put together (straight alpha): body seen through, sky reflected on top, foam over all
  float a = F + (1.0 - F) * alpha;
  vec3 col = (refl * F + body * alpha * (1.0 - F)) / max(a, 1e-3);
  col += glint / max(a, 0.35);
  col = mix(col, ${glslVec3(FOAM)} * mix(0.86, 1.0, shade), foam);
  a = max(a, foam * 0.95);
  a *= smoothstep(0.0, 0.012, below);       // a soft lip where the water leaves the sand

  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

// The material, built without touching WebGL (Node tests call this).
export function seaMaterial(ctx, shore) {
  const uniforms = UniformsUtils.merge([UniformsLib.fog, {
    uTime: { value: 0 },
    uShore: { value: null },
    uShoreRect: { value: [0, 0, 1, 1] },
    uShoreStep: { value: 1 },
  }]);
  uniforms.uTime = ctx.U.time;               // shared by reference, after the merge (which clones)
  uniforms.uShore = { value: shore.texture };
  uniforms.uShoreRect = { value: shore.rect.slice() };
  uniforms.uShoreStep = { value: shore.step };
  const m = new ShaderMaterial({
    name: 'look-sea',
    uniforms, vertexShader, fragmentShader,
    defines: ctx.tier === 'high' ? { LOOK_HIGH: '' } : {},
    transparent: true, depthWrite: false, side: DoubleSide, fog: true,
  });
  return m;
}

export function dressSea(ctx) {
  const water = ctx.scene.getObjectByName('water');
  const seabed = ctx.scene.getObjectByName('seabed');
  if (seabed) seabed.material.color = new Color(SEABED);
  if (!water) return null;
  const shore = bakeShoreMap(1);
  const old = water.material;
  water.material = seaMaterial(ctx, shore);
  old.dispose?.();
  return { water, shore };
}
