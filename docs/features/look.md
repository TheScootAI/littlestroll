# The Look (graphics upgrade plan, 2026-12-15)

The owner: "take the lessons and skills you learned from trail float (especially with the new skills we added today
for upgrading the graphics) and upgrade the graphics in littlestroll to make them AAA quality."

Sections 1 to 7 are the plan the four packages were built from, kept as written. All four are built and merged, and
section 8 is the joint review of them together: what it changed, what it costs and what is still unverified. Where
section 8 and the plan disagree, section 8 is what the code does.

Lessons carried over from Trail Float (`trail-float-art` skill, `clear-light.md`, `graphics-pass.md`):
start from an image and name an observable test; change the smallest relevant part; one flag with an off switch in
the address for A/B; never touch placement, colliders, physics, cameras, spawn, gameplay or networking; decorative
randomness from its own seeded stream; separation by hue and value, never outlines; near things get weight, far things
lose contrast; knee a bright material rather than move global exposure; judge it moving, not only in stills; on a phone
the limit is pixels shaded, not triangles; an optional part failing leaves a playable scene.

## 1. What is on screen now (baseline)

Stills: `/tmp/claude-0/s/823932837376/scratchpad/shots/before/*.png` (software GL, canvas only, 14 views).
The scratchpad can be cleared; to remake them run the shotset with `--query look=0` (section 7).

