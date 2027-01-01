/**
 * MCP (Model Context Protocol) stdio server exposing the same operations as
 * the CLI. Each tool invokes the CLI entry with --json and returns its output,
 * so the CLI is the single source of truth for behavior and formatting.
 * Requires the built CLI (dist/cli.js), i.e. `bible mcp` from an installed
 * package.
 */
import { execFile } from 'node:child_process';
import * as http from 'node:http';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { METHODOLOGY } from '../commands/agent.js';
import { VERSION } from '../version.js';
import { mayCome, notLooking, withLinks } from '../wait.js';

const CLI_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'cli.js');
const execFileP = promisify(execFile);

/** The CLI spaces its JSON out for people. An assistant pays for every space, and has less room left to read with. */
export function compact(out: string): string {
  try {
    return JSON.stringify(JSON.parse(out));
  } catch {
    return out; // it isn't JSON, so it's as short as it gets
  }
}

async function run(args: string[]): Promise<{ text: string; isError: boolean }> {
  try {
    const { stdout } = await execFileP(process.execPath, [CLI_PATH, ...args, '--json'], {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    });
    return { text: compact(stdout), isError: false };
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message: string };
    return { text: err.stderr || err.stdout || err.message, isError: true };
  }
}

/**
 * The method, short enough to arrive. An app can cut this off: OpenAI asks for
 * the first 512 characters to stand by themselves, and Claude Code keeps about
 * 2,048 of all of it. So the first paragraph is the whole method, the part above
 * the first heading leaves room for what the gateway adds after it, and which
 * tool is which comes last, where the tools' own descriptions make up for it.
 * test/mcp.test.ts holds it to that. get_methodology has the full text.
 */
export const INSTRUCTIONS = `Study the Bible here the way a careful scholar does: from the text to the conclusion, never the other way round. Read the whole chapter, or the whole book, with read. Write down what you see in it before you open anyone's notes or links. Look at the other places it comes up, earlier ones first. Then look for what would prove you wrong. What you remember about the Bible is a guess to test here, not an answer: quote no verse, and give no word's meaning, that a tool hasn't shown you.

Match the work to the question. What a verse says is one call. What it means takes its whole chapter and how its words are used elsewhere. A theme, a pattern or what the Bible teaches takes all of it, in both Testaments: survey, read what it points to, and keep a notebook of observations, questions and patterns, each with its verses. Before you answer, give the notebook to check_study. It sets the verses beside your notes, finds where a pattern comes up that you haven't looked, and says what's unread or untested.

Keep three things apart in the answer: what the text says, with its reference; what you counted, with the number; and what you conclude. Commentary and your own memory are other readers' views: say whose, and don't build on them. Say what you looked for and didn't find.

## Which tool
- What it says: read, scene by scene (¶); passage; outline.
- What a word means: word_study, lemma: by use, not one gloss. interlinear: word by word.
- Who does what to whom: syntax_search. Subject H430 with verb H2142 is "God remembers", even when that's only in a verb's ending or a pronoun.
- What came before a passage: earlier_mentions.
- Repeated wording: pattern, against chance. Translations: compare. Editions: variants.
- Where one passage takes up another: quotations, parallels, similar_passages, cooccurrence. cross_references is readers' votes: places to look, not evidence.
- A topic: survey.

Lists stop at a limit and say so, so "how often" and "never" rest on the total. weak: true is shared wording that chance would give.`;

/**
 * Hint presets; docs/STORE-LISTING.md justifies each tool's assignment. All
 * four hints are explicit because the MCP defaults are the pessimistic ones.
 * openWorldHint is false throughout: tools answer from the pinned local
 * databases and session files, and the one-time first-run database download
 * (cli.ts preAction) is installation, not a query of an open world.
 */
const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
/** Study-session writes stay in local session files; only study_resolve overwrites recorded content. */
const LOCAL_WRITE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const LOCAL_WRITE_IDEMPOTENT: ToolAnnotations = { ...LOCAL_WRITE, idempotentHint: true };

/**
 * Build a fully-registered server instance (one per stdio session or HTTP
 * request). Local-only options — stdio (a local client's own machine) only,
 * never the HTTP server (public, stateless, shared): includeSql exposes the
 * arbitrary read-only SQL tool; includeLocalState adds the study-session
 * tools, which read and write local files.
 */
