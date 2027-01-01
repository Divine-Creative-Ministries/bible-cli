// Turns the Open Light brand's two outline scripts, Compass Sans and Plot Mono, into the TTF files
// in assets/fonts. You only need this when the brand's letters change.
//
//   python3 -m venv .venv && .venv/bin/pip install fonttools skia-pathops
//   LIB=/path/to/logo-graphic-library PYTHON=.venv/bin/python node scripts/brand/build-fonts.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LIB = process.env.LIB;
if (!LIB) throw new Error('Set LIB to the logo-graphic-library folder.');
const require = createRequire(import.meta.url);
const sans = require(join(LIB, 'library/type/compass-sans/compass-sans.js'));
const mono = require(join(LIB, 'library/type/plot-mono/plot-mono.js'));
const accents = [...'ÀÁÂÄÅÃÇÈÉÊËÌÍÎÏÑÒÓÔÖÕÙÚÛÜÝàáâäåãçèéêëìíîïñòóôöõùúûüýÿāēīōūĀĒĪŌŪ'];

// Stem weights in thousandths of the size. The brand sets headlines from 88 to 96.
const weights = { 500: 92, 700: 112 };
const compass = Object.fromEntries(
  Object.entries(weights).map(([style, weight]) => {
    const set = { size: 1000, weight };
    const gap = 74 - weight * 0.12;
    const wide = (t) => sans.width(t, set);
    const chars = [...sans.characters].filter((c) => c !== ' ');
    const I = wide('I');
    const right = {};
    const left = {};
    const glyphs = {};
    for (const c of [...chars, ...accents.filter(sans.has)]) {
      right[c] = wide(c + 'I') - wide(c) - I - gap;
      left[c] = wide('I' + c) - wide(c) - I - gap;
      glyphs[c] = { d: sans.path(c, set), width: wide(c), left: left[c], right: right[c] };
    }
    const kern = [];
    for (const a of chars)
      for (const b of chars) {
        const by = Math.round(wide(a + b) - wide(a) - wide(b) - right[a] - left[b]);
        if (by) kern.push([a, b, by]);
      }
    return [style, { glyphs, kern, space: 250 }];
  }),
);
const plot = Object.fromEntries([...mono.characters].filter((c) => c !== ' ').map((c) => [c, mono.path(c, { x: 0, y: 0, size: 700 })]));

const file = join(mkdtempSync(join(tmpdir(), 'open-light-')), 'outlines.json');
writeFileSync(file, JSON.stringify({ compass, plot }));
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
execFileSync(process.env.PYTHON ?? 'python3', [here('build-fonts.py'), file, here('../../assets/fonts')], { stdio: 'inherit' });
