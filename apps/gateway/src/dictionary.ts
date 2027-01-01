/**
 * The Bible dictionary (packages/dictionary) for agents: bible_dictionary reads
 * an article, and name_lookup and the cards say who somebody was in its words.
 */
import { byId, called, type Named } from '@bible-cli/facts';
import { CREDIT, dictionary, NAME, partOf, under, type Article, type Block, type Dictionary, type Topic } from '@bible-cli/dictionary';
import { parseRef } from '@divine-creative-ministries/bible-core';
import type { Env } from './env.ts';
import { library, partLine } from './library.ts';
import { aboutIn, lineOf } from './named.ts';
import { bad, words } from './report.ts';

/** Eight of its 61 files of articles stay at hand. */
const files = library('dictionary', 'text-', 8);
/** The dictionary, for one request. */
export const dictionaryIn = (env: Env): Dictionary => dictionary(files(env));

// ----------------------------------------------------------- name_lookup

interface Individual {
  kind?: string;
  unique_name?: string;
  display_name?: string;
  first?: string | null;
  description?: string | null;
  summary?: string | null;
}

async function whichIs(x: Individual): Promise<Named | null> {
  if (x.kind === 'person') return byId(x.unique_name ?? '');
  if (x.kind !== 'place' || !x.display_name || !x.first) return null;
  try {
    const { start } = parseRef(x.first);
    return (await called(x.display_name)).find((p) => p.what === 'place' && p.verses.includes(start)) ?? null;
  } catch {
    return null;
  }
}

/**
 * The Scripture server's name_lookup, with a description somebody wrote. Its own
 * were written by an AI, and some are wrong: it makes Zechariah of 1 Chronicles
 * 27:21 the leader of a tribe his son led. So they're never passed on. The
 * dictionary says it instead, or what the verses say of their family, or nothing.
 */
export async function describeNames(result: Record<string, unknown>, env: Env): Promise<Record<string, unknown>> {
  const [first] = (result.content ?? []) as Array<{ type: string; text?: string }>;
  let body: { individuals?: Individual[] } & Record<string, unknown>;
  try {
    body = JSON.parse(first?.text ?? '');
  } catch {
    return result;
  }
  if (!Array.isArray(body?.individuals)) return result;
  const book = dictionaryIn(env);
  const individuals = await Promise.all(
    body.individuals.map(async ({ description: _, summary: __, ...x }) => {
      const it = await whichIs(x);
      const about = it ? await aboutIn(book, it.id) : null;
      if (about) return { ...x, description: about.short, from: NAME, article: about.article.id };
      return { ...x, description: it ? await lineOf(it) : null };
    }),
  );
  const note = individuals.some((x) => 'article' in x) ? { note: `A description with an article is how that article opens. bible_dictionary reads the rest of it. ${CREDIT}` } : {};
  const { structuredContent: _, ...rest } = result;
  return { ...rest, content: [{ type: 'text', text: JSON.stringify({ ...body, individuals, ...note }, null, 2) }] };
}

// ------------------------------------------------------ bible_dictionary

export interface DictionaryAsk {
  topic: string | null;
  article: string | null;
  part: number;
}
const TOPIC_MAX = 80;
export function dictionaryAsk(args: Record<string, unknown>): DictionaryAsk {
  const [topic, article] = [words(args.topic, TOPIC_MAX, "'topic'"), words(args.article, TOPIC_MAX, "'article'")];
  if (!topic && !article) return bad(`'topic' needs a word or two, e.g. "Passover" or "Pharisees".`);
  const part = args.part ?? 1;
  if (!Number.isInteger(part) || (part as number) < 1) return bad(`'part' is a number from 1.`);
  return { topic: topic || null, article: article || null, part: part as number };
}

/** topics an agent is told of besides the one it gets */
const OTHERS = 12;
const listed = (topics: readonly Topic[]) => topics.slice(0, OTHERS).map((t) => `- ${t.title} (article: "${t.id}")`).join('\n');
const written = (blocks: readonly Block[]) =>
  blocks.map(([how, text]) => (typeof how === 'number' ? `${'#'.repeat(how + 1)} ${text}` : how === 'q' ? `> ${text}` : how === 'r' ? `| ${text} |` : text)).join('\n\n').replace(/\|\n\n\|/g, '|\n|');

/** An article to read, a part at a time. A topic that's only a line comes with the article it sends its reader to. */
export async function readDictionary(ask: DictionaryAsk, env: Env): Promise<string> {
  const book = dictionaryIn(env);
  let at: Article | null;
  let others: Topic[] = [];
  if (ask.article) {
    at = await book.article(ask.article);
    if (!at) return bad(`The dictionary has no article with the id "${ask.article}". Give 'topic' instead.`);
  } else {
    const { topics, sure } = await book.find(ask.topic!);
    if (!topics.length) return bad(`The dictionary has nothing called “${ask.topic}”. Try a shorter or a more common word for it.`);
    if (!sure && topics.length > 1) return `Nothing in the ${NAME} is called exactly “${ask.topic}”. These come close, so ask again with the one you want:\n${listed(topics)}`;
    at = await book.article(topics[0]!.id);
    others = topics.slice(1);
  }
  const from = at!;
  // of several it sends you to, the one with a part about this: a talent is in Coins, and has a heading in Weights and Measures
  const sent = await Promise.all((await book.sentOn(from)).map(async (s) => ({ ...s, article: (await book.article(s.topic.id))! })));
  const go = sent.find((s) => under(s.article, s.under)) ?? sent[0];
  const target = go?.article;
  const section = target && under(target, go.under);
  const read: Article = target ? { ...target, blocks: section ?? target.blocks } : from;
  const { blocks, part, parts, headings } = partOf(read, ask.part);
  const again = ask.article ? `article: "${from.id}"` : `topic: "${ask.topic}"`;
  return [
    `# ${from.title}`,
    // what the line itself says, which may be all there is about this name
    target ? `${written(from.blocks)}\n\n${section ? `From its article on ${target.title} (article: "${target.id}" has all of it):` : `# ${target.title}`}` : '',
    written(blocks),
    '---',
    parts > 1 ? `${partLine(part, parts, again)}${headings.length ? ` What’s in it: ${headings.filter((h) => h.size === 1).map((h) => `${h.words} (part ${h.part})`).join(', ')}.` : ''}` : '',
    sent.length > 1 ? `It also sends you to:\n${listed(sent.filter((s) => s !== go).map((s) => s.topic))}` : '',
    others.length ? `Others that fit:\n${listed(others)}` : '',
    CREDIT,
  ].filter(Boolean).join('\n\n');
}
