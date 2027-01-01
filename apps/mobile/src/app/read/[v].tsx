/**
 * Where the widgets and the links to passages lead. With `to`, it's a passage to
 * look at; without, it's your place to pick up. A link from a chat can ask for
 * more: the passage with its interlinear or its cross-references open over it, or
 * read aloud.
 */
import { useEffect } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { resumeAt } from '@/components/reader/travel';
import { settings } from '@/data/settings';
import { toPassage } from '@/lib/goTo';
import { later } from '@/lib/later';
import { useTheme } from '@/theme/ThemeProvider';

export default function Read() {
  const { c } = useTheme();
  const { v, to, look, word, listen: aloud } = useLocalSearchParams<{ v: string; to?: string; look?: string; word?: string; listen?: string }>();
  useEffect(() => {
    const verse = Number(v);
    if (!Number.isInteger(verse) || verse < 1_001_000 || verse > 66_999_999) return router.replace('/');
    const go = () => (to ? void toPassage({ start: verse, end: Number(to) || verse, look, word, listen: aloud === '1' }) : resumeAt(verse));
    if (settings.get().onboarded) return go();
    later.set(go);
    router.replace('/onboarding');
  }, [v, to, look, word, aloud]);
  return <View style={{ flex: 1, backgroundColor: c.bg }} />;
}
