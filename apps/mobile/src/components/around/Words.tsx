/** The study notes' and the dictionary's own words. What they point to opens from where you're reading. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { pieces, type Block as NoteBlock, type Piece } from '@bible-cli/study-notes';
import type { Block as ArticleBlock } from '@bible-cli/dictionary';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { withScripts } from '../Passage';
import { Txt, type TxtProps } from '../Txt';
import { useWay, type Way } from './stops';

const opens = (p: Piece, { go, see }: Way): (() => void) | null => {
  switch (p.t) {
    case 'verse':
      return () => see(p);
    case 'note':
      return () => go({ at: 'verses', verses: { start: p.start, end: p.end } });
    case 'essay':
      return () => go({ at: 'essay', id: p.id });
    case 'book':
      return () => go({ at: 'book', book: p.book });
    default:
      return null;
  }
};

/** A paragraph of the study notes. The words it's about stand out, and the rest of its marks lead somewhere. */
export function Marked({ words, ...rest }: { words: string } & TxtProps) {
  const { c } = useTheme();
  const way = useWay();
  return (
    <Txt {...rest}>
      {pieces(words).map((p, i) => {
        const open = opens(p, way);
        if (open)
          return (
            <Text key={i} accessibilityRole="link" onPress={open} style={{ color: c.link, textDecorationLine: 'underline' }} suppressHighlighting>
              {p.s}
            </Text>
          );
        if (p.t === 'text') return <React.Fragment key={i}>{withScripts(p.s)}</React.Fragment>;
        return (
          <Text key={i} style={{ fontFamily: p.t === 'said' ? fonts.bodyBold : fonts.bodyItalic }}>
            {withScripts(p.s)}
          </Text>
        );
      })}
    </Txt>
  );
}

/** An item of a list, with its dot beside it. */
export function Point({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={styles.point}>
      <Txt accessibilityElementsHidden importantForAccessibility="no" color={c.text2}>
        •
      </Txt>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

const HEADINGS = { 1: { v: 'h2', top: 26 }, 2: { v: 'h3', top: 20 }, 3: { v: 'name', top: 16 } } as const;

/** One block of an essay, an introduction or an article. Only the study notes have marks in their words. */
export function Paragraph({ block: [how, words], marks }: { block: NoteBlock | ArticleBlock; marks?: boolean }) {
  const { c } = useTheme();
  const said = (more?: TxtProps) => (marks ? <Marked words={words} {...more} /> : <Txt {...more}>{withScripts(words)}</Txt>);
  if (typeof how === 'number') {
    const { v, top } = HEADINGS[how];
    return <View style={[styles.block, { marginTop: top }]}>{said({ v, heading: true })}</View>;
  }
  if (how === 'l')
    return (
      // some come with a number of their own
      <View style={[styles.block, { marginTop: 8 }]}>{/^\d+\./.test(words) ? said() : <Point>{said()}</Point>}</View>
    );
  if (how === 'q')
    return (
      <View style={[styles.block, { marginTop: 8 }]}>
        <View style={[styles.quoted, { borderLeftColor: c.line }]}>{said()}</View>
      </View>
    );
  if (how === 'r') {
    // a row of a table has no room for its columns, so the first of them is its name and the rest go under it
    const [first, ...rest] = words.split(' | ');
    return (
      <View style={[styles.block, styles.tableRow, { borderBottomColor: c.line }]}>
        <Txt v="name">{first}</Txt>
        {rest.length ? <Txt v="small" soft>{rest.filter(Boolean).join(' · ')}</Txt> : null}
      </View>
    );
  }
  return <View style={[styles.block, { marginTop: 12 }]}>{said()}</View>;
}

const styles = StyleSheet.create({
  block: { paddingHorizontal: 24 },
  point: { flexDirection: 'row', gap: 9 },
  quoted: { borderLeftWidth: 3, paddingLeft: 14 },
  tableRow: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth * 2 },
});
