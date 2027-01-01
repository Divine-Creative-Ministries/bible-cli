/**
 * Which Node the installers bring, and what its files have to be.
 *   node apps/bible-cli/install/pin.mjs 24.24.0    asks nodejs.org, and writes it into both
 *   node apps/bible-cli/install/pin.mjs --check    fails if they don't agree with each other, or with nodejs.org
 */
import { readFileSync, writeFileSync } from 'node:fs';

const sh = new URL('install.sh', import.meta.url), ps = new URL('install.ps1', import.meta.url);
const check = process.argv[2] === '--check';
const [now, windows] = [[sh, /^NODE=(.+)$/m], [ps, /\$nodeVersion = '(.+)'/]].map(([file, is]) => readFileSync(file, 'utf8').match(is)[1]);
const version = check ? now : process.argv[2]?.replace(/^v/, '');
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw Error('Say which Node: node apps/bible-cli/install/pin.mjs 24.24.0');
if (check && now !== windows) throw Error(`install.sh brings Node ${now}, and install.ps1 ${windows}`);

const answer = await fetch(`https://nodejs.org/dist/v${version}/SHASUMS256.txt`);
if (!answer.ok) throw Error(`nodejs.org has no Node ${version}`);
const all = new Map((await answer.text()).trim().split('\n').map((line) => line.split(/\s+/)).map(([sum, name]) => [name, sum]));
const sum = (kind) => all.get(`node-v${version}-${kind}`) ?? (() => { throw Error(`There's no Node ${version} for ${kind}`); })();

const kinds = ['darwin-arm64.tar.xz', 'darwin-x64.tar.xz', 'linux-arm64.tar.gz', 'linux-arm64.tar.xz', 'linux-x64.tar.gz', 'linux-x64.tar.xz'];
for (const [file, change] of [
  [sh, (s) => s.replace(/^NODE=.+$/m, `NODE=${version}`).replace(/^SUMS='[^']*'/m, `SUMS='\n${kinds.map((k) => `${sum(k)} ${k}\n`).join('')}'`)],
  [ps, (s) => s.replace(/\$nodeVersion = '.+'/, `$nodeVersion = '${version}'`).replace(/'(win-\w+)' = '\w+'/g, (_, k) => `'${k}' = '${sum(`${k}.zip`)}'`)],
]) {
  const was = readFileSync(file, 'utf8'), next = change(was);
  if (check && next !== was) throw Error(`${file.pathname.split('/').pop()} isn't what nodejs.org says for Node ${version}. Run: node apps/bible-cli/install/pin.mjs ${version}`);
  if (!check) writeFileSync(file, next);
}
console.log(check ? `Both bring Node ${version}, as nodejs.org has it.` : `Both bring Node ${version} now.`);
