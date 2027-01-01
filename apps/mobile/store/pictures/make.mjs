/**
 * Draws the pictures on the App Store page, into ../screenshots.
 *
 *   npm run store:pictures               all of them
 *   npm run store:pictures -- word pad   the ones with these in their names
 *
 * Each one is a small web page the size Apple asks for, photographed by Chrome. The apps in them are photos of the real
 * app in shots/, with a practice study in it. The watch's go in as they are: Apple wants nothing around those.
 */
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { build } from 'esbuild';

const sharp = createRequire(import.meta.url)('sharp');
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const out = fileURLToPath(new URL('../screenshots/', import.meta.url));
const near = (path) => new URL(path, import.meta.url).href;

/** The fan, from the apps' own drawing code. It's TypeScript that Node can't open by itself, so it's put together first. */
const art = await build({ entryPoints: [join(root, 'packages/open-light/src/fan.ts')], bundle: true, write: false, format: 'esm' });
const { pages, wedge } = await import('data:text/javascript;base64,' + Buffer.from(art.outputFiles[0].contents).toString('base64'));

/** What Apple takes: the 6.9 inch iPhone, and the 13 inch iPad. `unit` is a hundredth of the picture's width. */
const sizes = {
  phone: { folder: 'iphone-6.9', width: 1320, height: 2868, device: 81, top: 55, ratio: 2622 / 1206, bezel: 2.1, round: 11.1, head: 12.2, line: 4.05, pad: 7.6, from: 7.4 },
  pad: { folder: 'ipad-13', width: 2064, height: 2752, device: 82, top: 34.4, ratio: 2752 / 2064, bezel: 1.7, round: 3.2, head: 8.2, line: 2.6, pad: 7.4, from: 5.2 },
};

