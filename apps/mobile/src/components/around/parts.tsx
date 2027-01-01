/** What the pages of "Around this passage" are made of. */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, FlatList, Platform, ScrollView, type ScrollViewInstance, StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { lineOf, sureOfPlace, type Named, type Person } from '@bible-cli/facts';
import { lettersIn, VERSIONS, type Footnote, type Version } from '@bible-cli/footnotes';
import type { Essay, VerseNote } from '@bible-cli/study-notes';
import type { Here } from '@/data/around';
import { haptic } from '@/lib/haptics';
import { passageName } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, fonts } from '@/theme/tokens';
import { Txt } from '../Txt';
import { BackButton, Card, Chip, CloseButton, Empty, Group, pageWidth, Press, Row, useBottomPad } from '../ui';
import { useWay } from './stops';
import { Marked, Point } from './Words';

/** One thing on a page. A page is a list of them, so a long one is only drawn as far as you've read. */
export interface Part {
  key: string;
  el: React.ReactElement;
}
export const part = (key: string, el: React.ReactElement): Part => ({ key, el });

/** Scrolls something back into view when it starts above it. */
const Bring = createContext<(el: React.RefObject<ViewInstance | null>) => void>(() => {});
export const useBring = () => useContext(Bring);

/** `parts` is null until the page has been read. */
export function Page({ title, parts, top, credit, failed }: { title: string; parts: Part[] | null; /** stays at the head of the list */ top?: React.ReactElement; credit?: string; failed?: boolean }) {
  const { c } = useTheme();
  const { back } = useWay();
  const insets = useSafeAreaInsets();
  const paddingBottom = useBottomPad(48);
  const deeper = !!back;
  const list = useRef<FlatList<Part>>(null);
  const frame = useRef<ViewInstance>(null);
  const at = useRef(0);
  const bring = useCallback((el: React.RefObject<ViewInstance | null>) => {
    el.current?.measureInWindow((_x, y) => {
      frame.current?.measureInWindow((_left, top) => {
        if (y < top) list.current?.scrollToOffset({ offset: Math.max(at.current + y - top - 8, 0), animated: true });
      });
    });
  }, []);
  useEffect(() => {
    // the page it opened over is still there for a screen reader to be on, so it's told
    if (deeper && title) AccessibilityInfo.announceForAccessibility(title);
  }, [deeper, title]);
  return (
    <View style={{ flex: 1 }}>
      <View style={[styles.header, pageWidth, { paddingTop: Platform.OS === 'android' ? insets.top + 8 : 16, paddingLeft: back ? 10 : 24 }]}>
        {back ? <BackButton onPress={back} /> : null}
        <Txt v="h1" heading numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} style={{ flex: 1 }}>
          {title}
        </Txt>
        <CloseButton />
      </View>
      {failed ? (
        <Empty title="This couldn’t be opened" body="Close the app and open it again, and it should be here." />
      ) : !parts ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={c.text2} />
      ) : (
        <Bring.Provider value={bring}>
          <View ref={frame} collapsable={false} style={{ flex: 1 }}>
            <FlatList
              ref={list}
              data={parts}
              keyExtractor={(p) => p.key}
              renderItem={({ item }) => item.el}
              initialNumToRender={12}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              onScroll={(e) => {
                at.current = e.nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={32}
              contentContainerStyle={[pageWidth, { paddingBottom }]}
              ListHeaderComponent={top}
              ListFooterComponent={
                credit ? (
                  <Txt v="note" soft style={styles.credit}>
                    {credit}
                  </Txt>
                ) : undefined
              }
            />
          </View>
        </Bring.Provider>
      )}
    </View>
  );
}

/** One of a few to choose, in a row that can be wider than the page. The one that's chosen is never out of sight. */
export function Choices<K extends string | null>({ all, on, onPick }: { all: ReadonlyArray<{ key: K; name: string }>; on: K; onPick: (key: K) => void }) {
  const row = useRef<ScrollViewInstance>(null);
  const at = useRef(new Map<K, number>());
  useEffect(() => row.current?.scrollTo({ x: Math.max((at.current.get(on) ?? 0) - 40, 0), animated: true }), [on]);
  return (
    <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.choices}>
      {all.map(({ key, name }) => (
        <View key={key ?? ''} onLayout={(e) => at.current.set(key, e.nativeEvent.layout.x)}>
          <Chip
            label={name}
            on={key === on}
            onPress={() => {
              if (key !== on) haptic.pick();
              onPick(key);
            }}
          />
        </View>
      ))}
    </ScrollView>
  );
}

