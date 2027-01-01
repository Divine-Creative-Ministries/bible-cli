/** Widgets you've made, or asked your AI to make: all of them, new ones, and how to put them on the home screen. */
import React, { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { fitsAt, WIDGET_BOX, WIDGET_LIMITS, type Widget } from '@bible-cli/api-schema';
import { Icon } from '@/components/Icon';
import { NavButtons } from '@/components/NavButtons';
import { AgentIcon } from '@/components/ProviderIcon';
import { Txt } from '@/components/Txt';
import { Button, Card, Group, ModalHeader, pageWidth, Press, Row, SectionLabel, useBottomPad } from '@/components/ui';
import { WidgetPreview } from '@/components/WidgetPreview';
import { updateSettings, useSettings } from '@/data/settings';
import { widgetShelf } from '@/data/user';
import { handOver } from '@/lib/handOver';
import { haptic } from '@/lib/haptics';
import { useRevision, useStore } from '@/lib/store';
import { useWidgetFaces } from '@/lib/useWidgetFaces';
import { PART, type PartKind } from '@/lib/widgetDraft';
import { agentsStore } from '@/sync/agents';
import { plainFace, plainFits } from '@/widgets/plain';
import { useTheme } from '@/theme/ThemeProvider';
import { measure } from '@/theme/tokens';
import { providerNamed } from '@bible-cli/study/providers';

const IOS = Platform.OS === 'ios';
const HOW = IOS
  ? ['Hold an empty spot on your home screen, tap Edit, then Add Widget.', 'Find Bible CLI, swipe to My widget, and add the size you like.', 'It shows your newest one. To pick another, hold the widget and tap Edit Widget.']
  : ['Hold an empty spot on your home screen and tap Widgets.', 'Find Bible CLI and drag My widget into place.', 'It shows the one you’ve chosen here.'];

interface Start {
  kind: PartKind;
  learn?: true;
  title: string;
  about: string;
}
const start = (kind: PartKind): Start => ({ kind, title: PART[kind].name, about: PART[kind].about });
const STARTS: Array<{ title: string; from: Start[] }> = [
  {
    title: 'From the Bible',
    from: [
      { kind: 'verses', learn: true, title: 'A verse to memorize', about: IOS ? 'First letters only, until you tap to check yourself' : 'First letters only, to say the rest from memory' },
      { kind: 'verses', title: 'A verse a day', about: 'Your own set, taking turns each morning' },
      start('word'),
    ],
  },
  { title: 'From your study', from: [start('resume'), start('plan'), start('highlight'), start('note'), start('question')] },
  { title: 'Of your own', from: [start('list'), start('cards'), start('words'), start('countdown'), start('buttons')] },
];

/** Whole requests, so the message works by itself in a new chat. */
const ASKS = ['seven short verses about peace, one a day', 'today’s reading, with a button to listen to it', 'cards for ten Greek words worth knowing'];
const asking = (what: string) => `Use Bible CLI to make me a home screen widget: ${what}.`;

export default function MyWidgets() {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(44);
  // the one just saved, when you come here from making it
  const { made } = useLocalSearchParams<{ made?: string }>();
  const { width } = useWindowDimensions();
  const rev = useRevision('widgets');
  const [shelf, setShelf] = useState<Awaited<ReturnType<typeof widgetShelf>> | null>(null);
  useEffect(() => {
    void widgetShelf().then(setShelf);
  }, [rev]);
  const all = shelf?.widgets ?? null;
  const faces = useWidgetFaces(all);
  const chosen = useSettings((s) => s.homeWidget);
  const showing = all?.find((w) => w.id === (chosen && (shelf!.standIns[chosen] ?? chosen)))?.id ?? all?.[0]?.id;
  const full = (all?.length ?? 0) >= WIDGET_LIMITS.widgets;
  const page = Math.min(width, measure.page);
  const cols = page >= 560 ? 3 : 2;
  const tile = Math.floor((page - 18 * 2 - 14 * (cols - 1)) / cols);
  const how = (
    <View style={styles.how}>
      {HOW.map((line, i) => (
        <View key={line} style={styles.step} accessible accessibilityLabel={`${i + 1}. ${line}`}>
          <Txt v="ref" soft style={{ width: 16, marginTop: 2 }}>
            {i + 1}
          </Txt>
          <Txt v="small" style={{ flex: 1 }}>
            {line}
          </Txt>
        </View>
      ))}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader title="My widgets" />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom }]}>
        {made ? (
          <Card bar={c.gold} style={{ marginHorizontal: 14, marginBottom: 20 }}>
            <Txt v="h3" heading accessibilityLiveRegion="polite">
              Saved. Now put it on your home screen
            </Txt>
            {how}
          </Card>
        ) : all && !all.length ? (
          <Txt soft style={styles.lead}>
            Describe one and let your AI make it, or build your own from the pieces below.
          </Txt>
        ) : null}
        {all?.length ? (
          <View style={styles.grid}>
            {all.map((w, i) => {
              const face = faces?.length === all.length ? faces[i] : undefined;
              // half the width, or all of it when half would leave something out
              const wide = !!face && !(IOS ? fitsAt(face, 'small') : plainFits(plainFace(face), 'small'));
              const across = wide ? tile * 2 + 14 : tile;
              const [bw, bh] = WIDGET_BOX[wide ? 'medium' : 'small'];
              return (
                <Tile key={w.id} w={w} width={across} showing={!IOS && w.id === showing}>
                  {face ? <WidgetPreview face={face} size={wide ? 'medium' : 'small'} width={across} /> : <View style={{ width: across, height: (across / bw) * bh, borderRadius: 26, backgroundColor: c.fill }} />}
                </Tile>
              );
            })}
          </View>
        ) : null}

        {full ? (
          <Txt soft style={{ paddingHorizontal: 26, paddingTop: 20 }}>
            You have {WIDGET_LIMITS.widgets}, which is as many as the phone can keep ready. Delete one to make another.
          </Txt>
        ) : (
          <>
            <AskYourAI />
            {STARTS.map(({ title, from }) => (
              <React.Fragment key={title}>
                <SectionLabel>{title}</SectionLabel>
                <Group>
                  {from.map((s, i) => (
                    <Row key={s.title} title={s.title} subtitle={s.about} icon={PART[s.kind].icon} chevron last={i === from.length - 1} onPress={() => router.push({ pathname: '/my-widget', params: { start: s.kind, ...(s.learn ? { learn: '1' } : {}) } })} />
                  ))}
                </Group>
              </React.Fragment>
            ))}
          </>
        )}

        {made ? null : (
          <>
            <SectionLabel>On your home screen</SectionLabel>
            <View style={{ paddingHorizontal: 26 }}>{how}</View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Tile({ w, width, showing, children }: { w: Widget; width: number; showing: boolean; children: React.ReactNode }) {
  const { c } = useTheme();
  const by = w.source.kind === 'agent' ? w.source.display_name : null;
  return (
    <View style={{ width, gap: 9 }}>
      <Press dip={0.96} accessibilityLabel={`${w.name}${by ? `, made by ${by}` : ''}`} accessibilityHint="Opens it to look at or change" onPress={() => router.push({ pathname: '/my-widget', params: { id: w.id } })}>
        {children}
        <View style={styles.name}>
          {by ? <AgentIcon name={by} size={20} /> : null}
          <Txt v="label" numberOfLines={2} style={{ flexShrink: 1 }}>
            {w.name}
          </Txt>
        </View>
      </Press>
      {IOS ? null : (
        <Press
          accessibilityRole="radio"
          accessibilityState={{ checked: showing }}
          accessibilityLabel={`Show ${w.name} on the home screen`}
          hitSlop={4}
          onPress={() => {
            haptic.pick();
            updateSettings({ homeWidget: w.id });
          }}
          style={[styles.show, { backgroundColor: showing ? c.gold : c.fill }]}
        >
          {showing ? <Icon name="check" size={15} color={c.onGold} weight={2.8} /> : null}
          <Txt v="label" color={showing ? c.onGold : c.text}>
            {showing ? 'On home screen' : 'Show this one'}
          </Txt>
        </Press>
      )}
    </View>
  );
}

function AskYourAI() {
  const { c } = useTheme();
  const agents = useStore(agentsStore, (s) => s.agents);
  const [what, setWhat] = useState(ASKS[0]!);
  // the ones a message can be handed to, most recently used first
  const mine = [...(agents ?? [])]
    .sort((a, b) => (b.last_used_at ?? b.created_at) - (a.last_used_at ?? a.created_at))
    .flatMap((a) => providerNamed(a.name) ?? [])
    .filter((p, i, all) => p.chat && all.findIndex((x) => x.id === p.id) === i)
    .slice(0, 2);
  return (
    <>
      <SectionLabel>Ask your AI</SectionLabel>
      <Card style={{ marginHorizontal: 14, gap: 12 }}>
        <Txt v="small" soft>
          Say what you’d like to see. It shows you the widget in the chat first, and puts it here once you add it.
        </Txt>
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {ASKS.map((a) => {
            const on = a === what;
            return (
              <Press key={a} accessibilityRole="radio" accessibilityState={{ checked: on }} dip={0.985} onPress={() => (haptic.pick(), setWhat(a))} style={[styles.ask, { backgroundColor: on ? c.gold : c.fill }]}>
                <Txt v="name" color={on ? c.onGold : c.text}>
                  {a[0]!.toUpperCase() + a.slice(1)}
                </Txt>
              </Press>
            );
          })}
        </View>
        {mine.length ? (
          <View style={{ gap: 8 }}>
            {mine.map((p, i) => (
              <Button key={p.id} title={`Ask ${p.name}`} icon="send" variant={i ? 'outline' : 'primary'} onPress={() => void handOver(p, asking(what))} />
            ))}
          </View>
        ) : (
          <Button title="Connect your AI" icon="agents" onPress={() => router.push('/connect')} />
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  lead: { paddingHorizontal: 26, paddingTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 18, paddingHorizontal: 18, paddingTop: 4 },
  name: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 9, paddingHorizontal: 4 },
  show: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 38, borderRadius: 19, paddingHorizontal: 12 },
  how: { gap: 10, marginTop: 10 },
  step: { flexDirection: 'row', gap: 10 },
  ask: { borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12, minHeight: 44, justifyContent: 'center' },
});
