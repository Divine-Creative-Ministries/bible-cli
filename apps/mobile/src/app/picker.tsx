import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BOOKS, byBookNum, lookupBook, type Book } from '@divine-creative-ministries/bible-core';
import { FanDial } from '@/components/brand';
import { openChapter } from '@/components/reader/travel';
import { Txt } from '@/components/Txt';
import { NavButtons } from '@/components/NavButtons';
import { BottomFade, Button, CloseButton, Press, RoundButton, Segmented, TextField, TopFade } from '@/components/ui';
import { useSettings } from '@/data/settings';
import { chaptersRead } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { chapterName } from '@/lib/names';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

const PAGE = 560;
const COLS = 7;
const GAP = 7;
/** how much of the chapters fades out at the bottom, over the fan, and half as much at the top */
const FADE = 28;

function choose(book: number, chapter: number) {
  haptic.pick();
  openChapter(book, chapter);
}

/** Where to read: the fan is the way around the Bible. The list is there for anyone who'd rather look a book up. */
export default function Picker() {
  return (
    <Field field="gold">
      <NavButtons />
      <OpenTo />
    </Field>
  );
}

function OpenTo() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [list, setList] = useState(false);
  const [read, setRead] = useState<Map<number, Set<number>>>(new Map());
  useEffect(() => {
    chaptersRead().then(setRead);
  }, []);
  const page = Math.min(width, PAGE);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top + 8 }}>
      <View style={[styles.header, { width: page }]}>
        <Txt v="title" heading numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1 }}>
          Open to
        </Txt>
        <RoundButton icon={list ? 'bible' : 'list'} label={list ? 'Show the fan of books' : 'Show books as a list'} onPress={() => setList(!list)} />
        <CloseButton />
      </View>
      {list ? <BookList page={page} read={read} /> : <Dial page={page} read={read} />}
    </View>
  );
}

function Dial({ page, read }: { page: number; read: Map<number, Set<number>> }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const position = useSettings((s) => s.position);
  const [book, setBook] = useState(position.book);
  // the chapters can arrive a frame late; the dial can't
  const settled = useDeferredValue(book);
  const info = byBookNum.get(book)!;
  const chapter = book === position.book ? position.chapter : 1;
  const wide = Math.min(page - 28, (height - insets.top) * 0.62);

  // the chapters get what's left above the fan, so a long book opens on the chapter you're in
  const list = useRef<ScrollViewInstance>(null);
  const [room, setRoom] = useState(0);
  const at = settled === position.book ? position.chapter : 1;
  useEffect(() => {
    const middle = (Math.ceil(at / COLS) - 0.5) * (cellSize(page).tall + GAP);
    list.current?.scrollTo({ y: room ? Math.max(0, middle - room / 2) : 0, animated: false });
  }, [settled, at, page, room]);

  const pick = useCallback((b: number) => setBook(b), []);
  const step = (by: number) => {
    const next = Math.min(66, Math.max(1, book + by));
    if (next === book) return;
    ((next > 39) !== (book > 39) ? haptic.testament : haptic.tick)();
    setBook(next);
  };

  return (
    <View style={styles.dial}>
      <NameStrip book={book} onBook={setBook} width={page - 40} />
      <View style={{ flex: 1, width: page }} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
        <ScrollView ref={list} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: FADE / 2, paddingBottom: FADE }}>
          <Chapters book={byBookNum.get(settled)!} page={page} current={settled === position.book ? position.chapter : 0} chosen={at} read={read.get(settled)} />
        </ScrollView>
        <TopFade height={FADE / 2} color={c.bg} />
        <BottomFade height={FADE} color={c.bg} solid={0} />
      </View>
      {/* down here so a thumb reaches it, and the book and its chapters stay in sight above */}
      <FanDial book={book} onBook={pick} width={wide} />
      <View style={[styles.under, { width: wide }]}>
        <Txt v="refSmall" maxFontSizeMultiplier={1.2} style={{ flex: 1 }} accessibilityElementsHidden importantForAccessibility="no">
          GENESIS
        </Txt>
        <RoundButton icon="left" label="Previous book" onPress={() => step(-1)} disabled={book === 1} />
        <Txt v="ref" maxFontSizeMultiplier={1.2} accessibilityLabel={`Book ${book} of 66`} style={{ minWidth: 68, textAlign: 'center' }}>
          {book} OF 66
        </Txt>
        <RoundButton icon="right" label="Next book" onPress={() => step(1)} disabled={book === 66} />
        <Txt v="refSmall" maxFontSizeMultiplier={1.2} style={{ flex: 1, textAlign: 'right' }} accessibilityElementsHidden importantForAccessibility="no">
          REVELATION
        </Txt>
      </View>
      <View style={{ width: page, paddingHorizontal: 18, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 14) + 4 }}>
        <Button title={`Open ${chapterName(info.bookNum, chapter)}`} onPress={() => choose(book, chapter)} />
      </View>
    </View>
  );
}

