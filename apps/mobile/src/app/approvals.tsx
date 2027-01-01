/** Saves waiting for a yes, with everything each one would write. */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sizeFor, WIDGET_BOX, type PendingItem, type WidgetDesign } from '@bible-cli/api-schema';
import { AnswerText } from '@/components/AnswerText';
import { Icon } from '@/components/Icon';
import { AgentIcon } from '@/components/ProviderIcon';
import { Txt } from '@/components/Txt';
import { Button, Empty, LinkText, pageWidth, PushedHeader } from '@/components/ui';
import { WidgetPreview } from '@/components/WidgetPreview';
import { KIND, since } from '@/lib/agentWords';
import { haptic } from '@/lib/haptics';
import { plainRef } from '@/lib/names';
import { useStore } from '@/lib/store';
import { useWidgetFaces } from '@/lib/useWidgetFaces';
import { act, agentsStore, loadPending } from '@/sync/agents';
import { trouble } from '@/sync/gateway';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

export default function Approvals() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const pending = useStore(agentsStore, (s) => s.pending);
  const [items, setItems] = useState<PendingItem[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const load = useCallback(() => loadPending().then(setItems, (e) => setProblem(trouble(e))), []);
  useEffect(() => {
    void load();
  }, [load, pending]);
  const decide = async (it: PendingItem, yes: boolean) => {
    setProblem(null);
    try {
      await act(it.id, yes ? 'approve' : 'reject');
      (yes ? haptic.done : haptic.pick)();
      setItems((all) => all?.filter((x) => x.id !== it.id) ?? null);
    } catch (e) {
      setProblem(trouble(e));
      void load();
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader title="Waiting for your OK" />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40, gap: 12, paddingTop: 6 }]}>
        {problem ? (
          <Txt v="small" color={c.danger} accessibilityLiveRegion="assertive" style={{ marginHorizontal: 26 }}>
            {problem}
          </Txt>
        ) : null}
        {!items && !problem ? <ActivityIndicator color={c.text} style={{ marginTop: 60 }} accessibilityLabel="Loading" /> : null}
        {items?.length === 0 ? <Empty title="All caught up" body="When an agent that asks first wants to save or change something, it waits here." /> : null}
        {items?.map((it) => <Item key={it.id} it={it} onDecide={(yes) => decide(it, yes)} />)}
      </ScrollView>
    </View>
  );
}

const LONG = 420;
function Item({ it, onDecide }: { it: PendingItem; onDecide: (yes: boolean) => Promise<void> }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const long = (it.body?.length ?? 0) > LONG;
  const choose = async (yes: boolean) => {
    setBusy(true);
    await onDecide(yes);
    setBusy(false); // still here only if it didn't go through
  };
  return (
    <View style={[styles.card, { backgroundColor: c.card }]}>
      <View style={styles.head}>
        <AgentIcon name={it.agent_name} size={34} />
        <View style={{ flex: 1 }}>
          <Txt v="name">{it.agent_name}</Txt>
          <Txt v="note" soft>
            {it.blocks ? 'Report' : KIND[it.kind]} · {since(it.created_at)}
            {it.reason === 'daily_limit' ? ' · over today’s limit' : ''}
          </Txt>
        </View>
      </View>
      {/* something saved without a title is titled with its own first words */}
      {it.kind !== 'edit' && it.body?.startsWith(it.title.replace(/…$/, '')) ? null : (
        <Txt v="h3" style={{ marginTop: 14 }}>
          {it.title}
        </Txt>
      )}
      {/* a change has its verses in its name */}
      {it.refs.length && it.kind !== 'edit' ? (
        <Txt v="ref" soft style={{ marginTop: 8 }}>
          {it.refs.map(plainRef).join(' · ')}
        </Txt>
      ) : null}
      {it.folder ? (
        <View style={styles.folder}>
          <Icon name="folder" size={17} color={c.text2} />
          <Txt v="small" soft style={{ flex: 1 }}>
            Goes in {it.folder}
          </Txt>
        </View>
      ) : null}
      {it.widget ? <Drawn design={it.widget} /> : null}
      {it.blocks ? (
        <Button variant="secondary" icon="note" title="Look at the report" onPress={() => router.push({ pathname: '/research/[id]', params: { id: it.id, waiting: '1' } })} style={{ marginTop: 14 }} />
      ) : it.body ? (
        <View style={[{ marginTop: 10 }, it.kind === 'edit' && [styles.would, { borderLeftColor: c.line }]]}>
          <AnswerText md={long && !open ? `${it.body.slice(0, LONG).trimEnd()}…` : it.body} />
          {long ? (
            <LinkText onPress={() => setOpen(!open)} style={{ marginTop: 8 }}>
              {open ? 'Show less' : 'Read all of it'}
            </LinkText>
          ) : null}
        </View>
      ) : null}
      <View style={styles.actions}>
        <Button title={it.kind === 'edit' ? 'Do it' : 'Keep it'} icon="check" disabled={busy} onPress={() => void choose(true)} style={{ flex: 1 }} />
        <Button variant="outline" title="Turn down" disabled={busy} onPress={() => void choose(false)} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

/** What you'd be saying yes to, as it would look. The words under it say the rest: a widget can be put away smaller than it is here. */
function Drawn({ design }: { design: WidgetDesign }) {
  const faces = useWidgetFaces([design]);
  const [room, setRoom] = useState(useWindowDimensions().width - 28 - 38);
  const face = faces?.[0];
  const size = face && Platform.OS === 'ios' ? sizeFor(face) : 'medium';
  const [w, h] = WIDGET_BOX[size];
  const width = Math.min(room, w);
  return (
    <View onLayout={(e) => setRoom(e.nativeEvent.layout.width)} style={{ marginTop: 14, alignItems: 'center', minHeight: (width / w) * h }}>
      {face ? <WidgetPreview face={face} size={size} width={width} live /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 14, borderRadius: radius.l, padding: 19 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  folder: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8 },
  // what a change would do, set apart from what it's called
  would: { borderLeftWidth: 3, paddingLeft: 13 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 18 },
});
