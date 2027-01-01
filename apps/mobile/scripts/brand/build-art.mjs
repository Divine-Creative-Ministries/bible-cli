// Draws the welcome landscape, the app icons and the splash marks from the Open Light brand masters.
// You only need this when the brand changes.
//
//   LIB=/path/to/logo-graphic-library node scripts/brand/build-art.mjs
//
// It draws with sharp, which other tools here already install. If it's ever missing: npm install --no-save sharp
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const LIB = process.env.LIB;
if (!LIB) throw new Error('Set LIB to the logo-graphic-library folder.');
const require = createRequire(import.meta.url);
const get = (p) => require(join(LIB, 'library', p));
const hills = get('scenes/low-hills/low-hills.js');
const brand = get('brands/open-light/open-light.js');
const master = (name) => readFileSync(join(LIB, `library/brands/open-light/masters/${name}.svg`), 'utf8');
const out = (p) => fileURLToPath(new URL(`../../assets/${p}`, import.meta.url));
mkdirSync(out('art'), { recursive: true });

const NIGHT = '#12131c';
const GOLD = '#f4b13e';
const LINEN = '#f3ecdd';
const S = 1024;

// The cover poster's valley, with the land cut out of the sky so a live fan can rise behind it.
const raw = ({ data, width, height }) => sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: 4 } });
// One valley, five lights. The land is the same in each, so fading from one to the next is a sunrise.
const lights = {
  night: { sky: ['#0b0c15', '#1a1d31', '#51486a'], land: ['#07070d', '#141627', '#2b2d49', '#6a6384'] },
  ember: brand.palettes.land,
  gold: { sky: ['#f0a22e', '#f7c163', '#ffeac0'], land: ['#1c0f12', '#6b2a1d', '#d07a2c', '#ffdc95'] },
  morning: { sky: ['#c3d2cf', '#f0e6cc', '#fff6e0'], land: ['#1b1711', '#6b5a33', '#c7a75c', '#fbeec6'] },
  lamp: { sky: ['#5b2f2a', '#c4793f', '#ffd296'], land: ['#170b0e', '#47211e', '#a55a34', '#ffc684'] },
};
const look = { seed: 16, haze: 0.42, trees: 5, sun: 200, relief: 0.8, width: 1080, height: 1920, horizon: 0.5 };
const open = hills.sky({ ...look, palette: lights.ember });
if (!process.env.MARKS) for (const [name, palette] of Object.entries(lights)) {
  const scene = hills({ ...look, palette });
  const land = new Uint8ClampedArray(scene.data);
  // far hills are mostly haze, but the fan still has to stand behind them
  for (let i = 0; i < open.length; i++) land[i * 4 + 3] = 255 * Math.min(1, Math.max(0, (1 - open[i]) / 0.06));
  await raw({ data: land, width: scene.width, height: scene.height }).webp({ quality: 76, alphaQuality: 82, effort: 6 }).toFile(out(`art/${name}-hills.webp`));
  // The sky is a smooth gradient, so a small copy is enough. A grain too fine to see keeps it from banding,
  // and only the best quality keeps the grain: any less turns it into blocks on a poster.
  const air = await raw(hills({ ...look, palette, width: 108, height: 192, relief: 0.001, trees: 0, haze: 0 })).removeAlpha().blur(3).resize(432, 768, { kernel: 'cubic' }).raw().toBuffer();
  let seed = 7;
  const grain = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let i = 0; i < air.length; i += 3) {
    const g = grain() * 3.2;
    for (let k = 0; k < 3; k++) air[i + k] = Math.max(0, Math.min(255, Math.round(air[i + k] + g)));
  }
  await sharp(air, { raw: { width: 432, height: 768, channels: 3 } }).webp({ quality: 100, smartSubsample: true }).toFile(out(`art/${name}-sky.webp`));
}

const png = (svg, size, file) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png({ compressionLevel: 9 }).toFile(out(file));
// Apple won't take an app icon with an alpha channel, even a solid one.
const icon = (svg, file) => sharp(Buffer.from(svg), { density: 300 }).resize(S, S).flatten().png({ compressionLevel: 9 }).toFile(out(file));
await icon(master('app-icon'), 'icon.png');
await icon(master('app-icon-dark'), 'icon-dark.png');
await icon(master('app-icon-one-ink'), 'icon-tinted.png');
await png(master('favicon'), 96, 'favicon.png');

// Marks on a clear square, centered on their own box. `width` is the fan's width in pixels.
const mark = (name, width, ink, cursor) => {
  const [pages, stem] = [...master(name).matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]);
  const k = width / 300;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}"><g transform="translate(${(S - width) / 2} ${S / 2 - width / 4}) scale(${k})"><path fill="${ink}" d="${pages}"/><path fill="${cursor}" d="${stem}"/></g></svg>`;
};
// Android shows the middle 72 of 108 dp, and only a 66 dp circle is safe from every launcher's mask.
await png(mark('mark-small', 500, NIGHT, LINEN), S, 'android-icon-foreground.png');
await png(mark('mark-small', 500, '#fff', '#fff'), S, 'android-icon-monochrome.png');
await png(mark('mark', S, NIGHT, LINEN), S, 'splash-icon.png');
await png(mark('mark', S, GOLD, LINEN), S, 'splash-icon-dark.png');
// Android draws a notification's icon as a white shape on nothing.
await png(mark('mark-small', 940, '#fff', '#fff'), 96, 'notification-icon.png');
// The picture on the lock screen while the Bible is read aloud: the mark on gold.
await png(mark('mark', 660, NIGHT, LINEN).replace('<g ', `<rect width="${S}" height="${S}" fill="${GOLD}"/><g `), 720, 'art/listen.png');

