/**
 * Things to ask an agent, so its first few minutes show what it can do. Each one
 * is a real message for the person's own agent, and it's only ticked off when
 * that agent has really run one of the commands it's about.
 */
import type { AccessKey, ActivityEvent, ConnectedAgent } from '@bible-cli/api-schema';
import { didWhat, saves } from '@bible-cli/api-schema';

export interface Try {
  id: string;
  title: string;
  /** what it shows you */
  says: string;
  /** the message, word for word */
  ask: string;
  /** running any of these is what it's about */
  watch: readonly string[];
  /** what has to be there first */
  about?: 'page' | 'marks' | 'questions';
  /** it puts something in your study */
  saves?: true;
  /** one of the few to begin with. They go in this order: the second leaves something for the third to find. */
  first?: true;
}

export const TRIES: readonly Try[] = [
  {
    id: 'word',
    title: 'Study a word',
    says: 'It looks up the Greek or Hebrew instead of going from memory.',
    ask: 'Use Bible CLI to study the Greek word behind “remain” in John 15:4. Where else does John use it, and what does it add to this verse?',
    watch: ['word_study', 'lemma', 'frequency', 'interlinear', 'original', 'morph', 'morph_search', 'cooccurrence'],
    first: true,
  },
  {
    id: 'save',
    title: 'Have it save a note',
    says: 'What it writes lands in your journal, with its name on it.',
    ask: 'Use Bible CLI to read John 15:1-8, then save me a short note on what it says about bearing fruit.',
    watch: ['save_note', 'save_research', 'save_report'],
    saves: true,
    first: true,
  },
  {
    id: 'kept',
    title: 'Ask about what you’ve kept',
    says: 'It reads your highlights and notes, and tells you what it sees.',
    ask: 'Use Bible CLI to look through my highlights and notes. What have I been paying attention to, and in which verses?',
    watch: ['list_highlights', 'search_notes', 'get_note'],
    about: 'marks',
    first: true,
  },
  {
    id: 'page',
    title: 'Ask about the page you’re on',
    says: '“This chapter” means the one you have open.',
    ask: 'What am I reading in Bible CLI right now? Read it with me, and show me what I might miss.',
    watch: ['get_current_reading', 'get_reading_context'],
    about: 'page',
  },
  {
    id: 'threads',
    title: 'Follow a theme',
    says: 'Cross-references, quotations and parallels, across the whole Bible.',
    ask: 'Use Bible CLI to follow the cross-references from John 15:1. Which Old Testament passages about a vine does Jesus have behind Him here?',
    watch: ['cross_references', 'quotations', 'parallels', 'similar_passages'],
  },
  {
    id: 'report',
    title: 'Get a study report',
    says: 'Passages, words and questions laid out on one page you can keep.',
    ask: 'Use Bible CLI to make me a study report on Psalm 23. Show it to me, then save it to my journal.',
    watch: ['save_report', 'save_research'],
    saves: true,
  },
  {
    id: 'question',
    title: 'Get help with a question',
    says: 'It takes one from your Questions board and works on it with you.',
    ask: 'Look at my open questions in Bible CLI. Take the oldest one, research it with the Scripture tools, and save the answer when I’m happy with it.',
    watch: ['list_questions', 'get_question', 'answer_question'],
    about: 'questions',
  },
  {
    id: 'plan',
    title: 'Plan your reading',
    says: 'Say what you want to read and how fast. The plan shows up in the app.',
    ask: 'Make me a reading plan in Bible CLI for the Gospel of John, one chapter a day, starting tomorrow.',
    watch: ['save_plan'],
    saves: true,
  },
  {
    id: 'widget',
    title: 'Make a home screen widget',
    says: 'Verses to learn, people to pray for, or a day to count down to.',
    ask: 'Make me a Bible CLI home screen widget with seven short verses about peace, one for each day.',
    watch: ['save_widget'],
    saves: true,
  },
];

export const tryById = (id: string | null | undefined): Try | null => TRIES.find((t) => t.id === id) ?? null;

/** What a try reads, by the switches on an agent's page. */
const READS: Record<NonNullable<Try['about']>, readonly AccessKey[]> = { page: ['current_reading'], marks: ['highlights', 'notes'], questions: ['questions'] };

/**
 * What stands between you and one of these, or null. Asking anyway would only
 * show the agent being turned away.
 * - `consent`: you haven't agreed that agents may read your study. The gateway asks for that before it says which page you're on, too.
 * - `off`: turned off for this agent
 * - `paused`: the passage you're on isn't being shared
 * - `empty`: there's nothing of yours to read yet
 * - `readonly`: this agent can't save
 */
export type Blocked = 'consent' | 'off' | 'paused' | 'empty' | 'readonly';
export function blocked(t: Try, agent: Pick<ConnectedAgent, 'mode' | 'data_access'>, you: { agreed: boolean; sharing: boolean; marks: number; questions: number }): Blocked | null {
  if (t.saves && agent.mode === 'read_only') return 'readonly';
  if (!t.about) return null;
  if (!READS[t.about].some((k) => agent.data_access[k])) return 'off';
  if (t.about === 'page' ? !you.sharing : t.about === 'marks' ? !you.marks : !you.questions) return t.about === 'page' ? 'paused' : 'empty';
  return you.agreed ? null : 'consent';
}

type Logged = Pick<ActivityEvent, 'seq' | 'ts' | 'agent_id' | 'tool' | 'status' | 'count'>;
/** It ran what this is about, wasn't turned away, and there was something there. */
export const ran = (t: Try, e: Pick<Logged, 'tool' | 'status' | 'count'>): boolean => t.watch.includes(e.tool) && !didWhat(e).stopped && (e.count !== 0 || saves(e));

/** Whether this agent has done it, whenever that was. */
export const hasDone = (t: Try, log: readonly Logged[], agentId: string): boolean => log.some((e) => e.agent_id === agentId && ran(t, e));

/** How one is going since you asked. The log is newest first, and `after` is where it stood when you did. */
export function howItsGoing<E extends Logged>(t: Try, log: readonly E[], agentId: string, after: number): { state: 'waiting' | 'working' | 'done' | 'stopped'; steps: E[]; waitsForYou: boolean } {
  const steps = log.filter((e) => e.agent_id === agentId && e.seq > after).reverse();
  const hit = steps.filter((e) => ran(t, e));
  // turned away from the thing itself, or found nothing, and it hasn't got there another way
  const refused = !hit.length && steps.some((e) => t.watch.includes(e.tool));
  return { state: hit.length ? 'done' : refused ? 'stopped' : steps.length ? 'working' : 'waiting', steps, waitsForYou: hit.some((e) => e.status === 'pending_approval') };
}
