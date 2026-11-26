# Copperplate

Copper-plate engraving in code: your agent turns one line into an engraved certificate, a vignette, a film still or a gravure for moving pictures.

![Six engravings: two stock certificates, a copper wing, a domed hall at night, a harbor at dusk and a feather](assets/gallery.jpg)

```sh
npx skills add qvotvm/copperplate
```

Select your agent in the installer, or install directly:

```sh
npx skills add qvotvm/copperplate --agent claude-code --global
npx skills add qvotvm/copperplate --agent codex --global
npx skills add qvotvm/copperplate --agent hermes-agent --global
```

Or without the installer, for Claude Code:

```sh
git clone https://github.com/qvotvm/copperplate ~/.claude/skills/copperplate
```

## Ask for a plate

| you want | ask in Claude Code |
|---|---|
| a certificate | `/copperplate a 1920s railroad that only runs at night` |
| a film still | `/copperplate a raised wing in copper and black, 16:9 still` |
| a photo, engraved | `/copperplate engrave harbor.jpg as a night gravure` |

In Codex, start with `$copperplate` instead of `/copperplate`. In Hermes, write `Use the copperplate skill to` and the same request.

The agent writes the specification and the drawing. The kit produces engine-turned borders, shaded lettering and hatched vignettes in one or two inks. Outputs are standalone HTML and SVG, with local PNG and silent MP4 exports. Every certificate is marked as a specimen. The skill creates fictional artwork, not real securities.

![A certificate drawn stroke by stroke](assets/draw-on.gif)

## Try it without an agent

Node.js 22+ is enough for this. No npm install, no network, no API keys.

```sh
git clone https://github.com/qvotvm/copperplate && cd copperplate
node scripts/build.mjs examples/night-railway/spec.json out/railway
open out/railway.svg
```

The build takes under a second and writes `out/railway.html` and `out/railway.svg`, fonts included. `examples/gravure/index.html` opens in a browser as it is.

| step | needs |
|---|---|
| build a certificate, the film stills or a card, engrave a photo to HTML, run the tests | Node.js 22+ |
| audit, inspect, PNG export | Chrome or Chromium |
| MP4 export, phone check | Chrome and ffmpeg |

Set `CHROME_PATH` or `FFMPEG_PATH` if executable discovery needs an override. Fonts are bundled.

From the installed skill folder or a local checkout:

```sh
node scripts/audit.mjs out/railway.html --out out/railway.audit.json
node scripts/render.mjs out/railway.html out/railway.png --scale 2
node scripts/render.mjs out/railway.html out/railway.mp4 --duration 15
```

The tests run offline and without Chrome. To rebuild and verify the seven certificate examples:

```sh
node --test scripts/*.test.mjs
node scripts/build-examples.mjs
node scripts/verify.mjs
```

`verify.mjs` needs Chrome; without it the script says `NOT VERIFIED` and exits with code 2.

Read the [skill instructions](SKILL.md), [kit API](references/kit.md), [vignette vocabulary](references/vignettes.md) and [engraving study](references/engraving-study/README.md). Generated certificate examples and videos are not stored in the repository.

## Vignettes and film stills

`feather()` and `wing()` in the [vignette kit](kit/vignettes.mjs) draw a single feather and a full wing in two inks: barbs in the second ink, outlines in the first. The [film stills example](examples/film-stills/build.mjs) prints a copper feather and a raised wing at 1920 x 1080, the same way the stills for an image-to-video model were made.

```sh
node examples/film-stills/build.mjs out/film-stills
node scripts/render.mjs out/film-stills/wing.html out/film-stills/wing.png --width 1920 --height 1080
```

Read [feather and wing](references/vignettes.md#feather-and-wing) for the parameters and the spacing to use on large plates.

## Engrave a photo

`scripts/gravure-image.mjs` turns a photo or a render into a ruled engraving, in day or night mode and in any palette from [kit/palette.mjs](kit/palette.mjs): `bond`, `night`, `box`, `frost`, `ledger`.

```sh
node scripts/gravure-image.mjs harbor.jpg out/harbor.html --mode night
node scripts/gravure-image.mjs harbor.jpg out/harbor.png --palette ledger --height 1080
```

## Cards for a feed

![A result card in three formats: 4x5 and 1x1 on ivory, 16x9 on night paper](assets/card.jpg)

[kit/card.mjs](kit/card.mjs) lays out a result card in 4x5, 1x1 or 16x9: a quiet engine-turned frame, text that is measured before it is set, and a status track. The same palettes set its paper and inks. The [card example](examples/card/build.mjs) takes an output folder, a format and a palette:

```sh
node examples/card/build.mjs out/card 4x5
node examples/card/build.mjs out/card 16x9 night
node scripts/render.mjs out/card/card-4x5.html out/card/card-4x5.png --width 1080 --height 1350
```

Read the [kit API](references/kit.md) for the palettes and the card layout.

## Gravure for film

![Flat ruling at left and gravure at right, day above and night below](assets/gravure-before-after.jpg)

Engrave moving pictures with the [gravure module](kit/gravure.mjs).
Lines follow the form, swell in shade and stay attached as the camera moves.
The standalone WebGL2 study draws a domed hall, clouds and water in day or night.
A second study draws a harbor lighthouse, moored boat, rope coils and gulls at dusk or night.
Read the [technique and phone checks](references/gravure.md) before exporting a film.

```sh
node scripts/render.mjs examples/gravure/index.html out/gravure.png --width 1920 --height 1080 --time 4
node scripts/render.mjs examples/gravure/index.html out/gravure.mp4 --width 1920 --height 1080 --duration 12
node scripts/render.mjs examples/gravure-harbor/index.html out/gravure-harbor.png --width 1920 --height 1080 --time 4
node scripts/render.mjs "file://$(pwd)/examples/gravure/index.html?flat=1" out/gravure-flat.mp4 --width 1920 --height 1080 --duration 12
node scripts/phone-check.mjs out/gravure.mp4 --baseline out/gravure-flat.mp4 --strict --times 0,3,6,9 --out out/gravure-phone
```

## Boxes

Build, close, open and remove engraved isometric boxes with the [boxes module](kit/boxes.mjs), in SVG or three.js.

```sh
node examples/boxes/build.mjs
node scripts/render.mjs out/boxes/plate.html out/boxes/plate.png
```

The functions are listed in [references/kit.md](references/kit.md#boxes).

inspired by @instabox_sh

Code and drawings are [MIT](LICENSE). The bundled fonts (EB Garamond, Abril Fatface, Pinyon Script, Martian Mono) retain their [SIL Open Font License](assets/fonts/OFL.txt).
