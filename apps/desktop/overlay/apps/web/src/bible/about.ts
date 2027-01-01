/** What goes along with the next thing said in a talk: the passage you're looking at, or a question from the board. */
import { withPassage, type About } from '@bible-cli/agents';
import { chapterName } from '@bible-cli/scripture/names';
import { useEffect } from 'react';
import { create } from 'zustand';
import { desk } from './desk';
import { pickedName, spans, useRoom } from './state';

/** What a question would be about, if it were asked now. */
export interface Matter {
  /** the same passage in the same translation is the same matter */
  key: string;
  ref: string;
  translation: string;
  verses?: number[];
  question?: string;
}

interface Talking {
  /** a question from the board that a talk is about, until it's been said or left out */
  pinned: Record<string, Matter>;
  /** what each talk has been told already, and what was left out of it */
  told: Record<string, string>;
  left: Record<string, string>;
  /** the words of the passage, fetched ahead so sending never waits */
  words: { key: string; text: string } | null;
}
export const useTalking = create<Talking>(() => ({ pinned: {}, told: {}, left: {}, words: null }));

/** More than this and the agent reads the passage itself. */
const MOST = 12;

function matterOf(thread: string, { pinned }: Talking, room: ReturnType<typeof useRoom.getState>): Matter | null {
  if (pinned[thread]) return pinned[thread];
  const { where, spot, picked, translation, ready } = room;
  if (!ready || where.room !== 'bible') return null;
  const ref = picked.length ? pickedName(picked) : chapterName(spot.book, spot.chapter);
  return { key: `${ref} ${translation}`, ref, translation, ...(picked.length ? { verses: picked } : null) };
}
/** What's in front of them as they type in a talk, unless they've left it out. */
export const aboutNow = (thread: string): Matter | null => {
  const t = useTalking.getState();
  const m = matterOf(thread, t, useRoom.getState());
  return m && t.left[thread] === m.key ? null : m;
};
const news = (thread: string, t: Talking, m: Matter | null) => (m && t.told[thread] !== m.key && t.left[thread] !== m.key ? m : null);

/** What goes with the next thing said in a talk, for showing it first. Null when there's nothing it hasn't been told. */
export function useMatter(thread: string): Matter | null {
  const talking = useTalking();
  const room = useRoom();
  const matter = news(thread, talking, matterOf(thread, talking, room));
  const key = matter?.key;
  useEffect(() => {
    if (!matter?.verses || matter.verses.length > MOST) return;
    let live = true;
    void Promise.all(spans(matter.verses).map((s) => desk.quote(matter.translation as never, s.start, s.end))).then(
      (parts) => live && useTalking.setState({ words: { key: matter.key, text: parts.join('\n') } }),
      () => undefined,
    );
    return () => void (live = false);
  }, [key]);
  return matter;
}
/** The question from the board has had its turn, so the page goes along again. */
const unpin = ({ pinned }: Talking, thread: string, m: Matter) => (pinned[thread]?.key === m.key ? Object.fromEntries(Object.entries(pinned).filter(([t]) => t !== thread)) : pinned);
export const leaveOut = (thread: string, m: Matter): void => useTalking.setState((t) => ({ left: { ...t.left, [thread]: m.key }, pinned: unpin(t, thread, m) }));

/** what went along with the thing being sent in each talk, until it's there */
const going = new Map<string, Matter>();
/** Puts the passage with what's being sent. Called by the composer as it sends. */
export function withAbout(thread: string, text: string): string {
  const talking = useTalking.getState();
  const m = news(thread, talking, matterOf(thread, talking, useRoom.getState()));
  going.delete(thread);
  if (!m) return text;
  going.set(thread, m);
  const words = talking.words?.key === m.key ? talking.words.text : m.verses ? 'Read these verses with the Bible tools.' : 'This is the chapter open on their screen. Read it with the Bible tools when you need it.';
  return withPassage(text, { ref: m.ref, translation: m.translation, text: words, ...(m.question ? { question: m.question } : null) } satisfies About);
}

/** It arrived, so the talk has been told. One that didn't get through takes the passage along again when it's sent again. */
export function wasSent(thread: string): void {
  const m = going.get(thread);
  if (!m) return;
  going.delete(thread);
  useTalking.setState((t) => ({ told: { ...t.told, [thread]: m.key }, pinned: unpin(t, thread, m) }));
}
