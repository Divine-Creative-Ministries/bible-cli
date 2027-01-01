/** Something shared with you by link. The key in the link opens it here, and nothing is kept until you say so. */
import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Linking, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SHARED_KINDS, type SharedKind } from '@bible-cli/api-schema';
import { Cursor } from '@/components/brand';
import { SharedPage } from '@/components/shared';
import { Txt } from '@/components/Txt';
import { Button, Empty, LinkText, pageWidth, PushedHeader } from '@/components/ui';
import { settings, useSettings } from '@/data/settings';
import { keepShared, keptFrom, NOT_OPEN, problemLink, type Kept } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { later } from '@/lib/later';
import { usePrayersHidden } from '@/sync/devices';
import { openLink, useOwnLink, type Opened } from '@/sync/links';
import { useTheme } from '@/theme/ThemeProvider';
import { cap } from '@/theme/tokens';

/** Its page in your study. This one is over the whole app, so it closes first. */
function openIt({ kind, id }: Kept) {
  if (router.canGoBack()) router.back();
  else router.replace('/');
  router.push({ pathname: ({ note: '/note', report: '/research/[id]', plan: '/plan/[id]', question: '/question/[id]' } as const)[kind], params: { id } });
}

export default function SharedWithYou() {
  const { c } = useTheme();
  const p = useLocalSearchParams<{ kind: SharedKind; id: string; k?: string }>();
  const onboarded = useSettings((s) => s.onboarded);
  const known = SHARED_KINDS.includes(p.kind) && !!p.id;
  // Once, and not with <Redirect>, which goes again on every render: here and in the tabs underneath, that never ends.
  useEffect(() => {
    if (onboarded && known) return;
    if (known) later.set(() => router.push({ pathname: '/shared', params: p }));
    router.replace(onboarded ? '/' : '/onboarding');
    // what it was opened with
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return onboarded && known ? <Shared key={`${p.id}${p.k}`} kind={p.kind} id={p.id} k={p.k} /> : <View style={{ flex: 1, backgroundColor: c.bg }} />;
}

function Shared({ kind, id, k }: { kind: SharedKind; id: string; k?: string }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<Opened | null>(null);
  const [kept, setKept] = useState<Kept | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const own = useOwnLink(id);
  const prayersHidden = usePrayersHidden();
  const load = useCallback(() => {
    let live = true;
    setOpen(null);
    void Promise.all([openLink(kind, id, k), keptFrom(id).catch(() => null)]).then(([got, had]) => {
      if (!live) return;
      setKept(had);
      setOpen(got);
    });
    return () => {
      live = false;
    };
  }, [kind, id, k]);
  useEffect(load, [load]);

  if (!open)
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <PushedHeader />
        <View accessible accessibilityLabel="Opening what was shared with you" accessibilityLiveRegion="polite" style={styles.opening}>
          <Txt v="title">Opening</Txt>
          <Cursor height={30} />
        </View>
      </View>
    );
  if (open.is !== 'open') {
    const [title, body] = NOT_OPEN[open.is];
    const again = open.is === 'away' || open.is === 'busy';
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <PushedHeader />
        <Empty title={title.replace(/\.$/, '')} body={kept ? `${body} The copy you saved is still in your study.` : body} action={kept ? <Button title="Open your copy" onPress={() => openIt(kept)} /> : again ? <Button title="Try again" onPress={load} /> : undefined} />
      </View>
    );
  }
  const { copy } = open;
  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      // the way one you wrote yourself would start
      const visible = settings.get().notesVisibleDefault && !(copy.kind === 'note' && copy.type === 'prayer' && prayersHidden);
      setKept(await keepShared(id, copy, visible));
      haptic.done();
      AccessibilityInfo.announceForAccessibility('Saved to your study');
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };
  const mine = own ? { kind: own.kind, id: own.of } : kept;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ flex: 1 }}>
        <SharedPage copy={copy} own={!!own}>
          <View style={styles.problem}>
            <Txt v="note" soft>
              {own ? 'This is what people see when they open your link.' : 'Somebody made this with Bible CLI and shared it by link.'}
            </Txt>
            {own ? null : <LinkText onPress={() => void Linking.openURL(problemLink({ kind, id })).catch(() => undefined)}>Report a problem with it</LinkText>}
          </View>
        </SharedPage>
      </View>
      <View style={[styles.bar, { backgroundColor: c.raised, borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={[pageWidth, styles.inBar]}>
          {failed || mine ? (
            <Txt v="small" color={failed ? c.danger : undefined} maxFontSizeMultiplier={cap.title} accessibilityLiveRegion="polite" style={{ flexGrow: 1, flexShrink: 1, flexBasis: 150 }}>
              {failed ? 'It couldn’t be saved. Try again.' : own ? 'You shared this.' : 'It’s in your study.'}
            </Txt>
          ) : null}
          {mine ? <Button small title={own ? 'Open yours' : 'Open your copy'} onPress={() => openIt(mine)} /> : <Button title="Save to my study" icon="plus" disabled={saving} onPress={() => void save()} style={{ flexGrow: 1 }} />}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  opening: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 24, paddingTop: 10 },
  problem: { paddingHorizontal: 24, paddingTop: 34, gap: 4 },
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, paddingHorizontal: 18 },
  inBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
});
