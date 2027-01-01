import { ABOUT_NOTES, BUILT_IN, type Source } from '@bible-cli/scripture/credits';
import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Mark } from '@/components/brand';
import { Txt } from '@/components/Txt';
import { Group, LinkText, pageWidth, PushedHeader, SectionLabel } from '@/components/ui';
import { openPack, PACKS, packStates, type PackId } from '@/data/packs';
import { useStore } from '@/lib/store';
import { useTheme } from '@/theme/ThemeProvider';

/** The rest comes from the data itself: every pack carries its sources table. */
export default function About() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const states = useStore(packStates);
  const [sources, setSources] = useState<readonly Source[]>(BUILT_IN);
  useEffect(() => {
    (async () => {
      const seen = new Map<string, Source>();
      for (const id of Object.keys(PACKS) as PackId[]) {
        if (states[id].status !== 'installed') continue;
        try {
          const db = await openPack(id);
          for (const s of await db.getAllAsync<Source>('SELECT source_id, title, url, license, attribution FROM sources')) seen.set(s.source_id, s);
        } catch {
          /* pack not readable yet */
        }
      }
      setSources([...seen.values(), ...BUILT_IN]);
    })();
  }, [states]);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader title="About & licenses" />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 48 }]}>
        <View style={{ paddingHorizontal: 26, paddingTop: 14 }}>
          <Mark width={132} />
          <Txt v="h1" heading style={{ marginTop: 16 }}>
            Bible CLI
          </Txt>
          <Txt style={{ marginTop: 6 }}>
            A free, offline Bible with Greek and Hebrew one press away, made by Divine Creative Ministries. Every text in the app is public domain or openly licensed.
          </Txt>
        </View>
        <SectionLabel>Data sources & licenses</SectionLabel>
        <Group>
          {sources.map((s, i) => (
            <View key={s.source_id} style={{ marginLeft: 18, paddingRight: 18, paddingVertical: 15, borderBottomWidth: i === sources.length - 1 ? 0 : 1, borderBottomColor: c.line }}>
              <Txt v="name">{s.title}</Txt>
              <Txt v="small" style={{ marginTop: 3 }}>
                {s.license}
              </Txt>
              <Txt v="small" soft style={{ marginTop: 3 }}>
                {s.attribution}
              </Txt>
              <LinkText label={`Open the website for ${s.title}`} onPress={() => void Linking.openURL(s.url)} style={{ marginTop: 6 }}>
                {s.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
              </LinkText>
            </View>
          ))}
        </Group>
        <SectionLabel>Study notes & dictionary</SectionLabel>
        <Group>
          <View style={{ padding: 18, gap: 10 }}>
            {ABOUT_NOTES.map((words) => (
              <Txt key={words} v="small" soft>
                {words}
              </Txt>
            ))}
          </View>
        </Group>
        <SectionLabel>Recordings</SectionLabel>
        <Group>
          <View style={{ padding: 18, gap: 10 }}>
            <Txt v="small" soft>
              The Berean Standard Bible read by Barry Hays, from bereanbible.com. Given to the public domain. Some verses came to us sounding muffled, so we repaired the sound, and we made all of it louder. The voice and the words are his.
            </Txt>
            <Txt v="small" soft>
              The King James Version read by “David”, from openbible.com. Given to the public domain. The publisher doesn’t say who that is, and it’s most likely a computer’s voice. We made it louder too.
            </Txt>
          </View>
        </Group>
        <SectionLabel>Typefaces & icons</SectionLabel>
        <Group>
          <View style={{ padding: 18, gap: 10 }}>
            <Txt v="small" soft>
              Compass Sans, Plot Mono and the icons were drawn for Bible CLI by Divine Creative Ministries.
            </Txt>
            <Txt v="small" soft>
              Literata, Figtree, Inter and Noto Serif Hebrew under the SIL Open Font License 1.1.
            </Txt>
          </View>
        </Group>
      </ScrollView>
    </View>
  );
}
