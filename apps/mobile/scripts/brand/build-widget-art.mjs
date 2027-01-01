// Draws the pictures our widgets use: the AI apps' icons, because a widget can't draw a path itself, and what
// Android's widget picker shows for each widget. You only need this when an icon in packages/study/src/providerArt.ts
// or the look of an Android widget changes. ("Pick up your Bible" is drawn with the rest of the brand, in build-art.mjs.)
//
//   npx tsx scripts/brand/build-widget-art.mjs
//
// It draws with sharp, which other tools here already install. If it's ever missing: npm install --no-save sharp
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { artOf, providerArt, tileOf } from '../../../../packages/study/src/providerArt.ts';
import { fanPicture } from '../../src/lib/fanPicture.ts';
import { lengths } from '../../../../packages/study/src/year.ts';

const out = (p) => fileURLToPath(new URL(`../../assets/widget/${p}`, import.meta.url));
const dir = out('ai/');
mkdirSync(dir, { recursive: true });

const drawing = ({ paths, gradients = [] }, ink) =>
  `<defs>${gradients
    .map((g) => `<linearGradient id="${g.id}" gradientUnits="userSpaceOnUse" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}">${g.stops.map((s) => `<stop offset="${s.at}" stop-color="${s.color}" stop-opacity="${s.opacity ?? 1}"/>`).join('')}</linearGradient>`)
    .join('')}</defs>${paths.map((p) => `<path d="${p.d}" fill="${p.fill ?? ink}" fill-rule="${p.evenOdd ? 'evenodd' : 'nonzero'}"/>`).join('')}`;

const S = 132;
for (const name of Object.keys(providerArt)) {
  const { paper, ink, fill } = tileOf(name);
  const size = S * fill;
  const at = (S - size) / 2;
  const tile = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><clipPath id="tile"><rect width="${S}" height="${S}" rx="${S * 0.26}"/></clipPath><g clip-path="url(#tile)"><rect width="${S}" height="${S}" fill="${paper}"/><svg x="${at}" y="${at}" width="${size}" height="${size}" viewBox="0 0 24 24">${drawing(artOf(name), ink)}</svg></g></svg>`;
  await sharp(Buffer.from(tile)).png({ palette: true, quality: 95 }).toFile(`${dir}ai_${name}.png`);
  // a tinted home screen keeps only the shape, so there the drawing goes without its tile (Codex's own is its first path)
  const art = artOf(name);
  const bare = fill === 1 ? { ...art, paths: art.paths.slice(1) } : art;
  const line = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="${fill === 1 ? '2 2 20 20' : '-1 -1 26 26'}">${drawing(bare, '#ffffff')}</svg>`;
  await sharp(Buffer.from(line)).png({ palette: true }).toFile(`${dir}ai_${name}_line.png`);
}

// What Android's widget picker shows: the widget itself with an example in it, in a plain sans like the phone's own.
const [P, K] = [540, 3];
const [NIGHT, LINEN, GREY] = ['#12131c', '#f3ecdd', '#5b584f'];
const text = (words, size, color, width) => sharp({ text: { text: `<span foreground="${color}">${words}</span>`, font: `Helvetica ${size * K}`, rgba: true, dpi: 72, ...(width ? { width: width * K } : {}) } }).png().toBuffer();
/** `parts` are pictures by their left and either top or bottom, in points on a 180 point square. */
async function preview(name, ground, parts) {
  const card = `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}"><rect width="${P}" height="${P}" rx="${24 * K}" fill="${ground}"/></svg>`;
  const layers = [];
  for (const { input, left = 18, top, bottom } of parts) {
    const { height } = await sharp(input).metadata();
    layers.push({ input, left: left * K, top: top === undefined ? P - bottom * K - height : top * K });
  }
  await sharp(Buffer.from(card)).composite(layers).png({ compressionLevel: 9, palette: true }).toFile(out(`${name}-preview.png`));
}
const year = Array.from({ length: 66 }, (_, i) => ({ 19: 100, 43: 62, 45: 48, 1: 40, 23: 34, 40: 30, 42: 26, 49: 20, 44: 18, 2: 14, 20: 12, 66: 10, 58: 8, 50: 7 })[i + 1] ?? 0);
const fan = await sharp(Buffer.from(fanPicture(lengths(year), new Set([19, 43, 45]), { ink: NIGHT, cursor: '#c97a14', dim: 0.15, lit: 0.5, bright: 1 }, 432))).png().toBuffer();
await preview('year', LINEN, [{ input: fan, top: 20 }, { input: await text('Psalms', 23, NIGHT), bottom: 39 }, { input: await text('11h this year', 13, GREY), bottom: 18 }]);
await preview('today', LINEN, [{ input: await text('Day 12 of 21', 13, GREY), top: 20 }, { input: await text('John 12', 26, NIGHT), bottom: 42 }, { input: await text('Gospel of John', 14, GREY), bottom: 18 }]);
await preview('marks', '#9dbbd6', [{ input: await text('The Light shines in the darkness, and the darkness has not overcome it.', 17, NIGHT, 146), top: 20 }, { input: await text('John 1:5', 13, '#2b2a2c'), bottom: 18 }]);
await preview('mine', '#9dbf9f', [{ input: await text('95', 62, NIGHT), top: 22 }, { input: await text('days until Easter', 16, NIGHT), bottom: 20 }]);
await preview('agents', NIGHT, [{ input: await sharp(`${dir}ai_claude.png`).resize(38 * K).png().toBuffer(), top: 18 }, { input: await text('Saved a note', 21, LINEN), bottom: 40 }, { input: await text('3:20 PM', 13, '#b3aea7'), bottom: 18 }]);
