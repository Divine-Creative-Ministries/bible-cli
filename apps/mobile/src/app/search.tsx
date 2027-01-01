/**
 * One search bar for everything: a reference goes straight there, what you half
 * remember finds the verse, and a word shows every place that has it. A link can
 * bring what to search for.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { SearchedName } from '@/components/around/SearchedName';
import { BookFan } from '@/components/BookFan';
import { NavButtons } from '@/components/NavButtons';
import { openAt } from '@/components/reader/travel';
import { Txt } from '@/components/Txt';
import { BehindRow, useLookUp } from '@/components/word/Behind';
import { Button, Chip, Empty, LinkText, pageWidth, Press, RoundButton, TextField } from '@/components/ui';
import { asReference, search, searchByBook, searchWords, type SearchHit, type SearchResult } from '@/data/bible';
import { find, readyToFind, type Match } from '@/data/find';
import { useSettings } from '@/data/settings';
import { chapterBook, passageName } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, TOUCH, type } from '@/theme/tokens';

type Range = 'all' | 'ot' | 'nt';
const inRange = (range: Range, book: number) => range === 'all' || (range === 'ot') === book <= 39;
const scopeOf = (range: Range, book: number | null) =>
  book ? { start: book * 1e6, end: book * 1e6 + 999_999 } : range === 'ot' ? { start: 1_000_000, end: 39_999_999 } : range === 'nt' ? { start: 40_000_000, end: 66_999_999 } : undefined;

/** With this many verses or fewer, there's nothing to explore: they're among the closest matches. */
const FEW = 3;
/** How many closest matches come before every verse with the words. */
const FIRST = 3;
const EXAMPLES = ['the man who climbed a tree to see Jesus', 'don’t worry about tomorrow'];

interface Results extends SearchResult {
  /** the search these belong to */
  of: string;
  term: string;
  /** verses with the words, for each book of the whole Bible */
  byBook: number[] | null;
  near: Match[];
  ms: number;
}
const NOTHING: SearchResult = { hits: [], total: 0, phrase: 0 };

