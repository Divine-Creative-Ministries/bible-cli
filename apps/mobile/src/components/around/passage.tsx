/** What's around a chapter, or around the verses you picked in one. */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { byBookNum, splitVerseId } from '@divine-creative-ministries/bible-core';
import { everyone, mapOfAll, SOURCES } from '@bible-cli/facts';
import { CREDIT as ARTICLE_CREDIT } from '@bible-cli/dictionary';
import { findsIn, metIn } from '@bible-cli/finds';
import { echoesOf } from '@bible-cli/scripture/echoes';
import type { TranslationId } from '@bible-cli/scripture/packs';
import { picturesOf, type Picture, type Pictures } from '@bible-cli/scripture/pictures';
import { VERSIONS } from '@bible-cli/footnotes';
import { CREDIT, ECHO_CREDIT, WORDING } from '@bible-cli/study-notes';
import { aroundIt, theNotes } from '@/data/around';
import { verseTexts, type VerseRow } from '@/data/bible';
import { useSettings } from '@/data/settings';
import { chapterName, passageName } from '@/lib/names';
import { selectionLabel } from '@/lib/share';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, type } from '@/theme/tokens';
import { Empty, Group, Row, SectionLabel, Segmented, Tabs } from '../ui';
import { BibleMap } from './BibleMap';
import { Echoes, EchoRows } from './Echoes';
import { FamilyTree } from './FamilyTree';
import { findParts } from './FindPage';
import { JourneyRows } from './JourneyPage';
import { EssayRow, Few, Footnotes, NamedRow, NoteCard, Page, part, type Part } from './parts';
import { introParts } from './reading';
import { useLoaded, useWay, type Range } from './stops';
import { Timeline } from './Timeline';

/** Everything there is on it, with the map drawn, so it all comes up at once. */
async function read(asked: Range | readonly number[], translation: TranslationId) {
  const [start, end] = 'start' in asked ? [asked.start, asked.end] : [asked[0]!, asked.at(-1)!];
  const picked = 'start' in asked ? null : new Set(asked);
  const has = (v: number) => (picked ? picked.has(v) : v >= start && v <= end);
  const [a, all, heard] = await Promise.all([aroundIt(asked, translation), everyone(), echoesOf(translation, Math.floor(start / 1000)).catch(() => [])]);
  // of verses picked here and there, not what's between them
  const finds = findsIn(start, end).filter((f) => !picked || f.verses.some(([a, z]) => [...picked].some((v) => v >= a && v <= z)));
  return { ...a, all, translation, finds: finds.map((find) => ({ find, from: metIn(find, start, end) })), map: await mapOfAll(a.mapped.map((h) => h.it), start, a.journeys), echoes: heard.filter((e) => has(e.verse)) };
}
type Got = Awaited<ReturnType<typeof read>>;

function PlacesMap({ got: { map, mapped, journeys }, of }: { got: Got; of: string }) {
  const { go } = useWay();
  if (!map) return null;
  const open = (n: number) => {
    const here = mapped[n - 1];
    if (here) go({ at: 'named', id: here.it.id, from: here.verses[0] });
  };
  return (
    <View style={styles.map}>
      <BibleMap map={map} of={`the places in ${of}`} onPick={open} />
      <JourneyRows all={journeys} />
    </View>
  );
}

/** Who and where it names. A chapter has its map among its pictures. */
function namedParts(got: Got, of: string, few: number, mapped = true): Part[] {
  const { places, people, all, map } = got;
  return [
    ...(places.length ? [part('places', <SectionLabel>Places</SectionLabel>)] : []),
    ...(map && mapped ? [part('map', <PlacesMap got={got} of={of} />)] : []),
    ...(places.length ? [part('place', <Few all={places} few={few} row={(here, last) => <NamedRow key={here.it.id} here={here} all={all} last={last} />} />)] : []),
    ...(people.length ? [part('people', <SectionLabel>People</SectionLabel>), part('person', <Few all={people} few={few} row={(here, last) => <NamedRow key={here.it.id} here={here} all={all} last={last} />} />)] : []),
  ];
}
const essayParts = (title: string, essays: Got['themes']): Part[] =>
  essays.length ? [part(title, <SectionLabel>{title}</SectionLabel>), part(`${title} rows`, <Group>{essays.map((e, i) => <EssayRow key={e.id} essay={e} last={i === essays.length - 1} />)}</Group>)] : [];

/** Some psalms have two notes on the same verse, so a note goes by where it stands as well. */
const noteParts = (notes: Got['notes']): Part[] => notes.map((n, i) => part(`note ${i} ${n.start} ${n.end}`, <NoteCard note={n} />));

