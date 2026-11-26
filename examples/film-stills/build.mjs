// node examples/film-stills/build.mjs [out]: two 1920x1080 film stills, a copper feather and a raised wing, as standalone HTML
import { mkdirSync, writeFileSync } from 'node:fs';
import { Plate } from '../../kit/plate.mjs';
import { rect } from '../../kit/geometry.mjs';
import { feather, wing } from '../../kit/vignettes.mjs';

const W = 1920, H = 1080, OUT = process.argv[2] || 'out/film-stills';
const plate = () => new Plate({ ink: '#14202b', ink2: '#a5521f', paper: '#f3ecd8', width: W, height: H, grain: false });
const copper = { ink: 2, lineInk: 1 };
const stills = {
  feather() {
    const p = plate();
    p.title = 'Engraved copper feather, film still';
    feather(p, { at: [450, 800], dir: -22, length: 1060, width: 250, bend: 0.085, splits: 2, seed: 5, ...copper, spacing: 8.5, weight: 2.1, swell: [0.7, 1.7] });
    return p.svg('');
  },
  wing() {
    const p = plate();
    p.shape(rect(0, 0, W, H), { mode: 'ruling', from: 'bottom', near: 7, far: 15, tone: 0.42, light: 'bottom', form: 0.5, swell: [0.9, 1.7], highlight: 0.1, fade: { cx: 900, cy: 560, rx: 900, ry: 520, soft: 0.75 }, outline: false, cross: false, wave: 1.2 });
    p.title = 'Engraved raised wing in copper, film still';
    wing(p, { at: [470, 860], size: 560, ...copper, spacing: 7.5, weight: 1.8 });
    return p.svg('');
  },
};
mkdirSync(OUT, { recursive: true });
for (const [name, draw] of Object.entries(stills)) {
  writeFileSync(`${OUT}/${name}.html`, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#f3ecd8}svg{display:block}</style>${draw()}<script>window.__ready = document.fonts.ready; window.__seek = () => 0</script>`);
  console.log(`${OUT}/${name}.html`);
}
