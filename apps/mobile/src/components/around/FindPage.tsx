/** Something dug up that a passage has to do with: its photo, what it is, and what it has to do with the Bible. */
import React, { useMemo } from 'react';
import { Image, Linking, StyleSheet, useWindowDimensions, View } from 'react-native';
import { byId, everyPlace, type Named } from '@bible-cli/facts';
import { findById, FINDS_CREDIT, photoLine, type Find } from '@bible-cli/finds';
import { NAME as DICTIONARY } from '@bible-cli/dictionary';
import { helpsInstalled, theDictionary } from '@/data/around';
import { FIND_PHOTOS } from '@/data/findPhotos';
import { useTheme } from '@/theme/ThemeProvider';
import { measure } from '@/theme/tokens';
import { PassageCard } from '../Passage';
import { Txt } from '../Txt';
import { Group, Press, Row, SectionLabel } from '../ui';
import { Few, Known, Names, Page, part, type Part } from './parts';
import { useLoaded, useWay } from './stops';

/** A find, and the verse it was met in. */
export interface Met {
  find: Find;
  from?: number;
}
function FindRow({ met: { find, from }, last }: { met: Met; last: boolean }) {
  const { go } = useWay();
  const { c } = useTheme();
  // at the largest sizes the name needs the room more than its photo does
  const { fontScale } = useWindowDimensions();
  return (
    <Row
      title={find.name}
      subtitle={find.what}
      left={fontScale > 2 ? undefined : <Image source={FIND_PHOTOS[find.id]!.small} accessible={false} style={[styles.small, { backgroundColor: c.fill }]} />}
      onPress={() => go({ at: 'find', id: find.id, from })}
      chevron
      last={last}
    />
  );
}
/** Under their own label, where there are any. */
export const findParts = (all: readonly Met[]): Part[] =>
  all.length ? [part('finds', <SectionLabel>Finds</SectionLabel>), part('find rows', <Few all={all} few={3} row={(met, last) => <FindRow key={met.find.id} met={met} last={last} />} />)] : [];

async function read(id: string) {
  const find = findById(id);
  if (!find) throw new Error(`no find is ${id}`);
  const places = await everyPlace();
  const [who, article] = await Promise.all([
    Promise.all(find.people.map((p) => byId(p))),
    find.read.article && helpsInstalled() ? theDictionary().article(find.read.article).catch(() => null) : null,
  ]);
  const named: Named[] = [...who, ...find.places.map((slug) => places.find((p) => p.slug === slug))].filter((x) => !!x);
  return { find, named, article };
}

export function FindPage({ id, from }: { id: string; from?: number }) {
  const { go } = useWay();
  const { got, failed } = useLoaded(id, () => read(id));
  const parts = useMemo((): Part[] | null => {
    if (!got) return null;
    const { find, named, article } = got;
    const { wiki } = find.read;
    return [
      part('photo', <Photo find={find} />),
      part('about', <View style={styles.words}><Txt>{find.about}</Txt><Txt>{find.means}</Txt></View>),
      part(
        'known',
        <Known
          rows={[
            ['When it’s from', find.when],
            ['Where it was found', find.found],
            ['Where it is now', find.now],
            ['How sure we are', find.doubt ?? null],
            ['Who and where', named.length ? <Names key="named" all={named.map((x) => ({ x, from: find.verses[0]![0] }))} /> : null],
          ]}
        />,
      ),
      part('verses', <SectionLabel>In the Bible</SectionLabel>),
      ...find.verses.map(([start, end]) => part(String(start), <View style={styles.verse}><PassageCard start={start} end={end} from={from} /></View>)),
      ...(article || wiki
        ? [
            part('read', <SectionLabel>Read more</SectionLabel>),
            part(
              'read rows',
              <Group>
                {article ? <Row title={article.title} subtitle={`In the ${DICTIONARY}`} onPress={() => go({ at: 'article', id: article.id })} chevron last={!wiki} /> : null}
                {wiki ? <Row title="On Wikipedia" subtitle="Opens in your browser" onPress={() => void Linking.openURL(wiki).catch(() => undefined)} chevron last /> : null}
              </Group>,
            ),
          ]
        : []),
    ];
  }, [got, from, go]);
  return <Page title={got?.find.name ?? ''} failed={failed} parts={parts} top={got ? <Txt style={{ paddingHorizontal: 24 }}>{got.find.what}</Txt> : undefined} credit={got ? FINDS_CREDIT : undefined} />;
}

/** As wide as the page, unless it's so tall that nothing else would fit beside it. */
function Photo({ find }: { find: Find }) {
  const { id, photo } = find;
  const { c } = useTheme();
  const { width, height } = useWindowDimensions();
  const [w, h] = photo.size;
  const page = Math.min(width, measure.page) - 28;
  const wide = (page * h) / w > height * 0.6 ? (height * 0.5 * w) / h : page;
  return (
    <View style={styles.photo}>
      <Image source={FIND_PHOTOS[id]!.photo} accessible accessibilityRole="image" accessibilityLabel={photo.shows} style={{ width: wide, height: (wide * h) / w, borderRadius: 20, backgroundColor: c.fill, alignSelf: 'center' }} />
      <View style={styles.under}>
        <Txt v="note" soft importantForAccessibility="no" accessibilityElementsHidden>{photo.shows}</Txt>
        <Press accessibilityRole="link" accessibilityHint="Opens its page at Wikimedia Commons" hitSlop={12} onPress={() => void Linking.openURL(photo.page).catch(() => undefined)} style={styles.by}>
          <Txt v="note" soft style={{ textDecorationLine: 'underline' }}>{photoLine(find)}</Txt>
        </Press>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  small: { width: 48, height: 48, borderRadius: 11 },
  photo: { marginHorizontal: 14, marginTop: 14 },
  under: { paddingHorizontal: 10, marginTop: 9, gap: 2 },
  by: { alignSelf: 'flex-start', minHeight: 26 },
  words: { paddingHorizontal: 24, marginTop: 16, marginBottom: 20, gap: 12 },
  verse: { marginHorizontal: 14, marginBottom: 10 },
});
