/**
 * What an agent did, in plain words: one place for them, so the log in the app,
 * the widgets and the live card on the lock screen all say the same thing.
 */
import type { ActivityEvent } from './app.ts';

/** The app's icon for a kind of step. */
export type StepIcon = 'bible' | 'search' | 'compare' | 'original' | 'refs' | 'people' | 'check' | 'info' | 'live' | 'pen' | 'journal' | 'plans' | 'message' | 'send' | 'questions' | 'note' | 'folder' | 'agents' | 'widget' | 'trash' | 'restore';

const TOOLS: Record<string, [string, StepIcon]> = {
  passage: ['Read a passage', 'bible'],
  read: ['Read Scripture', 'bible'],
  outline: ['Looked over a book', 'bible'],
  search: ['Searched the Bible', 'search'],
  survey: ['Surveyed a topic', 'search'],
  compare: ['Compared translations', 'compare'],
  interlinear: ['Read word by word', 'original'],
  original: ['Read the original', 'original'],
  lemma: ['Traced a Greek or Hebrew word', 'original'],
  word_study: ['Studied a word', 'original'],
  morph: ['Parsed a verse', 'original'],
  morph_search: ['Searched by grammar', 'original'],
  syntax_search: ['Searched by sentence', 'original'],
  frequency: ['Counted a word', 'original'],
  cooccurrence: ['Found words together', 'original'],
  pattern: ['Searched for a phrase', 'original'],
  variants: ['Compared manuscripts', 'compare'],
  cross_references: ['Followed cross-references', 'refs'],
  quotations: ['Found Old Testament quotations', 'refs'],
  parallels: ['Found parallels', 'refs'],
  similar_passages: ['Found similar passages', 'refs'],
  earlier_mentions: ['Looked at what came before', 'refs'],
  name_lookup: ['Looked up a name', 'people'],
  bible_dictionary: ['Read a Bible dictionary', 'info'],
  study_bible: ['Read the study notes', 'info'],
  word_meanings: ['Read what a word means', 'original'],
  parse_reference: ['Checked a reference', 'check'],
  get_methodology: ['Read the study method', 'info'],
  check_study: ['Checked its study against the text', 'check'],
  schema: ['Checked how the data is laid out', 'info'],
  get_reading_context: ['Checked what you’re studying', 'live'],
  get_current_reading: ['Checked what you’re reading', 'live'],
  list_highlights: ['Read your highlights', 'pen'],
  search_my_study: ['Searched your study', 'search'],
  search_notes: ['Searched your notes', 'journal'],
  get_note: ['Read a note', 'journal'],
  search_research: ['Searched your research', 'journal'],
  get_research: ['Read some research', 'journal'],
  list_plans: ['Checked your plans', 'plans'],
  get_inbox: ['Checked its inbox', 'message'],
  get_share: ['Picked up what you sent', 'send'],
  list_questions: ['Read your questions', 'questions'],
  get_question: ['Read a question', 'questions'],
  create_question: ['Added a question', 'questions'],
  move_question: ['Moved a question', 'questions'],
  answer_question: ['Answered a question', 'questions'],
  save_research: ['Saved research', 'journal'],
  show_report: ['Showed a report', 'journal'],
  open_report: ['Opened a report', 'journal'],
  save_report: ['Saved a report', 'journal'],
  show_verse: ['Showed you a verse', 'bible'],
  show_connections: ['Showed where a verse leads', 'refs'],
  show_word: ['Showed you a word', 'original'],
  show_everywhere: ['Showed where the Bible says it', 'search'],
  show_person_or_place: ['Showed a person or place', 'search'],
  show_timeline: ['Showed when something was', 'search'],
  show_journey: ['Showed a journey on the map', 'search'],
  show_find: ['Showed something that was dug up', 'search'],
  show_echoes: ['Showed where else it’s heard', 'refs'],
  show_side_by_side: ['Showed passages side by side', 'compare'],
  show_kept: ['Showed you what you kept', 'journal'],
  show_today: ['Showed what’s next in your plan', 'plans'],
  practice: ['Practiced with you', 'questions'],
  open_page: ['Opened a page', 'bible'],
  turn_page: ['Turned a page for you', 'bible'],
  open_in_app: ['Asked to open something', 'live'],
  save_note: ['Saved a note', 'note'],
  format_note: ['Laid out a note', 'note'],
  save_plan: ['Saved a plan', 'plans'],
  add_to_plan: ['Added to a plan', 'plans'],
  show_widget: ['Showed a widget', 'widget'],
  save_widget: ['Made a widget', 'widget'],
  highlight: ['Highlighted verses', 'pen'],
  name_color: ['Named a color', 'pen'],
  mark_report: ['Highlighted in a report', 'pen'],
  update_plan: ['Updated a plan', 'plans'],
  edit_note: ['Edited a note', 'note'],
  edit_folder: ['Sorted your notes', 'folder'],
  edit_question: ['Edited a question', 'questions'],
  delete_items: ['Deleted from your study', 'trash'],
  undo_change: ['Undid a change', 'restore'],
};
const WRITES = new Set(['create_question', 'move_question', 'answer_question', 'save_research', 'save_report', 'save_note', 'format_note', 'save_plan', 'add_to_plan', 'save_widget', 'highlight', 'name_color', 'mark_report', 'update_plan', 'edit_note', 'edit_folder', 'edit_question', 'delete_items', 'undo_change']);
const stopped = (e: Pick<ActivityEvent, 'status'>) => !['ok', 'saved', 'pending_approval', 'answered'].includes(e.status);
/** A report is shown either way. It's a save too when it was kept, or asked to be. */
const writes = (e: Pick<ActivityEvent, 'tool' | 'status'>) => WRITES.has(e.tool) || (e.tool === 'show_report' && ['saved', 'pending_approval', 'answered'].includes(e.status));
/** It put something in your journal, or asked to. */
export const saves = (e: Pick<ActivityEvent, 'tool' | 'status'>): boolean => writes(e) && !stopped(e);

