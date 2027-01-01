/**
 * Try it with your own agent. Each card is a real message for it, and each one is
 * ticked off when the agent has really run what it's about, from the same log the
 * Agents tab shows. Nothing here pretends.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router, useIsFocused, useLocalSearchParams, type Href } from 'expo-router';
import Animated, { FadeIn, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ActivityEvent, ConnectedAgent } from '@bible-cli/api-schema';
import { providerNamed } from '@bible-cli/study/providers';
import { blocked, hasDone, howItsGoing, ran, TRIES, type Blocked, type Try } from '@bible-cli/study/tries';
import { Stop } from '@/components/agents';
import { Icon } from '@/components/Icon';
import { AgentIcon } from '@/components/ProviderIcon';
import { Txt } from '@/components/Txt';
import { Button, Card, pageWidth, PushedHeader, SectionLabel } from '@/components/ui';
import { listQuestions } from '@/data/questions';
import { useSettings } from '@/data/settings';
import { allHighlights, listNotes, madeBy, type Arrival } from '@/data/user';
import { didWhat, KIND, since } from '@/lib/agentWords';
import { handOver } from '@/lib/handOver';
import { haptic } from '@/lib/haptics';
import { openArrival } from '@/lib/openArrival';
import { useRevision, useStore } from '@/lib/store';
import { agentsStore, useAgentFeed } from '@/sync/agents';
import { useAgreed } from '@/sync/devices';
import { asked, askedFor } from '@/sync/tries';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

/** quiet for this long after its last command and we stop saying it's working */
const WORKING_MS = 90_000;

const FIRST = TRIES.filter((t) => t.first);
const MORE = TRIES.filter((t) => !t.first);

/** What there is of yours for an agent to read. */
function useYours() {
  const [yours, setYours] = useState<{ marks: number; questions: number } | null>(null);
  const changed = useRevision('highlights') + useRevision('notes') + useRevision('questions');
  useEffect(() => {
    void Promise.all([allHighlights(), listNotes(), listQuestions()]).then(([h, n, q]) => setYours({ marks: h.length + n.filter((x) => x.agent_visible).length, questions: q.inbox.length + q.researching.length }));
  }, [changed]);
  return yours;
}

export default function TryScreen() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  useAgentFeed(useIsFocused());
  const { agents, activity, caughtUp, offline } = useStore(agentsStore);
  const agent = agents?.find((a) => a.id === id) ?? null;
  const last = useStore(asked, (a) => (a?.agentId === id ? a : null));
  const yours = useYours();
  const agreed = useAgreed();
  const sharing = useSettings((s) => s.shareReading);
  const [picked, setPicked] = useState<string | null>(null);
  const still = useReducedMotion();
  const page = useRef<ScrollViewInstance>(null);
  const places = useRef<Record<string, number>>({});

  if (!agent || !yours) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <PushedHeader title={agents && !agent ? 'Not connected any more' : undefined} />
        {agents && !agent ? <Button title="Connect an AI" onPress={() => router.replace('/connect')} style={{ marginHorizontal: 18, marginTop: 14 }} /> : null}
      </View>
    );
  }
  const provider = providerNamed(agent.name);
  const you = { agreed, sharing, ...yours };
  const done = (t: Try) => hasDone(t, activity, agent.id);
  // the first few go in order, and one of them may be waiting on you to decide something. After those, whatever can be done now.
  const after = (now: string | null) => TRIES.find((t) => t.id !== now && !done(t) && (!blocked(t, agent, you) || (t.first && blocked(t, agent, you) === 'consent'))) ?? null;
  // the one you asked last stays open
  const open = picked ?? last?.tryId ?? (caughtUp ? after(null)?.id : undefined) ?? '';
  const group = (name: 'first' | 'more', tries: readonly Try[], from: number) => (
    <View style={styles.list} onLayout={(e) => (places.current[name] = e.nativeEvent.layout.y)}>
      {tries.map((t, i) => (
        <View key={t.id} onLayout={(e) => (places.current[t.id] = e.nativeEvent.layout.y)}>
          {card(t, i + from)}
        </View>
      ))}
    </View>
  );
  /** Opens the next one and brings it up, because the one before it closes and everything moves. */
  const goTo = (tryId: string) => {
    setPicked(tryId);
    setTimeout(() => page.current?.scrollTo({ y: (places.current[TRIES.find((t) => t.id === tryId)?.first ? 'first' : 'more'] ?? 0) + (places.current[tryId] ?? 0) - 10, animated: !still }), 120);
  };
  const card = (t: Try, i: number) => (
    <TryCard
      key={t.id}
      t={t}
      n={i + 1}
      agent={agent}
      done={done(t)}
      open={open === t.id}
      onToggle={() => setPicked(open === t.id ? 'none' : t.id)}
      stuck={blocked(t, agent, you)}
      after={last?.tryId === t.id ? last.after : null}
      log={activity}
      ready={caughtUp}
      following={after(t.id)}
      onNext={goTo}
    />
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader />
      <ScrollView ref={page} contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}>
        <View style={{ paddingHorizontal: 24 }}>
          <AgentIcon name={agent.name} size={60} />
          <Txt v="title" heading style={{ marginTop: 14 }}>
            Try it with {agent.name}
          </Txt>
          <Txt soft style={{ marginTop: 8 }}>
            {provider?.chat
              ? `${provider.name} opens with the message. Press send there, then come back and watch it work. If it isn’t typed in for you, paste it.`
              : `Give ${agent.name} the message where you use it, and watch it work from here.`}
          </Txt>
          {offline ? (
            <Txt v="small" color={c.danger} accessibilityLiveRegion="polite" style={{ marginTop: 10 }}>
              Can’t reach Bible CLI right now, so nothing new will show up here yet.
            </Txt>
          ) : null}
        </View>
        <SectionLabel>Start here</SectionLabel>
        {group('first', FIRST, 0)}
        <SectionLabel>More it can do</SectionLabel>
        {group('more', MORE, FIRST.length)}
        <Txt v="note" soft style={styles.foot}>
          You’ll read the answers in {provider?.name ?? agent.name}. Bible CLI can’t see that conversation, only the commands that came through it.
        </Txt>
        <Button variant="plain" title="Done" onPress={() => router.dismissTo('/agents')} style={{ marginTop: 8 }} />
      </ScrollView>
    </View>
  );
}

