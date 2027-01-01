---
name: bible-study
description: Evidence-based Bible study with the Bible CLI tools. Reads passages, runs Greek and Hebrew word studies, compares translations, traces cross-references and quotations, and tests patterns across the canon, working from retrieved text. Use when someone asks to study, explain, or find patterns in Scripture, or asks what a biblical word or passage means.
---

# Bible study with the Bible CLI tools

These tools answer from a fixed corpus: four English translations (BSB, WEB, KJV,
ASV), the tagged Hebrew Old Testament and Greek New Testament with morphology,
clause-level syntax, lexicons, ranked cross-references, computed quotation links
and parallels, and printed-edition variants. The aim is simple: every claim in an
answer can be traced to a tool result.

This guide is the short form. `get_methodology` returns the full text, which uses
the command-line names (`word`, `freq`, `xref`, `quotes`, `similar`, `cooccur`,
`name`, `grep-morph`, `syntax`). The table below gives the matching tool for each.

## Two working rules

**Evidence flows from text to conclusion.** Background knowledge can suggest a
hypothesis, and the corpus settles it. Watch for the opposite order: recalling a
conclusion, then looking for verses that support it.

**Reading comes first, and queries test what reading surfaced.** Depth comes from
reading whole chapters and books rather than joining search hits. The deeper the
question, the more to read before querying. A whole book takes only a handful of
`read` calls.

Read by the scene, not the chapter number. Chapters are from the thirteenth century,
and 182 times one starts in the middle of a paragraph of the Hebrew. `read` puts ¶ where
the text itself starts a paragraph, and brings the rest of a scene that a chapter line
cuts: Isaiah 53 comes with 52:13-15, where its paragraph begins. `passage` says which
paragraph a verse stands in.

## Match the tool to the question

| Question | Tools |
| --- | --- |
| What does the text say? | `passage`, `read`, `outline` |
| Where does an English word or phrase occur? | `search` |
| What does a word mean? | `word_study`, `lemma`, `interlinear`, `original`, `morph`, `frequency` |
| Which words have this grammatical form? | `morph_search` |
| Who did what to whom? | `syntax_search` |
| Where do translations diverge? | `compare` |
| What is the textual evidence? | `variants` |
| What has a reader already heard on the way to a passage? | `earlier_mentions` |
| How does the canon connect to a passage? | `cross_references`, `quotations`, `parallels`, `similar_passages`, `cooccurrence` |
| Who or what is this name? | `name_lookup` |
| Is this repeated phrasing a real formula? | `pattern` |
| What does the corpus hold on this topic? | `survey` |
| Is this study ready to answer with? | `check_study` |
| How is a reference normalized? How is the data organized? | `parse_reference`, `schema` |

`syntax_search` is for grammatical claims. For example, "God remembers" is subject
H430 with verb H2142, a stronger test than finding both words near each other. Most
clauses leave the subject to the verb's ending; it finds those too and says where the
subject is named. Those links are an annotator's reading, so check the ones a claim
rests on. `interlinear` has them word by word.

To follow a Hebrew word into the New Testament, `word_study` gives the Greek words the
Septuagint has for it, and the cross-language option of `similar_passages` finds verses
of the other testament that share a passage's words.

The hosted server is read-only. It has no raw SQL tool, and it keeps nothing, so carry
the notebook in the conversation and hand it over whole to `check_study`.

## Match the evidence to the claim

1. **Lookup** (what does X say, where is Y): retrieve and answer. One or two calls
   is fully rigorous. Quote what was retrieved and claim nothing beyond it.
2. **Word or passage** (what does X mean, how does Y work): the evidence is usage
   and context. Use `word_study`, `lemma`, `interlinear`, and `compare`, then read
   the whole literary unit with `read`, not only the verse.
3. **Study** (a theme, a pattern, a theology of something, or any claim that
   generalizes across the canon): follow the workflow below, cover both testaments,
   and report what did not turn up.

