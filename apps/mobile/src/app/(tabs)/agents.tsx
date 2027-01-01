import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { ActivityRow, IconScatter } from '@/components/agents';
import { useChanges } from '@/components/changes';
import { Icon } from '@/components/Icon';
import { AgentIcon } from '@/components/ProviderIcon';
import { Txt } from '@/components/Txt';
import { Button, Group, LinkText, pageWidth, Press, Row, SectionLabel, TabTitle, useTabBarSpace } from '@/components/ui';
import { updateSettings, useSettings } from '@/data/settings';
import { agentLine, since } from '@/lib/agentWords';
import type { Seen } from '@/lib/seen';
import { useRevision, useStore } from '@/lib/store';
import { agentsStore, catchUp, loadAgents, useAgentFeed } from '@/sync/agents';
import { useAgreed, usePrayersHidden } from '@/sync/devices';
import { linkState, withdrawing } from '@/sync/gateway';
import { useSeen } from '@/sync/seen';
import { recentShares, type SentShare } from '@/sync/shares';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

const SHOWN = 6;

/** Under "Sharing the passage you're on", or why not. */
const PAGE: Record<Seen, string> = {
  none: 'Starts once an agent is connected and you’ve agreed',
  off: 'You’ve turned it off',
  ask: 'Starts once you agree to let them read your study',
  hidden: 'It’s turned off for each of them',
  live: 'So “this verse” means the one in front of you',
  offline: 'Paused while you’re offline',
  error: 'Paused. It couldn’t be shared just now',
};

export default function Agents() {
  const { c } = useTheme();
  const link = useStore(linkState);
  const { agents, activity, pending, offline } = useStore(agentsStore);
  const consent = useAgreed();
  const late = useStore(withdrawing);
  const { seen } = useSeen();
  const notesVisible = useSettings((s) => s.notesVisibleDefault);
  const prayersHidden = usePrayersHidden();
  const bottom = useTabBarSpace();
  const front = useIsFocused();
  const linked = link.status === 'linked';
  const some = !!agents?.length;
  useAgentFeed(front && some);
  useFocusEffect(
    useCallback(() => {
      void loadAgents().catch(() => undefined);
    }, []),
  );
  const [sent, setSent] = useState<SentShare[]>([]);
  const sentRev = useRevision('shares');
  useEffect(() => {
    recentShares().then(setSent);
  }, [sentRev, linked]);
  const [pulling, setPulling] = useState(false);
  const changes = useChanges();

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TabTitle title="Agents" actions={some ? [{ icon: 'plus', label: 'Connect an AI', onPress: () => router.push('/connect'), solid: true }] : []} />
      <ScrollView
        contentContainerStyle={[pageWidth, { paddingBottom: bottom, paddingTop: 6 }]}
        refreshControl={
          some ? (
            <RefreshControl
              refreshing={pulling}
              tintColor={c.text2}
              onRefresh={async () => {
                setPulling(true);
                await Promise.all([loadAgents().catch(() => undefined), catchUp()]);
                setPulling(false);
              }}
            />
          ) : undefined
        }
      >
        {!some ? (
          <Field field="gold">
            <Hero />
          </Field>
        ) : null}

        {pending ? (
          <Field field="gold">
            <Waiting n={pending} />
          </Field>
        ) : null}

        {offline && linked ? (
          <Txt v="small" soft style={styles.offline}>
            Can’t reach Bible CLI right now, so this may be out of date.
          </Txt>
        ) : null}

        {some ? (
          <>
            <SectionLabel>Connected</SectionLabel>
            <Group>
              {agents.map((a, i) => (
                <Row
                  key={a.id}
                  title={a.name}
                  subtitle={agentLine(a)}
                  left={<AgentIcon name={a.name} size={42} />}
                  onPress={() => router.push({ pathname: '/agent/[id]', params: { id: a.id } })}
                  chevron
                  last={i === agents.length - 1}
                />
              ))}
            </Group>

            <SectionLabel right={activity.length > SHOWN ? <LinkText onPress={() => router.push({ pathname: '/agent/[id]', params: { id: 'all' } })}>See all</LinkText> : null}>What they did</SectionLabel>
            <Group>
              {activity.length ? (
                activity.slice(0, SHOWN).map((e, i, all) => <ActivityRow key={e.seq} event={e} agent={agents.find((a) => a.id === e.agent_id) ?? null} last={i === all.length - 1} />)
              ) : (
                <Row title="Nothing yet" subtitle={`Give ${agents[0]!.name} something to do, and every command it runs is listed here`} icon="agents" onPress={() => router.push({ pathname: '/try/[id]', params: { id: agents[0]!.id } })} chevron last />
              )}
            </Group>
            <Txt v="note" soft style={styles.foot}>
              The list keeps the command, never what was asked or answered.
            </Txt>
          </>
        ) : null}

        {changes?.length ? (
          <Group style={{ marginTop: 14 }}>
            <Row title="What they changed" subtitle={changes[0]!.undone ? `${changes[0]!.title}, undone` : changes[0]!.title} icon="pen" onPress={() => router.push('/changes')} chevron last />
          </Group>
        ) : null}

        {sent.length ? (
          <>
            <SectionLabel>Sent</SectionLabel>
            <Group>
              {sent.slice(0, 5).map((s, i, all) => (
                <Row key={s.id} title={s.title} subtitle={`To ${s.agent} · ${since(s.at)}`} left={<AgentIcon name={s.agent} size={30} />} onPress={() => router.push({ pathname: '/sent/[id]', params: { id: s.id } })} chevron last={i === all.length - 1} />
              ))}
            </Group>
          </>
        ) : null}

        <SectionLabel>What they can see</SectionLabel>
        <Group>
          <Row
            title={seen === 'live' ? 'Sharing the passage you’re on' : 'Not sharing the passage you’re on'}
            subtitle={PAGE[seen]}
            icon={seen === 'live' ? 'live' : 'eyeOff'}
            onPress={() => router.push('/sharing')}
            chevron
          />
          <Row
            title={consent ? 'Agents may read my study' : late ? 'Agents may still read my study' : 'Agents can’t read my study'}
            subtitle={consent ? 'Notes, highlights, questions, plans and history' : late ? 'You’ve withdrawn consent, but Bible CLI can’t be reached yet' : 'Notes, highlights, questions, plans and history stay here'}
            icon={consent ? 'shieldCheck' : late ? 'clock' : 'shieldOff'}
            onPress={() => router.push(consent || late ? '/settings' : '/consent')}
            chevron
          />
          <Row
            title={notesVisible ? 'New notes start visible' : 'New notes start hidden'}
            subtitle={notesVisible ? (prayersHidden ? 'Prayers start hidden. You can change any note.' : 'Prayers too. You can hide any note.') : 'You can change any note.'}
            icon={notesVisible ? 'eye' : 'eyeOff'}
            onPress={() => updateSettings({ notesVisibleDefault: !notesVisible })}
            last
          />
        </Group>

        <SectionLabel>More</SectionLabel>
        <Group>
          <Row title="What an agent can do" subtitle="A short tour, and how your study is kept" icon="agents" onPress={() => router.push('/tour')} chevron />
          <Row title="Enter a code" subtitle="When a page is asking to connect" icon="keypad" onPress={() => router.push('/approve')} chevron />
          <Row title="Your devices" subtitle="The same agents and study on your phones and computers" icon="computer" onPress={() => router.push('/devices')} chevron last />
        </Group>
      </ScrollView>
    </View>
  );
}

