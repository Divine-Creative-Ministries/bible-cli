/**
 * What became of something you sent. The chat itself stays in the other app;
 * this shows what we can truly see from here: that the agent picked it up, each
 * command it ran, and what it saved.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Share } from '@bible-cli/api-schema';
import { Stop } from '@/components/agents';
import { AgentIcon } from '@/components/ProviderIcon';
import { Txt } from '@/components/Txt';
import { Button, Card, pageWidth, PushedHeader } from '@/components/ui';
import { didWhat, KIND, since } from '@/lib/agentWords';
import { handOver } from '@/lib/handOver';
import { providerNamed } from '@bible-cli/study/providers';
import { plainRef } from '@/lib/names';
import { useStore } from '@/lib/store';
import { agentsStore, useAgentFeed } from '@/sync/agents';
import { trouble } from '@/sync/gateway';
import { loadShare, recentShares, type SentShare } from '@/sync/shares';
import { useTheme } from '@/theme/ThemeProvider';

const AGAIN_MS = 6000;
/** quiet for this long after its last command and we stop saying it's working */
const WORKING_MS = 90_000;

function openSaved(s: Share['saved'][number], share: Share) {
  const id = s.id.replace(/^[a-z]{3}_/, '');
  if (s.status === 'pending_approval') router.push('/approvals');
  else if (s.kind === 'research') router.push({ pathname: '/research/[id]', params: { id } });
  else if (s.kind === 'note') router.push({ pathname: '/note', params: { id } });
  else if (s.kind === 'plan') router.push({ pathname: '/plan/[id]', params: { id } });
  else if (s.kind === 'widget') router.push({ pathname: '/my-widget', params: { id } });
  else if (share.question_id) router.push({ pathname: '/question/[id]', params: { id: share.question_id } });
  else router.push('/questions');
}

export default function Sent() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { id, message } = useLocalSearchParams<{ id: string; message?: string }>();
  const front = useIsFocused();
  useAgentFeed(front);
  const latest = useStore(agentsStore, (s) => s.activity[0]?.seq);
  const [about, setAbout] = useState<SentShare | null>(null);
  const [share, setShare] = useState<Share | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    recentShares().then((all) => setAbout(all.find((s) => s.id === id) ?? null));
  }, [id]);
  const load = useCallback(
    () =>
      loadShare(id).then(
        (s) => {
          setShare(s);
          setNow(Date.now());
          setProblem(null);
        },
        (e) => setProblem(trouble(e)),
      ),
    [id],
  );
  useEffect(() => {
    if (!front) return;
    void load();
    const t = setInterval(() => void load(), AGAIN_MS);
    return () => clearInterval(t);
  }, [front, load, latest]);

  const agent = share?.picked_up_by?.name ?? about?.agent ?? 'your agent';
  const provider = providerNamed(agent);
  const picked = share?.picked_up_at ?? null;
  const steps = share?.steps ?? [];
  const lastStep = steps.at(-1)?.ts ?? picked;
  const working = !!lastStep && now - lastStep < WORKING_MS;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader />
      <ScrollView contentContainerStyle={[pageWidth, { paddingHorizontal: 24, paddingBottom: insets.bottom + 40 }]}>
        <AgentIcon name={agent} size={60} />
        <Txt v="title" heading style={{ marginTop: 14 }}>
          {about?.title || share?.refs.map(plainRef).join(', ') || 'Sent'}
        </Txt>
        {share?.question ? (
          <Txt soft style={{ marginTop: 6 }}>
            {share.question}
          </Txt>
        ) : null}

        <View style={{ marginTop: 26 }}>
          <Stop done label={`Sent to ${agent}`} when={share ? since(share.created_at, now) : null} />
          {picked ? (
            <Stop done label={`${agent} picked it up`} when={since(picked, now)} last={!steps.length && !working} />
          ) : (
            <Stop label={`Waiting for ${agent}`} live last>
              <Txt v="small" soft>
                {provider?.chat ? `Press send in ${provider.name}. The message is on your clipboard too, in case it isn’t typed in for you.` : `Ask it to “check my Bible CLI inbox”.`}
              </Txt>
              {provider?.chat && message ? <Button small variant="secondary" icon="external" title={`Open ${provider.name} again`} onPress={() => void handOver(provider, message)} style={{ alignSelf: 'flex-start', marginTop: 12 }} /> : null}
            </Stop>
          )}
          {steps.map((s, i) => {
            const { says, more } = didWhat(s);
            return (
              <Stop key={s.seq} small label={says} when={since(s.ts, now)} last={i === steps.length - 1 && !working}>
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
          {picked && working ? <Stop live label={steps.length ? 'Still working' : 'Reading what you sent'} last /> : null}
        </View>

        {share?.saved.length ? (
          <View style={{ gap: 10, marginTop: 20, marginHorizontal: -10 }}>
            <Txt v="name" soft heading style={{ marginHorizontal: 10 }}>
              What it saved
            </Txt>
            {share.saved.map((s) => (
              <Card key={s.id} bar={c.gold} onPress={() => openSaved(s, share)} label={`${KIND[s.kind]}. ${s.title}`}>
                <Txt v="note" soft>
                  {KIND[s.kind]}
                  {s.status === 'pending_approval' ? ' · waiting for your OK' : ''}
                </Txt>
                <Txt v="h3">{s.title}</Txt>
              </Card>
            ))}
          </View>
        ) : null}

        {problem ? (
          <Txt v="small" color={c.danger} accessibilityLiveRegion="polite" style={{ marginTop: 18 }}>
            {problem}
          </Txt>
        ) : null}
        <Txt v="note" soft style={{ marginTop: 26 }}>
          You’ll read the answer in {provider?.name ?? agent}. Bible CLI can’t see that conversation, only the commands that came through it.
        </Txt>
      </ScrollView>
    </View>
  );
}
