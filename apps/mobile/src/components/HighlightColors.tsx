/**
 * The night panel you mark things from: a verse in the reader, or a sentence of
 * a report. Your first five colors are on the front, so marking something is one
 * tap. The small fan after them goes further: to a new color, or to all of yours
 * once there are more.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, ScrollView, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeOutDown, SlideInDown } from 'react-native-reanimated';
import { IN_FRONT, kindOf, kindsShown, MAX_KIND_LABEL, sameName, type ColorLegendEntry, type HighlightKey } from '@bible-cli/api-schema';
import { colorOn, freeSpot, type Hue } from '@bible-cli/open-light/hues';
import { addKind, colorLegend } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { createStore, useRevision } from '@/lib/store';
import { useKeyboardCover } from '@/lib/useKeyboardUp';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, motion, radius } from '@/theme/tokens';
import { HueDial, HueFan } from './HueDial';
import { HighlightDot } from './marks';
import { Txt } from './Txt';
import { Button, Press, RoundButton, TextField, useTabBarBottom } from './ui';

/** what it was the last time it was read, so a page that opens with highlights on it has their colors at once */
let known: ColorLegendEntry[] = [];
export function useLegend(): ColorLegendEntry[] {
  const rev = useRevision('legend');
  const [legend, setLegend] = useState(known);
  useEffect(() => {
    let live = true;
    void colorLegend().then((l) => {
      known = l;
      if (live) setLegend(l);
    });
    return () => {
      live = false;
    };
  }, [rev]);
  return legend;
}

/** The color you're trying on the wheel. What you've picked wears it on the page behind the panel. */
export const trying = createStore<Hue | null>(null);

/** About how wide a word is, for each point of its size. */
const across = (word: string) => [...word].reduce((w, x) => w + (/[mwMW]/.test(x) ? 0.95 : /[ijlt]/.test(x) ? 0.33 : /[frs]/.test(x) ? 0.48 : /[A-Z]/.test(x) ? 0.8 : 0.64), 0);
const PAD = 12;
/** the panel's own width, inside, and inside the line some panels have around them */
const usePanelWidth = () => Math.min(useWindowDimensions().width - 16, 520) - PAD * 2 - 2;

/** A color with its name under it, in a slot this wide. */
function Slot({ name, wide, on, label, hint, onPress, onEdit, children }: { name: string; wide: number; on?: boolean; label: string; hint?: string; onPress: () => void; onEdit?: () => void; children: React.ReactNode }) {
  const { c } = useTheme();
  const room = wide - 4;
  // people name these themselves: a phrase takes a second line, a long word shrinks a little
  const phrase = /\S\s+\S/.test(name);
  // with large text it grows as far as its longest word has room to: Android cuts the end off instead of shrinking it enough
  const longest = Math.max(1, ...name.split(/\s+/).map(across));
  const grow = Math.max(1, Math.min(cap.chrome, room / (longest * styles.name.fontSize)));
  const ring = Math.min(52, wide - 2);
  return (
    <Press
      dip={0.94}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ selected: !!on }}
      accessibilityActions={onEdit ? [{ name: 'edit', label: 'Change its name or color' }] : undefined}
      onAccessibilityAction={onEdit}
      onPress={onPress}
      onLongPress={onEdit}
      style={[styles.slot, { width: wide }]}
    >
      <View style={[styles.ring, { width: ring, height: ring, borderRadius: ring / 2, borderColor: on ? c.text : 'transparent' }]}>{children}</View>
      <Txt v="note" numberOfLines={phrase ? 2 : 1} adjustsFontSizeToFit={!phrase} minimumFontScale={0.75} maxFontSizeMultiplier={grow} style={styles.name}>
        {name}
      </Txt>
    </Press>
  );
}
const dotIn = (wide: number) => Math.min(42, wide - 12);

type Showing = 'row' | 'all' | 'new';

/**
 * `on` is the color it all has already, if it has one, and `marked` whether any of
 * it has one to take off. `onPick(null)` takes it off. What else can be done with
 * it is `children`, which make room while you're choosing among more colors.
 */