| View | What is wrong with it |
| --- | --- |
| 01-spawn-trail, 03-two-walkers | The sky is one flat cream (`0xf4e6d0`) and the fog is the same cream, so half the frame is empty and the far island dissolves into the sky rather than receding. Sand is a quilt of flat triangles of nearly one value. The walkers (grey-beige) sit on beige sand with little value separation; only the scarf reads. |
| 02-across-water, 04-gate, 08-phone | The sea is a flat translucent teal sheet: no shore line, no depth change, no reflection, no movement. Cliffs meet it in a hard line. Cliff faces are pleated columns in two alternating flat greys. |
| 05-woods | Trees are one icosahedron on a stick; tufts are four dark cones; boulders are 20-faced; everything floats a little (only the sun's shadow seats it). The grass is one green. |
| 06-lantern-isle, 13-lantern-posts | The tor is big flat-grey facets on pleated wall; no strata, no weathering, no height cue. |
| 07-overview | From above: islands as cut-outs on flat teal, haze turns everything cream. Sea is two thirds of the frame. |
| 09-shoreline | The beach meets the water with no wet sand, no foam, no shallows. |
| 10-sunward | The only highlight on the sea is a wide, soft Phong blob. |
| 11-signal-lookout, 12-marsh, 14-summit-beacon | Props are readable and should stay so: dark wall with glowing glyphs, orange plates, the white beam. They are flat colours with no light from the sky. |

Renderer facts: `WebGLRenderer({ antialias: true })`, pixel ratio capped at 2, sRGB output, `PCFShadowMap` (in three 0.187
this is already the soft one; `PCFSoftShadowMap` is deprecated and falls back to it), no tone mapping (`NoToneMapping`),
no post. One hemisphere light (1.5) and one sun (2.3) with a 60 m, 2048 px shadow box that follows the walker.
All 54 materials are `MeshLambertMaterial` flat-shaded or `MeshBasicMaterial` / sprites for glows.

## 2. The target

Identity stays: a gentle, friendly, stylised stroll. Faceted stone walkers, chunky readable props, pastel palette.
What changes is the light, the air, the sea and how things sit in the world: the polish of a premium stylised title,
not realism.

- **Beach (01, 03, 09).** Warm sand that rolls smoothly, a little lighter on the crests, with a dark wet band at the
  water's edge and a line of foam that breathes up and down it. Pale turquoise shallows over the sand turning to deep
  teal a few metres out. The walkers stand out by value: cool sky light on their heads and shoulders, a soft dark pool
  under their feet.
- **Meadow and woods (05).** Grass in several greens with drifting cloud shade over it, blades and a few flowers moving
  in the wind near the walker, layered tree crowns that sway, darker inside than out. Every tree, boulder and stone has
  a soft shade where it meets the ground.
- **Cliffs (02, 04, 06).** Still faceted rock, but with soft strata, darker and damp at the waterline with foam at the
  foot, and the grass colour spilling a little over the top edge.
- **Sea (02, 07, 10).** Most of many frames. It reflects the sky by angle (pale near the horizon, deep under the
  camera), glitters toward the sun, shows the sand through the shallows, and has foam wherever it meets land.
- **Sky and distance (all).** Blue overhead falling to a pale horizon, cream only under the sun; soft clouds that drift
  and whose shadows cross the ground; far islands go paler and cooler instead of cream.
- **Lantern Isle (06, 13).** The same, with the tor as the landmark: strata, height haze at its foot. Flames and lit
  niches bloom softly.
- **Overview and ending (07).** Islands sit in a sea with shallows and foam round each, cloud shadows on water and land.
- **Puzzle props (04, 11, 12, 14).** Same shapes and colours. Wood and stone take sky light; glows (plates' inlay,
  glyphs, beam, flames) are the brightest things on screen and the only things that bloom.
- **Rule for decoration:** nothing decorative uses the accent orange (`0xf08a3c`), the scarf teal (`0x2fb5a6`) or the
  glyph gold; those colours mean "this matters". Nothing decorative stands on the trail or within 3 m of a puzzle site.

Not doing (cost or risk outweighs the gain here): planar or screen-space reflections, god rays, depth of field, motion
blur, temporal AA, a second render of the scene for any purpose, moving the sun, changing the camera.

## 3. How it is put together

### One switch

`src/world/look.js` exports `LOOK` (true unless the address has `?look=0`; in Node false unless `LOOK=1`),
`TIER` (`'low'` for phones and tablets, by the same media query as `ui/touch.js` `touchFirst`; `'high'` otherwise;
`?q=low|high` pins it) and `TIER_PINNED`.

### Nothing old is edited; the new look dresses the old scene

`terrain.js`, `scenery.js`, `layout.js`, `solids.js`, `config.js`, `player/camera.js`, `player/controller.js`, the
puzzle rules and the net code are **not edited by anyone**. The old scene is built exactly as now. Then
`createLook({ renderer, scene, camera })` (`src/look/index.js`) calls each part, and each part finds what it dresses
by name (`terrain`, `water`, `seabed`, `sun`, `hemi`, `trunks`, `pines`, `roundTrees`, `boulders`, `rocks`, `tufts`,
`crag`) and swaps its material or geometry, or adds new objects beside it. With `?look=0` `createLook` returns null:
no chunk is patched, no material touched, the renderer is set up as today. That is how "old look byte for byte" is kept,
and why every existing test (which runs with the Look off) passes without being touched.

Instance matrices and instance colours are never rewritten: a part may replace `mesh.geometry` and `mesh.material`
on an `InstancedMesh`, not its transforms.

### Step 0 (one small job, before the packages start; `sonnet`)

Wire the assembly into `src/game.js`. With the stubs as they are this changes nothing on screen.

```js
import { createLook } from './look/index.js';
// constructor, just before `this.onResize = () => this.resize();`
this.look = createLook({ renderer: r, scene: this.scene, camera: this.cam.camera });
// resize(), after renderer.setSize(w, h, false):
this.look?.resize(w, h);
// update(dt), last line:
this.look?.update(dt);
// render():
if (this.look) this.look.render(); else this.renderer.render(this.scene, this.cam.camera);
```

After step 0, `src/game.js`, `src/look/index.js` and `src/world/look.js` are frozen. Check: `npm test`, `npm run build`,
and the 14 stills equal to the baseline.

### What every part is handed (`ctx`)

`{ renderer, scene, camera, tier, pinned, U, onFrame(fn) }`. `fn(dt, time)` runs once per update. A part that throws is
logged and skipped; the rest still run.

### Shared facts (`src/world/look.js`, frozen API)

| Export | Meaning |
| --- | --- |
| `LOOK`, `TIER`, `TIER_PINNED`, `readLook`, `readTier` | the switch and the tier |
| `SUN_DIR` | unit vector to the sun, `[0.386, 0.759, 0.524]` (terrain.js's `SUN_OFFSET`; a test checks they agree) |
| `SKY` | `zenith 0x4f93d6`, `mid 0x9ccbe8`, `haze 0xdfe9ea`, `hazeSun 0xf7e6c8` (the old cream, now only under the sun), `sun 0xffe2b0`, `cloud 0xfff6e8`, `cloudShade 0xb9c6d8` |
| `CLOUD` | the cloud sheet: `height 140` m, `scale 1/95`, `drift 2.2` m/s, cover between fbm `0.50` and `0.74`, `shadow 0.14` |
| `SWASH` | the waterline's breathing: `amp 0.05` m (so it moves between -0.10 and 0), `rate 0.7`, `along 0.06` |
| `U` | `{ time, wind, gust, sunDir }` uniform objects, shared by reference; `index.js` advances `time` |
| `lin(hex)`, `glslVec3(hex)` | sRGB hex to linear RGB, as numbers or a GLSL literal |
| `LOOK_GLSL` | `lookHash`, `lookNoise`, `lookFbm`, `lookHaze(dir)`, `lookSky(dir)`, `lookCloud(xz, t)`, `lookCloudShade(world, t)`, `lookSwash(xz, t)`. No uniforms; guarded, so including it twice compiles. Checked compiling under WebGL2. |

Why these are shared: the fog's colour in a direction must be the sky's colour at the horizon in that direction (no
seam); the sea reflects the same sky; cloud shadows on ground and sea must lie under the clouds drawn in the sky; the
foam edge must sit on the edge of the wet sand. One function each, read by all.

Only package 1 may retune the numbers in `SKY`, `CLOUD`, `SWASH` (say so in the hand-over so the others re-shoot).

### The light contract (so parts tuned apart add up)

- Linear working space, exposure 1.0, **Khronos Neutral tone mapping** (`NeutralToneMapping`). It leaves colours below
  about 0.76 exactly as authored and only rolls off highlights, so the pastel palette and the `toneMapped: false`
  glows keep their hue. AgX and ACES both shift or desaturate the palette; try them only if Neutral clips.
- A sunlit, upward-facing surface comes out at about 1.1 x its albedo; in shade about 0.37 x, and cooler.
  (Lambert in three divides by pi: `(sun 3.0 x 0.78 + sky 1.15) / pi`.)
- No lit surface exceeds luminance 1.0. If one does (white petals, foam, the shore), knee that material.
- Only emitters exceed 1.0: the sun's disc (about 12), sea glints (up to 6), `glow()` materials (2.5 x). Bloom
  takes luminance above 1.0 and nothing else, so it can never smear the sand.
- Every custom `ShaderMaterial` ends its fragment shader with `#include <tonemapping_fragment>` and
  `#include <colorspace_fragment>` (so it is right both straight to the canvas and into the post chain), and, if it
  should haze with distance, sets `fog: true`, merges `UniformsLib.fog`, and uses three's four fog includes with
  `mvPosition` defined. `UniformsUtils.merge` clones: assign `uniforms.uTime = U.time` **after** merging.

### Tiers

| | high (desktop) | low (phones, tablets, `?q=low`) |
| --- | --- | --- |
| Output | post chain: MSAA x4 half-float target, contact shade, bloom, grade, output | straight to the canvas with its own MSAA; tone mapping by the renderer; no extra full-screen pass |
| Pixel ratio | `min(dpr, 2)` as now, governor may lower it | `min(dpr, 2)` as now |
| Shadows | 2048, as now | 2048, as now (followSun snaps to 60/2048; do not change the map size) |
| Sky | clouds with self-shading | clouds, no self-shading |
| Sea | two normal layers, cloud reflection, sparkle | one normal layer, sky gradient reflection only |
| Ground | macro + micro variation, caustics | macro variation, no micro, no caustics |
| Grass | about 9000 clumps, fades 35 to 45 m | about 2500 clumps, fades 18 to 24 m |
| Glows | `glow()` 2.5 x, bloomed | `glow()` does nothing (no bloom to catch it; brighter than white would clip) |

The look must hold on low without the grade: the grade is kept under about 8% so the two tiers match.

## 4. Work packages

Four packages, disjoint files, run in parallel after step 0. Each implementer works on its own branch or worktree from
the step-0 commit. Suggested models (CLAUDE.md): packages 1 to 3 `opus` (shader work on an agreed design), package 4
`opus` for `frame.js`, its prop sweep is `sonnet`-level. Review of the combined stills: `fable`.

| # | Package | Owns (edits) | Creates | Must not touch |
| --- | --- | --- | --- | --- |
| 1 | Sky, air and light | `src/look/air.js` | `src/look/sky.js`, `tests/look-air.test.js` | everything else |
| 2 | Sea and ground | `src/look/sea.js`, `src/look/ground.js` | `src/look/shoremap.js`, `src/look/rocks.js`, `tests/look-sea.test.js`, `tests/look-ground.test.js` | everything else |
| 3 | Plants and life | `src/look/plants.js`, `src/look/life.js` | `src/look/grass.js`, `src/look/grounding.js`, `tests/look-plants.test.js` | everything else |
| 4 | Walkers, props and the frame | `src/look/frame.js`, `src/look/materials.js`, `src/player/avatar.js`, `src/player/wardrobe.js`, `src/puzzles/views/*.js`, `src/world/wreck.js` only if it makes materials (it does not today) | `src/look/post.js` (optional split), `tests/look-frame.test.js` | everything else |

Frozen for all: `src/world/look.js` (numbers: package 1 only), `src/look/index.js`, `src/game.js`, `src/world/terrain.js`,
`scenery.js`, `layout.js`, `solids.js`, `src/config.js`, `src/player/camera.js`, `index.html`, `tools/*`, existing tests
and `tests/helpers/*.json`.

Rules for all four:

- `dressX(ctx)` must be callable in Node on `buildTerrain(new Scene())` with a fake ctx (`renderer: null`): build
  materials and geometry without touching the DOM or WebGL at call time, so its test can run. Canvas textures: use
  `DataTexture`.
- Decorative randomness: `mulberry32(seed)` from `scenery.js` with a seed of your own (package 3: `20261201` grass,
  `20261202` flowers, `20261203` life). Never call `placeScenery` etc. with other seeds; calling them as they are is
  fine (they are pure and re-deal the same items).
- Read `heightAt`, `zoneAt`, `trailDistance`, `featureClearance`, `SOLIDS`; never write.
- Animation by `U.time` in shaders, not by rewriting buffers per frame.
- Shoot before and after (section 7), read `console.txt` for shader errors, and look at the frames.

### Package 1: sky, air and light (`air.js`, `sky.js`)

Goal: a real sky, haze that is aerial perspective rather than cream fog, and light with warm sun and cool shade.

1. **Light.** `sun`: colour `SKY.sun` (`0xffe2b0`), intensity 3.0 (was `0xfff0d8`, 2.3). `hemi`: sky `0xbcd6f5`,
   ground `0xcdb891` (sand bounce), intensity 1.15 (was `0xfff3e0` / `0xa89a7c`, 1.5). Sun direction, shadow box, map
   size, bias: untouched. `sun.shadow.radius` 3 to 4 if the edge looks hard under the stronger sun.
2. **Background and fog colour.** `scene.background = scene.fog.color = Color(SKY.haze)`. Keep the `Fog` object and its
   `near` 70 / `far` 280: `game.js` writes those two numbers during the ending and must go on working.
3. **Haze, in three's fog chunks** (`ShaderChunk.fog_pars_vertex`, `fog_vertex`, `fog_pars_fragment`, `fog_fragment`,
   replaced once in `dressAir`). Every built-in material and every custom one that uses the includes gets it with no
   edit of its own. Keep the `FOG_EXP2` branch as three has it.
   ```glsl
   // fog_vertex (pars: add `varying vec3 vLookRay;`)
   vFogDepth = - mvPosition.z;
   vLookRay = transpose(mat3(viewMatrix)) * mvPosition.xyz;     // camera to fragment, world axes
   // fog_fragment (pars: the varying, and LOOK_GLSL)
   float lookDist = length(vLookRay);
   vec3 lookDir = vLookRay / max(lookDist, 1e-4);
   float fogFactor = smoothstep(fogNear, fogFar, lookDist);     // the old curve, by true distance
   float low = exp(-max(cameraPosition.y + vLookRay.y, 0.0) / 7.0);          // sea haze hugs the water
   fogFactor = 1.0 - (1.0 - fogFactor) * (1.0 - 0.30 * low * (1.0 - exp(-lookDist / (fogFar * 0.6))));
   gl_FragColor.rgb = mix(gl_FragColor.rgb, lookHaze(lookDir), fogFactor);
   ```
   The base curve is today's, measured by true distance instead of view depth (so the haze no longer shifts as the
   camera turns). The only added haze is the sea term: at most 30% at the waterline, 11% at 7 m up, 4% at the summit,
   and nothing within a few metres. The colour is the sky's own horizon colour in that direction.