/** The book's name, as big as it will go. Drag it sideways to move one book at a time, with more room than on the fan. */
function NameStrip({ book, onBook, width }: { book: number; onBook: (b: number) => void; width: number }) {
  const from = useRef(book);
  const last = useRef(book);
  const drag = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-6, 6],
    onBegin: () => {
      from.current = book;
      last.current = book;
    },
    onUpdate: (e) => {
      const next = Math.min(66, Math.max(1, from.current + Math.round(e.translationX / 14)));
      if (next === last.current) return;
      ((next > 39) !== (last.current > 39) ? haptic.testament : haptic.tick)();
      last.current = next;
      onBook(next);
    },
  });
  return (
    <GestureDetector gesture={drag}>
      <View style={{ width, height: 74, justifyContent: 'center' }}>
        <Txt v="hero" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.4} maxFontSizeMultiplier={1} style={styles.name}>
          {byBookNum.get(book)?.name}
        </Txt>
      </View>
    </GestureDetector>
  );
}

function cellSize(page: number) {
  const cell = Math.floor((page - 36 - (COLS - 1) * GAP) / COLS);
  return { cell, tall: Math.min(58, Math.max(46, cell + 6)) };
}

/** Chapters you've read are darker. */
const Chapters = memo(function Chapters({ book, page, current, chosen, read }: { book: Book; page: number; current: number; chosen: number; read?: Set<number> }) {
  const { c } = useTheme();
  const { cell, tall } = cellSize(page);
  return (
    <View style={styles.grid}>
      {Array.from({ length: book.chapters }, (_, i) => i + 1).map((ch) => {
        const on = ch === chosen;
        const been = !!read?.has(ch);
        return (
          <Pressable
            key={ch}
            accessibilityRole="button"
            accessibilityLabel={`${chapterName(book.bookNum, ch)}${ch === current ? ', where you are' : ''}${been ? ', read' : ''}`}
            onPress={() => choose(book.bookNum, ch)}
            style={({ pressed }) => [styles.cell, { width: cell, height: tall, backgroundColor: on ? c.primary : been ? c.fillStrong : c.fill }, pressed && { opacity: 0.7 }]}
          >
            <Txt v="name" color={on ? c.onPrimary : c.text} maxFontSizeMultiplier={1.25} numberOfLines={1} adjustsFontSizeToFit>
              {ch}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
});

type Row = { kind: 'section'; title: string } | { kind: 'book'; book: Book };

function BookList({ page, read }: { page: number; read: Map<number, Set<number>> }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const position = useSettings((s) => s.position);
  const [open, setOpen] = useState<number | null>(position.book);
  const [q, setQ] = useState('');
  const [order, setOrder] = useState<'canon' | 'alpha'>('canon');

  const rows = useMemo<Row[]>(() => {
    const f = q.trim().toLowerCase();
    const match = (b: Book) => !f || b.name.toLowerCase().includes(f) || lookupBook(f)?.bookNum === b.bookNum;
    const books = BOOKS.filter(match);
    if (order === 'alpha') return [...books].sort((a, b) => a.name.localeCompare(b.name)).map((book) => ({ kind: 'book' as const, book }));
    const ot = books.filter((b) => b.testament === 'OT');
    const nt = books.filter((b) => b.testament === 'NT');
    return [
      ...(ot.length ? [{ kind: 'section' as const, title: 'Old Testament' }] : []),
      ...ot.map((book) => ({ kind: 'book' as const, book })),
      ...(nt.length ? [{ kind: 'section' as const, title: 'New Testament' }] : []),
      ...nt.map((book) => ({ kind: 'book' as const, book })),
    ];
  }, [q, order]);
  const initialIndex = rows.findIndex((r) => r.kind === 'book' && r.book.bookNum === position.book);

  return (
    <View style={{ flex: 1, width: page, alignSelf: 'center' }}>
      <View style={{ paddingHorizontal: 18, paddingTop: 6, gap: 10 }}>
        <TextField
          icon="search"
          value={q}
          onChangeText={(t) => {
            setQ(t);
            const b = lookupBook(t.trim());
            if (b) setOpen(b.bookNum);
          }}
          placeholder="Filter books"
          accessibilityLabel="Filter books"
          autoCorrect={false}
        />
        <Segmented
          options={[
            { value: 'canon', label: 'Traditional' },
            { value: 'alpha', label: 'Alphabetical' },
          ]}
          value={order}
          onChange={setOrder}
        />
      </View>
      <FlatList
        // one that's scrolled down goes blank when its books change place, until it's touched. A new one opens where you are
        key={q ? 'found' : order}
        data={rows}
        keyExtractor={(r) => (r.kind === 'section' ? r.title : String(r.book.bookNum))}
        initialScrollIndex={initialIndex > 3 && !q ? initialIndex - 1 : undefined}
        initialNumToRender={20}
        onScrollToIndexFailed={() => undefined}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, paddingTop: 6 }}
        renderItem={({ item }) => {
          if (item.kind === 'section')
            return (
              <Txt v="name" soft heading style={styles.section}>
                {item.title}
              </Txt>
            );
          const b = item.book;
          const expanded = open === b.bookNum;
          const here = b.bookNum === position.book;
          return (
            <View>
              <Press
                dip={1}
                accessibilityLabel={`${b.name}, ${b.chapters} chapter${b.chapters === 1 ? '' : 's'}`}
                accessibilityState={{ expanded, selected: here }}
                onPress={() => (b.chapters === 1 ? choose(b.bookNum, 1) : setOpen(expanded ? null : b.bookNum))}
                style={styles.bookRow}
              >
                <Txt v="h2" style={{ flex: 1 }}>
                  {b.name}
                </Txt>
                {here ? <View style={[styles.here, { backgroundColor: c.cursor }]} /> : null}
                <Txt v="ref" soft>
                  {b.chapters}
                </Txt>
              </Press>
              {expanded ? (
                <View style={{ paddingHorizontal: 18, paddingBottom: 14 }}>
                  <Chapters book={b} page={page} current={here ? position.chapter : 0} chosen={here ? position.chapter : 0} read={read.get(b.bookNum)} />
                </View>
              ) : null}
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 24, paddingRight: 16, paddingBottom: 10, alignSelf: 'center' },
  // on a tablet, so the fan isn't a foot away from the chapters
  dial: { flex: 1, maxHeight: 880, marginVertical: 'auto', alignItems: 'center' },
  under: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  name: { fontSize: 60, lineHeight: 70, letterSpacing: -1, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  cell: { borderRadius: radius.m, alignItems: 'center', justifyContent: 'center' },
  section: { marginTop: 18, marginBottom: 2, marginHorizontal: 24 },
  bookRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 24, minHeight: 54 },
  here: { width: 8, height: 22 },
});
