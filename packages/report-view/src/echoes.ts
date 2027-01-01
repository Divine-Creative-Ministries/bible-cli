/**
 * The card about where else a chapter's words are heard: the 66 books in a row,
 * an arc from this one to each passage, and the one that's lit under it, both
 * verses with the words they share marked. The whole page has them all. Where
 * the arcs go comes from packages/scripture, for the width there is.
 */
import type { EchoesPage, EchoHeard } from '@bible-cli/api-schema';
import { nameWide } from '@bible-cli/facts/letters';
import { arcAt, arcsOf, namesUnder } from '@bible-cli/scripture/arcs';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { e, line } from './html.ts';
import { more, passageAt, refTo, round, turnTo, type Look } from './parts.ts';

const n1 = (v: number) => String(+v.toFixed(1));
const NAME = 14.5;
/** How near an arc a finger has to be. */
const REACH = 44;

/** Every passage, in the order the verses here have them, with the one it echoes. */
export const heardOn = (page: EchoesPage) => page.verses.flatMap((v) => v.heard.map((h) => ({ from: v, h })));
const echoesOn = (page: EchoesPage) => heardOn(page).map(({ from, h }) => ({ here: from.start, there: h.start, start: h.start, end: h.end }));

export function arcsDrawing(page: EchoesPage, on: number, wide: number): string {
  const all = heardOn(page);
  const p = arcsOf(echoesOn(page), page.book, wide);
  const lit = all[on]!;
  // the card says which chapter this is, so it's the one that's shortened when there's no room for both
  const here = nameWide(lit.from.ref, NAME) + nameWide(lit.h.ref, NAME) + 12 > wide ? lit.from.ref.slice(lit.from.ref.lastIndexOf(' ') + 1) : lit.from.ref;
  const arc = p.arcs.find((a) => a.n === on)!;
  const [hereAt, thereAt] = namesUnder([{ text: here, x: p.from }, { text: lit.h.ref, x: arc.x }], NAME, wide) as [number, number];
  const reached = new Set(all.map(({ h }) => Math.floor(h.start / 1e6)));
  const books = p.books.map((x, i) => {
    const has = i + 1 === page.book || reached.has(i + 1);
    return `<rect class="bk${has ? ' has' : ''}" x="${n1(x - p.mark / 2)}" y="${n1(p.base + 5)}" width="${n1(p.mark)}" height="${has ? 11 : 6}" rx="${n1(p.mark / 2)}"/>`;
  });
  const drawn = [...p.arcs].sort((a, b) => Number(a.n === on) - Number(b.n === on)).map((a) => `<path class="arc${a.n === on ? ' lit' : ''}" d="${a.d}"/>`);
  return `<svg width="${n1(wide)}" height="${n1(p.base + 52)}" aria-hidden="true">${books.join('')}${drawn.join('')}<circle class="far" cx="${n1(arc.x)}" cy="${n1(p.base)}" r="5"/><circle class="here" cx="${n1(p.from)}" cy="${n1(p.base)}" r="6.5"/><text class="here" x="${n1(hereAt)}" y="${n1(p.base + 31)}" font-size="${NAME}">${e(here)}</text><text x="${n1(thereAt)}" y="${n1(p.base + 31)}" font-size="${NAME}">${e(lit.h.ref)}</text><text class="pl first" y="${n1(p.base + 49)}" font-size="10.5">${byBookNum.get(1)!.name}</text><text class="pl last" x="${n1(wide)}" y="${n1(p.base + 49)}" font-size="10.5">${byBookNum.get(66)!.name}</text></svg>`;
}
/** Which passage a finger is on, or null when it's near none. */
export const echoAt = (page: EchoesPage, wide: number, x: number, y: number): number | null => arcAt(arcsOf(echoesOn(page), page.book, wide), x, y, REACH);

const words = (h: EchoHeard) => h.words.map((w) => (w.both ? `<mark>${line(w.s)}</mark>` : line(w.s))).join('');
function heardCard(h: EchoHeard, o: Look, on = false): string {
  const inner = `<span class="ref">${e(h.ref)}</span>${h.words.length ? `<span class="qt">${words(h)}</span>` : ''}`;
  return `<li>${o.turn ? `<button type="button" class="card"${turnTo(passageAt(h.ref, o))}${on ? ' data-here' : ''}>${inner}</button>` : `<div class="card"${on ? ' data-here' : ''}>${inner}</div>`}</li>`;
}
/** A verse of this chapter over the passages it's heard in. */
const verseHtml = (v: EchoesPage['verses'][number], o: Look) => `<div class="hv">${refTo(v.ref, o)}<p class="qt">${line(v.text)}</p></div>`;

/** Under the arcs: the pair that's lit, or on the whole page all of them. */
export function heardHtml(page: EchoesPage, on: number, o: Look): string {
  const all = heardOn(page);
  if (o.full || o.all) {
    let n = 0;
    return page.verses.map((v) => `<section>${verseHtml(v, o)}<ul class="cards">${v.heard.map((h) => heardCard(h, o, n++ === on)).join('')}</ul></section>`).join('');
  }
  const { from, h } = all[on]!;
  return `${verseHtml(from, o)}<ul class="cards">${heardCard(h, o)}</ul>`;
}

export function echoesHtml(page: EchoesPage, o: Look): string {
  const all = heardOn(page);
  const on = o.lit ?? page.lit;
  const whole = o.full || o.all;
  const step = all.length > 1 && !whole ? `<div class="turns">${round('left', 'The one before', 'echo:-1')}<span class="ref"><b class="nth">${on + 1}</b> of ${all.length}</span>${round('right', 'The next one', 'echo:1')}</div>` : '';
  const ways = `${all.length > 1 && !whole ? more(`All ${all.length} passages`) : ''}${o.open && !o.full ? more('Open in Bible CLI', 'open') : ''}`;
  return `<div class="who">${o.back && !o.full ? round('left', 'Back', 'back') : ''}<div><h1 tabindex="-1">${e(page.ref)}</h1><p class="by">Where else it’s heard</p></div></div><figure class="ar" role="img" aria-label="${e(`Where else ${page.ref} is heard: ${[...new Set(all.map(({ h }) => h.ref))].join(', ')}`)}"><div class="dw"></div></figure>${step}<div class="heard">${heardHtml(page, on, o)}</div>${ways ? `<div class="mores">${ways}</div>` : ''}<p class="credit">${line(page.source)}</p>`;
}
