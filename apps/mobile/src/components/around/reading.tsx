/** The longer things to read: an essay, an article of the dictionary, and the introduction to a book. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { CREDIT as ARTICLE_CREDIT } from '@bible-cli/dictionary';
import { CREDIT, WORDING, type Intro } from '@bible-cli/study-notes';
import { theDictionary, theNotes } from '@/data/around';
import { passageName } from '@/lib/names';
import { Chip, Group, LinkText, Row, SectionLabel } from '../ui';
import { Known, Page, part, type Part } from './parts';
import { useLoaded, useWay, type Range } from './stops';
import { Marked, Paragraph } from './Words';

const nothing = () => Promise.reject(new Error('it isn’t here'));

/** What to know before you read a book, and then all there is about it. */
export function introParts(intro: Intro): Part[] {
  return [
    part(
      'known',
      <View style={{ paddingTop: 16 }}>
        <Known rows={[['Why it was written', <Marked words={intro.purpose} />], ['Who wrote it', <Marked words={intro.author} />], ['When', <Marked words={intro.date} />], ['Where things stood', <Marked words={intro.setting} />]]} />
      </View>,
    ),
    ...intro.blocks.map((b, i) => part(`block ${i}`, <Paragraph block={b} marks />)),
  ];
}

export function BookPage({ book }: { book: number }) {
  const { got, failed } = useLoaded(String(book), () => theNotes().intro(book));
  return <Page title={got?.title ?? ''} failed={failed} parts={got && introParts(got)} credit={`${CREDIT} ${WORDING}`} />;
}

function ReadMore({ more }: { more: readonly Range[] }) {
  const { see } = useWay();
  return (
    <View style={styles.more}>
      {more.map((p, i) => (
        <Chip key={i} label={passageName(p.start, p.end)} onPress={() => see(p)} />
      ))}
    </View>
  );
}

export function EssayPage({ id }: { id: string }) {
  const { see } = useWay();
  const { got, failed } = useLoaded(id, async () => (await theNotes().essay(id)) ?? nothing());
  return (
    <Page
      title={got?.title ?? ''}
      failed={failed}
      top={got ? <LinkText onPress={() => see(got)} style={{ marginLeft: 24 }}>{passageName(got.start, got.end)}</LinkText> : undefined}
      parts={
        got && [
          ...got.blocks.map((b, i) => part(`block ${i}`, <Paragraph block={b} marks />)),
          ...(got.more.length ? [part('more', <SectionLabel>Read more about it</SectionLabel>), part('more refs', <ReadMore more={got.more} />)] : []),
        ]
      }
      credit={`${CREDIT} ${WORDING}`}
    />
  );
}

export function ArticlePage({ id }: { id: string }) {
  const { go } = useWay();
  const { got, failed } = useLoaded(id, async () => {
    const book = theDictionary();
    const article = await book.article(id);
    return article ? { ...article, on: await book.sentOn(article) } : nothing();
  });
  return (
    <Page
      title={got?.title ?? ''}
      failed={failed}
      parts={
        got && [
          ...got.blocks.map((b, i) => part(`block ${i}`, <Paragraph block={b} />)),
          ...(got.on.length
            ? [part('on', <View style={{ marginTop: 20 }}><Group>{got.on.map((s, i) => <Row key={s.topic.id} title={s.topic.title} onPress={() => go({ at: 'article', id: s.topic.id })} chevron last={i === got.on.length - 1} />)}</Group></View>)]
            : []),
        ]
      }
      credit={ARTICLE_CREDIT}
    />
  );
}

const styles = StyleSheet.create({
  more: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 24 },
});
