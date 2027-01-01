/** Everywhere else in Scripture these verses lead, as threads of light over the fan, then the passages themselves. */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { splitVerseId } from '@divine-creative-ministries/bible-core';
import { NavButtons } from '@/components/NavButtons';
import { PassageCard } from '@/components/Passage';
import { openAt } from '@/components/reader/travel';
import { Threads } from '@/components/Threads';
import { Txt } from '@/components/Txt';
import { Button, Empty, ModalHeader, pageWidth, RoundButton, Segmented, useBottomPad } from '@/components/ui';
import { crossRefs, loadChapter, verseTexts, type CrossRef } from '@/data/bible';
import { downloadPack, PACKS, packStates } from '@/data/packs';
import { useSettings } from '@/data/settings';
import { haptic } from '@/lib/haptics';
import { chapterName, passageName } from '@/lib/names';
import { selectionLabel } from '@/lib/share';
import { useStore } from '@/lib/store';
import { threadTo, type Thread } from '@/lib/threads';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { measure, radius, type } from '@/theme/tokens';

/** A few screens of the strongest links before the long tail. */
const FIRST = 12;
/** More threads than this and they stop being threads. */
const MOST = 240;

/** Where threads start: the verses you came with, or a passage you followed one to. */
type Stop = number[] | { start: number; end: number };
const startOf = (s: Stop) => (Array.isArray(s) ? s[0]! : s.start);
const nameOf = (s: Stop) => (Array.isArray(s) ? selectionLabel(s) : passageName(s.start, s.end));
/** A passage can run on into the next chapter, so which verses it has comes from the text itself. */
const versesOf = async (s: Stop) => (Array.isArray(s) ? s : [...new Set([s.start, ...(await verseTexts('BSB', s.start, s.end)).map((v) => v.verse_id)])]);

