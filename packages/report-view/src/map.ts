/**
 * The map of a place, or of a journey with the line they went along: then with
 * the names of its own day, or today with today's borders, close by or from
 * farther out. The shapes and where each name goes are
 * worked out by the server (packages/facts). Here they get their look.
 */
import type { MapLabel, MapLevel, MapPin, MapRoute, PlaceMap } from '@bible-cli/facts/map';
import { e } from './html.ts';
import { does, icon } from './parts.ts';

/** How it's being looked at. */
export interface MapView {
  /** which of its sizes, from close by */
  level: number;
  when: 'then' | 'today';
}
export const opensAt = (map: PlaceMap): MapView => ({ level: map.start, when: 'then' });

/** The same numbers as in packages/facts/src/map.ts, which isn't in the page a chat loads. */
const WIDE = 1000;
const HIGH = 680;
const at = (x: number, y: number) => `left:${+(x / WIDE * 100).toFixed(1)}%;top:${+(y / HIGH * 100).toFixed(1)}%`;
const drawn = (kind: string, d: string) => (d ? `<path class="${kind}" d="${e(d)}"/>` : '');

function shapeOf({ shape }: MapLevel): string {
  return shape ? shape.paths.map((d) => drawn(`area ${e(shape.how)}`, d)).join('') : '';
}
const DOTTED: ReadonlySet<MapLabel['kind']> = new Set(['town', 'city']);
/** A name, and the dot it belongs to. The ones without room on a phone are left out there. */
const label = (l: MapLabel, shared: number) => {
  const wide = l.narrow ? '' : ' data-wide';
  // as it was measured: a long name that lies on what it names goes over two lines
  const two = l.side === 'c' && l.text.length > 12 && l.text.includes(' ');
  return `${DOTTED.has(l.kind) ? `<i class="dt"${wide} style="${at(l.x, l.y)}"></i>` : ''}<span class="ml ${e(l.kind)}" data-side="${e(l.side)}"${wide}${two ? ' data-two' : ''} style="${at(l.x, l.y)}${two ? `;--n:${l.text.length}` : ''}${l.kind === 'here' && shared ? `;--more:${shared}` : ''}">${e(l.text)}</span>`;
};
/** Suggestions this close to each other share a pin, or one would hide the other. */
const CLOSE = 45;
/** With more pins than this on a journey they're smaller. */
const CROWD = 24;
function together(pins: readonly MapPin[]): MapPin[][] {
  const groups: MapPin[][] = [];
  for (const p of pins) {
    const near = groups.find(([q]) => Math.hypot(q!.x - p.x, q!.y - p.y) < CLOSE);
    if (near) near.push(p);
    else groups.push([p]);
  }
  return groups;
}
/** Where something can be seen on it, and not only just. */
const seen = ([x, y]: readonly [number, number]) => x > 8 && x < WIDE - 8 && y > 8 && y < HIGH - 8;
/** Whether a stop, from 1, is on a map this close. */
export const stopSeen = ({ routes }: MapLevel, stop: number): boolean => !!routes?.[0]?.stops[stop - 1] && seen(routes[0].stops[stop - 1]!);
/** The way they went: a line with arrows, broken where nobody can say. The rest of a journey is thin behind it, and the way to `stop` is gold. */
function wayHtml(r: MapRoute, stop: number): string {
  const loose = r.loose ? ' loose' : '';
  const to = r.legs.find((l) => l.to === stop);
  return `<g class="way${loose}">${drawn('rest', r.rest)}${r.legs.map((l) => (l === to ? '' : drawn('leg', l.path))).join('')}${to ? drawn('leg on', to.path) + drawn('leg gold', to.path) : ''}</g>`;
}
/** The stop they're at has a larger pin. It can share one with a stop next to it, or be somewhere they'd been before. */
function pinAt({ pins, routes }: MapLevel, stop: number): MapPin | null {
  const at = routes?.[0]?.stops[stop - 1];
  if (!at) return null;
  const off = (p: MapPin) => Math.hypot(p.x - at[0], p.y - at[1]);
  const [near] = [...pins].sort((a, b) => off(a) - off(b));
  return near && off(near) < CLOSE / 2 ? near : null;
}
/** Filled where it's known or likely, and only an outline where it's a suggestion. */
const pin = ([p, ...rest]: MapPin[], many: boolean, kind = '') => `<i class="pin${kind}"${p!.sure > 1 ? '' : ' data-open'}${rest.length ? ` data-more="${rest.length}"` : ''} style="${at(p!.x, p!.y)}">${many ? [p!, ...rest].map((q) => +q.n).join(', ') : ''}</i>`;