interface CardProps {
  t: Try;
  n: number;
  agent: ConnectedAgent;
  done: boolean;
  open: boolean;
  onToggle: () => void;
  stuck: Blocked | null;
  /** where the log stood when you asked for this one, or null when it isn't the last thing you asked */
  after: number | null;
  log: readonly ActivityEvent[];
  ready: boolean;
  following: Try | null;
  onNext: (id: string) => void;
}

function TryCard({ t, n, agent, done, open, onToggle, stuck, after, log, ready, following, onNext }: CardProps) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const [copied, setCopied] = useState(false);
  const provider = providerNamed(agent.name);
  const ask = (by: (text: string) => Promise<unknown>) => {
    haptic.pick();
    askedFor(agent.id, t.id);
    void by(t.ask).catch(() => undefined);
  };
  return (
    <Animated.View layout={still ? undefined : LinearTransition.duration(220)} style={[styles.card, { backgroundColor: c.card }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t.title}. ${t.says}${done ? ' Done.' : ''}`}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          haptic.pick();
          onToggle();
        }}
        style={styles.head}
      >
        {done ? (
          <Animated.View key="done" entering={FadeIn.duration(200)} style={[styles.number, { backgroundColor: c.gold }]}>
            <Icon name="check" size={17} color={c.onGold} weight={3} />
          </Animated.View>
        ) : (
          <View style={[styles.number, { backgroundColor: c.fill }]}>
            <Txt v="ref" maxFontSizeMultiplier={1.2} style={{ fontSize: 15 }}>
              {n}
            </Txt>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Txt v="h3">{t.title}</Txt>
          <Txt v="small" soft>
            {t.says}
          </Txt>
        </View>
        <View style={open ? { transform: [{ rotate: '180deg' }] } : undefined}>
          <Icon name="down" size={19} color={c.text2} />
        </View>
      </Pressable>
      {open ? (
        <Animated.View entering={still ? undefined : FadeIn.duration(220)} style={styles.body}>
          <Txt selectable style={[styles.ask, { backgroundColor: c.fill }]}>
            {t.ask}
          </Txt>
          {after !== null ? (
            <Going t={t} agent={agent} after={after} log={log} following={following} onNext={onNext} again={provider?.chat ? () => ask((text) => handOver(provider, text)) : null} />
          ) : stuck ? (
            <Stuck why={stuck} t={t} agent={agent} />
          ) : provider?.chat ? (
            <Button title={`Ask ${provider.name}`} icon="send" disabled={!ready} onPress={() => ask((text) => handOver(provider, text))} />
          ) : (
            // it lives on a computer, so the message has to get there
            <View style={styles.pair}>
              <Button title="Send to my computer" icon="share" disabled={!ready} onPress={() => ask((message) => Share.share({ message }))} style={{ flexGrow: 1 }} />
              <Button
                variant="outline"
                title={copied ? 'Copied' : 'Copy'}
                icon={copied ? 'check' : 'copy'}
                disabled={!ready}
                onPress={() =>
                  ask(async (text) => {
                    await Clipboard.setStringAsync(text);
                    setCopied(true);
                  })
                }
                style={{ flexGrow: 1 }}
              />
            </View>
          )}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const STUCK: Record<Blocked, { says: (t: Try, name: string) => string; go: string; to: (agentId: string) => Href }> = {
  consent: { says: () => 'You haven’t said agents may read your study. That’s up to you.', go: 'Read what that means', to: () => '/consent' },
  off: { says: (t, name) => `${t.about === 'page' ? 'The passage you’re on is' : t.about === 'questions' ? 'Your questions are' : 'Your highlights and notes are'} turned off for ${name}.`, go: 'Change what it can read', to: (id) => ({ pathname: '/agent/[id]', params: { id } }) },
  paused: { says: () => 'You’ve turned off sharing the passage you’re on.', go: 'See what’s shared', to: () => '/sharing' },
  empty: { says: (t) => (t.about === 'questions' ? 'There’s no open question on your board yet.' : 'There’s nothing here for it to find yet. Highlight a verse, write a note, or have it save one first.'), go: '', to: () => '/ask' },
  readonly: { says: (_, name) => `${name} is read only, so it can’t save anything.`, go: 'Change what it can save', to: (id) => ({ pathname: '/agent/[id]', params: { id } }) },
};

/** Why it can't be tried yet, and where to go if you'd like to change that. */
function Stuck({ why, t, agent }: { why: Blocked; t: Try; agent: ConnectedAgent }) {
  const { says, go, to } = STUCK[why];
  const act = why === 'empty' ? (t.about === 'questions' ? { title: 'Add a question', on: () => router.push('/ask') } : { title: 'Open the Bible', on: () => router.dismissTo('/') }) : { title: go, on: () => router.push(to(agent.id)) };
  return (
    <View style={{ gap: 12 }}>
      <Txt v="small" style={{ paddingHorizontal: 4 }}>
        {says(t, agent.name)}
      </Txt>
      <Button variant="secondary" title={act.title} onPress={act.on} />
    </View>
  );
}

/** What it has done since you asked, on night like everything agents do. */
function Going({ t, agent, after, log, following, onNext, again }: { t: Try; agent: ConnectedAgent; after: number; log: readonly ActivityEvent[]; following: Try | null; onNext: (id: string) => void; again: (() => void) | null }) {
  const { state, steps, waitsForYou } = howItsGoing(t, log, agent.id, after);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(tick);
  }, [steps.length]);
  const [told, setTold] = useState(state);
  useEffect(() => {
    if (state === told) return;
    if (state === 'done') haptic.done();
    setTold(state);
  }, [state, told]);

  // what it saved arrives a moment after the command does
  const [made, setMade] = useState<Arrival | null>(null);
  const changed = useRevision('notes') + useRevision('research') + useRevision('plans') + useRevision('widgets');
  const from = steps[0]?.ts;
  useEffect(() => {
    if (t.saves && from) void madeBy(agent.id, from - 1000).then(setMade);
  }, [t, agent.id, from, changed]);

  const last = steps.at(-1);
  const busy = !!last && now - last.ts < WORKING_MS;
  const name = agent.name;
  return (
    <>
      <Field field="night">
        <Night>
          {steps.length ? null : <Stop live last label={`Waiting for ${name}`} />}
          {steps.map((s, i) => {
            const { says, more } = didWhat(s);
            return (
              <Stop key={s.seq} small done={ran(t, s)} label={says} when={since(s.ts, now)} last={i === steps.length - 1 && !busy}>
                <Txt v="code" soft style={{ fontSize: 12, lineHeight: 16 }}>
                  {s.tool}
                </Txt>
                {more ? (
                  <Txt v="note" soft>
                    {more}
                  </Txt>
                ) : null}
              </Stop>
            );
          })}
          {busy ? <Stop live last label="Still working" /> : null}
        </Night>
      </Field>
      {made ? (
        <SavedCard made={made} />
      ) : waitsForYou ? (
        <Button variant="secondary" title="See what it wants to save" icon="clock" onPress={() => router.push('/approvals')} />
      ) : null}
      {state === 'done' && !t.saves ? (
        <Txt v="small" soft style={{ paddingHorizontal: 4 }}>
          What it found is in {name}, where you asked.
        </Txt>
      ) : null}
      {state === 'done' ? (
        following ? <Button title={`Next: ${following.title[0]!.toLowerCase()}${following.title.slice(1)}`} onPress={() => onNext(following.id)} /> : null
      ) : again ? (
        <Button variant="secondary" icon="external" title={`Open ${name} again`} onPress={again} />
      ) : null}
    </>
  );
}

function Night({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View accessibilityLiveRegion="polite" style={[styles.night, { backgroundColor: c.bg }]}>
      {children}
    </View>
  );
}

function SavedCard({ made }: { made: Arrival }) {
  const { c } = useTheme();
  const kind = made.report ? 'Report' : made.kind === 'answer' || made.kind === 'question' ? 'Question' : KIND[made.kind === 'guide' ? 'plan' : made.kind];
  return (
    <Card bar={c.gold} onPress={() => openArrival(made)} label={`${kind} from ${made.agent}. ${made.title}. Open it`} style={{ backgroundColor: c.fill }}>
      <Txt v="note" soft>
        {kind} · now in your study
      </Txt>
      <Txt v="h3" numberOfLines={3}>
        {made.title}
      </Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 14, gap: 10 },
  card: { borderRadius: radius.l, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 15, paddingHorizontal: 16 },
  number: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 16, paddingBottom: 16, gap: 14 },
  ask: { borderRadius: radius.m, overflow: 'hidden', paddingVertical: 12, paddingHorizontal: 15 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  night: { borderRadius: radius.m, paddingTop: 18, paddingHorizontal: 16 },
  foot: { marginHorizontal: 26, marginTop: 18 },
});
