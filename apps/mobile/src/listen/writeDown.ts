/**
 * Turning a recording into words, on this phone and nowhere else. It starts by
 * itself when you stop recording. What can't be done now is tried again the next
 * time the app opens, and the recording is there either way.
 */
import { AppState } from 'react-native';
import { BOOKS } from '@divine-creative-ministries/bible-core';
import { getVoice, stopWaiting, toHear, waitToHear, writeWords } from '@/data/user';
import { createStore } from '@/lib/store';
import transcribe from '../../modules/transcribe';
import { soundFile } from './soundFile';

/** `later` waits for something, like a language still being fetched. `never` is a phone that can't. */
export type Writing = 'working' | 'later' | 'never';
export const writing = createStore<Record<string, Writing>>({});
const mark = (id: string, to: Writing | undefined) =>
  writing.set((all) => {
    const { [id]: _, ...rest } = all;
    return to ? { ...rest, [id]: to } : rest;
  });

/** Names it might not expect to hear. */
const HINTS = BOOKS.map((b) => b.name);

/**
 * Whoever has the note open, and would write over words put in behind its back.
 * Says true when it will keep them itself.
 */
type Editor = (words: string) => boolean;
const open = new Map<string, Editor>();
export function editing(noteId: string, add: Editor): () => void {
  open.set(noteId, add);
  return () => {
    if (open.get(noteId) === add) open.delete(noteId);
  };
}

let line: Promise<unknown> = Promise.resolve();
/** Writes one down. They wait their turn: a phone does one at a time. */
export function writeDown(id: string): Promise<void> {
  if (writing.get()[id] === 'working') return Promise.resolve();
  mark(id, 'working');
  const work = line.then(() => hear(id));
  line = work.catch(() => undefined);
  return work;
}

async function hear(id: string): Promise<void> {
  try {
    const v = await getVoice(id);
    if (!v || v.heard) {
      await stopWaiting(id);
      return mark(id, undefined);
    }
    if (!transcribe || (await transcribe.ready()) === 'never') throw Object.assign(new Error(), { code: 'ERR_NEVER' });
    const file = await soundFile(v);
    if (!file) throw new Error('not all here');
    const words = await transcribe.write(file.uri, HINTS);
    const kept = words.trim() ? open.get(v.note_id)?.(words.trim()) : false;
    await writeWords(id, kept ? '' : words);
    mark(id, undefined);
  } catch (e) {
    const never = (e as { code?: string }).code === 'ERR_NEVER';
    // nothing to try again for on a phone that can't
    await (never ? stopWaiting(id) : waitToHear(id)).catch(() => undefined);
    mark(id, never ? 'never' : 'later');
  }
}

/** A recording that was just made. */
export async function writeDownNew(id: string): Promise<void> {
  // if the app is closed before it's done, it's still waiting next time
  await waitToHear(id);
  await writeDown(id);
}

async function again() {
  for (const id of await toHear()) if (writing.get()[id] !== 'working') await writeDown(id);
}
export function startWritingDown(): void {
  void again().catch(() => undefined);
  // a watch can have the phone open the app without showing it
  let away = AppState.currentState === 'background';
  AppState.addEventListener('change', (to) => {
    if (to === 'background') away = true;
    else if (to === 'active' && away) {
      away = false;
      void again().catch(() => undefined);
    }
  });
}
