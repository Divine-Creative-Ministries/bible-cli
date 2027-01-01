/**
 * What's next in a reading plan: the day they're on, on a card (show_today), and
 * under the chapter that day's reading ends in, where it can be marked read.
 */
import { TODAY_PLANS, type AppPage, type Place, type PlanFoot, type TodayPlan } from '@bible-cli/api-schema';
import { passageName } from '@bible-cli/scripture/names';
import { passageLink, passagePath, SITE } from '@bible-cli/study/links';
import { planPage, readingNow, refsIn, theirs, type PageSources } from './pages.ts';
import { place } from './report.ts';
import { soundsOf } from './sound.ts';

type Raw = Record<string, unknown>;

const chapterOf = (id: number) => Math.floor(id / 1000);
/** One chapter, or several from first to last. */
const isWhole = (at: Place) => at.start % 1000 <= 1 && at.end % 1000 === 999;

/** A day's readings by where they are. Chapters that follow each other are read as one. None when one of them is called something we can't read. */
export function readingsOf(labels: readonly string[]): Place[] {
  const out: Place[] = [];
  let all: Place[];
  try {
    all = labels.map((label) => place(label, 'today'));
  } catch {
    return [];
  }
  for (const at of all) {
    const last = out.at(-1);
    if (last && isWhole(last) && isWhole(at) && chapterOf(at.start) === chapterOf(last.end) + 1) Object.assign(last, { end: at.end, ref: passageName(last.start, at.end) });
    else out.push(at);
  }
  return out;
}

function linkTo(translation: string, { start, end }: Place): string {
  const book = Math.floor(start / 1e6);
  const chapter = chapterOf(start) % 1000;
  const verses = chapterOf(start) === chapterOf(end) && end % 1000 !== 999 ? Array.from({ length: end - start + 1 }, (_, i) => start + i).filter((id) => id % 1000) : [];
  return verses.length ? passageLink(translation, verses) : SITE + passagePath(translation, book, chapter);
}

/** The plans they're in the middle of, or the one that was asked for. Null when there's none by that id. */
export async function todayPage(id: string | null, from: PageSources): Promise<AppPage | null> {
  const { store, audio } = from;
  // RPC typing can't express these; they're plain JSON objects
  const all = (await store.plans(id ?? undefined)) as unknown as Raw[];
  if (id && !all.length) return null;
  // the ones they've begun come before those they've only kept for later
  const begun = (p: Raw) => Number(Number(p.cursor) > 0);
  const going = id ? all : all.filter((p) => typeof p.day === 'number').sort((a, b) => begun(b) - begun(a));
  const translation = (await readingNow(from))?.translation ?? 'BSB';
  const plans = await Promise.all(
    going.slice(0, TODAY_PLANS).map(async (p): Promise<TodayPlan> => {
      const [whole] = id ? [p] : ((await store.plans(String(p.id))) as unknown as Raw[]);
      const { about: _, schedule, parts: __, every_day, ...plan } = planPage(whole ?? p).plan;
      const day = schedule.find((d) => d.day === plan.day);
      return {
        ...plan, ...(day?.title ? { title: day.title } : {}), ...(day?.note ? { note: day.note } : {}),
        reads: readingsOf(plan.today).map((at) => ({ ...at, url: linkTo(translation, at), ...soundsOf(translation, at, audio) })),
        after: plan.day ? [...every_day, ...(day?.after ?? [])] : [],
      };
    }),
  );
  return { kind: 'today', plans, more: Math.max(0, going.length - TODAY_PLANS), over: id ? 0 : all.length - going.length, one: id !== null, at: new Date().toISOString() };
}

/** Where a chapter is the end of the day's reading in one of their plans. `verses` are the ones on the page, or none for all of it. */
export async function footOf(book: number, chapter: number, verses: readonly number[], from: PageSources): Promise<{ foot?: PlanFoot }> {
  if (!theirs(from).may('plans')) return {};
  const here = book * 1e6 + chapter * 1e3;
  for (const p of (await from.store.plans()) as unknown as Raw[]) {
    const { day } = p;
    if (typeof day !== 'number') continue;
    const reads = readingsOf(refsIn(p.today));
    const last = reads.at(-1);
    if (!last || chapterOf(last.end) !== here / 1000) continue;
    // with only a few verses of it on the page, they haven't read it yet
    if (verses.length && (here + verses[0]! > Math.max(last.start, here + 1) || here + verses.at(-1)! < last.end)) continue;
    const [whole] = (await from.store.plans(String(p.id))) as unknown as Raw[];
    const { plan } = planPage(whole ?? p);
    const on = (n: number) => plan.schedule.find((d) => d.day === n);
    const next = on(day + 1);
    return {
      foot: {
        id: plan.id, name: plan.name, day, days: plan.days,
        ref: reads.length === 1 && isWhole(last) && chapterOf(last.start) === chapterOf(last.end) ? null : reads.map((r) => r.ref).join(', '),
        next: next ? (readingsOf(next.read)[0]?.ref ?? null) : null, after: [...plan.every_day, ...(on(day)?.after ?? [])],
      },
    };
  }
  return {};
}
