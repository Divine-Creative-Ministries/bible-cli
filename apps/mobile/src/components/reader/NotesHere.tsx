/**
 * Your notes, in the text. Each one leaves a mark at the end of the last verse
 * it's about. Tap the mark and the page parts right there, with the note under
 * the words it belongs to. Yours has the note's own mark, and an agent's wears
 * its app's icon, so you know who's talking before you open it.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { router } from 'expo-router';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Note } from '@bible-cli/api-schema';
import type { TranslationId } from '@/data/packs';
import { NOTE_LABEL, unmarked } from '@/data/user';
import { ago } from '@/lib/ago';
import { anotherOn } from '@bible-cli/study/noteWords';
import { passageName } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, motion, radius } from '@/theme/tokens';
import { Icon } from '../Icon';
import { NotePreview } from '../NotePreview';
import { NoteText } from '../NoteText';
import { AgentIcon } from '../ProviderIcon';
import { Recordings, useVoices } from '../spoken/Recordings';
import { Txt } from '../Txt';
import { Button, Press } from '../ui';

const writer = (n: Note) => (n.source.kind === 'agent' ? n.source.display_name : null);
/** "a note", "a note from Claude", "3 notes" */
export function notesSaid(notes: readonly Note[]): string {
  const by = notes.length === 1 ? writer(notes[0]!) : null;
  return notes.length > 1 ? `${notes.length} notes` : by ? `a note from ${by}` : 'a note';
}

/** Whose note it is, small enough to sit in a line of text. */
function Whose({ note, size }: { note: Note; size: number }) {
  const { c } = useTheme();
  const by = writer(note);
  if (by) return <AgentIcon name={by} size={size} />;
  // gold is too pale to be ink on linen, so there it's the ground
  const night = c.link === c.gold;
  return (
    <View style={[styles.whose, { width: size, height: size, borderRadius: size * 0.3, backgroundColor: night ? c.fan.dim : c.gold }]}>
      <Icon name="note" size={size * 0.68} color={night ? c.gold : c.onGold} weight={2.2} />
    </View>
  );
}

/** One more note where these are. */
export function addAnother(notes: readonly Note[], verse: number) {
  const { start, end } = anotherOn(notes, verse);
  router.push({ pathname: '/note', params: { a: `${start}-${end}` } });
}

/**
 * Sits in the line, after the verse's last word. `size` is the size of the text
 * around it, and `line` how far apart its lines are. While its notes are open
 * there's a plus beside it, so a new one is never at the far end of the others.
 * `onPlace` says how far across the screen the middle of the mark is once it's
 * open: the plus can take the two of them to the next line.
 */
export function NoteMark({ notes, open, size, line, onPress, onAdd, onPlace }: { notes: readonly Note[]; open: boolean; size: number; line: number; onPress: (e: GestureResponderEvent) => void; onAdd: () => void; onPlace: (x: number) => void }) {
  const { c } = useTheme();
  // The words grow with the phone's text size, and a view among them only grows if
  // it's told to. Half as fast: at the largest sizes it would shout over them.
  const { fontScale } = useWindowDimensions();
  const grown = 1 + (fontScale - 1) / 2;
  // as tall as the line has room for, so a mark never pushes two lines apart
  const tall = Math.round(Math.min(size * 1.3 * grown, line * fontScale - 3));
  // asked for, because a view among words is never told when it moves
  const both = useRef<React.ComponentRef<typeof View>>(null);
  const placed = useRef(onPlace);
  placed.current = onPlace;
  const several = notes.length;
  useLayoutEffect(() => {
    if (open) both.current?.measureInWindow((x, _y, width) => width && placed.current(x + (width - APART - tall) / 2));
  }, [open, several, tall]);
  // One view for the two of them: the plus never goes to the next line by itself,
  // and the page counts one mark whether it's open or not.
  return (
    <View ref={both} style={styles.marks}>
      {/* Each takes the touches on its own side. The card starts right under them, so they reach further up instead. */}
      <Press dip={0.9} hitSlop={open ? { top: 15, bottom: 12, left: 14, right: APART / 2 } : 12} onPress={onPress} style={[styles.mark, { height: tall, borderRadius: tall * 0.36, borderColor: open ? c.gold : 'transparent' }]}>
        <Whose note={notes[0]!} size={tall - 4} />
        {notes.length > 1 ? (
          <Txt v="refSmall" allowFontScaling={false} style={{ fontSize: size * 0.62 * grown, lineHeight: tall - 4, paddingHorizontal: 4 }}>
            {notes.length}
          </Txt>
        ) : null}
      </Press>
      {open ? (
        <Press dip={0.9} hitSlop={{ top: 15, bottom: 12, left: APART / 2, right: 16 }} onPress={onAdd} style={[styles.plus, { width: tall, height: tall, borderRadius: tall * 0.36, backgroundColor: c.fillStrong }]}>
          <Icon name="plus" size={tall * 0.66} color={c.text} weight={2.4} />
        </Press>
      ) : null}
    </View>
  );
}

