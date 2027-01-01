/**
 * How often a photographed page is found. It runs the app's own code on pages made up from the packs, with
 * the slips a camera makes: letters misread, words missed, verse numbers and titles left in, lines broken anywhere.
 *
 *   node packages/scripture/tools/page/score.mjs <search pack> <BSB pack> <any translation's pack>… [--misses]
 */
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const { outputFiles } = await build({
  stdin: { contents: "export { findPage } from './page.ts'; export { setPacks } from './packs.ts';", resolveDir: fileURLToPath(new URL('../../src', import.meta.url)) },
  bundle: true,
  format: 'esm',
  write: false,
});
const { findPage, setPacks } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);

const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const open = (f) => new DatabaseSync(f, { readOnly: true });
const [search, bsb, ...others] = files.map(open);
const lend = (db) => ({ getAllAsync: async (sql, ...args) => db.prepare(sql).all(...args), getFirstAsync: async (sql, ...args) => db.prepare(sql).get(...args) ?? null });
setPacks({ installed: () => true, open: async (id) => lend(id === 'search' ? search : bsb) });

// the same pages every time
let seed = 7;
const random = () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (n) => Math.floor(random() * n);

const slip = (w) => {
  const r = random();
  if (r < 0.02) return '';
  if (r > 0.96 && w.length > 3) {
    const at = 1 + pick(w.length - 2);
    return w.slice(0, at) + 'rnlceao'[pick(7)] + w.slice(at + 1);
  }
  return w;
};
function wrap(text, width) {
  const lines = [''];
  for (const w of text.split(/\s+/)) {
    if (lines.at(-1).length + w.length > width) lines.push('');
    lines[lines.length - 1] += `${lines.at(-1) ? ' ' : ''}${w}`;
  }
  return lines;
}

console.log('how much of it is on the page   |  right chapter   starts within a verse   ends within two   sure and wrong   ms');
for (const [i, db] of [bsb, ...others].entries()) {
  const all = db.prepare('SELECT verse_id, text FROM verses ORDER BY verse_id').all();
  for (const verses of [1, 2, 5, 20]) {
    let right = 0, starts = 0, ends = 0, wrong = 0;
    const N = 150;
    const t0 = performance.now();
    for (let k = 0; k < N; k++) {
      let at = pick(all.length - verses);
      // one short verse of a list of names isn't what anybody points a camera at
      while (verses < 3 && all[at].text.split(' ').length < 12) at = pick(all.length - verses);
      const rows = all.slice(at, at + verses);
      const text = rows.map((r) => `${r.verse_id % 1000} ${r.text.replace(/^¶\s*/, '')}`).join(' ').split(' ').map(slip).join(' ');
      const { spots, sure } = await findPage(wrap(text, 42));
      const [a, z] = [rows[0].verse_id, rows.at(-1).verse_id];
      const s = spots[0];
      const ok = s && s.start <= z + 2 && s.end >= a - 2;
      if (ok) right++;
      if (s && Math.abs(s.start - a) <= 1) starts++;
      if (s && Math.abs(s.end - z) <= 2) ends++;
      if (sure && !ok) wrong++;
      if (!ok && process.argv.includes('--misses')) console.log('   ', a, z, JSON.stringify(spots.slice(0, 3)), sure, text.slice(0, 120));
    }
    const pct = (n) => `${((100 * n) / N).toFixed(0)}%`.padStart(5);
    console.log(`${(files[i + 1] ?? '').split('-').pop().replace('.db', '')} ${String(verses).padStart(2)} verse${verses > 1 ? 's' : ' '}   ${pct(right)}   ${pct(starts)}   ${pct(ends)}   ${pct(wrong)}   ${((performance.now() - t0) / N).toFixed(0)}`);
  }
}
