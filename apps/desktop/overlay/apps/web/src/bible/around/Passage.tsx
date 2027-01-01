/** What's around a chapter, or around the verses you picked in one. */
import { CREDIT as ARTICLE_CREDIT } from '@bible-cli/dictionary';
import { everyone, mapOfAll, SOURCES } from '@bible-cli/facts';
import { findsIn, metIn } from '@bible-cli/finds';
import { VERSIONS } from '@bible-cli/footnotes';
import { hereIn } from '@bible-cli/scripture/here';
import { chapterName, passageName } from '@bible-cli/scripture/names';
import type { TranslationId } from '@bible-cli/scripture/packs';
import { picturesOf, type Picture, type Pictures } from '@bible-cli/scripture/pictures';
import { CREDIT, ECHO_CREDIT, WORDING, type Essay, type VerseNote } from '@bible-cli/study-notes';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import { Empty, Seg, Trouble } from '../art';
import { desk } from '../desk';
import { pickedName, useRoom } from '../state';
import { EchoRows, Echoes } from './Echoes';
import { FamilyTree } from './Family';
import { Finds } from './Find';
import { JourneyRow } from './Journey';
import { BibleMap } from './Map';
import { EssayRow, Few, Footnotes, Label, NamedRow, NoteCard, Page, Row, Tabs } from './parts';
import { Intros } from './Reading';
import type { Range } from './stops';
import { Timeline } from './Timeline';
import { useGot, useWaited, useWay } from './way';

type Asked = Range | readonly number[];
/** How long a page waits for what's written before it shows who and where. */
const WAIT = 600;

/** Who, where and what was dug up, with the map drawn. All of it is in the app itself. */
async function load(asked: Asked) {
  const [start, end] = 'start' in asked ? [asked.start, asked.end] : [asked[0]!, asked.at(-1)!];
  const [here, all] = await Promise.all([hereIn(asked), everyone()]);
  // of verses picked here and there, not what's between them
  const finds = findsIn(start, end).filter((f) => 'start' in asked || f.verses.some(([a, z]) => asked.some((v) => v >= a && v <= z)));
  return { ...here, all, finds: finds.map((find) => ({ find, from: metIn(find, start, end) })), map: await mapOfAll(here.mapped.map((h) => h.it), start, here.journeys) };
}
type Got = Awaited<ReturnType<typeof load>>;
type Said = Awaited<ReturnType<typeof desk.written>>;
const written = (translation: TranslationId, asked: Asked) => desk.written(translation, 'start' in asked ? { start: asked.start, end: asked.end } : [...asked]);

function PlacesMap({ got: { map, mapped, journeys }, of }: { got: Got; of: string }) {
  const { go } = useWay();
  if (!map) return null;
  const open = (n: number) => {
    const here = mapped[n - 1];
    if (here) go({ at: 'named', id: here.it.id, from: here.verses[0] });
  };
  return (
    <>
      <BibleMap map={map} of={`the places in ${of}`} pick={open} />
      {journeys.length ? (
        <div className="b-rows">
          {journeys.map((on) => (
            <JourneyRow key={on.journey.id} journey={on.journey} on={on} />
          ))}
        </div>
      ) : null}
    </>
  );
}

/** Who and where it names. A chapter has its map among its pictures. */
function NamedIn({ got, few, map }: { got: Got; few: number; map?: ReactNode }) {
  const { places, people, all } = got;
  return (
    <>
      {places.length ? (
        <>
          <Label>Places</Label>
          {map}
          <Few all={places} few={few} row={(here) => <NamedRow key={here.it.id} here={here} all={all} />} />
        </>
      ) : null}
      {people.length ? (
        <>
          <Label>People</Label>
          <Few all={people} few={few} row={(here) => <NamedRow key={here.it.id} here={here} all={all} />} />
        </>
      ) : null}
    </>
  );
}
function Essays({ title, all }: { title: string; all: readonly Essay[] }) {
  if (!all.length) return null;
  return (
    <>
      <Label>{title}</Label>
      <div className="b-rows">
        {all.map((e) => (
          <EssayRow key={e.id} essay={e} />
        ))}
      </div>
    </>
  );
}
/** Some psalms have two notes on the same verse, so a note goes by where it stands as well. */
const NoteCards = ({ all }: { all: readonly VerseNote[] }) => (
  <div className="b-stack">
    {all.map((n, i) => (
      <NoteCard key={`${i} ${n.start} ${n.end}`} note={n} />
    ))}
  </div>
);
/** The translators' own notes stand closest to the text, so they come before anybody else's. */
function Translators({ said: { footnotes }, open, few, verse }: { said: Said; open: TranslationId; few: number; verse?: number | undefined }) {
  if (!footnotes.length) return null;
  return (
    <>
      <Label>Translators’ notes</Label>
      <Footnotes all={footnotes} open={open} few={few} verse={verse} />
    </>
  );
}
const theirCredit = (said: Said | undefined, open: TranslationId) => (said?.footnotes.some((n) => n.version === open) ? `The translators’ notes are the ${VERSIONS[open]}’s own.` : '');

