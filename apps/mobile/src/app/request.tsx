import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { OpeningFan } from '@/components/brand';
import { Txt } from '@/components/Txt';
import { Button, pageWidth, Press, PushedHeader, TextField } from '@/components/ui';
import { kvGet, kvSet } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';

const COMMON = ['ESV', 'NIV', 'NASB', 'NLT', 'CSB', 'NKJV', 'LSB', 'NET', 'AMP', 'NRSV'];

/**
 * Request a translation (plan §4). Requests help decide which publishers to
 * approach. Until the shared tally (D1) ships with sign-in, they're kept on
 * the device and sent then — the copy says so.
 */
export default function RequestTranslation() {
  const { c } = useTheme();
  const [picked, setPicked] = useState<string[]>([]);
  const [other, setOther] = useState('');
  const [why, setWhy] = useState('');
  const [sent, setSent] = useState(false);
  const toggle = (t: string) => setPicked((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]));

  const submit = async () => {
    const prev = (await kvGet<Array<Record<string, unknown>>>('translationRequests')) ?? [];
    const keys = [...picked, ...(other.trim() ? [`other:${other.trim()}`] : [])];
    const existing = new Set(prev.map((r) => r.translation_key));
    const add = keys.filter((k) => !existing.has(k)).map((k) => ({ translation_key: k, reason: why.trim() || null, created_at: Date.now(), sent: false }));
    await kvSet('translationRequests', [...prev, ...add]);
    haptic.done();
    setSent(true);
  };

  if (sent)
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, padding: 24, alignItems: 'center', justifyContent: 'center' }}>
        <OpeningFan width={200} />
        <Txt v="h1" heading style={{ marginTop: 24 }}>
          Thanks — noted
        </Txt>
        <Txt soft style={{ textAlign: 'center', marginTop: 8, maxWidth: 400 }}>
          One vote per translation. It’s saved on this device and will be counted when request tallies open with sign-in.
        </Txt>
        <Button title="Done" onPress={() => router.back()} style={{ marginTop: 26, alignSelf: 'stretch' }} />
      </View>
    );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader title="Request a translation" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[pageWidth, { paddingHorizontal: 18, gap: 14, paddingBottom: 48 }]}>
        <Txt soft style={{ paddingHorizontal: 6 }}>
          Requests help us decide which publishers to approach. Licensing isn’t always possible, and licensed versions would be for reading only.
        </Txt>
        <View style={styles.grid}>
          {COMMON.map((t) => {
            const on = picked.includes(t);
            return (
              <Press
                key={t}
                accessibilityRole="checkbox"
                accessibilityLabel={t}
                accessibilityState={{ checked: on }}
                onPress={() => {
                  haptic.pick();
                  toggle(t);
                }}
                style={[styles.opt, { backgroundColor: on ? c.gold : c.card }]}
              >
                <Txt v="ref" color={on ? c.onGold : c.text} style={{ fontSize: 16, lineHeight: 21 }}>
                  {t}
                </Txt>
              </Press>
            );
          })}
        </View>
        <TextField value={other} onChangeText={setOther} placeholder="Other (name or language)" accessibilityLabel="Other, name or language" />
        <TextField value={why} onChangeText={setWhy} placeholder="Why? (optional, one line)" accessibilityLabel="Why? Optional, one line" maxLength={140} />
        <Button title="Send request" onPress={submit} disabled={!picked.length && !other.trim()} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opt: { minWidth: 76, minHeight: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
});
