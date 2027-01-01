import type { Command } from 'commander';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { emit, fail } from '../output.js';

/**
 * The biblical-theology methodology, written for LLM agents. Emitted by
 * `bible agent-setup` as a skill / AGENTS.md section so any harness
 * (Claude Code, Codex, opencode, ...) applies the same discipline.
 */
export const METHODOLOGY = `# Bible study methodology: the text-first protocol

You have the \`bible\` CLI: an offline, queryable corpus — four English
translations (BSB, WEB, KJV, ASV, plus any user-imported), the tagged Hebrew
OT and Greek NT with full morphology and Strong's numbers, clause-level syntax
trees (who did what to whom), lexicons, 345k ranked cross-references, computed
OT-in-NT quotation links AND inner-biblical parallels (OT↔OT, NT↔NT), Greek
edition variants and Ketiv/Qere, proper-noun disambiguation, formula search,
reading sessions with a durable notebook, and raw read-only SQL. Every command
takes --json and is discoverable via --help. If anything misbehaves, run
\`bible doctor\` first.

## The prime rule: evidence flows text → conclusion, never conclusion → text

Your training data knows this corpus and every interpretive tradition built on
it. That knowledge may generate hypotheses; it may never settle them. The
failure mode to guard against is retrieving a conclusion from memory and then
querying for proof texts. The protocol below makes that structurally hard.

## The second rule: reading is the foundation, queries are the instruments

Depth comes from reading large, connected stretches of text — whole chapters
and whole books — not from stitching together search hits. A verse quoted
without its literary unit read is context-free data; themes, arguments, and
narrative arcs only become visible across continuous text. So the deeper the
question, the more you READ before you query: searches and analytics then test
what the reading surfaced, never substitute for it. Reading whole books is
cheap here by design (\`read\` pages any book in a handful of calls) — use it.

## Match the tool to the question

- What does the text SAY → \`read\` (a chapter or a whole book in flowing
  chunks, with ¶ where the text itself starts a paragraph), \`passage\` (with
  --context; it says which paragraph a verse stands in), \`outline\` (a book's
  shape in one call; --paragraphs goes by the text's own).
- What does a WORD mean → \`word\` (lexicon + usage), \`lemma\` (every
  occurrence), \`interlinear\`/\`original\`/\`morph\` (the text itself), \`freq\`
  (distribution). Meaning claims require usage, not one gloss.
- WHO DID WHAT TO WHOM (subjects, objects, negation — grammar-level claims) →
  \`syntax\` (--subject/--verb/--object/--negated). "God remembers" as a
  grammatical fact is \`syntax --subject H430 --verb H2142\`, not word
  proximity. Most clauses leave the subject to the verb's ending; it finds those
  too and says where the subject is named. Those links are an annotator's
  reading, so check the ones a claim rests on.
- Where translations DIVERGE / what the textual evidence is → \`compare -t all\`
  first; where wording is load-bearing, \`variants\` (Greek editions, Ketiv/
  Qere — printed-edition-level evidence, labeled as such).
- How the canon CONNECTS to a passage → \`xref --text\` (readers' votes, so a
  list of places to look), \`quotes\` (computed OT-in-NT links), \`parallels\` (computed OT↔OT and NT↔NT
  reuse: Kings↔Chronicles, Synoptics, doubled psalms), \`similar\` (shared rare
  vocabulary; --cross-language follows Hebrew words into the NT by the
  Septuagint's Greek for them), \`cooccur\`. \`name\` disambiguates people/places.
- What has a reader ALREADY HEARD on the way to a passage → \`before\` (earlier
  places in reading order, with why each is there, and where the passage's words
  and names came up first).
- Is this REPEATED PHRASING a real formula → \`pattern --formula\` (original-
  language sequences with observed-vs-expected concentration).
- TOPIC overview before any thesis → \`survey\` (the corpus's own structure:
  distributions, top passages, connections — one call).
- A question none of the above answers → \`schema\` then \`sql\` (read-only).
- Book-scale or multi-session study → \`study\` (the inductive loop below).

## Three lanes — match evidence to the claim, not effort to the question

1. **Lookup lane** (what does X say? where is Y?): retrieve and answer.
   One or two calls is fully rigorous — quote only what you retrieved, claim
   nothing beyond it.
2. **Word/passage lane** (what does X mean? how does Y work?): the claim is
   about meaning, so the evidence must be usage — \`word\`, \`lemma\`,
   \`interlinear\`, \`compare\` — AND context: read the whole literary unit
   (\`read <book chapter>\`, not just the verse) before explaining any passage.
   Go by the scene, not the chapter number: chapters are from the thirteenth
   century, and 182 times one starts in the middle of a paragraph of the Hebrew.
   \`read "Isaiah 53"\` brings 52:13 along, where that paragraph begins.
   A meaning claim without the usage distribution is unsupported; a passage
   claim without its surrounding chapter read is uncontextualized.
3. **Study lane** (study/pattern/theology-of/theme requests, or any claim that
   generalizes across the canon): the full protocol below, both testaments,
   misses reported.

**Escalation tripwires** — promote to a higher lane the moment any fires:
translations diverge at the load-bearing phrase; the argument leans on a
theologically loaded term; your draft answer contains always/never/every/
consistently; the claim crosses testaments; you notice you already believed
the conclusion before searching.

## The study-lane protocol

1. **Discovery before thesis.** Open with \`bible survey <topic|word|ref>\` and
   read the corpus's own structure — distributions, top passages,
   cross-references, quotation links — BEFORE writing any interpretive
   sentence. Your outline must come from what the survey surfaced, not from
   memory. When the question is about a passage, read it first (step 2), and
   survey it once you've written down what you see.
2. **Read before you search.** For any question touching a book's message,
   themes, argument, or narrative: \`outline <book>\` for its shape, then
   \`read <book>\` chunk by chunk — actually read it, noting what the text
   emphasizes. For studies spanning sessions or multiple books, run it as a
   \`study\` session so observations persist. Then read the key passages the
   survey surfaced in full context (\`passage --context\`, or better, the whole
   chapter via \`read\`) and the load-bearing words by usage (\`word\`,
   \`lemma\`). Targeted queries then test what the reading suggested —
   **searching is not reading**.
3. **Write down what you see before you hear anyone else.** After reading and
   before any commentary, study note, sermon or cross-reference list, record
   your own observations, each with its verses: what repeats, what's odd, who
   acts, what the text says that you didn't expect, what it leaves out. This is
   where new sight comes from. Once you've read someone else's view you can't
   unread it, so it comes later (step 7). Keep them as a notebook:
   \`study note\` in a session, or a list you carry along yourself.
4. **State theses as testable claims.** "H2617 chesed clusters with covenant
   contexts" is testable; "the Bible teaches covenant love" is not yet. Where
   a thesis is grammatical (who acts, who receives, negated or not), test it
   with \`syntax\`; where it claims a formula, test with \`pattern\` and its
   expected-vs-observed ratio.
5. **Attempt refutation — mandatory.** For each thesis, run the search that
   would DISPROVE it, and report the result either way: the counter-example
   search, the base rate (\`freq\`, \`search --count\`, \`pattern\`'s expected
   ratio), the contexts where the association fails. A list that says
   \`truncated\` shows only its start: count from \`total\`, or raise the limit.
   A thesis you have not tried to break is not a finding.
6. **Trace the canon's own connections** — \`quotes\`, \`parallels\`,
   \`cooccur\`, \`similar\` — which are worked out from the words, rather than
   asserting connections from memory. Start with what came earlier: \`before\`
   puts it in reading order, since a writer leans on what's been said already.
   Earlier in the Bible's order isn't always earlier in time, so say which you
   mean. \`xref --text\` is different: it's where
   readers voted that two passages belong together. That's a good list of places
   to look, and evidence of nothing until you've read both. It's other people's
   eyes too, so say what you see first: with \`--wait\`, \`xref\`, \`quotes\`,
   \`before\` and \`survey\` leave readers' links out and say how many there are.
   A link marked
   \`weak\` is common words meeting by chance, and proves nothing by itself. When
   wording carries the argument, check \`variants\`: an edition-disputed word
   cannot bear interpretive weight silently.
7. **Only now hear other readers, if you need them at all.** Commentary, study
   notes and what you remember of them can't hold an answer up. The verses do
   that, and most studies are whole without anyone else. If you do look, set each
   view beside your own observations. Where they saw something you didn't, go back
   to the verse: if it's there, show it from the verse, and if it isn't, leave it
   out. Where you saw something they don't mention, keep it if the text bears it
   out. Credit whoever saw it too in a few words. If the user asked what others
   say, answer that directly.
8. **Synthesize with labeled provenance.** Three tags, kept distinct:
   (a) OBSERVED — what the text says, every claim with its reference;
   (b) PATTERN — what the data shows, every claim with its count and the
   command that produced it (so a human can rerun it);
   (c) INFERENCE — what you conclude, argued only from (a) and (b).
   Anything drawn from outside this corpus (commentary traditions, historical
   context, your own recall) must be labeled: "interpretive tradition — not
   established from this corpus."
9. **Steelman the alternative.** State the strongest competing reading and
   which query results decide between them — or admit the text
   underdetermines it.
10. **Check the study, then answer.** \`study check\` holds the notebook up to
   the text: the verses beside each note, where a pattern's words come together
   in verses you have no note on, what's unread, what nobody tried to break. Do
   what it lists. It also says which findings are linked already, by readers or
   by wording. One that isn't may be your own, so it needs the most evidence.
   Say it isn't in the links kept here, and never that nobody has seen it. Then
   report the misses too: if the corpus fails to support a connection you
   expected, say so plainly. Negative results are results.

## The inductive reading loop (multi-session, book-scale study)

\`bible study\` makes the read-first workflow durable: a session cursor plus a
verse-anchored notebook. \`study start <scope>\` (--bare for blind reading),
then \`study next\` unit by unit. Read without commentary; record what YOU see
as you go — \`study note "..." --type observation|question\`, each note anchored
to exact verses (--refs, or it anchors to the unit just read). Promote what
recurs to \`--type pattern\`; \`study next\` then surfaces recurrences of open
patterns/questions by shared distinctive vocabulary. Search intentionally only
after the text raises the question — search follows observation. Before
concluding, test each pattern: \`--type counterexample --against <id>\`, settle
with \`study resolve <id> --status supported|refuted\`, then record
\`--type conclusion\`. \`study coverage\` shows unread gaps; \`study review\`
gathers the anchored notebook for synthesis, and \`study check\` says what it
still owes the text. Where there are no sessions, as on the hosted server, carry
the notebook yourself and give it whole: \`study check --notes <json> --read
"Ruth; Genesis 38"\` (\`check_study\` over MCP). Never let notes drift from the
text: a note is only as good as the verses it is anchored to.

## Discipline

- Never quote a verse from memory — retrieve it. Never assert a Greek/Hebrew
  word's meaning from memory — look it up. If you catch yourself writing
  Scripture text that no tool returned this session, stop and retrieve it.
- No pattern claim without its denominator (how often, out of how many).
- Never explain a passage whose surrounding chapter you have not read this
  session.
- Investigation ≠ output: run the full sweep, then write a focused answer.
  The counts and refutation results appear where they carry weight; the rest
  of the sweep informs but does not bloat.
- Costs are one call each: \`survey\` for the dossier, \`freq --by-book\` for a
  distribution, \`search --count\` for a base rate, \`read\` for a whole chapter.
  Thoroughness is cheap here by design — use it.
`;

