/**
 * The card about the way somebody went: the line on its map, and under it the
 * stop they're at, with the verse that says they came there and the ways on and
 * back. The whole page has every stop. The map comes beside the page (map.ts).
 */
import type { JourneyPage } from '@bible-cli/api-schema';
import type { PlaceMap } from '@bible-cli/facts/map';
import { e, line } from './html.ts';
import { mapHtml, opensAt, stopSeen, type MapView } from './map.ts';
import { does, more, refTo, round, turnTo, type Look } from './parts.ts';

const lower = (s: string) => `${s[0]!.toLowerCase()}${s.slice(1)}`;
export const stopOn = (page: JourneyPage, o: Pick<Look, 'stop'>): number => o.stop ?? page.at;
/** The map as it's being looked at. Going on to a stop that's off a map from close by takes it farther out. */
export const viewOf = (map: PlaceMap, view: MapView, stop: number): MapView => (stopSeen(map.levels[view.level]!, stop + 1) ? view : { ...view, level: map.levels.length - 1 });

/** Where they are: what it's called, how sure anyone is of it, and the verse. */
export function stopHtml(page: JourneyPage, o: Look): string {
  const at = stopOn(page, o);
  const s = page.stops[at]!;
  const where = s.stands ? ` · most likely ${s.stands}` : s.unsure ? ' · nobody is sure where' : '';
  return `<div class="stepper">${round('left', 'The stop before', 'way:-1', !at)}<div><h2>${e(s.name)}</h2><p class="ref">Stop ${at + 1} of ${page.stops.length}${e(where)}</p></div>${round('right', 'The next stop', 'way:1', at === page.stops.length - 1)}</div><div class="hv">${refTo(s.ref, o)}<p class="qt">${line(s.text)}</p></div>${o.turn ? `<button type="button" class="more"${turnTo({ page: 'named', which: s.which })}>About ${e(s.name)}</button>` : ''}`;
}

const row = (name: string, inner: string) => `<div><dt>${name}</dt><dd>${inner}</dd></div>`;
const link = (name: string, to: Parameters<typeof turnTo>[0], o: Look) => (o.turn ? `<button type="button" class="kin"${turnTo(to)}><b>${e(name)}</b></button>` : `<span class="kin"><b>${e(name)}</b></span>`);

export function journeyHtml(page: JourneyPage, o: Look): string {
  const all = o.full || o.all;
  const at = stopOn(page, o);
  const rows = [
    all ? row('Who went', page.who.map((w) => link(w.name, { page: 'named', which: w.id }, o)).join('')) : '',
    page.also.length ? row('Also here', page.also.map((j) => link(j.name, { page: 'journey', journey: j.id, ref: page.here?.ref }, o)).join('')) : '',
  ].join('');
  const every = all ? `<section><h2>All ${page.stops.length} stops</h2><ol class="every">${page.stops.map((s, i) => `<li><button type="button"${does(`stop:${i}`)}${i === at ? ' aria-current="step"' : ''}><span class="ref">${i + 1}</span><b>${e(s.name)}</b><span class="ref">${e(s.ref)}</span></button></li>`).join('')}</ol></section>` : '';
  const ways = `${all ? '' : more(`All ${page.stops.length} stops`)}${o.open && !o.full ? more('Open in Bible CLI', 'open') : ''}`;
  return `${o.map ? mapHtml(o.map, o.view ?? opensAt(o.map), at + 1) : ''}<div class="who">${o.back && !o.full ? round('left', 'Back', 'back') : ''}<div><h1 tabindex="-1">${e(page.name)}</h1><p class="by">${e(page.ref)} · ${e(lower(page.when))}</p></div></div><div class="at-stop">${stopHtml(page, o)}</div>${page.more ? `<p class="aside">${line(page.more)}</p>` : ''}${rows ? `<dl class="known">${rows}</dl>` : ''}${every}${ways ? `<div class="mores">${ways}</div>` : ''}<p class="credit">${line(page.source)}</p>`;
}
