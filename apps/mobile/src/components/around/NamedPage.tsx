/** Somebody the Bible names, or a place on its map: what the verses say, how sure anybody is, and what the scholars wrote. */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { alsoAPeople, alsoOf, byId, everyone, everyPlace, howSure, journeysOf, lineOf, mapOf, personLine, pinned, placeLine, sameAs, SOURCES, spotLine, stopsAt, sureOfPlace, todayOf, wayOf, type Person, type Place } from '@bible-cli/facts';
import { membersOf, treeOf } from '@bible-cli/facts/family';
import { whenWas } from '@bible-cli/facts/time';
import { CREDIT as ARTICLE_CREDIT, NAME as DICTIONARY } from '@bible-cli/dictionary';
import { findsAt, findsOf } from '@bible-cli/finds';
import { CREDIT, NAME as NOTES } from '@bible-cli/study-notes';
import { helpsInstalled, theDictionary, theNotes } from '@/data/around';
import { BookFan } from '../BookFan';
import { PassageCard } from '../Passage';
import { Txt } from '../Txt';
import { Button, Group, LinkText, Row, SectionLabel, Segmented } from '../ui';
import { BibleMap } from './BibleMap';
import { FamilyTree } from './FamilyTree';
import { findParts } from './FindPage';
import { JourneyRow } from './JourneyPage';
import { Known, Names, Page, part, type Part } from './parts';
import { useLoaded, useWay } from './stops';
import { Timeline } from './Timeline';

/** verses on the page before you ask for the rest */
const FEW = 8;
/** from this many, the fan shows which books they're in */
const MANY = 12;

async function read(id: string, from?: number) {
  const [x, people, places] = await Promise.all([byId(id), everyone(), everyPlace()]);
  if (!x) throw new Error(`nobody and nowhere is ${id}`);
  // who somebody was still stands by itself when an article can't be read
  const book = helpsInstalled() ? theDictionary() : null;
  const [map, article, essay] = await Promise.all([x.what === 'place' ? mapOf(x, from) : null, book?.about(id).catch(() => null), helpsInstalled() ? theNotes().about(id).catch(() => null) : null]);
  // a short one is all here already
  const rest = article && (await book!.article(article.article.id).catch(() => null));
  const more = !!rest && rest.blocks.reduce((n, [, words]) => n + words.length, 0) > article.long.length * 1.25;
  const books = new Array<number>(66).fill(0);
  for (const v of x.verses) books[Math.floor(v / 1e6) - 1]!++;
  const tree = x.what === 'person' ? treeOf(x, people) : null;
  const when = x.what === 'person' ? whenWas(x.id) : null;
  return { x, people, places, map, article, more, essay, books, tree, when, line: x.what === 'person' ? lineOf(x, people) : placeLine(x) };
}
type Got = Awaited<ReturnType<typeof read>>;

export function NamedPage({ id, from }: { id: string; from?: number }) {
  const { go } = useWay();
  const { got, failed } = useLoaded(id, () => read(id, from));
  const [book, setBook] = useState<number | null>(null);
  const [every, setEvery] = useState(false);
  const verses = useMemo(() => got?.x.verses.filter((v) => !book || Math.floor(v / 1e6) === book) ?? [], [got, book]);
  const parts = useMemo((): Part[] | null => {
    if (!got) return null;
    const { x, map, article, more, essay, books } = got;
    const shown = every || verses.length <= FEW + 1 ? verses : verses.slice(0, FEW);
    const total = x.verses.length;
    const journeys = x.what === 'person' ? journeysOf(x.id).map((journey) => ({ journey, stop: undefined })) : stopsAt(x.slug);
    return [
      ...(map ? [part('map', <View style={styles.map}><BibleMap map={map} of={x.name} /></View>)] : []),
      ...(article ? [part('article', <Tells short={article.short} long={article.long} />)] : []),
      ...(x.what === 'person' && (got.tree || got.when) ? [part('pictures', <Pictures x={x} got={got} />)] : []),
      part('known', <View style={{ marginTop: 16 }}>{x.what === 'place' ? <PlaceKnown x={x} got={got} /> : <PersonKnown x={x} people={got.people} />}</View>),
      ...(journeys.length
        ? [
            part('journeys', <SectionLabel>{x.what === 'person' ? 'Journeys' : 'On the way'}</SectionLabel>),
            part('journey rows', <Group>{journeys.map(({ journey, stop }, i) => <JourneyRow key={journey.id} journey={journey} stop={stop} last={i === journeys.length - 1} />)}</Group>),
          ]
        : []),
      ...findParts((x.what === 'person' ? findsOf(x.id) : findsAt(x.slug)).map((find) => ({ find, from }))),
      ...(more || essay
        ? [
            part('read', <SectionLabel>Read more</SectionLabel>),
            part(
              'read rows',
              <Group>
                {article && more ? <Row title="The whole article" subtitle={`“${article.article.title}”, in the ${DICTIONARY}`} onPress={() => go({ at: 'article', id: article.article.id })} chevron last={!essay} /> : null}
                {essay ? <Row title="A short essay" subtitle={`“${essay.title}”, in the ${NOTES}`} onPress={() => go({ at: 'essay', id: essay.id })} chevron last /> : null}
              </Group>,
            ),
          ]
        : []),
      part('verses', <SectionLabel>{total === 1 ? 'Named in one verse' : `Named in ${total.toLocaleString()} verses`}</SectionLabel>),
      ...(total >= MANY && books.filter(Boolean).length > 1
        ? [
            part(
              'fan',
              <View style={{ marginBottom: 12 }}>
                <BookFan
                  values={books}
                  noun={['verse', 'verses']}
                  spoken={`${x.name} is in`}
                  book={book}
                  onBook={(b) => {
                    setBook(b);
                    setEvery(false);
                  }}
                />
              </View>,
            ),
          ]
        : []),
      ...shown.map((v) => part(String(v), <View style={styles.verse}><PassageCard start={v} end={v} from={from} /></View>)),
      ...(shown.length < verses.length ? [part('every', <Button variant="secondary" title={`Show all ${verses.length.toLocaleString()}${book ? ` in ${byBookNum.get(book)?.name}` : ''}`} onPress={() => setEvery(true)} style={{ alignSelf: 'center', marginTop: 8 }} />)] : []),
    ];
  }, [got, verses, every, book, from, go]);
  return <Page title={got?.x.name ?? ''} failed={failed} parts={parts} top={got ? <Top got={got} /> : undefined} credit={got ? creditOf(got) : undefined} />;
}