4. **Sky dome** (`sky.js`): `IcosahedronGeometry(1, 3)`, `BackSide`, `ShaderMaterial` with `fog: false`,
   `depthWrite: false`, `frustumCulled = false`, `renderOrder = 1000` so it is drawn after the other opaque things and
   only sky pixels are shaded. Vertex: `vDir = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;`
   Fragment: `lookSky(dir)`; clouds where `dir.y > 0.015`: hit point on the sheet
   `xz = cameraPosition.xz + dir.xz * (140.0 - cameraPosition.y) / dir.y`, cover `k = lookCloud(xz, uTime)` shaped
   to a puffier edge (`smoothstep(0.12, 0.55, k)`), lit colour `mix(SKY.cloud, SKY.cloudShade, 0.8 * lookCloud(xz + sun.xz * 25.0, uTime))`
   (high only), faded in from the horizon by `smoothstep(0.02, 0.16, dir.y)`; the sun's disc
   `12.0 * smoothstep(0.99955, 0.9998, dot(dir, sun)) * (1 - k)`. Last line before the includes: a dither of one
   8-bit step (`interleaved gradient noise`) so the gradient does not band. The `lookSky` horizon band is wide and
   pale with the starting numbers; if it reads as a white wall, narrow `smoothstep(0.0, 0.28, y)` in `look.js`.
