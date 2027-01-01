#!/usr/bin/env node
/**
 * Draws the app's icons from the Open Light fan, for the Mac, Windows and the
 * window itself, over T3 Code's at the same paths. You only need this when the
 * brand changes:  node apps/desktop/icons.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { cursorBox, fanPath } from '../../packages/open-light/src/fan.ts';

const out = (p, data) => {
  const at = join(dirname(fileURLToPath(import.meta.url)), 'overlay', p);
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, data);
};
const GOLD = '#f4b13e';
const NIGHT = '#12131c';
const LINEN = '#f3ecdd';

const c = cursorBox('small');
const cursor = `<rect x="${c.x}" y="${c.y}" width="${c.width}" height="${c.height}" fill="${LINEN}"/>`;
const fan = `<path d="${fanPath.small}" fill="${NIGHT}"/>`;
/** The fan where it sits in the phone's icon: seven tenths wide, a little above the middle's foot. */
const placed = (side, art, x = 0, y = 0) => `<g transform="translate(${x + side * 0.15} ${y + side * 0.325}) scale(${(side * 0.7) / 300})">${art}</g>`;
const svg = (body, size = 1024) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg>`;
const png = (body, size) => sharp(Buffer.from(svg(body)), { density: 144 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

const square = `<rect width="1024" height="1024" fill="${GOLD}"/>${placed(1024, fan + cursor)}`;
const round = (inset, radius, shade = '') => {
  const side = 1024 - inset * 2;
  return `${shade}<rect x="${inset}" y="${inset}" width="${side}" height="${side}" rx="${radius}" fill="${GOLD}"/>${placed(side, fan + cursor, inset, inset)}`;
};
// the shape and the room round it that macOS gives an icon of its own
const mac = round(100, 186, `<filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter><rect x="100" y="112" width="824" height="824" rx="186" fill="#000" opacity=".28" filter="url(#s)"/>`);
const tile = round(24, 200);

/** Several sizes in one file, the way Windows takes them. */
async function ico(body, sizes) {
  const all = await Promise.all(sizes.map((s) => png(body, s)));
  const head = Buffer.alloc(6 + 16 * all.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(all.length, 4);
  let at = head.length;
  all.forEach((data, i) => {
    const e = 6 + 16 * i;
    head[e] = head[e + 1] = sizes[i] % 256;
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(at, e + 12);
    at += data.length;
  });
  return Buffer.concat([head, ...all]);
}

const web = {
  'apple-touch-icon.png': ['t3-black-web-apple-touch-180.png', await png(round(0, 210), 180)],
  'favicon-16x16.png': ['t3-black-web-favicon-16x16.png', await png(round(0, 200), 16)],
  'favicon-32x32.png': ['t3-black-web-favicon-32x32.png', await png(round(0, 200), 32)],
  'favicon.ico': ['t3-black-web-favicon.ico', await ico(round(0, 200), [16, 32, 48])],
  'icon-192x192.png': ['t3-black-web-icon-192x192.png', await png(round(0, 210), 192)],
  'icon-512x512.png': ['t3-black-web-icon-512x512.png', await png(round(0, 210), 512)],
};
for (const [name, [prod, data]] of Object.entries(web)) {
  out(`apps/web/public/${name}`, data);
  out(`assets/prod/${prod}`, data);
}
out('assets/prod/black-ios-1024.png', await png(square, 1024));
out('assets/prod/black-universal-1024.png', await png(tile, 1024));
out('assets/prod/black-macos-1024.png', await png(mac, 1024));
out('assets/prod/t3-black-windows.ico', await ico(tile, [16, 24, 32, 48, 64, 128, 256]));
out('assets/prod/logo.svg', svg(square));

// macOS 26 puts its own glass on the layers
out('assets/prod/app-icon.icon/Assets/text.svg', svg(placed(1024, fan)));
out('assets/prod/app-icon.icon/Assets/cursor.svg', svg(placed(1024, cursor)));
const part = (n) => (parseInt(n, 16) / 255).toFixed(5);
out(
  'assets/prod/app-icon.icon/icon.json',
  `${JSON.stringify(
    {
      fill: { solid: `srgb:${part(GOLD.slice(1, 3))},${part(GOLD.slice(3, 5))},${part(GOLD.slice(5, 7))},1.00000` },
      groups: [
        { layers: [{ 'image-name': 'cursor.svg', name: 'Cursor' }], shadow: { kind: 'neutral', opacity: 0.4 }, translucency: { enabled: false, value: 0.5 } },
        { layers: [{ 'image-name': 'text.svg', name: 'Pages' }], shadow: { kind: 'neutral', opacity: 0.3 }, translucency: { enabled: false, value: 0.5 } },
      ],
      'supported-platforms': { circles: ['watchOS'], squares: 'shared' },
    },
    null,
    2,
  )}\n`,
);
// what a .dmg opens on: the app at 166,214 and the folder it goes in at 474,214
const pages = `<path d="${fanPath.full}" fill="${GOLD}" transform="translate(-260 326) scale(3.8667)"/>`;
out(
  'apps/desktop/resources/dmg/dmg-background-latest.svg',
  `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="864" viewBox="0 0 640 432">
  <rect width="640" height="432" fill="${LINEN}"/>
  ${pages}
  <text x="320" y="72" fill="${NIGHT}" font-family="Avenir Next" font-size="25" font-weight="700" text-anchor="middle">Drag Bible CLI into Applications</text>
  <path d="M286 214H350M336 199L351 214L336 229" stroke="${NIGHT}" stroke-width="3" fill="none"/>
</svg>
`,
);
console.log('Drawn.');
