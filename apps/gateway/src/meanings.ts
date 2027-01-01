/**
 * What a Greek or Hebrew word can mean, and which of its meanings a verse has
 * (packages/senses), for agents: word_meanings reads it out, and show_word's card
 * says it of the verse it was asked about. In the app it's on the page of a word.
 */
import type { Place, WordMeant } from '@bible-cli/api-schema';
import { passageName } from '@bible-cli/scripture/names';
import { credit, inShort, meanings, type Meanings, type MeaningsOf, type Sense } from '@bible-cli/senses';
import type { Env } from './env.ts';
import { library, partLine } from './library.ts';
import { bad, place, strongsOf } from './report.ts';

/** A file has a hundred words, about 35 KB of them. */
const files = library('senses', '', 24);
/** The meanings, for one request. */
export const meaningsIn = (env: Env): MeaningsOf => meanings(files(env));

/** What each use of a word in a passage means, in order. One can have two meanings, where either could be meant. */
function usesIn(word: Meanings, { start, end }: Pick<Place, 'start' | 'end'>): Array<{ verse: number; senses: Sense[] }> {
  const uses = new Map<string, { verse: number; word: number; senses: Sense[] }>();
  for (const s of word.senses) {
    for (const at of word.spots(s.id)) {
      if (at.verse < start || at.verse > end) continue;
      const k = `${at.verse}.${at.word}`;
      uses.set(k, { ...at, senses: [...(uses.get(k)?.senses ?? []), s] });
    }
  }
  return [...uses.values()].sort((a, b) => a.verse - b.verse || a.word - b.word);
}

/** For a word's card: what it means in the verse it was looked up from. Null when the dictionary doesn't say, and nothing else on the card goes with it. */
export async function meantAt(all: MeaningsOf, strongs: string, at: Place | null): Promise<WordMeant | null> {
  // a whole chapter has it too many times for one line
  if (!at || at.end % 1000 === 999) return null;
  try {
    const word = await all.of(strongs);
    const says = word ? usesIn(word, at).map((u) => u.senses.map((s) => inShort(s))) : [];
    const each = [...new Map(says.map((s) => [s.join('|'), s])).values()];
    return each.length ? { ref: at.ref, says: each, credit: credit(strongs) } : null;
  } catch (err) {
    console.error('the meanings couldn’t be read', err);
    return null;
  }
}
/** "wind, or breath; and Spirit": two that could each be meant, and another use beside them. */
export const meantLine = ({ says }: WordMeant): string => says.map((either) => either.map((s) => `“${s}”`).join(' or ')).join(', and ');

// -------------------------------------------------------- word_meanings

export interface MeaningsAsk {
  strongs: string;
  at: Place | null;
  /** the number of one of them, as this tool gave it */
  meaning: number | null;
  part: number;
}
export function meaningsAsk(args: Record<string, unknown>): MeaningsAsk {
  const number = (name: 'meaning' | 'part') => {
    const n = args[name] ?? null;
    return n === null || (Number.isInteger(n) && (n as number) > 0) ? (n as number | null) : bad(`'${name}' is a number from 1.`);
  };
  return { strongs: strongsOf(args.strongs, "'strongs'"), at: args.ref ? place(args.ref, "'ref'") : null, meaning: number('meaning'), part: number('part') ?? 1 };
}

/** verses given with each meaning, when it's not the one that was asked for */
const FEW = 5;
/** and of the one that was, in one part */
const MANY = 400;
/** lines on a passage */
const USES = 100;

/** "John 1:5, 12:35; 1 Thessalonians 5:4" */
function listed(verses: readonly number[]): string {
  let last = '';
  return verses
    .map((v, i) => {
      const name = passageName(v);
      const cut = name.lastIndexOf(' ');
      const same = name.slice(0, cut) === last;
      last = name.slice(0, cut);
      return `${i ? (same ? ', ' : '; ') : ''}${same ? name.slice(cut + 1) : name}`;
    })
    .join('');
}
const versesOf = (word: Meanings, s: Sense) => [...new Set(word.spots(s.id).map((p) => p.verse))];
const sentence = (s: string) => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}${/[.!?]$/.test(s) ? '' : '.'}` : '');
const times = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'time' : 'times'}`;
/** One meaning, with everything the dictionary says of it. */
const told = (s: Sense): string =>
  [`**${s.short.join('; ') || s.says}**${s.unsure ? ' (nobody is sure)' : ''}.`, s.short.length ? sentence(s.says) : '', s.literally ? `Word for word: “${s.literally}”.` : ''].filter(Boolean).join(' ');

export async function readMeanings({ strongs, at, meaning, part }: MeaningsAsk, env: Env): Promise<string> {
  const word = await meaningsIn(env).of(strongs);
  if (!word) return bad(`There's nothing on ${strongs} here. It can be a name, which name_lookup has, or one of the few common words the dictionaries don't have yet. word_study has what other dictionaries say.`);
  const { senses } = word;
  if (meaning !== null) {
    const s = senses[meaning - 1] ?? bad(`${strongs} has ${senses.length === 1 ? 'one meaning' : `${senses.length} meanings`} here. Give a number from 1 to ${senses.length}.`);
    const inside = versesOf(word, s).filter((v) => !at || (v >= at.start && v <= at.end));
    const parts = Math.max(1, Math.ceil(inside.length / MANY));
    const n = Math.min(part, parts);
    return [
      `# ${strongs}, meaning ${meaning}`,
      told(s),
      senses.length === 1 ? `It's the only one, so it's what the word means wherever it's used (${times(s.times)}). To find those verses, use lemma.`
      : inside.length ? `${at ? `In ${at.ref}` : `Everywhere it means this, ${times(s.times)} in all`}: ${listed(inside.slice((n - 1) * MANY, n * MANY))}.`
      : `It doesn't mean this anywhere in ${at!.ref}.`,
      partLine(n, parts, `strongs: "${strongs}", meaning: ${meaning}${at ? `, ref: "${at.ref}"` : ''}`),
      credit(strongs),
    ].filter(Boolean).join('\n\n');
  }
  const uses = at ? usesIn(word, at) : [];
  // a verse that says it three times and means the same is one line
  const lines = new Map<string, number>();
  for (const u of uses) {
    const says = `${passageName(u.verse)}: ${u.senses.map((s) => `“${inShort(s)}” (${s.id + 1})`).join(' or ')}`;
    lines.set(says, (lines.get(says) ?? 0) + 1);
  }
  const listing = [...lines].map(([says, n]) => `- ${says}${n > 1 ? `, ${times(n)}` : ''}`);
  return [
    `# What ${strongs} means${at ? ` in ${at.ref}` : ''}`,
    !at || senses.length === 1 ? ''
    : listing.length ? `${listing.slice(0, USES).join('\n')}${listing.length > USES ? `\n- and ${listing.length - USES} more. Ask for a shorter passage.` : ''}${uses.some((u) => u.senses.length > 1) ? '\n\nWhere it gives two, either could be meant.' : ''}`
    : `The dictionary doesn't say which one it has there, or the word isn't in it. Check with interlinear, and don't guess.`,
    senses.length === 1 ? 'It has one meaning, wherever it’s used:' : `## Everything it can mean`,
    senses.map((s, i) => {
      const verses = versesOf(word, s);
      return `${i + 1}. ${told(s)} ${sentence(`${times(s.times)}${verses.length ? `: ${listed(verses.slice(0, FEW))}${verses.length > FEW ? `, and more (meaning: ${i + 1} has them all)` : ''}` : ''}`)}`;
    }).join('\n'),
    credit(strongs),
  ].filter(Boolean).join('\n\n');
}
