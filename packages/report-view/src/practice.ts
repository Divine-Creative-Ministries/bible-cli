/**
 * Something to do in the chat: a quiz, one question at a time as the phone asks
 * them (Quiz.tsx), or a verse to learn by covering more and more of it. Pure:
 * every tap gives a new state, and the same state is always drawn the same way.
 * It all stays here, unless they'd like to keep what they wrote. The agent is told
 * how it went, so the two of you can go on from there.
 */
import { wordsApart, type AppPage, type LearnPage, type PageChapter, type Piece, type QuizPage, type QuizQuestion } from '@bible-cli/api-schema';
import { mixOptions } from '@bible-cli/study/plans';
import { e, inline, line } from './html.ts';
import { passageSound } from './aloud.ts';
import { does, hearButton, icon, lineOf, more, nameRow, openPill, passageAt, readBy, round, state, turnTo, versesText, type Look } from './parts.ts';

/** A quiz being taken. Questions go by their place in the quiz. */
export interface Quizzing {
  /** which time around it is, so the options are mixed anew */
  round: number;
  /** what's asked this time, and how far along they are */
  list: readonly number[];
  at: number;
  /** what they picked, the last time each was asked */
  picked: Readonly<Record<number, string>>;
  /** what they wrote for the ones with nothing to pick from */
  said: Readonly<Record<number, string>>;
  /** they've looked at what a good answer has in it */
  shown: boolean;
  /** what they wrote is on its way to their journal, is there, or waits for their OK first */
  kept?: 'wait' | 'saved' | 'asked';
}
/** A verse being learned. */
export interface Learning {
  /** which of STEPS */
  step: number;
  /** which words are covered first. Another number covers others */
  turn: number;
  /** covered words that were pressed, by their place in the passage */
  open: ReadonlySet<number>;
  /** all of it is shown, to check */
  shown: boolean;
}
export type Practice = Quizzing | Learning;

/** Where practicing starts. Null for a page with nothing to practice on it. */
export function begins(page: AppPage): Practice | null {
  if (page.kind === 'learn') return { step: 0, turn: 0, open: new Set(), shown: false };
  return page.kind === 'quiz' ? { round: 0, list: page.questions.map((_, i) => i), at: 0, picked: {}, said: {}, shown: false } : null;
}

// --------------------------------------------------------------------- a quiz

/** The question that's up, by its place in the quiz. None once they're through. */
const upNow = (s: Quizzing): number | undefined => s.list[s.at];
const options = (q: QuizQuestion, s: Quizzing) => mixOptions(q, s.round);
const answered = (q: QuizQuestion, i: number, s: Quizzing) => (q.options ? i in s.picked : s.shown);

/** Picks an option by where it stands. The first one counts. */
export function pick(page: QuizPage, s: Quizzing, nth: number): Quizzing {
  const i = upNow(s);
  const q = page.questions[i ?? -1];
  const o = q && options(q, s)[nth];
  return i === undefined || !q || !o || answered(q, i, s) ? s : { ...s, picked: { ...s.picked, [i]: o } };
}
export const write = (s: Quizzing, text: string): Quizzing => (upNow(s) === undefined ? s : { ...s, kept: undefined, said: { ...s.said, [upNow(s)!]: text } });
export const compare = (s: Quizzing): Quizzing => ({ ...s, shown: true });
export const goOn = (s: Quizzing): Quizzing => ({ ...s, at: s.at + 1, shown: false });

export interface Result {
  /** the ones with a right answer, and how many they got */
  choice: number;
  got: number;
  missed: number[];
  /** the ones for their own words, and those with nothing written yet */
  own: number;
  open: number[];
}
export function resultOf(page: QuizPage, s: Quizzing): Result {
  const all = page.questions.map((q, i) => ({ q, i }));
  const choice = all.filter(({ q }) => q.options);
  const own = all.filter(({ q }) => !q.options);
  const missed = choice.filter(({ q, i }) => s.picked[i] !== q.right).map(({ i }) => i);
  return { choice: choice.length, got: choice.length - missed.length, missed, own: own.length, open: own.filter(({ i }) => !s.said[i]?.trim()).map(({ i }) => i) };
}
/** Asks some of them again: the ones they missed, the ones with nothing written, or all of them. */
export function again(page: QuizPage, s: Quizzing, which: string): Quizzing {
  const { missed, open } = resultOf(page, s);
  const list = which === 'missed' ? missed : which === 'open' ? open : page.questions.map((_, i) => i);
  return { ...s, round: s.round + 1, list, at: 0, shown: false, picked: Object.fromEntries(Object.entries(s.picked).filter(([i]) => !list.includes(Number(i)))) };
}

