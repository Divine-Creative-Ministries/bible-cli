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
const { fanPath, pages, wedge } = await import('data:text/javascript;base64,' + Buffer.from(art.outputFiles[0].contents).toString('base64'));

/** What Apple takes: the 6.9 inch iPhone, and the 13 inch iPad. Everything below is measured in hundredths of the picture's width. */
const sizes = {
  phone: { folder: 'iphone-6.9', width: 1320, height: 2868, head: 13.5, line: 4.9, pad: 7, from: 8 },
  pad: { folder: 'ipad-13', width: 2064, height: 2752, head: 9, line: 3, pad: 7, from: 5.6 },
};
const shots = { phone: [1206, 2622], pad: [2064, 2752], watch: [416, 496] };

/** The rays of the fan, as long as the page is big. */
const rays = (ink, [x, y], hole = 26) => `<svg class="rays" viewBox="0 0 300 300" style="left:${x - 150}cqw;top:${y - 150}cqw"><g fill="${ink}">${pages.full.map((p) => `<path d="${wedge(p, hole, 420)}"/>`).join('')}</g></svg>`;
/** Somebody's way across the page, with the places they stopped. */
const way = (d, stops) => `<svg class="way" viewBox="0 0 100 220"><path d="${d}"/>${stops.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.7"/>`).join('')}</svg>`;
/** One word, as big as the page. */
const giant = (word, style) => `<div class="giant" style="${style}">${word}</div>`;
/** A device with a photo of the app in it. `at` is its left side, its top and its width. */
const device = (kind, name, [left, top, width], turn = 0) => `<div class="device ${kind}" style="left:${left}cqw;top:${top}cqw;font-size:${width / 100}cqw;rotate:${turn}deg"><b></b><span><img src="${near(`shots/${kind}-${name}.webp`)}"></span></div>`;
/**
 * A part of a photo, lifted out of the device and made bigger, so it can be read in a list of search results. `from` is in the
 * photo's own pixels, and nothing in it is changed. `edge` is room around it, in the color of the app's page.
 */
const lift = (kind, name, [x, y, w, h], [left, top, width], round, edge = 0) => {
  const k = (width - 2 * edge) / w, photo = `shots/${kind}-${name}.webp`, corners = [].concat(round).map((r) => r + 'cqw').join(' ');
  return `<div class="lift" style="left:${left}cqw;top:${top}cqw;padding:${edge}cqw;border-radius:${corners}${edge ? ';background:var(--linen)' : ''}"><i style="width:${w * k}cqw;height:${h * k}cqw;border-radius:${edge ? 0 : corners};background:url(${near(photo)}) ${-x * k}cqw ${-y * k}cqw / ${shots[kind][0] * k}cqw auto"></i></div>`;
};

/**
 * The pictures, in the order they're shown. Three of them fit in the search results, and those three are one verse: read,
 * looked into, and heard. No two are laid out the same way, so somebody who's swiping sees something new each time.
 */
const cards = [
  {
    name: 'read', ground: 'gold', say: 'The Bible,<br>word by word.', line: 'Read it, hear it, and study every word.', brand: true,
    phone: () => [rays('rgb(18 19 28 / .1)', [100, 219]), device('phone', 'read', [6, 64, 88]), lift('phone', 'read', [62, 1688, 1088, 200], [2.5, 175.8, 95], 3.4, 2.6)],
    pad: () => [rays('rgb(18 19 28 / .1)', [100, 135]), device('pad', 'read', [8, 40, 84]), lift('pad', 'read', [350, 678, 1368, 140], [4, 66, 92], 2, 1.6)],
  },
  {
    name: 'word', ground: 'night', say: 'Hold “Light.”', line: 'See the Greek or Hebrew<br>behind any word.', lineAt: { phone: 75 },
    phone: () => [rays('rgb(244 177 62 / .15)', [0, 219]), giant('φῶς', 'left:0;width:100cqw;top:14cqw;font-size:45cqw'), lift('phone', 'word', [26, 1115, 1153, 1420], [2, 99.8, 96], [9.8, 9.8, 0, 0])],
    pad: () => [rays('rgb(244 177 62 / .15)', [0, 135]), giant('φῶς', 'right:4cqw;top:2.8cqw;font-size:20.5cqw'), device('pad', 'word', [8, 40, 84]), lift('pad', 'word', [455, 1213, 1154, 798], [5, 60, 90], 6)],
  },
  {
    name: 'listen', ground: 'linen', say: 'Hear every<br>word light up.', line: 'The whole Bible, read out loud.',
    phone: () => [device('phone', 'listen', [9, 55, 118])],
    pad: () => [device('pad', 'listen', [11, 37, 112])],
  },
  {
    name: 'journey', ground: 'night', say: 'Go where<br>they went.', line: 'Follow Paul from town to town, with the verses for each stop.',
    phone: () => [way('M106 4 C 96 2, 89 8, 91 15 S 82 26, 85 33 S 95 44, 90 62', [[91, 15], [85, 33]]), device('phone', 'journey', [8, 66, 84]), lift('phone', 'journey', [42, 500, 1122, 762], [3, 92, 94], 5)],
    pad: () => [way('M106 4 C 97 2, 91 5, 92 10 S 84 15, 85 20 S 92 28, 90 38', [[92, 10], [85, 20]]), device('pad', 'journey', [8, 42, 84]), lift('pad', 'journey', [420, 295, 1225, 830], [4, 52, 92], 3)],
  },
  {
    name: 'family', ground: 'gold', say: 'Meet the<br>family.', line: 'Everyone the Bible names. The gold line leads to Jesus.',
    phone: () => [device('phone', 'family', [8, 62, 84]), lift('phone', 'family', [38, 548, 1144, 1330], [3, 93, 94], 6)],
    pad: () => [device('pad', 'family', [8, 41, 84]), lift('pad', 'family', [410, 668, 910, 900], [13, 55.2, 74], 3.6)],
  },
  {
    name: 'journal', ground: 'linen', say: 'Keep what<br>you <mark>notice.</mark>', line: 'Highlights, notes and prayers, all in one journal.',
    phone: () => [device('phone', 'journal', [9, 62, 82]), lift('phone', 'journal', [42, 1058, 1122, 341], [1.5, 126.6, 94], 4.4), lift('phone', 'journal', [42, 1437, 1122, 504], [4.5, 157.2, 94], 4.4)],
    pad: () => [device('pad', 'journal', [8, 42, 84]), lift('pad', 'journal', [420, 556, 1224, 178], [2, 62.5, 92], 2.4), lift('pad', 'journal', [420, 753, 1224, 281], [6, 77, 92], 2.4)],
  },
  {
    name: 'report', ground: 'night', say: 'Bring your<br>own AI.', line: 'It studies the Bible’s own words, and saves what it finds.',
    phone: () => [device('phone', 'report', [8, 66, 84]), lift('phone', 'report', [36, 1310, 1134, 432], [3, 148, 94], 5)],
    pad: () => [device('pad', 'report', [8, 43.5, 84]), lift('pad', 'report', [430, 566, 1200, 236], [3, 61.5, 94], 3), lift('pad', 'report', [435, 925, 1193, 441], [4.5, 81.2, 91], 4.6)],
  },
  {
    name: 'everywhere', ground: 'gold', say: 'Your place<br>goes with you.', line: 'On your iPhone, your iPad and your Apple Watch.',
    phone: () => [device('pad', 'read', [5, 64, 84]), device('phone', 'listen', [49, 98, 47]), device('watch', 'chapters', [9, 158, 38])],
    pad: () => [device('pad', 'read', [7, 40, 62]), device('phone', 'listen', [60, 49, 33]), device('watch', 'chapters', [13, 97, 24])],
  },
];

const font = (family, file, more = '') => `@font-face { font-family: ${family}; src: url(${near(`../../../gateway/public/fonts/${file}.woff2`)}); ${more} }`;
const css = (s) => `
${font('Compass', 'compass-sans-medium', 'font-weight: 500;')} ${font('Figtree', 'figtree', 'font-weight: 300 900;')} ${font('Literata', 'literata', 'font-weight: 200 900;')}
:root { --gold: #f4b13e; --night: #12131c; --linen: #f3ecdd; }
* { box-sizing: border-box; margin: 0; }
html, body { width: ${s.width}px; height: ${s.height}px; overflow: hidden; }
main { position: relative; width: ${s.width}px; height: ${s.height}px; overflow: hidden; container-type: inline-size; isolation: isolate; -webkit-font-smoothing: antialiased; }
.gold { background: var(--gold); color: var(--night); } .linen { background: var(--linen); color: var(--night); } .night { background: var(--night); color: var(--linen); }
header { position: absolute; left: ${s.pad}cqw; right: 3cqw; top: ${s.from}cqw; }
.brand { display: flex; align-items: center; gap: ${s.line * 0.44}cqw; font: 500 ${s.line * 1.06}cqw/1 Compass; margin-bottom: ${s.line * 0.9}cqw; } .brand svg { height: ${s.line * 1.1}cqw; }
h1 { font: 500 ${s.head}cqw/1.02 Compass; letter-spacing: -.016em; isolation: isolate; }
/* behind the line above it, so it doesn't cut the tails of its letters */
mark { position: relative; z-index: -1; color: inherit; background: var(--gold); padding: 0 .12em .02em; margin: 0 -.12em; }
p { margin-top: ${s.line * 0.62}cqw; font: 500 ${s.line}cqw/1.3 Figtree; max-width: ${s.line > 4 ? 82 : 62}cqw; text-wrap: balance; } .night p { color: rgb(243 236 221 / .78); }
.giant { position: absolute; text-align: center; font-family: Literata; font-weight: 400; line-height: 1.3; color: var(--gold); }
.device { position: absolute; width: 100em; background: #0a0b10; box-shadow: 0 0 0 .5em #3c3d46, 0 0 0 .75em #85868f, 0 0 0 1.05em #26272e, 0 5em 9em -2em rgb(30 18 4 / .5), 0 1em 3em rgb(30 18 4 / .22); }
.device span { display: block; overflow: hidden; } .device img { display: block; width: 100%; }
.device.phone { padding: 2.5em; border-radius: 15.6em; } .phone span { border-radius: 13.1em; }
.device.pad { padding: 2.1em; border-radius: 5.4em; } .pad span { border-radius: 3.3em; }
.device.watch { padding: 5.4em 5em; border-radius: 29em; } .watch span { border-radius: 24em; }
/* the buttons on its sides */
.device b { position: absolute; z-index: -1; } .phone b { left: -1.9em; top: 38em; width: 1.4em; height: 11em; border-radius: 1em 0 0 1em; background: #4a4b54; box-shadow: 0 14em 0 #4a4b54, 0 -13em 0 0 #4a4b54; } .pad b { display: none; }
.watch b { right: -4.4em; top: 27em; width: 6em; height: 19em; border-radius: 0 2.6em 2.6em 0; background: linear-gradient(#6b6c75, #33343c 30%, #33343c 70%, #6b6c75); }
.lift { position: absolute; box-shadow: 0 0 0 .14cqw rgb(18 19 28 / .1), 0 3.4cqw 7cqw -1.4cqw rgb(30 18 4 / .5), 0 .8cqw 2cqw rgb(30 18 4 / .18); } .lift i { display: block; }
.rays { position: absolute; z-index: -1; width: 300cqw; overflow: visible; }
.way { position: absolute; z-index: -1; left: 0; top: 0; width: 100cqw; } .way path { fill: none; stroke: var(--gold); stroke-width: .75; stroke-linecap: round; stroke-dasharray: .1 2; } .way circle { fill: var(--gold); }
`;
/** The fan by the name, as it is on the app's own icon. */
const mark = `<svg viewBox="0 0 300 150"><path fill="currentColor" d="${fanPath.small}"/></svg>`;

const wanted = process.argv.slice(2);
const list = Object.entries(sizes).flatMap(([kind, s]) => cards.map((c, i) => ({ ...c, kind, s, file: `${s.folder}/${i + 1}-${c.name}.jpg` })))
  .filter((c) => !wanted.length || wanted.some((w) => c.file.includes(w) || c.kind === w));
const work = mkdtempSync(join(tmpdir(), 'store-'));

async function draw({ name, ground, say, line, lineAt, brand, kind, s, file, ...card }) {
  const id = join(work, `${kind}-${name}`);
  writeFileSync(id + '.html', `<!doctype html><meta charset="utf-8"><style>${css(s)}</style><main class="${ground}"><header>${brand ? `<div class="brand">${mark}Bible CLI</div>` : ''}<h1>${say}</h1><p${lineAt?.[kind] ? ` style="position:absolute;top:${lineAt[kind] - s.from}cqw"` : ''}>${line}</p></header>${card[kind]().join('')}</main>`);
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
