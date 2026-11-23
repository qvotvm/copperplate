# Gravure for film

Use `kit/gravure.mjs` for moving pictures, animated backgrounds and fragment shaders. Lines follow the form, swell with shade and cross only where the tone calls for them. Highlights are bare paper. Use the path-based `kit/hatch.mjs` for certificates, SVG and drawings that need editable vector strokes. Gravure produces pixel coverage in a WebGL2 fragment shader.

## Install the shader

The module has no dependencies. `GRAVURE_GLSL` is a string with the default numeric `#define` lines and all helpers. `gravureGLSL(options)` produces the same chunk with selected defaults replaced. Insert it after `#version 300 es` and `precision highp float;`, before your own functions and `main()`. The chunk declares no uniforms, textures or entry point.

```js
import { GRAVURE_GLSL, gravureGLSL, rule, engr } from '../kit/gravure.mjs';
const shader = gravureGLSL({ formPitch: 8, secondThreshold: 0.55 });
const coverage = rule(0.5, 0.2, 0.1);
const tone = engr(0.65, 0.5, 0.1, 0.25, 0.1, 0.75, 0.1);
```

The JS `rule(u, w, fw, options?)` and `engr(s, u1, f1, u2, f2, u3, f3, options?)` are pure CPU twins. They accept the same option names as the shader builder. Inputs are finite numbers; ink share `w` and tone `s` normally lie in 0..1, and `fw` is nonnegative. Options are validated, and unknown names are rejected. The builder exports its frozen defaults as `GRAVURE_DEFAULTS`.

## Parameters and defaults

| Option | Default | Meaning |
|---|---|---|
| `skyPitch` | 8 | Sky pitch at the horizon, output px at 1080 high |
| `formPitch` | 6.5 | Sphere meridian and latitude pitch |
| `cylinderPitch` | 7 | Cylinder axial ruling and horizontal courses |
| `helixPitch` | 6 | Cylinder helical family pitch |
| `planePitch` | 7 | Vertical and horizontal plane pitch |
| `waterPitch` | 11 | Base pitch used in logarithmic water spacing |
| `paperThreshold` | 0.035 | First family's tone threshold |
| `secondThreshold` | 0.5 | Second family's tone threshold |
| `thirdThreshold` | 0.8 | Third family's tone threshold |
| `primarySlope`, `secondSlope`, `thirdSlope` | 1.3, 1.55, 2 | Width growth above each threshold |
| `primaryMax`, `secondMax`, `thirdMax` | 0.8, 0.62, 0.45 | Maximum ink share of each pitch |
| `minStroke` | 0.84 | Minimum stroke footprint in current output pixels |
| `moireStart`, `moireEnd` | 0.2, 0.34 | Lines per pixel where the ruling fades to mean tone |
| `waterDepth`, `waterScale` | 0.15, 0.6 | Logarithmic water spacing constants, in scene units |
| `contourWidth` | 1.1 | Contour width in current output pixels |

`rule(u, w, fw)` takes a line-index coordinate, the ink share of its pitch and `fwidth(u)` in lines per pixel. The centre of a line is `fract(u) == 0.5`. Widths at or below 0.003 produce no ink. The half-width is `w * 0.5 / max(fw, 0.0001)`. Before enforcing the 0.42 px minimum half-width, its alpha is multiplied by `clamp(halfWidth * 2.4, 0, 1)`. Very thin strokes therefore fade instead of shimmering as opaque hairlines. Coverage has a one-pixel edge ramp.

The moire guard smoothly blends coverage to `w` from `fw = 0.2` to `0.34`. It starts at five pixels per pitch and reaches mean tone below about three pixels per pitch. This filtering uses derivatives of the current rendered image. It cannot anticipate an arbitrary later resize by a video player.

