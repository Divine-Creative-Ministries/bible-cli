/** What every card is made of: the brand's colors and letters, the fan, a phone, a window. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

/** The fan and its threads, from the apps' own drawing code. It's TypeScript that Node can't open by itself, so it's put together first. */
const art = await build({ stdin: { contents: "export * from './fan.ts'; export * from './threads.ts';", resolveDir: fileURLToPath(new URL('../../packages/open-light/src', import.meta.url)) }, bundle: true, write: false, format: 'esm' });
export const { cursorBox, cuts, fanPath, frameFor, pages, threadsPath, threadTo, wedge } = await import('data:text/javascript;base64,' + Buffer.from(art.outputFiles[0].contents).toString('base64'));

const near = (path) => new URL(path, import.meta.url).href;
export const shot = (name) => near(`shots/${name}.webp`);
const font = (family, file, more = '') => `@font-face { font-family: ${family}; src: url(${near(`fonts/${file}.woff2`)}); ${more} }`;

export const css = `
${font('Compass', 'compass-sans-500', 'font-weight: 500;')}
${font('Compass', 'compass-sans-700', 'font-weight: 700;')}
${font('Figtree', 'figtree', 'font-weight: 300 900;')}
${font('Literata', 'literata-latin', 'font-weight: 200 900;')}
${font('LiterataGreek', 'literata-greek', 'font-weight: 200 900;')}
${font('Hebrew', 'noto-serif-hebrew', 'font-weight: 100 900;')}
${font('Plot', 'plot-mono')}
${font('Jet', 'jetbrains-mono', 'font-weight: 100 800;')}
:root { --gold: #f4b13e; --night: #12131c; --linen: #f3ecdd; --amber: #c97a14; }
* { box-sizing: border-box; margin: 0; }
html, body { background: transparent; }
body { width: 880px; font: 400 22px/1.42 Figtree, LiterataGreek, Hebrew, sans-serif; color: var(--night); -webkit-font-smoothing: antialiased; }
.card { position: relative; width: 880px; overflow: hidden; border-radius: 30px; isolation: isolate; }
.gold { background: var(--gold); } .linen { background: var(--linen); } .night { background: var(--night); color: var(--linen); }
.card::after { content: ''; position: absolute; inset: 0; z-index: -1; background: url(${shot('grain')}) 0 0 / 200px; pointer-events: none; opacity: .55; }
.night::after { display: none; }
h1, h2, h3, .say { font: 500 60px/1.04 Compass, sans-serif; letter-spacing: -.012em; text-wrap: balance; }
h2 { font-size: 46px; } h3 { font-size: 27px; line-height: 1.16; letter-spacing: 0; }
.plot { font: 400 17px/1.3 Plot, monospace; letter-spacing: .01em; }
.bible { font-family: Literata, LiterataGreek, Hebrew, serif; }
.at { position: absolute; }
svg { display: block; overflow: visible; }
img { display: block; }
.lockup { display: flex; align-items: flex-end; gap: 13px; }
.lockup svg:first-child { width: 58px; } .lockup b { font: 500 27px/.86 Compass; letter-spacing: .06em; }
.phone { position: absolute; isolation: isolate; background: #0b0c12; border-radius: 15.4% / 7.3%; box-shadow: 0 30px 50px -22px rgb(66 38 4 / .6), 0 4px 14px rgb(66 38 4 / .22); }
.phone::before { content: ''; position: absolute; inset: 0; border-radius: inherit; border: 1.5px solid rgb(243 236 221 / .2); z-index: 2; }
.phone span { position: absolute; inset: 0; margin: 3%; border-radius: 13.2% / 6.2%; overflow: hidden; } .phone img { width: 100%; }
.night .phone { box-shadow: 0 0 0 1px rgb(243 236 221 / .14); }
.window { position: absolute; border-radius: 13px; overflow: hidden; background: #17181f; color: var(--linen); box-shadow: 0 34px 60px -26px rgb(66 38 4 / .7), 0 5px 16px -5px rgb(66 38 4 / .4); }
.window header { display: flex; align-items: center; gap: 7px; height: 30px; padding: 0 13px; background: #22242d; font: 400 12.5px Jet; color: rgb(243 236 221 / .6); }
.window header i { width: 10px; height: 10px; border-radius: 50%; background: rgb(243 236 221 / .24); } .window header em { margin-left: 8px; font-style: normal; }
.window img { width: 100%; }
.night .window { box-shadow: 0 0 0 1px rgb(243 236 221 / .15); }
.term { font: 400 16px/1.56 Jet, Hebrew, LiterataGreek, monospace; font-variant-ligatures: none; white-space: pre; }
.term b { font-weight: 400; color: var(--gold); } .term u { text-decoration: none; color: rgb(243 236 221 / .56); }
.pill { display: inline-block; white-space: nowrap; padding: 9px 17px 8px; border-radius: 99px; background: var(--night); color: var(--gold); font: 400 18px/1.2 Plot; }
.night .pill { background: var(--gold); color: var(--night); }
`;

export const mark = (ink = 'currentColor', accent = 'var(--linen)', cut = 'full') =>
  `<svg viewBox="0 0 300 150"><path fill="${ink}" d="${fanPath[cut]}"/><rect fill="${accent}" ${attrs(cursorBox(cut))}/></svg>`;
export const lockup = (accent) => `<div class="lockup">${mark('currentColor', accent, 'small')}<b>BIBLE CLI</b></div>`;
export const attrs = (o) => Object.entries(o).map(([k, v]) => `${k}="${v}"`).join(' ');

/** The fan with a number for each book: every page faint, and lit as far out as its number. */
export const chart = (values, { ink, dim, accent }) => {
  const { hole } = cuts.full, most = Math.max(...values);
  const lit = pages.full.filter((p) => values[p.book - 1] > 0).map((p) => wedge(p, hole, hole + 8 + ((150 - hole - 8) * values[p.book - 1]) / most));
  return `<path fill="${dim}" d="${fanPath.full}"/><path fill="${ink}" d="${lit.join('')}"/><rect fill="${accent}" ${attrs(cursorBox('full'))}/>`;
};
export const phone = (name, x, y, width) => `<div class="phone" style="left:${x}px;top:${y}px;width:${width}px;height:${Math.round(width * 2.13)}px"><span><img src="${shot('phone-' + name)}"></span></div>`;
export const windowed = (title, body, style) => `<div class="window" style="${style}"><header><i></i><i></i><i></i><em>${title}</em></header>${body}</div>`;
export const numbers = JSON.parse(readFileSync(new URL('numbers.json', import.meta.url), 'utf8'));
export const n = (v) => v.toLocaleString('en-US');