// The home screen widgets. A widget runs apart from the app and can't draw the valley itself,
// so each light is one flat picture: the sky, the fan, the land, and the ground going dark under the words.
mkdirSync(out('widget'), { recursive: true });
const [PAGES, STEM] = [...master('mark').matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]);
const suns = { night: [GOLD, LINEN, '#0d0e18'], ember: [GOLD, LINEN, NIGHT], gold: ['#fff3d3', NIGHT, '#3b1a14'], morning: [GOLD, NIGHT, '#42371f'], lamp: ['#ffd296', '#2a1a12', '#2a1414'] };
for (const [name, [ink, cursor, ground]] of Object.entries(suns)) {
  const [w, h] = [640, 672];
  const tall = Math.round((w * 1920) / 1080);
  const scene = { ...look, width: w, height: tall };
  const cut = hills.sky({ ...scene, palette: lights.ember });
  const land = hills({ ...scene, palette: lights[name] });
  const cover = new Uint8ClampedArray(land.data);
  for (let i = 0; i < cut.length; i++) cover[i * 4 + 3] = 255 * Math.min(1, Math.max(0, (1 - cut[i]) / 0.06));
  const air = await raw(hills({ ...look, palette: lights[name], width: 108, height: 192, relief: 0.001, trees: 0, haze: 0 })).removeAlpha().blur(3).resize(w, tall, { kernel: 'cubic' }).raw().toBuffer();
  const skyline = tall * 0.475;
  const k = (w * 0.62) / 300;
  const sun = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${tall}"><g transform="translate(${w / 2 - 150 * k} ${skyline - 141 * k}) scale(${k})"><path fill="${ink}" d="${PAGES}"/><path fill="${cursor}" d="${STEM}"/></g></svg>`;
  const stop = (at, a) => `<stop offset="${at}" stop-color="${ground}" stop-opacity="${a}"/>`;
  const dusk = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x2="0" y2="1">${stop(0.4, 0)}${stop(0.56, 0.7)}${stop(0.78, 0.94)}${stop(1, 1)}</linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`;
  const whole = await sharp(air, { raw: { width: w, height: tall, channels: 3 } })
    .composite([{ input: Buffer.from(sun) }, { input: await raw({ data: cover, width: w, height: tall }).png().toBuffer() }])
    .png()
    .toBuffer();
  const framed = await sharp(whole).extract({ left: 0, top: Math.round(skyline - h * 0.4), width: w, height: h }).png().toBuffer();
  await sharp(framed).composite([{ input: Buffer.from(dusk) }]).jpeg({ quality: 88 }).toFile(out(`widget/${name}.jpg`));
}
// The mark by itself, for a gold widget and a night one.
for (const [name, ink] of [['day', NIGHT], ['night', GOLD]])
  for (const [cut, width] of [['mark-small', 180], ['mark', 480]]) {
    const [pages, stem] = [...master(cut).matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 150" width="${width}" height="${width / 2}"><path fill="${ink}" d="${pages}"/><path fill="${LINEN}" d="${stem}"/></svg>`;
    await sharp(Buffer.from(svg), { density: 300 }).resize(width, width / 2).png({ compressionLevel: 9 }).toFile(out(`widget/${cut}-${name}.png`));
  }
// What Android's widget picker shows for "Pick up your Bible".
{
  const [P, k] = [540, 3];
  const [pages, stem] = [...master('mark-small').matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]);
  // in a plain sans, because Android draws the real one in the phone's own typeface
  const line = (text, size) => sharp({ text: { text: `<span foreground="${NIGHT}">${text}</span>`, font: `Helvetica ${size}`, rgba: true, dpi: 72 } }).png().toBuffer();
  const card = `<svg xmlns="http://www.w3.org/2000/svg" width="${P}" height="${P}"><rect width="${P}" height="${P}" rx="${24 * k}" fill="${GOLD}"/><g transform="translate(${18 * k} ${18 * k}) scale(${(56 * k) / 300})"><path fill="${NIGHT}" d="${pages}"/><path fill="${LINEN}" d="${stem}"/></g></svg>`;
  await sharp(Buffer.from(card))
    .composite([
      { input: await line('John 1', 27 * k), left: 18 * k, top: 116 * k },
      { input: await line('Pick up at verse 5', 14 * k), left: 18 * k, top: 148 * k },
    ])
    .png({ compressionLevel: 9, palette: true })
    .toFile(out('widget/reading-preview.png'));
}
