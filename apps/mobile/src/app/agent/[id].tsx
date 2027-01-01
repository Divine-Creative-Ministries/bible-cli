/** One agent: what it can read, how it saves, everything it ran, and the way out. `all` is every agent's log. */
import React, { useState } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccessKey, AgentPatch, ConnectedAgent } from '@bible-cli/api-schema';
import { ActivityRow } from '@/components/agents';
import { useChanges } from '@/components/changes';
import { Icon } from '@/components/Icon';
import { AgentIcon } from '@/components/ProviderIcon';
import { Txt } from '@/components/Txt';
import { Button, Group, LinkText, pageWidth, Press, PushedHeader, Row, SectionLabel, Segmented, Toggle } from '@/components/ui';
import { type ACCESS, doesOf, modeOf, MODES, readsOf, since } from '@/lib/agentWords';
import { providerNamed } from '@bible-cli/study/providers';
import { useStore } from '@/lib/store';
import { agentsStore, disconnectAgent, patchAgent, useAgentFeed } from '@/sync/agents';
import { useAgreed } from '@/sync/devices';
import { trouble } from '@/sync/gateway';
import { useTheme } from '@/theme/ThemeProvider';
import { TOUCH } from '@/theme/tokens';

export default function AgentScreen() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { agents, activity } = useStore(agentsStore);
  useAgentFeed(useIsFocused());
  const all = id === 'all';
  const agent = agents?.find((a) => a.id === id) ?? null;
  const log = all ? activity : activity.filter((e) => e.agent_id === id);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader title={all ? 'What they did' : undefined} />
      <FlatList
        data={log}
        keyExtractor={(e) => String(e.seq)}
        contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}
        ListHeaderComponent={agent ? <Details agent={agent} /> : undefined}
        renderItem={({ item, index }) => (
          <View style={[styles.log, { backgroundColor: c.card }, index === 0 && styles.top, index === log.length - 1 && styles.bottom]}>
            <ActivityRow event={item} agent={all ? (agents?.find((a) => a.id === item.agent_id) ?? null) : undefined} last={index === log.length - 1} />
          </View>
        )}
        ListEmptyComponent={
          <Group>
            <Row title="Nothing yet" subtitle="Every command it runs is listed here as it happens" icon="agents" last />
          </Group>
        }
        ListFooterComponent={agent ? <Leave agent={agent} /> : undefined}
      />
    </View>
  );
}

function Details({ agent }: { agent: ConnectedAgent }) {
  const { c } = useTheme();
  const consent = useAgreed();
  const [problem, setProblem] = useState<string | null>(null);
  const changes = useChanges(agent.id);
  const change = (p: AgentPatch) => {
    setProblem(null);
    patchAgent(agent.id, p).catch((e) => setProblem(trouble(e)));
  };
  const provider = providerNamed(agent.name);
  const row = (a: (typeof ACCESS)[number], last: boolean) => (
    <Row key={a.key} title={a.label} subtitle={a.says} last={last} right={<Toggle value={agent.data_access[a.key]} onValueChange={(v) => change({ data_access: { [a.key]: v } as Partial<Record<AccessKey, boolean>> })} label={a.label} />} />
  );
  const rows = (of: typeof ACCESS) => of.map((a, i) => row(a, i === of.length - 1));
  const does = doesOf(agent.mode, consent);
  return (
    <>
      <View style={styles.who}>
        <AgentIcon name={agent.name} size={78} />
        <Txt v="title" heading style={{ textAlign: 'center', marginTop: 14 }}>
          {agent.name}
        </Txt>
        <Txt v="small" soft style={{ textAlign: 'center' }}>
          {[agent.domain, `Connected ${new Date(agent.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`, agent.last_used_at ? `used ${since(agent.last_used_at)}` : 'not used yet'].filter(Boolean).join(' · ')}
        </Txt>
      </View>
      {provider?.chat ? <Button title={`Ask ${agent.name} something`} icon="send" onPress={() => router.push({ pathname: '/send', params: { to: provider.id } })} style={{ marginHorizontal: 14 }} /> : null}
      <Group style={{ marginTop: 14 }}>
        {agent.pending ? <Row title={`${agent.pending} waiting for your OK`} icon="clock" onPress={() => router.push('/approvals')} chevron /> : null}
        {changes?.length ? <Row title="What it changed" subtitle={changes.length === 1 ? '1 change, and you can undo it' : `${changes.length} changes, and you can undo them`} icon="pen" onPress={() => router.push({ pathname: '/changes', params: { agent: agent.id } })} chevron /> : null}
        <Row title="Things to try" subtitle="Ask it, then watch it work" icon="message" onPress={() => router.push({ pathname: '/try/[id]', params: { id: agent.id } })} chevron last />
      </Group>

      <SectionLabel>What it can do</SectionLabel>
      <View style={{ paddingHorizontal: 14 }}>
        <Segmented options={MODES.map(({ value, label }) => ({ value, label }))} value={agent.mode} onChange={(mode) => change({ mode })} />
        <Txt v="small" soft style={{ marginTop: 10, paddingHorizontal: 12 }}>
          {modeOf(agent.mode).says}
          {agent.mode === 'full' && agent.daily_limit ? ` After ${agent.daily_limit} in a day, the rest wait for you.` : ''}
        </Txt>
      </View>
      {does.length ? <Group style={{ marginTop: 14 }}>{rows(does)}</Group> : null}

      <SectionLabel>What it can read</SectionLabel>
      <Group>{rows(readsOf(false))}</Group>
      {consent ? (
        <Group style={{ marginTop: 10 }}>{rows(readsOf(true))}</Group>
      ) : (
        <Group style={{ marginTop: 10 }}>
          <Row title="Your study stays private" subtitle="The page you’re on, your notes, highlights, questions, plans and history can’t be read until you agree to it." icon="lock" last />
          <LinkText onPress={() => router.push('/consent')} style={{ marginLeft: 57, marginBottom: 14, marginTop: -6 }}>
            Read about sharing it
          </LinkText>
        </Group>
      )}
      {problem ? (
        <Txt v="small" color={c.danger} accessibilityLiveRegion="assertive" style={{ marginHorizontal: 26, marginTop: 12 }}>
          {problem}
        </Txt>
      ) : null}
      <SectionLabel>What it did</SectionLabel>
    </>
  );
}

function Leave({ agent }: { agent: ConnectedAgent }) {
  const { c } = useTheme();
  const leave = () =>
    Alert.alert(`Disconnect ${agent.name}?`, 'It’s signed out right away and can’t read or save anything. What it already saved stays in your journal.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Disconnect',
        style: 'destructive',
        onPress: () =>
          disconnectAgent(agent.id)
            .then(() => router.back())
            .catch((e) => Alert.alert('Still connected', trouble(e))),
      },
    ]);
  return (
    <Press onPress={leave} style={styles.leave}>
      <Icon name="unlink" size={19} color={c.danger} />
      <Txt v="label" color={c.danger}>
        Disconnect {agent.name}
      </Txt>
    </Press>
  );
}

const styles = StyleSheet.create({
  who: { alignItems: 'center', paddingHorizontal: 24, paddingBottom: 18, gap: 3 },
  log: { marginHorizontal: 14 },
  top: { borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  bottom: { borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  leave: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: TOUCH, alignSelf: 'center', paddingHorizontal: 16, marginTop: 26 },
});
