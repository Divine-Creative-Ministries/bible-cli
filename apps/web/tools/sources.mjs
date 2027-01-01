/**
 * Who every Bible and tool here came from, and on what terms. Each pack carries
 * its own, but in a browser most of them aren't there yet, and the credit is owed
 * all the same. `npm run sources` writes it down again; `--check` says if it's old.
 */
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PACKS } from '@bible-cli/scripture/packs';

const mobile = join(import.meta.dirname, '../../mobile');
const to = join(import.meta.dirname, '../src/data/sources.json');
const seen = new Map();
for (const { file } of Object.values(PACKS)) {
  const path = [join(mobile, 'assets/packs', file), join(mobile, 'packs', file)].find(existsSync);
  if (!path) throw new Error(`${file} isn’t here. See apps/mobile/README.md for how the packs are made.`);
  const db = new DatabaseSync(path, { readOnly: true });
  for (const s of db.prepare('SELECT source_id, title, url, license, attribution FROM sources').all()) seen.set(s.source_id, { ...s });
  db.close();
}
const now = `${JSON.stringify([...seen.values()], null, 1)}\n`;
if (process.argv.includes('--check')) {
  if (!existsSync(to) || readFileSync(to, 'utf8') !== now) {
    console.error('src/data/sources.json is out of date. Run: npm run sources -w @bible-cli/web');
    process.exit(1);
  }
} else writeFileSync(to, now);
