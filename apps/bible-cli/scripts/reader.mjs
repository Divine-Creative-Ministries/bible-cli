/**
 * Puts the reader in the package: builds apps/terminal and copies it to `app/`.
 * `npm pack` and `npm publish` run it. Where there's only this folder, the
 * package is the study tools alone, and it says so. A release asks for it with
 * `--must`, and stops.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const from = at('../../terminal/');
const to = at('../app/');
rmSync(to, { recursive: true, force: true });
if (!existsSync(`${from}build.mjs`)) {
  console.error('No reader here (../terminal), so this package is the study tools alone.');
  if (process.argv.includes('--must')) process.exit(1);
} else {
  execFileSync(process.execPath, ['build.mjs'], { cwd: from, stdio: 'inherit' });
  for (const folder of ['dist', 'packs', 'times']) cpSync(`${from}${folder}`, `${to}${folder}`, { recursive: true });
}
