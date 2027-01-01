/**
 * Where the links agents give lead, and the codes on a computer's screen
 * (lib/linkIn.ts). `to` is the page, which opens on its own: what the link before
 * this one opened makes way for it, so going back and forth between a chat and
 * the app doesn't pile them up.
 */
import { useEffect } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { clearTheWay } from '@/components/reader/travel';
import { settings } from '@/data/settings';
import { later } from '@/lib/later';
import { useTheme } from '@/theme/ThemeProvider';

const PAGES = /^\/(note|research|question|plans|my-widget|approvals|deleted|legend|approve|add-device|devices|search)\b/;

export default function Open() {
  const { c } = useTheme();
  const { to } = useLocalSearchParams<{ to?: string }>();
  useEffect(() => {
    if (!to || !PAGES.test(to)) return router.replace('/');
    const go = () => void clearTheWay().then(() => router.push(to as Href));
    if (settings.get().onboarded) return go();
    later.set(go);
    router.replace('/onboarding');
  }, [to]);
  return <View style={{ flex: 1, backgroundColor: c.bg }} />;
}