5. **Optional, last:** two or three hazy islets on the horizon painted in the sky shader (a low noise ridge in two
   azimuth windows away from the trail's line, colour `mix(haze, 0x8fa9bd, 0.35)`, no higher than 1.2 degrees).

Budget: one draw call, no texture, no render target. Low: one `lookFbm` per sky pixel (4 noise taps); high: two.
Tests to add: `dressAir` on a built scene keeps `scene.background.equals(scene.fog.color)`, keeps `fog.near/far`,
leaves the sun's position and shadow camera alone, adds one mesh named `sky`; the four chunks are replaced and still
contain `vFogDepth`.

Acceptance:
- 01, 05, 13: "I should see blue sky with separate soft clouds and a pale horizon, without the far island or the tor
  losing its outline against it."
- 02, 07: "The far island should be paler and cooler than the near one, not cream, and no line should show where the
  sea meets the sky."
- 11: "The glyphs on the signal wall should be exactly as readable as in the baseline."
- 05, 03: "Shade should be visibly cooler than sunlit ground, and the walkers' shadows no darker than before."
- Ending (set it off in a dev tab, or tween `scene.fog.near/far` to 200 / 560 by hand in the console): "the haze should
  fall back and the whole chain of islands show, as now."
- Turn the camera through a full circle: no seam in sky or haze.

### Package 2: sea and ground (`sea.js`, `shoremap.js`, `ground.js`, `rocks.js`)

Goal: water that is alive and has a shore; ground that rolls and varies; cliffs and stones with some geology.

**Shore map** (`shoremap.js`): no depth pre-pass. Bake the height field once into a `DataTexture`
(`RedFormat`, `UnsignedByteType`, `LinearFilter`, clamp): one texel per metre over `terrainExtent()` plus 8 m,
value `clamp((heightAt(x, z, DYN_NONE) + 4) / 6, 0, 1)` (covers -4 to +2 m in 2.4 cm steps). 88 800 samples take about
90 ms. The water shader reads the sea bed's depth under each pixel from it. If the foam line looks blocky go to 0.5 m
(about 350 ms).

**Sea** (`sea.js`): keep the `water` mesh, its geometry, name, position, `renderOrder`, `transparent: true`,
`depthWrite: false`, `DoubleSide`; replace the material with a `ShaderMaterial` (`fog: true`).
- depth `d = -h` from the shore map at the pixel's world `xz`; waterline `w = lookSwash(xz, uTime)`;
  where `h > w` alpha is 0 (the water has drawn back off the sand).
- body colour `mix(0x8fe0cf, 0x1f7f93, 1 - exp(-d / 1.6))`, times `lookCloudShade`;
  alpha `mix(0.35, 0.93, 1 - exp(-d / 0.9))`.
- normal from scrolling `lookNoise` gradients: layer A scale 0.35 /m moving 0.5 m/s with the wind, layer B scale 1.1
  /m moving 0.3 m/s across it; strength 0.10, falling as `1 / (1 + dist / 40)` so the distance does not shimmer.
  Low tier: layer A only.
- reflection: fresnel `0.02 + 0.98 * pow(1 - N.V, 5)`; colour `lookSky(reflect(-V, N))`; high tier also the clouds
  where the reflected ray meets the sheet.
- glint: `6.0 * pow(max(dot(R, sun), 0), 220)`, times cloud shade, broken up by `smoothstep(0.55, 0.9, lookNoise(xz * 2.5 + uTime * 0.4))`.
- foam `0xfbf7ec` (kept under luminance 1.0): a band where `h` is within 0.10 m below the waterline, broken by
  noise; a second thinner line at about `d = 0.35` that travels shoreward (`sin(d * 14.0 - uTime * 1.4)`, thresholded,
  times noise), gone by `d = 0.9`. Cliff feet get foam for free because the baked height rises through the band there.
- `seabed`: colour to `0x2f7f86` so depth reads dark teal, not tan. Nothing else.
- Stretch (skip if it takes more than half a day): receive the sun's shadow through three's shadow chunks (`lights: true`).

**Ground** (`ground.js`): keep the `terrain` mesh and its `position` attribute exactly (non-indexed, sampled from
`meshHeightAt`).
- normals: for faces whose own normal has `y >= 0.72` (the walkable test `terrain.js` uses), each corner takes the
  normalised sum of the walkable faces meeting at that position: the ground rolls. Cliff faces keep their flat normal.
- colours: replace per-face colour by the average of the same-class faces meeting at each position (ground with
  ground, cliff with cliff), so zones blend over half a metre and no zone logic is copied. Then let the top row of
  cliff corners take half the ground colour above: grass and sand spill over the edge.
- a float attribute `aCliff` (0 or 1) from the face class.
- material: `MeshLambertMaterial({ vertexColors: true })` (smooth), `onBeforeCompile`, `customProgramCacheKey`:
  - ground: `albedo *= 0.90 + 0.14 * n(xz * 0.035) + 0.06 * n(xz * 0.31)`; grass pulled toward yellow-green by the
    first noise (`* mix(vec3(1), vec3(1.08, 1.02, 0.82), 0.5 * n1)`); high tier a speckle `+-4%` at `xz * 7.0`
    faded out by 25 m.
  - wet sand, where `aCliff == 0` and `y < 0.4`: `wet = 1 - smoothstep(w + 0.02, w + 0.30, y)` with
    `w = lookSwash(xz, uTime)`; `albedo *= mix(1.0, 0.62, wet)`, plus a sheen `lookSky(R) * fresnel * 0.5 * wet`.
  - under water (`y < w`): tint toward `0x9fd8c8`; high tier caustics, two crossed noise ridges, `+25%` at most,
    fading from -0.1 m down to -2.5 m.
  - cliffs: strata `mix(rockDark, rock, n(vec2(y * 1.7 + 1.5 * n(xz * 0.2), 3.1)))`; a damp band, `* 0.72` at the
    waterline easing to 1 by 2.5 m up, with a little green (`0x7f9a84`, 25%) below 0.35 m.
  - `directDiffuse *= lookCloudShade(world, uTime)`.

**Stones** (`rocks.js`): `boulders`, `rocks`, `crag`: swap geometry for an `IcosahedronGeometry(1, 2)` pushed by
two octaves of the same hash, still flat-shaded, no corner further than 1.2 from the centre before the `y * 0.7`
squash (the old limit, so nothing grows past its collider). Material: darker toward the base (`* 0.7` at the bottom
quarter), lichen or grass tint on faces turned up when the stone stands above 2 m (not on the beach), cloud shade.

Budget: one 247 x 357 (plus margin) one-byte texture; no render target; no extra draw calls. Sea: about 10 noise taps
a pixel on high, 4 on low. Ground: 3 to 6 taps on high, 2 on low. The sea and the ground are most of the screen:
count taps before adding any.
Tests to add: shore map values against `heightAt` at 200 seeded points; `dressSea` keeps name, `position.y === WATER_Y`,
`transparent`, the plane's width; `dressGround` leaves every position bit-identical, keeps `index === null` and a
`color` attribute of the same count, and gives unit normals; `rocks` geometry stays within the old radius.

Acceptance:
- 09: "I should see a dark wet band and a white foam edge between sand and sea, and pale turquoise over the sand
  under water, without the beach looking flooded." Watch it for ten seconds: the foam stays on the edge of the wet band.
- 10: "I should see a narrow path of glitter toward the sun instead of one soft blob, and it should not crawl in the
  distance while the camera turns."
- 02, 04: "The sea should be pale toward the horizon and deep teal under me, with foam at the foot of the cliffs,
  and the cliff I see through the water should still be there."
- 07: "Each island should have a ring of shallows and foam; open sea should not be one flat colour."
- 01, 05: "Sand and grass should roll smoothly with patches of lighter and darker colour, and the trail should be
  as easy to follow as before."
- 06: "The tor should show strata and a darker foot, and still be faceted rock."
- 12: the marsh pond and its tiles are unchanged (the pond has its own water; do not cover it).

### Package 3: plants and life (`plants.js`, `grass.js`, `grounding.js`, `life.js`)

Goal: vegetation with volume and movement, things seated on the ground, a little life in the air.

- **Round trees** (`roundTrees`): geometry of five pushed blobs (`IcosahedronGeometry(_, 1)`) merged, inside the
  old ball (radius 1.35 about `(0, 2.7, 0)`, at most 1.45), with vertex colours: `0.62` underneath and inside,
  `1.12` on top. **Pines** (`pines`): five tiers of 8-sided cones within the old outline (radius 1.25, top 4.75),
  each skirt scalloped (alternate rim corners 0.12 lower), darker under each tier. **Trunks**: 8 sides, a slight taper
  and root flare of 1.25 x at the base. Materials flat-shaded Lambert with `vertexColors`; instance colours kept.
- **Wind**: in the foliage materials' vertex shader, after the instance transform (replace `#include <project_vertex>`
  with a copy that adds a world-space offset): `phase = dot(origin.xz, vec2(0.37, 0.23))`,
  `sway = 0.5 * sin(uTime * 1.3 + phase) + 0.25 * sin(uTime * 2.9 + 1.7 * phase)`,
  `offset.xz = wind * sway * 0.10 * gust * smoothstep(1.2, 4.5, localY)`. High tier: the same patch on a
  `customDepthMaterial` so the shadow moves with the crown. Trunks do not sway.
