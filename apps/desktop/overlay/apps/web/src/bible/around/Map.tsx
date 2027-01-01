/**
 * A map of then, with the names of its own day, or of today with its borders,
 * from close by or farther out. The shapes and where each name goes come from
 * packages/facts. What's under the names is drawn, and the names are words, so
 * they stay the same size at any width.
 */
import { MAP, type MapLabel, type MapLevel, type MapPin, type MapRoute, type PlaceMap } from '@bible-cli/facts/map';
import { type CSSProperties, type MouseEvent, memo, useRef, useState } from 'react';
import { IconBtn, Seg } from '../art';

type When = 'then' | 'today';
/** Suggestions this close to each other, in the map's units, share a pin, or one would hide the other. */
const CLOSE = 45;
/** With more pins than this they're smaller. */
const CROWD = 24;
/** How near a pin or its name the pointer has to be, in pixels. */
const REACH = 22;

function together(pins: readonly MapPin[]): MapPin[][] {
  const groups: MapPin[][] = [];
  for (const p of pins) {
    const near = groups.find(([q]) => Math.hypot(q!.x - p.x, q!.y - p.y) < CLOSE);
    if (near) near.push(p);
    else groups.push([p]);
  }
  return groups;
}
const at = (x: number, y: number): CSSProperties => ({ left: `${(x / MAP.wide) * 100}%`, top: `${(y / MAP.high) * 100}%` });
/** As it was measured: a long name that lies on what it names goes over two lines. */
const twoLines = (l: MapLabel) => l.side === 'c' && l.text.length > 12 && l.text.includes(' ');

/** `pick` opens a place on a map of several, by its number. `stop` is where a journey is at, from 1: the way to it is gold, and its pin is larger. */
export function BibleMap({ map, of, pick, stop }: { map: PlaceMap; /** what it's a map of, for screen readers: "Sychar", "the places in John 4" */ of: string; pick?: ((n: number) => void) | undefined; stop?: number }) {
  const [size, setSize] = useState(map.start);
  const [when, setWhen] = useState<When>('then');
  const [over, setOver] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const level = map.levels[size] ?? map.levels[0]!;
  const labels = level[when];
  const names = labels.filter((l) => l.kind !== 'here').map((l) => l.text);
  const says = `Map of ${of}, ${when === 'today' ? 'with the towns and borders of today' : 'with the names of its own day'}.${level.routes?.length ? ' A line shows the way they went.' : ''}${names.length ? ` On it: ${names.join(', ')}.` : ''}`;
  /** a name is as good as its pin */
  const near = (e: MouseEvent): number | null => {
    if (!pick) return null;
    let best: { n: number; off: number } | null = null;
    for (const el of box.current!.querySelectorAll<HTMLElement>('[data-n]')) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      const off = Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom));
      if (!best || off < best.off) best = { n: Number(el.dataset.n), off };
    }
    return best && best.off <= REACH ? best.n : null;
  };
  return (
    <figure className="b-map">
      <div ref={box} role="img" aria-label={says} className="b-map-on" data-can={over === null ? undefined : ''} onPointerMove={(e) => e.pointerType === 'mouse' && setOver(near(e))} onPointerLeave={() => setOver(null)} onClick={(e) => {
        const n = near(e);
        if (n !== null) pick!(n);
      }}>
        <div key={`${size}${when}`} className="b-map-in" aria-hidden="true">
          <Ground level={level} today={when === 'today'} stop={stop} />
          {level.routes?.flatMap((r) => r.arrows).map((a, i) => (
            <svg key={i} className="arrow" viewBox="-8 -8 16 16" style={{ ...at(a.x, a.y), transform: `translate(-50%, -50%) rotate(${a.turn}deg)` }}>
              <path d="M-3.4-4.8L3.4 0L-3.4 4.8" />
            </svg>
          ))}
          <Names level={level} labels={labels} several={!!pick} over={over} numbered={!pick && map.levels.some((l) => l.pins.length > 1)} />
          <Pins level={level} numbered={!pick && map.levels.some((l) => l.pins.length > 1)} several={!!pick} stop={stop} over={over} />
          <span className="scale">
            <i style={{ width: `${(level.scale.wide / MAP.wide) * 100}cqi` }} />
            {level.scale.miles} mi · {level.scale.km} km
          </span>
        </div>
      </div>
      <Seg says="Then or today" is={when} pick={setWhen} of={[{ value: 'then', label: 'Then' }, { value: 'today', label: 'Today' }]} />
      {map.levels.length > 1 ? (
        <div className="b-map-near" role="group" aria-label="How close">
          <IconBtn icon="plus" says="Closer" disabled={size === 0} onClick={() => setSize(size - 1)} />
          <IconBtn icon="minus" says="Farther out" disabled={size === map.levels.length - 1} onClick={() => setSize(size + 1)} />
        </div>
      ) : null}
    </figure>
  );
}