export function buildServer(options: { includeSql?: boolean; includeLocalState?: boolean } = {}): McpServer {
  const server = new McpServer({ name: 'bible-cli', version: VERSION }, { instructions: INSTRUCTIONS });

  const tool = (
    name: string,
    title: string,
    annotations: ToolAnnotations,
    description: string,
    inputSchema: Record<string, z.ZodTypeAny>,
    toArgs: (input: Record<string, unknown>) => string[],
  ): void => {
    server.registerTool(name, { title, description, inputSchema, annotations }, async (input: Record<string, unknown>) => {
      const result = await run(toArgs(input));
      return {
        content: [{ type: 'text' as const, text: result.text }],
        isError: result.isError,
      };
    });
  };

  /** A tool that knows links readers voted for, and keeps them until the assistant has looked for itself. */
  const linkTool = (
    name: string,
    title: string,
    description: string,
    inputSchema: Record<string, z.ZodTypeAny>,
    toArgs: (input: Record<string, unknown>) => string[],
    ask?: string,
  ): void => {
    const looked = {
      what_you_see: z.string().max(2000).optional().describe('what you saw in the passage yourself, once you have read it: a few sentences, with their verses'),
      asked_for_links: z.boolean().optional().describe('true when the user asked for cross-references, or where a verse is quoted from'),
    };
    // one that sends you on to another tool for them has nothing to be told
    server.registerTool(name, { title, description, inputSchema: ask ? inputSchema : { ...inputSchema, ...looked }, annotations: READ_ONLY }, async (input: Record<string, unknown>) => {
      const wrong = ask ? undefined : notLooking(input);
      if (wrong) return { content: [{ type: 'text' as const, text: wrong }], isError: true };
      const result = await run([...toArgs(input), ...(!ask && mayCome(input) ? [] : ['--wait'])]);
      return { content: [{ type: 'text' as const, text: result.isError ? result.text : withLinks(result.text, ask) }], isError: result.isError };
    });
  };

  const ref = z.string().describe('Scripture reference, e.g. "John 3:16-18", "Psalm 23", "Gen 1:1-2:3"');
  const scope = z.string().optional().describe("Limit scope: a book ('Isaiah'), range ('Gen-Deu'), 'ot', or 'nt'");

  tool(
    'passage',
    'Read Passage',
    READ_ONLY,
    'Read a passage, or several at once, in one or more translations (WEB, KJV, ASV, BSB), optionally with surrounding context verses. Says which paragraph of the text a verse stands in. For what a verse means, read its whole chapter with read.',
    { ref: ref.describe('one or several: "John 3:16-18", "Psalm 23", "Exodus 32:7-14; Jonah 3:10; Numbers 23:19"'), translation: z.string().optional().describe("e.g. 'BSB' or 'BSB,KJV' or 'all' (default BSB)"), context: z.number().int().min(0).max(50).optional() },
    (i) => ['passage', String(i.ref), ...(i.translation ? ['-t', String(i.translation)] : []), ...(i.context ? ['--context', String(i.context)] : [])],
  );

  tool(
    'search',
    'Search Scripture',
    READ_ONLY,
    'Full-text search across translations. Supports phrases, AND/OR/NOT, book/testament scoping, stemmed mode, and count-only mode.',
    {
      query: z.string(),
      translation: z.string().optional(),
      book: scope,
      phrase: z.boolean().optional(),
      stem: z.boolean().optional().describe('match word stems (loved/loving for love)'),
      count: z.boolean().optional().describe('return only the count'),
      limit: z.number().int().min(1).max(500).optional(),
    },
    (i) => [
      'search', String(i.query),
      ...(i.translation ? ['-t', String(i.translation)] : []),
      ...(i.book ? ['-b', String(i.book)] : []),
      ...(i.phrase ? ['--phrase'] : []),
      ...(i.stem ? ['--stem'] : []),
      ...(i.count ? ['--count'] : []),
      ...(i.limit ? ['-l', String(i.limit)] : []),
    ],
  );

  tool('compare', 'Compare Translations', READ_ONLY, 'Compare a verse or short passage across all translations; divergence marks interpretive decisions.', { ref }, (i) => [
    'compare', String(i.ref), '-t', 'all',
  ]);

  tool(
    'interlinear',
    'Interlinear',
    READ_ONLY,
    'Word-by-word original language (Hebrew/Greek) of a verse or a few, in one place or several (about 10,000 characters a verse, 30 verses at most), with transliteration, Strong\'s numbers, parsing, morphology, and English gloss. With the optional syntax database, also who each verb and pronoun is about (refers_to) and the Septuagint\'s word for each Hebrew one.',
    { ref: ref.describe('one or several: "John 1:1-3", "Matthew 2:23; Isaiah 11:1"') },
    (i) => ['interlinear', String(i.ref)],
  );

  tool(
    'original',
    'Original-Language Text',
    READ_ONLY,
    'Original-language text of a passage, or several at once; Greek editions selectable (na28, sbl, tr, byz, wh, treg).',
    { ref: ref.describe('one or several: "John 1:1", "Exodus 34:6; Jonah 4:2"'), edition: z.string().optional(), variants: z.boolean().optional() },
    (i) => ['original', String(i.ref), ...(i.edition ? ['--edition', String(i.edition)] : []), ...(i.variants ? ['--variants'] : [])],
  );

  tool(
    'lemma',
    'Lemma Occurrences',
    READ_ONLY,
    "Every occurrence of a Strong's number (H2617, G26) or original-language lemma across the canon, with optional book scoping.",
    { query: z.string().describe("Strong's number or lemma (חֶסֶד, ἀγάπη)"), book: scope, count: z.boolean().optional(), limit: z.number().int().min(1).max(500).optional() },
    (i) => ['lemma', String(i.query), ...(i.book ? ['-b', String(i.book)] : []), ...(i.count ? ['--count'] : []), ...(i.limit ? ['-l', String(i.limit)] : [])],
  );

  tool(
    'word_study',
    'Word Study',
    READ_ONLY,
    "Full word study: lexicon entries (abridged BDB / extended Abbott-Smith / Dodson), usage counts, gloss range, top books, derivation links, and which Greek words the Septuagint has for a Hebrew one (or which Hebrew ones a Greek word translates there). Accepts a Strong's number, original-language lemma, or English word (reverse lookup).",
    { query: z.string() },
    (i) => ['word', String(i.query)],
  );

  tool('morph', 'Verse Morphology', READ_ONLY, 'Full grammatical parse of every word in a verse.', { ref }, (i) => ['morph', String(i.ref)]);

  tool(
    'morph_search',
    'Morphology Search',
    READ_ONLY,
    'Search the tagged text by grammatical form (e.g. all niphal participles in Isaiah, all aorist passive imperatives).',
    {
      lang: z.enum(['H', 'A', 'G']).optional(),
      pos: z.string().optional(),
      stem: z.string().optional().describe('Hebrew binyan: qal, niphal, piel, …'),
      tense: z.string().optional(),
      voice: z.string().optional(),
      mood: z.string().optional(),
      person: z.string().optional(),
      gender: z.string().optional(),
      number: z.string().optional(),
      case: z.string().optional(),
      morph_glob: z.string().optional().describe("raw code GLOB like 'V-2A*'"),
      book: scope,
      count: z.boolean().optional(),
      limit: z.number().int().min(1).max(500).optional(),
    },
    (i) => [
      'grep-morph',
      ...(['lang', 'pos', 'stem', 'tense', 'voice', 'mood', 'person', 'gender', 'number', 'case'] as const).flatMap((k) =>
        i[k] ? [`--${k}`, String(i[k])] : [],
      ),
      ...(i.morph_glob ? ['--morph', String(i.morph_glob)] : []),
      ...(i.book ? ['-b', String(i.book)] : []),
      ...(i.count ? ['--count'] : []),
      ...(i.limit ? ['-l', String(i.limit)] : []),
    ],
  );

  tool(
    'syntax_search',
    'Syntax Search',
    READ_ONLY,
    "Clause-level 'who did what to whom' search over the MACULA treebanks: constrain the clause's subject, verb, and/or object by Strong's number or lemma, optionally negated clauses only (tree-marked Hebrew לא/אל/אין, Greek οὐ/μή). E.g. subject H430 + verb H2142 finds the clauses where God is the one remembering. Most clauses leave their subject to the verb's ending, or the object to a pronoun; those are found too, with where the word is written (named_in). written counts the clauses that write it, and subject_not_named the ones that never say. The links are the annotators' reading, so check them in context. Requires the optional syntax database (bible db download-syntax).",
    {
      subject: z.string().optional().describe("Strong's number (H430) or lemma in the clause's subject"),
      verb: z.string().optional().describe("Strong's number (H2142, G4100) or lemma of the clause's verb"),
      object: z.string().optional().describe("Strong's number or lemma in the clause's object"),
      role_any: z.string().optional().describe("Strong's number or lemma appearing in any clause role"),
      negated: z.boolean().optional().describe('only clauses marked negated in the trees'),
      book: scope,
      limit: z.number().int().min(1).max(200).optional(),
    },
    (i) => [
      'syntax',
      ...(i.subject ? ['--subject', String(i.subject)] : []),
      ...(i.verb ? ['--verb', String(i.verb)] : []),
      ...(i.object ? ['--object', String(i.object)] : []),
      ...(i.role_any ? ['--role-any', String(i.role_any)] : []),
      ...(i.negated ? ['--negated'] : []),
      ...(i.book ? ['-b', String(i.book)] : []),
      ...(i.limit ? ['-l', String(i.limit)] : []),
    ],
  );

  linkTool(
    'cross_references',
    'Cross-References',
    'Cross-references for a passage, ranked by readers\' votes (OpenBible.info), optionally with target verse text and reverse references. They show where other readers have looked, which is a place to look and not evidence that one passage means the other: read both. They wait until you have read the passage and say in what_you_see what you saw in it; until then this says how many there are. Lists the best 20 with at least 5 votes unless asked for more, and says how many that leaves out.',
    { ref, min_votes: z.number().int().min(0).optional(), text: z.boolean().optional(), reverse: z.boolean().optional(), limit: z.number().int().min(1).max(500).optional() },
    (i) => [
      'xref', String(i.ref),
      ...(i.min_votes !== undefined ? ['--min-votes', String(i.min_votes)] : []),
      ...(i.text ? ['--text'] : []),
      ...(i.reverse ? ['--reverse'] : []),
      ...(i.limit ? ['-l', String(i.limit)] : []),
    ],
  );

  tool(
    'frequency',
    'Word Frequency',
    READ_ONLY,
    "Frequency distribution of a Strong's number, lemma, or English word across books or testaments — where does a theme concentrate?",
    { strongs: z.string().optional(), lemma: z.string().optional(), word: z.string().optional(), by_testament: z.boolean().optional() },
    (i) => [
      'freq',
      ...(i.strongs ? ['--strongs', String(i.strongs)] : []),
      ...(i.lemma ? ['--lemma', String(i.lemma)] : []),
      ...(i.word ? ['--word', String(i.word)] : []),
      ...(i.by_testament ? ['--by-testament'] : []),
    ],
  );

  tool(
    'cooccurrence',
    'Co-occurrence',
    READ_ONLY,
    "Either find verses/chapters containing ALL given Strong's numbers together, or profile a passage's distinctive (rare) vocabulary.",
    { ref: z.string().optional(), strongs: z.array(z.string()).optional(), window: z.enum(['verse', 'chapter']).optional(), limit: z.number().int().min(1).max(500).optional().describe('max listed (default 30; the total is always given)') },
    (i) => [
      'cooccur',
      ...(i.ref ? [String(i.ref)] : []),
      ...((i.strongs as string[] | undefined)?.flatMap((s) => ['--strongs', s]) ?? []),
      ...(i.window ? ['--window', String(i.window)] : []),
      ...(i.limit ? ['-l', String(i.limit)] : []),
    ],
  );

  linkTool(
    'quotations',
    'OT Quotations in the NT',
    'OT-in-NT parallels computed from the Greek (NT vs Septuagint) in confidence tiers: quotation (5+ shared-word run), allusion (exact 4-word run), echo (shared rare vocabulary — speculative). NT ref: what it quotes; OT ref: where the NT takes it up. weak marks a match no better than chance. Also has cross-references to the other testament by reader votes, where a quotation that departs from the Septuagint shows up; those wait until you say in what_you_see what you saw in the passage. Requires the optional LXX database.',
    {
      ref,
      tier: z.enum(['quotation', 'allusion', 'echo']).optional().describe('minimum confidence tier (default allusion)'),
      min_words: z.number().int().min(4).max(30).optional(),
      text: z.boolean().optional(),
      limit: z.number().int().min(1).max(200).optional(),
    },
    (i) => [
      'quotes', String(i.ref),
      ...(i.tier ? ['--tier', String(i.tier)] : []),
      ...(i.min_words ? ['--min-words', String(i.min_words)] : []),
      ...(i.text ? ['--text'] : []),
      ...(i.limit ? ['-l', String(i.limit)] : []),
    ],
  );

  tool(
    'parallels',
    'Inner-Biblical Parallels',
    READ_ONLY,
    'Inner-biblical parallels within a testament, computed from shared original-language lemma runs (Kings↔Chronicles, Psalm doublets, Synoptic parallels, Jude↔2 Peter) in confidence tiers: parallel (5+ lemma run, near-verbatim), allusion (4-lemma run), echo (3 rare lemmas — speculative). Consecutive pairing verses are merged into ranges. OT-quoted-in-NT links are covered by the quotations tool.',
    {
      ref,
      tier: z.enum(['parallel', 'allusion', 'echo']).optional().describe('minimum confidence tier (default allusion)'),
      text: z.boolean().optional().describe('include the counterpart passage text (default true)'),
      translation: z.string().optional(),
      limit: z.number().int().min(1).max(200).optional(),
    },
    (i) => [
      'parallels', String(i.ref),
      ...(i.tier ? ['--tier', String(i.tier)] : []),
      ...(i.text === false ? ['--no-text'] : []),
      ...(i.translation ? ['-t', String(i.translation)] : []),
      ...(i.limit ? ['-l', String(i.limit)] : []),
    ],
  );

  tool(
    'similar_passages',
    'Similar Passages',
    READ_ONLY,
    'Passages sharing distinctive (rare) vocabulary with a passage — idf-weighted lemma overlap. Lexical evidence, not semantic similarity. cross_language looks in the other testament, matching Hebrew and Greek words the way the Septuagint translates them.',
    { ref, cross_language: z.boolean().optional(), limit: z.number().int().min(1).max(100).optional() },
    (i) => ['similar', String(i.ref), ...(i.cross_language ? ['--cross-language'] : []), ...(i.limit ? ['-l', String(i.limit)] : [])],
  );

  tool(
    'name_lookup',
    'Name Lookup',
    READ_ONLY,
    'Individualised persons and places: disambiguates which Zechariah/which Antioch, with what they were (a king, a Levite), identifying Strong\'s, and occurrence span.',
    { query: z.string().describe('a proper name, ESV spelling'), limit: z.number().int().min(1).max(100).optional().describe('max listed (default 12), the most mentioned first') },
    (i) => ['name', String(i.query), ...(i.limit ? ['-l', String(i.limit)] : [])],
  );

  tool(
    'read',
    'Read Sequentially',
    READ_ONLY,
    "Read Scripture sequentially in context-sized chunks, for study by reading rather than by querying alone. Returns whole chapters of flowing text with verse markers, and navigation to the next chunk. ¶ is where the text itself starts a paragraph, by the marks in the Hebrew, and where one runs over a chapter line the rest of it comes too: Isaiah 53 comes with 52:13–15. Ask for several chapters at once. This is where a study starts: a verse means what it means in its chapter, and a theme shows itself in the whole book. Note what you see as you read, and test it with the other tools after.",
    { scope: z.string().describe("a book ('Isaiah'), a range ('Isaiah 40-55'), several ('1 Samuel 15; Jonah 3'), or 'random'"), translation: z.string().optional(), chunk: z.number().int().min(1).optional(), chunk_size: z.number().int().min(2000).max(60000).optional().describe('characters per chunk (default 36000, which reads Genesis in 6 calls)') },
    (i) => [
      'read', String(i.scope),
      ...(i.translation ? ['-t', String(i.translation)] : []),
      ...(i.chunk ? ['--chunk', String(i.chunk)] : []),
      ...(i.chunk_size ? ['--chunk-size', String(i.chunk_size)] : []),
    ],
  );

  tool(
    'outline',
    'Book Outline',
    READ_ONLY,
    "A whole book's shape in one call: every chapter with opening words, verse count, where its paragraphs start, and most distinctive vocabulary — the flip-through view before reading in depth. by paragraph lists the text's own scenes instead, which often run across the chapters.",
    { book: z.string().describe("a book ('Ruth') or a range ('Isaiah 40-55')"), by: z.enum(['chapter', 'paragraph']).optional(), translation: z.string().optional() },
    (i) => ['outline', String(i.book), ...(i.by === 'paragraph' ? ['--paragraphs'] : []), ...(i.translation ? ['-t', String(i.translation)] : [])],
  );

  linkTool(
    'survey',
    'Topic Survey',
    "Corpus dossier for a topic — a discovery-first entry point for a study. Accepts a Strong's number, lemma, English word, or passage; returns distributions, gloss ranges, collocates, distinctive vocabulary, and quotation links in one call. Useful before forming a thesis.",
    { query: z.string(), translation: z.string().optional(), limit: z.number().int().min(3).max(30).optional() },
    (i) => ['survey', String(i.query), ...(i.translation ? ['-t', String(i.translation)] : []), ...(i.limit ? ['-l', String(i.limit)] : [])],
    'ask cross_references',
  );

  linkTool(
    'earlier_mentions',
    'What Came Before',
    "What a reader has already heard on the way to a passage, in reading order: earlier places with its wording or its telling words together, each with its text and the reason it's there. Places that readers linked come with them once you say in what_you_see what you saw in the passage. It also counts how often the passage's words, people and places have come up by then, and says which are first heard here. Use it once you've read the passage and written down what you see.",
    { ref: ref.describe('a verse, a passage or a chapter: "Jonah 4", "Luke 1:46-55"'), translation: z.string().optional(), limit: z.number().int().min(1).max(40).optional().describe('most places listed (default 14)') },
    (i) => ['before', String(i.ref), ...(i.translation ? ['-t', String(i.translation)] : []), ...(i.limit ? ['-l', String(i.limit)] : [])],
  );

  tool('parse_reference', 'Parse Reference', READ_ONLY, 'Normalize any reference string to canonical form and verse ids.', { text: z.string() }, (i) => ['ref', String(i.text)]);

  tool(
    'variants',
    'Textual Variants',
    READ_ONLY,
    'Textual variants for a verse or short range (max 5 verses): per-edition Greek texts with edition-disputed words (NT), Masoretic Ketiv/Qere and LXX-stream readings (OT), alternate Hebrew/Greek versification. Printed-edition-level evidence, not a manuscript apparatus.',
    { ref },
    (i) => ['variants', String(i.ref)],
  );

  tool(
    'pattern',
    'Formula Search',
    READ_ONLY,
    "Original-language formula search: verses where a sequence of Strong's numbers and/or original-script lemmas occurs in order (with optional slack words between items), plus observed-vs-expected concentration by book. Original-language only — no English words.",
    {
      formula: z.string().describe("space-separated Strong's numbers and/or original-script lemmas in order, e.g. 'H2142 H1285'"),
      scope: z.string().optional().describe("'ot', 'nt', a book, or a range ('Gen-Deu')"),
      slack: z.number().int().min(0).max(10).optional().describe('max intervening words between consecutive items (default 0)'),
      limit: z.number().int().min(1).max(200).optional(),
    },
    (i) => [
      'pattern', '--formula', String(i.formula),
      ...(i.scope ? ['--scope', String(i.scope)] : []),
      ...(i.slack !== undefined ? ['--slack', String(i.slack)] : []),
      ...(i.limit ? ['-l', String(i.limit)] : []),
    ],
  );

  tool(
    'schema',
    'Database Schema',
    READ_ONLY,
    "CREATE TABLE statements for the scripture databases (core + attached study/lxx/user), with notes on verse-id encoding, the words-table is_default rule, and FTS query syntax.",
    { table: z.string().optional().describe('show only this table') },
    (i) => ['schema', ...(i.table ? [String(i.table)] : [])],
  );

  if (options.includeSql) {
    tool(
      'sql',
      'Read-Only SQL Query',
      READ_ONLY,
      "Run a single read-only SQL query against the scripture databases (core, plus study/lxx/user attached under those schema names). The schema tool lists the available tables. Local stdio server only.",
      { query: z.string().describe('a single read-only SQL statement'), limit: z.number().int().min(1).max(10000).optional().describe('max rows (default 200)') },
      (i) => ['sql', String(i.query), ...(i.limit ? ['-l', String(i.limit)] : [])],
    );
  }

  // The hosted server keeps nothing, so there the notebook comes along whole each
  // time. A session's own is on this computer, and is checked when none is given.
  const note = z.object({
    type: z.enum(['observation', 'question', 'pattern', 'counterexample', 'conclusion']).describe('observation: what the text says. pattern: a claim that can be tested. counterexample: what you found against a pattern'),
    text: z.string().min(1).max(600).describe('in your own words'),
    refs: z.string().min(1).max(200).describe('the verses it stands on: "Ruth 1:8, Ruth 2:20"'),
    against: z.number().int().min(1).optional().describe('for a counterexample: which note it tests, counting from 1'),
    status: z.enum(['open', 'supported', 'refuted']).optional().describe('for a pattern, once you have tested it'),
  });
  const notebook = z.array(note).min(1).max(50);
  tool(
    'check_study',
    'Check a Study',
    READ_ONLY,
    `Hold a study up to the text before you answer with it. Give it your notebook: what you saw, asked and concluded, each note with its verses, and what you read through. It puts the verses beside each note so you can see whether they say that, finds where the words of a pattern come together in verses you have no note on, and lists what's still to do: chapters not read, patterns nobody tried to break, sweeping words without a count, a Testament left out. For each finding it says whether readers or shared wording tie its verses together already. Do what it lists, then answer. ${options.includeLocalState ? "Leave notes out to check a study session's own notebook." : 'Nothing is kept here, so send the whole notebook each time.'} It checks the work and not the answer: nothing left to do doesn't mean it's right.`,
    {
      notes: options.includeLocalState ? notebook.optional() : notebook,
      read: z.string().max(400).optional().describe('what you read through, as passages: "Ruth; Genesis 38; 2 Samuel 2"'),
      scope: z.string().max(200).optional().describe('what the study is about, when that is a passage or a book: "Ruth"'),
      ...(options.includeLocalState ? { name: z.string().optional().describe('session to check, without notes (default: most recently updated)') } : {}),
    },
    (i) => [
      'study', 'check',
      ...(i.notes ? ['--notes', JSON.stringify(i.notes)] : []),
      ...(i.read ? ['--read', String(i.read)] : []),
      ...(i.scope ? ['--scope', String(i.scope)] : []),
      ...(i.name ? ['--name', String(i.name)] : []),
    ],
  );

  if (options.includeLocalState) {
    const sessionName = z.string().optional().describe('session name (default: most recently updated session)');

    tool(
      'study_start',
      'Start Study Session',
      LOCAL_WRITE_IDEMPOTENT,
      "Begin an inductive reading session over a scope — a durable cursor plus a verse-anchored notebook. A session supports reading unit by unit (study_next), recording observations (study_note), and surfacing patterns through recurrences. Scope: a book, range ('Gen-Deu'), 'ot', 'nt', or 'bible'.",
      {
        scope: z.string().describe("'Genesis', 'Gen-Deu', 'Isaiah 40-55', 'ot', 'nt', or 'bible'"),
        name: z.string().optional().describe('session name (default: derived from the scope)'),
        translation: z.string().optional(),
        unit: z.enum(['chapter', 'chunk']).optional().describe('reading unit (default chapter)'),
        chunk_size: z.number().int().min(2000).max(60000).optional().describe('target characters per unit for unit=chunk'),
        bare: z.boolean().optional().describe('blind reading: flowing text without verse numbers'),
      },
      (i) => [
        'study', 'start', String(i.scope),
        ...(i.name ? ['--name', String(i.name)] : []),
        ...(i.translation ? ['-t', String(i.translation)] : []),
        ...(i.unit ? ['--unit', String(i.unit)] : []),
        ...(i.chunk_size ? ['--chunk-size', String(i.chunk_size)] : []),
        ...(i.bare ? ['--bare'] : []),
      ],
    );

    tool(
      'study_next',
      'Read Next Study Unit',
      LOCAL_WRITE,
      "Read the next unit of the active study session: the text, a continuity tail of the previous unit, progress, and RECURRENCES — open patterns/questions whose distinctive vocabulary reappears in this unit.",
      { name: sessionName },
      (i) => ['study', 'next', ...(i.name ? ['--name', String(i.name)] : [])],
    );

    tool('study_prev', 'Read Previous Study Unit', LOCAL_WRITE, 'Step back and re-read the previous unit of the study session.', { name: sessionName }, (i) => [
      'study', 'prev', ...(i.name ? ['--name', String(i.name)] : []),
    ]);

    tool(
      'study_goto',
      'Move Study Cursor',
      LOCAL_WRITE_IDEMPOTENT,
      'Move the study cursor so the next read is the unit containing a reference.',
      { ref, name: sessionName },
      (i) => ['study', 'goto', String(i.ref), ...(i.name ? ['--name', String(i.name)] : [])],
    );

    tool(
      'study_note',
      'Add Study Note',
      LOCAL_WRITE,
      "Record a notebook entry anchored to exact verses. Types: observation, question, pattern (testable claim, starts open), counterexample (requires against), conclusion. Omit refs to anchor to the unit just read — notes without verse anchors are rejected.",
      {
        text: z.string().describe('the observation in your own words'),
        type: z.enum(['observation', 'question', 'pattern', 'counterexample', 'conclusion']),
        refs: z.string().optional().describe('comma-separated anchors: "Gen 22:11, Gen 46:2" (single verses or short ranges)'),
        against: z.number().int().optional().describe('for counterexamples: the note id this evidence tests'),
        name: sessionName,
      },
      (i) => [
        'study', 'note', String(i.text),
        '--type', String(i.type),
        ...(i.refs ? ['--refs', String(i.refs)] : []),
        ...(i.against !== undefined ? ['--against', String(i.against)] : []),
        ...(i.name ? ['--name', String(i.name)] : []),
      ],
    );

    tool(
      'study_notes',
      'List Study Notes',
      READ_ONLY,
      'List the study notebook, optionally filtered by type or open patterns only.',
      {
        type: z.enum(['observation', 'question', 'pattern', 'counterexample', 'conclusion']).optional(),
        open: z.boolean().optional().describe('only open patterns'),
        name: sessionName,
      },
      (i) => [
        'study', 'notes',
        ...(i.type ? ['--type', String(i.type)] : []),
        ...(i.open ? ['--open'] : []),
        ...(i.name ? ['--name', String(i.name)] : []),
      ],
    );

    tool(
      'study_resolve',
      'Resolve Study Pattern',
      { ...LOCAL_WRITE_IDEMPOTENT, destructiveHint: true },
      'Resolve a tested pattern note: mark it supported or refuted. Open patterns keep surfacing as recurrences until resolved; the study methodology tests each pattern against counterexamples before concluding.',
      {
        note_id: z.number().int().min(1).describe('the pattern note id'),
        status: z.enum(['supported', 'refuted', 'open']),
        name: sessionName,
      },
      (i) => ['study', 'resolve', String(i.note_id), '--status', String(i.status), ...(i.name ? ['--name', String(i.name)] : [])],
    );

    tool('study_coverage', 'Study Coverage', READ_ONLY, 'Read/unread units per book for the session scope, unread gaps, and notebook stats.', { name: sessionName }, (i) => [
      'study', 'coverage', ...(i.name ? ['--name', String(i.name)] : []),
    ]);

    tool(
      'study_review',
      'Review Study Notes',
      READ_ONLY,
      'The synthesis input: all notes anchored up to the cursor (or a given reference), grouped by type.',
      { through: z.string().optional().describe('include notes anchored at or before this reference'), name: sessionName },
      (i) => ['study', 'review', ...(i.through ? ['--through', String(i.through)] : []), ...(i.name ? ['--name', String(i.name)] : [])],
    );
  }

  server.resource('methodology', 'bible://methodology', () => ({
    contents: [{ uri: 'bible://methodology', mimeType: 'text/markdown', text: METHODOLOGY }],
  }));

  server.registerTool(
    'get_methodology',
    {
      title: 'Study Methodology',
      description: 'The full text-first study methodology (the condensed version is in the server instructions). Useful when starting a substantial study.',
      // Keep the empty shape: omitting inputSchema changes the emitted JSON Schema.
      inputSchema: {},
      annotations: READ_ONLY,
    },
    () => ({ content: [{ type: 'text' as const, text: METHODOLOGY }] }),
  );

  return server;
}

