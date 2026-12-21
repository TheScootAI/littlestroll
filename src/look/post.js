// The high tier's post chain (docs/features/look.md, package 4, "frame.js"):
//   1. the scene, once, into one MSAA half-float target with a depth texture (linear light, not
//      tone mapped: three skips tone mapping and the sRGB step when drawing into a target); its
//      size and sample count are capped, see TARGET;
//   2. bloom of what is brighter than luminance 1.0 (only emitters: the sun, sea glints, glow()),
//      on three's UnrealBloomPass mip chain, which starts at half size;
//   3. one full-screen "finish" straight onto the canvas: contact shade from the depth, the bloom
//      added, a light grade, a vignette, then Neutral tone mapping, sRGB and a one-step dither.
// No second render of the scene. The canvas is drawn last, by the finish, so canvas.toDataURL()
// straight after render() reads the finished frame.
import {
  WebGLRenderTarget, HalfFloatType, DepthTexture, UnsignedIntType, ShaderMaterial, Vector2,
  NoBlending, LinearFilter, NearestFilter,
} from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export const BLOOM = { strength: 0.35, radius: 0.4, threshold: 1.0 };
export const GRADE = { saturation: 1.05, contrast: 1.04, pivot: 0.18, vignette: 0.18 };
export const CONTACT = { radius: 0.45, minPx: 2, maxPx: 24, reject: 0.6, strength: 1.0, near: 14, far: 30 };

// UnrealBloomPass without its last step: it leaves the bloom in renderTargetsHorizontal[0] instead
// of adding it back onto the (multisampled, full size) scene target; the finish adds it, for free.
// Its bright pass is changed too: only the part of a pixel ABOVE luminance 1.0 blooms (three's passes
// the whole pixel once it crosses the threshold, which floods a big bright shape's surroundings).
class LookBloom extends UnrealBloomPass {
  constructor(...args) {
    super(...args);
    const m = this.materialHighPassFilter;
    m.fragmentShader = /* glsl */`
      uniform sampler2D tDiffuse;
      uniform float luminosityThreshold;
      varying vec2 vUv;
      void main() {
        // clamped to the half-float range, as three r188's own high pass does: one NaN, infinite or
        // negative pixel would otherwise be smeared by the blur mips into a dark or white blot
        vec3 c = clamp(texture2D(tDiffuse, vUv).rgb, 0.0, 65504.0);
        float v = dot(c, vec3(0.2126, 0.7152, 0.0722));
        gl_FragColor = vec4(c * (max(v - luminosityThreshold, 0.0) / max(v, 1e-4)), 1.0);
      }`;
    m.needsUpdate = true;
  }

  bloom(renderer, input) {
    const oldTarget = renderer.getRenderTarget();
    renderer.getClearColor(this._oldClearColor);
    this._oldClearAlpha = renderer.getClearAlpha();
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setClearColor(this.clearColor, 0);

    this.highPassUniforms.tDiffuse.value = input;
    this.highPassUniforms.luminosityThreshold.value = this.threshold;
    this._fsQuad.material = this.materialHighPassFilter;
    renderer.setRenderTarget(this.renderTargetBright);
    renderer.clear();
    this._fsQuad.render(renderer);

    let inputTarget = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const m = this.separableBlurMaterials[i];
      this._fsQuad.material = m;
      m.uniforms.colorTexture.value = inputTarget.texture;
      m.uniforms.direction.value = UnrealBloomPass.BlurDirectionX;
      renderer.setRenderTarget(this.renderTargetsHorizontal[i]);
      renderer.clear();
      this._fsQuad.render(renderer);
      m.uniforms.colorTexture.value = this.renderTargetsHorizontal[i].texture;
      m.uniforms.direction.value = UnrealBloomPass.BlurDirectionY;
      renderer.setRenderTarget(this.renderTargetsVertical[i]);
      renderer.clear();
      this._fsQuad.render(renderer);
      inputTarget = this.renderTargetsVertical[i];
    }

    this._fsQuad.material = this.compositeMaterial;
    this.compositeMaterial.uniforms.bloomStrength.value = this.strength;
    this.compositeMaterial.uniforms.bloomRadius.value = this.radius;
    this.compositeMaterial.uniforms.bloomTintColors.value = this.bloomTintColors;
    renderer.setRenderTarget(this.renderTargetsHorizontal[0]);
    renderer.clear();
    this._fsQuad.render(renderer);

    renderer.setClearColor(this._oldClearColor, this._oldClearAlpha);
    renderer.autoClear = oldAutoClear;
    renderer.setRenderTarget(oldTarget);
    return this.renderTargetsHorizontal[0].texture;
  }
}

