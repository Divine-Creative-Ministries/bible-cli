import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { router } from 'expo-router';
import type { QuestionStatus } from '@bible-cli/api-schema';
import { showMenu } from '@/components/ActionMenu';
import { Cursor } from '@/components/brand';
import { Icon } from '@/components/Icon';
import { StateMark } from '@/components/marks';
import { withScripts } from '@/components/Passage';
import { AgentBadge, COLUMNS, promptMove } from '@/components/questions';
import { Txt } from '@/components/Txt';
import { Button, Empty, pageWidth, Press, Tabs, TabTitle, useTabBarSpace } from '@/components/ui';
import { listQuestions, seedSampleQuestions, type BoardQuestion } from '@/data/questions';
import { passageName } from '@/lib/names';
import { useRevision } from '@/lib/store';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, TOUCH } from '@/theme/tokens';

type Sort = 'manual' | 'passage' | 'newest';
const SORTS: Record<Sort, string> = { manual: 'Your order', passage: 'Bible order', newest: 'Newest first' };
/** from this width up the three columns stand side by side */
const WIDE = 820;

const EMPTY: Record<QuestionStatus, { title: string; body: string }> = {
  inbox: { title: 'Nothing waiting', body: 'Questions you save for later wait here. Tap a verse, then Ask AI, or add one yourself. Pick it up in ChatGPT, Claude or Grok Bot whenever you like.' },
  researching: { title: 'Nothing in progress', body: 'When an agent starts on a question, it moves here with the agent’s badge.' },
  answered: { title: 'No answers yet', body: 'Answers your agents save (or you write) land here, with who answered and the passages.' },
};