Move to a higher level when translations diverge at the key phrase, the argument
leans on a theologically loaded term, the draft makes a universal claim, the claim
crosses testaments, or the conclusion was already in mind before the search began.

## Study workflow

1. **Survey first.** Call `survey` on the topic, word, or reference, and read the
   distributions, top passages, and connections before writing any interpretation.
   Let the outline come from what the survey shows. When the question is about a
   passage, read it first, and survey it after writing down what is there.
2. **Read before searching.** Use `outline` for a book's shape, then `read` through
   it chunk by chunk, noting what the text emphasizes. Read the key passages from
   the survey in full context, and study the load-bearing words by usage. Targeted
   queries then test what the reading suggested.
3. **Write down what you see before you hear anyone else.** Before any commentary, study
   note or cross-reference list, record your own observations, each with its verses:
   what repeats, what is odd, who acts, what the text leaves out. This is where new
   sight comes from, and a view you have read cannot be unread. Keep a notebook of
   observations, questions, and patterns as you go.
4. **State theses as testable claims.** "H2617 clusters with covenant contexts" can
   be tested; "the Bible teaches covenant love" cannot yet. Test grammatical claims
   with `syntax_search` and formulas with `pattern`, including its observed and
   expected counts.
5. **Try to refute each thesis.** Run the search that would disprove it and report
   the result either way: counterexamples, base rates from `frequency` or `search`
   with `count`, and the contexts where the association fails. A thesis that has
   not been tested against counterevidence is not yet a finding.
6. **Trace the canon's own connections.** Start with `earlier_mentions`, which puts what
   came before a passage in reading order. That isn't always the order it was written
   in, so say which you mean. Then use `quotations`, `parallels`,
   `cooccurrence`, and `similar_passages`, which are worked out from the words, rather
   than asserting links from memory. `cross_references` is where readers voted that two
   passages belong together: places to look, and evidence of nothing until both have
   been read. Those links wait until you tell the tool what you saw in the passage
   yourself, or that the user asked for them. When wording carries the argument, check
   `variants`, because an edition-disputed word should not carry weight without saying so.
7. **Only now hear other readers, if you need them at all.** Commentary and recall
   cannot hold an answer up. The verses do that, and most studies are whole without
   anyone else. If you do look, and they saw something new, go back to the verse: if it
   is there, show it from the verse, and if not, leave it out. Where they missed
   something the text bears out, keep it. Credit whoever saw it too in a few words. If
   the user asked what others say, answer that directly.
8. **Synthesize with labeled provenance.** Keep three labels distinct:
   - **OBSERVED:** what the text says, with a reference for each claim.
   - **PATTERN:** what the data shows, with the count and the tool call behind it.
   - **INFERENCE:** the conclusion, argued only from the two above.

   Label anything from outside the corpus (commentary, historical background,
   recall) as interpretive tradition, not established from this corpus.
9. **Give the alternative its strongest form.** State the best competing reading and
   which results decide between them, or say that the text leaves it open.
10. **Check the study, then answer.** Give the notebook and what was read to
   `check_study`. It shows the verses beside each note, where a pattern comes up in
   verses not yet looked at, and what is unread or untested. Do what it lists. It also
   says which findings are linked already, by readers or by wording. One that isn't may
   be the study's own, so it needs the most evidence. Say it isn't in the links kept
   here, and never that nobody has seen it.
11. **Report the misses.** If the corpus does not support an expected connection, say
   so plainly. Negative results are results.

## Habits that keep a study sound

- Quote Scripture from tool results where you can, and look up a word's meaning
  rather than recalling it.
- Give every pattern claim its denominator: how often, out of how many. A list that
  says it was truncated shows only its start, so count from the total or raise the
  limit.
- Read the surrounding chapter before explaining a passage.
- Treat `variants` as printed-edition evidence, not a manuscript apparatus, and
  `quotations` and `parallels` as computed links in labeled confidence tiers. One
  marked weak is common words meeting by chance.
- Keep the investigation and the answer separate. Run the full sweep, then write a
  focused answer in which counts and refutation results appear where they matter.
