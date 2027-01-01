/**
 * The Hebrew and Greek words an English one stands for. In search it's a row of the ones used most;
 * the lexicon has all of them, in any translation.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { lookUp, type Behind, type LookUp } from '@/data/lexicon';
import { TRANSLATIONS, type TranslationId } from '@/data/packs';
import type { Kin } from '@/data/words';
import { hang } from '@/lib/greek';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, radius, TOUCH } from '@/theme/tokens';
import { Txt } from '../Txt';
import { LinkText, Press } from '../ui';

/** With what was looked up, so an old answer isn't shown for a new word. */
export type Looked = LookUp & { of: string };

/** Looks a word up as it's typed. Null while there's nothing to look up. */
export function useLookUp(word: string, translation: TranslationId): Looked | null {
  const term = word.trim();
  const of = `${translation} ${term}`;
  const [got, setGot] = useState<Looked | null>(null);
  useEffect(() => {
    if (term.length < 2 || /\s/.test(term)) return setGot(null);
    let live = true;
    const t = setTimeout(() => void lookUp(term, translation).then((r) => live && setGot({ of, ...r }), () => live && setGot(null)), 70);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [term, translation, of]);
  return term.length < 2 ? null : got;
}

export const isGreek = (strongs: string) => strongs.startsWith('G');
export const openWord = (strongs: string, t: TranslationId, english?: string) => {
  haptic.pick();
  router.push({ pathname: '/word', params: { s: strongs, t, ...(english ? { e: english } : {}) } });
};
export const forms = (b: Behind) => b.said.map((s) => `${s.word} ${s.count.toLocaleString()}`).join(', ');

const FIRST = 8;

/** In search, before the verses. Nothing when the word has nothing behind it anywhere. */
export function BehindRow({ word, translation, found }: { word: string; translation: TranslationId; found: Looked | null }) {
  const { c } = useTheme();
  if (!found) return null;
  const { behind, written, counts } = found;
  const all = (t: TranslationId = translation) => {
    haptic.pick();
    router.push({ pathname: '/lexicon', params: { q: word, t } });
  };
  const other = TRANSLATIONS.filter((t) => t !== translation).sort((a, b) => counts[b] - counts[a])[0]!;
  if (!behind.length && !written.length) {
    if (!counts[other]) return null;
    return (
      <LinkText onPress={() => all(other)} style={styles.alone}>
        {`The ${other} has “${word}” for ${counts[other]} Hebrew and Greek ${counts[other] === 1 ? 'word' : 'words'}`}
      </LinkText>
    );
  }
  const tile = (k: Kin, count?: number) => {
    const greek = isGreek(k.strongs);
    const { word: lemma, room } = hang(k.lemma, 22);
    return (
      <Press
        key={k.strongs}
        accessibilityLabel={`${greek ? 'Greek' : 'Hebrew'}, ${k.translit}, ${k.means}${count ? `, ${count} times` : ''}`}
        accessibilityHint="Opens this word"
        onPress={() => openWord(k.strongs, translation, count ? word : undefined)}
        style={[styles.tile, { backgroundColor: c.card }]}
      >
        <Text style={[room, { fontFamily: greek ? fonts.greek : fonts.hebrew, fontSize: greek ? 21 : 24, lineHeight: 36, color: c.link }]}>{lemma}</Text>
        <Txt v="note" numberOfLines={1}>
          {k.means}
        </Txt>
        <Txt v="note" soft numberOfLines={1}>
          <Text style={{ fontFamily: fonts.bodyItalic }}>{k.translit}</Text>
          {count ? ` · ${count.toLocaleString()}` : ''}
        </Txt>
      </Press>
    );
  };
  return (
    <View style={{ marginBottom: 14 }}>
      <View style={styles.top}>
        <Txt v="name" heading style={{ flex: 1 }}>
          {behind.length ? `Hebrew and Greek for “${word}”` : 'In Hebrew and Greek'}
        </Txt>
        {behind.length ? <LinkText onPress={() => all()} style={{ alignSelf: 'center' }} label={`See all ${behind.length} words for ${word}`}>{behind.length > 1 ? `All ${behind.length}` : 'More'}</LinkText> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.row}>
        {written.map((k) => tile(k))}
        {behind.slice(0, FIRST).map((b) => tile(b, b.count))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  alone: { marginHorizontal: 24, marginBottom: 8, minHeight: TOUCH },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 24, minHeight: TOUCH },
  row: { gap: 8, paddingHorizontal: 18 },
  tile: { borderRadius: radius.m, minHeight: TOUCH, paddingVertical: 8, paddingHorizontal: 14, maxWidth: 200, minWidth: 92 },
});