/** Questions board: Inbox → Researching → Answered. One column per screen on phones: swipe, or tap its name. */
export default function QuestionsBoard() {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const rev = useRevision('questions');
  const wide = width >= WIDE;
  const pager = useRef<ScrollViewInstance>(null);
  const [at, setAt] = useState<QuestionStatus>('inbox');
  const [board, setBoard] = useState<Record<QuestionStatus, BoardQuestion[]>>({ inbox: [], researching: [], answered: [] });
  const [sort, setSort] = useState<Record<QuestionStatus, Sort>>({ inbox: 'manual', researching: 'manual', answered: 'manual' });

  useEffect(() => {
    listQuestions().then(setBoard);
  }, [rev]);

  const sorted = useMemo(() => {
    const out = { ...board };
    for (const col of COLUMNS) {
      const s = sort[col.status];
      if (s === 'passage') out[col.status] = [...board[col.status]].sort((a, b) => (a.anchors[0]?.start ?? 9e9) - (b.anchors[0]?.start ?? 9e9));
      if (s === 'newest') out[col.status] = [...board[col.status]].sort((a, b) => b.created_at - a.created_at);
    }
    return out;
  }, [board, sort]);

  const go = (status: QuestionStatus) => {
    setAt(status);
    pager.current?.scrollTo({ x: COLUMNS.findIndex((x) => x.status === status) * width, animated: true });
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TabTitle title="Questions" wide={wide} actions={[{ icon: 'plus', label: 'Add question', onPress: () => router.push('/ask'), solid: true }]} />
      {wide ? (
        <View style={styles.wide}>
          {COLUMNS.map((col) => (
            <View key={col.status} style={{ flex: 1 }}>
              <Txt v="h3" heading style={{ paddingHorizontal: 24, paddingTop: 8 }}>
                {col.title} {sorted[col.status].length}
              </Txt>
              <Column status={col.status} items={sorted[col.status]} sort={sort[col.status]} onSort={(s) => setSort((x) => ({ ...x, [col.status]: s }))} />
            </View>
          ))}
        </View>
      ) : (
        <>
          <Tabs options={COLUMNS.map((col) => ({ value: col.status, label: col.title, count: sorted[col.status].length }))} value={at} onChange={go} style={[pageWidth, { gap: 20, marginBottom: 0 }]} />
          <ScrollView
            ref={pager}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            // turning a tablet changes the width of a column, or brings the pager back at the first one
            onContentSizeChange={() => pager.current?.scrollTo({ x: COLUMNS.findIndex((x) => x.status === at) * width, animated: false })}
            onMomentumScrollEnd={(e) => setAt(COLUMNS[Math.round(e.nativeEvent.contentOffset.x / width)]?.status ?? 'inbox')}
          >
            {COLUMNS.map((col) => (
              <View key={col.status} style={{ width }} accessibilityElementsHidden={at !== col.status} importantForAccessibility={at === col.status ? 'auto' : 'no-hide-descendants'}>
                <Column status={col.status} items={sorted[col.status]} sort={sort[col.status]} onSort={(s) => setSort((x) => ({ ...x, [col.status]: s }))} />
              </View>
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
}

function Column({ status, items, sort, onSort }: { status: QuestionStatus; items: BoardQuestion[]; sort: Sort; onSort: (s: Sort) => void }) {
  const bottom = useTabBarSpace();
  const title = COLUMNS.find((x) => x.status === status)!.title;
  const menu = () =>
    showMenu({
      title,
      message: 'Sort this column',
      items: [
        ...(Object.keys(SORTS) as Sort[]).map((s) => ({ label: SORTS[s], selected: sort === s, onPress: () => onSort(s) })),
        ...(__DEV__ && status === 'inbox' ? [{ label: 'Add sample questions (dev)', onPress: () => void seedSampleQuestions() }] : []),
      ],
    });
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[pageWidth, { paddingBottom: bottom, paddingHorizontal: 14, gap: 10 }]}>
      <Press accessibilityLabel={`${title} options. Sorted by ${SORTS[sort].toLowerCase()}`} onPress={menu} style={styles.sort}>
        <Txt v="small" soft>
          {SORTS[sort]}
        </Txt>
        <Icon name="down" size={15} />
      </Press>
      {items.map((q) => (
        <QuestionCard key={q.id} q={q} />
      ))}
      {!items.length ? <Empty compact title={EMPTY[status].title} body={EMPTY[status].body} /> : null}
      <Button variant="outline" icon="plus" title="Add question" label={`Add question to ${title}`} onPress={() => router.push({ pathname: '/ask', params: { status } })} style={{ marginHorizontal: 4, marginTop: 4 }} />
    </ScrollView>
  );
}

function QuestionCard({ q }: { q: BoardQuestion }) {
  const { c } = useTheme();
  const who = q.status === 'answered' ? q.answer?.answered_by : q.status === 'researching' ? q.researching_by : q.source;
  const refLabel = q.anchors.length ? passageName(q.anchors[0]!.start, q.anchors[0]!.end) + (q.anchors.length > 1 ? ` +${q.anchors.length - 1}` : '') : null;
  const working = q.status === 'researching' && who?.kind === 'agent' ? who.display_name : null;
  const state = COLUMNS.find((x) => x.status === q.status)!.title;
  return (
    <View style={[styles.card, { backgroundColor: c.card }]}>
      <Press accessibilityLabel={`Move “${q.text}”. ${state}`} onPress={() => promptMove(q.id, q.status, !!q.answer)} style={styles.state}>
        <StateMark state={q.status} size={26} />
      </Press>
      <Press
        dip={0.985}
        accessibilityLabel={[q.text, state, who?.kind === 'agent' ? who.display_name : null, refLabel?.replace(/ \+(\d+)$/, ' and $1 more'), q.note_count ? `${q.note_count} notes` : null].filter(Boolean).join('. ')}
        onPress={() => router.push({ pathname: '/question/[id]', params: { id: q.id } })}
        style={styles.cardBody}
      >
        <Txt v="h3">{withScripts(q.text)}</Txt>
        {q.status === 'answered' && q.answer ? (
          <Txt v="small" soft style={{ marginTop: 6 }} numberOfLines={2}>
            {withScripts(q.answer.body_md.replace(/\b(OBSERVED|PATTERN|INFERENCE):\s*/g, ''))}
          </Txt>
        ) : null}
        {refLabel || q.note_count || who?.kind === 'agent' ? (
          <View style={styles.meta}>
            {refLabel ? <Txt v="ref">{refLabel}</Txt> : null}
            {q.note_count ? (
              <View style={styles.notes}>
                <Icon name="note" size={16} color={c.text2} />
                <Txt v="refSmall" soft>
                  {q.note_count}
                </Txt>
              </View>
            ) : null}
            <View style={{ flex: 1 }} />
            <AgentBadge source={who} named />
          </View>
        ) : null}
        {working ? (
          <View style={[styles.working, { borderTopColor: c.line }]}>
            <Txt v="small">{working} is researching</Txt>
            <Cursor height={16} color={c.cursor} />
          </View>
        ) : null}
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  wide: { flex: 1, flexDirection: 'row', paddingHorizontal: 10 },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-end', minHeight: TOUCH, paddingHorizontal: 10 },
  card: { flexDirection: 'row', borderRadius: radius.l },
  state: { paddingLeft: 17, paddingRight: 13, paddingTop: 18, paddingBottom: 12, minHeight: TOUCH },
  cardBody: { flex: 1, paddingTop: 18, paddingBottom: 17, paddingRight: 18 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginTop: 14 },
  notes: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  working: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, marginTop: 14, paddingTop: 13 },
});
