/**
 * The lexicon from the English side: type a word and see every Hebrew and Greek word it stands for
 * in a translation, with how often and in what forms. A Greek or Hebrew word can be typed too.
 */
import React, { useMemo, useState } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Chip, Empty, LinkText, pageWidth, Press, RoundButton, TextField } from '@/components/ui';
import { forms, isGreek, openWord, useLookUp } from '@/components/word/Behind';
import type { Behind } from '@/data/lexicon';
import { packStates, TRANSLATIONS, type TranslationId } from '@/data/packs';
import { useSettings } from '@/data/settings';
import type { Kin } from '@/data/words';
import { hang } from '@/lib/greek';
import { haptic } from '@/lib/haptics';
import { useStore } from '@/lib/store';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { fonts, radius, TOUCH } from '@/theme/tokens';

const EXAMPLES = ['fear', 'imagination', 'hesed', 'G26'];
const FEW = 8;

export default function LexiconScreen() {
  return (
    <Field field="night">
      {/* Android gives it the whole screen, so the time and battery are on night too */}
      {Platform.OS === 'android' ? (
        <>
          <Stack.Screen options={{ statusBarStyle: 'light' }} />
          <StatusBar style="light" />
        </>
      ) : null}
      <NavButtons sheet />
      <Lexicon />
    </Field>
  );
}