const TITLES: Record<Picture, string> = { map: 'Map', time: 'Time', family: 'Family', echoes: 'Echoes' };
/** Whose work a picture is. */
const CREDITS: Record<Picture, string> = {
  map: `${SOURCES.map} ${SOURCES.place}`,
  time: `The dates are read from the study notes and the dictionary. ${CREDIT} ${ARTICLE_CREDIT}`,
  family: SOURCES.person,
  echoes: `${ECHO_CREDIT} ${CREDIT}`,
};

type Tab = 'glance' | 'notes' | 'book';

/** A chapter has more than one page can hold, so it's in three: a picture with who and where, the notes, and the book it's in. */
export function ChapterAround({ book, chapter }: { book: number; chapter: number }) {
  const name = chapterName(book, chapter);
  const start = (book * 1000 + chapter) * 1000;
  const translation = useRoom((s) => s.translation);
  const { got, trouble } = useGot(name, () => load({ start: start + 1, end: start + 999 }));
  // these can be on their way for a while the first time, and who and where needn't wait for them
  const { got: said, trouble: unsaid } = useGot(`notes ${name} ${translation}`, () => written(translation, { start: start + 1, end: start + 999 }));
  const { got: heard, trouble: unheard } = useGot(`echoes ${name} ${translation}`, () => desk.echoes(translation, start / 1000));
  const { got: intro, trouble: unknown } = useGot(`intro ${book}`, () => desk.intro(book));
  const waited = useWaited(WAIT);
  const ready = !!got && (waited || ((!!said || !!unsaid) && (!!heard || !!unheard) && (intro !== undefined || !!unknown)));

  const pictures = useMemo(() => got && picturesOf({ book, chapter, ...got, echoes: (heard ?? []).reduce((n, e) => n + e.heard.length, 0) }), [got, heard, book, chapter]);
  const [picked, setPicked] = useState<Tab | null>(null);
  const [drawn, setDrawn] = useState<Picture | null>(null);
  // what it opened on stays, whatever comes later
  const first = useRef<{ tab?: Tab | undefined; picture?: Picture | null }>({});
  if (ready) first.current.picture ??= pictures!.first;
  const on = drawn ?? first.current.picture ?? null;
  const glance = !!pictures && !!got && !!(pictures.has.length || got.finds.length || got.places.length || got.people.length || said?.profiles.length);
  const count = said ? said.notes.length + said.footnotes.length : 0;
  const has: Array<{ value: Tab; label: string }> = [
    ...(glance ? [{ value: 'glance' as const, label: 'At a glance' }] : []),
    ...(!said || count || said.themes.length ? [{ value: 'notes' as const, label: count ? `Notes ${count}` : 'Notes' }] : []),
    // every book has one
    ...(intro === null ? [] : [{ value: 'book' as const, label: 'The book' }]),
  ];
  // it opens on a picture. A book that starts without one has what to know before you read it
  if (ready) first.current.tab ??= chapter === 1 && intro && !pictures!.first ? 'book' : has[0]?.value;
  const view = picked ?? first.current.tab;
  const credit =
    view === 'glance' ? (on ? `${CREDITS[on]}${on === 'map' && got?.journeys.length ? ` ${SOURCES.route}` : ''}` : undefined) : view ? [CREDIT, WORDING, view === 'notes' ? theirCredit(said, translation) : ''].filter(Boolean).join(' ') : undefined;
  return (
    <Page title={`Around ${name}`} said trouble={trouble} ready={ready} credit={credit} top={has.length > 1 ? <Tabs says="What to show" of={has} is={view!} pick={setPicked} /> : null}>
      {!got || !pictures ? null : !has.length ? (
        <Empty title="Nothing here yet">Nothing is known about just this chapter.</Empty>
      ) : view === 'glance' ? (
        <>
          <PictureOf got={got} pictures={pictures} on={on} pick={setDrawn} book={book} chapter={chapter} heard={heard ?? []} />
          <Finds all={got.finds} />
          <NamedIn got={got} few={6} />
          <Essays title="Look closer" all={said?.profiles ?? []} />
        </>
      ) : view === 'notes' ? (
        said ? (
          <>
            <Translators said={said} open={translation} few={3} />
            <Essays title="Themes" all={said.themes} />
            {said.notes.length ? (
              <>
                {said.footnotes.length || said.themes.length ? <Label>Verse by verse</Label> : null}
                <NoteCards all={said.notes} />
              </>
            ) : null}
          </>
        ) : (
          <Coming trouble={unsaid} />
        )
      ) : intro ? (
        <Intros intro={intro} />
      ) : (
        <Coming trouble={unknown} />
      )}
    </Page>
  );
}
const Coming = ({ trouble }: { trouble: string | null }) => (trouble ? <Trouble says={trouble} /> : <p className="b-soft">Getting the study notes. It’s only slow the first time…</p>);

