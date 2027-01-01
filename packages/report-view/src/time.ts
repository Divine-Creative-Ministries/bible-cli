/**
 * The card about when something was: time going down as in the app, with who
 * ruled, who spoke and who lived side by side, and a line across it at the year.
 * Drag its year, or press the picture, and the names under it are whoever was
 * there then. Where everything stands comes from packages/facts, for the width
 * there is, so it's drawn once the page is up (pictures.ts).
 */
import type { TimePage } from '@bible-cli/api-schema';
import { nameWide } from '@bible-cli/facts/letters';
import { handleWords, isIn, lineAt, lineParts, lineWords, pictureOf, restOf, stageOf, startFor, SURE, whenWords, whoIn, yOf, type Bar, type Group, type There, type Words } from '@bible-cli/facts/time';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { e, line } from './html.ts';
import { does, icon, more, round, turnTo, type Look } from './parts.ts';

/** The year the line is at, and the first one on the picture. */
export interface TimeView {
  year: number;
  start: number;
}
export const timeOpens = ({ years }: TimePage): TimeView => ({ year: restOf(years), start: startFor(years.chart, restOf(years)) });

/** Over the picture, for the names of its columns. */
export const TOP = 26;
const n1 = (v: number) => String(+v.toFixed(1));
const lower = (s: string) => `${s[0]!.toLowerCase()}${s.slice(1)}`;

// ------------------------------------------------------------------ the picture

const said = (t: Words, kind = '') => `<text${kind && ` class="${kind}"`} ${t.turned ? `transform="translate(${n1(t.x + t.size * 0.36)} ${n1(t.y)}) rotate(-90)"` : `x="${n1(t.x)}" y="${n1(t.y + t.size * 0.36)}"`} font-size="${n1(t.size)}">${e(t.text)}</text>`;
const rect = (x: number, y: number, w: number, h: number, r: number, kind = '') => `<rect${kind && ` class="${kind}"`} x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" rx="${n1(r)}"/>`;

function block(b: Bar, lit: boolean): string {
  const corner = Math.min(8, b.h / 2.4);
  const edge = b.look === 'empire' || b.look === 'loose' || b.look === 'thing' || b.look === 'prophet' ? 0.7 : 0;
  return `<g class="b ${b.look}${lit ? ' lit' : ''}">${(b.tail ?? []).map((t, i) => rect(t.x, t.y, t.w, t.h, i ? 0 : 4)).join('')}${rect(b.x + edge, b.y, b.w - edge * 2, b.h, corner)}${b.here ? rect(b.x + 1, b.y + 1, b.w - 2, Math.max(b.h - 2, 1), Math.max(corner - 1, 1), 'own') : ''}</g>`;
}
function blockName(b: Bar, lit: boolean): string {
  if (!b.name && !b.under) return '';
  const out = !!b.name && (b.name.y > b.y + b.h || b.name.y < b.y);
  return `<g class="bn ${b.look}${lit ? ' lit' : ''}${out ? ' out' : ''}">${b.name ? said(b.name) : ''}${b.under ? said(b.under, b.look === 'empire' ? 'un' : 'un pl') : ''}</g>`;
}

/** The picture for a width in points. The line makes way for a name, so it never strikes one out. */
export function timeDrawing({ years: w, about }: TimePage, { year, start }: TimeView, wide: number): string {
  const p = pictureOf(w, wide, start, about);
  const at = w.chart === 'exodus' ? null : lineAt(w.chart, start, year);
  const lit = (b: Bar) => (w.chart === 'exodus' ? !!b.here : isIn(b, year));
  // the years it's about, beside the numbers, when they're more than one. Whole lives say it themselves
  const [from, to] = (w.chart === 'kings' || w.chart === 'church') && w.to > w.from ? [Math.max(yOf(w.chart, start, w.from), 0), Math.min(yOf(w.chart, start, w.to + (w.chart === 'church' ? 1 : 0)), p.high)] : [0, 0];
  const parts = [
    ...p.ticks.map((t) => `<path class="tk" d="M${n1(p.left)} ${n1(t.y)}H${n1(wide)}"/>`),
    ...p.ticks.filter((t) => at === null || Math.abs(t.y - at) >= 17).map((t) => `<text class="yr pl" y="${n1(t.y + 4)}" font-size="11">${e(t.text)}</text>`),
    ...p.columns.map((c) => `<text class="co" x="${n1(c.x + c.w / 2)}" y="-10" font-size="13.5">${e(c.title)}</text>`),
    to > from ? rect(p.left - 6, from, 4, Math.max(to - from, 4), 2, 'rg') : '',
    ...p.bars.map((b) => block(b, lit(b))),
    at === null ? '' : `<path class="ln" d="${lineParts(p, at).map(([a, b]) => `M${n1(a)} ${n1(at)}H${n1(b)}`).join('')}"/>`,
    ...p.bars.map((b) => blockName(b, lit(b))),
    ...p.dots.map((d) => `<g class="dot${d.year === year ? ' lit' : ''}"><circle cx="${n1(d.x)}" cy="${n1(d.y)}" r="4.5"/><text class="${d.words.turned ? 'end' : 'rt'}" ${d.words.turned ? `transform="translate(${n1(d.x + 4)} ${n1(d.y + 9)}) rotate(-90)"` : `x="${n1(d.x + 9)}" y="${n1(d.y - 3.5)}"`} font-size="${n1(d.words.size)}">${e(d.words.text)}</text></g>`),
    ...p.turns.map((t) => {
      const [w, h] = [Math.max(...t.lines.map((l) => nameWide(l, t.size))) + 14, t.lines.length * 14 + 5];
      return `<g class="turn">${rect(t.x - w / 2, t.y - h / 2, w, h, 9)}${t.lines.map((l, i) => `<text x="${n1(t.x)}" y="${n1(t.y - h / 2 + 13 + i * 14)}" font-size="${n1(t.size)}">${e(l)}</text>`).join('')}</g>`;
    }),
  ];
  return `<svg width="${n1(wide)}" height="${n1(p.high + TOP + 8)}" viewBox="0 ${-TOP} ${n1(wide)} ${n1(p.high + TOP + 8)}" aria-hidden="true">${parts.join('')}</svg>`;
}