`engr` computes each width as `clamp((s - threshold) * slope, 0, maximum)` and combines the three rulings with `max`. The second family contributes only above 0.5; the third only above 0.8. The small width cutoff still applies just above a threshold. Any `s <= 0.035` remains paper with the defaults. For day, `s` is shade coverage. For night, use pale strokes on a dark plate and let `s` describe light.

## Anchor the lines

At the shot's base zoom `zb`, convert pitch to scene density:

```glsl
float linesPerSceneUnit = 1080. * zb / pitch;
vec2 p = (screenUV - .5) * vec2(aspect, 1.) / cameraZoom + cameraPosition;
float u = p.y * linesPerSceneUnit;
float fw = fwidth(u);
```

Hold `zb` fixed for the shot, even as `cameraZoom` changes. Use scene coordinates for the line phase, not screen UVs or the current zoom. Lines then move with the building and water, and their apparent pitch changes naturally with the camera. Stable line identity prevents crawling, reduces shimmer and gives a video encoder consistent structure to compress. Derivatives still change with the camera and output resolution, so the filtering remains in pixel space. Never add a new random phase every frame.

Compute coordinates and all `fwidth` values in uniform control flow before selecting a material or entering an SDF branch. Derivatives inside divergent branches are unreliable. Supply positive radii, pitches, base zoom and pixel size.

## Follow the form

| Helper | Coordinates and use |
|---|---|
| `planeCoords(p, zb)` | Returns vertical ruling index in x, horizontal in y |
| `sphereCoords(localP, radii, zb)` | Returns meridians and latitudes from `asin`, scaled by arc length; lines close up at the limb |
| `sphereNormal(localP, radii)` | Front-facing projected sphere normal for a round or slightly elliptical dome |
| `cylinderCoords(localP, radius, helixLead, zb)` | Returns axial, helical and horizontal families; local y is the axis, `helixLead` is the vertical rise across a half-turn |
| `cylinderNormal(across, radius)` | Normal from the `asin` coordinate across the cylinder |
| `skyCoord(height, graduation, zb)` | Graduated horizontal ruling, denser near the horizon; positive `graduation` controls the rate |
| `waterCoord(depth, zb)` | `cW * log(1 + depth / d0)`, with `cW = 1080 * zb / waterPitch * waterScale` and `d0 = waterDepth` |
| `formShade(normal, light, lit, shaded)` | Diffuse directional light mapped from the lit tone to the shade tone |

Rotate points and normals into the object's frame for an angled cylinder. Translate the points by the object's centre before calling a form helper. Use sphere meridians as the first family and latitudes as the second, then an offset meridian family for deepest shade. Use the normal and one explicit light direction to set tone. A darker shade side then acquires the cross family automatically.

## Clouds, sun, water and paper

`cloudBank(p, centre, width, radius, seed)` joins seven deterministic puffs onto a flat base. Negative distance is inside. `cloudTone` takes the same arguments followed by `night`, a bool. In day, the top stays paper against the ruled sky and the underside swells. At night, the upper rim receives pale ink. Blend that tone into the sky with an anti-aliased bank mask, keeping the sky's ruling coordinates through the bank.

`sunburst(localP, radius, longRay, shortRay, count, px, zb)` returns coverage for a lightly ruled disc, a contour and alternating long/short rays. Use a positive even ray count, and ray endpoints greater than `radius * 1.32`. Each ray tapers to zero at its endpoint. Evaluate the helper outside divergent branches, as it computes a derivative for the disc. For a moon, use an anti-aliased filled disc on the night plate.

`reflectionPoint(p, uWater, slip)` mirrors y across a horizon at zero and slips x sideways with a fixed hash of the water line index. `reflectionGate(x, uWater, zb)` supplies a smooth noise gate per line. Sample reflected silhouettes at the slipped point, then swell the original water ruling and break its reflected tone into dashes with the gate. Reflections use the water's lines; they do not add a separately scrolling texture.

