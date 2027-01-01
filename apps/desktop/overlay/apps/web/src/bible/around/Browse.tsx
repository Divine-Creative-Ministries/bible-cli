/**
 * Looking around without a passage in mind: all of time, everybody and everywhere
 * the Bible names, the journeys and the finds. Search leads here, and each page
 * leads on to the ones a passage has around it.
 */
import { CREDIT as ARTICLES } from '@bible-cli/dictionary';
import { everyone, everyPlace, JOURNEYS, SOURCES, type Named, type Person } from '@bible-cli/facts';
import { calledWords, listed, namesakes, PEOPLE_SORTS, PLACE_SORTS, type Sort } from '@bible-cli/facts/browse';
import { ERAS, eraWhen, type Chart } from '@bible-cli/facts/time';
import { FIND_TIMES, FINDS, FINDS_CREDIT } from '@bible-cli/finds';
import { passageName } from '@bible-cli/scripture/names';
import { CREDIT as NOTES } from '@bible-cli/study-notes';
import { type ReactNode, useDeferredValue, useMemo, useState } from 'react';
import { Empty, Icon, IconBtn } from '../art';
import { JourneyRow } from './Journey';
import { Choices, Endless, Label, Page, Row } from './parts';
import { PHOTOS } from './photos';
import { saysOf } from './says';
import { Timeline } from './Timeline';
import { useGot, useWay } from './way';

// ---------------------------------------------------------------- the ways in

export function BrowsePage() {
  const { go } = useWay();
  const { got, trouble } = useGot('browse', async () => ({ people: (await everyone()).length, places: (await everyPlace()).length }));
  return (
    <Page title="Browse" trouble={trouble} ready={!!got}>
      <div className="b-rows">
        <Row title="The whole timeline" says="Adam to John on Patmos" left={<TimeArt />} act={() => go({ at: 'time' })} />
        <Row title="People" says={`All ${got?.people.toLocaleString()} the Bible names`} left={<PeopleArt />} act={() => go({ at: 'every', of: 'people' })} />
        <Row title="Places" says={`All ${got?.places.toLocaleString()} the Bible names`} left={<PlacesArt />} act={() => go({ at: 'every', of: 'places' })} />
        <Row title="Finds" says={`${FINDS.length} things dug up, with photos`} left={<img className="b-art" src={PHOTOS['pilate-stone']!.small} alt="" width={48} height={48} />} act={() => go({ at: 'finds' })} />
      </div>
      <Label>Journeys</Label>
      <div className="b-rows">
        {JOURNEYS.map((j) => (
          <JourneyRow key={j.id} journey={j} />
        ))}
      </div>
    </Page>
  );
}

/** What's behind a row, in small: the line across the kings, a family, a town by the sea. */
const Art = ({ children, sea }: { children: ReactNode; sea?: boolean }) => (
  <svg className="b-art" data-sea={sea ? '' : undefined} width={48} height={48} viewBox="0 0 48 48" aria-hidden="true">
    {children}
  </svg>
);
const block = (x: number, y: number, h: number, gold?: boolean) => <rect key={`${x} ${y}`} className={gold ? 'gold' : 'ink'} x={x} y={y} width={9} height={h} rx={2.5} />;
const TimeArt = () => (
  <Art>
    {[block(8, 6, 12), block(8, 20, 20, true), block(19.5, 10, 20, true), block(19.5, 32, 10), block(31, 6, 7), block(31, 15, 24, true)]}
    <path className="stroke" d="M4 25.5H44" />
  </Art>
);
const PeopleArt = () => (
  <Art>
    <path className="stroke" d="M17 13H31M24 13V24M12 35V29.5Q12 24 17.5 24H30.5Q36 24 36 29.5V35M24 24V29" />
    {(
      [
        [14, 13],
        [34, 13],
        [12, 35],
        [36, 35],
      ] as const
    ).map(([x, y]) => (
      <circle key={`${x} ${y}`} className="ink" cx={x} cy={y} r={5} />
    ))}
    <circle className="gold" cx={24} cy={35} r={6} />
  </Art>
);
const PlacesArt = () => (
  <Art sea>
    <path className="ground" d="M48 0H30C27 7 24 11 23 18C22 25 18 31 14 37C12 40 8 44 6 48H48Z" />
    <path className="stream" d="M38 6C36 12 39 17 37 23C36 28 39 33 37 39" />
    <circle className="pin" cx={28} cy={26} r={6} />
  </Art>
);

// ---------------------------------------------------------------- all of time

/** One picture after the other, and the buttons under each lead on to the next. */
export function TimePage() {
  const [{ chart, from }, setOn] = useState<{ chart: Chart; from: 'before' | 'after' }>({ chart: ERAS[0]!.chart, from: 'before' });
  const at = ERAS.findIndex((e) => e.chart === chart);
  const [before, after] = [ERAS[at - 1], ERAS[at + 1]];
  const w = useMemo(() => eraWhen(chart, from), [chart, from]);
  return (
    <Page title="The whole timeline" ready credit={`The years are read from the study notes and the dictionary. ${ARTICLES} ${NOTES}`} top={<Choices says="Which time" all={ERAS.map((e) => ({ key: e.chart, name: e.name }))} on={chart} pick={(key) => setOn({ chart: key, from: 'before' })} />}>
      <Timeline
        key={`${chart} ${from}`}
        w={w}
        of={ERAS[at]!.name}
        beyond={{
          up: before ? () => setOn({ chart: before.chart, from: 'after' }) : null,
          down: after ? () => setOn({ chart: after.chart, from: 'before' }) : null,
        }}
      />
    </Page>
  );
}

