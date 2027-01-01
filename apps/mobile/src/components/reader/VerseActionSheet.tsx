/**
 * What you can do with the verses you've selected. It takes the tab bar's place
 * and wears the same night. The colors come first (HighlightColors.tsx has them), because marking a verse is
 * what most taps on one are for. Then what you do with a verse in words: ask an
 * AI about it, write a note on it, or say one out loud. Then the way to what's
 * around it, and four tools for looking closer over four for taking it with you.
 */
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { splitVerseId } from '@divine-creative-ministries/bible-core';
import type { HighlightKey } from '@bible-cli/api-schema';
import type { TranslationId } from '@/data/packs';
import { highlightsInRange, setHighlight } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { runs, selectionLabel, shareText, shareVerses } from '@/lib/share';
import { useRevision, useStore } from '@/lib/store';
import { listen } from '@/listen/player';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { cap } from '@/theme/tokens';
import { AroundVerses } from '../around/doors';
import { MarkingPanel } from '../HighlightColors';
import { Icon, type IconName } from '../Icon';
import { Txt } from '../Txt';
import { Button, Press, RoundButton } from '../ui';
import { clearSelection, heldWord, panelHeight, selection } from './selection';

export function VerseActionSheet({ translation }: { translation: TranslationId }) {
  return (
    <Field field="night">
      <Panel translation={translation} />
    </Field>
  );
}

function Panel({ translation }: { translation: TranslationId }) {
  const { c } = useTheme();
  const verses = useStore(selection, (s) => s.verses);
  const hlRev = useRevision('highlights');
  /** the colors on these verses now; null is a verse without one */
  const [colors, setColors] = useState<Set<HighlightKey | null>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!verses.length) return;
    let live = true;
    highlightsInRange(verses[0]!, verses[verses.length - 1]!).then((rows) => {
      if (!live) return;
      setColors(new Set(verses.map((v) => rows.filter((h) => h.verse_start <= v && h.verse_end >= v).pop()?.color_key ?? null)));
    });
    return () => {
      live = false;
    };
  }, [verses, hlRev]);

  const label = selectionLabel(verses);
  const first = verses[0];
  if (first === undefined) return null;

  const highlight = async (key: HighlightKey | null) => {
    haptic.mark();
    await setHighlight(verses, key);
    clearSelection();
  };
  const flash = (msg: string) => {
    setToast(msg);
    AccessibilityInfo.announceForAccessibility(msg);
    setTimeout(() => setToast(null), 1400);
  };

  const v = verses.join(',');
  // anchor to the actual runs: verses 3 and 10 stay two anchors, not 3–10
  const a = runs(verses).map(([s, e]) => `${s}-${e}`).join(',');
  const listenFrom = () => {
    const { bookNum, chapter, verse } = splitVerseId(first);
    clearSelection();
    listen(bookNum, chapter, Math.max(1, verse));
  };
  const copy = async () => {
    await Clipboard.setStringAsync(await shareText(verses, translation));
    haptic.done();
    flash('Copied with reference');
    setTimeout(clearSelection, 700);
  };
  const interlinear = () => {
    // the page behind stays live, and lights each word you open
    heldWord.set({ verseId: first, start: 0, end: 0 });
    router.push({ pathname: '/word', params: { v: String(first), t: translation } });
  };
  const tools: { label: string; spoken?: string; icon: IconName; onPress: () => void }[] = [
    { label: 'Interlinear', spoken: 'Interlinear, the Greek or Hebrew word by word', icon: 'original', onPress: interlinear },
    { label: 'Cross-refs', spoken: 'Cross-references', icon: 'refs', onPress: () => router.push({ pathname: '/refs', params: { v } }) },
    { label: 'Compare', icon: 'compare', onPress: () => router.push({ pathname: '/compare', params: { v } }) },
    { label: 'Listen', spoken: 'Listen from here', icon: 'listen', onPress: listenFrom },
    { label: 'Copy', icon: 'copy', onPress: copy },
    { label: 'Share', icon: 'share', onPress: async () => void (await Share.share({ message: await shareVerses(verses, translation) })) },
    { label: 'Poster', spoken: 'Make a poster', icon: 'picture', onPress: () => router.push({ pathname: '/poster', params: { v, t: translation } }) },
    { label: 'Widget', spoken: 'Put it on your home screen', icon: 'widget', onPress: () => router.push({ pathname: '/my-widget', params: { v } }) },
  ];

  return (
    <MarkingPanel title={toast ?? label} on={colors.size === 1 ? ([...colors][0] ?? null) : null} marked={[...colors].some(Boolean)} onPick={(key) => void highlight(key)} onClear={clearSelection} onHeight={(height) => panelHeight.set(() => height)}>
      <View style={styles.words}>
        <Button title="Ask AI" icon="questions" iconColor={c.gold} variant="secondary" onPress={() => router.push({ pathname: '/send', params: { v, t: translation } })} style={styles.word} />
        <Button title="Note" icon="note" iconColor={c.gold} variant="secondary" onPress={() => router.push({ pathname: '/note', params: { a } })} style={styles.word} />
        <RoundButton icon="mic" iconColor={c.gold} size={54} label="Record a note or a prayer" onPress={() => router.push({ pathname: '/note', params: { a, record: '1' } })} />
      </View>
      <AroundVerses verses={verses} />

      <View style={styles.tools}>
        {tools.map((t) => (
          <Press key={t.label} accessibilityLabel={t.spoken ?? t.label} onPress={t.onPress} style={styles.tool}>
            <Icon name={t.icon} size={23} />
            <Txt v="note" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={cap.chrome} style={styles.name}>
              {t.label}
            </Txt>
          </Press>
        ))}
      </View>
    </MarkingPanel>
  );
}

const styles = StyleSheet.create({
  // small enough for "Interlinear" and "Cross-refs" to match the rest on most phones
  name: { fontSize: 12.5, lineHeight: 16, textAlign: 'center', paddingHorizontal: 2 },
  words: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  word: { flex: 1, paddingHorizontal: 8 },
  tools: { flexDirection: 'row', flexWrap: 'wrap' },
  tool: { width: '25%', alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 56 },
});