`contour(distance, px)` draws one anti-aliased line on a signed distance, default width 1.1 px. Pass `px = 1 / (outputHeight * cameraZoom)` when distances are in scene units. Combine contours with the ruling using `max`, and avoid outlining every distant roof. `paperGrain(outputPixel)` is a static hash in -0.5..0.5 with no time input. The example uses amplitude 0.009. Moving grain spends bitrate and can hide the fine cuts.

## Render the study

Open `examples/gravure/index.html?look=day&t=4` or `?look=night&t=4` in a WebGL2 browser. It is standalone, includes the default shader verbatim and requests no network resources. `window.ready` and `window.__ready` resolve after shader compilation and the first draw. Both `window.__frame(t)` and `window.__seek(t)` take seconds and draw synchronously. Seeking backward reconstructs the same image. Time drives a gentle camera pan and zoom; there is no animation clock or per-frame noise. Resize redraws the current time.

```sh
node scripts/render.mjs examples/gravure/index.html out/gravure.png --width 1920 --height 1080 --time 4
node scripts/render.mjs examples/gravure/index.html out/gravure.mp4 --width 1920 --height 1080 --fps 30 --duration 12
node scripts/render.mjs "file://$(pwd)/examples/gravure/index.html?look=night" out/gravure-night.png --width 1920 --height 1080 --time 4
```

The existing renderer uses `__seek`, so PNG and MP4 exports work with its normal interface. For a night export, pass a local file URL with `?look=night` as above. The local browser helper uses software WebGL for headless shader rendering. `CHROME_PATH` overrides Chrome discovery. If Chrome or WebGL2 cannot run, report that limit and retain the source; do not claim an unrendered frame passed.

The embedded chunk is checked against `GRAVURE_GLSL` by the tests. After changing the module, refresh it with:

```sh
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';
import { GRAVURE_GLSL } from './kit/gravure.mjs';
const file = 'examples/gravure/index.html';
const html = readFileSync(file, 'utf8');
writeFileSync(file, html.replace(/(<script id="gravure-glsl" type="x-shader\/x-fragment">)\n[\s\S]*?<\/script>/,
  (_, open) => open + '\n' + GRAVURE_GLSL + '\n</script>'));
JS
```

The harbor study at `examples/gravure-harbor/index.html?look=dusk` uses the same helpers for a lighthouse, moored boat, masonry, rope coils and gulls. Use `?look=night` for pale ink on a dark plate. It exposes the same ready and seek hooks.

The hall study accepts `?flat=1` with either look. It keeps the camera, scene, light and tone, then uses `flatEngr(s, u, fw)` with the horizontal plane coordinate throughout. Only the primary tone-to-width curve contributes; contours and crossing families are omitted. The JS twin accepts the same options as `engr`.

## Check the phone encode

```sh
node scripts/render.mjs "file://$(pwd)/examples/gravure/index.html?flat=1" out/gravure-flat.mp4 --width 1920 --height 1080 --fps 30 --duration 12
node scripts/phone-check.mjs out/gravure.mp4 --baseline out/gravure-flat.mp4 --strict --times 0,3,6,9,11.9 --out out/gravure-phone
node scripts/phone-check.mjs out/frames --fps 30 --times 0,3,6 --out out/frames-phone
```

`--baseline` takes the flat MP4 of the same shot, dimensions and timing. Both inputs are encoded and sampled identically. Baseline artifacts live in the output's `baseline/` directory. Each JSON frame records `aliasingIndex`, `baselineAliasingIndex`, `delta` (gravure minus baseline) and `pass`. `--strict` exits nonzero if any gravure score is above 6 or above its baseline; without a baseline it enforces only the absolute limit. A failed comparison still retains its JSON and images.

The second form reads PNG files in numeric filename order; use zero-padded sequential names and one resolution. `--fps` is required for a sequence and supplies its input frame rate. MP4 timestamps retain their source timing. All requested times must be within the encoded clip. `FFMPEG_PATH` overrides the ffmpeg executable. No npm packages are used.

