/**
 * Draws the pictures in the two READMEs: this one's in docs/readme, and the public CLI's in apps/bible-cli/docs/readme.
 *
 *   npm run readme:pictures               all of them
 *   npm run readme:pictures -- hero word  the ones with these in their names
 *
 * Each card is a small page in cards.mjs, photographed at twice its size by Chrome. Its numbers come from numbers.mjs.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { cards } from './cards.mjs';
import { css } from './look.mjs';

const sharp = createRequire(import.meta.url)('sharp');
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const root = fileURLToPath(new URL('../../', import.meta.url));
const wanted = process.argv.slice(2);
const work = mkdtempSync(join(tmpdir(), 'readme-'));
let made = 0;

/** Six at a time, whichever pictures they're for. With more, one now and then can't start, so each may try twice. */
let free = 6;
const waiting = [];
async function chrome(args) {
  if (free) free--;
  else await new Promise((go) => waiting.push(go));
  const open = () => promisify(execFile)(CHROME, args);
  try { await open().catch(open); }
  finally { if (waiting.length) waiting.shift()(); else free++; }
}

async function photograph(name, html, height) {
  const id = String(made++), page = join(work, id + '.html'), out = join(work, id + '.png');
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>${css}</style>${html}`);
  await chrome(['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--no-first-run', `--user-data-dir=${join(work, 'chrome' + id)}`,
    '--default-background-color=00000000', '--force-device-scale-factor=2', `--window-size=880,${height + 200}`, '--virtual-time-budget=1500', `--screenshot=${out}`, 'file://' + page]);
  // Chrome's window can come out shorter than it was asked for, so it's asked for more, and the card is cut out of it
  const cut = sharp(await sharp(out).extract({ left: 0, top: 0, width: 1760, height: height * 2 }).ensureAlpha().raw().toBuffer(), { raw: { width: 1760, height: height * 2, channels: 4 } });
  const foot = await cut.clone().extract({ left: 880, top: height * 2 - 3, width: 1, height: 1 }).raw().toBuffer();
  if (foot[3] !== 255) throw Error(`The foot of ${name} is missing`);
  return cut;
}

async function draw({ to, height, html, frames, still }) {
  const file = join(root, to + '.webp');
  mkdirSync(join(file, '..'), { recursive: true });
  if (!frames) await (await photograph(to, html, height)).webp({ quality: 84, alphaQuality: 90, effort: 6 }).toFile(file);
  else {
    // the frames one under the other, which is how sharp takes an animation
    const shots = [];
    for (let i = 0; i < frames.length; i += 6) shots.push(...(await Promise.all(frames.slice(i, i + 6).map((f) => photograph(to, f.html, height)))));
    const raw = await Promise.all(shots.map((s) => s.raw().toBuffer()));
    await sharp(Buffer.concat(raw), { raw: { width: 1760, height: height * 2 * raw.length, channels: 4, pageHeight: height * 2 }, limitInputPixels: false })
      .webp({ quality: 80, alphaQuality: 90, effort: 4, loop: 0, delay: frames.map((f) => Math.round(f.ms)), minSize: true, mixed: true }).toFile(file);
    // one frame by itself, for anybody who has asked their computer for less motion
    await shots[still].webp({ quality: 84, alphaQuality: 90, effort: 6 }).toFile(join(root, to + '-still.webp'));
  }
  console.log(`${to}.webp  ${Math.round(statSync(file).size / 1024)} KB`);
}

const list = cards.filter((c) => !wanted.length || wanted.some((w) => c.to.includes(w)));
const each = async () => { while (list.length) await draw(list.shift()); };
try { await Promise.all(Array.from({ length: Math.min(5, availableParallelism()) }, each)); }
finally { rmSync(work, { recursive: true, force: true }); }