// ---------------------------------------------------------------- everybody and everywhere

/** Who or what each of them was. Of somebody no verse says more of than the name, it's where the name is. */
function Rows({ all, people }: { all: readonly Named[]; people: readonly Person[] }) {
  const { go } = useWay();
  return (
    <div className="b-rows">
      <Endless all={all} by={60} draw={(some) => some.map((x) => <Row key={x.id} title={x.name} says={saysOf(x, people) ?? `Named in ${passageName(x.verses[0]!)}`} act={() => go({ at: 'named', id: x.id })} />)} />
    </div>
  );
}

const EVERY = {
  people: { title: 'People', find: 'Find somebody', sorts: PEOPLE_SORTS as ReadonlyArray<Sort<Named>>, none: 'Nobody by that name', one: 'person', many: 'people' },
  places: { title: 'Places', find: 'Find a place', sorts: PLACE_SORTS as ReadonlyArray<Sort<Named>>, none: 'Nowhere by that name', one: 'place', many: 'places' },
} as const;

export function EveryPage({ of }: { of: 'people' | 'places' }) {
  const { title, find, sorts, none, one, many } = EVERY[of];
  const { got, trouble } = useGot(of, async () => {
    const people = await everyone();
    return { people, all: (of === 'people' ? people : await everyPlace()) as readonly Named[] };
  });
  const [said, setSaid] = useState('');
  const [sort, setSort] = useState('');
  // the list is long, and typing goes before it
  const wanted = useDeferredValue(said);
  const all = useMemo(() => got && listed<Named>(got.all, sorts.find((s) => s.key === sort), wanted), [got, sorts, sort, wanted]);
  return (
    <Page
      title={title}
      trouble={trouble}
      ready={!!got}
      credit={of === 'people' ? SOURCES.person : SOURCES.place}
      top={
        <div className="b-look-for">
          <label className="b-field">
            <Icon name="search" size={17} />
            <input type="text" inputMode="search" enterKeyHint="search" value={said} placeholder={find} aria-label={find} autoComplete="off" autoCorrect="off" spellCheck={false} onChange={(e) => setSaid(e.target.value)} />
            {said ? <IconBtn icon="close" size={15} says="Clear" onClick={() => setSaid('')} /> : null}
          </label>
          <Choices says={`Which ${many}`} all={[{ key: '', name: 'All' }, ...sorts]} on={sort} pick={setSort} />
          <p className="b-note b-soft" role="status">
            {all?.length ? `${all.length.toLocaleString()} ${all.length > 1 ? (sort === 'peoples' ? 'peoples' : many) : one}${wanted.trim() ? '' : ', the ones named most first'}` : ''}
          </p>
        </div>
      }
    >
      {got && all?.length ? <Rows all={all} people={got.people} /> : <Empty title={none}>{sort ? 'Try fewer letters, or look among all of them.' : 'Try fewer letters, or another spelling.'}</Empty>}
    </Page>
  );
}

/** Everybody and everywhere of one name, for when a search can't tell which. */
export function CalledPage({ name }: { name: string }) {
  const { got, trouble } = useGot(name, async () => ({ all: await namesakes(name), people: await everyone() }));
  const has = (what: Named['what']) => !!got?.all.some((x) => x.what === what);
  return (
    <Page title={got && (got.all.length ? calledWords(got.all, name) : name)} trouble={trouble} ready={!!got} credit={[has('person') && SOURCES.person, has('place') && SOURCES.place].filter(Boolean).join(' ')}>
      {got?.all.length ? <Rows all={got.all} people={got.people} /> : <Empty title="Nobody and nowhere by that name">Try another spelling.</Empty>}
    </Page>
  );
}

// ---------------------------------------------------------------- the finds

export function FindsPage() {
  const { go } = useWay();
  return (
    <Page title="Finds" ready credit={FINDS_CREDIT} top={<p>Things that were dug up, the oldest first.</p>}>
      {FIND_TIMES.map(({ name, finds }) => (
        <section key={name}>
          <Label>{name}</Label>
          <div className="b-finds">
            {finds.map((f) => (
              <button key={f.id} type="button" className="b-find" onClick={() => go({ at: 'find', id: f.id })}>
                <img src={PHOTOS[f.id]!.photo} alt="" loading="lazy" width={f.photo.size[0]} height={f.photo.size[1]} style={{ backgroundImage: `url(${PHOTOS[f.id]!.small})` }} />
                <b>{f.name}</b>
                <span className="b-note b-soft">{f.when}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </Page>
  );
}