- **Tufts** (`tufts`): seven curved two-segment blades, root `0.55`, tip `1.15`, swaying by height (0.06 m at the tip).
- **Grass** (`grass.js`, new, decorative): instanced three-blade clumps on grass zones (not zone `A`, not `T`, not
  ramps), where `heightAt > 1.5`, the slope is gentle, `trailDistance > 2.0`, `featureClearance > 1.2`, and outside
  every tree and boulder solid. Dealt on a jittered grid from `mulberry32(20261201)`; one `InstancedMesh` per island
  so they cull. High about 9000 clumps (about 110 k triangles), low about 2500. Blades shrink to nothing between 35 and
  45 m from the camera (low: 18 to 24 m) in the vertex shader. Colour from `PALETTE` grass by height as the ground
  does, root `0.8`, tip `1.15` and yellower. No shadow cast. It must not hide a find: keep 1.5 m from every find spot
  (`puzzles/finds.js`).
- **Flowers**: 3 to 6 patches a grass zone from `mulberry32(20261202)`, 12 to 20 flowers each, at most 700, at
  least 3 m from any puzzle site. Petals `0xf5f1e6` (albedo kept at or under 0.8: the knee), `0xf2c84b`, `0xe89aa8`,
  `0xb9a2e0`. Never orange, teal or gold.
