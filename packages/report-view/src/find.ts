/**
 * The card about something dug up: its photo, what it is, and what it has to do
 * with the Bible, with the verse that has the most to do with it, how old it is and
 * how sure anyone is. The whole page has the other passages, where it was found and
 * is now, and who and where it's about.
 */
import type { FindPage } from '@bible-cli/api-schema';
import { e, line } from './html.ts';
import { does, more, passageCard, round, turnTo, type Look } from './parts.ts';

const row = (name: string, inner: string) => (inner ? `<div><dt>${name}</dt><dd>${inner}</dd></div>` : '');
const link = (name: string, to: Parameters<typeof turnTo>[0], o: Look) => (o.turn ? `<button type="button" class="kin"${turnTo(to)}><b>${e(name)}</b></button>` : `<span class="kin"><b>${e(name)}</b></span>`);

/** The room it needs is kept before it's here, and what it shows is in words for whoever can't see it, or when the chat won't load it. */
function photo({ photo: p }: FindPage, o: Look): string {
  const by = o.open ? `<button type="button" class="by-whom"${does('photo')}>${e(p.by)}</button>` : `<span class="by-whom">${e(p.by)}</span>`;
  return `<figure class="photo" style="--w:${Number(p.wide)};--h:${Number(p.high)}"><img src="${e(p.src)}" alt="${e(p.shows)}" width="${Number(p.wide)}" height="${Number(p.high)}" decoding="async"><figcaption><span aria-hidden="true">${line(p.shows)}</span>${by}</figcaption></figure>`;
}

export function findHtml(page: FindPage, o: Look): string {
  const all = o.full || o.all;
  const verses = all ? page.verses : page.verses.slice(0, 1);
  const rows = `${row('From', line(page.when))}${all ? row('Found', line(page.found)) + row('Now', line(page.now)) : ''}${page.doubt ? row('How sure', line(page.doubt)) : ''}${all ? row('Who, where', page.who.map((w) => link(w.name, { page: 'named', which: w.id }, o)).join('')) : ''}${page.also.length ? row('Also', page.also.map((f) => link(f.name, { page: 'find', which: f.id }, o)).join('')) : ''}`;
  const ways = `${all ? '' : more('More about it')}${o.open && !o.full ? more('Open in Bible CLI', 'open') : ''}`;
  return `<div class="who">${o.back && !o.full ? round('left', 'Back', 'back') : ''}<div><h1 tabindex="-1">${e(page.name)}</h1><p class="by">${line(page.what)}</p></div></div>${photo(page, o)}<div class="tells"><p>${line(page.about)}</p><p>${line(page.means)}</p></div>${verses.map((p) => passageCard(p, o)).join('')}<dl class="known">${rows}</dl>${ways ? `<div class="mores">${ways}</div>` : ''}<p class="credit">${line(page.source)}</p>`;
}