/** `stop` is the one a journey is at, from 1. */
export function mapHtml(map: PlaceMap, view: MapView, stop = 0): string {
  const level = map.levels[view.level] ?? map.levels[0]!;
  const labels = level[view.when];
  const today = view.when === 'today';
  // a journey has one of several, and only a place has numbers for what's suggested
  const way = level.routes;
  const here = way ? pinAt(level, stop) : null;
  const pins = way ? [...(here ? [here] : []), ...level.pins.filter((p) => p !== here)].map((p) => [p]) : together(level.pins);
  const many = !way && map.levels.some((l) => l.pins.length > 1);
  const kind = (p: MapPin) => (way ? (p === here ? ' now' : level.pins.length > CROWD ? ' few' : ' one') : '');
  const names = labels.filter((l) => l.kind !== 'here').map((l) => l.text);
  const says = `Map of ${map.name}, ${today ? 'with the towns and borders of today' : 'with the names of its own day'}.${way ? ' A line shows the way they went.' : ''}${names.length ? ` Around it: ${names.join(', ')}.` : ''}`;
  const when = (is: MapView['when'], name: string) => `<button type="button" aria-pressed="${view.when === is}"${does(`when:${is}`)}>${name}</button>`;
  const step = (by: 1 | -1, name: string) => `<button type="button" aria-label="${name}"${does(`near:${by}`)}${map.levels[view.level + by] ? '' : ' disabled'}>${icon(by < 0 ? 'plus' : 'minus', 20)}</button>`;
  return `<figure class="map" data-when="${view.when}"><svg viewBox="0 0 ${WIDE} ${HIGH}" aria-hidden="true">${drawn('land', level.land)}${shapeOf(level)}${drawn('rivers', level.rivers)}${drawn('river', level.river)}${drawn('lakes', level.lakes)}${today ? drawn('borders', level.borders) + drawn('borders argued', level.argued) : ''}${level.pins
    .map((p) => (p.around ? `<circle class="around" cx="${+p.x}" cy="${+p.y}" r="${+p.around}"/>` : ''))
    .join('')}${(way ?? []).map((r) => wayHtml(r, stop)).join('')}</svg><div aria-hidden="true">${(way ?? []).flatMap((r) => r.arrows).map((a) => `<svg class="ar-way" viewBox="-8 -8 16 16" style="${at(a.x, a.y)};--turn:${+a.turn}deg"><path d="M-3.4-4.8L3.4 0L-3.4 4.8"/></svg>`).join('')}${labels.map((l) => label(l, (pins[0]?.length ?? 1) - 1)).join('')}${pins.reverse().map((p) => pin(p, many, kind(p[0]!))).join('')}<span class="scale"><i style="width:${+(level.scale.wide / WIDE * 100).toFixed(1)}cqi"></i>${+level.scale.miles} mi · ${+level.scale.km} km</span></div><figcaption class="sr">${e(says)}</figcaption><div class="when" role="group" aria-label="Then or today">${when('then', 'Then')}${when('today', 'Today')}</div>${map.levels.length > 1 ? `<div class="near" role="group" aria-label="How close">${step(-1, 'Closer')}${step(1, 'Farther out')}</div>` : ''}</figure>`;
}
