// Puts the dictionary, the study notes, the translators' notes and what words mean
// (packages/dictionary, study-notes, footnotes and senses) where the Worker can read
// them, and the photos of the finds (packages/finds) where a chat can. wrangler runs
// this by itself before `dev` and `deploy` (wrangler.jsonc, "build").
import { cpSync, existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

for (const book of ['dictionary', 'study-notes', 'footnotes', 'senses']) {
  const from = fileURLToPath(new URL(`../../../packages/${book}/`, import.meta.url));
  const to = fileURLToPath(new URL(`../public/${book}/`, import.meta.url));
  rmSync(to, { recursive: true, force: true });
  cpSync(`${from}data`, to, { recursive: true });
  // whoever finds the files there finds whose they are as well. The translators' notes are in the public domain, and their README says so
  for (const name of ['LICENSE', 'README.md']) if (existsSync(from + name)) cpSync(from + name, `${to}${name.replace('.md', '')}.txt`);
}

const finds = fileURLToPath(new URL('../../../packages/finds/', import.meta.url));
const shown = fileURLToPath(new URL('../public/finds/', import.meta.url));
rmSync(shown, { recursive: true, force: true });
cpSync(`${finds}photos`, shown, { recursive: true });
cpSync(`${finds}README.md`, `${shown}README.txt`);
