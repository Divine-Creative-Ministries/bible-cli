#!/usr/bin/env node
/**
 * The Bible CLI app for Mac, Windows and Linux is T3 Code's desktop app with our
 * own rooms built into it. This file is how the two are put together.
 *
 * T3 Code stays as its makers published it, at the version in upstream.json,
 * in a folder of its own next to this repository. Everything that's ours stays
 * here:
 *
 *   overlay/    files laid over theirs, at the same paths
 *   edits.mjs   the few lines of theirs that have to change, each with why
 *   rename.mjs  their name for ours
 *   main/       our part of the background process
 *
 * Running this lays ours over theirs. It writes only what's different, so
 * running it again costs nothing, and it puts back whatever isn't ours any
 * more. Never edit that folder by hand: the next run undoes it.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, watch, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..');
const asked = resolve(process.env.BIBLE_DESKTOP_CHECKOUT ?? join(REPO, '..', 'bible-cli-desktop'));
/** Where it really is. It may be a link to another disk, and the compiler counts from the real place. */
export const THERE = existsSync(asked) ? realpathSync(asked) : asked;
const pin = JSON.parse(readFileSync(join(HERE, 'upstream.json'), 'utf8'));
const MARK = join(THERE, '.git', 'bible-cli.json');

const say = (s) => console.error(s);
const stop = (s) => {
  console.error(`\n${s}\n`);
  process.exit(1);
};
const git = (args, input) => execFileSync('git', ['-C', THERE, ...args], { ...(input ? { input: Buffer.from(input) } : {}), maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'inherit'] });

// ------------------------------------------------------------------ theirs

/** Their files as they published them. Fetched once; moved when upstream.json changes. */
function checkout() {
  if (!existsSync(THERE)) {
    say(`Getting T3 Code ${pin.tag} into ${THERE}`);
    execFileSync('git', ['clone', '--quiet', '--filter=blob:none', '--branch', pin.tag, '--single-branch', pin.repo, THERE], { stdio: 'inherit' });
    writeFileSync(MARK, '{}');
  }
  if (!existsSync(MARK)) stop(`${THERE} is there already, and this didn’t make it. Move it, or name another folder in BIBLE_DESKTOP_CHECKOUT.`);
  if (git(['rev-parse', 'HEAD']).toString().trim() === pin.commit) return;
  say(`Moving to T3 Code ${pin.tag}`);
  git(['fetch', '--quiet', '--force', pin.repo, `refs/tags/${pin.tag}:refs/tags/${pin.tag}`]);
  const at = git(['rev-parse', `${pin.tag}^{commit}`]).toString().trim();
  // a tag can be moved. What we build from can't
  if (at !== pin.commit) stop(`${pin.tag} is ${at}, but upstream.json says ${pin.commit}.`);
  git(['checkout', '--quiet', '--force', '-B', 'bible', pin.commit]);
  writeFileSync(MARK, '{}');
}

/** Files of theirs, by path, as they were published. */
function theirs(paths) {
  const out = new Map();
  if (!paths.length) return out;
  const all = git(['cat-file', '--batch'], paths.map((p) => `${pin.commit}:${p}\n`).join(''));
  let at = 0;
  for (const p of paths) {
    const end = all.indexOf(10, at);
    const head = all.subarray(at, end).toString();
    const size = Number(head.split(' ').at(-1));
    if (!/ blob \d+$/.test(head)) {
      at = end + 1;
      continue;
    }
    out.set(p, all.subarray(end + 1, end + 1 + size));
    at = end + 1 + size + 1;
  }
  return out;
}

// -------------------------------------------------------------------- ours

function* files(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.DS_Store') continue;
    const at = join(dir, e.name);
    if (e.isDirectory()) yield* files(at);
    else yield at;
  }
}
const OVERLAY = join(HERE, 'overlay');
/** Where this repository is, as seen from their window's folder. */
const ours = (text) => text.replaceAll('{{T3 Code}}', 'T3 Code').replaceAll('{{repo}}', relative(join(THERE, 'apps/web'), REPO).split(sep).join('/'));
const beside = (p) => p.replace(/(\.[a-z]+)$/, '.upstream$1');