/** "3 of 4 right, and one answered in your own words" */
export function resultWords({ choice, got, own, open }: Result): string {
  const said = own - open.length;
  return [
    choice ? (got < choice ? `${got} of ${choice} right` : (['You got it right', 'Both right'][choice - 1] ?? `All ${choice} right`)) : '',
    own ? (open.length ? `${open.length} still to answer in your own words` : choice ? `${said === 1 ? 'one' : said} answered in your own words` : 'Answered in your own words') : '',
  ].filter(Boolean).join(', and ');
}

const LETTERS = 'ABCDEF';
const readAt = (ref: string, o: Look) => (o.turn ? `<button type="button" class="rl"${turnTo(passageAt(ref, o))}>${e(ref)}</button>` : `<span class="ref">${e(ref)}</span>`);
export function quizHtml(page: QuizPage, s: Quizzing, o: Look): string {
  const i = upNow(s);
  const q = i === undefined ? undefined : page.questions[i];
  const head = `<div class="qzh">${o.back && !o.full ? round('left', 'Back', 'back') : icon('quiz', 24)}<h1 tabindex="-1">${page.title ? line(page.title) : 'What stayed with you?'}</h1>${q ? `<span class="ref" aria-label="Question ${s.at + 1} of ${s.list.length}">${s.at + 1} / ${s.list.length}</span>` : ''}</div>`;
  return head + (q ? one(page, q, i!, s, o) : results(page, s, o));
}

function one(page: QuizPage, q: QuizQuestion, i: number, s: Quizzing, o: Look): string {
  const done = answered(q, i, s);
  const mine = s.picked[i];
  const right = mine === q.right;
  const choices = q.options
    ? `<div class="opts" role="group" aria-label="Answers">${options(q, s)
        .map((x, n) => {
          const how = done && x === q.right ? 'right' : done && x === mine ? 'wrong' : '';
          const says = how === 'right' ? ', the right answer' : how ? ', your answer, not quite right' : '';
          return `<button type="button"${does(`pick:${n}`)}${how ? ` data-is="${how}"` : ''}${done ? ' disabled' : ''}><i aria-hidden="true">${how ? icon(how === 'right' ? 'check' : 'close', 15) : LETTERS[n]}</i><span>${inline(x)}</span>${says ? `<span class="sr">${says}</span>` : ''}</button>`;
        })
        .join('')}</div>`
    : `<div class="own"><textarea rows="3" maxlength="4000" aria-label="${e(`Your answer. ${q.text}`)}" placeholder="Your answer">${e(s.said[i] ?? '')}</textarea></div>`;
  const good = q.explain || q.at;
  const passage = q.at && page.passages[q.at.ref];
  const after = done
    ? `<div class="why-so" tabindex="-1">${q.options ? `<h3>${right ? 'Right.' : 'Not quite.'}</h3>` : q.explain ? '<h3>What a good answer has in it</h3>' : ''}${q.explain ? `<p>${inline(q.explain)}</p>` : ''}${passage ? `<figure class="pc on"><figcaption>${readAt(q.at!.ref, o)}<span class="ref">${e(passage.translation)}</span></figcaption><blockquote>${versesText(passage)}</blockquote></figure>` : q.at ? readAt(q.at.ref, o) : ''}</div>`
    : '';
  const last = s.at === s.list.length - 1;
  const next = done || (!q.options && !good) ? `<button type="button" class="go"${does('next')}>${last ? 'See how you did' : 'Next question'}</button>` : q.options ? '' : `<button type="button" class="go line"${does('compare')}>Compare your answer</button>`;
  return `<h2 class="qq" tabindex="-1">${inline(q.text)}</h2>${choices}${after}${next}`;
}

function results(page: QuizPage, s: Quizzing, o: Look): string {
  const r = resultOf(page, s);
  const missed = r.missed.map((i) => page.questions[i]!);
  const look = missed.length
    ? `<h3>To look at again</h3><ul class="missed">${missed.map((q) => `<li><p>${inline(q.text)}</p><p><b>${inline(q.right!)}</b></p>${q.at ? readAt(q.at.ref, o) : ''}</li>`).join('')}</ul>`
    : '';
  const ways = [
    ...(missed.length ? [`<button type="button" class="go"${does('retake:missed')}>${missed.length === 1 ? 'Try that one again' : `Try those ${missed.length} again`}</button>`] : []),
    ...(r.open.length ? [`<button type="button" class="go${missed.length ? ' line' : ''}"${does('retake:open')}>Answer in your own words</button>`] : []),
    ...(o.ask ? [`<button type="button" class="go${missed.length || r.open.length ? ' line' : ''}"${does('talk')}>Talk it over with ${e(o.who)}</button>`] : []),
  ];
  const keep = r.own === r.open.length || !o.save ? '' : s.kept && s.kept !== 'wait' ? `<p class="after-it" role="status">${s.kept === 'saved' ? 'What you wrote is in your journal.' : 'What you wrote is waiting for your OK in the app.'}</p>` : more(s.kept ? 'Saving…' : 'Keep what you wrote', 'keep');
  return `<p class="did" tabindex="-1">${state(missed.length || r.open.length ? 'researching' : 'answered', 28)}<b>${resultWords(r)}.</b></p>${look}<div class="ways">${ways.join('')}</div><div class="mores">${keep}${more('Take it again from the start', 'retake:all')}</div>`;
}

