/**
 * Marking what an agent wrote. Inside <Marking>, everything drawn with <Say> can
 * be picked a sentence at a time: a night panel then offers your colors and
 * a place to write or say something about it. Everywhere else <Say> is only text.
 * What's Scripture on these pages is never drawn with it: a verse is marked in
 * the reader, where the mark stays with the verse.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, ScrollView, StyleSheet, Text, useWindowDimensions, View, type AccessibilityActionEvent, type AccessibilityActionInfo, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { kindOf, type ColorLegendEntry, type HighlightKey, type Note } from '@bible-cli/api-schema';
import { asRead, markReport, marksOn, notesForReport, runTimeSaid, toMark, unmarked } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { useRevision, useStore } from '@/lib/store';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { fonts, glyphOf, hueBehind, inkBehind } from '@/theme/tokens';
import { MarkingPanel, trying, useLegend } from './HighlightColors';
import type { IconName } from './Icon';
import { NotePreview } from './NotePreview';
import { withScripts } from './Passage';
import { RecordButton } from './spoken/Recorder';
import { SpokenMark, useSpokenSeconds } from './spoken/Recordings';
import { Txt, type TxtProps } from './Txt';
import { Button, Card } from './ui';

export interface Marks {
  id: string;
  notes: Note[];
  colors: ReadonlyMap<string, HighlightKey>;
  legend: readonly ColorLegendEntry[];
  /** sentences you've written or said something about */
  noted: ReadonlySet<string>;
  /** in the order they're read */
  picked: readonly string[];
  /** where you last touched one, so the panel doesn't open over it */
  touched: { y: number } | null;
  pick: (quotes: string[], y?: number) => void;
  clear: () => void;
  covers: number;
  setCovers: (height: number) => void;
  /** a sentence with what's been done to it, for someone who hears the page */
  spoken: (quote: string) => string;
}
const Here = createContext<Marks | null>(null);
export const useMarks = () => useContext(Here);

/** `text` is all of it, to keep picked sentences in order. */
export function Marking({ id, text, children }: { id: string; text: string; children: React.ReactNode }) {
  const rev = useRevision('research');
  const noteRev = useRevision('notes');
  const legend = useLegend();
  const [colors, setColors] = useState<Marks['colors']>(new Map());
  const [notes, setNotes] = useState<Note[]>([]);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [touched, setTouched] = useState<Marks['touched']>(null);
  const [covers, setCovers] = useState(0);
  useEffect(() => {
    let live = true;
    void marksOn(id).then((all) => live && setColors(new Map(all.map((m) => [m.quote, m.color_key]))), () => undefined);
    return () => {
      live = false;
    };
  }, [id, rev]);
  useEffect(() => {
    let live = true;
    void notesForReport(id).then((n) => live && setNotes(n), () => undefined);
    return () => {
      live = false;
    };
  }, [id, noteRev]);

  const pick = useCallback(
    (quotes: string[], y?: number) => {
      const all = quotes.filter(Boolean);
      if (!all.length) return;
      haptic.pick();
      setTouched(y === undefined ? null : { y });
      setPicked((was) => {
        if (all.every((q) => was.includes(q))) return was.filter((q) => !all.includes(q));
        return asRead([...was, ...all], text);
      });
    },
    [text],
  );
  const clear = useCallback(() => setPicked((was) => (was.length ? [] : was)), []);

  const marks = useMemo<Marks>(() => {
    const noted = new Set(notes.flatMap((n) => n.quote?.split('\n') ?? []));
    const spoken = (quote: string) => {
      const color = colors.get(quote);
      const says = [picked.includes(quote) ? 'selected' : '', color ? `highlighted ${kindOf(legend, color).label}` : '', noted.has(quote) ? 'has a note' : ''].filter(Boolean).join(', ');
      return says ? `${says[0]!.toUpperCase()}${says.slice(1)}. ${quote}` : quote;
    };
    return { id, notes, colors, legend, noted, picked, touched, pick, clear, covers, setCovers, spoken };
  }, [id, notes, colors, picked, touched, pick, clear, covers, legend]);
  return <Here value={marks}>{children}</Here>;
}

const short = (q: string) => (q.length > 48 ? `${q.slice(0, 46).trimEnd()}…` : q);

/**
 * A line of an agent's words. `as` draws a piece of it. `still` is for one inside
 * a row that does something else when it's tapped: it shows its marks, and the row
 * picks it with rowMarks().
 */