The script re-encodes with libx264, High profile, a 5 Mbit/s target, `maxrate 5M`, `bufsize 10M`, yuv420p and no audio. This is a repeatable X-style stress encode, not a promise about a platform's future transcodes. Odd source dimensions receive at most one padding pixel. It retains `phone-5m.mp4`, extracts each requested frame, and writes aspect-preserving 1170 px and 390 px bilinear PNGs. The contact sheet has one row per requested time in argument order, with the 1170 px image on the left and the 390 px image at its actual size on the right. The JSON lists the matching filenames and full-precision indices.

The aliasing index is the mean absolute difference across RGB bytes between a 390 px area downscale and a 390 px bilinear downscale of the same encoded frame, on a 0..255 scale. Lower is better. It measures resize sensitivity, not temporal shimmer or overall engraving quality.

Use these pass criteria for a local review:

1. Every sampled frame scores no higher than the same shot drawn with one flat horizontal ruling, measured with the same command. Full-frame line work at 1080p rarely scores below 3; the absolute value depends on how much of the frame is ruled. As a reference, a 28-second lagoon film moved from 8.2 to 3.9 on its night frame and from 6.2 to 4.0 on its last frame when the flat ruling was replaced by this module, while a mostly paper day frame stayed near 4.5. Treat anything above 6 as a flag to inspect closely.
2. At both phone widths, contours remain readable and sky, limbs and water show no broad moire bands or broken hairline patterns.
3. During playback of the encoded camera move, lines stay attached to forms without crawling, flashing or reversing apparent direction. Check the densest horizon and deepest crosshatching as well as the first frame.

A low index does not waive the visual checks. If a frame scores higher than its flat-ruled baseline or above 6, increase pitches, simplify the third family or strengthen filtering for the actual delivery size, then re-encode and measure again. Retain the original module defaults unless the shot calls for an explicit override.

## Engrave an image

`kit/gravure-image.mjs` engraves a raster: a photo, a scan or a generated plate. The image supplies tone only. Line work comes from the same `engr` rulings, with three families, the form field taken from a blurred copy of the image, and the same paper grain.

```sh
node scripts/gravure-image.mjs in.png out.png                 # white line on deep, 1080 high
node scripts/gravure-image.mjs in.jpg out.png --mode day      # ink on ivory
node scripts/gravure-image.mjs in.jpg out.png --palette box   # paper and line from kit/palette.mjs
node scripts/gravure-image.mjs plate.png out.png --no-lift    # source is already bright line work
node scripts/gravure-image.mjs in.png out.html                # standalone page for render.mjs or film
```

Before ruling, `levels(lum)` sets a black point and a white point at the 2nd and 99.5th percentiles. When the 75th percentile still sits below 0.45 after the stretch, a gamma lifts it to 0.45, clamped to 0.45..1. A dark warm photo opens up instead of keeping only its highlights. A bright plate keeps gamma 1. `lift(l, levels)` is the CPU twin of the shader's `liftTone`. Tone is sampled from mip 2.2, so fine hatching in the source does not beat against our rulings. Source text and numbers do not survive this pass, and should not be asked of it.

`--palette` (or `imageGravurePage(src, { palette })`) takes a preset name from `kit/palette.mjs` or `{ paper, ink }`. The lighter of the two decides the tone map: `night`, `box` and `frost` cut a light line into dark paper, `bond` and `ledger` print dark ink on a light sheet. A `--mode` that contradicts the palette is an error. A day palette prints a dark source as a dense inked field, so give it a light source or stay with a night palette. The second ink is not used here: an image plate is one line on one paper. `imageTones({ mode, palette })` returns `{ paper, ink, night }` for a page that sets its own background.

If the output is public, record the source next to it: model or camera, prompt, date and what was changed. Say "generated and engraved with copperplate", not "drawn".