/** The first few of a list, and the rest when they're asked for. `under` is for what the ones on show need said about them. */
export function Few<T>({ all, few, row, under }: { all: readonly T[]; few: number; row: (one: T, last: boolean) => React.ReactElement; under?: (shown: readonly T[]) => React.ReactNode }) {
  const [every, setEvery] = useState(false);
  // a button for one more would take the room the one needs
  const shown = every || all.length <= few + 1 ? all : all.slice(0, few);
  const more = shown.length < all.length;
  return (
    <>
      <Group>
        {shown.map((one, i) => row(one, !more && i === shown.length - 1))}
        {more ? <Row title={`Show all ${all.length}`} onPress={() => setEvery(true)} right={<Txt v="refSmall" soft maxFontSizeMultiplier={cap.chrome}>{`+${all.length - shown.length}`}</Txt>} label={`Show all ${all.length}`} last /> : null}
      </Group>
      {under?.(shown)}
    </>
  );
}

const upper = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** Who somebody was, or what a place was, and that nobody is sure where. */
export function saysOf(x: Named, all: readonly Person[]): string | undefined {
  const line = lineOf(x, all);
  if (x.what === 'person') return line ?? undefined;
  const sure = sureOfPlace(x);
  return `${upper(line!)}${sure > 1 ? '' : sure ? '. Nobody is sure where' : '. Nobody knows where'}`;
}
/** "4:5", in a book you know you're in. */
export const short = (verse: number) => `${Math.floor(verse / 1000) % 1000}:${verse % 1000}`;

export function NamedRow({ here: { it, verses }, all, last }: { here: Here<Named>; all: readonly Person[]; last: boolean }) {
  const { go } = useWay();
  const says = saysOf(it, all);
  const first = verses[0]!;
  // with very large text the words need the whole width, so the verse goes in front of them
  const big = useWindowDimensions().fontScale >= 1.6;
  return (
    <Row
      title={it.name}
      subtitle={big ? [short(first), says].filter(Boolean).join(' · ') : says}
      right={
        big ? undefined : (
          <Txt v="refSmall" soft maxFontSizeMultiplier={cap.chrome}>
            {short(first)}
          </Txt>
        )
      }
      label={`${it.name}. ${says ? `${says}. ` : ''}${passageName(first)}`}
      onPress={() => go({ at: 'named', id: it.id, from: first })}
      chevron
      last={last}
    />
  );
}

export function EssayRow({ essay, last }: { essay: Essay; last: boolean }) {
  const { go } = useWay();
  return <Row title={essay.title} subtitle={`A short essay at ${passageName(essay.start, essay.end)}`} onPress={() => go({ at: 'essay', id: essay.id })} chevron last={last} />;
}

/** What the study notes say about a verse or a passage. */
export function NoteCard({ note }: { note: VerseNote }) {
  const { see } = useWay();
  const { c } = useTheme();
  return (
    <Card style={{ marginHorizontal: 14, marginBottom: 10 }}>
      <Press accessibilityRole="link" accessibilityLabel={passageName(note.start, note.end)} accessibilityHint="Shows what it says" hitSlop={12} onPress={() => see(note)} style={{ alignSelf: 'flex-start' }}>
        <Txt v="ref" color={c.link} style={{ textDecorationLine: 'underline' }}>
          {note.on}
        </Txt>
      </Press>
      <View style={{ marginTop: 8, gap: 9 }}>
        {note.points.map((words, i) =>
          note.points.length > 1 ? (
            <Point key={i}>
              <Marked words={words} />
            </Point>
          ) : (
            <Marked key={i} words={words} />
          ),
        )}
      </View>
    </Card>
  );
}

