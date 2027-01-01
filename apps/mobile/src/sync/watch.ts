/**
 * The Bible CLI app on your Apple Watch, both ways. It's given your study as it
 * is now whenever that changes, and what you did on it is put in your study here:
 * a note you spoke, a highlight, a chapter you listened to, a prayer you prayed,
 * a day of your plan. It works while the two are apart, and nothing is let go of on the watch before it's safe here.
 */
import { AppState } from 'react-native';
import { File } from 'expo-file-system';
import { verseTexts } from '@/data/bible';
import { dailyVerse } from '@/data/daily';
import { chapterTimes, verseAt, voiceFor } from '@/data/narration';
import { settings } from '@/data/settings';
import { allHighlights, colorLegend, lastPlanDone, listNotes, listPlans } from '@/data/user';
import { chapterName, passageName } from '@/lib/names';
import { soon, steadily } from '@/lib/steadily';
import { revisions } from '@/lib/store';
import { listening } from '@/listen/player';
import { pieces } from '@/listen/soundFile';
import { writeDownNew } from '@/listen/writeDown';
import { readItem, takeFromWatch, type FromTray } from '@/watch/heard';
import { daysAhead, watchMarks, watchPlan, watchPrayers, type ForWatch, type WatchPlace } from '@/watch/pack';
import WatchLink from '../../modules/watch-link';
import { prayersHidden } from './devices';

/** Characters of Scripture that go along. Squeezed, it's well inside what a watch takes at once. */
const ROOM = 420_000;

/** Where you stopped listening, for the watch to go on from. One from before it was written down when isn't sent. */
function place(): WatchPlace | null {
  const { heard } = settings.get();
  if (!heard?.at || !heard.voice) return null;
  const { book, chapter, time, voice, at } = heard;
  const times = chapterTimes(voice, book, chapter);
  return { verse: (book * 1000 + chapter) * 1000 + Math.max(1, times ? verseAt(times, time) : 1), name: chapterName(book, chapter), time, voice, at };
}

async function study(room: number): Promise<ForWatch> {
  const { onboarded, translation, voice: chosen } = settings.get();
  if (!onboarded) return { ready: false, verses: [], prayers: [] };
  const now = Date.now();
  const voice = voiceFor(chosen, translation);
  const verses = await Promise.all(
    daysAhead(now).map(async ({ date, day }) => {
      const { start, end, text } = await dailyVerse(translation, date);
      return { day, start, end, text, ref: passageName(start, end) };
    }),
  );
  const plan = await watchPlan(await listPlans(), await lastPlanDone(), now, { verses: (start, end) => verseTexts(translation, start, end) }, room);
  const stopped = place();
  return {
    ready: true,
    verses,
    ...(plan ? { plan } : {}),
    translation,
    voice: voice.id,
    prayers: watchPrayers(await listNotes({ type: 'prayer' })),
    ...watchMarks(await colorLegend(), await allHighlights()),
    ...(stopped ? { place: stopped } : {}),
  };
}

let given = '';
async function give(): Promise<void> {
  if (!WatchLink?.here()) return;
  for (let room = ROOM; ; room = Math.floor(room / 2)) {
    const said = JSON.stringify(await study(room));
    if (said === given) return;
    try {
      await WatchLink.give(said);
      given = said;
      return;
    } catch (e) {
      if ((e as { code?: string }).code !== 'ERR_TOO_MUCH' || room < 1000) throw e;
    }
  }
}

async function take() {
  const came = (await WatchLink?.waiting()) ?? [];
  if (!came.length) return;
  const open: Array<{ close: () => void }> = [];
  try {
    const items = came.flatMap(({ item: json, sound: uri }): FromTray[] => {
      const item = readItem(json);
      if (!item) return [];
      if (!uri) return [{ item, sound: null }];
      const file = pieces(uri);
      open.push(file);
      return [{ item, sound: { bytes: new File(uri).size, read: file.read } }];
    });
    const { done, voices } = await takeFromWatch(items, (prayer) => settings.get().notesVisibleDefault && !(prayer && prayersHidden()));
    if (done.length) {
      // what they changed goes first: the watch stops counting its own marks once it's told they're here
      await give().catch(() => undefined);
      await WatchLink!.done(done);
    }
    for (const id of voices) void writeDownNew(id).catch(() => undefined);
  } finally {
    open.forEach((f) => f.close());
  }
}

let started = false;
export function startWatch(): void {
  if (started || !WatchLink) return;
  started = true;
  // one after the other, so an older study is never sent after a newer one
  const now = steadily(async () => {
    await take().catch(() => undefined);
    await give();
  }, () => undefined);
  now();
  WatchLink.addListener('onChange', now);
  // a new day, or a watch that was put on meanwhile
  AppState.addEventListener('change', now);
  const later = soon(now, 1200);
  // the place in a recording is a setting too, and changes with every verse: it's sent once you stop, here or on another device
  const said = () => {
    const { onboarded, translation, voice } = settings.get();
    return `${onboarded} ${translation} ${voice}`;
  };
  let was = said();
  settings.subscribe(() => {
    if (was !== (was = said())) later();
  });
  let playing = false;
  listening.subscribe(() => {
    const on = ['playing', 'waiting'].includes(listening.get()?.status ?? '');
    if (playing && !on) later();
    playing = on;
  });
  let seen = revisions.get();
  revisions.subscribe(() => {
    const r = revisions.get();
    if (r.plans !== seen.plans || r.notes !== seen.notes || r.highlights !== seen.highlights || r.legend !== seen.legend || (r.places !== seen.places && !playing)) later();
    seen = r;
  });
}

/** Everything was deleted here, so the watch has nothing left either. */
export async function eraseWatch(): Promise<void> {
  given = '';
  await WatchLink?.erase().catch(() => undefined);
}