- **Grounding** (`grounding.js`): one `InstancedMesh` of flat quads with a soft radial alpha (`DataTexture` 64 x 64),
  black, opacity 0.32, `depthWrite: false`, `polygonOffset`, `fog: true`, under every tree (1.6 x s; pines 2.4 x s),
  boulder (3.6 x s) and rock (0.9 x s), tilted to the ground's slope, 3 cm above it. Shrink a blob until the ground
  under its four edge points is within 0.4 m of its centre (no dark discs hanging over a cliff). About 300 instances.
  This is the contact shade phones get.
- **Life** (`life.js`): six gulls (one instanced two-triangle bird, wings flapped in the vertex shader) circling 25
  to 40 m up over open sea at two or three points from `mulberry32(20261203)`; six butterflies near flower patches;
  high tier, sixty slow pale motes in the air round the camera over grass. Nothing below 2.5 m on the trail.

Budget: about 8 more draw calls. Triangles are cheap; pixels are not: no alpha-tested cards, blades are narrow
geometry. Low tier: fewer clumps, shorter range, no motes, no swaying depth material.
Tests to add: grass, flower and grounding placement is the same twice running; none within the stated clearances, none
inside `SOLIDS`, none on zone `A` or under water; `placeScenery()` output still equals the fixtures after
`dressPlants` (it must not disturb them); swapped tree geometry stays inside the old bounds; instance matrices of
`pines`, `roundTrees`, `trunks`, `tufts` are bit-identical before and after.

Acceptance:
- 05: "I should see layered crowns, darker inside, and grass and flowers round the walker, without the walker, the
  trail or the boulders being hidden." At rest and walking: crowns and blades move gently, nothing pops in.
- 05, 06: "Every tree, boulder and stone should have a soft shade at its foot; none should hang over a cliff edge."
- 11, 04: "No grass or flower stands on a plate, a dial, the trail or in front of the wall."
- 08: the phone view has grass near the walker and no visible edge where it ends.
- 01, 07: a gull or two in the sky, never crossing the signal wall's glyphs as seen from the lookout (11).

### Package 4: walkers, props and the frame (`materials.js`, `frame.js`, `avatar.js`, `wardrobe.js`, `views/*.js`)

Goal: the walkers read against any ground; props take the sky's light; the picture is finished (tone, bloom, contact).

- **`prop(material, kind)`** (`materials.js`): returns the same material; with the Look on, an `onBeforeCompile`
  patch of `MeshLambertMaterial` (one cache key per kind):
  - sky light at grazing angles on faces turned up: `rim = pow(1 - saturate(dot(N, V)), 3) * saturate(0.6 + 0.5 * Nworld.y)`,
    added as `SKY.mid * rim * k * mix(0.4, 1.0, luma(albedo))`, `k`: skin 0.35, metal 0.40, cloth 0.25, stone 0.20,
    wood 0.15, plain 0.15. Scaled by the material's own colour, so dark things stay dark. No outline.
  - warm bounce on faces turned down: `0xe6cf9f * saturate(-Nworld.y) * 0.12 * albedo`.
  - stone: speckle `0.94 + 0.12 * n(local * 6)`; wood: a faint long grain. Both optional after the rim is right.
- **`glow(material, strength = 2.5)`**: high tier only, multiplies an emitter's colour so bloom finds it. Use on the
  flames, the beam and its lens core, lit glyph tiles, the relay and lantern sprites, the marsh's guide glow. Not on
  HUD-like markers (pointer, shout ring: those are in `game.js` and stay as they are).
- **Sweep**: in `avatar.js`, `wardrobe.js` and each `views/*.js`, the local `mat` factory becomes
  `prop(new MeshLambertMaterial({...}), kind)` with the kind chosen at the call site where it is obvious, else `'plain'`;
  glow materials go through `glow()`. Shapes, sizes, colours, names, positions: untouched. With the Look off these are
  the same objects as today (the avatar tests compare colours and positions and must pass unchanged).
- **Walkers**: body `'skin'`: keeps its facets; a soft belly gradient (`* mix(0.82, 1.0, smoothstep(0.3, 0.9, localY))`).
  With the Look on only, a soft dark disc under each walker (child of `group`, not of `lifter`, so it stays on the
  ground in a hop and shrinks as the body rises), radius 0.55, opacity 0.35.
- **`frame.js`**:
  - both tiers: `renderer.toneMapping = NeutralToneMapping`, exposure 1.0.
  - low: `render()` is `renderer.render(scene, camera)`.
  - high: `EffectComposer` on a `WebGLRenderTarget` with `type: HalfFloatType`, `samples: 4`, a `DepthTexture`.
    Passes: `RenderPass`; `UnrealBloomPass` (half resolution, threshold 1.0, strength 0.35, radius 0.55); one custom
    `Pass` "finish"; `OutputPass`.
  - finish, one full-screen shader: **contact shade** after Trail Float's: four pairs of opposite depth taps at a
    radius of 0.45 m projected (clamped 2 to 24 px), rotated per pixel; darken only where both taps of a pair are
    nearer than the centre (a crease, not a slope); reject pairs more than 0.6 m apart in depth (silhouettes);
    at most 45%, toward `(0.55, 0.60, 0.75)` rather than black; fading out from 14 to 30 m. Glows and the sea do not
    write depth, so they are left alone. **Grade**: saturation 1.08, contrast 1.04 about 0.18, shadows
    `* (0.96, 0.99, 1.05)`, highlights `* (1.04, 1.0, 0.95)`. **Vignette**: 18% at the corners.
  - governor (not when `ctx.pinned`, not while the tab is hidden): if the mean frame time over 3 s is above 22 ms,
    step down once: pixel ratio x 0.8 (not below 1), then drop the contact taps, then leave the post chain for the
    low path. Never steps up in a session.
  - `setSize(w, h)`: composer pixel ratio and size, bloom resolution.