export function MarkingPanel({ title, on, marked, onPick, onClear, onHeight, edged, children }: { title: string; on: HighlightKey | null; marked: boolean; onPick: (key: HighlightKey | null) => void; onClear: () => void; onHeight: (height: number) => void; /** a line around it, for when it's over something as dark as itself */ edged?: boolean; children: React.ReactNode }) {
  const { c } = useTheme();
  const bottom = useTabBarBottom();
  const covered = useKeyboardCover();
  const [view, setView] = useState<Showing>('row');
  const back = useCallback(() => setView('row'), []);
  useEffect(() => {
    if (view === 'row') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (back(), true));
    return () => sub.remove();
  }, [view, back]);
  const layout = (e: LayoutChangeEvent) => onHeight(Math.round(e.nativeEvent.layout.height));
  return (
    <Animated.View
      entering={SlideInDown.duration(motion.base)}
      exiting={FadeOutDown.duration(motion.quick)}
      onLayout={layout}
      style={[styles.dock, { paddingBottom: covered ? covered + 8 : Math.max(bottom - 8, 8) }]}
      pointerEvents="box-none"
    >
      <View style={[styles.panel, { backgroundColor: c.bg, boxShadow: '0px 10px 34px rgba(10,8,14,0.34)' }, edged && { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: c.line }]}>
        {view === 'row' ? (
          <>
            <Head title={title}>
              {/* only when there's one to take off */}
              {marked ? <Button small variant="secondary" title="Remove" label="Remove highlight" onPress={() => onPick(null)} /> : null}
              <RoundButton icon="close" label="Clear selection" onPress={onClear} />
            </Head>
            <Front on={on} onPick={onPick} onMore={setView} />
            {children}
          </>
        ) : view === 'all' ? (
          <All on={on} onPick={onPick} onNew={() => setView('new')} onBack={back} />
        ) : (
          <New onMade={onPick} onBack={back} />
        )}
      </View>
    </Animated.View>
  );
}

function Head({ title, onBack, children }: { title: string; onBack?: () => void; children?: React.ReactNode }) {
  return (
    <View style={[styles.head, onBack && { paddingLeft: 0 }]}>
      {onBack ? <RoundButton icon="left" label="Back" onPress={onBack} /> : null}
      <Txt v="h2" heading numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={cap.chrome} style={{ flex: 1 }}>
        {title}
      </Txt>
      {children}
    </View>
  );
}

const edit = (key: HighlightKey) => router.push({ pathname: '/kind', params: { key } });

/** The five in front, and the way to the rest. */
function Front({ on, onPick, onMore }: { on: HighlightKey | null; onPick: (key: HighlightKey) => void; onMore: (view: Showing) => void }) {
  const legend = useLegend();
  const shown = kindsShown(legend);
  const front = shown.slice(0, IN_FRONT);
  const wide = usePanelWidth() / (front.length + 1);
  // the color it has is always there to see, even when it isn't one of the five
  const far = on && !front.some((l) => l.key === on) ? kindOf(legend, on) : null;
  const more = far || shown.length > IN_FRONT;
  return (
    <View style={styles.front}>
      {front.map((l) => (
        <Slot key={l.key} name={l.label} wide={wide} on={on === l.key} label={`Highlight ${l.label}`} hint="Press and hold to change its name or color" onPress={() => onPick(l.key)} onEdit={() => edit(l.key)}>
          <HighlightDot notch kind={l} size={dotIn(wide)} />
        </Slot>
      ))}
      {legend.length ? (
        <Slot
          name={far ? far.label : more ? 'More' : 'New'}
          wide={wide}
          on={!!far}
          label={far ? `Highlighted ${far.label}. All your highlights` : more ? 'All your highlights' : 'New highlight'}
          onPress={() => (haptic.pick(), onMore(more ? 'all' : 'new'))}
          onEdit={far ? () => edit(far.key) : undefined}
        >
          {far ? <HighlightDot notch kind={far} size={dotIn(wide)} /> : <HueFan width={dotIn(wide)} />}
        </Slot>
      ) : null}
    </View>
  );
}

function All({ on, onPick, onNew, onBack }: { on: HighlightKey | null; onPick: (key: HighlightKey) => void; onNew: () => void; onBack: () => void }) {
  const legend = useLegend();
  const { height } = useWindowDimensions();
  const wide = usePanelWidth() / 5;
  return (
    <>
      <Head title="Your highlights" onBack={onBack}>
        <Button small variant="secondary" title="Edit" label="Edit your highlights" onPress={() => router.push('/legend')} />
      </Head>
      <ScrollView style={{ maxHeight: height * 0.42 }} contentContainerStyle={styles.all} showsVerticalScrollIndicator={false}>
        {kindsShown(legend).map((l) => (
          <Slot key={l.key} name={l.label} wide={wide} on={on === l.key} label={`Highlight ${l.label}`} hint="Press and hold to change its name or color" onPress={() => onPick(l.key)} onEdit={() => edit(l.key)}>
            <HighlightDot notch kind={l} size={dotIn(wide)} />
          </Slot>
        ))}
        <Slot name="New" wide={wide} label="New highlight" onPress={() => (haptic.pick(), onNew())}>
          <HueFan width={dotIn(wide)} />
        </Slot>
      </ScrollView>
      <Txt v="note" soft maxFontSizeMultiplier={cap.title} style={styles.hint}>
        The first five stay on the front. Hold one to change it.
      </Txt>
    </>
  );
}