const creditOf = ({ x, map, article, essay, when }: Got) =>
  [x.what === 'person' ? SOURCES.person : x.says ? '' : SOURCES.place, map ? SOURCES.map : '', when ? 'The years are read from the study notes and the dictionary.' : '', article || when ? ARTICLE_CREDIT : '', essay || when ? CREDIT : ''].filter(Boolean).join(' ');

function Top({ got: { x, line } }: { got: Got }) {
  const also = alsoOf(x);
  if (!line && !also.length) return null;
  return (
    <View style={{ paddingHorizontal: 24, gap: 2 }}>
      {line ? <Txt>{line}</Txt> : null}
      {also.length ? <Txt v="small" soft>{`Also called ${also.join(', ')}`}</Txt> : null}
    </View>
  );
}

/** What the dictionary says, a sentence or two first so the pictures under it aren't pushed off the screen. */
function Tells({ short, long }: { short: string; long: string }) {
  const [all, setAll] = useState(false);
  return (
    <View style={styles.words}>
      <Txt>{all ? long : short}</Txt>
      {all || long.length <= short.length ? null : <LinkText onPress={() => setAll(true)}>Read on</LinkText>}
    </View>
  );
}

/** From this many, somebody's family says more about them than their years do. */
const LARGE = 10;

/** Their family as a tree, and their years beside everybody else's. */
function Pictures({ x, got: { tree, when, people } }: { x: Person; got: Got }) {
  const [on, setOn] = useState<'time' | 'family'>(!when || (tree && (when.chart === 'fathers' || membersOf(tree).length >= LARGE)) ? 'family' : 'time');
  return (
    <View style={styles.pictures}>
      {tree && when ? (
        <Segmented options={[{ value: 'time', label: 'Time' }, { value: 'family', label: 'Family' }]} value={on} onChange={setOn} />
      ) : (
        <Txt v="name" soft heading style={{ marginLeft: 12 }}>
          {tree ? 'Family' : 'Time'}
        </Txt>
      )}
      {on === 'time' ? when && <Timeline w={when} of={x.name} about={x.id} named={new Set([x.id])} /> : tree && <FamilyTree of={x} all={people} own />}
    </View>
  );
}

function PersonKnown({ x, people }: { x: Person; people: readonly Person[] }) {
  const tribe = x.tribe === x.name || personLine(x, people)?.includes(' tribe of ') ? null : x.tribe;
  return <Known rows={[['Tribe', tribe], ['Good to know', alsoAPeople(x)]]} />;
}

function PlaceKnown({ x, got: { places } }: { x: Place; got: Got }) {
  const same = sameAs(x, places);
  const spots = x.says ? [] : pinned(x);
  const several = spots.length > 1;
  return (
    <Known
      rows={[
        ['How sure we are', howSure(x)],
        [
          'Suggested',
          several ? (
            <View style={{ gap: 4 }}>
              {spots.map((s, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
                  <Txt v="ref" soft style={{ lineHeight: 24, minWidth: 14 }}>
                    {i + 1}
                  </Txt>
                  <Txt style={{ flex: 1 }}>{spotLine(s)}</Txt>
                </View>
              ))}
            </View>
          ) : spots[0] && sureOfPlace(x) < 2 ? (
            spotLine(spots[0])
          ) : null,
        ],
        ['From Jerusalem', wayOf(x)?.replace(/ of Jerusalem$/, '') ?? null],
        ['Today', todayOf(x)],
        [sureOfPlace(x) === 3 ? 'The same as' : 'Likely the same as', same && <Names all={[{ x: same, from: same.verses[0]! }]} />],
      ]}
    />
  );
}

const styles = StyleSheet.create({
  map: { marginHorizontal: 14, marginTop: 12 },
  words: { paddingHorizontal: 24, marginTop: 16 },
  pictures: { marginHorizontal: 14, marginTop: 24, gap: 12 },
  verse: { marginHorizontal: 14, marginBottom: 10 },
});
