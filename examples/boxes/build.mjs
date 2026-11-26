import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { writeCertificate } from '../../kit/export.mjs';
import { plate } from './plate.mjs';
const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');

// Browsers refuse module imports and fonts from file pages, so the standalone copy of a page carries every module
// it imports as a data URL in its import map, with relative imports rewritten to those keys, and every font inline.
export function standalone(page = resolve(here, 'index.html')) {
  const dir = dirname(page), html = readFileSync(page, 'utf8');
  const mapTag = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html), entryTag = /<script type="module" src="([^"]+)"><\/script>/.exec(html);
  if (!mapTag || !entryTag) throw new Error('The page needs an import map and one module script with a src');
  const bare = Object.fromEntries(Object.entries(JSON.parse(mapTag[1]).imports).map(([k, v]) => [k, resolve(dir, v)]));
  const keys = new Map(), imports = {};
  const visit = file => {
    if (keys.has(file)) return keys.get(file);
    const key = `copperplate/${relative(root, file).split(sep).join('/')}`;
    keys.set(file, key);
    const source = readFileSync(file, 'utf8').replace(/(\bfrom\s*|\bimport\s*)(['"])([^'"]+)\2/g, (_, lead, quote, spec) => {
      const target = bare[spec] ?? (spec.startsWith('.') ? resolve(dirname(file), spec) : null);
      if (!target) throw new Error(`Cannot resolve ${spec} from ${relative(root, file)}`);
      return `${lead}${quote}${visit(target)}${quote}`;
    });
    imports[key] = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
    return key;
  };
  const entry = visit(resolve(dir, entryTag[1]));
  return html.replace(mapTag[0], () => `<script type="importmap">${JSON.stringify({ imports })}</script>`)
    .replace(entryTag[0], () => `<script type="module">import '${entry}';</script>`)
    .replace(/url\((['"]?)([^'")]+\.woff2)\1\)/g, (_, q, font) => `url(data:font/woff2;base64,${readFileSync(resolve(dir, font)).toString('base64')})`);
}
export function build(out = resolve(root, 'out/boxes')) {
  mkdirSync(out, { recursive: true });
  writeFileSync(resolve(out, 'index.html'), standalone());
  return { page: resolve(out, 'index.html'), ...writeCertificate(plate(), resolve(out, 'plate')) };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) console.log(JSON.stringify(build(process.argv[2] && resolve(process.argv[2]))));
