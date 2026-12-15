// The frame: tone mapping, and on the high tier the post chain (contact shade, bloom, grade).
// STUB: the package that owns this file (docs/features/look.md, package 4) replaces the body.
// The exported name and signature are fixed: look/index.js calls it.
// Returns { render(), setSize(w, h) }: render() draws the scene to the canvas.
export function createFrame({ renderer, scene, camera }) {
  return { render() { renderer.render(scene, camera); }, setSize() {} };
}
