/**
 * A few questions about what you read, one at a time. You're told right away
 * whether it was right, why, and where the Bible says so. One with nothing to
 * choose from you answer in your own words, written or said, and then see what
 * a good answer has in it. What you missed can be asked again as often as you like.
 */
import React, { useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { Ask, Note, Plan, QuizAnswer, QuizQuestion } from '@bible-cli/api-schema';
import { useSettings } from '@/data/settings';
import { answerTo, inOwnWords, mixOptions, saveAnswer, setAnswersVisible, writtenFor } from '@/data/user';
import type { FollowTyping } from '@/lib/followTyping';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, radius, TOUCH } from '@/theme/tokens';
import { Icon } from '../Icon';
import { StateMark } from '../marks';
import { PassageCard, withScripts } from '../Passage';
import { openAt } from '../reader/travel';
import { Txt } from '../Txt';
import { Button, LinkText, Press } from '../ui';
import { Writing } from './Writing';

type QuizAsk = Extract<Ask, { type: 'quiz' }>;
interface Props {
  plan: Plan;
  ask: QuizAsk;
  day: number;
  notes: Note[];
  answers: QuizAnswer[];
  typed: FollowTyping;
}

export function Quiz({ plan, ask, day, notes, answers, typed }: Props) {
  const { c } = useTheme();
  const noteFor = (q: QuizQuestion) => writtenFor(notes, inOwnWords(q)!, day);
  const done = (q: QuizQuestion) => (q.options ? !!answerTo(answers, day, q) : !!noteFor(q));
  // the ones still to answer; where you left off, if you've been here before
  const [round, setRound] = useState(() => ({ n: 0, list: ask.questions.filter((q) => !done(q)) }));
  const [at, setAt] = useState(0);
  const again = (list: QuizQuestion[]) => {
    haptic.pick();
    setRound((r) => ({ n: r.n + 1, list }));
    setAt(0);
  };

  const visibleDefault = useSettings((s) => s.notesVisibleDefault);
  const mine = ask.questions.flatMap((q) => (q.options ? (answerTo(answers, day, q) ?? []) : []));
  const [chosen, setChosen] = useState<boolean | null>(null);
  const visible = chosen ?? mine[0]?.agent_visible ?? visibleDefault;

  const q = round.list[at];
  return (
    <View style={[styles.box, { backgroundColor: c.fill }]}>
      <View style={styles.head}>
        <Icon name="quiz" size={22} />
        <Txt v="h3" heading style={{ flex: 1 }}>
          {ask.title ?? 'What stayed with you?'}
        </Txt>
        {q ? (
          <Txt v="ref" soft maxFontSizeMultiplier={cap.title} accessibilityLabel={`Question ${at + 1} of ${round.list.length}`}>
            {at + 1} / {round.list.length}
          </Txt>
        ) : null}
      </View>
      {q ? (
        <One
          key={`${round.n} ${at}`}
          q={q}
          seed={round.n}
          last={at === round.list.length - 1}
          onPick={(picked) => saveAnswer(plan.id, day, q, picked, visible)}
          onNext={() => setAt(at + 1)}
        >
          {q.options ? null : <Writing plan={plan} ask={inOwnWords(q)!} day={day} note={noteFor(q)} label={`Your answer. ${q.text}`} placeholder="Your answer" typed={typed} />}
        </One>
      ) : (
        <>
          <Result questions={ask.questions} day={day} answers={answers} noteFor={noteFor} onAgain={again} />
          {mine.length ? (
            <Press
              accessibilityRole="switch"
              accessibilityLabel="Agents can see how you did"
              accessibilityState={{ checked: visible }}
              onPress={() => {
                haptic.pick();
                setChosen(!visible);
                void setAnswersVisible(plan.id, day, !visible);
              }}
              style={styles.who}
            >
              <Icon name={visible ? 'eye' : 'eyeOff'} size={18} />
              <Txt v="note" style={{ flexShrink: 1 }}>
                {visible ? 'Your agents can see how you did' : 'Hidden from agents'}
              </Txt>
            </Press>
          ) : null}
        </>
      )}
    </View>
  );
}

const LETTERS = 'ABCDEF';

