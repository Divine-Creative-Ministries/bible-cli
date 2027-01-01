/** A newer Bible CLI is out: the card that says so, the button that gets it, and the page for a version that can't go on. */
import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '@/data/settings';
import type { Update } from '@/lib/update';
import { getUpdate, later, lookForUpdate, MY_VERSION, useUpdate } from '@/sync/update';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { cap, motion, radius } from '@/theme/tokens';
import { Mark } from './brand';
import { Txt } from './Txt';
import { Button, Row } from './ui';

const get = async (u: Update) => {
  if (!(await getUpdate(u))) Alert.alert('Couldn’t open it from here', 'Open the app you got Bible CLI from, find it there, and tap Update.');
};

/** Where the tip for new people goes, and like that it's over once it's answered. The page behind it still scrolls. */
export function UpdateCard({ update, bottom }: { update: Update; bottom: number }) {
  return (
    <Field field="night">
      <Animated.View entering={FadeInDown.duration(motion.base)} exiting={FadeOut.duration(motion.quick)} pointerEvents="box-none" style={[styles.row, { bottom }]}>
        <Inside update={update} />
      </Animated.View>
    </Field>
  );
}

function Inside({ update }: { update: Update }) {
  const { c } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: c.bg }]}>
      <View style={styles.top}>
        <Txt v="h2" accessibilityRole="header" maxFontSizeMultiplier={cap.title} style={{ flex: 1 }}>
          There’s a new Bible CLI
        </Txt>
        <Mark width={46} />
      </View>
      {update.news.length ? (
        <View style={{ gap: 4 }}>
          {update.news.map((n) => (
            <View key={n} style={styles.new}>
              <Txt color={c.gold} maxFontSizeMultiplier={cap.title} accessibilityElementsHidden importantForAccessibility="no">
                –
              </Txt>
              <Txt maxFontSizeMultiplier={cap.title} style={{ flex: 1 }}>
                {n}
              </Txt>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.acts}>
        <Button title="Update" variant="gold" small onPress={() => void get(update)} />
        <Button title="Later" variant="secondary" small label="Later. It stays in Settings" onPress={() => later(update)} />
      </View>
    </View>
  );
}

/** For something an agent made that this version can't draw. */
export function UpdateToSee() {
  const update = useUpdate();
  const [busy, setBusy] = useState(false);
  const look = async () => {
    if (update) return get(update);
    setBusy(true);
    const found = await lookForUpdate().catch(() => undefined);
    setBusy(false);
    if (found) return get(found);
    if (found === null) Alert.alert('No newer version yet', 'It shows here as soon as you have a version that can draw it.');
    else Alert.alert('Couldn’t look for a new version', 'Check your connection, then try again.');
  };
  return <Button title="Update to see this" variant="secondary" small disabled={busy} onPress={() => void look()} style={{ alignSelf: 'flex-start', marginTop: 8 }} />;
}

/** At the top of Settings, for as long as there's a newer one. Later only puts the card away. */
export function UpdateRow() {
  const { c } = useTheme();
  const update = useUpdate();
  if (!update) return null;
  return <Row title="Update Bible CLI" subtitle="A new version is ready" icon="download" right={<View style={[styles.dot, { backgroundColor: c.gold }]} />} onPress={() => void get(update)} chevron />;
}

/** Which one you have, for anyone who asks us for help. A tap looks for a newer one. */
export function VersionRow() {
  const update = useUpdate();
  const [said, setSaid] = useState<string | null>(null);
  const look = () => {
    setSaid('Looking…');
    lookForUpdate().then(
      () => setSaid(null),
      () => setSaid('Couldn’t reach biblecli.org. Try again in a while.'),
    );
  };
  const checked = useSettings((s) => s.updateChecked);
  return <Row title={`Version ${MY_VERSION}`} subtitle={said ?? (update ? 'A newer one is ready' : checked ? 'The newest one' : 'Look for a newer one')} icon="phone" onPress={look} />;
}

/** Only when going on would lose something. There's no way past it, so it says what's safe. */
export function TooOld({ update }: { update: Update }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.old, { backgroundColor: c.bg, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.oldIn}>
        <Mark width={84} />
        <Txt v="h1" accessibilityRole="header" style={{ marginTop: 8 }}>
          Time to update
        </Txt>
        <Txt>This version of Bible CLI is too old to keep your study safe. Everything you’ve written is still on this phone, and it’s there when the new version opens.</Txt>
        <Button title="Update" onPress={() => void get(update)} style={{ marginTop: 10 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { position: 'absolute', left: 18, right: 18, alignItems: 'center' },
  card: { borderRadius: radius.xl, padding: 20, gap: 10, width: '100%', maxWidth: 440 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  new: { flexDirection: 'row', gap: 9 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 4 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  old: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 },
  oldIn: { width: '100%', maxWidth: 440, gap: 12 },
});
