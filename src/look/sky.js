// The sky dome (package 1 of the Look, docs/features/look.md): blue overhead falling to the pale
// horizon of lookSky, soft drifting clouds on the cloud sheet (the same lookCloud the ground and sea
// take their cloud shadows from), and the sun's disc. One draw call, no texture, no render target.
// It is drawn after the other opaque things (renderOrder) at the far plane, so only sky pixels are shaded.
import { IcosahedronGeometry, Mesh, ShaderMaterial, BackSide } from 'three';
import { LOOK_GLSL, CLOUD, SKY, U, glslVec3 } from '../world/look.js';

const vertexShader = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  // rotation only: the dome sits round the camera at infinity, depth 1 (the far plane)
  gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
}
`;

// `high`: clouds lit from the sun's side (one more fbm); low: flat-lit clouds.
const fragmentShader = (high) => /* glsl */`
uniform float uTime;
varying vec3 vDir;
${LOOK_GLSL}
const vec3 SKY_CLOUD = ${glslVec3(SKY.cloud)};
const vec3 SKY_CLOUD_SHADE = ${glslVec3(SKY.cloudShade)};
void main() {
  vec3 dir = normalize(vDir);
  vec3 col = lookSky(dir);
  float k = 0.0;
  if (dir.y > 0.015) {
    float reach = (${CLOUD.height.toFixed(1)} - cameraPosition.y) / dir.y;
    vec2 xz = cameraPosition.xz + dir.xz * reach;
    k = smoothstep(0.12, 0.55, lookCloud(xz, uTime));
    // far clouds are many noise cells to a pixel: let them thin out rather than crawl
    k *= 1.0 - 0.6 * smoothstep(1400.0, 4000.0, reach);
    ${high
      ? `vec3 lit = mix(SKY_CLOUD, SKY_CLOUD_SHADE, 0.8 * lookCloud(xz + LOOK_SUN_DIR.xz * 25.0, uTime));`
      : `vec3 lit = mix(SKY_CLOUD, SKY_CLOUD_SHADE, 0.25);`}
    // clouds near the horizon sink into the haze
    lit = mix(lookHaze(dir), lit, smoothstep(0.02, 0.30, dir.y));
    k *= smoothstep(0.02, 0.16, dir.y);
    col = mix(col, lit, k);
  }
  float s = dot(dir, LOOK_SUN_DIR);
  col += LOOK_SUN_COL * 12.0 * smoothstep(0.99955, 0.9998, s) * (1.0 - k);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // one 8-bit step of interleaved gradient noise, so the long gradient does not band
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  gl_FragColor.rgb += (ign - 0.5) / 255.0;
}
`;

export function makeSky(tier = 'high') {
  const material = new ShaderMaterial({
    name: 'look-sky',
    uniforms: { uTime: U.time },
    vertexShader,
    fragmentShader: fragmentShader(tier !== 'low'),
    side: BackSide,
    depthWrite: false,
    fog: false,
  });
  const sky = new Mesh(new IcosahedronGeometry(1, 3), material);
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.renderOrder = 1000;
  sky.matrixAutoUpdate = false;
  return sky;
}