/** The rays of the fan, as long as the page is big. They come out from behind the device, which stands where the cursor does. */
const rays = (ink, { x, y, hole = 26 }) => `<svg class="rays" viewBox="0 0 300 300" style="left:${x - 150}cqw;top:${y - 150}cqw"><g fill="${ink}">${pages.full.map((p) => `<path d="${wedge(p, hole, 420)}"/>`).join('')}</g></svg>`;
/** Somebody's way across the page, with the places they stopped. */
const way = (d, stops) => `<svg class="way" viewBox="0 0 100 220"><path d="${d}"/>${stops.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.5"/>`).join('')}</svg>`;

/** The words over each picture, in the order they're shown. The first three are what somebody sees in the search results. */
const cards = [
  { name: 'read', ground: 'gold', say: 'Open the Word.<br>Follow the light.', line: 'Read it, hear it, and study every word.', behind: (s) => rays('rgb(18 19 28 / .085)', { x: 50, y: (100 * s.height) / s.width - 6 }) },
  { name: 'word', ground: 'night', say: 'Hold “Light.”<br>See <b>φῶς.</b>', line: 'The Greek or Hebrew behind every word, and everywhere else it’s used.' },
  { name: 'listen', ground: 'linen', say: 'Hear it read,<br>word <i>by word.</i>', line: 'The whole Bible out loud. Each word lights up as it’s said.' },
  { name: 'journey', ground: 'night', say: 'Go where<br>they went.', line: 'Follow Paul from town to town, with the verses for each stop.', behind: (s) => way(...s.way) },
  { name: 'family', ground: 'gold', say: 'Meet the<br>family.', line: 'Everyone the Bible names. The gold line leads to Jesus.' },
  { name: 'journal', ground: 'linen', say: 'Keep what<br>you <mark>notice.</mark>', line: 'Highlights, notes and prayers, all in one journal.' },
  { name: 'report', ground: 'night', say: 'Bring your<br>own AI.', line: 'It works from the Bible’s own words, and saves what it finds to your study.' },
  { name: 'plans', ground: 'gold', say: 'Your place<br>goes with you.', line: 'On your iPhone, your iPad and your Apple Watch.', only: 'phone', front: () => `<div class="watch"><span><img src="${near('shots/watch-listen.webp')}"></span></div>` },
];
sizes.phone.way = ['M106 7 C 94 4, 88 14, 90 21 S 76 27, 73 36 S 84 46, 82 58', [[90, 21], [73, 36]]];
sizes.pad.way = ['M106 4 C 97 2, 91 7, 92 12 S 86 17, 85 22 S 90 29, 89 37', [[92, 12], [85, 22]]];

const font = (family, file, more = '') => `@font-face { font-family: ${family}; src: url(${near(`../../../gateway/public/fonts/${file}.woff2`)}); ${more} }`;
const css = (s) => `
${font('Compass', 'compass-sans-medium', 'font-weight: 500;')} ${font('Figtree', 'figtree', 'font-weight: 300 900;')} ${font('Literata', 'literata', 'font-weight: 200 900;')}
:root { --gold: #f4b13e; --night: #12131c; --linen: #f3ecdd; }
* { box-sizing: border-box; margin: 0; }
html, body { width: ${s.width}px; height: ${s.height}px; overflow: hidden; }
main { position: relative; width: ${s.width}px; height: ${s.height}px; overflow: hidden; container-type: inline-size; isolation: isolate; -webkit-font-smoothing: antialiased; }
.gold { background: var(--gold); color: var(--night); } .linen { background: var(--linen); color: var(--night); } .night { background: var(--night); color: var(--linen); }
header { position: absolute; left: ${s.pad}cqw; right: 3cqw; top: ${s.from}cqw; }
h1 { font: 500 ${s.head}cqw/1.02 Compass; letter-spacing: -.014em; } h1 i { font-style: normal; opacity: .38; } h1 b { font: 400 1.02em/.9 Literata; color: var(--gold); }
mark { color: inherit; background: var(--gold); padding: 0 .12em .02em; margin: 0 -.12em; }
p { margin-top: ${s.line * 0.72}cqw; font: 500 ${s.line}cqw/1.34 Figtree; max-width: ${s.device - 8}cqw; text-wrap: balance; } .night p { color: rgb(243 236 221 / .74); }
.device { position: absolute; left: ${(100 - s.device) / 2}cqw; top: ${s.top}cqw; width: ${s.device}cqw; padding: ${s.bezel}cqw; background: #0b0c12; border-radius: ${s.round + s.bezel}cqw; box-shadow: 0 4cqw 8cqw -2.5cqw rgb(66 38 4 / .55), 0 .4cqw 1.6cqw rgb(66 38 4 / .2); }
.device::after { content: ''; position: absolute; inset: 0; border-radius: inherit; border: .22cqw solid rgb(243 236 221 / .26); }
.device img { display: block; width: 100%; aspect-ratio: 1 / ${s.ratio}; border-radius: ${s.round}cqw; }
.rays { position: absolute; z-index: -1; width: 300cqw; overflow: visible; }
.way { position: absolute; z-index: -1; left: 0; top: 0; width: 100cqw; } .way path { fill: none; stroke: var(--gold); stroke-width: .62; stroke-linecap: round; stroke-dasharray: .1 1.7; } .way circle { fill: var(--gold); }
.watch { position: absolute; right: 4.5cqw; top: 157cqw; width: 45cqw; padding: 2.5cqw 2.3cqw; background: #0b0c12; border-radius: 13cqw; box-shadow: 0 3cqw 7cqw -1.5cqw rgb(40 22 2 / .8), 0 0 0 .22cqw rgb(243 236 221 / .3); }
.watch::before { content: ''; position: absolute; right: -1.7cqw; top: 13cqw; width: 2.4cqw; height: 8.6cqw; border-radius: 0 1.1cqw 1.1cqw 0; background: #24252e; z-index: -1; box-shadow: 0 0 0 .2cqw rgb(243 236 221 / .22); }
.watch span { display: block; overflow: hidden; border-radius: 10.6cqw; } .watch img { display: block; width: 100%; }
`;

const wanted = process.argv.slice(2);
const list = Object.entries(sizes).flatMap(([kind, s]) => cards.filter((c) => !c.only || c.only === kind).map((c, i) => ({ ...c, kind, s, file: `${s.folder}/${i + 1}-${c.name}.jpg` })))
  .filter((c) => !wanted.length || wanted.some((w) => c.file.includes(w) || c.kind === w));
const work = mkdtempSync(join(tmpdir(), 'store-'));

async function draw({ name, ground, say, line, behind, front, kind, s, file }) {
  const id = join(work, `${kind}-${name}`);
  writeFileSync(id + '.html', `<!doctype html><meta charset="utf-8"><style>${css(s)}</style><main class="${ground}">${behind?.(s) ?? ''}<header><h1>${say}</h1><p>${line}</p></header><div class="device"><img src="${near(`shots/${kind}-${name}.webp`)}"></div>${front?.(s) ?? ''}</main>`);
  // Chrome's window can come out shorter than it was asked for, so it's asked for more, and the picture is cut out of it
  await promisify(execFile)(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--no-first-run', `--user-data-dir=${id}`, '--force-device-scale-factor=1',
    `--window-size=${s.width},${s.height + 200}`, '--virtual-time-budget=1500', `--screenshot=${id}.png`, 'file://' + id + '.html']);
  mkdirSync(join(out, s.folder), { recursive: true });
  // a JPEG has no see-through parts, which Apple doesn't take
  await sharp(id + '.png').extract({ left: 0, top: 0, width: s.width, height: s.height }).jpeg({ quality: 92, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(join(out, file));
  console.log(`${file}  ${Math.round(statSync(join(out, file)).size / 1024)} KB`);
}

try {
  await Promise.all(Array.from({ length: 4 }, async () => { while (list.length) await draw(list.shift()); }));
  if (!wanted.length || wanted.includes('watch')) {
    mkdirSync(join(out, 'watch-46mm'), { recursive: true });
    await Promise.all(['listen', 'chapters', 'verse', 'prayers', 'speak'].map((n, i) => sharp(fileURLToPath(near(`shots/watch-${n}.webp`))).removeAlpha().png().toFile(join(out, `watch-46mm/${i + 1}-${n}.png`))));
  }
} finally { rmSync(work, { recursive: true, force: true }); }