function One({ q, seed, last, onPick, onNext, children }: { q: QuizQuestion; seed: number; last: boolean; onPick: (picked: string) => Promise<void>; onNext: () => void; children: React.ReactNode }) {
  const { c } = useTheme();
  const options = useMemo(() => mixOptions(q, seed), [q, seed]);
  const [picked, setPicked] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const answered = q.options ? picked !== null : shown;
  const right = picked === q.right;
  const held = useRef(false);

  const pick = (o: string) => {
    if (held.current) return; // two fingers, two answers
    held.current = true;
    setPicked(o);
    if (o === q.right) haptic.done();
    else haptic.pick();
    AccessibilityInfo.announceForAccessibility(o === q.right ? 'Right.' : `Not quite. The answer is ${q.right}.`);
    void onPick(o).catch(() => undefined);
  };
  const more = !!q.explain || !!q.at;
  const compare = () => {
    Keyboard.dismiss(); // it would cover what you're comparing with
    setShown(true);
    if (q.explain) AccessibilityInfo.announceForAccessibility(`What a good answer has in it. ${q.explain}`);
  };
  return (
    <View style={{ gap: 12 }}>
      <Txt v="name">{withScripts(q.text)}</Txt>
      {q.options ? (
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {options.map((o, i) => {
            const isRight = answered && o === q.right;
            const isWrong = answered && o === picked && !right;
            return (
              <Pressable
                key={o}
                accessibilityRole="radio"
                accessibilityState={{ checked: o === picked, disabled: answered }}
                accessibilityLabel={`${o}${isRight ? '. The right answer' : isWrong ? '. Your answer, not quite right' : ''}`}
                disabled={answered}
                onPress={() => pick(o)}
                style={({ pressed }) => [
                  styles.option,
                  { backgroundColor: isRight ? c.gold : c.card, borderColor: isWrong ? c.danger : isRight ? c.gold : 'transparent', opacity: answered && !isRight && !isWrong ? 0.55 : 1 },
                  pressed && { opacity: 0.72 },
                ]}
              >
                <View style={[styles.letter, { backgroundColor: isRight ? c.onGold : c.fill }]}>
                  {isRight || isWrong ? (
                    <Icon name={isRight ? 'check' : 'close'} size={15} weight={2.8} color={isRight ? c.gold : c.danger} />
                  ) : (
                    <Txt v="refSmall" maxFontSizeMultiplier={1.2}>
                      {LETTERS[i]}
                    </Txt>
                  )}
                </View>
                <Txt color={isRight ? c.onGold : c.text} style={{ flex: 1 }}>
                  {withScripts(o)}
                </Txt>
              </Pressable>
            );
          })}
        </View>
      ) : (
        children
      )}
      {answered ? (
        <View style={{ gap: 10 }}>
          {q.options ? <Txt v="name">{right ? 'Right.' : 'Not quite.'}</Txt> : q.explain ? <Txt v="name">What a good answer has in it</Txt> : null}
          {q.explain ? <Txt>{withScripts(q.explain)}</Txt> : null}
          {q.at ? <PassageCard start={q.at.start} end={q.at.end} bar={c.gold} /> : null}
        </View>
      ) : null}
      {answered || (!q.options && !more) ? (
        <Button title={last ? 'See how you did' : 'Next question'} onPress={onNext} />
      ) : q.options ? null : (
        <Button variant="outline" title="Compare your answer" onPress={compare} />
      )}
    </View>
  );
}

function Result({ questions, day, answers, noteFor, onAgain }: { questions: QuizQuestion[]; day: number; answers: QuizAnswer[]; noteFor: (q: QuizQuestion) => Note | null; onAgain: (list: QuizQuestion[]) => void }) {
  const { c } = useTheme();
  const big = useWindowDimensions().fontScale >= 1.6;
  const choice = questions.filter((q) => q.options);
  const missed = choice.filter((q) => !answerTo(answers, day, q)?.correct);
  const own = questions.filter((q) => !q.options);
  const said = own.filter(noteFor).length;
  const got = choice.length - missed.length;
  const words = [
    choice.length ? (missed.length ? `${got} of ${choice.length} right` : ['You got it right', 'Both right'][choice.length - 1] ?? `All ${choice.length} right`) : '',
    own.length ? (said === own.length ? (choice.length ? `${said === 1 ? 'one' : said} answered in your own words` : 'Answered in your own words') : `${own.length - said} still to answer in your own words`) : '',
  ].filter(Boolean);
  return (
    <View style={{ gap: 14 }}>
      <View style={[styles.head, big && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <StateMark state={missed.length || said < own.length ? 'researching' : 'answered'} size={28} />
        <Txt v="name" style={big ? null : { flex: 1 }}>
          {words.join(', and ')}.
        </Txt>
      </View>
      {missed.length ? (
        <View style={{ gap: 12 }}>
          <Txt v="name" soft>
            To look at again
          </Txt>
          {missed.map((q) => (
            <View key={q.text} style={[styles.missed, { borderLeftColor: c.gold }]}>
              <Txt v="small" soft>
                {withScripts(q.text)}
              </Txt>
              <Txt>{withScripts(q.right!)}</Txt>
              {q.at ? (
                <LinkText label={`Read ${q.at.ref}`} onPress={() => openAt(q.at!.start, { end: q.at!.end })}>
                  {q.at.ref}
                </LinkText>
              ) : null}
            </View>
          ))}
          <Button title={missed.length === 1 ? 'Try that one again' : `Try those ${missed.length} again`} onPress={() => onAgain(missed)} />
        </View>
      ) : null}
      {said < own.length ? <Button variant={missed.length ? 'outline' : 'primary'} title="Answer in your own words" onPress={() => onAgain(own.filter((q) => !noteFor(q)))} /> : null}
      <Button small variant="outline" title="Take it again from the start" onPress={() => onAgain(questions)} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.l, padding: 16, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: TOUCH + 6, borderRadius: radius.m, borderWidth: 1.5, paddingVertical: 10, paddingHorizontal: 12 },
  letter: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  missed: { borderLeftWidth: 3, paddingLeft: 12, gap: 2 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: TOUCH, marginVertical: -6 },
});
