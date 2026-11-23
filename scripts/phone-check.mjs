import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

async function ffmpeg(args) {
  const child = spawn(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  const chunks = []; let errors = '';
  child.stdout.on('data', chunk => chunks.push(chunk));
  child.stderr.on('data', chunk => { errors = (errors + chunk).slice(-16000); });
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`ffmpeg failed (${code}): ${errors}`)));
  });
}
const concatPath = file => {
  if (/[\r\n]/.test(file)) throw new Error('PNG filenames must not contain newlines');
  return `file '${file.replaceAll("'", "'\\''")}'`;
};

async function measure(input, { fps, times, out, label }) {
  if (!Array.isArray(times) || !times.length || times.some(t => !Number.isFinite(t) || t < 0)) throw new Error('Supply nonnegative, finite times in seconds');
  if (fps !== undefined && !(Number.isFinite(fps) && fps > 0)) throw new Error('fps must be positive and finite');
  const source = resolve(input), destination = resolve(out), sequence = statSync(source).isDirectory();
  if (sequence && fps === undefined) throw new Error('PNG sequences require --fps');
  if (!sequence && !/\.mp4$/i.test(source)) throw new Error('Input must be an MP4 or a directory of PNG frames');
  const encoded = join(destination, 'phone-5m.mp4');
  if (source === encoded) throw new Error('Input must differ from the encoded output');
  mkdirSync(destination, { recursive: true });
  const temp = mkdtempSync(join(tmpdir(), 'copperplate-phone-'));
  try {
    let inputArgs = ['-i', source];
    if (sequence) {
      const files = readdirSync(source, { withFileTypes: true }).filter(f => f.isFile() && /\.png$/i.test(f.name))
        .map(f => f.name).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }) || a.localeCompare(b, 'en'));
      if (!files.length) throw new Error('PNG sequence directory is empty');
      const list = join(temp, 'input.ffconcat');
      writeFileSync(list, 'ffconcat version 1.0\n' + files.map(f => concatPath(join(source, f))).join('\n') + '\n');
      inputArgs = ['-r', String(fps), '-f', 'concat', '-safe', '0', '-i', list];
    }
    // Add at most one padding pixel per edge for yuv420p, keeping the source lines intact.
    await ffmpeg([...inputArgs, '-map', '0:v:0', '-an', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2',
      '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'medium', '-b:v', '5M', '-maxrate', '5M', '-bufsize', '10M',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', encoded]);
    const frames = [], rows = [];
    for (const [index, time] of times.entries()) {
      const stem = `frame-${String(index + 1).padStart(3, '0')}-t${time.toFixed(6)}`;
      const original = `${stem}.png`, device = `${stem}-1170.png`, worst = `${stem}-390.png`;
      const frame = await ffmpeg(['-ss', String(time), '-i', encoded, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', 'pipe:1']);
      if (!frame.length) throw new Error(`No frame at ${time}s; choose a time inside the clip`);
      const originalPath = join(destination, original); writeFileSync(originalPath, frame);
      const scale = (width, flags, outputArgs) => ffmpeg(['-i', originalPath, '-frames:v', '1', '-vf', `scale=${width}:-1:flags=${flags}`, ...outputArgs]);
      await scale(1170, 'bilinear', [join(destination, device)]);
      await scale(390, 'bilinear', [join(destination, worst)]);
      const bilinear = await scale(390, 'bilinear', ['-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1']);
      const area = await scale(390, 'area', ['-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1']);
      if (!bilinear.length || bilinear.length !== area.length) throw new Error('Downscaled frame dimensions differ');
      let difference = 0;
      for (let i = 0; i < area.length; i++) difference += Math.abs(area[i] - bilinear[i]);
      const aliasingIndex = difference / area.length;
      const height = readFileSync(join(destination, device)).readUInt32BE(20), row = join(temp, `row-${index}.png`);
      await ffmpeg(['-i', join(destination, device), '-i', join(destination, worst), '-filter_complex',
        `[1:v]pad=390:${height}:0:0:color=0xddd7c8[small];[0:v][small]hstack=inputs=2[row]`, '-map', '[row]', '-frames:v', '1', row]);
      rows.push(row);
      frames.push({ time, aliasingIndex, original, device, worst });
      console.log(`${label} t=${time}s aliasing index=${aliasingIndex.toFixed(4)} / 255`);
    }
    const list = join(temp, 'contact.ffconcat');
    writeFileSync(list, 'ffconcat version 1.0\n' + rows.map(concatPath).join('\n') + '\n');
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-vf', `tile=1x${rows.length}:padding=12:margin=12:color=0xddd7c8`,
      '-frames:v', '1', join(destination, 'contact-sheet.png')]);
    const result = { encoded: 'phone-5m.mp4', contactSheet: 'contact-sheet.png', frames };
    writeFileSync(join(destination, 'phone-check.json'), JSON.stringify(result, null, 2) + '\n');
    return result;
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

