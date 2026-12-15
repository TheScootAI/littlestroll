// Materials for walkers, clothes and puzzle props: the one place their Look is added.
// STUB: the package that owns this file (docs/features/look.md, package 4) replaces the bodies.
// The exported names and signatures are fixed.
//
// prop(material, kind): returns the SAME material, dressed when the Look is on, untouched when it
// is off. kind: 'stone' | 'wood' | 'cloth' | 'metal' | 'skin' (a walker's body) | 'plain'.
export function prop(material, kind = 'plain') { return material; }
// glow(material, strength): an emitter (flame, beam, lit glyph): with the Look on its colour is
// multiplied by `strength` so it is brighter than white and the bloom finds it. Returns the material.
export function glow(material, strength = 2.5) { return material; }