/** The pictures a chapter has, one at a time. It opens on the one that tells the most about it. */
function PictureOf({ got, pictures: { has, when, family }, on, pick, book, chapter, heard }: { got: Got; pictures: Pictures; on: Picture | null; pick: (p: Picture) => void; book: number; chapter: number; heard: Awaited<ReturnType<typeof desk.echoes>> }) {
  const name = chapterName(book, chapter);
  const named = useMemo(() => new Set(got.people.map((h) => h.it.id)), [got]);
  return (
    <>
      {has.length > 1 && on ? <Seg says="Picture" of={has.map((value) => ({ value, label: TITLES[value] }))} is={on} pick={pick} /> : null}
      {on === 'map' ? <PlacesMap got={got} of={name} /> : null}
      {on === 'time' && when ? <Timeline w={when} of={name} named={named} /> : null}
      {on === 'family' && family ? <FamilyTree of={family} all={got.all} /> : null}
      {on === 'echoes' && heard.length ? <Echoes key={heard.length} groups={heard} book={book} chapter={chapter} /> : null}
    </>
  );
}

/** As many verses as fit over their notes. */
const SHOWN = 3;

export function VersesAround({ verses }: { verses: Asked }) {
  const { go } = useWay();
  const { start, end } = 'start' in verses ? verses : { start: verses[0]!, end: verses.at(-1)! };
  const name = 'start' in verses ? passageName(start, end) : pickedName(verses);
  const [book, chapter] = [Math.floor(start / 1e6), Math.floor(start / 1000) % 1000];
  const has = (v: number) => ('start' in verses ? v >= start && v <= end : verses.includes(v));
  const translation = useRoom((s) => s.translation);
  const { got, trouble } = useGot(name, () => load(verses));
  const { got: said, trouble: unsaid } = useGot(`notes ${name} ${translation}`, () => written(translation, verses));
  const { got: heard, trouble: unheard } = useGot(`echoes ${name} ${translation}`, async () => (await desk.echoes(translation, Math.floor(start / 1000))).filter((e) => has(e.verse)));
  const { got: words, trouble: unread } = useGot(`words ${name} ${translation}`, async () => {
    if (end - start >= 1000) return [];
    const mine = (await desk.verses(translation, start, end)).filter((r) => has(r.verse_id));
    return mine.length <= SHOWN ? mine : [];
  });
  const waited = useWaited(WAIT);
  const ready = !!got && (waited || ((!!said || !!unsaid) && (!!heard || !!unheard) && (!!words || !!unread)));
  // something that led to the note on a passage meant that one
  const exact = said?.notes.filter((n) => n.start === start && n.end === end) ?? [];
  const notes = [...exact, ...(said?.notes.filter((n) => !exact.includes(n)) ?? [])];
  const none = !!said && !!heard && !notes.length && !said.footnotes.length && !got?.places.length && !got?.people.length && !heard.length && !got?.finds.length;
  return (
    <Page
      title={`Around ${name}`}
      trouble={trouble}
      ready={ready}
      credit={[notes.length || heard?.length ? CREDIT : '', notes.length ? WORDING : '', theirCredit(said, translation), heard?.length ? ECHO_CREDIT : '', got?.map ? `${SOURCES.map} ${SOURCES.place}` : '', got?.map && got.journeys.length ? SOURCES.route : ''].filter(Boolean).join(' ') || undefined}
      top={
        words?.length ? (
          <p className="b-quote">
            {words.map((r) => (
              <span key={r.verse_id}>
                {words.length > 1 ? <span className="b-num">{r.verse}</span> : null}
                {r.text}{' '}
              </span>
            ))}
          </p>
        ) : null
      }
    >
      {got ? (
        <>
          {none ? <Empty title="Nothing on just this">Its chapter has more around it.</Empty> : null}
          {said ? (
            <>
              <Translators said={said} open={translation} few={5} verse={start === end ? start : undefined} />
              {notes.length ? (
                <>
                  <Label>Study notes</Label>
                  <NoteCards all={notes} />
                </>
              ) : null}
            </>
          ) : (
            <Coming trouble={unsaid} />
          )}
          {heard?.length ? (
            <>
              <Label>Echoes</Label>
              <EchoRows groups={heard} start={start} />
            </>
          ) : null}
          <Finds all={got.finds} />
          <NamedIn got={got} few={5} map={<PlacesMap got={got} of={name} />} />
          <Essays title="Look closer" all={[...(said?.themes ?? []), ...(said?.profiles ?? [])]} />
          <Label>From farther out</Label>
          <div className="b-rows">
            <Row title={`All of ${chapterName(book, chapter)}`} says="Who and where it names, and the notes on every verse" act={() => go({ at: 'chapter', book, chapter })} />
            <Row title={`About ${byBookNum.get(book)!.name}`} says="Who wrote it, when and what for" act={() => go({ at: 'book', book })} />
          </div>
        </>
      ) : null}
    </Page>
  );
}