const Ground = memo(function Ground({ level, today, stop }: { level: MapLevel; today: boolean; stop?: number | undefined }) {
  const { shape } = level;
  return (
    <svg className="ground" viewBox={`0 0 ${MAP.wide} ${MAP.high}`}>
      <path className="land" d={level.land} />
      {shape?.paths.map((d, i) => <path key={i} className={`area ${shape.how}`} d={d} />)}
      <path className="rivers" d={level.rivers} />
      <path className="river" d={level.river} />
      <path className="lakes" d={level.lakes} />
      {today ? (
        <>
          <path className="borders" d={level.borders} />
          <path className="borders argued" d={level.argued} />
        </>
      ) : null}
      {level.pins.map((p) => (p.around ? <circle key={p.n} className="round" cx={p.x} cy={p.y} r={p.around} /> : null))}
      {level.routes?.map((r, i) => <Went key={i} r={r} stop={stop} />)}
    </svg>
  );
});
/** The way they went: a line, broken where nobody can say. The rest of a journey is thin behind it, and the way to `stop` is gold. */
function Went({ r, stop }: { r: MapRoute; stop: number | undefined }) {
  const to = r.legs.find((l) => l.to === stop);
  return (
    <g className="way" data-loose={r.loose ? '' : undefined}>
      <path className="rest" d={r.rest} />
      {r.legs.map((l) => (l === to ? null : <path key={l.to} className="leg" d={l.path} />))}
      {to ? (
        <>
          <path className="under" d={to.path} />
          <path className="gold" d={to.path} />
        </>
      ) : null}
    </g>
  );
}

/** Each name, and the dot it belongs to. The ones there's no room for on a narrow map are left out there. */
function Names({ level, labels, several, numbered, over }: { level: MapLevel; labels: readonly MapLabel[]; several: boolean; numbered: boolean; over: number | null }) {
  // a pin with more numbers on it is wider
  const more = numbered ? (together(level.pins)[0]?.length ?? 1) - 1 : 0;
  return labels.map((l, i) => {
    const wide = l.narrow ? undefined : '';
    return [
      l.kind === 'town' || l.kind === 'city' ? <i key={`d${i}`} className="spot" data-wide={wide} style={at(l.x, l.y)} /> : null,
      <span
        key={i}
        className={`name ${l.kind}`}
        data-side={l.side}
        data-wide={wide}
        data-two={twoLines(l) ? '' : undefined}
        data-n={several ? l.n : undefined}
        data-over={l.n !== undefined && l.n === over ? '' : undefined}
        style={{ ...at(l.x, l.y), '--n': l.text.length, '--more': l.kind === 'here' ? more : 0 } as CSSProperties}
      >
        {l.text}
      </span>,
    ];
  });
}
/** Filled where it's known or likely, and only an outline where it's a suggestion. */
function Pins({ level, numbered, several, stop, over }: { level: MapLevel; numbered: boolean; several: boolean; stop: number | undefined; over: number | null }) {
  // a stop can share its pin with one next to it, or be somewhere they'd been before
  const [x, y] = (stop && level.routes?.[0]?.stops[stop - 1]) || [NaN, NaN];
  const off = (p: MapPin) => Math.hypot(p.x - x, p.y - y);
  const here = level.pins.reduce<MapPin | null>((a, p) => (off(p) < (a ? off(a) : CLOSE / 2) ? p : a), null);
  const pins = here ? [here, ...level.pins.filter((p) => p !== here)] : level.pins;
  const groups = numbered ? together(pins) : pins.map((p) => [p]);
  const usual = groups.length > CROWD ? 'few' : numbered ? 'many' : level.pins.length > 1 ? 'one' : 'only';
  // the likeliest is drawn last, on top
  return [...groups].reverse().map(([p, ...rest]) => (
    <i key={p!.n} className="pin" data-size={p === here ? 'now' : usual} data-open={p!.sure > 1 ? undefined : ''} data-n={several ? p!.n : undefined} data-over={p!.n === over ? '' : undefined} style={at(p!.x, p!.y)}>
      {numbered ? [p!, ...rest].map((q) => q.n).join(', ') : null}
    </i>
  ));
}
