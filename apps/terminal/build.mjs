/** Builds `dist/`: one small start-up file, and the rest loaded when a command needs it. */
import { chmodSync, copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { build } from 'esbuild';

const at = (p) => new URL(p, import.meta.url).pathname;
// people get it in the public package, so that's the version it says
const { version } = JSON.parse(readFileSync(at('../bible-cli/package.json'), 'utf8'));
rmSync(at('dist'), { recursive: true, force: true });
const { metafile } = await build({
  metafile: true,
  absWorkingDir: at('.'),
  entryPoints: { bible: at('src/main.ts') },
  outdir: at('dist'),
  outExtension: { '.js': '.mjs' },
  chunkNames: 'part-[hash]',
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'node',
  target: 'node22.13',
  minifySyntax: true,
  legalComments: 'linked',
  define: { VERSION: JSON.stringify(version) },
  banner: { js: "import { createRequire as __r } from 'node:module'; const require = __r(import.meta.url);" },
});
// what others wrote and is in here goes with its license
const others = new Map();
for (const file of Object.keys(metafile.inputs)) {
  const [folder, name] = file.match(/^.*node_modules\/((?:@[^/]+\/)?[^/]+)/) ?? [];
  if (!folder || others.has(name)) continue;
  const license = readdirSync(at(folder)).find((f) => /^licen[cs]e/i.test(f));
  if (!license) throw new Error(`${name} is in the build and has no license file`);
  others.set(name, readFileSync(at(`${folder}/${license}`), 'utf8').trim());
}
writeFileSync(at('dist/LICENSES.txt'), `Bible CLI has these in it:\n\n${[...others].sort().map(([name, text]) => `${name}\n\n${text}\n`).join('\n---\n\n')}`);
// esbuild puts the banner in every file, but only the first is run by name
const entry = at('dist/bible.mjs');
writeFileSync(entry, `#!/usr/bin/env node\n${readFileSync(entry, 'utf8')}`);
chmodSync(entry, 0o755);
/** Whole or not there: a `bible` that's running may be reading the one before it. */
function put(from, folder) {
  mkdirSync(at(folder), { recursive: true });
  const to = at(`${folder}/${basename(from)}`);
  copyFileSync(at(from), `${to}.new`);
  renameSync(`${to}.new`, to);
}
put('../mobile/assets/packs/bible-mobile-BSB.db', 'packs');
for (const voice of ['hays', 'david']) put(`../mobile/watch/App/Times/${voice}.words`, 'times');