/** The translators' own notes stand closest to the text, so they come before anybody else's. */
const footnoteParts = ({ footnotes, translation }: Got, few: number, verse?: number): Part[] =>
  footnotes.length ? [part('translators', <SectionLabel>Translators’ notes</SectionLabel>), part('translators rows', <Footnotes all={footnotes} open={translation} few={few} verse={verse} />)] : [];
const theirCredit = ({ footnotes, translation }: Got) => (footnotes.some((n) => n.version === translation) ? `The translators’ notes are the ${VERSIONS[translation]}’s own.` : '');

const TITLES: Record<Picture, string> = { map: 'Map', time: 'Time', family: 'Family', echoes: 'Echoes' };

/** The pictures a chapter has, one at a time. It opens on the one that tells the most about it. */
function pictureParts(got: Got, pictures: Pictures, on: Picture | null, onPick: (p: Picture) => void, book: number, chapter: number): Part[] {
  const name = chapterName(book, chapter);
  const { has, when, family } = pictures;
  const draw = () => {
    if (on === 'map') return <PlacesMap got={got} of={name} />;
    if (on === 'time' && when) return <View style={styles.picture}><Timeline w={when} of={name} named={new Set(got.people.map((h) => h.it.id))} /></View>;
    if (on === 'family' && family) return <View style={styles.picture}><FamilyTree of={family} all={got.all} /></View>;
    return on === 'echoes' ? <Echoes groups={got.echoes} book={book} chapter={chapter} /> : null;
  };
  return [
    ...(has.length > 1 ? [part('pictures', <Segmented options={has.map((value) => ({ value, label: TITLES[value] }))} value={on!} onChange={onPick} style={styles.pictures} />)] : []),
    ...(on ? [part(`picture ${on}`, <View style={has.length > 1 ? undefined : styles.only}>{draw()}</View>)] : []),
  ];
}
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
  const translation = useSettings((s) => s.translation);
  const { got, failed } = useLoaded(`${name} ${translation}`, async () => {
    const [here, intro] = await Promise.all([read({ start: start + 1, end: start + 999 }, translation), theNotes().intro(book).catch(() => null)]);
    return { ...here, intro, pictures: picturesOf({ book, chapter, ...here, echoes: here.echoes.reduce((n, e) => n + e.heard.length, 0) }) };
  });
  const [picked, setPicked] = useState<Tab | null>(null);
  const [drawn, setDrawn] = useState<Picture | null>(null);
  const has: Array<{ value: Tab; label: string; count?: number }> = got
    ? [
        ...(got.pictures.has.length || got.finds.length || got.places.length || got.people.length || got.profiles.length ? [{ value: 'glance' as const, label: 'At a glance' }] : []),
        ...(got.notes.length || got.footnotes.length || got.themes.length ? [{ value: 'notes' as const, label: 'Notes', count: got.notes.length + got.footnotes.length }] : []),
        ...(got.intro ? [{ value: 'book' as const, label: 'The book' }] : []),
      ]
    : [];
  // it opens on a picture. A book that starts without one has what to know before you read it
  const view = picked ?? (chapter === 1 && got?.intro && !got.pictures.first ? 'book' : has[0]?.value);
  const on = drawn ?? got?.pictures.first ?? null;
  const parts = useMemo((): Part[] | null => {
    if (!got) return null;
    if (view === 'glance') return [...pictureParts(got, got.pictures, on, setDrawn, book, chapter), ...findParts(got.finds), ...namedParts(got, name, 6, false), ...essayParts('Look closer', got.profiles)];
    if (view === 'notes') {
      const over = [...footnoteParts(got, 3), ...essayParts('Themes', got.themes)];
      return [...over, ...(got.notes.length ? [part('verse by verse', over.length ? <SectionLabel>Verse by verse</SectionLabel> : <View style={styles.only} />)] : []), ...noteParts(got.notes)];
    }
    return got.intro ? introParts(got.intro) : [];
  }, [got, view, name, on, book, chapter]);
  return (
    <Page
      key={view}
      title={`Around ${name}`}
      failed={failed}
      parts={parts}
      top={has.length ? <Tabs options={has} value={view!} onChange={setPicked} style={styles.tabs} /> : <Empty title="Nothing here yet" body="The study notes are still being put on this device. Come back in a moment." />}
      credit={view === 'glance' ? (on ? `${CREDITS[on]}${on === 'map' && got?.journeys.length ? ` ${SOURCES.route}` : ''}` : undefined) : view && got ? [CREDIT, WORDING, view === 'notes' ? theirCredit(got) : ''].filter(Boolean).join(' ') : undefined}
    />
  );
}

