/** A link to a page this app doesn't have: one with a mistake in it, or from a newer version. */
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Empty, PushedHeader } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

export default function NotFound() {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader />
      <Empty title="This link doesn’t lead anywhere" body="There may be a mistake in it, or it needs a newer version of the app." action={<Button title="Open the Bible" onPress={() => router.replace('/')} />} />
    </View>
  );
}