Budget: high adds one scene-sized MSAA half-float target, bloom's mip chain at half size and two full-screen passes;
low adds nothing. No second render of the scene.
Tests to add: `prop` and `glow` return the same object and, with the Look off, leave `onBeforeCompile`, colour and
`customProgramCacheKey` untouched; `createFrame` on low makes no composer. Existing: `tests/avatar.test.js`,
`tests/finds-view.test.js` and the puzzle tests unchanged and green.

Acceptance:
- 01, 03: "I should see the walkers as separate from the sand at a glance (cool light on the head and shoulders, a
  dark pool at the feet), without a glowing outline and with the scarves the brightest colour on them."
- 14, 13: "The beam and the flames should have a soft halo; the sand, the foam and white petals should have none."
- 04, 11: "Posts, plates and the wall should look lit by the sky; the plates' orange and the glyphs exactly as
  readable as before."
- 05, 06: "Creases (boulder against ground, trunk against grass, tor against meadow) should be a little darker;
  flat ground and silhouettes against the sky should not."
- 08 (`q=low`): same palette and brightness as 04 on high, within what the grade adds.
- All views with `--query look=0`: identical to the baseline.

## 5. Order and merging

1. Step 0 (wire `game.js`), commit.
2. Packages 1 to 4 in parallel from that commit. Each can be seen alone: the others' stubs do nothing.
3. Merge order 1, 2, 3, 4 (no file overlaps, so any order merges; this order is the order to look at them in).
4. One joint pass (`fable`): shoot all 14 views with everything on, check the light contract (is anything lit above
   1.0? does anything bloom that should not? do the tiers match?), then tune only numbers: package 1's in `look.js`,
   the rest in their own files.
5. Write up what was built, the measured costs and what was not verified, in this file (replace the plan).

## 6. Risks, and what would make us undo a change

| Risk | Watch for | Undo or fall back |
| --- | --- | --- |
| Fog chunks are global | any material that fails to compile (sprites, points, lines all define `mvPosition`; check `console.txt`) | wrap the new lines in a define set only by materials that opt in |
| Haze hides a clue | 11: glyphs; the far brazier and beacon from across the water | lower the 0.30 sea-haze term; it is the only added fog |
| Sea shimmer in motion | 10 and 02 while turning: crawling glints, moire toward the horizon | fade normals sooner, widen the glint, drop layer B |
| Foam off the sand, or water over dry sand | 09 over ten seconds | both sides read `lookSwash`; if the 1 m shore map is the cause use 0.5 m |
| Smooth normals lose the low-poly character | 01, 05 side by side with the baseline | blend the normal 50% back toward the face normal |
| Averaged colours blur the trail | 05, 04: the trail's edge | keep trail-coloured corners unaveraged |
| Grass or flowers read as clues or hide finds | walk every puzzle site | raise clearances; cut flowers first |
| Swaying crowns against a still depth | dark halos at crown edges with contact shade on | sway less, or skip contact shade above 6 m |
| Bloom smears bright surfaces | sand, foam, petals, clouds near the sun | knee that material; never lower the threshold |
| Neutral tone mapping clips hue in the sun's glow | sky near the disc | lower the disc and glow, then try AgX |
| Phone frame rate | cannot be measured here (software GL). Sea and sky are the cost | low tier knobs in section 3; then cap the pixel ratio at 1.5 on low |
| High tier on a 4K laptop | MSAA half-float at 8 megapixels | the governor; `?q=low` |
| Two browsers differ | only decoration could; all of it is seeded and none is networked | n/a, but keep the placement tests |
| An optional part throws | console warning `look: <part> failed` | by design the rest still draws |
| Screenshots hide motion bugs | sway, swash, clouds, glints | each acceptance list has a moving check; do it in a real tab |

Undo any single change that: moves or resizes anything a walker can touch; makes a puzzle element harder to read than
in the baseline; flickers or crawls in motion; draws a visible line where an effect ends; or changes a `look=0` still.

## 7. Proving it

```sh
shots=/tmp/claude-0/s/823932837376/scratchpad/shots     # or any scratch directory outside the repo
npm run dev -- --port 5173 --strictPort &                # note the PID of the vite process and stop it by PID after
node tools/shotset.mjs --out $shots/off --query look=0   # the old look (should equal $shots/before)
node tools/shotset.mjs --out $shots/after                # the new look
node tools/imgdiff.mjs $shots/before $shots/after --out $shots/diff
npm test && npm run build
```

