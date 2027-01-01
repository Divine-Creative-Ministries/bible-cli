/**
 * Something to do in a chat, rather than to read: a few questions to answer, or
 * a verse to learn by heart. The quiz is made of the same questions a reading
 * plan can carry (guide.ts). How you did stays in the chat: nothing is saved,
 * and there's no score to keep up.
 */
import { GUIDE_LIMITS, QUIZ_QUESTION_INPUT, type QuizQuestion } from './guide.ts';
import type { CardPassage } from './page.ts';
import type { PassageText } from './report.ts';
import { READING_TRANSLATIONS } from './sync.ts';
import { WIDGET_LIMITS } from './widget.ts';

export interface QuizPage {
  kind: 'quiz';
  title: string | null;
  questions: QuizQuestion[];
  /** where the Bible answers each, by its reference */
  passages: Record<string, PassageText>;
}
export interface LearnPage {
  kind: 'learn';
  passage: CardPassage;
}

/** The view a chat app loads for something to do. It has a name of its own for the same reason cards do. */
export const PRACTICE_VIEW_URI = 'ui://bible-cli/practice';

export const PRACTICE_INPUT = {
  questions: { type: 'array', maxItems: GUIDE_LIMITS.questions, description: 'For a quiz. Three to five is plenty.', items: { type: 'object', properties: QUIZ_QUESTION_INPUT, required: ['text'] } },
  title: { type: 'string', maxLength: GUIDE_LIMITS.title, description: 'For a quiz: what it’s on, e.g. "John 15"' },
  learn: { type: 'string', description: `In place of questions: the verse to learn by heart, e.g. "John 15:5". Up to ${WIDGET_LIMITS.verses} verses of one chapter; one or two are best.` },
  translation: { type: 'string', enum: [...READING_TRANSLATIONS], description: 'The one they read in the app, when left out' },
};
