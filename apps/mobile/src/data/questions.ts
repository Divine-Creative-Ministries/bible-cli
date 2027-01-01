/** The questions board, on this phone (@bible-cli/study), plus samples for looking at it while developing. */
import type { Source } from '@bible-cli/api-schema';
import { parseRef } from '@divine-creative-ministries/bible-core';
import { bump } from '@/lib/store';
import { answerQuestion, createQuestion, moveQuestion, userDb } from './user';

export {
  answerQuestion, createQuestion, deleteQuestion, getQuestion, listQuestions, moveQuestion, openQuestionsForRange, parseTags, questionsAsked, updateQuestion, type BoardQuestion,
} from './user';

/**
 * DEV ONLY (shown only in __DEV__ builds): sample questions so the board can be
 * reviewed with researching/answered cards without an agent.
 * Answers here are clearly placeholder study notes, not agent output.
 */
export async function seedSampleQuestions(): Promise<void> {
  const claude: Source = { kind: 'agent', agent_id: 'sample_claude', display_name: 'Claude' };
  const chatgpt: Source = { kind: 'agent', agent_id: 'sample_chatgpt', display_name: 'ChatGPT' };
  const grok: Source = { kind: 'agent', agent_id: 'sample_grokbot', display_name: 'Grok Bot' };
  const r = (s: string) => {
    const p = parseRef(s);
    return [{ start: p.start, end: p.end }];
  };
  await createQuestion({ text: 'What does “abide” (μένω) mean across John 15, and is it different from “believe”?', anchors: r('John 15:1-11') });
  await createQuestion({ text: 'Why does Genesis 1 use אֱלֹהִים (plural form) with a singular verb?', anchors: r('Gen 1:1') });
  await createQuestion({ text: 'Who are “the least of these” in Matthew 25?', anchors: r('Matt 25:31-46') });
  const resId = await createQuestion({ text: 'How does Isaiah 53 get quoted in the New Testament?', anchors: r('Isa 53') });
  await moveQuestion(resId, 'researching');
  await (await userDb()).runAsync('UPDATE questions SET researching_by = ? WHERE id = ?', JSON.stringify(claude), resId);
  const a1 = await createQuestion({ text: 'Is “the Word” in John 1 connected to Genesis 1?', anchors: r('John 1:1-3') });
  await answerQuestion(a1, {
    body_md:
      'OBSERVED: John 1:1 opens with “In the beginning” (Ἐν ἀρχῇ), the same words the Greek Old Testament uses for Genesis 1:1, and both passages center on creation through speech (“And God said…” / “Through Him all things were made”).\n\nPATTERN: John repeats Genesis creation themes: light and darkness (John 1:4–5; Gen 1:3–4), and life.\n\nINFERENCE: John deliberately frames Jesus as the creative Word of Genesis 1.',
    refs: [...r('John 1:1-5'), ...r('Gen 1:1-5')],
    sources: ['passage John 1:1-5', 'quotations John 1:1', 'word_study G3056'],
    by: chatgpt,
  });
  const a2 = await createQuestion({ text: 'What is the “sabbath rest” in Hebrews 4?', anchors: r('Heb 4:1-11') });
  await answerQuestion(a2, {
    body_md: 'OBSERVED: Hebrews 4 quotes Psalm 95 and Genesis 2:2. PATTERN: σαββατισμός (G4520) occurs only here. INFERENCE: the writer presents a rest still open “today” for God’s people.',
    refs: r('Heb 4:9-10'),
    sources: ['passage Heb 4', 'lemma G4520'],
    by: grok,
  });
  bump('questions');
}
