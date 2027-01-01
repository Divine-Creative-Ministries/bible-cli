/** A piece of research an agent saved: the claims, the passages beside them, and where they came from. A report is laid out in its parts. */
import React, { useEffect, useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { readBlocks, type ReportBlock } from '@bible-cli/api-schema';
import { parseRef } from '@divine-creative-ministries/bible-core';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnswerText } from '@/components/AnswerText';
import { Arriving } from '@/components/Arriving';
import { Marking, MarkPage, MarkPanel, Say, YourNotes } from '@/components/marking';
import { VisibleMark } from '@/components/marks';
import { PassageCard, withScripts } from '@/components/Passage';
import { AgentIcon } from '@/components/ProviderIcon';
import { ReportPage } from '@/components/ReportPage';
import { Txt } from '@/components/Txt';
import { Empty, LinkText, pageWidth, Press, PushedHeader, RoundButton } from '@/components/ui';
import { CAN_COME_BACK, deleteResearch, getResearch, researchVersions, setResearchVisible, type SavedResearch } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { useRevision } from '@/lib/store';
import { loadPending } from '@/sync/agents';
import { trouble } from '@/sync/gateway';
import { linkGoesToo } from '@/sync/links';
import { useTheme } from '@/theme/ThemeProvider';
import { TOUCH } from '@/theme/tokens';

export default function ResearchScreen() {
  const { id, waiting } = useLocalSearchParams<{ id: string; waiting?: string }>();
  return waiting ? <Waiting id={id} /> : <Saved id={id} />;
}

const on = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

/** One that's waiting for a yes, laid out the way it would be saved. */
function Waiting({ id }: { id: string }) {
  const { c } = useTheme();
  const [it, setIt] = useState<{ title: string; by: string; anchors: SavedResearch['anchors']; blocks: ReportBlock[] } | null | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    loadPending().then(
      (all) => {
        const found = all.find((x) => x.id === id);
        const blocks = readBlocks(found?.blocks);
        const anchors = (found?.refs ?? []).flatMap((ref) => {
          try {
            const { start, end } = parseRef(ref);
            return [{ start, end }];
          } catch {
            return [];
          }
        });
        setIt(found && blocks ? { title: found.title, by: found.agent_name, anchors, blocks } : null);
      },
      (e) => setProblem(trouble(e)),
    );
  }, [id]);
  if (it) return <ReportPage title={it.title} summary={null} anchors={it.anchors} blocks={it.blocks} by={it.by} line={`From ${it.by}. It isn’t saved until you say so.`} />;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader />
      {problem ? <Empty title="Couldn’t open it" body={problem} /> : it === null ? <Empty title="Not waiting any more" body="It was kept or turned down." /> : null}
    </View>
  );
}

function Saved({ id }: { id: string }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const rev = useRevision('research');
  const [r, setR] = useState<SavedResearch | null | undefined>(undefined);
  const [other, setOther] = useState<{ earlier: string | null; newer: string | null }>({ earlier: null, newer: null });
  useEffect(() => {
    getResearch(id).then(setR);
    researchVersions(id).then(setOther);
  }, [id, rev]);
  if (!r)
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <PushedHeader />
        {r === null ? <Arriving what="report" /> : null}
      </View>
    );
  const by = r.source.kind === 'agent' ? r.source.display_name : 'You';
  const saved = `Saved by ${by} · ${on(r.created_at)}${r.agent_visible ? '' : ' · hidden from agents'}`;
  const remove = () =>
    Alert.alert(r.blocks ? 'Delete this report?' : 'Delete this research?', `${r.title}. ${CAN_COME_BACK}${linkGoesToo('report', r.id)}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => (await deleteResearch(r.id), router.back()) },
    ]);
  const buttons = (
    <>
      <RoundButton icon="share" label={r.blocks ? 'Share this report' : 'Share this research'} onPress={() => router.push({ pathname: '/share-link', params: { kind: 'report', id: r.id } })} />
      <Press
        accessibilityRole="switch"
        accessibilityLabel="Visible to agents"
        accessibilityState={{ checked: r.agent_visible }}
        onPress={() => {
          haptic.pick();
          void setResearchVisible(r.id, !r.agent_visible);
        }}
        style={styles.eye}
      >
        <VisibleMark visible={r.agent_visible} size={38} />
      </Press>
    </>
  );
  const version = (to: string | null, says: string) => (to ? <LinkText onPress={() => router.push({ pathname: '/research/[id]', params: { id: to } })}>{says}</LinkText> : null);
  const end = (
    <>
      <View style={[styles.page, { paddingTop: r.blocks ? 40 : 30 }]}>
        <YourNotes />
      </View>
      <View style={[styles.page, { gap: 14, paddingTop: r.blocks ? 34 : 22 }]}>
        {r.method ? (
          <View style={{ gap: 5 }}>
            <Txt v="name" soft heading>
              {r.blocks ? 'What it was made from' : 'How it was done'}
            </Txt>
            <Txt v="small">{withScripts(r.method)}</Txt>
          </View>
        ) : null}
        {r.tags.length ? (
          <Txt v="ref" soft>
            {r.tags.join(' · ')}
          </Txt>
        ) : null}
        {version(other.newer, 'There’s a newer version')}
        {version(other.earlier, 'The earlier version')}
        {r.question_id ? <LinkText onPress={() => router.push({ pathname: '/question/[id]', params: { id: r.question_id! } })}>The question it answers</LinkText> : null}
        {r.conversation_url && /^https:\/\//.test(r.conversation_url) ? <LinkText onPress={() => void Linking.openURL(r.conversation_url!).catch(() => undefined)}>{`Open the conversation with ${by}`}</LinkText> : null}
      </View>
      <Press onPress={remove} style={styles.delete}>
        <Txt v="label" color={c.danger}>
          {r.blocks ? 'Delete report' : 'Delete research'}
        </Txt>
      </Press>
    </>
  );
  const text = `${r.summary ?? ''}\n${r.body_md}`;
  if (r.blocks)
    return (
      <Marking id={r.id} text={text}>
        <ReportPage title={r.title} summary={r.summary} anchors={r.anchors} blocks={r.blocks} by={r.source.kind === 'agent' ? by : null} line={saved} right={buttons}>
          {end}
        </ReportPage>
      </Marking>
    );
  return (
    <Marking id={r.id} text={text}>
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <PushedHeader right={buttons} />
        <MarkPage contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}>
          <View style={styles.page}>
            <Txt v="title" heading>
              {withScripts(r.title)}
            </Txt>
            <View style={styles.by}>
              {r.source.kind === 'agent' ? <AgentIcon name={by} size={26} /> : null}
              <Txt v="small" soft style={{ flex: 1 }}>
                {saved}
              </Txt>
            </View>
            {r.summary ? (
              <Say v="h3" style={{ marginTop: 18 }}>
                {r.summary}
              </Say>
            ) : null}
            <View style={{ marginTop: 20 }}>
              <AnswerText md={r.body_md} />
            </View>
          </View>
          {r.anchors.length ? (
            <View style={styles.cards}>
              {r.anchors.map((a) => (
                <PassageCard key={`${a.start}-${a.end}`} start={a.start} end={a.end} bar={c.gold} />
              ))}
            </View>
          ) : null}
          {end}
        </MarkPage>
        <MarkPanel />
      </View>
    </Marking>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 24 },
  eye: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  by: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  cards: { paddingHorizontal: 14, paddingTop: 24, gap: 10 },
  delete: { minHeight: TOUCH, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 16, marginTop: 24 },
});
