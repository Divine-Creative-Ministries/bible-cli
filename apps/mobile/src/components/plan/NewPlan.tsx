/**
 * Starting a plan. A few are ready, and pressing one says a little more about it
 * before anything begins. The last row is for a stretch and a pace of your own.
 */
import React, { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import { router } from 'expo-router';
import type { ReadyPlanId } from '@bible-cli/api-schema';
import { chapterUnits, planDays, resolveScope } from '@divine-creative-ministries/bible-core';
import { createPlan, dayOf, portionName, readyDays, readyPlans, startReady, unitsOn } from '@/data/user';
import { useFollowTyping } from '@/lib/followTyping';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { TOUCH } from '@/theme/tokens';
import { Icon } from '../Icon';
import { Txt } from '../Txt';
import { Button, Group, pageWidth, Press, RoundButton, TextField, useTabBarSpace } from '../ui';

export function NewPlan({ onDone }: { onDone: () => void }) {
  const bottom = useTabBarSpace();
  const [open, setOpen] = useState<ReadyPlanId | 'own' | null>(null);
  // with room for what it made of the words you type
  const typed = useFollowTyping(36);
  // the lower ones would open behind the tab bar
  const onOpened = (row: ViewInstance | null) => typed.show(row, bottom - 14);
  const press = (id: ReadyPlanId | 'own') => () => {
    haptic.pick();
    setOpen(open === id ? null : id);
  };
  const start = async (work: Promise<string>) => {
    const id = await work;
    haptic.done();
    onDone();
    // on to its own page, where the first day's reading is ready to open
    router.push({ pathname: '/plan/[id]', params: { id } });
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <View {...typed.frame}>
        <ScrollView {...typed.page} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[pageWidth, { paddingHorizontal: 14, gap: 14, paddingBottom: bottom }]}>
          <View style={styles.head}>
            <Txt v="h1" heading style={{ flex: 1 }}>
              New plan
            </Txt>
            <RoundButton icon="close" label="Cancel" onPress={onDone} />
          </View>
          <Group style={{ marginHorizontal: 0 }}>
            {readyPlans.map((p) => (
              <Choice key={p.id} name={p.name} line={p.line} days={readyDays(p)} open={open === p.id} onPress={press(p.id)} onOpened={onOpened}>
                {p.about ? <Txt v="small">{p.about}</Txt> : null}
                <Txt v="small" soft>
                  Day 1: {portionName(unitsOn({ pace: p.pace, units: p.units() }, 1))}
                </Txt>
                <Button title="Start plan" label={`Start ${p.name}`} onPress={() => void start(startReady(p.id))} style={{ marginTop: 4 }} />
              </Choice>
            ))}
            <Choice name="Something else" line="Any book or chapters, at your own pace." open={open === 'own'} onPress={press('own')} onOpened={onOpened} last>
              <Own onStart={(p) => void start(createPlan({ ...p, start_date: dayOf(Date.now()) }))} />
            </Choice>
          </Group>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

interface ChoiceProps {
  name: string;
  line: string;
  days?: number;
  open: boolean;
  onPress: () => void;
  onOpened: (row: ViewInstance | null) => void;
  last?: boolean;
  children: React.ReactNode;
}
function Choice({ name, line, days, open, onPress, onOpened, last, children }: ChoiceProps) {
  const { c } = useTheme();
  const row = useRef<ViewInstance>(null);
  return (
    <View ref={row} collapsable={false} style={!last && { borderBottomColor: c.line, borderBottomWidth: StyleSheet.hairlineWidth * 2 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[name, days ? `${days} days` : '', line].filter(Boolean).join('. ')}
        accessibilityState={{ expanded: open }}
        onPress={onPress}
        style={({ pressed }) => [styles.choice, pressed && { backgroundColor: c.fill }]}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="name">{name}</Txt>
          <Txt v="note" soft>
            {line}
          </Txt>
        </View>
        {days ? (
          <Txt v="ref" soft maxFontSizeMultiplier={1.4}>
            {days} DAYS
          </Txt>
        ) : null}
        <Icon name={open ? 'down' : 'right'} size={18} color={c.text2} />
      </Pressable>
      {open ? <Opened onOpened={() => onOpened(row.current)}>{children}</Opened> : null}
    </View>
  );
}

function Opened({ onOpened, children }: { onOpened: () => void; children: React.ReactNode }) {
  // only as it opens: typing in it has its own way of staying in sight
  const seen = useRef(false);
  return (
    <View
      style={styles.opened}
      onLayout={() => {
        if (!seen.current) onOpened();
        seen.current = true;
      }}
    >
      {children}
    </View>
  );
}

/** A stretch of the Bible in your own words, and how much of it a day. */
function Own({ onStart }: { onStart: (p: { name: string; scope: string; pace: number }) => void }) {
  const { c } = useTheme();
  const [scope, setScope] = useState('');
  const [name, setName] = useState('');
  const [pace, setPace] = useState(1);
  const asked = scope.trim();
  const chosen = useMemo(() => {
    const words = asked.replace(/^gospel of /i, '');
    try {
      return { scope: words, chapters: chapterUnits(resolveScope(words)).length };
    } catch {
      return null;
    }
  }, [asked]);
  const days = chosen ? planDays(chosen.chapters, pace) : 0;
  return (
    <>
      <TextField value={scope} onChangeText={setScope} autoCorrect={false} placeholder="Romans, or Isaiah 40-55" accessibilityLabel="What to read. A book, chapters or a range" />
      {asked ? (
        <Txt v="ref" style={{ paddingHorizontal: 16 }} color={chosen ? c.text : c.danger} accessibilityLiveRegion="polite">
          {chosen ? `${chosen.chapters} ${chosen.chapters === 1 ? 'chapter' : 'chapters'} · ${days} ${days === 1 ? 'day' : 'days'}` : 'That isn’t a passage we recognize yet.'}
        </Txt>
      ) : null}
      <TextField value={name} onChangeText={setName} placeholder="Name (optional)" accessibilityLabel="Name, optional" />
      <View style={styles.pace} accessibilityRole="radiogroup">
        <Txt v="name" style={{ flex: 1 }}>
          Chapters a day
        </Txt>
        {[1, 2, 3, 4].map((n) => (
          <Press
            key={n}
            accessibilityRole="radio"
            accessibilityLabel={`${n} a day`}
            accessibilityState={{ checked: pace === n }}
            onPress={() => {
              haptic.pick();
              setPace(n);
            }}
            style={[styles.paceBtn, { backgroundColor: pace === n ? c.primary : c.fill }]}
          >
            <Txt v="name" color={pace === n ? c.onPrimary : c.text} maxFontSizeMultiplier={1.2}>
              {n}
            </Txt>
          </Press>
        ))}
      </View>
      <Button title="Start plan" onPress={() => chosen && onStart({ name: name.trim() || asked, scope: chosen.scope, pace })} disabled={!asked || !chosen} />
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 10, paddingRight: 4 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH + 18, paddingVertical: 11, paddingHorizontal: 18 },
  opened: { gap: 12, paddingHorizontal: 18, paddingTop: 2, paddingBottom: 20 },
  pace: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  paceBtn: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
});