/** What they wrote in a quiz, as a note of theirs: each question, with their answer under it. Null when they wrote nothing. */
export function quizNote(page: QuizPage, s: Quizzing): { title: string; text: string; refs: string[] } | null {
  const wrote = page.questions.flatMap((q, i) => (!q.options && s.said[i]?.trim() ? [{ q, said: s.said[i]!.trim() }] : []));
  if (!wrote.length) return null;
  return { title: page.title ? `${page.title}, in my own words` : 'In my own words', text: wrote.map(({ q, said }) => `**${q.text.trim()}**\n\n${said}`).join('\n\n'), refs: [...new Set(wrote.flatMap(({ q }) => (q.at ? [q.at.ref] : [])))] };
}

/** How keeping `note` went. Something else can have been written since it was sent, and that still has to be kept. */
export function keptAs(page: QuizPage, s: Quizzing, note: { text: string }, kept: Quizzing['kept']): Quizzing {
  if (quizNote(page, s)?.text === note.text) return { ...s, kept };
  return s.kept === 'wait' ? { ...s, kept: undefined } : s;
}

const short = (s: string, most = 400) => (s.length > most ? `${s.slice(0, most - 1).trimEnd()}…` : s);
/** What an agent hears of a quiz: where they are in it, or how it went. */
export function quizTold(page: QuizPage, s: Quizzing): string {
  const name = page.title ? `the quiz “${page.title}”` : 'the quiz';
  const i = upNow(s);
  if (i !== undefined) return `On the card in this chat, the user is taking ${name}. They're on question ${s.at + 1} of ${s.list.length}: “${page.questions[i]!.text}” If they ask about it, help them find it in the passage, and leave the answer to them.`;
  const r = resultOf(page, s);
  const wrong = r.missed.map((n) => `“${page.questions[n]!.text}” (they chose “${s.picked[n]}”, and it's “${page.questions[n]!.right}”)`);
  const own = page.questions.flatMap((q, n) => (!q.options && s.said[n]?.trim() ? [`“${q.text}” they answered: “${short(s.said[n]!.trim(), 1200)}”`] : []));
  return [`The user finished ${name}${s.round ? ', after trying some again' : ''}.`, r.choice ? `They got ${r.got} of ${r.choice} right.` : '', wrong.length ? `They missed ${wrong.join('; ')}.` : '', ...own.map((x) => `To ${x}`)].filter(Boolean).join(' ');
}
/** The same in their own voice, to start talking about it. */
export function quizSaid(page: QuizPage, s: Quizzing): string {
  const r = resultOf(page, s);
  const wrong = r.missed.map((n) => `“${page.questions[n]!.text}” I said “${s.picked[n]}”.`);
  const own = page.questions.flatMap((q, n) => (!q.options && s.said[n]?.trim() ? [`“${q.text}” I wrote: “${short(s.said[n]!.trim())}”`] : []));
  return [`I finished the quiz${page.title ? ` on ${page.title}` : ''}${r.choice ? `: ${r.got} of ${r.choice} right` : ''}. Let’s talk it over.`, wrong.length ? `I missed ${wrong.length === 1 ? 'this one' : 'these'}: ${wrong.join(' ')}` : '', ...own].filter(Boolean).join('\n\n');
}

// ------------------------------------------------------------ a verse to learn

export const STEPS: ReadonlyArray<{ name: string; how: string }> = [
  { name: 'Read it', how: 'Read it a few times, out loud if you can.' },
  { name: 'Some words', how: 'Say it, and fill in what’s covered. Press a word to see it.' },
  { name: 'First letters', how: 'Say it from the first letters.' },
  { name: 'By heart', how: 'Say all of it, then check.' },
];
export const step = (s: Learning, to: number): Learning => (to in STEPS ? { ...s, step: to, open: new Set(), shown: false } : s);
/** Shows a covered word, or covers it again. */
export function peek(s: Learning, word: number): Learning {
  const open = new Set(s.open);
  if (!open.delete(word)) open.add(word);
  return { ...s, open };
}
export const showAll = (s: Learning): Learning => ({ ...s, shown: !s.shown, open: new Set() });
export const others = (s: Learning): Learning => ({ ...s, turn: s.turn + 1, open: new Set(), shown: false });