/** Every file that should be different from theirs, and what's in it. */
export async function plan() {
  const fresh = `?${Date.now()}`;
  const { edits } = await import(`./edits.mjs${fresh}`);
  const { rename, renamed } = await import(`./rename.mjs${fresh}`);
  const out = new Map();
  const list = git(['ls-tree', '-r', '--name-only', '-z', pin.commit]).toString().split('\0').filter(Boolean);
  const known = new Set(list);

  const touched = new Set([...edits.map((e) => e.file), ...renamed(list, (words, dirs) => git(['grep', '-I', '-l', '-z', '-E', words, pin.commit, '--', ...dirs]).toString().split('\0').filter(Boolean).map((p) => p.slice(p.indexOf(':') + 1)))]);
  const overlay = new Map();
  if (existsSync(OVERLAY)) for (const f of files(OVERLAY)) overlay.set(relative(OVERLAY, f).split(sep).join('/'), f);
  // a whole file of theirs that ours stands in for is kept beside it, for ours to use
  const kept = [...overlay.keys()].filter((p) => known.has(p) && /\.tsx?$/.test(p) && !p.includes('/routes/'));
  for (const p of kept) touched.add(p);

  const text = theirs([...touched]);
  const wrong = [];
  for (const [p, was] of text) {
    let now = was.toString('utf8');
    for (const e of edits.filter((x) => x.file === p)) {
      const times = e.find instanceof RegExp ? [...now.matchAll(new RegExp(e.find, `${e.find.flags.replace('g', '')}g`))].length : now.split(e.find).length - 1;
      if (times !== (e.times ?? 1)) wrong.push(`${p}\n    ${e.why}\n    looked for ${String(e.find).slice(0, 120).replaceAll('\n', '⏎')}\n    found ${times} times`);
      else now = e.find instanceof RegExp ? now.replace(e.find, e.put) : now.replaceAll(e.find, () => e.put);
    }
    out.set(kept.includes(p) ? beside(p) : p, Buffer.from(ours(rename(now, p))));
  }
  const gone = edits.filter((e) => !text.has(e.file)).map((e) => `${e.file}\n    ${e.why}\n    isn’t there any more`);
  if (wrong.length || gone.length) stop(`T3 Code changed under these. Look at each and fix it in apps/desktop/edits.mjs:\n\n  ${[...wrong, ...gone].join('\n\n  ')}`);

  // ours last. {{T3 Code}} is how our own files say the real name, and {{repo}} where they find our packages
  for (const [p, from] of overlay) {
    const raw = readFileSync(from);
    // the window is built without a word about a typeface that isn't there
    for (const [, asked] of p.endsWith('.css') ? raw.toString('utf8').matchAll(/url\("[./]*\{\{repo\}\}\/([^"]+)"\)/g) : []) if (!existsSync(join(REPO, asked))) stop(`${p} asks for ${asked}, which isn’t here. Run npm install first.`);
    out.set(p, /\.(tsx?|mjs|css|json|html|md|webmanifest)$/.test(p) ? Buffer.from(ours(raw.toString('utf8'))) : raw);
  }
  return { out, known };
}

export async function make() {
  checkout();
  const { out, known } = await plan();
  const before = JSON.parse(readFileSync(MARK, 'utf8')).files ?? [];
  let wrote = 0;
  for (const [p, now] of out) {
    const at = join(THERE, p);
    if (existsSync(at) && readFileSync(at).equals(now)) continue;
    mkdirSync(dirname(at), { recursive: true });
    const mode = existsSync(at) ? statSync(at).mode : undefined;
    writeFileSync(at, now);
    if (mode !== undefined) chmodSync(at, mode);
    wrote++;
  }
  const over = before.filter((p) => !out.has(p));
  const back = theirs(over.filter((p) => known.has(p)));
  for (const p of over) {
    if (back.has(p)) writeFileSync(join(THERE, p), back.get(p));
    else rmSync(join(THERE, p), { force: true });
  }
  writeFileSync(MARK, JSON.stringify({ files: [...out.keys()] }));
  return { wrote, back: over.length, all: out.size };
}

// ----------------------------------------------------------------- running

const bin = join(THERE, 'node_modules', '.bin');
const env = () => {
  const e = { ...process.env, PATH: `${bin}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}` };
  // none of these may come from a T3 Code this is run inside of
  for (const k of Object.keys(e)) if (/^(T3CODE_|VITE_)/.test(k) && !/^T3CODE_DESKTOP_(BUILD|TARGET|ARCH|SIGN|OUTPUT|VERBOSE|KEEP|SKIP)/.test(k)) delete e[k];
  return e;
};
const run = (cmd, args, more = {}) => {
  const r = spawnSync(cmd, args, { cwd: THERE, stdio: 'inherit', env: { ...env(), ...more }, shell: process.platform === 'win32' });
  if (r.status !== 0) stop(`${cmd} ${args.join(' ')} didn’t finish.`);
};
/** Their packages, once for each version of theirs. */
function install() {
  const stamp = join(THERE, 'node_modules', '.bible-cli');
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === pin.commit) return;
  run('pnpm', ['install', '--frozen-lockfile']);
  writeFileSync(stamp, pin.commit);
}

