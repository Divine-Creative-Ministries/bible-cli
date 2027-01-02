/**
 * What the `bible` command really prints, for the picture of a terminal. It's kept in terminal.json.
 *
 *   npm run readme:terminal     needs apps/terminal built, and a connection: it fetches the other Bibles like anybody would
 *
 * It runs in a home of its own, with the made-up study from the App Store pictures, so nobody's own study is touched or
 * shown. Run it again when what the command prints changes, then readme:pictures.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
const bible = join(root, 'apps/terminal/dist/bible.mjs');
if (!existsSync(bible)) throw Error('Build it first: npm run build -w @bible-cli/terminal');
const home = mkdtempSync(join(tmpdir(), 'readme-terminal-'));
const env = { PATH: process.env.PATH, HOME: home, BIBLE_CLI_HOME: home, FORCE_COLOR: '3', LANG: 'en_US.UTF-8' };
const run = async (...args) => (await promisify(execFile)(process.execPath, args, { env })).stdout;

/** One line as [words, how they look]. The command only ever prints words and colors. */
const LOOKS = { '': '', 1: 'bold', 2: 'dim', '38;2;244;177;62': 'gold', '38;2;243;236;221': 'linen' };
const looks = (line) => {
  const runs = [];
  let how = '';
  for (const part of line.split(/(\x1b\[[\d;]*m)/)) {
    const code = /^\x1b\[0?;?([\d;]*)m$/.exec(part);
    if (code) {
      how = LOOKS[code[1]];
      if (how === undefined) throw Error(`A color the picture doesn't know: ${code[1]}`);
    } else if (part && runs.at(-1)?.[1] === how) runs.at(-1)[0] += part;
    else if (part) runs.push([part, how]);
  }
  return runs;
};

try {
  await run(bible, 'packs', 'get', 'all');
  const fill = join(home, 'study.mjs');
  await build({ entryPoints: [join(root, 'apps/mobile/store/pictures/practice-study.ts')], bundle: true, platform: 'node', format: 'esm', external: ['node:sqlite'], outfile: fill });
  await run(bible, '--json');
  await run(fill, join(home, 'study.db'));
  // somebody who has been here before, so it opens on its front page and not on the first steps
  const db = new DatabaseSync(join(home, 'study.db'));
  db.prepare('insert or replace into kv (key, value) values (?, ?)').run('terminal:welcomed', 'true');
  db.close();

  const scenes = [];
  for (const args of [[], ['follow', 'shepherd']]) {
    const lines = (await run(bible, ...args)).replace(/\n+$/, '').split('\n').map(looks);
    while (!lines[0].length) lines.shift();
    scenes.push({ type: ['bible', ...args].join(' '), lines });
  }
  const file = fileURLToPath(new URL('terminal.json', import.meta.url));
  writeFileSync(file, `[\n${scenes.map((s) => `{"type":${JSON.stringify(s.type)},"lines":[\n${s.lines.map((l) => JSON.stringify(l)).join(',\n')}\n]}`).join(',\n')}\n]\n`);
  for (const s of scenes) console.log(`> ${s.type}\n${s.lines.map((l) => l.map(([t]) => t).join('')).join('\n')}\n`);
} finally {
  rmSync(home, { recursive: true, force: true });
}
