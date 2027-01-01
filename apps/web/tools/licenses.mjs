/**
 * The licenses of everything that ends up in the page, word for word, from the
 * packages themselves. `npm run licenses` writes them down again; `--check` says
 * if they're old. It goes by what the last build used (dist/packages.json).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '../../..');
const to = join(import.meta.dirname, '../src/data/licenses.json');
const used = join(import.meta.dirname, '../node_modules/.packages.json');
if (!existsSync(used)) {
  console.error('Build it first: npm run build -w @bible-cli/web');
  process.exit(1);
}
const by = new Map();
const names = JSON.parse(readFileSync(used, 'utf8'));
if (!names.length) {
  console.error('The last build says it used no packages, which can’t be right. Build it again: npm run build -w @bible-cli/web');
  process.exit(1);
}
for (const name of names) {
  const dir = join(root, 'node_modules', name);
  const { license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  const text = file ? readFileSync(join(dir, file), 'utf8').trim().replace(/\r/g, '').replace(/([^\n])\n(?!\n)[ \t]*/g, '$1 ') : '';
  const key = `${license}\n${text}`;
  if (!by.has(key)) by.set(key, { names: [], license, text });
  by.get(key).names.push(name);
}
const now = `${JSON.stringify([...by.values()], null, 1)}\n`;
if (process.argv.includes('--check')) {
  if (!existsSync(to) || readFileSync(to, 'utf8') !== now) {
    console.error('src/data/licenses.json is out of date. Run: npm run licenses -w @bible-cli/web');
    process.exit(1);
  }
} else writeFileSync(to, now), console.log([...by.values()].map((l) => `${l.license}: ${l.names.join(', ')}${l.text ? '' : ' (no text)'}`).join('\n'));
