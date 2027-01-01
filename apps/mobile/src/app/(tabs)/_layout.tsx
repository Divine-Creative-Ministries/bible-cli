import { Redirect, Tabs } from 'expo-router';
import { TabBar } from '@/components/TabBar';
import { useSettings } from '@/data/settings';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Five tabs: Bible · Journal · Questions · Plans · Agents. Settings (versions,
 * reading, privacy, data, about, support) is the button in each tab header.
 */
export default function TabsLayout() {
  const { c } = useTheme();
  const onboarded = useSettings((s) => s.onboarded);
  if (!onboarded) return <Redirect href="/onboarding" />;
  return (
    <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="index" options={{ title: 'Bible' }} />
      <Tabs.Screen name="journal" options={{ title: 'Journal' }} />
      <Tabs.Screen name="questions" options={{ title: 'Questions' }} />
      <Tabs.Screen name="plans" options={{ title: 'Plans' }} />
      <Tabs.Screen name="agents" options={{ title: 'Agents' }} />
    </Tabs>
  );
}