/** between the mark and its plus */
const APART = 6;

/** What's under a verse grows out of the line above it, and folds back into it. */
function Unfold({ open, onShut, onRoom, children }: { open: boolean; onShut: () => void; onRoom?: (tall: number) => void; children: React.ReactNode }) {
  const still = useReducedMotion();
  const [tall, setTall] = useState(0);
  const at = useSharedValue(0);
  useEffect(() => {
    if (open && !tall) return;
    if (still) {
      at.value = open ? tall : 0;
      if (!open) onShut();
      return;
    }
    at.value = withTiming(open ? tall : 0, { duration: open ? motion.base : motion.quick, easing: Easing.bezier(...motion.curve) }, (done) => {
      if (done && !open) scheduleOnRN(onShut);
    });
    // onShut is only ever the latest closing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tall, still]);
  const style = useAnimatedStyle(() => ({ height: at.value }));
  return (
    <Animated.View style={[styles.fold, style]}>
      <View
        style={styles.inside}
        onLayout={(e) => {
          const next = Math.ceil(e.nativeEvent.layout.height);
          if (!next || next === tall) return;
          if (!tall) onRoom?.(next);
          setTall(next);
        }}
      >
        {children}
      </View>
    </Animated.View>
  );
}

/** Longer than this and a note shows how it starts, with the rest a tap away. A sermon mustn't push the chapter off the page. */
const WHOLE = 700;

interface Here {
  notes: readonly Note[];
  /** the one they're under */
  verse: number;
  translation: TranslationId;
}

/** `from` is how far across the page the mark is, for the card to point at. */
export function NotesHere({ notes, verse, translation, open, from, onClose, onShut, onRoom }: Here & { open: boolean; from?: number; onClose: () => void; /** once it has folded away */ onShut: () => void; onRoom?: (tall: number) => void }) {
  const { c } = useTheme();
  return (
    <Unfold open={open} onShut={onShut} onRoom={onRoom}>
      <View style={styles.room}>
        {from === undefined ? null : <View style={[styles.point, { left: from - 7, backgroundColor: c.card }]} />}
        <View style={[styles.card, { backgroundColor: c.card }]}>
          {notes.map((n, i) => (
            <View key={n.id} style={i ? [styles.next, { borderTopColor: c.line }] : null}>
              <One note={n} translation={translation} />
            </View>
          ))}
          <View style={[styles.foot, { borderTopColor: c.line }]}>
            <Press accessibilityLabel="Add another note here" onPress={() => addAnother(notes, verse)} style={styles.add}>
              <Icon name="plus" size={18} color={c.text} weight={2.2} />
              <Txt v="label" maxFontSizeMultiplier={cap.chrome}>
                Add another note
              </Txt>
            </Press>
            <Press accessibilityLabel={notes.length > 1 ? 'Close the notes' : 'Close the note'} hitSlop={6} onPress={onClose} style={styles.close}>
              <Icon name="down" size={20} color={c.text2} />
            </Press>
          </View>
        </View>
      </View>
    </Unfold>
  );
}

function One({ note: n, translation }: { note: Note; translation: TranslationId }) {
  const by = writer(n);
  const voices = useVoices(n.spoken ? n.id : null);
  const long = n.body_md.length > WHOLE;
  const about = n.anchors.map((a) => passageName(a.start, a.end)).join(', ');
  const edit = () => router.push({ pathname: '/note', params: { id: n.id } });
  return (
    <View style={styles.one}>
      <View style={styles.head}>
        <Whose note={n} size={26} />
        <Txt v="name" numberOfLines={1} maxFontSizeMultiplier={cap.chrome} style={{ flexShrink: 1 }}>
          {by ? `From ${by}` : n.type === 'journal' ? 'Your note' : `Your ${NOTE_LABEL[n.type].toLowerCase()}`}
        </Txt>
        {n.folder ? (
          <Txt v="note" soft numberOfLines={1} maxFontSizeMultiplier={cap.chrome} style={{ flexShrink: 2 }}>
            in {n.folder.name}
          </Txt>
        ) : null}
        <Txt v="refSmall" soft numberOfLines={1} maxFontSizeMultiplier={cap.chrome} style={styles.when}>
          {ago(n.written_at ?? n.updated_at)}
        </Txt>
      </View>
      {n.title ? <Txt v="h3">{n.title}</Txt> : null}
      {n.body_md.trim() ? long ? <NotePreview md={n.body_md} lines={7} /> : <NoteText md={n.body_md} /> : null}
      {voices.length ? <Recordings voices={voices} empty={!n.body_md.trim()} /> : null}
      <View style={styles.acts}>
        <Button small variant="secondary" title={long ? 'Read it all' : 'Edit'} label={long ? 'Read the whole note' : 'Edit the note'} onPress={edit} />
        <Button small variant="secondary" title="Ask AI" label="Ask an AI about this note" onPress={() => router.push({ pathname: '/send', params: { v: versesOf(n), t: translation, note: n.id } })} />
      </View>
      {n.anchors.length > 1 ? (
        <Txt v="note" soft>
          Also on {about}
        </Txt>
      ) : null}
    </View>
  );
}

/** The verses a note is about, as the pages that take verses want them. Whole chapters and more stay with the first forty. */
function versesOf(n: Note): string {
  const out: number[] = [];
  for (const a of n.anchors) for (let v = a.start; v <= a.end && Math.floor(v / 1000) === Math.floor(a.start / 1000) && out.length < 40; v++) out.push(v);
  return out.join(',');
}

/** a line at its smallest, with the room above it */
export const LINE_TALL = 50;

/** For anyone who'd rather see how each note starts than a mark to tap. It stays on top of its notes while they're open, with the plus. */
export function NoteLine({ notes, open, onPress, onAdd }: { notes: readonly Note[]; open: boolean; onPress: () => void; onAdd: () => void }) {
  const { c } = useTheme();
  const n = notes[0]!;
  const words = n.title || unmarked(n.body_md).replace(/\s+/g, ' ').trim() || (n.spoken ? 'Recording' : 'Note');
  const several = notes.length > 1;
  return (
    <View style={[styles.line, { backgroundColor: c.fill, marginBottom: open ? 0 : 12 }]}>
      <Press dip={0.99} accessibilityLabel={open ? (several ? 'Close the notes' : 'Close the note') : `${notesSaid(notes)}. ${words}`} accessibilityHint={open ? undefined : 'Opens it here'} accessibilityState={{ expanded: open }} onPress={onPress} style={styles.lineWords}>
        <Whose note={n} size={24} />
        {/* the words are right below once it's open */}
        <Txt v="small" numberOfLines={1} style={{ flex: 1 }}>
          {!open ? words : several ? `${notes.length} notes` : '1 note'}
        </Txt>
        {several && !open ? <Txt v="refSmall">{notes.length}</Txt> : null}
        <View style={open ? styles.up : null}>
          <Icon name="down" size={16} color={c.text2} />
        </View>
      </Press>
      {open ? (
        <Press dip={0.9} accessibilityLabel="Add another note here" onPress={onAdd} style={styles.linePlus}>
          <Icon name="plus" size={18} color={c.text} weight={2.2} />
        </Press>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  whose: { alignItems: 'center', justifyContent: 'center' },
  marks: { flexDirection: 'row', alignItems: 'center' },
  mark: { flexDirection: 'row', alignItems: 'center', borderWidth: 2 },
  plus: { marginLeft: APART, alignItems: 'center', justifyContent: 'center' },
  fold: { overflow: 'hidden' },
  inside: { position: 'absolute', left: 0, right: 0, top: 0 },
  room: { paddingTop: 9, paddingBottom: 16 },
  point: { position: 'absolute', top: 4, width: 14, height: 14, borderRadius: 3, transform: [{ rotate: '45deg' }] },
  card: { borderRadius: radius.l, paddingHorizontal: 16 },
  one: { paddingVertical: 14, gap: 9 },
  next: { borderTopWidth: StyleSheet.hairlineWidth },
  head: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  when: { marginLeft: 'auto' },
  acts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 3 },
  // at the end of the card, where the reading stops
  foot: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, minHeight: 48 },
  add: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  close: { marginLeft: 'auto', marginRight: -8, width: 36, height: 36, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '180deg' }] },
  line: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.m, marginTop: 6 },
  lineWords: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, paddingVertical: 8 },
  linePlus: { alignSelf: 'stretch', width: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  up: { transform: [{ rotate: '180deg' }] },
});