export default function CrossReferences() {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(48);
  const { v } = useLocalSearchParams<{ v: string }>();
  const asked = useMemo(() => v.split(',').map(Number), [v]);
  const pack = useStore(packStates, (s) => s.xref);
  /** the passages you followed threads to, one after another */
  const [followed, setFollowed] = useState<Stop[]>([]);
  const stop = followed.at(-1) ?? asked;
  const [whole, setWhole] = useState(false);
  const [found, setFound] = useState<{ place: string; refs: CrossRef[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);

  const first = startOf(stop);
  const label = nameOf(stop);
  const { bookNum, chapter } = splitVerseId(first);
  const place = whole ? chapterName(bookNum, chapter) : label;
  useEffect(() => {
    if (pack.status !== 'installed') return;
    let live = true;
    const from = whole ? loadChapter('BSB', bookNum, chapter).then((ch) => ch.verses.map((x) => x.verse_id)) : versesOf(stop);
    from
      .then(crossRefs)
      .then((refs) => live && setFound({ place, refs }))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [stop, whole, place, bookNum, chapter, pack.status]);

  const refs = found?.refs;
  const shown = refs ? (all ? refs : refs.slice(0, FIRST)) : [];
  const go = (next: Stop[]) => {
    setFollowed(next);
    setWhole(false);
    setAll(false);
  };
  const back = followed.at(-2) ?? asked;
  return (
    <View style={{ flex: 1, backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader title={label} />
      {pack.status !== 'installed' ? (
        <GetPack />
      ) : failed ? (
        <Empty title="Couldn’t open the cross-references" body="Close this and try again." />
      ) : !found || !refs ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={c.text2} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(r) => `${found.place} ${r.start}`}
          contentContainerStyle={[pageWidth, { paddingBottom, gap: 10 }]}
          ListHeaderComponent={
            <View style={{ paddingTop: 6, gap: 12 }}>
              {followed.length ? (
                <Button small variant="secondary" icon="return" title={`Back to ${nameOf(back)}`} onPress={() => go(followed.slice(0, -1))} style={{ alignSelf: 'flex-start', marginLeft: 20 }} />
              ) : null}
              <Segmented
                options={[
                  { value: 'verses', label },
                  { value: 'chapter', label: `All of ${chapterName(bookNum, chapter)}` },
                ]}
                value={whole ? 'chapter' : 'verses'}
                onChange={(to) => {
                  setWhole(to === 'chapter');
                  setAll(false);
                }}
                style={{ marginHorizontal: 14 }}
              />
              <Field field="night">
                <Panel key={found.place} from={first} place={place} refs={refs} onFollow={(r) => go([...followed, { start: r.start, end: r.end }])} />
              </Field>
              {refs.length ? (
                <Txt v="note" soft style={{ paddingHorizontal: 24, paddingBottom: 2 }}>
                  Strongest first, by votes at OpenBible.info (CC BY)
                </Txt>
              ) : null}
            </View>
          }
          renderItem={({ item }) => (
            <View style={{ paddingHorizontal: 14 }}>
              <PassageCard start={item.start} end={item.end} from={first} />
            </View>
          )}
          ListFooterComponent={
            refs.length > shown.length ? <Button variant="secondary" title={`Show all ${refs.length.toLocaleString()}`} onPress={() => setAll(true)} style={{ alignSelf: 'center', marginTop: 8 }} /> : undefined
          }
        />
      )}
    </View>
  );
}

function Panel({ from, place, refs, onFollow }: { from: number; place: string; refs: CrossRef[]; onFollow: (r: CrossRef) => void }) {
  const { c } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const [on, setOn] = useState<number | null>(null);
  const threads = useMemo(() => refs.slice(0, MOST).map((r) => threadTo(from, r)), [refs, from]);
  const books = useMemo(() => new Set(refs.map((r) => Math.floor(r.start / 1e6))).size, [refs]);
  const picked = on === null ? undefined : threads[on];
  const step = (by: number) => {
    haptic.tick();
    setOn(((on ?? 0) + by + threads.length) % threads.length);
  };
  const count = `${refs.length.toLocaleString()} ${refs.length === 1 ? 'cross-reference' : 'cross-references'}`;
  const spread = `in ${books} ${books === 1 ? 'book' : 'books'}`;
  return (
    <View style={[styles.panel, { backgroundColor: c.bg }]}>
      <Threads
        threads={threads}
        book={Math.floor(from / 1e6)}
        width={Math.min(measure.page, width) - 28 - 16}
        on={on}
        onPick={setOn}
        label={refs.length ? `${place} has ${count} ${spread}` : `${place} has no cross-references`}
        value={picked && `${passageName(picked.start, picked.end)}, ${on! + 1} of ${threads.length}`}
      />
      {/* tall enough for a verse, so the list below holds still while you slide */}
      <View style={[styles.words, { minHeight: 218 * Math.min(1.5, Math.max(1, fontScale)) }]}>
        {picked ? (
          <Picked thread={picked} at={on!} of={threads.length} from={from} onStep={step} onFollow={() => onFollow(picked)} />
        ) : (
          <View style={{ alignItems: 'center' }} accessibilityElementsHidden={!refs.length}>
            <Txt v="display">{refs.length.toLocaleString()}</Txt>
            <Txt v="small" soft style={{ textAlign: 'center' }}>
              {refs.length ? `${count.replace(/^\S+ /, '')} ${spread}` : `cross-references from ${place}`}
            </Txt>
            <Txt v="small" style={{ textAlign: 'center', marginTop: 12 }}>
              {refs.length ? 'Tap a thread, or slide across them.' : 'Not every verse has one. Try the whole chapter.'}
            </Txt>
            {refs.length > MOST ? (
              <Txt v="note" soft style={{ textAlign: 'center', marginTop: 4 }}>
                The {MOST} strongest are drawn.
              </Txt>
            ) : null}
          </View>
        )}
      </View>
    </View>
  );
}

function Picked({ thread, at, of, from, onStep, onFollow }: { thread: Thread; at: number; of: number; from: number; onStep: (by: number) => void; onFollow: () => void }) {
  const { c } = useTheme();
  const translation = useSettings((s) => s.translation);
  // large text gives the passage's name a line of its own
  const roomy = useWindowDimensions().fontScale > 1.3;
  const { start, end } = thread;
  const [words, setWords] = useState<{ start: number; text: string } | null>(null);
  useEffect(() => {
    let live = true;
    void verseTexts(translation, start, Math.min(end, start + 5)).then((rows) => live && setWords({ start, text: rows.map((r) => r.text).join(' ') }));
    return () => {
      live = false;
    };
  }, [start, end, translation]);
  const ref = passageName(start, end);
  return (
    <View style={{ flex: 1 }}>
      <View style={roomy ? { marginBottom: 6 } : styles.top}>
        <Txt v="h2" numberOfLines={roomy ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.7} style={roomy ? undefined : { flex: 1 }} accessibilityLiveRegion="polite">
          {ref}
        </Txt>
        <View style={styles.top}>
          <Txt v="refSmall" soft style={roomy ? { flex: 1 } : undefined} accessibilityLabel={`${at + 1} of ${of}`}>
            {at + 1} / {of}
          </Txt>
          <View style={{ flexDirection: 'row', marginRight: -4 }}>
            <RoundButton icon="left" label="Previous thread" onPress={() => onStep(-1)} />
            <RoundButton icon="right" label="Next thread" onPress={() => onStep(1)} />
          </View>
        </View>
      </View>
      <Text style={[type.quote, { color: c.text, flex: 1 }]} numberOfLines={4}>
        {words?.start === start ? words.text : ''}
      </Text>
      <View style={styles.actions}>
        <Button small variant="gold" icon="refs" title="Follow" label={`Follow the thread to ${ref} and see where it leads next`} onPress={onFollow} />
        <Button small variant="secondary" icon="bible" title="Read it" label={`Read ${ref}`} onPress={() => openAt(start, { end, from })} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { marginHorizontal: 14, borderRadius: radius.sheet, paddingTop: 16, paddingBottom: 18, alignItems: 'center', overflow: 'hidden' },
  words: { alignSelf: 'stretch', paddingHorizontal: 20, paddingTop: 14, justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
});

function GetPack() {
  const pack = useStore(packStates, (s) => s.xref);
  return (
    <View style={[pageWidth, { paddingHorizontal: 24, paddingTop: 8 }]}>
      <Txt v="h3">Follow a verse through the whole Bible</Txt>
      <Txt soft style={{ marginTop: 6 }}>
        See the passages that quote it, echo it or explain it, across all 66 books. One small download (about {PACKS.xref.sizeMB.toFixed(1)} MB), then it works offline.
      </Txt>
      {pack.status === 'downloading' ? (
        <Txt v="ref" style={{ marginTop: 18 }} accessibilityLiveRegion="polite">
          Downloading… {Math.round(pack.progress * 100)}%
        </Txt>
      ) : (
        <>
          {pack.status === 'error' ? (
            <Txt style={{ marginTop: 14 }} accessibilityLiveRegion="polite">
              That didn’t finish. Check your connection and try again.
            </Txt>
          ) : null}
          <Button icon="download" title={pack.status === 'error' ? 'Try again' : 'Download cross-references'} onPress={() => downloadPack('xref')} style={{ marginTop: 18 }} />
        </>
      )}
    </View>
  );
}
