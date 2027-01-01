/**
 * The card about someone or somewhere the Bible names. A person is on the night
 * box a word is on, with the books that name them, and their family under it. A
 * place is on its map, with how sure anyone is of it straight under that.
 */
import type { NamedLink, NamedPage, PersonFacts, PlaceFacts, WordUses } from '@bible-cli/api-schema';
import { treeBox, type Family } from './family.ts';
import { countedHtml, e, line, many } from './html.ts';
import { mapHtml, opensAt } from './map.ts';
import { more, round, turnTo, type Look } from './parts.ts';

/** family of one kind that a card has room for */
const KIN = 6;
/** others of the same name on a card */
const OTHERS = 3;

const to = (l: NamedLink, inner: string, o: Look, kind: string) => (o.turn ? `<button type="button" class="${kind}"${turnTo({ page: 'named', which: l.id })}>${inner}</button>` : `<span class="${kind}">${inner}</span>`);
const row = (name: string, inner: string) => (inner ? `<div><dt>${name}</dt><dd>${inner}</dd></div>` : '');
const also = (page: NamedPage) => (page.also.length ? `<span>${page.also.map((n) => `<span class="nb">${e(n)}</span>`).join(', ')}</span>` : '');

/** Merab is called Michal in one verse, and Mary Magdalene is one of the Marys. */
const other = (x: NamedLink, page: NamedPage) => {
  const says = x.line ? line(x.line) : `Named in ${e(x.ref)}`;
  // "Jordan Valley: Valley" has it already
  return x.name === page.name ? says : x.line && x.name.endsWith(x.line) ? e(x.name) : `${e(x.name)}: ${says}`;
};

/** Everyone a verse ties them to, each a way to their own card. With the whole page there's room for the verse as well. */
function family(f: PersonFacts, all: boolean, o: Look): string {
  return f.family
    .map(({ title, who }) => {
      const shown = all ? who : who.slice(0, KIN);
      const names = shown.map((w) => to(w, `${w.maybe ? '<small>perhaps</small> ' : ''}<b>${e(w.name)}</b>${all ? ` <span class="ref">${e(w.ref)}</span>` : ''}`, o, 'kin')).join('');
      return row(e(title), `${names}${who.length > shown.length ? `<span class="and">and ${who.length - shown.length} more</span>` : ''}`);
    })
    .join('');
}

/** With their tree on the card, who's left to name is whoever stands beside them, and not over or under them. */
function siblings({ tree }: Family, o: Look): string {
  const all = tree.siblings;
  const names = all.slice(0, KIN).map((s) => to({ id: s.p.id, name: s.p.name, line: null, ref: '' }, `${s.maybe ? '<small>perhaps</small> ' : ''}<b>${e(s.p.name)}</b>`, o, 'kin')).join('');
  return row(all.length > 1 ? 'Brothers and sisters' : all[0]?.kin === 'sister' ? 'Sister' : 'Brother', all.length ? `${names}${all.length > KIN ? `<span class="and">and ${all.length - KIN} more</span>` : ''}` : '');
}

/** Where it was, in words: how sure, the suggestions by the numbers on the map, and what's there now. */
function whereabouts(f: PlaceFacts, page: NamedPage, o: Look): string {
  const spots = f.spots.length > 1 ? `<ol class="spots">${f.spots.map((s) => `<li>${line(s)}</li>`).join('')}</ol>` : '';
  const rows = `${row('Suggested', f.spots.length === 1 ? line(f.spots[0]!) : '')}${row('Where', f.way ? line(f.way) : '')}${row('Today', f.today ? line(f.today) : '')}${row(f.sure === 3 ? 'The same as' : 'Likely', f.same ? to(f.same, `<b>${e(f.same.name)}</b>`, o, 'kin') : '')}${row('Also called', also(page))}${o.full || o.all ? journeys(page, o) + finds(page, o) : ''}`;
  return `<p class="how-sure" data-sure="${f.sure}"><i aria-hidden="true"></i><span>${line(f.how)}</span></p>${spots}${rows ? `<dl class="known">${rows}</dl>` : ''}`;
}

/** A few sentences a scholar wrote about them, and whose they are. With the whole page there's room for the paragraph. */
const tells = (page: NamedPage, all: boolean) => (page.about ? `<div class="tells"><p>${line(all ? page.about.long : page.about.short)}</p><p class="whose">${e(page.about.from)}</p></div>` : '');