/** A log kept since an earlier look, with the saves you've since said yes or no to no longer waiting. `waiting` is the feed's. */
export const answered = <T extends Pick<ActivityEvent, 'status' | 'seq'>>(log: readonly T[], waiting: readonly number[]): T[] =>
  log.map((e) => (e.status !== 'pending_approval' || waiting.includes(e.seq) ? e : { ...e, status: 'answered' as const }));

/** One line of the log in words. The command itself is always shown beside it. */
export function didWhat(e: Pick<ActivityEvent, 'tool' | 'status' | 'count'>): { says: string; icon: StepIcon; more: string | null; stopped: boolean } {
  const [says, icon] = e.tool === 'show_report' && writes(e) ? (['Made a report', 'journal'] as const) : (TOOLS[e.tool] ?? (['Ran a command', 'agents'] as const));
  const more =
    e.status === 'pending_approval' ? 'Waiting for your OK'
    : e.status === 'answered' ? 'Asked for your OK'
    : e.status === 'consent_needed' ? 'Stopped: you haven’t agreed to share this'
    : e.status === 'access_off' ? 'Stopped: turned off for this agent'
    : e.status === 'denied' ? 'Stopped: it’s read only'
    : e.status === 'invalid' ? 'Didn’t work: something was missing'
    : e.status === 'error' ? 'Didn’t work'
    : e.count === 0 && !writes(e) ? 'Found nothing'
    : null;
  return { says, icon, more, stopped: stopped(e) };
}

export type AgentAppId = 'claude' | 'chatgpt' | 'gemini' | 'grokbot' | 'grok' | 'hermes' | 'perplexity' | 'mistral' | 'claudecode' | 'codex' | 'cursor' | 'vscode';

// the most particular name first: "Claude Code" is not Claude, and "Grok Bot" is not Grok
const NAMES: ReadonlyArray<[RegExp, AgentAppId]> = [
  [/claude[\s_-]*code/i, 'claudecode'],
  [/claude|anthropic/i, 'claude'],
  [/codex/i, 'codex'],
  [/chat\s*gpt|openai/i, 'chatgpt'],
  [/gemini/i, 'gemini'],
  [/grok[\s_-]*bot/i, 'grokbot'],
  [/\bgrok\b|\bxai\b/i, 'grok'],
  [/hermes/i, 'hermes'],
  [/perplexity/i, 'perplexity'],
  [/mistral|le\s*chat|^vibe( work| chat| code)?$/i, 'mistral'],
  [/cursor/i, 'cursor'],
  [/visual studio code|vs\s*code|copilot/i, 'vscode'],
];

/** The app behind a name an agent gave for itself. It's only a label: a name proves nothing. */
export const agentApp = (name: string | null | undefined): AgentAppId | null => (name && NAMES.find(([re]) => re.test(name))?.[1]) || null;

/** Two letters for an agent whose icon we don't have. */
export const agentInitials = (name: string): string => (name.match(/[\p{L}\p{N}]+/gu) ?? ['?']).map((w) => [...w][0]).slice(0, 2).join('').toUpperCase();

/** What the live card on a phone shows while an agent works. It travels through Apple, so it never says what was asked or found. */
export interface AgentCard {
  name: string;
  app: AgentAppId | null;
  initials: string;
  /** the latest step: "Searched by grammar" */
  says: string;
  steps: number;
  state: 'working' | 'waiting' | 'done';
}
/** The card's name in the app, which Apple is given to find its layout. */
export const AGENT_CARD = 'AgentAtWork';