const FINISH_VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FINISH_FRAG = /* glsl */`
#include <packing>
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform sampler2D tBloom;
uniform vec2 uRes;          // the scene target, pixels
uniform float uNear, uFar;  // the camera's
uniform float uProjY;       // projectionMatrix[1][1]
uniform float uContact;     // 0: no contact shade (the governor dropped it)
uniform float uOrtho;
varying vec2 vUv;

float lookDist(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  return uOrtho > 0.5 ? -orthographicDepthToViewZ(d, uNear, uFar) : -perspectiveDepthToViewZ(d, uNear, uFar);
}
// interleaved gradient noise: a different turn of the taps per pixel, and the final dither
float lookIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

// Khronos PBR Neutral (three's NeutralToneMapping, exposure 1) without its highlight desaturation:
// below ~0.76 identical; above, glows roll off but stay orange instead of turning salmon-white
vec3 lookNeutral(vec3 color) {
  const float StartCompression = 0.8 - 0.04;
  const float Desaturation = 0.0;   // three's is 0.15: kept at 0 so a bright flame keeps its hue
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < StartCompression) return color;
  float d = 1.0 - StartCompression;
  float newPeak = 1.0 - d * d / (peak + d - StartCompression);
  color *= newPeak / peak;
  float g = 1.0 - 1.0 / (Desaturation * (peak - newPeak) + 1.0);
  return mix(color, vec3(newPeak), g);
}
vec3 lookSRGB(vec3 c) {
  return mix(c * 12.92, pow(c, vec3(0.41666)) * 1.055 - vec3(0.055), vec3(greaterThan(c, vec3(0.0031308))));
}

void main() {
  vec3 col = texture2D(tScene, vUv).rgb;
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

  // ---- contact shade: a crease (both taps of a pair nearer than the centre) darkens, toward a cool
  // shade rather than black; a slope (one nearer, one further) does not; a pair that jumps more than
  // ${CONTACT.reject} m in depth is a silhouette and is skipped. Gone by ${CONTACT.far} m.
  if (uContact > 0.5) {
    float d0 = texture2D(tDepth, vUv).x;
    if (d0 < 1.0) {
      float z0 = uOrtho > 0.5 ? -orthographicDepthToViewZ(d0, uNear, uFar) : -perspectiveDepthToViewZ(d0, uNear, uFar);
      float fade = 1.0 - smoothstep(${CONTACT.near.toFixed(1)}, ${CONTACT.far.toFixed(1)}, z0);
      if (fade > 0.0) {
        float rpx = clamp(${CONTACT.radius.toFixed(3)} * uProjY * 0.5 * uRes.y / z0, ${CONTACT.minPx.toFixed(1)}, ${CONTACT.maxPx.toFixed(1)});
        // the taps keep one orientation: turning them per pixel dithers every gap between grass blades
        // into a dotted patch (seen in the joint review); four fixed pairs give a clean soft pool instead
        const float a0 = 0.3927;
        float occ = 0.0;
        for (int i = 0; i < 4; i++) {
          float a = a0 + float(i) * 0.7853982;
          vec2 o = vec2(cos(a), sin(a)) * rpx / uRes;
          float n1 = z0 - lookDist(vUv + o), n2 = z0 - lookDist(vUv - o);
          float nearer = min(n1, n2);
          float jump = max(abs(n1), abs(n2));
          float w = smoothstep(0.02, 0.22, nearer) * (1.0 - smoothstep(${(CONTACT.reject * 0.66).toFixed(3)}, ${CONTACT.reject.toFixed(3)}, jump));
          // grass blades write alpha 0 (grass.js): a pair that lands on one is not a crease. Read only
          // for the few pairs that found something.
          if (w > 0.0) w *= min(textureLod(tScene, vUv + o, 0.0).a, textureLod(tScene, vUv - o, 0.0).a);
          occ += w;
        }
        occ = clamp(occ * 0.25 * ${CONTACT.strength.toFixed(3)} * fade, 0.0, 1.0);
        col *= mix(vec3(1.0), vec3(0.55, 0.60, 0.75), occ);
      }
    }
  }

  // ---- bloom (already only what passed luminance 1.0)
  col += texture2D(tBloom, vUv).rgb;

  // ---- grade, in linear light, kept small so the low tier (no grade) looks the same
  float l = dot(col, LUMA);
  col = max(mix(vec3(l), col, ${GRADE.saturation.toFixed(3)}), 0.0);
  col = ${GRADE.pivot.toFixed(3)} * pow(col / ${GRADE.pivot.toFixed(3)}, vec3(${GRADE.contrast.toFixed(3)}));
  float hi = smoothstep(0.05, 0.6, l);
  col *= mix(vec3(0.98, 0.995, 1.03), vec3(1.02, 1.0, 0.975), hi);

  // ---- vignette: ${Math.round(GRADE.vignette * 100)}% at the corners
  vec2 q = (vUv - 0.5) * 1.41421;
  col *= 1.0 - ${GRADE.vignette.toFixed(3)} * smoothstep(0.25, 1.0, dot(q, q));

  // ---- out: tone map, sRGB, dither one 8-bit step
  // emitters well past 1.0 burn toward yellow-white per channel, as a hot flame core does (and as the
  // old clipped look did); everything up to ~1.0 is plain Neutral
  float peak = max(col.r, max(col.g, col.b));
  vec3 hot = 1.0 - exp(-1.4 * col);
  col = mix(lookNeutral(col), hot, smoothstep(0.9, 2.5, peak));
  col = lookSRGB(clamp(col, 0.0, 1.0));
  col += (lookIgn(gl_FragCoord.xy + 17.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

// How big the chain's targets may get (joint review). The scene target is the cost: MSAA colour in
// half float plus MSAA depth, then the resolved copies. At 3840 x 2160 with 4 samples that is about
// 500 MB, which a laptop's integrated GPU does not have to spare. So:
//   - above TARGET.maxPixels (2560 x 1440) the chain draws at that many pixels and the finish scales
//     it up onto the canvas (the canvas itself keeps its full size, so the HUD and text stay sharp);
//   - above TARGET.msaa4Pixels (a little over 1920 x 1080) it uses 2 samples instead of 4: pixels
//     that small need less smoothing.
// 1080p is untouched (about 135 MB all told); 1440p keeps every pixel with 2 samples (about 155 MB),
// and nothing larger costs more than that.
export const TARGET = { maxPixels: 2560 * 1440, msaa4Pixels: 2.4e6 };
export function targetSize(w, h) {
  w = Math.max(1, Math.floor(w)); h = Math.max(1, Math.floor(h));
  const k = Math.min(1, Math.sqrt(TARGET.maxPixels / (w * h)));
  const tw = Math.max(1, Math.round(w * k)), th = Math.max(1, Math.round(h * k));
  return { w: tw, h: th, samples: tw * th > TARGET.msaa4Pixels ? 2 : 4 };
}

// The chain's own state. createPost does not touch WebGL until the first render.
export function createPost(renderer) {
  const size = new Vector2(1, 1);
  const target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, samples: 4, minFilter: LinearFilter, magFilter: LinearFilter,
    depthTexture: new DepthTexture(1, 1, UnsignedIntType),
  });
  target.depthTexture.minFilter = target.depthTexture.magFilter = NearestFilter;
  const bloom = new LookBloom(new Vector2(2, 2), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
  const finish = new ShaderMaterial({
    name: 'look-finish',
    uniforms: {
      tScene: { value: target.texture }, tDepth: { value: target.depthTexture }, tBloom: { value: null },
      uRes: { value: new Vector2(1, 1) }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uProjY: { value: 1 },
      uContact: { value: 1 }, uOrtho: { value: 0 },
    },
    vertexShader: FINISH_VERT, fragmentShader: FINISH_FRAG,
    depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false,
  });
  const quad = new FullScreenQuad(finish);
  const buf = new Vector2();

  // (w, h): the drawing buffer. The targets follow it up to the cap above.
  function setSize(w, h) {
    w = Math.max(1, Math.floor(w)); h = Math.max(1, Math.floor(h));
    if (w === size.x && h === size.y) return;
    size.set(w, h);
    const t = targetSize(w, h);
    if (target.samples !== t.samples) { target.samples = t.samples; target.dispose(); }
    target.setSize(t.w, t.h);
    bloom.setSize(t.w, t.h);
    finish.uniforms.uRes.value.set(t.w, t.h);
  }

  return {
    size,
    get contact() { return finish.uniforms.uContact.value > 0.5; },
    set contact(on) { finish.uniforms.uContact.value = on ? 1 : 0; },
    setSize,
    render(scene, camera) {
      // follow the drawing buffer (window size x pixel ratio) whoever changed it
      renderer.getDrawingBufferSize(buf);
      setSize(buf.x, buf.y);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      const u = finish.uniforms;
      u.tBloom.value = bloom.bloom(renderer, target.texture);
      u.uNear.value = camera.near; u.uFar.value = camera.far;
      u.uProjY.value = camera.projectionMatrix.elements[5];
      u.uOrtho.value = camera.isOrthographicCamera ? 1 : 0;
      renderer.setRenderTarget(null);
      quad.render(renderer);
    },
    dispose() { target.depthTexture?.dispose(); target.dispose(); bloom.dispose(); finish.dispose(); quad.dispose(); },
  };
}