/** A color from the wheel, and what it's for. It's on what you've picked before you've made it. */
function New({ onMade, onBack }: { onMade: (key: HighlightKey) => void; onBack: () => void }) {
  const legend = useLegend();
  const [hue, setHue] = useState<Hue>(() => freeSpot(kindsShown(legend)));
  useEffect(() => {
    // the page behind is a lot to draw again, so while a thumb runs along it waits for it to slow down
    const t = setTimeout(() => trying.set(hue), 30);
    return () => clearTimeout(t);
  }, [hue]);
  useEffect(() => () => trying.set(null), []);
  const form = useKindForm({ legend, label: '' });
  const make = () => form.make(async (label) => onMade(await addKind({ label, ...hue })));
  return (
    <>
      <Head title="New highlight" onBack={onBack} />
      <Wheel hue={hue} onHue={setHue} width={Math.min(usePanelWidth() - 28, 330)} />
      <View style={styles.make}>
        <KindName form={form} onSubmit={() => void make()} />
        <Button title="Highlight" onPress={() => void make()} style={{ paddingHorizontal: 18 }} />
      </View>
    </>
  );
}

/** The wheel, with the color you're on under its arch. */
export function Wheel({ hue, onHue, width }: { hue: Hue; onHue: (hue: Hue) => void; width: number }) {
  const size = width * 0.17;
  return (
    <View style={{ width, alignSelf: 'center' }}>
      <HueDial hue={hue} onHue={onHue} width={width} />
      <View pointerEvents="none" style={{ position: 'absolute', bottom: 0, left: (width - size) / 2, width: size, height: size / 2, borderTopLeftRadius: size, borderTopRightRadius: size, backgroundColor: colorOn('swatch', hue) }} />
    </View>
  );
}

type Field = React.ComponentRef<typeof TextField>;
/** What it's called: not nothing, and not what another one is called. */
export function useKindForm({ legend, label: was, but }: { legend: readonly ColorLegendEntry[]; label: string; but?: HighlightKey }) {
  const [label, setLabel] = useState(was);
  const field = useRef<Field>(null);
  const taken = useMemo(() => (label.trim() ? sameName(legend, label, but) : undefined), [legend, label, but]);
  const problem = taken ? `You have one called ${taken.label}` : null;
  const making = useRef(false);
  return {
    field,
    label,
    setLabel,
    problem,
    /** Makes it when the name is good to go, and once, however often it's pressed. Otherwise the field says what's missing. */
    make: async (save: (label: string) => Promise<void>): Promise<void> => {
      if (making.current) return;
      if (!label.trim() || taken) {
        field.current?.focus();
        return AccessibilityInfo.announceForAccessibility(problem ?? 'Give it a name first');
      }
      making.current = true;
      // once it's made this page is on its way out, and a second press mustn't close the one behind it
      await save(label.trim()).catch((e: unknown) => {
        making.current = false;
        throw e;
      });
    },
  };
}
export function KindName({ form, onSubmit, onBlur }: { form: ReturnType<typeof useKindForm>; onSubmit?: () => void; onBlur?: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <TextField
        ref={form.field}
        accessibilityLabel="What is it for?"
        placeholder="What is it for?"
        value={form.label}
        onChangeText={form.setLabel}
        onSubmitEditing={onSubmit}
        onBlur={onBlur}
        maxLength={MAX_KIND_LABEL}
        returnKeyType="done"
        autoCapitalize="sentences"
        box={{ borderWidth: 1.5, borderColor: form.problem ? c.danger : 'transparent' }}
      />
      {form.problem ? (
        <Txt v="note" color={c.danger} style={{ paddingHorizontal: 16, paddingTop: 4 }}>
          {form.problem}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 8, alignItems: 'center' },
  panel: { width: '100%', maxWidth: 520, borderRadius: radius.sheet, padding: PAD, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 12 },
  front: { flexDirection: 'row', justifyContent: 'center' },
  all: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
  slot: { alignItems: 'center', gap: 3 },
  // the ring keeps its room when it's off, so nothing moves when it comes on
  ring: { borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  // small enough for "Command" to match the rest on most phones
  name: { fontSize: 12.5, lineHeight: 16, textAlign: 'center', paddingHorizontal: 2 },
  hint: { textAlign: 'center', paddingBottom: 4 },
  make: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingTop: 4 },
});
