// node examples/card/build.mjs [out] [4x5|1x1|16x9] [palette]: a result card for a feed, as standalone HTML and SVG
import { mkdirSync, writeFileSync } from 'node:fs';
import { Plate } from '../../kit/plate.mjs';
import { format, fit, fitWrap, cardFrame, statusTrack } from '../../kit/card.mjs';
import { caps, title } from '../../kit/type.mjs';
import { feather } from '../../kit/vignettes.mjs';
import { fontCSS, usesMono } from '../../kit/export.mjs';

const OUT = process.argv[2] || 'out/card', fmt = format(process.argv[3] || '4x5'), look = process.argv[4] || 'ledger';
const card = {
  label: 'Night Railway · timetable',
  title: 'All nine ran',
  body: 'Every departure between dusk and the distant coast left on the minute, and the last train came in before the lamps went out.',
  figure: 'run 0412 · 9 of 9 · 0 late',
  steps: ['drawn', 'proofed', 'printed'],
  current: 'proofed'
};

const p = new Plate({ palette: look, width: fmt.width, height: fmt.height, grain: false });
p.title = `${card.label}: ${card.title}`;
const box = cardFrame(p), w = box.right - box.left, h = box.bottom - box.top, cx = (box.left + box.right) / 2;
const wide = fmt.width > fmt.height, textW = wide ? w * 0.56 : w, tx = wide ? box.left + textW / 2 : cx;

caps(p, card.label, tx, box.top + 34, { size: fit(card.label.toUpperCase(), 30, 20, textW, 'caps', 4), tracking: 4, ink: 2 });
const ts = fit(card.title.toUpperCase(), wide ? 104 : 132, 60, textW, 'display', 2);
title(p, card.title.toUpperCase(), tx, box.top + 70 + ts, { size: ts });

// The text block sits on the status track; the picture, one copper feather, takes the room that is left.
const trackH = 84, gap = 1.32, plume = { bend: 0.085, splits: 2, seed: 5, ink: 2, lineInk: 1, spacing: 5, weight: 1.5, swell: [0.7, 1.6] };
const body = fitWrap(card.body, 42, 30, textW, { lines: 4, balance: true }), titleBottom = box.top + 70 + ts;
const fy = wide ? titleBottom + 86 + (body.lines.length - 1) * body.size * gap + 76 : box.bottom - trackH - 60;
const by = fy - 76 - (body.lines.length - 1) * body.size * gap;
body.lines.forEach((line, i) => p.text(line, tx, by + i * body.size * gap, { size: body.size }));
p.text(card.figure, tx, fy, { size: fit(card.figure, 30, 20, textW, 'mono'), font: 'mono', fill: 'ink', ink: 2 });
if (wide) feather(p, { at: [box.left + w * 0.66, box.bottom - trackH - 60], dir: -58, length: h * 0.78, width: h * 0.19, ...plume });
else {
  const top = titleBottom + 50, bottom = by - body.size - 70, length = w * 0.8, width = w * 0.19;
  const rise = Math.max(0, Math.min(0.62, (bottom - top - width) / length)), dir = -Math.asin(rise) * 180 / Math.PI;
  feather(p, { at: [cx - length * Math.cos(Math.asin(rise)) / 2, (top + bottom) / 2 + length * rise / 2], dir, length, width, ...plume });
}
statusTrack(p, card.steps, card.current, box.left, box.bottom - trackH, w, trackH);

mkdirSync(OUT, { recursive: true });
const name = `${OUT}/card-${fmt.name}`, svg = p.svg(fontCSS({ mono: usesMono(p) }));
writeFileSync(`${name}.svg`, svg);
writeFileSync(`${name}.html`, `<!doctype html><meta charset="utf-8"><title>${p.title}</title><style>html,body{margin:0;background:${p.paper}}svg{display:block}</style>${svg}<script>window.__ready = document.fonts.ready; window.__seek = () => 0</script>`);
console.log(`${name}.html`);
console.error(`open ${name}.svg`);