/** stdio mode: local clients (Claude Desktop, Claude Code, Cursor, ...). */
export async function runMcpServer(): Promise<void> {
  await buildServer({ includeSql: true, includeLocalState: true }).connect(new StdioServerTransport());
}

/**
 * Streamable HTTP mode: remote connectors (Claude web/mobile, ChatGPT, ...).
 * Stateless: a fresh server + transport per request, so any instance can
 * serve any request — no sessions, no state, safe behind a load balancer.
 */
export function createMcpHttpServer(): http.Server {
  return http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    // Guarded: a throw here would reject this async handler outside the try
    // below, and an unhandled rejection takes down the whole process.
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'bad request — malformed request target' }));
      return;
    }
    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, server: 'bible-cli-mcp' }));
      return;
    }
    if (url.pathname !== '/' && url.pathname !== '/mcp') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'not found — MCP endpoint is POST /mcp' }));
      return;
    }
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const raw = Buffer.concat(chunks).toString('utf8');
      const body: unknown = raw.length ? JSON.parse(raw) : undefined;
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on('close', () => {
        void transport.close();
      });
      await buildServer({ includeSql: false }).connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: (e as Error).message }, id: null }));
      }
    }
  });
}

export async function runMcpHttpServer(port: number): Promise<void> {
  const httpServer = createMcpHttpServer();
  await new Promise<void>((resolve) => httpServer.listen(port, resolve));
  process.stderr.write(`bible-cli MCP listening on http://0.0.0.0:${port}/mcp (health: /healthz)\n`);
}
