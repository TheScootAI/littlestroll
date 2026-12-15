// Sky, air and light (package 1 of the Look, docs/features/look.md section 4).
//  - light: a warmer, stronger sun and a sky light that is blue above and sand below, so shade is cool
//  - haze: three's four fog chunks, replaced once, so every material that fogs now hazes by true
//    distance toward the sky's own horizon colour in that direction (plus a thin sea haze low down)
//  - the sky dome (sky.js) with clouds and the sun's disc
// The Fog object stays, with its near/far: game.js tweens those during the ending.
// Sun direction, shadow box, map size and bias are not touched.
import { Color, ShaderChunk } from 'three';
import { SKY, LOOK_GLSL } from '../world/look.js';
import { makeSky } from './sky.js';

export const LIGHT = {
  sun: { color: SKY.sun, intensity: 3.0 },
  hemi: { sky: 0xc2d8f2, ground: 0xcdb891, intensity: 2.0 },
};

// The fog chunks as the Look has them. Exported for the test. FOG_EXP2 is kept as three has it.
export const FOG_CHUNKS = {
  fog_pars_vertex: /* glsl */`
#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vLookRay;
#endif
`,
  fog_vertex: /* glsl */`
#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	vLookRay = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;
#endif
`,
  fog_pars_fragment: /* glsl */`
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vLookRay;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
${LOOK_GLSL}
#endif
`,
  fog_fragment: /* glsl */`
#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
	#else
		float lookDist = length( vLookRay );
		vec3 lookDir = vLookRay / max( lookDist, 1e-4 );
		float fogFactor = smoothstep( fogNear, fogFar, lookDist );
		float lookLow = exp( - max( cameraPosition.y + vLookRay.y, 0.0 ) / 7.0 );
		fogFactor = 1.0 - ( 1.0 - fogFactor ) * ( 1.0 - 0.30 * lookLow * ( 1.0 - exp( - lookDist / ( fogFar * 0.6 ) ) ) );
		// fog runs after tone mapping and the output conversion: put the haze through both, as the sky is
		vec3 lookFog = lookHaze( lookDir );
		#if defined( TONE_MAPPING )
			lookFog = toneMapping( lookFog );
		#endif
		lookFog = linearToOutputTexel( vec4( lookFog, 1.0 ) ).rgb;
		gl_FragColor.rgb = mix( gl_FragColor.rgb, lookFog, fogFactor );
	#endif
#endif
`,
};

export function dressAir(ctx) {
  const { scene, tier } = ctx;

  const sun = scene.getObjectByName('sun');
  if (sun) {
    sun.color.set(LIGHT.sun.color);
    sun.intensity = LIGHT.sun.intensity;
  }
  const hemi = scene.getObjectByName('hemi');
  if (hemi) {
    hemi.color.set(LIGHT.hemi.sky);
    hemi.groundColor.set(LIGHT.hemi.ground);
    hemi.intensity = LIGHT.hemi.intensity;
  }

  scene.background = new Color(SKY.haze);
  if (scene.fog) scene.fog.color.set(SKY.haze);
  Object.assign(ShaderChunk, FOG_CHUNKS);

  const sky = makeSky(tier);
  scene.add(sky);
  return { sky };
}