/** BIBLE_TRY_VERSION says it's another one, for trying out an update. Never give that to anybody. */
const ourVersion = () => process.env.BIBLE_TRY_VERSION ?? JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8')).version;
/** Our part of the background process, in one file next to theirs. */
async function main() {
  const { build } = await import('esbuild');
  await build({
    entryPoints: [join(HERE, 'main', 'index.ts')],
    outfile: join(THERE, 'apps/desktop/dist-electron/bible.cjs'),
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node24',
    external: ['electron'],
    legalComments: 'linked',
    define: { VERSION: JSON.stringify(ourVersion()), UNDER: JSON.stringify(VERSION), 'import.meta.url': '__here' },
    banner: { js: "const __here = require('node:url').pathToFileURL(__filename).href;" },
  });
}

/** Theirs, as one version all through: the window, the engine and the app that holds them. */
const VERSION = pin.tag.replace(/^v/, '');
function buildAll() {
  run('vp', ['run', '--filter', '@t3tools/desktop', '--filter', 't3', 'build'], { APP_VERSION: VERSION });
}

/**
 * The list of what was built says where our typefaces came from, all the way down from the top of this computer's disk.
 * That's nobody's business who gets the app. The engine reads the list, so only the folder goes, the same way all through it.
 */
function withoutFolders() {
  for (const dist of ['apps/web/dist', 'apps/server/dist/client'].map((d) => join(THERE, d))) {
    const list = join(dist, '.vite/manifest.json');
    if (!existsSync(list)) stop(`There’s no ${list}. Build first: leave “built” out.`);
    const was = readFileSync(list, 'utf8');
    const now = was.replaceAll(new RegExp(`(\\.\\./)*${REPO.slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`, 'g'), 'bible-cli/');
    if (now.includes(REPO) || (homedir().length > 1 && now.includes(homedir()))) stop(`${list} still says where it was made.`);
    JSON.parse(now);
    if (now !== was) writeFileSync(list, now);
  }
}

/** What goes in the app beside theirs: the Bibles, and the license theirs is under. */
function carried() {
  const packs = [join(REPO, 'apps/mobile/assets/packs'), join(REPO, 'apps/mobile/packs')];
  const missing = ['BSB', 'KJV', 'WEB', 'ASV', 'originals', 'xref', 'search', 'words', 'lxx'].filter((id) => !packs.some((d) => existsSync(join(d, `bible-mobile-${id}.db`))));
  if (missing.length) stop(`The app carries its Bibles with it, and these aren’t built yet: ${missing.join(', ')}. See apps/mobile/README.md.`);
  return [
    ...packs.map((from) => ({ from, to: 'packs', filter: ['bible-mobile-*.db'] })),
    { from: join(THERE, 'LICENSE'), to: 'licenses/T3-Code-LICENSE.txt' },
  ];
}
/**
 * What to give somebody: a .dmg, a Windows installer, or for Linux an .AppImage
 * and a .deb. It lands in apps/desktop/out.
 *
 * `signed` signs a Mac one with the Developer ID in this Mac's keychain, and has
 * Apple check it when there's a key for that. `built` packs what the last one
 * already built, for making several in a row. Linux's can only be made on Linux.
 */
