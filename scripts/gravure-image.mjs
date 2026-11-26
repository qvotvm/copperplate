// node scripts/gravure-image.mjs in.png|in.jpg out.png|out.html [--mode night|day] [--palette name] [--height 1080] [--width W] [--no-lift]
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, resolve } from 'node:path';
import { imageGravurePage } from '../kit/gravure-image.mjs';
import { render } from './render.mjs';

export function imageSize(buf) {
  if (buf.readUInt32BE(0) === 0x89504e47) return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf[0] === 0xff && buf[1] === 0xd8) for (let i = 2; i < buf.length - 9;) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
    i += 2 + len;
  }
  throw new Error('Only PNG and JPEG inputs are supported');
}

const [input, output, ...args] = process.argv.slice(2);
if (!input || !output) { console.error('Usage: node scripts/gravure-image.mjs in.png out.png|out.html [--mode night|day] [--palette name] [--height 1080] [--width W] [--no-lift]'); process.exit(1); }
try {
const opt = { height: 1080, lift: true };
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--no-lift') opt.lift = false;
  else if (['--mode', '--palette'].includes(args[i])) opt[args[i].slice(2)] = args[++i];
  else if (['--height', '--width'].includes(args[i])) opt[args[i].slice(2)] = Number(args[++i]);
  else throw new Error(`Unknown option ${args[i]}`);
}
const buf = readFileSync(input), size = imageSize(buf);
const mime = extname(input).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
const html = imageGravurePage(`data:${mime};base64,${buf.toString('base64')}`, { mode: opt.mode, palette: opt.palette, lift: opt.lift });
if (output.endsWith('.html')) { writeFileSync(output, html); console.log(output); }
else {
  const dir = mkdtempSync(join(tmpdir(), 'gravure-image-')), page = join(dir, 'page.html');
  try {
    writeFileSync(page, html);
    const width = opt.width ?? Math.round(size.width * opt.height / size.height);
    await render(page, resolve(output), { width, height: opt.height });
    console.log(JSON.stringify({ output, width, height: opt.height, lift: opt.lift }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
} catch (e) { console.error(e.code === 'ENOENT' ? `File not found: ${e.path ?? input}` : e.message); process.exit(1); }