Views (`tools/views.json`): 01 to 07 as before, 08 phone-sized on `q=low`, and six added for this work: 09-shoreline,
10-sunward (down the sun's reflection from the summit), 11-signal-lookout, 12-marsh, 13-lantern-posts,
14-summit-beacon (the beam). All but 08 pin `q=high`, so the governor never changes a still. `--only a,b` shoots a
subset. Read `console.txt` in the output directory for shader errors every time.

Not provable here: frame rate on any real GPU, a real phone, and anything that only shows in motion beyond what a
person sees in a dev tab. Say so in the hand-over.

## 8. Joint review (2026-12-15)

The four packages seen together for the first time, on the 14 views plus a few moving sequences, software GL only.
Stills: `review/merged` (as merged), `review/final`, `review/diff-final` (old look | final) in the scratchpad.

What changed on screen, and why:

| What was seen | Change | Where |
| --- | --- | --- |
| Sea glitter broke into square sparks near the camera (10) | The glitter is now a path (the sun on the long swell only) filled with round sparks on a jittered lattice laid along the sun's bearing, 2.5 times longer that way than across, each twinkling on its own clock. The lattice doubles its cell with each doubling of distance (two octaves blended), so a spark is a few pixels at any range; where one would be thinner than a pixel the lattice gives way to its mean, a smooth streak. Anchored in the world: nothing swims as the camera moves. Low tier: peak 2.2 instead of 6 (no bloom there). | `sea.js` `GLINT`, `seaSparks` |
| From high up half the frame was milk (07) | The haze thins with height (a factor e per 30 m, mean of the eye's and the point's height), never below `fogFar / 580` so the sea is still all haze before the 600 m far plane. From walking height nothing changes. `SKY.haze` a little bluer (`0xcbdde8`). `scene.fog.near/far` are read as before: the ending's tween to 200 / 560 was shot from the overview camera, no seam. | `air.js` `HAZE`, `look.js` |
| Post chain about 500 MB at 3840 x 2160 | The scene target is capped at 2560 x 1440 pixels (the finish scales it up; the canvas keeps its size) and uses 2 MSAA samples above about 1080p, 4 at or below. About 120 MB at 1080p, about 125 MB at 1440p and at anything larger, plus the bloom chain (15 to 25 MB). | `post.js` `TARGET`, `targetSize` |
| Tone mapping differs from the contract (Neutral without its desaturation, burning per channel above 0.9 to 2.5) | Kept. Checked on the small brazier's flame, the beam, the glyphs and the sky round the sun, high against low: flames stay orange on both, lit surfaces are untouched (the blend starts at a peak of 0.9), the tiers match. The contract's line now reads: Neutral up to about 0.9, emitters burn toward white per channel. | `post.js` |
| The beam swelled into a white bar that washed out the cliff (14) | The beam's soft sheath no longer takes the bloom gain; only its core does. | `views/beam.js` |
| Dotted patches round every grass clump | The contact shade took each gap between two blades for a crease, and its per-pixel turn of the taps made that a stipple. Blades (grass, flowers, tufts) now write 0 in the frame's spare alpha while the post chain draws, and a pair of taps landing on one is skipped; the taps keep one orientation. Straight to the canvas the alpha stays 1 (the canvas has an alpha channel: 0 punches a hole, seen in the low-tier still before this was gated). | `post.js`, `grass.js` `windPatch` |
| Ground pools: three hung up to 20 m over a cliff | Pools sit 3 cm over package 2's ground everywhere (positions were never changed, only normals). The fit test now walks sixteen spokes on both `heightAt` and `meshHeightAt`; a test holds every pool within 25 cm of the drawn ground all over. | `grounding.js` |
| Motes drifted at ankle height | The motes' box now floors at 2.5 m above the ground under the camera and where the walker stands, the plan's rule for everything that flies. | `life.js` `MOTES`, `motesFloor` |
| Trail and sand met grass in a hard saw-tooth (02, 05) | Corner colours ease 70% toward the colour of all the ground meeting there: the edge is a soft worn blend half a cell wide. The trail reads as before. | `ground.js` `EDGE_BLEND` |
| A pale staircase under the water off every beach (09) | Drowned slopes take the sea bed's colour with depth (from -0.9 to -3.6 m), so the mesh's stepped outer edge does not show. | `ground.js` |
| Grass tips yellow against the Lantern Isle's ground | Tips and the yellow patches pulled a little toward green. | `grass.js` |

Checked and left alone: double darkening (sun shadow, pool, contact shade under trees, boulders and walkers reads as
one soft shade in 05 and 06); grass on the recoloured ground (within a few 8-bit steps of the baseline's value); the
walkers against sand; the glyph wall; the low tier against the high (08, and the brazier shot on both).

Costs: sea, one `pow` everywhere and six hashes inside the glitter path only; haze, one `exp` per fogged fragment;
contact shade, two alpha reads per pair that finds a crease (none elsewhere) and one fewer noise call; ground, one more
`mix`; pool placement about 20 ms at load. No new draw calls, textures or render targets.

Not verified: frame rate and memory on any real GPU or phone (the memory figures are arithmetic); the 2-sample and
scaled-up path on a real 4K or retina screen (shot here at 3840 x 2160 in software: it runs and looks clean); the
glitter in a real tab over minutes (four-frame sequences with a moving camera hold steady); motes are too faint to
judge in stills; the ending was checked by setting the fog numbers by hand, not by playing it through.

## 9. three r188 (2026-12-21)

`three` moved from 0.187.0 to 0.188.0 (pinned exactly). Nothing broke: every `onBeforeCompile` hook appends after a
chunk include that r188 keeps (only `aomap_fragment` and `lights_fragment_end` changed inside, for Standard/Physical
materials and the removed `iblIrradiance`, which no hook reads); the game uses no LightProbe, no removed pass or shader,
and no Standard or Physical material. The 14 views and the `?look=0` views render the same picture as on 0.187: the
only pixel differences are the scene clock landing on a different 0.05 s step under SwiftShader (checked by logging the
clock: 0.9 s against 1.0 s), and a rerun on 0.187 differs from itself by as much.

Taken from r188:
- **The bloom bright pass is clamped to the half-float range** (`post.js`), as r188's own `LuminosityHighPassShader`
  now is. Ours replaces three's shader, so it would not have had the fix. One NaN or infinite pixel can no longer be
  blurred into a blot. No visible change; one instruction on a half-size pass.
- `UnrealBloomPass.dispose()` now frees the bright-pass material (inherited, a small leak gone).
- **`tests/look-three.test.js`**: every include the Look replaces must still be in three's Lambert program exactly
  once, so the next upgrade that renames one fails a test instead of quietly dropping a patch.

Looked at and left: `outputBufferType` / `setEffects` (already in r187; fixed 4 samples at full canvas size, no cap,
and an extra output pass after our finish: costs more than `post.js`); shadow changes (node-only `filterNode` /
`shadowNode`, nothing for WebGL); `BackgroundBlurGenerator` / `CubeMapGenerator` (for a blurred `scene.background`
texture; the sky is a dome); multi-bounce AO and hemisphere specular (Standard/Physical only; the game is Lambert);
`Impostor` and `LoadingScreen` (WebGPU only); `Halton` (jitter for TAA, which WebGL no longer has here);
`Float16BufferAttribute` on `Float16Array` (small saving on grass attributes, and older Safari lacks `Float16Array`).