/** The year the line is at, over the numbers, to take hold of. Its place is set where it's drawn. */
export const holdHtml = (page: TimePage, v: TimeView): string =>
  page.years.chart === 'exodus' ? '' : `<button type="button" class="hold" role="slider" aria-orientation="vertical" aria-label="${e(`Timeline of ${page.of}`)}" ${sliderAt(page, v)}><i>${e(handleWords(page.years.chart, v.year))}</i></button>`;
const sliderAt = ({ years: { chart } }: TimePage, v: TimeView) => `aria-valuenow="${v.year}" aria-valuetext="${e(aloud(chart, v.year))}"`;
/** The year and everybody the line crosses, to be read out. */
export const aloud = (chart: TimePage['years']['chart'], year: number): string => [lineWords(chart, year), ...whoIn(chart, year).map((g) => `${g.title}: ${g.all.map((o) => `${o.maybe ? 'perhaps ' : ''}${nameOf(o)}${o.age === undefined ? '' : `, ${o.age}`}`).join(', ')}`)].join('. ');

// ------------------------------------------------------------------- who was there

const nameOf = (o: There) => (o.book ? byBookNum.get(o.book)!.name : o.name);
function somebody(o: There, { about }: TimePage, l: Look): string {
  const to = o.book ? turnTo({ page: 'bible', ref: `${nameOf(o)} 1` }) : o.id ? turnTo({ page: 'named', which: o.id }) : '';
  // nobody has to wonder whether Joel was there on his own card
  const inner = `${o.after ? `<small>${o.after}</small> ` : ''}${o.maybe && o.id !== about ? '<small>perhaps</small> ' : ''}<b>${e(nameOf(o))}</b>${o.age === undefined ? '' : ` <span class="ref">${o.age}</span>`}`;
  return to && l.turn ? `<button type="button" class="kin"${to}>${inner}</button>` : `<span class="kin">${inner}</span>`;
}
const row = (title: string, inner: string) => `<div><dt>${e(title)}</dt><dd>${inner}</dd></div>`;
const known = (groups: readonly Group[], page: TimePage, o: Look) => `<dl class="known">${groups.map((g) => row(g.title, g.all.map((x) => somebody(x, page, o)).join(''))).join('')}</dl>`;

/** What's under the picture: the year the line is at, and who it crosses. */
export function thereHtml(page: TimePage, v: TimeView, o: Look): string {
  const { chart, more: also } = page.years;
  const stage = stageOf(page.years);
  if (stage) return `<h2>${e(stage.name)}</h2><dl class="known years">${row('If the Exodus was early', e(stage.early))}${row('If it was late', e(stage.late))}</dl>`;
  const moved = v.year !== restOf(page.years);
  return `<div class="at-year"><h2>${e(lineWords(chart, v.year))}</h2>${moved ? more(`Back to ${e(page.of)}`, 'time:0') : ''}</div>${known(whoIn(chart, v.year), page, o)}${!moved && also ? `<p class="also">${line(also)}</p>` : ''}`;
}

/** The two ways on along it, when there's more than the picture shows. */
export function stepsHtml(page: TimePage, v: TimeView): string {
  const { ends } = pictureOf(page.years, 300, v.start);
  if (ends.up && ends.down) return '';
  const way = (by: -1 | 1, name: string, off: boolean) => `<button type="button" class="pill"${does(`time:${by}`)}${off ? ' disabled' : ''}>${icon(by < 0 ? 'up' : 'down', 17)}${name}</button>`;
  return `${way(-1, 'Earlier', ends.up)}${way(1, 'Later', ends.down)}`;
}

export function timeHtml(page: TimePage, o: Look): string {
  const v = o.time ?? timeOpens(page);
  const when = whenWords(page.years);
  // a year by itself is in the name already
  const by = when && !page.why && page.of !== lineWords(page.years.chart, page.years.from) ? `<p class="by">${e(when)}</p>` : '';
  // the years are a chapter's, when nobody knows somebody's own
  const why = page.why && `<p class="aside">${line(when ? `${page.why.replace(/\.$/, '')}: ${lower(when)}.` : page.why)}</p>`;
  return `<div class="who">${o.back && !o.full ? round('left', 'Back', 'back') : ''}<div><h1 tabindex="-1">${e(page.of)}</h1>${by}</div></div>${why ?? ''}<figure class="tl"${page.years.chart === 'exodus' ? ` role="img" aria-label="${e(`Timeline of ${page.of}, with an early and a late date for the Exodus`)}"` : ''}><div class="dw"></div>${holdHtml(page, v)}</figure><div class="steps-by">${stepsHtml(page, v)}</div><div class="there">${thereHtml(page, v, o)}</div>${o.open && !o.full ? `<div class="mores">${more('Open in Bible CLI', 'open')}</div>` : ''}<p class="credit">${line(`${SURE[page.years.chart]} ${page.source}`)}</p>`;
}