/** One of the translators' own notes: the words it's on, and what it says about them. */
function FootnoteRow({ note: { version, verse, on, words }, open, which, last }: { note: Footnote; open: Version; which: boolean; last: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[styles.footnote, { borderBottomColor: c.line, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth * 2 }]}>
      {which || on ? (
        <Txt v="small" soft>
          {which ? <Txt v="ref" soft>{`${short(verse)}${on ? '  ' : ''}`}</Txt> : null}
          <Txt v="small" soft style={{ fontFamily: fonts.scripture }}>
            {on}
          </Txt>
        </Txt>
      ) : null}
      <Marked words={words} />
      {version === open ? null : (
        <Txt v="note" soft>
          {`From the ${VERSIONS[version]}`}
        </Txt>
      )}
    </View>
  );
}

/** What the translators of the version that's open put under their page, with what its letters stand for. */
export function Footnotes({ all, open, few, verse }: { all: readonly Footnote[]; open: Version; few: number; /** the one the page is about, so its number needn't be said again */ verse?: number }) {
  return (
    <Few
      all={all}
      few={few}
      row={(note, last) => <FootnoteRow key={`${note.version} ${note.verse} ${all.indexOf(note)}`} note={note} open={open} which={note.verse !== verse} last={last} />}
      under={(shown) => {
        const letters = lettersIn(shown).join(' ');
        return letters ? (
          <Txt v="note" soft style={styles.letters}>
            {letters}
          </Txt>
        ) : null;
      }}
    />
  );
}

/** A name to touch. Somebody no verse names has no page, so theirs is only words. */
export function Name({ name, maybe, after, onPress }: { name: string; maybe?: boolean; /** their age */ after?: string; onPress?: () => void }) {
  const { c } = useTheme();
  const words = (
    <Txt v="name" maxFontSizeMultiplier={cap.tile} style={{ fontSize: 16, lineHeight: 21 }}>
      {maybe ? <Txt v="note" soft maxFontSizeMultiplier={cap.tile}>{'perhaps '}</Txt> : null}
      {name}
      {after ? <Txt v="ref" soft maxFontSizeMultiplier={cap.tile}>{`  ${after}`}</Txt> : null}
    </Txt>
  );
  const says = `${maybe ? 'perhaps ' : ''}${name}${after ? `, ${after}` : ''}`;
  return onPress ? (
    <Press accessibilityLabel={says} hitSlop={{ top: 4, bottom: 4 }} onPress={onPress} style={[styles.name, { backgroundColor: c.fill }]}>
      {words}
    </Press>
  ) : (
    <View accessible accessibilityLabel={says} style={[styles.name, { paddingHorizontal: 4 }]}>
      {words}
    </View>
  );
}

/** Several, each a way to their own page, or to wherever `onPick` leads. */
export function Names({ all, onPick }: { all: ReadonlyArray<{ x: Named; from: number; maybe?: boolean }>; onPick?: (x: Named) => void }) {
  const { go } = useWay();
  return (
    <View style={styles.names}>
      {all.map(({ x, from, maybe }) => (
        <Name key={x.id} name={x.name} maybe={maybe} onPress={() => (onPick ? onPick(x) : go({ at: 'named', id: x.id, from }))} />
      ))}
    </View>
  );
}

/** Things to know, each under its name. */
export function Known({ rows }: { rows: ReadonlyArray<readonly [name: string, value: React.ReactNode]> }) {
  const has = rows.filter(([, value]) => value);
  if (!has.length) return null;
  return (
    <Card style={{ marginHorizontal: 14, gap: 14 }}>
      {has.map(([name, value]) => (
        <View key={name} style={{ gap: 2 }}>
          <Txt v="note" soft>
            {name}
          </Txt>
          {typeof value === 'string' ? <Txt>{value}</Txt> : value}
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 14, paddingBottom: 8, minHeight: 60 },
  credit: { paddingHorizontal: 26, marginTop: 28 },
  choices: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingVertical: 12 },
  footnote: { marginHorizontal: 18, paddingVertical: 13, gap: 4 },
  letters: { paddingHorizontal: 26, marginTop: 10 },
  names: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 5 },
  name: { minHeight: 38, borderRadius: 19, paddingHorizontal: 14, justifyContent: 'center' },
});
