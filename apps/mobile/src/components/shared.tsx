/** Something shared by link, laid out to read. The words of the Bible in it come from this phone, in the version you read. */
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { askLine, guideDay, quizLines, type Anchor, type Ask, type Shared, type SharedNote, type SharedPlan, type SharedQuestion, type SharedReport } from '@bible-cli/api-schema';
import { NOTE_LABEL, paceOf, planParts, planWords, portionName, sharedIs, unitsOn } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { TOUCH } from '@/theme/tokens';
import { AnswerText } from './AnswerText';
import { Icon } from './Icon';
import { NoteText } from './NoteText';
import { PassageCard, withScripts } from './Passage';
import { readUnit } from './plan/PlanDay';
import { AgentIcon } from './ProviderIcon';
import { ReportPage } from './ReportPage';
import { Txt } from './Txt';
import { Group, pageWidth, Press, PushedHeader } from './ui';

const on = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
/** "A sermon note shared with you on Dec 26, 2026" */
const line = (s: Shared, own: boolean, by?: string | null) => `${sharedIs(s)} ${by ? `by ${by}${own ? ' ' : ', '}` : ''}${own ? 'you shared' : 'shared with you'}${s.at ? ` on ${on(s.at)}` : ''}`;

/** `own` is a link you made yourself. `children` goes under it, at the end of the page. */
export function SharedPage({ copy: s, own, children }: { copy: Shared; own: boolean; children: React.ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  if (s.kind === 'report' && s.blocks)
    return (
      <ReportPage title={s.title} summary={s.summary} anchors={s.anchors} blocks={s.blocks} by={s.by} line={line(s, own, s.by)}>
        <View style={{ paddingTop: 36 }}>
          <Method text={s.method} title="What it was made from" />
          {children}
        </View>
      </ReportPage>
    );
  const by = s.by ?? (s.kind === 'question' ? s.answer?.by : null);
  const title = s.kind === 'plan' ? s.name : s.kind === 'question' ? s.text : (s.title ?? (s.kind === 'note' && s.type !== 'journal' ? NOTE_LABEL[s.type] : 'Note'));
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}>
        <View style={styles.head}>
          <Txt v="small" soft>
            {line(s, own)}
          </Txt>
          <Txt v={title.length > 90 ? 'h1' : 'title'} heading>
            {withScripts(title)}
          </Txt>
          {by ? (
            <View style={styles.by}>
              <AgentIcon name={by} size={26} />
              <Txt v="small" soft style={{ flex: 1 }}>
                {s.by ? 'Written' : 'Answered'} by {by}
              </Txt>
            </View>
          ) : null}
        </View>
        {s.kind === 'note' ? <Note s={s} /> : s.kind === 'question' ? <Question s={s} /> : s.kind === 'plan' ? <Plan s={s} /> : <Research s={s} />}
        {children}
      </ScrollView>
    </View>
  );
}

function Passages({ at, title }: { at: readonly Anchor[]; title?: string }) {
  const { c } = useTheme();
  if (!at.length) return null;
  return (
    <>
      {title ? <Heading>{title}</Heading> : null}
      <View style={[styles.cards, title ? null : { paddingTop: 20 }]}>
        {at.map((a, i) => (
          <PassageCard key={i} start={a.start} end={a.end} bar={c.gold} />
        ))}
      </View>
    </>
  );
}
const Heading = ({ children }: { children: string }) => (
  <Txt v="h2" accessibilityRole="header" style={styles.heading}>
    {children}
  </Txt>
);
function Method({ text, title }: { text: string | null; title: string }) {
  if (!text) return null;
  return (
    <View style={[styles.words, { paddingTop: 0, gap: 5 }]}>
      <Txt v="name" soft heading>
        {title}
      </Txt>
      <Txt v="small">{withScripts(text)}</Txt>
    </View>
  );
}

function Note({ s }: { s: SharedNote }) {
  const { c } = useTheme();
  // one passage or two are what it's about, so they come first. A sermon's dozen would keep the note off the page
  const first = s.anchors.length <= 2;
  return (
    <>
      {first ? <Passages at={s.anchors} /> : null}
      <View style={styles.words}>
        {s.quote ? (
          <View style={[styles.quote, { borderLeftColor: c.gold }]}>
            <Txt v="note" soft>
              About this, in a report
            </Txt>
            <Txt>{withScripts(s.quote)}</Txt>
          </View>
        ) : null}
        <NoteText md={s.body_md} />
      </View>
      {first ? null : <Passages at={s.anchors} title="Passages" />}
    </>
  );
}

function Question({ s }: { s: SharedQuestion }) {
  const refs = s.answer?.refs.filter((r) => !s.anchors.some((a) => a.start === r.start && a.end === r.end)) ?? [];
  return (
    <>
      <Passages at={s.anchors} />
      <View style={styles.words}>{s.answer ? <AnswerText md={s.answer.body_md} /> : <Txt soft>There’s no answer yet.</Txt>}</View>
      <Passages at={refs} title="Passages" />
      {s.answer?.sources.length ? (
        <>
          <Heading>Where it came from</Heading>
          <Txt v="code" style={{ paddingHorizontal: 24 }}>
            {s.answer.sources.join('\n')}
          </Txt>
        </>
      ) : null}
    </>
  );
}

