/**
 * Puts a finished desktop app online, for every kind of computer.
 *
 *   node apps/desktop/release.mjs <folder>       looks everything over, and changes nothing
 *   node apps/desktop/release.mjs <folder> go    and then puts it online
 *
 * The folder has what `make.mjs pack` made on a Mac, and what the workflow
 * (.github/workflows/desktop.yml) made for Windows and Linux. They go to a
 * release of the public repository, which anyone can download from. Last, it
 * writes the addresses for the website, and the little files that copies people
 * already have ask for news. Those only count once the website is published, so
 * nobody is sent to something that isn't there.
 */
import { execFile, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const HERE = dirname(fileURLToPath(import.meta.url)), SITE = resolve(process.env.BIBLE_CLI_WEBSITE ?? join(HERE, '../website'));
const REPO = 'Divine-Creative-Ministries/bible-cli', TEAM = 'AG96733X49';
const run = promisify(execFile);
const say = (words) => console.log(words);
const stop = (words) => { console.error(`\n${words}\n`); process.exit(1); };

const version = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8')).version, tag = `desktop-v${version}`;
const at = (name) => `https://github.com/${REPO}/releases/download/${tag}/${name}`;
/** What people download, by the name the website calls it. */
const GIVEN = {
  'mac-arm64': `Bible-CLI-${version}-arm64.dmg`,
  'mac-x64': `Bible-CLI-${version}-x64.dmg`,
  'win-x64': `Bible-CLI-${version}-x64.exe`,
  'linux-x64': `Bible-CLI-${version}-x86_64.AppImage`,
  'linux-deb': `Bible-CLI-${version}-amd64.deb`,
};
/** What the Mac's own updater brings down. It can't read a .dmg. */
const ZIPS = { 'mac-arm64': `Bible-CLI-${version}-arm64.zip`, 'mac-x64': `Bible-CLI-${version}-x64.zip` };
const ALL = [...Object.values(GIVEN), ...Object.values(ZIPS)];

const [folder, go] = process.argv.slice(2);
if (!folder || (go && go !== 'go')) stop('Say where the finished files are: node apps/desktop/release.mjs <folder>, and “go” after it to put them online.');
if (!existsSync(SITE)) stop(`The website isn’t at ${SITE}. Say where it is in BIBLE_CLI_WEBSITE.`);
if (process.platform !== 'darwin') stop('This has to be a Mac: it checks the Mac apps the way a Mac does.');
const file = (name) => join(resolve(folder), name);

const missing = ALL.filter((name) => !existsSync(file(name)));
if (missing.length) stop(`These aren’t in ${folder}:\n  ${missing.join('\n  ')}\nIt has:\n  ${readdirSync(folder).join('\n  ')}`);
// every one has all the Bibles in it, so a small one went wrong
const small = ALL.filter((name) => statSync(file(name)).size < 150e6);
if (small.length) stop(`Too small to be whole: ${small.join(', ')}`);

const news = new RegExp(`^## ${version.replaceAll('.', '\\.')}\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm').exec(readFileSync(join(HERE, 'CHANGES.md'), 'utf8'))?.[1].trim();
if (!news) stop(`CHANGES.md says nothing about ${version} yet.`);

/** Opens a Mac download and asks the Mac whether it would let it in, who signed it, and what it is. */
async function mac(name, arch) {
  const into = mkdtempSync(join(tmpdir(), 'bible-release-')), disk = name.endsWith('.dmg');
  try {
    if (disk) await run('hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', into, file(name)]);
    else await run('ditto', ['-x', '-k', file(name), into]);
    const app = join(into, readdirSync(into).find((n) => n.endsWith('.app')) ?? stop(`There’s no app in ${name}.`));
    const said = async (cmd, args) => { const r = await run(cmd, args, { maxBuffer: 1 << 26 }); return `${r.stdout}${r.stderr}`; };
    const plist = (key) => said('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, join(app, 'Contents/Info.plist')]).then((s) => s.trim());
    const [gate, who, kinds, is] = await Promise.all([
      said('spctl', ['-a', '-vv', app]),
      said('codesign', ['-dv', app]),
      plist('CFBundleExecutable').then((exe) => said('lipo', ['-archs', join(app, 'Contents/MacOS', exe)])),
      plist('CFBundleShortVersionString'),
      said('xcrun', ['stapler', 'validate', app]),
      said('codesign', ['--verify', '--deep', '--strict', app]),
    ]);
    if (!/Notarized Developer ID/.test(gate)) throw new Error(`Apple hasn’t checked it: ${gate}`);
    if (!who.includes(`TeamIdentifier=${TEAM}`)) throw new Error('Somebody else signed it.');
    if (kinds.trim() !== (arch === 'x64' ? 'x86_64' : arch)) throw new Error(`It’s for ${kinds.trim()}.`);
    if (is !== version) throw new Error(`It says it’s ${is}.`);
    if (readFileSync(join(app, 'Contents/Resources/app.asar')).includes(homedir())) throw new Error('It says where on this computer it was made.');
    say(`ok    ${name}: signed by us, checked by Apple, ${is}`);
  } catch (e) {
    throw new Error(`${name}: ${e.stderr || e.message}`);
  } finally {
    if (disk) await run('hdiutil', ['detach', '-force', into]).catch(() => undefined);
    rmSync(into, { recursive: true, force: true });
  }
}
async function sum(name) {
  const h = createHash('sha256');
  for await (const part of createReadStream(file(name))) h.update(part);
  return `${h.digest('hex')}  ${name}`;
}

const found = await Promise.allSettled([
  ...[GIVEN, ZIPS].flatMap((o) => [mac(o['mac-arm64'], 'arm64'), mac(o['mac-x64'], 'x64')]),
]);
const wrong = found.filter((r) => r.status === 'rejected').map((r) => r.reason.message);
if (wrong.length) stop(wrong.join('\n'));
const sums = (await Promise.all(ALL.map(sum))).join('\n') + '\n';
writeFileSync(file('SHA256SUMS.txt'), sums);
say(sums);

const notes = `${news}

**Mac:** macOS 13 or later. \`arm64\` is for Apple silicon (M1 and newer), \`x64\` for Intel. The \`.zip\` files are for the app’s own updates.
**Windows:** Windows 10 or later, 64-bit. It isn’t signed yet, so Windows says it protected your PC: choose **More info**, then **Run anyway**.
**Linux:** the \`.deb\` is for Ubuntu and Debian, the \`.AppImage\` for the rest.

More at [biblecli.org](https://biblecli.org/#computer).

An unofficial fork based on the [T3 Code](https://github.com/pingdotgg/t3code) source code. T3 Tools doesn’t make, endorse or support it.
`;
if (!go) { say(`${notes}\nAll there, and nothing has gone online. Add “go” to do that.`); process.exit(0); }

writeFileSync(file('notes.md'), notes);
// "latest" is the one GitHub shows first. The data releases in that repository leave it to this
const made = spawnSync('gh', ['release', 'create', tag, '--repo', REPO, '--latest', '--title', `Desktop app ${version}`, '--notes-file', file('notes.md'), ...[...ALL, 'SHA256SUMS.txt'].map(file)], { stdio: 'inherit' });
if (made.status) stop('The release didn’t go through. Look at it on GitHub before trying again.');

// the way anybody gets them: no sign-in, all the way to the file
await Promise.all(ALL.map(async (name) => {
  const r = await fetch(at(name), { method: 'HEAD' }), size = Number(r.headers.get('content-length'));
  if (!r.ok || size !== statSync(file(name)).size) stop(`${at(name)} answers ${r.status} with ${size} bytes. The website hasn’t been told anything.`);
  say(`ok    ${at(name)}`);
}));

const json = (path, what) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, `${JSON.stringify(what, null, 2)}\n`); };
json(join(SITE, 'src/lib/desktop.json'), { version, files: Object.fromEntries(Object.entries(GIVEN).map(([kind, name]) => [kind, { url: at(name), mb: Math.round(statSync(file(name)).size / 1e6) }])) });
for (const kind of ['mac-arm64', 'mac-x64', 'win-x64', 'linux-x64']) json(join(SITE, `public/desktop/${kind}.json`), { version, url: at(ZIPS[kind] ?? GIVEN[kind]), name: `Bible CLI ${version}`, pub_date: new Date().toISOString() });
say(`\n${version} can be downloaded. Publish the website to tell people, and the copies they have.`);
