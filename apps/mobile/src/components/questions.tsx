/** Shared pieces for the Questions board and question detail. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import type { QuestionStatus, Source } from '@bible-cli/api-schema';
import { moveQuestion } from '@/data/questions';
import { useTheme } from '@/theme/ThemeProvider';
import { showMenu } from './ActionMenu';
import { Cursor } from './brand';
import { AgentMark, StateMark } from './marks';
import { Txt } from './Txt';

export const COLUMNS: Array<{ status: QuestionStatus; title: string }> = [
  { status: 'inbox', title: 'Inbox' },
  { status: 'researching', title: 'Researching' },
  { status: 'answered', title: 'Answered' },
];

/** Who made this, if an agent did: its icon, and its name when there's room. */
export function AgentBadge({ source, size = 26, named, working }: { source: Source | null | undefined; size?: number; named?: boolean; working?: boolean }) {
  if (!source || source.kind !== 'agent') return null;
  return (
    <View accessible accessibilityLabel={`${source.display_name}, agent`} style={styles.badge}>
      <AgentMark name={source.display_name} size={size} working={working} />
      {named ? (
        <Txt v="label" numberOfLines={1} style={{ flexShrink: 1 }}>
          {source.display_name}
        </Txt>
      ) : null}
    </View>
  );
}

/** Move between columns (Answered without an answer opens the answer sheet). */
export function promptMove(id: string, current: QuestionStatus, hasAnswer: boolean) {
  showMenu({
    title: 'Move to',
    items: COLUMNS.map((t) => ({
      label: t.status === 'answered' && !hasAnswer ? 'Answered (write an answer…)' : t.title,
      selected: t.status === current,
      onPress: () => {
        if (t.status === current) return;
        if (t.status === 'answered' && !hasAnswer) router.push({ pathname: '/ask', params: { answer: id } });
        else void moveQuestion(id, t.status);
      },
    })),
  });
}

/** State in shape and words, with the brand's blinking cursor while an agent is on it. */
export function StatusLine({ status, by }: { status: QuestionStatus; by: Source | null | undefined }) {
  const { c } = useTheme();
  const agent = by?.kind === 'agent';
  const who = agent ? by.display_name : by?.kind === 'user' ? 'You' : null;
  const label = status === 'inbox' ? 'In your inbox' : status === 'researching' ? (who ? `${who} is researching` : 'Researching') : who ? `Answered by ${who}` : 'Answered';
  return (
    <View accessible accessibilityLabel={label} style={styles.line}>
      <StateMark state={status} size={22} />
      <Txt v="label" soft={status === 'inbox'}>
        {label}
      </Txt>
      {agent && status === 'researching' ? <Cursor height={16} color={c.cursor} /> : null}
      {agent ? <AgentMark name={by.display_name} size={24} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