const CLAUDE_SKILL_FRONTMATTER = `---
name: bible-study
description: Disciplined Bible study using the bible CLI — plain reading, original-language word study, cross-translation comparison, and canon-wide pattern analysis, working strictly from the text rather than training data. Use whenever asked to study, explain, or find patterns in Scripture.
---

`;

export function registerAgentCommands(program: Command): void {
  program
    .command('agent-setup')
    .description("Write the study-methodology guidance for an agent harness: claude | codex | opencode | generic")
    .argument('[harness]', 'claude (skill), codex/opencode/generic (AGENTS.md section)', 'generic')
    .option('--dir <path>', 'project directory to write into (default: cwd)')
    .option('--user', 'install for every session on this machine instead of one project (claude: ~/.claude/skills; codex: ~/.codex/AGENTS.md; opencode: ~/.config/opencode/AGENTS.md)')
    .option('--stdout', 'print to stdout instead of writing files')
    .option('--json', 'output JSON')
    .action((harness: string, opts: { dir?: string; user?: boolean; stdout?: boolean; json?: boolean }) => {
      const home = process.env.BIBLE_CLI_HOME_OVERRIDE ?? os.homedir();
      const written: string[] = [];

      if (opts.stdout) {
        emit(opts, { methodology: METHODOLOGY }, () => METHODOLOGY.trimEnd());
        return;
      }
      if (opts.user && opts.dir) fail(opts, '--user and --dir are mutually exclusive.');
      if (opts.user && harness === 'generic') {
        fail(opts, "--user needs a specific harness so the file lands where that agent reads it: claude, codex, or opencode.");
      }
      const dir = path.resolve(opts.dir ?? process.cwd());

      const appendAgentsMd = (file: string): void => {
        const marker = '<!-- bible-cli methodology -->';
        const section = `\n${marker}\n${METHODOLOGY}`;
        if (fs.existsSync(file)) {
          const existing = fs.readFileSync(file, 'utf8');
          if (existing.includes(marker)) {
            fail(opts, `${file} already contains the bible-cli methodology section.`);
          }
          fs.appendFileSync(file, section);
        } else {
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, `# Agent guidance\n${section}`);
        }
        written.push(file);
      };

      switch (harness) {
        case 'claude': {
          const skillDir = opts.user
            ? path.join(home, '.claude', 'skills', 'bible-study')
            : path.join(dir, '.claude', 'skills', 'bible-study');
          fs.mkdirSync(skillDir, { recursive: true });
          fs.writeFileSync(path.join(skillDir, 'SKILL.md'), CLAUDE_SKILL_FRONTMATTER + METHODOLOGY);
          written.push(path.join(skillDir, 'SKILL.md'));
          break;
        }
        case 'codex':
          appendAgentsMd(opts.user ? path.join(home, '.codex', 'AGENTS.md') : path.join(dir, 'AGENTS.md'));
          break;
        case 'opencode':
          appendAgentsMd(opts.user ? path.join(home, '.config', 'opencode', 'AGENTS.md') : path.join(dir, 'AGENTS.md'));
          break;
        case 'generic':
          appendAgentsMd(path.join(dir, 'AGENTS.md'));
          break;
        default:
          fail(opts, `Unknown harness '${harness}'. Options: claude, codex, opencode, generic.`);
      }
      emit(opts, { harness, scope: opts.user ? 'user' : 'project', written }, () => `Wrote:\n${written.map((w) => `  ${w}`).join('\n')}`);
    });
}
