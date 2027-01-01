import React, { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Alert, Pressable, ScrollView, SectionList, StyleSheet, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { asksOn, guideDay, type Plan, type ReadingEvent } from '@bible-cli/api-schema';
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { BOOKS, byBookNum } from '@divine-creative-ministries/bible-core';
import { FanChart } from '@/components/brand';
import { Icon } from '@/components/Icon';
import { StateMark } from '@/components/marks';
import { NewPlan } from '@/components/plan/NewPlan';
import { readUnit } from '@/components/plan/PlanDay';
import { Track } from '@/components/plan/Track';
import { openChapter } from '@/components/reader/travel';
import { Txt } from '@/components/Txt';
import { Button, Card, Empty, Group, pageWidth, Press, RoundButton, Row, Segmented, Tabs, TabTitle, Toggle, useTabBarSpace } from '@/components/ui';
import { updateSettings, useSettings } from '@/data/settings';
import { advancePlan, afterWords, allGuides, chaptersRead, clearHistory, deleteHistoryEntry, handPicked, hasTime, history, listPlans, paceOf, planDay, planWords, portionName, timeByBook, type PlanGuide } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { chapterName } from '@/lib/names';
import { useRevision } from '@/lib/store';
import { lengths, spent, spoken, yearOf } from '@bible-cli/study';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { radius, TOUCH } from '@/theme/tokens';

const CHAPTERS_IN_ALL = BOOKS.reduce((n, b) => n + b.chapters, 0);

export default function PlansTab() {
  const { c } = useTheme();
  const [seg, setSeg] = useState<'plans' | 'history'>('plans');
  const [creating, setCreating] = useState(false);
  const [view, setView] = useState<FanView>('chapters');
  // the widget with your year on it opens that side of the fan, whatever was open here
  // and a link from an agent opens the plan it made
  const { show, plan } = useLocalSearchParams<{ show?: string; plan?: string }>();
  const [asked, setAsked] = useState<string>();
  if (show !== asked) {
    setAsked(show);
    if (show === 'time') {
      setSeg('plans');
      setCreating(false);
      setView('time');
    }
  }
  const page = useRef<ScrollViewInstance>(null);
  const navigation = useNavigation();
  useEffect(() => {
    if (!show) return;
    page.current?.scrollTo({ y: 0, animated: false });
    // So pressing it again counts as asking again. The router's own setParams would clear it on the tab bar instead.
    navigation.setParams({ show: undefined } as never);
  }, [show, navigation]);
  useEffect(() => {
    if (!plan) return;
    navigation.setParams({ plan: undefined } as never);
    router.push({ pathname: '/plan/[id]', params: { id: plan } });
  }, [plan, navigation]);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TabTitle
        title="Plans"
        actions={[
          {
            icon: 'plus',
            label: 'New plan',
            solid: true,
            onPress: () => {
              setSeg('plans');
              setCreating(true);
            },
          },
        ]}
      />
      <Tabs
        options={[
          { value: 'plans', label: 'Plans' },
          { value: 'history', label: 'History' },
        ]}
        value={seg}
        onChange={(v) => {
          setCreating(false);
          setSeg(v);
        }}
        style={pageWidth}
      />
      {seg === 'history' ? <History /> : creating ? <NewPlan onDone={() => setCreating(false)} /> : <Plans page={page} view={view} onView={setView} onNew={() => setCreating(true)} />}
    </View>
  );
}

function Plans({ page, view, onView, onNew }: { page: RefObject<ScrollViewInstance | null>; view: FanView; onView: (v: FanView) => void; onNew: () => void }) {
  const bottom = useTabBarSpace();
  const rev = useRevision('plans');
  const [all, setAll] = useState<{ plans: Plan[]; guides: Map<string, PlanGuide> } | null>(null);
  useEffect(() => {
    void Promise.all([listPlans(), allGuides()]).then(([plans, guides]) => setAll({ plans, guides }));
  }, [rev]);
  if (!all) return null;
  const { plans, guides } = all;
  const active = plans.find((p) => p.cursor < p.units.length);
  return (
    <ScrollView ref={page} contentContainerStyle={[pageWidth, { paddingBottom: bottom, paddingHorizontal: 14, gap: 12 }]}>
      <Field field="gold">
        <BooksRead view={view} onView={onView} />
      </Field>
      {plans.map((p) => (
        <PlanCard key={p.id} plan={p} guide={guides.get(p.id)} today={p.id === active?.id} />
      ))}
      {plans.length ? (
        <Button title="New plan" variant="outline" icon="plus" onPress={onNew} style={{ marginHorizontal: 4 }} />
      ) : (
        <Card style={{ paddingVertical: 22 }}>
          <Txt v="h2" heading>
            Read with a plan
          </Txt>
          <Txt soft style={{ marginTop: 6 }}>
            Start with John, the Psalms or the whole Bible, or choose your own. No streaks: a missed day just waits for you.
          </Txt>
          <Button title="New plan" icon="plus" onPress={onNew} style={{ marginTop: 18 }} />
        </Card>
      )}
    </ScrollView>
  );
}