function Hero() {
  const { c } = useTheme();
  return (
    <View style={[styles.hero, { backgroundColor: c.name === 'gold' ? c.bg : c.card }]}>
      <IconScatter names={['Claude', 'ChatGPT', 'Gemini', 'Grok Bot', 'Hermes']} size={58} />
      <Txt v="title" heading style={{ marginTop: 14 }}>
        Study with the AI you already use
      </Txt>
      <Txt style={{ marginTop: 8 }}>It looks up the actual text, Greek and Hebrew included, and saves what it finds back here with its name on it. If you agree, it sees the passage you’re on too.</Txt>
      <Button title="Connect yours" icon="plus" onPress={() => router.push('/connect')} style={{ marginTop: 20 }} />
      <LinkText onPress={() => router.push('/tour')} style={{ alignSelf: 'center', marginTop: 16 }}>
        See how it works
      </LinkText>
    </View>
  );
}

function Waiting({ n }: { n: number }) {
  const { c } = useTheme();
  return (
    <Press onPress={() => router.push('/approvals')} accessibilityLabel={`${n} waiting for your OK`} dip={0.985} style={[styles.waiting, { backgroundColor: c.name === 'gold' ? c.bg : c.card }]}>
      <Txt v="title" style={{ minWidth: 34, textAlign: 'center' }}>
        {n}
      </Txt>
      <View style={{ flex: 1 }}>
        <Txt v="h3">Waiting for your OK</Txt>
        <Txt v="small">Read {n === 1 ? 'it' : 'them'}, then say yes or no</Txt>
      </View>
      <Icon name="right" size={20} />
    </Press>
  );
}

const styles = StyleSheet.create({
  hero: { marginHorizontal: 14, paddingVertical: 24, paddingHorizontal: 22, borderRadius: radius.sheet, overflow: 'hidden' },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 14, marginTop: 4, paddingVertical: 15, paddingHorizontal: 20, borderRadius: radius.l },
  offline: { marginHorizontal: 26, marginTop: 10 },
  foot: { marginHorizontal: 26, marginTop: 10 },
});