export function compareFrames(frames, baselineFrames) {
  if (baselineFrames && (baselineFrames.length !== frames.length || frames.some((f, i) => f.time !== baselineFrames[i].time))) {
    throw new Error('Baseline sample times must match the gravure sample times');
  }
  return frames.map((frame, i) => {
    const baselineAliasingIndex = baselineFrames?.[i].aliasingIndex;
    const delta = baselineAliasingIndex === undefined ? undefined : frame.aliasingIndex - baselineAliasingIndex;
    return { ...frame, ...(delta === undefined ? {} : { baselineAliasingIndex, delta }),
      pass: frame.aliasingIndex <= 6 && (delta === undefined || delta <= 0) };
  });
}

export async function phoneCheck(input, { fps, times, out = 'out/phone-check', baseline, strict = false } = {}) {
  const destination = resolve(out), source = resolve(input);
  if (baseline) {
    if (!/\.mp4$/i.test(baseline) || !statSync(resolve(baseline)).isFile()) throw new Error('Baseline must be an MP4 file');
    if ([join(destination, 'phone-5m.mp4'), join(destination, 'baseline/phone-5m.mp4')].includes(resolve(baseline))) {
      throw new Error('Baseline input must differ from encoded outputs');
    }
    if (source === join(destination, 'baseline/phone-5m.mp4')) throw new Error('Input must differ from the baseline output');
  }
  const result = await measure(input, { fps, times, out: destination, label: 'gravure' });
  const reference = baseline ? await measure(baseline, { times, out: join(destination, 'baseline'), label: 'baseline' }) : undefined;
  if (reference) for (let i = 0; i < result.frames.length; i++) {
    const dimensions = (folder, frame) => readFileSync(join(folder, frame.original)).subarray(16, 24);
    if (!dimensions(destination, result.frames[i]).equals(dimensions(join(destination, 'baseline'), reference.frames[i]))) {
      throw new Error('Baseline and gravure frame dimensions must match');
    }
  }
  result.frames = compareFrames(result.frames, reference?.frames);
  result.pass = result.frames.every(frame => frame.pass);
  result.baseline = reference ? { input: resolve(baseline), directory: 'baseline', ...reference } : null;
  for (const frame of result.frames) {
    console.log(`t=${frame.time}s gravure=${frame.aliasingIndex.toFixed(4)}` +
      (reference ? ` baseline=${frame.baselineAliasingIndex.toFixed(4)} delta=${frame.delta >= 0 ? '+' : ''}${frame.delta.toFixed(4)}` : '') +
      ` ${frame.pass ? 'PASS' : 'FAIL'}`);
  }
  writeFileSync(join(destination, 'phone-check.json'), JSON.stringify(result, null, 2) + '\n');
  if (strict && !result.pass) throw new Error(`Strict phone check failed; see ${join(destination, 'phone-check.json')}`);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [input, ...args] = process.argv.slice(2), options = {};
  try {
    if (!input || input === '--help') {
      console.log('Usage: node scripts/phone-check.mjs input.mp4|frames-dir --times 0,2,4 [--fps 30 --baseline flat.mp4 --strict --out out/phone-check]');
      if (!input) process.exitCode = 1;
    } else {
      for (let i = 0; i < args.length; i++) {
        const key = args[i];
        if (key === '--strict') { options.strict = true; continue; }
        if (!['--fps', '--times', '--out', '--baseline'].includes(key)) throw new Error(`Unknown option ${key}`);
        const value = args[++i];
        if (value === undefined || value.startsWith('--')) throw new Error(`Missing value for ${key}`);
        if (key === '--fps') options.fps = Number(value);
        else if (key === '--out') options.out = value;
        else if (key === '--baseline') options.baseline = value;
        else {
          if (value.split(',').some(v => !v.trim())) throw new Error('Times must be a comma-separated list of seconds');
          options.times = value.split(',').map(Number);
        }
      }
      await phoneCheck(input, options);
    }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
