/** Somebody the Bible names, or a place on its map: what the verses say, how sure anybody is, and what the scholars wrote. */
import { CREDIT as ARTICLE_CREDIT, NAME as DICTIONARY } from '@bible-cli/dictionary';
import { alsoAPeople, alsoOf, byId, everyone, everyPlace, howSure, journeysOf, lineOf, mapOf, personLine, pinned, placeLine, sameAs, SOURCES, spotLine, stopsAt, sureOfPlace, todayOf, wayOf, type Person, type Place } from '@bible-cli/facts';
import { membersOf, treeOf } from '@bible-cli/facts/family';
import { whenWas } from '@bible-cli/facts/time';
import { findsAt, findsOf } from '@bible-cli/finds';
import { CREDIT, NAME as NOTES } from '@bible-cli/study-notes';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { useMemo, useState } from 'react';
import { Btn, Fan, many, Seg, Trouble } from '../art';
import { desk } from '../desk';
import { FamilyTree } from './Family';
import { Finds } from './Find';
import { JourneyRow } from './Journey';
import { BibleMap } from './Map';
import { Endless, Known, Label, Names, Page, Row, Verses } from './parts';
import { Timeline } from './Timeline';
import { useGot, useWaited, useWay } from './way';

/** Verses on the page before you ask for the rest. */
const FEW = 6;
/** From this many, the fan shows which books they're in. */
const MANY = 12;
/** From this many, somebody's family says more about them than their years do. */
const LARGE = 10;

async function load(id: string, from?: number) {
  const [x, people, places] = await Promise.all([byId(id), everyone(), everyPlace()]);
  if (!x) throw new Error('Nobody and nowhere goes by that address.');
  const map = x.what === 'place' ? await mapOf(x, from) : null;
  const books = new Array<number>(66).fill(0);
  for (const v of x.verses) books[Math.floor(v / 1e6) - 1]!++;
  const tree = x.what === 'person' ? treeOf(x, people) : null;
  const when = x.what === 'person' ? whenWas(x.id) : null;
  return { x, people, places, map, books, tree, when, line: x.what === 'person' ? lineOf(x, people) : placeLine(x) };
}
type Got = Awaited<ReturnType<typeof load>>;
type Told = Awaited<ReturnType<typeof desk.tells>>;

const creditOf = ({ x, map, when }: Got, told: Told | undefined) =>
  [x.what === 'person' ? SOURCES.person : x.says ? '' : SOURCES.place, map ? SOURCES.map : '', when ? 'The years are read from the study notes and the dictionary.' : '', told?.article || when ? ARTICLE_CREDIT : '', told?.essay || when ? CREDIT : ''].filter(Boolean).join(' ');

export function NamedPage({ id, from }: { id: string; from?: number | undefined }) {
  const { go } = useWay();
  const { got, trouble } = useGot(id, () => load(id, from));
  // who somebody was still stands by itself while the article is on its way, or when it can't be read
  const { got: told, trouble: untold } = useGot(`about ${id}`, () => desk.tells(id));
  const waited = useWaited(450);
  if (!got) return <Page title={undefined} trouble={trouble} ready={false} children={null} />;
  const { x, map, line } = got;
  const also = alsoOf(x);
  const journeys = x.what === 'person' ? journeysOf(x.id).map((journey) => ({ journey, stop: undefined })) : stopsAt(x.slug);
  const finds = x.what === 'person' ? findsOf(x.id) : findsAt(x.slug);
  const { article, whole, essay } = told ?? {};
  return (
    <Page
      title={x.name}
      ready={!!told || !!untold || waited}
      credit={creditOf(got, told)}
      top={
        line || also.length ? (
          <div>
            {line ? <p>{line}</p> : null}
            {also.length ? <p className="b-note b-soft">Also called {also.join(', ')}</p> : null}
          </div>
        ) : null
      }
    >
      {map ? <BibleMap map={map} of={x.name} /> : null}
      {article ? <Tells short={article.short} long={article.long} /> : told ? null : untold ? <Trouble says={untold} /> : <p className="b-soft">Getting what’s written about {x.name}…</p>}
      {x.what === 'person' && (got.tree || got.when) ? <Pictures x={x} got={got} /> : null}
      {x.what === 'place' ? <PlaceKnown x={x} places={got.places} /> : <PersonKnown x={x} people={got.people} />}
      {journeys.length ? (
        <>
          <Label>{x.what === 'person' ? 'Journeys' : 'On the way'}</Label>
          <div className="b-rows">
            {journeys.map(({ journey, stop }) => (
              <JourneyRow key={journey.id} journey={journey} stop={stop} />
            ))}
          </div>
        </>
      ) : null}
      <Finds all={finds.map((find) => ({ find, from }))} />
      {(article && whole) || essay ? (
        <>
          <Label>Read more</Label>
          <div className="b-rows">
            {article && whole ? <Row title="The whole article" says={`“${article.article.title}”, in the ${DICTIONARY}`} act={() => go({ at: 'article', id: article.article.id })} /> : null}
            {essay ? <Row title="A short essay" says={`“${essay.title}”, in the ${NOTES}`} act={() => go({ at: 'essay', id: essay.id })} /> : null}
          </div>
        </>
      ) : null}
      <NamedIn name={x.name} verses={x.verses} books={got.books} />
    </Page>
  );
}