/** When they were there, and the way to the line through time. */
const timeline = (when: string, page: NamedPage, o: Look) => (o.turn ? `<button type="button" class="kin"${turnTo({ page: 'time', which: page.id })}><b>${e(when)}</b></button>` : e(when));

/** The journeys they were on, or that came there. It's for the whole page, because Paul was on four. */
const journeys = (page: NamedPage, o: Look) =>
  row('Journeys', (page.journeys ?? []).map((j) => (o.turn ? `<button type="button" class="kin"${turnTo({ page: 'journey', journey: j.id, ...(j.stop ? { stop: String(j.stop) } : {}) })}><b>${e(j.name)}</b></button>` : `<span class="kin"><b>${e(j.name)}</b></span>`)).join(''));

/** What was dug up that has to do with them. It's for the whole page too. */
const finds = (page: NamedPage, o: Look) =>
  row('Finds', (page.finds ?? []).map((f) => (o.turn ? `<button type="button" class="kin"${turnTo({ page: 'find', which: f.id })}><b>${e(f.name)}</b></button>` : `<span class="kin"><b>${e(f.name)}</b></span>`)).join(''));

/** `verses` draws the books and what they say, as on the other cards. */
export function namedHtml(page: NamedPage, o: Look, verses: (uses: WordUses | null) => string): string {
  const { facts: f } = page;
  const all = o.full || o.all;
  const back = o.back && !o.full ? round('left', 'Back', 'back') : '';
  const rows = f.what === 'place' ? '' : `${row('Time', f.when ? timeline(f.when, page, o) : '')}${row('Tribe', f.tribe ? e(f.tribe) : '')}${o.family && !all ? siblings(o.family, o) : family(f, all, o)}${all ? journeys(page, o) + finds(page, o) : ''}`;
  // a card has one picture, and with a family that's the tree. The books they're in are on the whole page
  const count = `${many(page.total, 'verse')} in ${many(page.books.filter(Boolean).length, 'book')}`;
  const head = f.what === 'place'
    ? `${o.map ? mapHtml(o.map, o.view ?? opensAt(o.map)) : ''}<div class="who">${back}<div><h1 tabindex="-1">${e(page.name)}</h1>${page.line ? `<p class="by">${line(page.line)}</p>` : ''}</div></div>${tells(page, all)}${whereabouts(f, page, o)}`
    : `<div class="night word"><div class="lemma"><div class="who">${back}<h1 tabindex="-1" class="called" data-long="${page.name.length > 16 ? 2 : page.name.length > 9 ? 1 : 0}">${e(page.name)}</h1></div>${page.line ? `<p class="said">${line(page.line)}</p>` : ''}${page.also.length ? `<p class="gloss">Also called ${also(page)}</p>` : ''}</div>${o.family && !all ? '' : countedHtml({ total: page.total, books: page.books, says: `${page.name} is named`, one: 'verse' })}</div>${tells(page, all)}${f.note ? `<p class="aside">${line(f.note)}</p>` : ''}${o.family ? treeBox(page.name) : ''}${rows ? `<dl class="known">${rows}</dl>` : ''}`;
  const others = all ? page.others : page.others.slice(0, OTHERS);
  const same = others.length
    ? `<section class="same-name"><h2>${page.others.length === 1 ? 'Another' : 'Others'} called ${e(page.name)}</h2><ul class="namesakes">${others.map((x) => `<li>${to(x, `<b>${other(x, page)}</b>${x.line ? `<span class="ref">${e(x.ref)}</span>` : ''}`, o, 'other')}</li>`).join('')}</ul></section>`
    : '';
  const read = all ? `<section class="named-in">${f.what === 'place' ? `<h2>Named in ${count}</h2>` : ''}${verses(page.uses)}</section>` : '';
  const ways = `${all ? '' : more(page.total === 1 ? `The verse that names ${f.what === 'place' ? 'it' : 'them'}` : `All ${count}`)}${o.open && !o.full ? more('Open in Bible CLI', 'open') : ''}`;
  return `${head}${read}${same}${ways ? `<div class="mores">${ways}</div>` : ''}<p class="credit">${line(page.source)}</p>`;
}