type FanView = 'chapters' | 'time';

/** What your reading adds up to, a page of the fan per book: the share of its chapters you've read, or the time you've spent there this year. */
function BooksRead({ view, onView }: { view: FanView; onView: (v: FanView) => void }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const paused = useSettings((s) => s.pauseHistory);
  const chapters = useChaptersFan();
  const time = useTimeFan();
  const { values, spoken: says, line, empty } = view === 'time' ? time : chapters;
  const [on, setOn] = useState<number | null>(null);
  const onEnd = useCallback(() => setOn(null), []);
  const { label, value, small } = line(on);
  return (
    <View style={[styles.gold, { backgroundColor: c.name === 'gold' ? c.bg : c.card }]}>
      <FanChart values={values} max={1} width={Math.min(300, width - 92)} on={on} onBook={setOn} onEnd={onEnd} label={says} />
      <View style={{ alignItems: 'center', marginTop: 14, paddingHorizontal: 18 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Txt v="small">{empty && !on ? 'Your reading fills this in' : label}</Txt>
        <Txt v="h1" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {value}
        </Txt>
        <Txt v="ref" style={{ marginTop: 3, textAlign: 'center' }}>
          {small}
        </Txt>
      </View>
      <Segmented
        options={[
          { value: 'chapters', label: 'Chapters read' },
          { value: 'time', label: 'Time this year' },
        ]}
        value={view}
        onChange={onView}
        style={{ alignSelf: 'stretch', marginHorizontal: 16, marginTop: 18 }}
      />
      {view === 'time' ? (
        <Txt v="note" style={{ textAlign: 'center', marginTop: 12, paddingHorizontal: 24 }}>
          {paused ? 'Reading history is paused, so this is too.' : 'Counted while a chapter is open or playing. It stays on this phone.'}
        </Txt>
      ) : null}
    </View>
  );
}

interface FanReading {
  values: number[];
  empty: boolean;
  spoken: string;
  /** the words under the fan: for the book under your finger, or for all of them */
  line: (book: number | null) => { label: string; value: string; small: string };
}

function useChaptersFan(): FanReading {
  const rev = useRevision('history');
  const [read, setRead] = useState<Map<number, Set<number>>>(new Map());
  useEffect(() => {
    chaptersRead().then(setRead);
  }, [rev]);
  return useMemo(() => {
    const chapters = [...read.values()].reduce((n, s) => n + s.size, 0);
    return {
      values: BOOKS.map((b) => (read.get(b.bookNum)?.size ?? 0) / b.chapters),
      empty: !read.size,
      spoken: `You’ve read in ${read.size} of 66 books, ${chapters} of ${CHAPTERS_IN_ALL} chapters`,
      line: (on) => ({
        label: on ? `${byBookNum.get(on)?.name}` : 'You’ve read in',
        value: on ? `${read.get(on)?.size ?? 0} of ${byBookNum.get(on)?.chapters} chapters` : `${read.size} of 66 books`,
        small: `${chapters.toLocaleString()} / ${CHAPTERS_IN_ALL.toLocaleString()} CHAPTERS`,
      }),
    };
  }, [read]);
}

function useTimeFan(): FanReading {
  const rev = useRevision('time');
  const [{ year, seconds }, setShown] = useState(() => ({ year: new Date().getFullYear(), seconds: [] as number[] }));
  // looked up again each time you come back, because a new year may have begun
  useFocusEffect(
    useCallback(() => {
      const now = new Date().getFullYear();
      void timeByBook(now).then((s) => setShown({ year: now, seconds: s }));
      // eslint-disable-next-line react-hooks/exhaustive-deps -- rev: read again when more time is written down
    }, [rev]),
  );
  return useMemo(() => {
    const y = yearOf(year, seconds);
    const [first] = y.top;
    const books = `${y.books} ${y.books === 1 ? 'book' : 'books'}`;
    return {
      values: lengths(y.seconds),
      empty: !first,
      spoken: first ? `This year you’ve spent ${spoken(y.total)} in ${books}. Most in ${y.top.map((b) => `${b.name}, ${spoken(b.seconds)}`).join('; ')}.` : 'The time you spend in each book this year shows up here.',
      line: (on) => ({
        label: on ? `${byBookNum.get(on)?.name}` : 'Most time in',
        value: on ? (y.seconds[on - 1] ? spent(y.seconds[on - 1]!) : 'Not yet') : (first?.name ?? 'Your year so far'),
        small: first ? `${spent(y.total)} IN ${books.toUpperCase()}` : `${year}`,
      }),
    };
  }, [seconds, year]);
}

/** A plan in brief. All of it, and what comes after the reading, is a tap away. */
function PlanCard({ plan, guide, today }: { plan: Plan; guide?: PlanGuide; today: boolean }) {
  const { c } = useTheme();
  const pace = paceOf(plan);
  const next = plan.units.slice(plan.cursor, plan.cursor + pace);
  const last = today ? plan.units.slice(Math.max(0, plan.cursor - 2), plan.cursor) : [];
  const done = plan.cursor >= plan.units.length;
  const { day, days } = planDay(plan);
  // with very large text there's no room for this beside the name
  const big = useWindowDimensions().fontScale >= 1.6;
  const stands = <Txt v="ref">{done ? 'FINISHED' : `DAY ${day} / ${days}`}</Txt>;
  const title = done ? undefined : guideDay(guide?.guide, day)?.title;
  const asks = asksOn(guide?.guide, day);
  const open = (read?: number) => router.push({ pathname: '/plan/[id]', params: { id: plan.id, ...(read ? { day: String(read) } : {}) } });
  return (
    // the whole card answers a tap; a screen reader gets its heading as the button, so the ones inside stay reachable
    <Pressable accessible={false} onPress={() => open()} style={({ pressed }) => pressed && { opacity: 0.86 }}>
      <Card>
        <Press
          dip={1}
          accessibilityLabel={`${plan.name}, ${done ? 'finished' : `day ${day} of ${days}`}${title ? `, ${title}` : ''}`}
          accessibilityHint="Opens the whole plan"
          onPress={() => open()}
        >
          <View style={styles.planHead}>
            <Txt v="h2" style={{ flex: 1 }}>
              {plan.name}
            </Txt>
            {big ? null : stands}
            <Icon name="right" size={18} color={c.text2} />
          </View>
          {big ? stands : null}
          <Txt v="small" soft>
            {planWords(plan)}
            {handPicked(plan) ? '' : ` · ${plan.cursor}/${plan.units.length}`}
          </Txt>
          <Track plan={plan} style={{ marginTop: 14 }} />
        </Press>
        {today ? (
          <View style={{ marginTop: 8 }}>
            {last.map((u) => (
              <View key={u.start} accessible accessibilityLabel={`${portionName([u])}, read`} style={[styles.unit, { borderTopColor: c.line }]}>
                <StateMark state="answered" size={26} />
                <Txt v="h3" soft>
                  {portionName([u])}
                </Txt>
              </View>
            ))}
            {title ? (
              <Txt v="name" style={{ marginTop: 6, marginBottom: 10 }}>
                {title}
              </Txt>
            ) : null}
            {next.map((u) => (
              <View key={u.start} style={[styles.unit, { borderTopColor: c.line }]}>
                <StateMark state="inbox" size={26} />
                <Txt v="h3" style={{ flex: 1 }}>
                  {portionName([u])}
                </Txt>
                <Button small title="Read" label={`Read ${portionName([u])}`} onPress={() => readUnit(u, plan.id)} />
              </View>
            ))}
            <Button
              title={next.length > 1 ? `Mark all ${next.length} read` : 'Mark read'}
              variant="gold"
              icon="check"
              onPress={() => {
                haptic.done();
                void advancePlan(plan.id, plan.pace).then(() => asks.length && open(day));
              }}
              style={{ marginTop: 6 }}
            />
            {asks.length ? (
              <Txt v="note" soft style={{ textAlign: 'center', marginTop: 10 }}>
                Then {afterWords(asks)}
              </Txt>
            ) : null}
          </View>
        ) : next[0] ? (
          <Button small variant="secondary" title={`Read ${portionName([next[0]])}`} onPress={() => readUnit(next[0]!, plan.id)} style={{ alignSelf: 'flex-start', marginTop: 14 }} />
        ) : null}
      </Card>
    </Pressable>
  );
}

function History() {
  const { c } = useTheme();
  const bottom = useTabBarSpace();
  const rev = useRevision('history');
  const paused = useSettings((s) => s.pauseHistory);
  const [rows, setRows] = useState<ReadingEvent[] | null>(null);
  const [time, setTime] = useState(false);
  useEffect(() => {
    history().then(setRows);
    hasTime().then(setTime);
  }, [rev]);
  const sections = useMemo(() => {
    const m = new Map<string, ReadingEvent[]>();
    for (const r of rows ?? []) {
      const d = new Date(r.read_at).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
      m.set(d, [...(m.get(d) ?? []), r]);
    }
    return [...m.entries()].map(([title, data]) => ({ title, data }));
  }, [rows]);
  if (!rows) return null;

  return (
    <SectionList
      sections={sections}
      keyExtractor={(r) => r.id}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={[pageWidth, { paddingBottom: bottom }]}
      ListHeaderComponent={
        <Group>
          <Row
            title="Pause reading history"
            subtitle="Chapters you read are recorded here, and agents you connect can see the last year. Pausing also stops the timer for your year, which agents never see."
            right={<Toggle value={paused} onValueChange={(v) => updateSettings({ pauseHistory: v })} label="Pause reading history" />}
            last
          />
        </Group>
      }
      renderSectionHeader={({ section }) => (
        <Txt v="name" soft heading style={styles.day}>
          {section.title}
        </Txt>
      )}
      renderItem={({ item }) => {
        const name = chapterName(item.book, item.chapter);
        const time = new Date(item.read_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
        return (
          <View style={[styles.hist, { borderBottomColor: c.line }]}>
            <Press dip={1} accessibilityLabel={`${name}, ${item.translation}, ${time}`} onPress={() => openChapter(item.book, item.chapter)} style={styles.histMain}>
              <Txt v="h3" style={{ flex: 1 }}>
                {name}
              </Txt>
              <Txt v="refSmall" soft>
                {item.translation} · {time}
              </Txt>
            </Press>
            <RoundButtonQuiet label={`Delete ${name} from history`} onPress={() => deleteHistoryEntry(item.id)} />
          </View>
        );
      }}
      ListEmptyComponent={<Empty title="Nothing yet" body="Chapters you read show up here, day by day." />}
      ListFooterComponent={
        rows.length || time ? (
          <Button
            variant="plain"
            title="Clear history"
            onPress={() =>
              Alert.alert('Clear all reading history?', 'The time you’ve spent in each book goes too. This cannot be undone.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Clear', style: 'destructive', onPress: () => (updateSettings({ heard: null }), clearHistory()) },
              ])
            }
            style={{ marginTop: 12, alignSelf: 'center' }}
          />
        ) : undefined
      }
    />
  );
}

/** A delete control that doesn't compete with the row it sits in. */
function RoundButtonQuiet({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press accessibilityLabel={label} onPress={onPress} style={styles.quiet}>
      <Icon name="close" size={17} color={c.text2} />
    </Press>
  );
}

const styles = StyleSheet.create({
  gold: { borderRadius: radius.sheet, paddingTop: 24, paddingBottom: 20, alignItems: 'center' },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH, marginTop: -6 },
  unit: { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 58, borderTopWidth: 1 },
  day: { marginHorizontal: 26, marginTop: 24, marginBottom: 2 },
  hist: { flexDirection: 'row', alignItems: 'center', marginLeft: 26, paddingRight: 12, borderBottomWidth: 1 },
  histMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, flexWrap: 'wrap', alignContent: 'center' },
  quiet: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
});