function Research({ s }: { s: SharedReport }) {
  return (
    <>
      <View style={[styles.words, { gap: 18 }]}>
        {s.summary ? <Txt v="h3">{withScripts(s.summary)}</Txt> : null}
        <AnswerText md={s.body_md} />
      </View>
      <Passages at={s.anchors} title="Passages" />
      <View style={{ paddingTop: 28 }}>
        <Method text={s.method} title="How it was done" />
      </View>
    </>
  );
}

function Plan({ s }: { s: SharedPlan }) {
  const { c } = useTheme();
  const parts = useMemo(() => planParts(s), [s]);
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set([parts[0]!.from]));
  const days = Math.ceil(s.units.length / paceOf(s));
  const list = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => <Day key={i} s={s} day={from + i} last={from + i === to} />);
  return (
    <>
      <View style={[styles.words, { gap: 12, paddingTop: 10 }]}>
        <Txt v="small" soft>
          {planWords(s)} · {days} {days === 1 ? 'day' : 'days'}
        </Txt>
        {s.guide?.about ? <Txt>{withScripts(s.guide.about)}</Txt> : null}
        {s.guide?.after?.length ? (
          <View style={{ gap: 6 }}>
            <Txt v="name" heading>
              After each day’s reading
            </Txt>
            <Asks asks={s.guide.after} />
          </View>
        ) : null}
      </View>
      <Heading>The readings</Heading>
      <View style={{ gap: 10 }}>
        {parts.length === 1 ? (
          <Group>{list(parts[0]!.from, parts[0]!.to)}</Group>
        ) : (
          parts.map((p) => (
            <Group key={p.from}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${p.name}, ${p.from === p.to ? `day ${p.from}` : `days ${p.from} to ${p.to}`}`}
                accessibilityState={{ expanded: open.has(p.from) }}
                onPress={() => {
                  haptic.pick();
                  const next = new Set(open);
                  if (!next.delete(p.from)) next.add(p.from);
                  setOpen(next);
                }}
                style={({ pressed }) => [styles.part, pressed && { backgroundColor: c.fill }]}
              >
                <Txt v="h3" style={{ flex: 1 }}>
                  {p.name}
                </Txt>
                <Txt v="ref" soft>
                  {p.from === p.to ? `DAY ${p.from}` : `DAYS ${p.from}–${p.to}`}
                </Txt>
                <Icon name={open.has(p.from) ? 'down' : 'right'} size={18} color={c.text2} />
              </Pressable>
              {open.has(p.from) ? list(p.from, p.to) : null}
            </Group>
          ))
        )}
      </View>
    </>
  );
}
function Day({ s, day, last }: { s: SharedPlan; day: number; last: boolean }) {
  const { c } = useTheme();
  const more = guideDay(s.guide, day);
  const units = unitsOn(s, day);
  const reads = portionName(units);
  return (
    <View style={[styles.day, last ? null : { borderBottomColor: c.line, borderBottomWidth: StyleSheet.hairlineWidth * 2 }]}>
      <Txt v="ref" soft accessibilityLabel={`Day ${day}`} style={styles.dayNumber}>
        {day}
      </Txt>
      <View style={{ flex: 1, gap: 6 }}>
        {more?.title ? <Txt v="name">{withScripts(more.title)}</Txt> : null}
        <Press accessibilityRole="link" accessibilityLabel={`Read ${reads}`} hitSlop={{ top: 11, bottom: 11 }} onPress={() => units[0] && readUnit(units[0])} style={{ alignSelf: 'flex-start' }}>
          <Txt v="label" color={c.link} style={{ textDecorationLine: 'underline' }}>
            {reads}
          </Txt>
        </Press>
        {more?.note ? <Txt v="small">{withScripts(more.note)}</Txt> : null}
        {more?.after?.length ? <Asks asks={more.after} /> : null}
      </View>
    </View>
  );
}
function Asks({ asks }: { asks: readonly Ask[] }) {
  return asks.map((a, i) => (
    <View key={i} accessible style={styles.ask}>
      <Txt v="ref" soft style={{ lineHeight: 21 }}>
        –
      </Txt>
      <View style={{ flex: 1, gap: 3 }}>
        <Txt v="small">{withScripts(askLine(a))}</Txt>
        {quizLines(a).map((q, k) => (
          <Txt key={k} v="small" soft>
            {withScripts(q)}
          </Txt>
        ))}
      </View>
    </View>
  ));
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 24, paddingTop: 8, gap: 8 },
  by: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  cards: { paddingHorizontal: 14, gap: 10 },
  heading: { paddingHorizontal: 24, paddingTop: 30, paddingBottom: 12 },
  words: { paddingHorizontal: 24, paddingTop: 22, gap: 20 },
  quote: { borderLeftWidth: 4, paddingLeft: 14, gap: 4 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 18, paddingVertical: 12 },
  day: { flexDirection: 'row', gap: 10, paddingHorizontal: 18, paddingVertical: 14, minHeight: TOUCH },
  dayNumber: { minWidth: 26, lineHeight: 23 },
  ask: { flexDirection: 'row', gap: 9 },
});
