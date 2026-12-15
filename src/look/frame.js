// The frame: tone mapping, and on the high tier the post chain (contact shade, bloom, grade).
// Plan: docs/features/look.md, package 4. The exported name and signature are fixed: look/index.js
// calls it. Returns { render(), setSize(w, h) }: render() draws the scene to the canvas.
//
//   both tiers: Khronos Neutral tone mapping, exposure 1 (colours below ~0.76 come out as authored).
//   low (phones, tablets, ?q=low): render() is renderer.render(scene, camera), with the canvas's own
//     MSAA and the renderer's tone mapping. Nothing else, no extra pass.
//   high: post.js (one MSAA half-float target, bloom, one finish pass onto the canvas).
//   governor (high, not when ?q= pinned the tier, not while the tab is hidden): if the mean frame
//     time over 3 s is above 22 ms it steps down once: pixel ratio x 0.8 (not below 1), then the
//     contact shade goes, then the post chain is left for the low path. It never steps back up.
import { NeutralToneMapping } from 'three';
import { GLOW_GAIN } from './materials.js';
import { createPost } from './post.js';

export const GOVERNOR = { windowMs: 3000, budgetMs: 22, ratioStep: 0.8, skipMs: 1000 };

export function createFrame({ renderer, scene, camera, tier = 'high', pinned = false }) {
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const direct = () => renderer.render(scene, camera);

  if (tier !== 'high') {
    GLOW_GAIN.value = 0;
    return { mode: 'low', post: null, render: direct, setSize() {} };
  }

  let post = createPost(renderer);
  GLOW_GAIN.value = 1;
  const frame = { mode: 'post', post, steps: [], render: null, setSize: null };

  // ---- the governor
  const gov = { last: 0, sum: 0, n: 0, span: 0, warm: false };
  const hidden = () => typeof document !== 'undefined' && document.hidden;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  function stepDown(mean) {
    const pr = renderer.getPixelRatio();
    if (!frame.steps.includes('ratio') && pr > 1) {
      renderer.setPixelRatio(Math.max(1, pr * GOVERNOR.ratioStep));   // keeps the canvas's css size
      frame.steps.push('ratio');
    } else if (post.contact) {
      post.contact = false;
      frame.steps.push('contact');
    } else {
      post.dispose();
      post = frame.post = null;
      GLOW_GAIN.value = 0;
      frame.mode = 'low';
      frame.steps.push('direct');
    }
    console.info(`look: frame ${mean.toFixed(1)} ms over ${GOVERNOR.windowMs / 1000} s, stepped down: ${frame.steps.at(-1)}`);
  }
  function govern() {
    if (pinned || frame.mode !== 'post') return;
    if (hidden()) { gov.last = 0; return; }
    const t = now();
    if (gov.last) {
      const dt = t - gov.last;
      if (dt < GOVERNOR.skipMs) { gov.sum += dt; gov.n++; gov.span += dt; }   // a hitch or a pause is not a frame rate
    }
    gov.last = t;
    if (gov.span < GOVERNOR.windowMs) return;
    const mean = gov.sum / gov.n;
    gov.sum = gov.n = gov.span = 0;
    if (!gov.warm) { gov.warm = true; return; }   // the first window has the shader compiles in it
    if (mean > GOVERNOR.budgetMs) stepDown(mean);
  }

  frame.render = () => {
    govern();
    if (frame.mode !== 'post') { direct(); return; }
    try {
      post.render(scene, camera);
    } catch (e) {   // a chain that cannot run leaves the plain picture, not a black one
      console.warn('look: post chain failed, drawing straight to the canvas', e);
      try { post.dispose(); } catch { /* already gone */ }
      post = frame.post = null;
      GLOW_GAIN.value = 0;
      frame.mode = 'low';
      renderer.setRenderTarget(null);
      direct();
    }
  };
  // game.js has just set the canvas size; the chain follows the drawing buffer (size x pixel ratio)
  frame.setSize = () => {
    if (!post || !renderer.getDrawingBufferSize) return;
    const v = renderer.getDrawingBufferSize(post.size.clone());
    post.setSize(v.x, v.y);
  };
  return frame;
}