function Lexicon() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ q?: string; t?: string }>();
  const reading = useSettings((s) => s.translation);
  const [q, setQ] = useState(p.q ?? '');
  const [t, setT] = useState<TranslationId>(TRANSLATIONS.find((x) => x === p.t) ?? reading);
  const here = useStore(packStates, (s) => s[t].status === 'installed');
  const found = useLookUp(q, t);
  const word = q.trim();
  const most = Math.max(1, ...(found?.behind.map((b) => b.count) ?? []));
  const [hebrew, greek] = useMemo(() => [found?.behind.filter((b) => !isGreek(b.strongs)) ?? [], found?.behind.filter((b) => isGreek(b.strongs)) ?? []], [found]);
  const some = !!found && TRANSLATIONS.some((x) => found.counts[x] > 0);
  const phrase = /\s/.test(word);
  const open = (b: Kin, english?: string) => {
    Keyboard.dismiss();
    openWord(b.strongs, t, english);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.raised, paddingTop: Platform.OS === 'android' ? insets.top + 6 : 14 }}>
      <View style={[styles.bar, pageWidth]}>
        <TextField
          autoFocus={!p.q}
          icon="search"
          value={q}
          onChangeText={setQ}
          placeholder="An English word"
          accessibilityLabel="Look up the Hebrew and Greek behind an English word"
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          box={{ flex: 1, paddingRight: q ? 4 : 18 }}
          style={{ fontFamily: fonts.display, fontSize: 19 }}
          right={q ? <RoundButton icon="close" label="Clear" onPress={() => setQ('')} /> : null}
        />
        <Press accessibilityLabel="Done" onPress={() => router.back()} style={styles.done}>
          <Txt v="label" maxFontSizeMultiplier={1.2}>
            Done
          </Txt>
        </Press>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentInsetAdjustmentBehavior="never" contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}>
        {some ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
            {TRANSLATIONS.map((x) => (
              <Chip key={x} label={x} count={found.counts[x]} a11y={`${x}, ${found.counts[x]} words`} on={x === t} onPress={() => (haptic.pick(), setT(x))} />
            ))}
          </ScrollView>
        ) : null}
        {found?.written.length ? (
          <View style={styles.part}>
            <Txt v="h3" heading accessibilityLiveRegion="polite" style={styles.name}>
              {found.written.length === 1 ? 'The word itself' : 'Words written that way'}
            </Txt>
            {found.written.map((k) => (
              <Line key={k.strongs} k={k} onPress={() => open(k)} />
            ))}
          </View>
        ) : null}
        {found?.behind.length ? (
          <>
            <Txt soft style={[styles.said, { marginTop: found.written.length ? 22 : 4 }]} accessibilityLiveRegion="polite">
              {`The ${t} puts ${found.behind.length === 1 ? 'one word' : `${found.behind.length} different words`} as “${word.toLowerCase()}” or a form of it.`}
              {here ? '' : ` The ${t} isn’t on this phone, so its verses open in the ${reading}.`}
            </Txt>
            <Part key={`h ${found.of}`} title="Hebrew" list={hebrew} most={most} onOpen={(b) => open(b, word)} />
            <Part key={`g ${found.of}`} title="Greek" list={greek} most={most} onOpen={(b) => open(b, word)} />
            <Txt v="note" soft style={[styles.said, { marginTop: 22 }]}>
              Counted from every verse, by which Hebrew or Greek word the translators had in front of them.
            </Txt>
          </>
        ) : some ? (
          <Txt style={styles.said}>{`The ${t} doesn’t use “${word}”. The others do.`}</Txt>
        ) : null}
        {found && !some && !found.written.length ? (
          <Empty compact title={`Nothing for “${word}”`} body="Try a plainer form of it, or another word for the same thing." />
        ) : phrase ? (
          <Empty compact title="One word at a time" body="Each word of a phrase has its own Hebrew or Greek behind it." />
        ) : word.length < 2 ? (
          <Empty
            compact
            title="Start from the English"
            body="Type a word to see every Hebrew and Greek word it stands for. You can also write the word itself, in its own letters or ours, or its Strong’s number."
            action={
              <View style={styles.examples}>
                {EXAMPLES.map((e) => (
                  <Chip key={e} label={e} a11y={`Try: ${e}`} onPress={() => setQ(e)} />
                ))}
              </View>
            }
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

function Part({ title, list, most, onOpen }: { title: string; list: Behind[]; most: number; onOpen: (b: Behind) => void }) {
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const shown = all || list.length <= FEW + 1 ? list : list.slice(0, FEW);
  return (
    <View style={styles.part}>
      <Txt v="h3" heading style={styles.name}>
        {`${title} · ${list.length}`}
      </Txt>
      {shown.map((b) => (
        <Line key={b.strongs} k={b} said={forms(b)} count={b.count} share={b.count / most} onPress={() => onOpen(b)} />
      ))}
      {shown.length < list.length ? <LinkText onPress={() => setAll(true)} style={{ marginTop: 8, marginLeft: 6 }}>{`Show all ${list.length}`}</LinkText> : null}
    </View>
  );
}

/** One word: how it's written and what it means, then each form of the English it's put as. The bar is how often. */
function Line({ k, said, count, share, onPress }: { k: Kin; said?: string; count?: number; share?: number; onPress: () => void }) {
  const { c } = useTheme();
  const greek = isGreek(k.strongs);
  const { word, room } = hang(k.lemma, 26);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${k.translit}, ${k.means}${said ? `. ${said}` : ''}`}
      accessibilityHint="Opens this word"
      onPress={onPress}
      style={({ pressed }) => [styles.line, { backgroundColor: pressed ? c.fill : c.card }]}
    >
      <View style={styles.names}>
        <Text style={[room, { fontFamily: greek ? fonts.greek : fonts.hebrew, fontSize: greek ? 26 : 29, lineHeight: greek ? 36 : 46, color: c.gold }]}>{word}</Text>
        <Txt soft style={{ fontFamily: fonts.bodyItalic, flexShrink: 1 }}>
          {k.translit}
        </Txt>
        {count ? (
          <Txt v="ref" style={{ marginLeft: 'auto' }}>
            {count.toLocaleString()}
          </Txt>
        ) : null}
      </View>
      <Txt>{k.means}</Txt>
      {said ? (
        <Txt v="note" soft style={{ marginTop: 2 }}>
          {said}
        </Txt>
      ) : null}
      {share ? <View style={[styles.share, { width: `${Math.max(1.5, 100 * share)}%`, backgroundColor: c.gold }]} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 4, paddingBottom: 12 },
  done: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: 14 },
  chips: { gap: 8, paddingHorizontal: 18, paddingVertical: 6 },
  said: { marginHorizontal: 24, marginTop: 10 },
  part: { marginTop: 20, paddingHorizontal: 18, gap: 8 },
  name: { marginHorizontal: 6 },
  line: { borderRadius: radius.l, paddingTop: 10, paddingBottom: 13, paddingHorizontal: 16, minHeight: TOUCH, overflow: 'hidden' },
  names: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12 },
  share: { position: 'absolute', left: 0, bottom: 0, height: 3 },
  examples: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
});
