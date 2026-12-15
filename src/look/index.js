// The Look, assembled: called once by game.js after the old scene is built. Each part "dresses"
// what is already there (found by name) or adds beside it; none of them moves, adds or removes
// anything a walker can touch. With ?look=0 createLook returns null and the old look is drawn.
// Plan and ownership: docs/features/look.md. FROZEN: no package edits this file.
import { LOOK, TIER, TIER_PINNED, U } from '../world/look.js';
import { dressAir } from './air.js';
import { dressSea } from './sea.js';
import { dressGround } from './ground.js';
import { dressPlants } from './plants.js';
import { addLife } from './life.js';
import { createFrame } from './frame.js';

// ctx, handed to every part:
//   renderer, scene, camera   the game's own (camera is the walker's PerspectiveCamera)
//   tier                      'low' (phones, tablets) | 'high'
//   pinned                    true when ?q= chose the tier (no frame governor then)
//   U                         the shared uniforms of world/look.js
//   onFrame(fn)               fn(dt, time) is called once per update, before the frame is drawn
export function createLook({ renderer, scene, camera }) {
  if (!LOOK) return null;
  const frames = [];
  const ctx = { renderer, scene, camera, tier: TIER, pinned: TIER_PINNED, U, onFrame: (fn) => frames.push(fn) };
  // a part that fails leaves the rest, and a playable scene
  const part = (name, fn) => { try { return fn(ctx); } catch (e) { console.warn(`look: ${name} failed, left as it was`, e); return null; } };
  part('air', dressAir);
  part('sea', dressSea);
  part('ground', dressGround);
  part('plants', dressPlants);
  part('life', addLife);
  const frame = part('frame', createFrame);
  return {
    tier: TIER,
    update(dt) {
      U.time.value += dt;
      for (const fn of frames) fn(dt, U.time.value);
    },
    render() { if (frame) frame.render(); else renderer.render(scene, camera); },
    resize(w, h) { frame?.setSize(w, h); },
  };
}