export function Say({ children, as = withScripts, still, ...rest }: Omit<TxtProps, 'children'> & { children: string; as?: (md: string) => React.ReactNode; still?: boolean }) {
  const { c } = useTheme();
  const m = useMarks();
  const markable = !!m;
  const all = useMemo(() => (markable ? toMark(children) : []), [markable, children]);
  // only what's picked wears the color you're trying
  const trial = useStore(trying, (hue) => (m && all.some((s) => m.picked.includes(s.quote)) ? hue : null));
  if (!m) return <Txt {...rest}>{as(children)}</Txt>;
  const heard = still
    ? null
    : {
        accessibilityLabel: all.map((s) => m.spoken(s.quote)).join(' '),
        accessibilityActions: all.flatMap((s, i) => (s.quote ? [{ name: String(i), label: `${m.picked.includes(s.quote) ? 'Unselect' : 'Select'}: ${short(s.quote)}` }] : [])),
        onAccessibilityAction: (e: AccessibilityActionEvent) => {
          const s = all[Number(e.nativeEvent.actionName)];
          if (s) m.pick([s.quote]);
        },
      };
  return (
    <Txt {...rest} {...heard}>
      {all.map(({ quote, md }, i) => {
        const on = m.picked.includes(quote);
        const key = m.colors.get(quote);
        const color = key && kindOf(m.legend, key);
        const words = md.trimEnd();
        return (
          <Text
            key={i}
            suppressHighlighting
            // not a link: a screen reader would read it twice, and picking it is one of the line's actions
            accessibilityRole="none"
            onPress={still || !quote ? undefined : (e) => m.pick([quote], e.nativeEvent.pageY)}
            style={on ? { backgroundColor: trial ? hueBehind(c, trial) : c.fillStrong } : color ? { backgroundColor: inkBehind(c, color) } : null}
          >
            {/* the notch a color wears by a verse number, since color alone isn't enough */}
            {color ? <Text style={{ fontFamily: fonts.plot, fontSize: 11 }}>{`${glyphOf(color)} `}</Text> : null}
            {as(words)}
            {m.noted.has(quote) ? <Text style={{ fontSize: 13 }}>{' ✎︎'}</Text> : null}
            {md.slice(words.length)}
          </Text>
        );
      })}
    </Txt>
  );
}

/** For a row that opens something when it's tapped: hold it to mark what it says. */
export function rowMarks(m: Marks | null, texts: string[]): { onLongPress?: (e: { nativeEvent: { pageY: number } }) => void; accessibilityActions?: AccessibilityActionInfo[]; onAccessibilityAction?: (e: AccessibilityActionEvent) => void } {
  if (!m) return {};
  const quotes = texts.flatMap((t) => toMark(t).map((s) => s.quote)).filter(Boolean);
  return {
    onLongPress: (e) => m.pick(quotes, e.nativeEvent.pageY),
    accessibilityActions: [{ name: 'pick', label: quotes.every((q) => m.picked.includes(q)) ? 'Unselect' : 'Mark it, or add a note' }],
    onAccessibilityAction: () => m.pick(quotes),
  };
}
/** What a row says, with its marks. */
export const rowSays = (m: Marks | null, text: string) => (m ? toMark(text).map((s) => m.spoken(s.quote)).join(' ') : text);

/** A page of it. What you touch stays in sight when the panel comes up, and there's room to read on under it. */
export function MarkPage({ onScroll, contentContainerStyle, children, ...rest }: ScrollViewProps) {
  const m = useMarks();
  const { height } = useWindowDimensions();
  const page = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const at = useRef(0);
  const seen = useRef<Marks['touched']>(null);
  const open = !!m?.picked.length;
  const covers = m?.covers ?? 0;
  const touched = m?.touched ?? null;
  useEffect(() => {
    if (!open || !covers || !touched || seen.current === touched) return;
    // once the panel has its whole height: it's laid out more than once as it comes up
    const t = setTimeout(() => {
      seen.current = touched;
      // the line you touched, and one more under it
      const over = touched.y + 56 - (height - covers);
      if (over > 0) page.current?.scrollTo({ y: at.current + over, animated: true });
    }, 60);
    return () => clearTimeout(t);
  }, [open, covers, touched, height]);
  return (
    <ScrollView
      ref={page}
      scrollEventThrottle={32}
      {...rest}
      onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
        at.current = e.nativeEvent.contentOffset.y;
        onScroll?.(e);
      }}
      contentContainerStyle={contentContainerStyle}
    >
      {children}
      {open ? <View style={{ height: covers }} /> : null}
    </ScrollView>
  );
}

/** What you can do with what you've picked. It belongs over a MarkPage, and is there only while something is. */
export function MarkPanel() {
  const m = useMarks();
  if (!m?.picked.length) return null;
  return (
    <Field field="night">
      <Panel m={m} />
    </Field>
  );
}