/** As many verses as fit over their notes. */
const SHOWN = 3;

export function VersesAround({ verses }: { verses: readonly number[] | Range }) {
  const { go } = useWay();
  const { start, end } = 'start' in verses ? verses : { start: verses[0]!, end: verses.at(-1)! };
  const name = 'start' in verses ? passageName(start, end) : selectionLabel([...verses]);
  const { bookNum: book, chapter } = splitVerseId(start);
  const translation = useSettings((s) => s.translation);
  const { got, failed } = useLoaded(`${name} ${translation}`, () => read(verses, translation));
  const parts = useMemo((): Part[] | null => {
    if (!got) return null;
    const { themes, profiles } = got;
    // something that led to the note on a passage meant that one
    const exact = got.notes.filter((n) => n.start === start && n.end === end);
    const notes = [...exact, ...got.notes.filter((n) => !exact.includes(n))];
    const none = !notes.length && !got.footnotes.length && !got.places.length && !got.people.length && !got.echoes.length && !got.finds.length;
    return [
      ...(none ? [part('none', <Empty compact title="Nothing on just this" body="Its chapter has more around it." />)] : []),
      ...footnoteParts(got, 5, start === end ? start : undefined),
      ...(notes.length ? [part('notes', <SectionLabel>Study notes</SectionLabel>), ...noteParts(notes)] : []),
      ...(got.echoes.length ? [part('echoes', <SectionLabel>Echoes</SectionLabel>), part('echo rows', <EchoRows groups={got.echoes} start={start} />)] : []),
      ...findParts(got.finds),
      ...namedParts(got, name, 5),
      ...essayParts('Look closer', [...themes, ...profiles]),
      part('wider', <SectionLabel>From farther out</SectionLabel>),
      part(
        'wider rows',
        <Group>
          <Row title={`All of ${chapterName(book, chapter)}`} subtitle="Who and where it names, and the notes on every verse" onPress={() => go({ at: 'chapter', book, chapter })} chevron />
          <Row title={`About ${byBookNum.get(book)?.name}`} subtitle="Who wrote it, when and what for" onPress={() => go({ at: 'book', book })} chevron last />
        </Group>,
      ),
    ];
  }, [got, name, start, end, book, chapter, go]);
  return <Page title={`Around ${name}`} failed={failed} parts={parts} top={<Said verses={verses} />} credit={got ? [got.notes.length || got.echoes.length ? CREDIT : '', got.notes.length ? WORDING : '', theirCredit(got), got.echoes.length ? ECHO_CREDIT : '', got.map && got.journeys.length ? SOURCES.route : ''].filter(Boolean).join(' ') || undefined : undefined} />;
}

/** The verses themselves, so a note on them can be read beside them. */
function Said({ verses }: { verses: readonly number[] | Range }) {
  const { c } = useTheme();
  const translation = useSettings((s) => s.translation);
  const [rows, setRows] = useState<VerseRow[]>([]);
  useEffect(() => {
    let live = true;
    const [start, end] = 'start' in verses ? [verses.start, verses.end] : [verses[0]!, verses.at(-1)!];
    if (end - start < 1000)
      void verseTexts(translation, start, end).then((all) => {
        const mine = 'start' in verses ? all : all.filter((r) => verses.includes(r.verse_id));
        if (live && mine.length <= SHOWN) setRows(mine);
      }, () => undefined);
    return () => {
      live = false;
    };
  }, [verses, translation]);
  if (!rows.length) return null;
  return (
    <Text style={[type.quote, { color: c.text, paddingHorizontal: 24, paddingTop: 6 }]}>
      {rows.map((r) => (
        <Text key={r.verse_id}>
          {rows.length > 1 ? <Text style={{ fontFamily: fonts.plot, color: c.verseNum, fontSize: 11.5 }}>{r.verse} </Text> : null}
          {r.text}{' '}
        </Text>
      ))}
    </Text>
  );
}

const styles = StyleSheet.create({
  map: { marginHorizontal: 14, marginBottom: 12 },
  pictures: { marginHorizontal: 14, marginTop: 16, marginBottom: 12 },
  picture: { marginHorizontal: 14, marginTop: 2 },
  // with nothing between it and the tabs
  only: { marginTop: 16 },
  // what's under them starts with a label, which brings room of its own
  tabs: { marginTop: 2, marginBottom: -4 },
});