async function pack(on = { win32: 'win', linux: 'linux' }[process.platform] ?? 'mac', arch = 'arm64', ...how) {
  const target = { mac: 'dmg', win: 'nsis', linux: 'AppImage' }[on];
  if (!target || !['arm64', 'x64'].includes(arch) || how.some((h) => !['signed', 'built'].includes(h))) stop('Say which: pack mac, pack win or pack linux, then arm64 or x64, then “signed” or “built” if you like.');
  const signed = how.includes('signed');
  if (signed && (on !== 'mac' || process.platform !== 'darwin')) stop('Only the Mac app can be signed so far, on a Mac: pack mac arm64 signed.');
  if (signed && !['APPLE_API_KEY', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER'].every((k) => process.env[k])) say('Signing it, but Apple won’t have checked it. That needs APPLE_API_KEY, APPLE_API_KEY_ID and APPLE_API_ISSUER: see the README.');
  if (!how.includes('built')) buildAll();
  withoutFolders();
  await main();
  run('node', ['scripts/build-desktop-artifact.ts', '--platform', on, '--target', target, '--arch', arch, '--build-version', VERSION, '--skip-build', ...(signed ? ['--signed'] : []), '--output-dir', join(HERE, 'out')], {
    BIBLE_VERSION: ourVersion(),
    // so it doesn't ask for Rust, which only their resource monitor needs, and that isn't in ours
    T3CODE_DESKTOP_REUSE_RESOURCE_MONITOR: 'true',
    BIBLE_CARRIED: JSON.stringify(carried()),
    ...(signed && { BIBLE_ENTITLEMENTS: join(HERE, 'entitlements.plist') }),
  });
}

/** Checks our rooms, and every file of theirs that we changed, by their rules. Our packages are checked by ours, at home. */
function check() {
  const r = spawnSync(join(bin, 'effect-tsgo'), ['tsc', '-p', 'tsconfig.bible.json'], { cwd: join(THERE, 'apps/web'), encoding: 'utf8', env: env(), shell: process.platform === 'win32', maxBuffer: 1 << 28 });
  const all = `${r.stdout}${r.stderr}`.split(/\n(?=\S)/).filter((s) => s.trim());
  // theirs says the last of these too: the types come with a part of their build that ours doesn't run
  const wrong = all.filter((s) => !s.startsWith(relative(join(THERE, 'apps/web'), REPO).split(sep).join('/')) && !s.startsWith('src/markdown/wordsHast.ts'));
  if (r.error || wrong.length) stop(r.error ? String(r.error) : wrong.join('\n'));
  say('The window checks out.');
}

const [what = 'lay'] = process.argv.slice(2);
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { wrote, back, all } = await make();
  say(`${all} files are ours or changed; ${wrote} written, ${back} put back.`);
  if (what === 'lay') process.exit(0);
  install();
  if (what === 'watch') {
    let soon;
    const again = () => {
      clearTimeout(soon);
      soon = setTimeout(() => make().then((r) => say(`${r.wrote} written, ${r.back} put back`), (e) => say(String(e))), 60);
    };
    for (const p of [OVERLAY, join(HERE, 'edits.mjs'), join(HERE, 'rename.mjs')]) watch(p, { recursive: true }, again);
    say('Watching. Changes here are laid over there as you save them.');
  } else if (what === 'check') check();
  else if (what === 'main') await main();
  else if (what === 'build') {
    buildAll();
    await main();
  } else if (what === 'pack') await pack(...process.argv.slice(3));
  else if (what === 'start') {
    const child = spawn('node', ['scripts/start-electron.mjs'], { cwd: join(THERE, 'apps/desktop'), stdio: 'inherit', env: env() });
    child.on('exit', (c) => process.exit(c ?? 0));
  } else stop(`There’s no “${what}”. Try lay, watch, check, main, build, start or pack.`);
}