export default function SearchScreen() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const translation = useSettings((s) => s.translation);
  const position = useSettings((s) => s.position);
  // a card in a chat can lead here, with what it was about
  const asked = useLocalSearchParams<{ q?: string }>().q ?? '';
  const [q, setQ] = useState(asked);
  const [range, setRange] = useState<Range>('all');
  const [book, setBook] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const [res, setRes] = useState<Results | null>(null);
  const latest = useRef(res);
  const ref = useMemo(() => (q.trim().length > 1 ? asReference(q) : null), [q]);

  // one word has Hebrew and Greek behind it
  const looked = useLookUp(ref ? '' : q, translation);

  useEffect(() => void readyToFind().catch(() => undefined), []);
  // and it can do that while this is open already
  useEffect(() => {
    if (asked) setQ(asked);
  }, [asked]);
  useEffect(() => {
    latest.current = res;
  }, [res]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return setRes(null);
    const of = `${translation} ${term}`;
    // only the part of the Bible changed: the rest is still right, and there's no typing to wait for
    const had = latest.current?.of === of ? latest.current : null;
    let live = true;
    const look = async () => {
      const t0 = Date.now();
      const scope = scopeOf(range, book);
      // each part shows even if another can't
      const [words, byBook] = await Promise.all([search(translation, term, { scope, limit: 150 }).catch(() => NOTHING), had ? had.byBook : searchByBook(translation, term).catch(() => null)]);
      const explore = sum(byBook) > FEW;
      const near = had && explore ? had.near : asReference(term) ? [] : await find(translation, q, { scope: explore ? undefined : scope }).catch(() => []);
      if (live) setRes({ of, term, ...words, byBook, near, ms: had && explore ? had.ms : Date.now() - t0 });
    };
    const t = setTimeout(look, had ? 0 : 70);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, range, book, translation]);
  useEffect(() => setMore(false), [res?.term]);

  const change = (text: string) => {
    setQ(text);
    // a new search starts with the whole Bible
    if (!text) {
      setRange('all');
      setBook(null);
    }
  };
  // choosing where to look is done with typing, and the keyboard covers the list
  const go = (r: Range) => {
    Keyboard.dismiss();
    setRange(r);
    setBook(null);
  };
  /** The wheel, on any book. Sliding out of the Testament you'd chosen leaves it, or that book would seem empty. */
  const turnTo = (b: number | null) => {
    Keyboard.dismiss();
    if (b && !inRange(range, b)) setRange('all');
    setBook(b);
  };

  const lit = c.link === c.gold ? { color: c.gold } : { backgroundColor: c.highlight.amber };
  // the same matching the word search does: whole words, and the start of the last one
  const words = searchWords(res?.term ?? '');
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]"));
  const phraseRe = escaped.length > 1 ? new RegExp(`(\\b${escaped.join('[^\\p{L}\\p{N}]+')})`, 'giu') : null;
  const wordRe = escaped.length ? new RegExp(`(${escaped.map((w, i) => (i === escaped.length - 1 ? `\\b${w}` : `\\b${w}\\b`)).join('|')})`, 'giu') : null;
  const mark = (text: string, side: boolean) => {
    const re = side && phraseRe ? phraseRe : wordRe;
    if (!re) return text;
    return text.split(re).map((part, i) =>
      i % 2 === 1 ? (
        <Text key={i} style={lit}>
          {part}
        </Text>
      ) : (
        part
      ),
    );
  };
  const markSaid = ({ text, said }: Match) => {
    const out: React.ReactNode[] = [];
    let at = 0;
    for (const [from, to] of said) {
      out.push(
        text.slice(at, from),
        <Text key={from} style={lit}>
          {text.slice(from, to)}
        </Text>,
      );
      at = to;
    }
    return [...out, text.slice(at)];
  };

  const everywhere = sum(res?.byBook);
  const explore = everywhere > FEW;
  // only the books this part of the Bible has; the book you're on doesn't change it, so you can slide on to the next
  const values = useMemo(() => res?.byBook?.map((n, i) => (inRange(range, i + 1) ? n : 0)) ?? null, [res?.byBook, range]);
  // known before the list has been searched again, so moving on never shows the last book's verses here
  const none = explore && !!values && !(book ? values[book - 1] : sum(values));
  // with both kinds on the page, each gets a heading
  const sorted = explore && !!res && words.length > 1 && res.phrase > 0;
  const heading = (i: number) => {
    if (!sorted) return null;
    const apart = res.total - res.phrase;
    if (i === 0) return `Exact phrase · ${res.phrase.toLocaleString()}`;
    return i === res.phrase && apart ? `All the words, apart · ${apart.toLocaleString()}` : null;
  };

  const near = !res ? [] : explore && !more ? res.near.slice(0, FIRST) : res.near;
  const likely = near.filter((m) => m.likely);
  const others = near.filter((m) => !m.likely);
  const closest = (item: Match) => (
    <Press key={item.verse_id} dip={1} onPress={() => openAt(item.verse_id)} style={[styles.hit, { borderBottomColor: c.line }]}>
      <View style={styles.where}>
        <Txt v="ref" color={c.link}>
          {passageName(item.verse_id)}
        </Txt>
        {item.title ? (
          <Txt v="note" soft style={{ flexShrink: 1 }}>
            {item.title}
          </Txt>
        ) : null}
      </View>
      <Text style={[type.quote, { color: c.text, marginTop: 6 }]}>{markSaid(item)}</Text>
    </Press>
  );
  // one word is for looking around with, so the wheel comes first; more than that, and there's a verse in mind
  const oneWord = words.length === 1;
  const closestMatches = near.length ? (
    <View style={explore ? { marginBottom: 24 } : null}>
      <Txt v="name" heading style={styles.kind} accessibilityLiveRegion="polite">
        {likely.length === 1 ? 'Closest match' : 'Closest matches'}
      </Txt>
      {likely.map(closest)}
      {others.length ? (
        <Txt v="name" heading soft style={[styles.kind, { marginTop: 22 }]}>
          Could also be
        </Txt>
      ) : null}
      {others.map(closest)}
      {explore && res && res.near.length > FIRST ? (
        <LinkText style={styles.more} onPress={() => setMore(!more)}>
          {more ? 'Show fewer' : 'Show more like these'}
        </LinkText>
      ) : null}
    </View>
  ) : null;
  const chosen = book ?? position.book;
  const chips = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
      <Chip label="All" on={range === 'all' && !book} onPress={() => go('all')} />
      <Chip label={byBookNum.get(chosen)?.name ?? ''} on={!!book} onPress={() => turnTo(chosen)} />
      <Chip label="Old Testament" on={range === 'ot' && !book} onPress={() => go('ot')} />
      <Chip label="New Testament" on={range === 'nt' && !book} onPress={() => go('nt')} />
    </ScrollView>
  );
  const said = (n: number) => `${n.toLocaleString()} verse${n === 1 ? '' : 's'}`;

  return (
    <View style={{ flex: 1, backgroundColor: c.raised, paddingTop: Platform.OS === 'android' ? insets.top + 6 : 14 }}>
      <NavButtons sheet />
      <View style={[styles.bar, pageWidth]}>
        <TextField
          autoFocus={!asked}
          icon="search"
          value={q}
          onChangeText={change}
          placeholder="Search the Bible"
          accessibilityLabel={`Search the ${translation}. Type what you remember, a word, or a reference`}
          returnKeyType="search"
          autoCorrect={false}
          box={{ flex: 1, paddingRight: 4 }}
          style={{ fontFamily: fonts.display, fontSize: 19 }}
          right={q ? <RoundButton icon="close" label="Clear search" onPress={() => change('')} /> : <RoundButton icon="scan" label="Find a page with the camera" onPress={() => router.push('/scan')} />}
        />
        <Press accessibilityLabel="Cancel" onPress={() => router.back()} style={styles.cancel}>
          <Txt v="label" maxFontSizeMultiplier={1.2}>
            Cancel
          </Txt>
        </Press>
      </View>
      <FlatList<SearchHit>
        data={explore && !none ? (res?.hits ?? []) : []}
        keyExtractor={(h) => String(h.verse_id)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 32 }]}
        ListHeaderComponent={
          <>
            {ref?.wrong ? <Txt soft style={{ marginHorizontal: 18, marginBottom: 10 }}>{ref.wrong}</Txt> : null}
            {ref ? (
              <Button
                icon="bible"
                title={`Go to ${chapterBook(ref.book)} ${ref.chapter}${ref.verse && !ref.wrong ? `:${ref.verse}` : ''}`}
                onPress={() => openAt(ref.book * 1e6 + ref.chapter * 1e3 + (ref.wrong ? 0 : (ref.verse ?? 0)))}
                style={{ marginHorizontal: 18, marginBottom: 12 }}
              />
            ) : null}
            <SearchedName q={q} />
            {res && !explore && !ref ? chips : null}
            {!ref && q.trim().length > 1 ? <BehindRow word={q.trim()} translation={translation} found={looked} /> : null}
            {explore && !oneWord ? closestMatches : null}
            {explore && res && values ? (
              <>
                <BookFan values={values} noun={['verse', 'verses']} spoken={`${res.term} is in`} book={book} onBook={turnTo} />
                {chips}
              </>
            ) : null}
            {/* they're from the whole Bible, so under the wheel they step aside once it's on a part of it */}
            {!explore || (oneWord && !book && range === 'all') ? closestMatches : null}
            {none && res && values ? (
              <NotHere
                said={`No verse there has “${res.term}” in the ${translation}.`}
                where={book ? (byBookNum.get(book)?.name ?? '') : range === 'ot' ? 'the Old Testament' : 'the New Testament'}
                values={values}
                book={book}
                onBook={turnTo}
                onAll={() => go('all')}
              />
            ) : explore && res ? (
              <Txt v="note" soft style={{ paddingHorizontal: 24, paddingBottom: 2 }} accessibilityLiveRegion="polite">
                {res.total > res.hits.length ? `The first ${res.hits.length} of ${said(res.total)}` : said(res.total)}
                {` · found offline in ${res.ms} ms`}
              </Txt>
            ) : null}
          </>
        }
        renderItem={({ item, index }) => {
          const title = heading(index);
          return (
            <>
              {title ? (
                <Txt v="name" heading style={[styles.kind, index ? { marginTop: 22 } : null]}>
                  {title}
                </Txt>
              ) : null}
              <Press dip={1} onPress={() => openAt(item.verse_id)} style={[styles.hit, { borderBottomColor: c.line }]}>
                <Txt v="ref" color={c.link}>
                  {passageName(item.verse_id)}
                </Txt>
                <Text style={[type.quote, { color: c.text, marginTop: 6 }]}>{mark(item.text, sorted && index < res.phrase)}</Text>
              </Press>
            </>
          );
        }}
        ListFooterComponent={
          res && !explore && near.length ? (
            <Txt v="note" soft style={{ paddingHorizontal: 24, paddingTop: 14 }}>
              {`Found offline in ${res.ms} ms`}
            </Txt>
          ) : undefined
        }
        ListEmptyComponent={
          res && !ref && !near.length && !explore && !looked?.written.length ? (
            <Empty compact title="Nothing close" body="Try saying it another way, or search the whole Bible." />
          ) : !res && q.trim().length < 2 ? (
            <Empty
              compact
              title="Say it how you remember it"
              body="Half a quote is enough, or what happens in it. John 3:16 goes straight there."
              action={
                <View style={{ alignItems: 'center' }}>
                  <Button small variant="secondary" title="Look up a Hebrew or Greek word" onPress={() => router.push('/lexicon')} style={{ marginBottom: 8 }} />
                  <Button small variant="secondary" title="Browse times, people and places" onPress={() => router.push({ pathname: '/around', params: { browse: 'all' } })} style={{ marginBottom: 6 }} />
                  {EXAMPLES.map((e) => (
                    <Press key={e} accessibilityLabel={`Try: ${e}`} onPress={() => setQ(e)} style={styles.example}>
                      <Txt v="small" color={c.link} style={{ textAlign: 'center' }}>
                        “{e}”
                      </Txt>
                    </Press>
                  ))}
                </View>
              }
            />
          ) : undefined
        }
      />
    </View>
  );
}

