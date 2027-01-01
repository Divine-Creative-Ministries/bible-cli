/**
 * Pack the verse times that align.py found into the one small file there is per voice.
 *
 *   node scripts/narration/build-timings.mjs <align output dir> <voice>
 *
 * packages/scripture/timings/<voice>.json is { "<book>": ["<chapter 1>", "<chapter 2>", …] }. A chapter is
 * numbers in tenths of a second: how long it runs, then how long after the verse before it each
 * verse starts. A dash stands for a verse this translation doesn't have.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [from, voice] = process.argv.slice(2);
if (!from || !voice) throw new Error('usage: build-timings.mjs <align output dir> <voice>');
const here = dirname(fileURLToPath(import.meta.url));

const out = {};
let chapters = 0;
for (const file of readdirSync(from).sort()) {
  const m = /^(\d\d)_(\d{3})\.json$/.exec(file);
  if (!m) continue;
  const { dur, starts } = JSON.parse(readFileSync(join(from, file), 'utf8'));
  const at = new Map(starts.map(([verse, start]) => [verse, Math.round(start * 10)]));
  const cells = [Math.round(dur * 10)];
  let last = 0;
  for (let v = 1; v <= Math.max(...at.keys()); v++) {
    const t = at.get(v);
    if (t === undefined) {
      cells.push('-');
      continue;
    }
    if (t < last) throw new Error(`${file}: verse ${v} starts before the one ahead of it`);
    cells.push(t - last);
    last = t;
  }
  (out[Number(m[1])] ??= [])[Number(m[2]) - 1] = cells.join(' ');
  chapters++;
}
const timings = join(here, '../../../../packages/scripture/timings');
mkdirSync(timings, { recursive: true });
writeFileSync(join(timings, `${voice}.json`), `${JSON.stringify(out, null, 0).replaceAll('],', '],\n')}\n`);
console.log(`${chapters} of 1189 chapters`);