const piecesOf = (c: PageChapter) => c.parts.flatMap((p) => (typeof p === 'string' ? [] : [[p[0] as string, p.slice(1) as Piece[]] as const]));
const every = (page: LearnPage): string[] => page.passage.chapters.flatMap((c) => piecesOf(c).flatMap(([, pieces]) => pieces.flatMap(([, , text]) => wordsApart(text.trim()).filter((_, i) => i % 2))));
/** The words that are covered, by their place. The first step covers every other word of any length, so the other half is ready for the next time. */
export function coveredIn(page: LearnPage, s: Learning): ReadonlySet<number> {
  const all = every(page).map((w, i) => ({ i, long: [...w].length }));
  if (!s.step) return new Set();
  if (s.step > 1) return new Set(all.filter((w) => s.step === 3 || w.long > 1).map((w) => w.i));
  const worth = all.filter((w) => w.long > 3);
  const some = worth.length > 1 ? worth : all;
  return new Set(some.filter((_, n) => n % 2 === s.turn % 2 || some.length === 1).map((w) => w.i));
}

export function learnHtml(page: LearnPage, s: Learning, o: Look): string {
  const { passage: p } = page;
  const covered = coveredIn(page, s);
  let at = -1;
  const word = (w: string) => {
    at++;
    // a word of one letter is its own first letter, and stands in the same row of lines
    if (!covered.has(at) || s.shown) return s.step === 2 && !s.shown ? `<span class="cw">${line(w)}</span>` : line(w);
    const open = s.open.has(at);
    const [first, ...rest] = [...w];
    const letter = s.step === 2 ? e(first!) : '';
    const says = open ? `${w}. Cover it again` : `${letter ? `${first}, covered` : 'A covered word'}. Show it`;
    // the word keeps its room, so nothing moves when it's shown
    return `<button type="button" class="cw" aria-pressed="${open}" aria-label="${e(says)}"${does(`peek:${at}`)}>${open ? line(w) : `${letter}<i>${e(letter ? rest.join('') : w)}</i>`}</button>`;
  };
  // a covered word is a button, and it has to stay with the comma after it and the quotation mark before
  const text = (t: string) =>
    t.split(/(\s+)/).map((run) => {
      const parts = wordsApart(run).map((part, i) => (i % 2 ? word(part) : e(part)));
      return parts.length > 1 && covered.size && !s.shown ? `<span class="nb">${parts.join('')}</span>` : parts.join('');
    }).join('');
  const one = p.start === p.end;
  const sound = passageSound(p);
  const words = p.chapters
    .flatMap((c) => piecesOf(c).map(([style, pieces]) => `<p class="${lineOf(style)}">${pieces.map(([v, starts, t]) => `${starts && v && !one ? `<sup>${v}</sup>` : ''}${text(t.trim())}`).join(' ')}</p>`))
    .join('');
  const steps = STEPS.map(({ name }, i) => `<button type="button" role="radio" aria-checked="${i === s.step}"${does(`step:${i}`)}>${name}</button>`).join('');
  const ways = [
    ...(covered.size ? [more(s.shown ? 'Cover it again' : 'Show all of it', 'show')] : []),
    ...(s.step === 1 && covered.size < every(page).length ? [more('Cover other words', 'others')] : []),
    ...(o.ask && s.step > 1 ? [more('Put it on my home screen', 'home')] : []),
  ];
  return `${nameRow(p.ref)}${o.back && !o.full ? round('left', 'Back', 'back') : ''}<div class="nm"><h1 tabindex="-1">${e(p.ref.replace(/^(\d) /, '$1 '))} <span class="ref">${e(p.translation)}</span></h1>${sound ? readBy(0, sound.by) : ''}</div>${sound ? hearButton(0, sound.name, sound.by, o) : ''}${o.open && !o.full ? openPill : ''}</div><div class="said lrn"${one ? ' data-one' : ''}><div class="chapter">${words}</div></div><div class="steps" role="radiogroup" aria-label="How much is covered">${steps}</div><p class="how-to">${STEPS[s.step]!.how}</p>${ways.length ? `<div class="mores">${ways.join('')}</div>` : ''}`;
}

export const learnTold = (page: LearnPage, s: Learning): string => `On the card in this chat, the user is learning ${page.passage.ref} (${page.passage.translation}) by heart. They're at “${STEPS[s.step]!.name}”.`;
export const homeSaid = (page: LearnPage): string => `Make me a home screen widget for learning ${page.passage.ref} (${page.passage.translation}) by heart.`;

export const isQuiz = (s: Practice): s is Quizzing => 'list' in s;