/** The wheel is on a book without any. The closest ones that have some are a tap away. */
function NotHere({ where, said, values, book, onBook, onAll }: { where: string; said: string; values: readonly number[]; book: number | null; onBook: (book: number) => void; onAll: () => void }) {
  const has = book ? values.flatMap((n, i) => (n ? [i + 1] : [])) : [];
  const near = [has.filter((b) => b < book!).at(-1), has.find((b) => b > book!)].filter((b) => b !== undefined);
  return (
    <View style={styles.none}>
      <Txt v="name" heading accessibilityLiveRegion="polite">
        {`Not in ${where}`}
      </Txt>
      <Txt v="small" soft>
        {said}
      </Txt>
      <View style={styles.near}>
        {near.map((b) => (
          <Chip key={b} label={byBookNum.get(b)?.name ?? ''} count={values[b - 1]} onPress={() => onBook(b)} />
        ))}
        {near.length ? null : <Chip label="Search the whole Bible" onPress={onAll} />}
      </View>
    </View>
  );
}

const sum = (values: readonly number[] | null | undefined) => values?.reduce((a, b) => a + b, 0) ?? 0;

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 18, paddingRight: 8, paddingBottom: 12 },
  cancel: { minHeight: 44, minWidth: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 18, paddingVertical: 14 },
  kind: { marginHorizontal: 24, marginTop: 12 },
  none: { marginHorizontal: 24, marginTop: 6, gap: 3 },
  near: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  hit: { marginHorizontal: 24, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth * 2 },
  where: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10, rowGap: 2 },
  more: { marginHorizontal: 24, marginTop: 10, minHeight: TOUCH },
  example: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: 12 },
});
