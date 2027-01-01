/**
 * The Bible files the apps are built with. They're too big for git, so this gets
 * the published ones, and checks each is the one this code was made for.
 *
 *   npm run packs              what the apps come with
 *   npm run packs -- all       the ones people download too, which the tests read
 *   npm run packs -- BSB KJV   only these
 *
 * To make them yourself instead, see apps/mobile/scripts/fetch-packs.sh.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fetchPack } from '../packages/scripture/src/node.ts';
import { PACKS } from '../packages/scripture/src/packs.ts';

const FROM = process.env.BIBLE_CLI_PACKS_URL ?? 'https://packs.biblecli.org/1';
const at = (path) => join(import.meta.dirname, '..', path);
const folder = (pack) => at(pack.bundled ? 'apps/mobile/assets/packs' : 'apps/mobile/packs');
/** Made here, out of packages/, when they can't be fetched. */
const MADE = { helps: 'packages/scripture/tools/helps/make.py' };
/** Not published yet. Take one out of here once it is, so a failed download stops the build. */
const HOW = { words: 'packages/scripture/tools/words', lxx: 'packages/scripture/tools/septuagint' };

const asked = process.argv.slice(2);
const unknown = asked.filter((id) => id !== 'all' && !PACKS[id]);
if (unknown.length) throw Error(`There’s no ${unknown.join(' or ')}. There’s ${Object.keys(PACKS).join(', ')}.`);
const wanted = Object.values(PACKS).filter((p) => (asked.length ? asked.includes('all') || asked.includes(p.id) : p.bundled));
let failed = false;
for (const pack of wanted) {
  const to = folder(pack), file = join(to, pack.file);
  if (existsSync(file) && statSync(file).size === pack.bytes) continue;
  try {
    await fetchPack(pack.id, to, FROM);
    console.log(`${pack.title}: here`);
  } catch (e) {
    mkdirSync(to, { recursive: true });
    if (MADE[pack.id] && spawnSync('python3', ['-I', at(MADE[pack.id]), file], { stdio: 'ignore' }).status === 0) console.log(`${pack.title}: made here`);
    else {
      if (!HOW[pack.id] || asked.includes(pack.id)) failed = true;
      console.error(`${pack.title}: ${e.message}${HOW[pack.id] ? ` It isn’t published yet. ${HOW[pack.id]}/README.md says how to make it.` : ''}`);
    }
  }
}
if (failed) process.exitCode = 1;