function Panel({ m }: { m: Marks }) {
  const { c } = useTheme();
  // three across, so with large text the words go under their icons
  const big = useWindowDimensions().fontScale >= 1.2;
  const [toast, setToast] = useState<string | null>(null);
  const { picked, clear } = m;
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => (clear(), true));
      return () => sub.remove();
    }, [clear]),
  );
  // picked by someone who can't see the panel come up
  useEffect(() => AccessibilityInfo.announceForAccessibility(`${count(picked.length)} selected. Colors and notes are at the bottom of the screen.`), [picked.length]);

  const has = new Set(picked.map((q) => m.colors.get(q) ?? null));
  const mark = async (key: HighlightKey | null) => {
    haptic.mark();
    await markReport(m.id, picked, key);
    clear();
  };
  const note = (record: boolean) => {
    router.push({ pathname: '/note', params: { report: m.id, quote: picked.join('\n'), type: 'observation', ...(record ? { record: '1' } : {}) } });
    clear();
  };
  const copy = async () => {
    await Clipboard.setStringAsync(picked.join(' '));
    haptic.done();
    setToast('Copied');
    AccessibilityInfo.announceForAccessibility('Copied');
    setTimeout(clear, 700);
  };
  const tools: { label: string; spoken: string; icon: IconName; onPress: () => void }[] = [
    { label: 'Note', spoken: 'Write a note about it', icon: 'note', onPress: () => note(false) },
    { label: 'Record', spoken: 'Record a note about it', icon: 'mic', onPress: () => note(true) },
    { label: 'Copy', spoken: 'Copy', icon: 'copy', onPress: () => void copy() },
  ];
  return (
    // edged, because it can be over a night part of a report
    <MarkingPanel edged title={toast ?? count(picked.length)} on={has.size === 1 ? ([...has][0] ?? null) : null} marked={[...has].some(Boolean)} onPick={(key) => void mark(key)} onClear={clear} onHeight={m.setCovers}>
      <View style={styles.tools}>
        {tools.map((t) => (
          <Button key={t.label} title={t.label} label={t.spoken} icon={t.icon} iconColor={c.gold} variant="secondary" onPress={t.onPress} style={[styles.tool, big && styles.toolBig]} />
        ))}
      </View>
    </MarkingPanel>
  );
}
const count = (n: number) => `${n} ${n === 1 ? 'sentence' : 'sentences'}`;

/** What you've written and said about it, under it. */
export function YourNotes() {
  const { c } = useTheme();
  const m = useMarks();
  const spoken = useSpokenSeconds();
  if (!m) return null;
  const add = (record: boolean) => router.push({ pathname: '/note', params: { report: m.id, type: 'observation', ...(record ? { record: '1' } : {}) } });
  return (
    <View style={{ gap: 12 }}>
      <Txt v="h2" heading>
        Your notes on this
      </Txt>
      {m.notes.map((n) => {
        const seconds = spoken.get(n.id);
        const about = n.quote?.replace(/\n/g, ' ');
        return (
          <Card
            key={n.id}
            bar={c.gold}
            onPress={() => router.push({ pathname: '/note', params: { id: n.id } })}
            label={[about ? `About: ${about}` : '', n.title, unmarked(n.body_md), seconds ? `Recording, ${runTimeSaid(seconds)}` : '', n.agent_visible ? '' : 'Hidden from agents'].filter(Boolean).join('. ')}
            style={{ gap: 6 }}
          >
            {about ? (
              <Txt v="small" soft numberOfLines={3}>
                “{withScripts(about)}”
              </Txt>
            ) : null}
            {n.title ? <Txt v="name">{n.title}</Txt> : null}
            {n.body_md ? <NotePreview md={n.body_md} lines={6} /> : null}
            {seconds || !n.agent_visible ? (
              <View style={styles.foot}>
                {seconds ? <SpokenMark seconds={seconds} soft={!!n.body_md} /> : null}
                {n.agent_visible ? null : (
                  <Txt v="note" soft>
                    Hidden from agents
                  </Txt>
                )}
              </View>
            ) : null}
          </Card>
        );
      })}
      {m.colors.size || m.noted.size ? null : (
        <Txt v="small" soft>
          Tap any sentence to mark it, or to say something about it.
        </Txt>
      )}
      <View style={styles.add}>
        <Button small variant="secondary" icon="pen" title="Write a note" label="Write a note about all of it" onPress={() => add(false)} />
        <RecordButton title="Record one" label="Record a note about all of it" onPress={() => add(true)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tools: { flexDirection: 'row', gap: 8 },
  tool: { flex: 1, paddingHorizontal: 8 },
  toolBig: { flexDirection: 'column', gap: 2, paddingHorizontal: 4, paddingVertical: 10 },
  foot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4 },
  add: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
