/**
 * How often search finds what somebody meant. It runs the app's own code on a pack.
 *
 *   node packages/scripture/tools/search/score.mjs <search pack> <queries.json>… [--misses] [--kinds]
 *
 * queries.json is [{ q, ok: [[first verse, last verse], …] }]: what was typed, and every right answer.
 * Change things by tune.json. blind.json is for afterwards; see README.md.
 */
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// the app's own code, as one file that Node can run
const { outputFiles } = await build({
  stdin: { contents: "export { findVerses } from './find.ts'; export { setPacks } from './packs.ts';", resolveDir: fileURLToPath(new URL('../../src', import.meta.url)) },
  bundle: true,
  format: 'esm',
  write: false,
});
const { findVerses, setPacks } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);

const [pack, ...rest] = process.argv.slice(2);
const db = new DatabaseSync(pack, { readOnly: true });
setPacks({ installed: () => true, open: async () => ({ getAllAsync: async (sql, ...args) => db.prepare(sql).all(...args), getFirstAsync: async (sql, ...args) => db.prepare(sql).get(...args) ?? null }) });

const pct = (n, of) => `${((100 * n) / of).toFixed(1)}%`.padStart(6);
for (const file of rest.filter((a) => !a.startsWith('--'))) {
  const queries = JSON.parse(readFileSync(file, 'utf8'));
  await findVerses('warm up');
  const t0 = performance.now();
  const ranks = [];
  for (const { q, ok } of queries) ranks.push((await findVerses(q, { limit: 10 })).findIndex(({ verse_id: v }) => ok.some(([a, b]) => v >= a && v <= b)) + 1);
  const ms = (performance.now() - t0) / queries.length;
  const within = (k, some = ranks) => pct(some.filter((r) => r && r <= k).length, some.length);
  console.log(`${file.split('/').pop().padEnd(16)} ${String(queries.length).padStart(4)} queries   first ${within(1)}   top 3 ${within(3)}   top 5 ${within(5)}   top 10 ${within(10)}   ${ms.toFixed(2)} ms each`);
  if (rest.includes('--kinds'))
    for (const k of [...new Set(queries.map((x) => x.kind))]) {
      const some = ranks.filter((_, i) => queries[i].kind === k);
      console.log(`   ${k}: first ${within(1, some)}   top 3 ${within(3, some)}   top 10 ${within(10, some)}`);
    }
  if (rest.includes('--misses')) queries.forEach(({ q }, i) => (!ranks[i] || ranks[i] > 3) && console.log(`   ${ranks[i] || '-'}  ${q}`));
}