/** Every verse that says so, by book when they're many. */
function NamedIn({ name, verses, books }: { name: string; verses: readonly number[]; books: readonly number[] }) {
  const [over, setOver] = useState<number | null>(null);
  const [book, setBook] = useState<number | null>(null);
  const [every, setEvery] = useState(false);
  const mine = useMemo(() => verses.filter((v) => !book || Math.floor(v / 1e6) === book).map((v) => ({ start: v, end: v })), [verses, book]);
  const shown = every || mine.length <= FEW + 1 ? mine : mine.slice(0, FEW);
  const among = books.filter(Boolean).length;
  const at = over ?? book;
  // the fan is for the eye and a pointer, and these are for everybody
  const most = useMemo(() => (verses.length < MANY || among < 2 ? [] : books.map((n, i) => ({ n, b: i + 1 })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 6).map((x) => x.b)), [verses, books, among]);
  const top = book && !most.includes(book) ? [book, ...most] : most;
  return (
    <>
      <Label>{verses.length === 1 ? 'Named in one verse' : `Named in ${verses.length.toLocaleString()} verses`}</Label>
      {verses.length >= MANY && among > 1 ? (
        <div className="b-night b-in-books">
          <Fan
            values={books}
            width={170}
            says={`${name} is in ${many(verses.length, 'verse')} in ${many(among, 'book')}`}
            onBook={setOver}
            kept={book}
            keep={(b) => {
              setBook(book === b || !books[b - 1] ? null : b);
              setEvery(false);
            }}
          />
          <div aria-live="polite">
            <p>{(at ? books[at - 1]! : verses.length).toLocaleString()}</p>
            <p className="b-note b-soft">
              {(at ? books[at - 1] : verses.length) === 1 ? 'verse' : 'verses'} in {at ? byBookNum.get(at)!.name : many(among, 'book')}
            </p>
          </div>
        </div>
      ) : null}
      {top.length ? (
        <div className="b-choose">
          {top.map((b) => (
            <button key={b} type="button" className="b-chip" data-on={book === b ? '' : undefined} aria-pressed={book === b} onClick={() => (setBook(book === b ? null : b), setEvery(false))}>
              {byBookNum.get(b)!.name} {books[b - 1]!.toLocaleString()}
            </button>
          ))}
        </div>
      ) : null}
      <Endless all={shown} by={30} draw={(some) => <Verses of={some} />} />
      {shown.length < mine.length ? (
        <div className="b-line b-middle">
          <Btn onClick={() => setEvery(true)}>{`Show all ${mine.length.toLocaleString()}${book ? ` in ${byBookNum.get(book)!.name}` : ''}`}</Btn>
        </div>
      ) : null}
    </>
  );
}

/** What the dictionary says, a sentence or two first so what's under it isn't pushed out of sight. */
function Tells({ short, long }: { short: string; long: string }) {
  const [all, setAll] = useState(false);
  return (
    <div>
      <p className="b-lines">{all ? long : short}</p>
      {all || long.length <= short.length ? null : (
        <button type="button" className="b-link" onClick={() => setAll(true)}>
          Read on
        </button>
      )}
    </div>
  );
}

/** Their family as a tree, and their years beside everybody else's. */
function Pictures({ x, got: { tree, when, people } }: { x: Person; got: Got }) {
  const [on, setOn] = useState<'time' | 'family'>(!when || (tree && (when.chart === 'fathers' || membersOf(tree).length >= LARGE)) ? 'family' : 'time');
  const named = useMemo(() => new Set([x.id]), [x.id]);
  return (
    <>
      {tree && when ? (
        <Seg says="Time or family" of={[{ value: 'time', label: 'Time' }, { value: 'family', label: 'Family' }]} is={on} pick={setOn} />
      ) : (
        <Label>{tree ? 'Family' : 'Time'}</Label>
      )}
      {on === 'time' ? when && <Timeline w={when} of={x.name} about={x.id} named={named} /> : tree && <FamilyTree of={x} all={people} own />}
    </>
  );
}

function PersonKnown({ x, people }: { x: Person; people: readonly Person[] }) {
  const tribe = x.tribe === x.name || personLine(x, people)?.includes(' tribe of ') ? null : x.tribe;
  return <Known rows={[['Tribe', tribe], ['Good to know', alsoAPeople(x)]]} />;
}

function PlaceKnown({ x, places }: { x: Place; places: readonly Place[] }) {
  const same = sameAs(x, places);
  const spots = x.says ? [] : pinned(x);
  return (
    <Known
      rows={[
        ['How sure we are', howSure(x)],
        [
          'Suggested',
          spots.length > 1 ? (
            <ol key="spots">
              {spots.map((s, i) => (
                <li key={i}>{spotLine(s)}</li>
              ))}
            </ol>
          ) : spots[0] && sureOfPlace(x) < 2 ? (
            spotLine(spots[0])
          ) : null,
        ],
        ['From Jerusalem', wayOf(x)?.replace(/ of Jerusalem$/, '')],
        ['Today', todayOf(x)],
        [sureOfPlace(x) === 3 ? 'The same as' : 'Likely the same as', same && <Names key="same" all={[{ x: same, from: same.verses[0]! }]} />],
      ]}
    />
  );
}
