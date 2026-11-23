# Copperplate

Create fictional engraved stock certificates from a one-line company description.

```sh
npx skills add qvotvm/copperplate
```

Select your agent in the installer, or install directly:

```sh
npx skills add qvotvm/copperplate --agent claude-code --global
npx skills add qvotvm/copperplate --agent codex --global
npx skills add qvotvm/copperplate --agent hermes-agent --global
```

![Fictional Nocturne Railway certificate](assets/preview.png)

In Claude Code, ask `/copperplate a 1920s railroad that only runs at night`.
In Codex, ask `$copperplate a 1920s railroad that only runs at night`.
In Hermes, ask `Use the copperplate skill to draw a certificate for a 1920s railroad that only runs at night`.

The agent writes the company specification and drawing. The kit produces engine-turned borders, shaded lettering and a hatched vignette in one or two inks. Outputs are standalone HTML and SVG, with local PNG and silent MP4 exports. Every certificate is marked as a specimen. The skill creates fictional artwork, not real securities.

Node.js 22+ is required. Install Chrome or Chromium for audits and PNG exports, and ffmpeg for MP4. There are no npm dependencies or API keys. Fonts are bundled. Set `CHROME_PATH` or `FFMPEG_PATH` if executable discovery needs an override.

From the installed skill folder or a local checkout:

```sh
node scripts/build.mjs examples/night-railway/spec.json out/railway
node scripts/audit.mjs out/railway.html --out out/railway.audit.json
node scripts/render.mjs out/railway.html out/railway.png --scale 2
node scripts/render.mjs out/railway.html out/railway.mp4 --duration 15
```

To rebuild and verify all seven source examples:

```sh
node --test scripts/*.test.mjs
node scripts/build-examples.mjs
node scripts/verify.mjs
```

Read the [skill instructions](SKILL.md), [kit API](references/kit.md), [vignette vocabulary](references/vignettes.md) and [engraving study](references/engraving-study/README.md). Generated certificate examples and videos are not stored in the repository.

## Vignettes and film stills

`feather()` and `wing()` in the [vignette kit](kit/vignettes.mjs) draw a single feather and a full wing in two inks: barbs in the second ink, outlines in the first. The [film stills example](examples/film-stills/build.mjs) prints a copper feather and a raised wing at 1920 x 1080, the same way the stills for an image-to-video model were made.

```sh
node examples/film-stills/build.mjs out/film-stills
node scripts/render.mjs out/film-stills/wing.html out/film-stills/wing.png --width 1920 --height 1080
```

Read [feather and wing](references/vignettes.md#feather-and-wing) for the parameters and the spacing to use on large plates.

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


Code and drawings are [MIT](LICENSE). Bundled fonts retain their [SIL Open Font License](assets/fonts/OFL.txt).
