/**
 * One story or saying in two to four places, side by side: an event in the
 * Gospels, Kings and Chronicles, a prophecy and where it's quoted. An agent says
 * which passages, and which scenes of them belong together. The words come from
 * the Bible, and what they share is found by comparing them (alike.ts).
 */
import { BESIDE_LIMITS, compared, type AppPage, type BesidePage, type CardPassage, type Piece, type Place } from '@bible-cli/api-schema';
import { passageName } from '@bible-cli/scripture/names';
import { onCard, readingNow, translationOf, versesIn, type PageSources } from './pages.ts';
import { bad, isObject, list, place, words } from './report.ts';

export interface BesideAsk {
  title: string | null;
  translation: string | null;
  passages: Place[];
  /** none when they stand beside each other as they are */
  parts: Array<{ title: string | null; at: Array<Place | null> }>;
}

/** What show_side_by_side was asked for, checked. */
export function besideAsk(args: Record<string, unknown>): BesideAsk {
  const passages = list(args.passages, BESIDE_LIMITS.passages, "'passages'").map((x, i) => place(x, `passages[${i}]`));
  if (passages.length < 2) return bad(`'passages' needs two or more, e.g. ["Matthew 3:13-17", "Mark 1:9-11"]. To show one, use show_verse.`);
  const parts = list(args.parts, BESIDE_LIMITS.parts, "'parts'").map((x, i) => {
    const one = isObject(x) ? x : { refs: x };
    const refs = list(one.refs, BESIDE_LIMITS.passages, `parts[${i}].refs`);
    if (refs.length !== passages.length) return bad(`parts[${i}].refs needs ${passages.length} passages, one for each of 'passages' and in the same order. Use "" for one that leaves it out.`);
    const at = refs.map((r, p) => {
      if (r === null || (typeof r === 'string' && !r.trim())) return null;
      const here = place(r, `parts[${i}].refs[${p}]`);
      const whole = passages[p]!;
      return here.start >= whole.start && here.end <= whole.end ? here : bad(`parts[${i}].refs[${p}]: ${here.ref} isn't in ${whole.ref}, and it stands under that one. Keep them in the order of 'passages'.`);
    });
    if (!at.some(Boolean)) return bad(`parts[${i}].refs has no passage in it.`);
    return { title: words(one.title, BESIDE_LIMITS.title, `parts[${i}].title`) ?? null, at };
  });
  return { title: words(args.title, BESIDE_LIMITS.title, "'title'") ?? null, translation: translationOf(args), passages, parts };
}

const count = (p: CardPassage | null) => (p ? p.chapters.reduce((n, c) => n + versesIn(c.parts).filter(Boolean).length, 0) : 0);

export async function buildBeside(ask: BesideAsk, from: PageSources): Promise<AppPage> {
  const translation = ask.translation ?? (await readingNow(from))?.translation ?? 'BSB';
  const rows = ask.parts.length ? ask.parts : [{ title: null, at: ask.passages }];
  const parts = await Promise.all(rows.map(async ({ title, at }) => ({ title, at: await Promise.all(at.map((p) => (p ? onCard(p, translation, from, true) : null))) })));
  const verses = parts.flatMap((p) => p.at).reduce((n, p) => n + count(p), 0);
  const most = ask.parts.length ? BESIDE_LIMITS.verses : BESIDE_LIMITS.alone;
  if (verses > most) return bad(ask.parts.length ? `That's ${verses} verses, and this holds ${most}. Show the scenes your answer is about.` : `That's ${verses} verses at once. Give 'parts', so that each scene stands beside the same scene, or show the verses your answer is about.`);
  return { kind: 'beside', title: ask.title, translation, passages: ask.passages.map(({ ref, start, end }) => ({ ref, start, end })), parts };
}

const said = (p: CardPassage) => p.chapters.flatMap((c) => c.parts.flatMap((x) => (typeof x === 'string' ? [] : (x.slice(1) as Piece[]).map(([, , text]) => text.trim())))).join(' ');
const HOW_MANY = ['', '', 'both', 'all three', 'all four'];
/** shared stretches an agent is told about. The rest are too short to talk about */
const TOLD = 12;
/** What stands on the card, and what they share, for the agent to talk about. */
export function besideWords({ title, translation, passages, parts }: BesidePage): string {
  const { scenes, shared } = compared(parts);
  const rows = parts.map((part, scene) =>
    [
      part.title ? `## ${part.title}` : '',
      ...part.at.map((p, i) => {
        if (p) return `${p.ref}: ${said(p)}`;
        const { elsewhere } = scenes[scene]![i]!;
        return `${passages[i]!.ref}: ${elsewhere.length ? `nothing was given for it here, but it has some of the same words in ${elsewhere.map((v) => passageName(v)).join(', ')}` : 'leaves this out'}`;
      }),
    ].filter(Boolean).join('\n\n'),
  );
  const told = shared.slice(0, TOLD).map((s) => `- in ${s.in.length === passages.length ? HOW_MANY[passages.length] : s.in.map((i) => passages[i]!.ref).join(' and ')}: “${s.words}”`);
  return [`# ${title ?? 'Side by side'} (${translation})`, ...rows, told.length ? `The same words, longest first:\n${told.join('\n')}` : 'They share no wording.', `What’s the same is told by the wording of the ${translation}. Another translation, or the Greek or Hebrew, can agree in more places or in fewer.`].join('\n\n');
}
