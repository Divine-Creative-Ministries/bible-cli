/** What agents do and ask for, as the engine tells it, and the words for it. */
import { readBlocks, readWidgetBlocks, type ShownReport, type ShownWidget } from '@bible-cli/api-schema';

// ------------------------------------------------------------ what the engine sends

export interface Item {
  id: string;
  ordinal: number;
  runId: string | null;
  status: string;
  type: string;
  /** what the program running the agent calls this. A request and the tool it's about share one */
  nativeItemRef?: { driver: string; nativeId: string } | null;
  title: string | null;
  text?: string;
  phase?: string;
  streaming?: boolean;
  toolName?: string | null;
  input?: unknown;
  requestId?: string;
  requestKind?: string;
  prompt?: string;
  appName?: string;
  questions?: Question[];
  message?: string;
  level?: string;
  failure?: { message: string };
}
export interface Question {
  id: string;
  question: string;
  options: Array<{ label: string; description: string; value?: string }>;
  multiSelect?: boolean;
  allowCustomAnswer?: boolean;
}

// ------------------------------------------------------------ what it means

/** The passage a question is about goes along with it, set apart so the question can still be shown on its own. */
export interface About {
  ref: string;
  translation: string;
  text: string;
  /** one of the questions in the study */
  question?: string;
}
const TAG = /\s*<reading ref="([^"]*)" translation="([^"]*)"[^>]*>[\s\S]*?<\/reading>\s*$/;
export const withPassage = (text: string, a: About | null): string => (a ? `${text}\n\n<reading ref="${a.ref}" translation="${a.translation}"${a.question ? ` question_id="${a.question}"` : ''}>\n${a.text}\n</reading>` : text);
/** The question on its own, what it was about, and which of the study's questions it was. */
export function asked(text: string): { text: string; on: string | null; question: string | null } {
  const m = text.match(TAG);
  if (!m) return { text, on: null, question: null };
  return { text: text.slice(0, m.index), on: m[1] ? `${m[1]}, ${m[2]}` : null, question: m[0].match(/ question_id="([^"]+)"/)?.[1] ?? null };
}

/** The Bible tools are the reason it's here, and what they may save is decided by the person's own settings for the agent. So those don't ask again. */
const OUR_NAMES = new Set(['bible', 'bible cli', 'bible-cli-gateway']);
/** Each agent names a tool its own way: mcp__bible__passage, bible.passage, bible_passage. */
const OUR_TOOL = /^(?:mcp__(?:bible|claude_ai_Bible_CLI)__|codex_apps\.bible_cli\.|bible[._])([a-z_]+)$/;
/**
 * Whether a request is about one of our own tools. `tool` is the call it belongs
 * to, named by the program that runs the agent. The words of the request are
 * never proof: a command is asked about in its own words, and those can say
 * anything, "mcp__bible__passage: …; rm -rf ~" included.
 */
export function isOurs(i: Pick<Item, 'requestKind' | 'prompt' | 'appName' | 'title' | 'nativeItemRef'>, tool?: Pick<Item, 'type' | 'toolName'>): boolean {
  if (tool) return tool.type === 'dynamic_tool' && toolOf(tool).ours;
  if (i.requestKind === 'mcp-elicitation') return OUR_NAMES.has((i.appName ?? '').toLowerCase());
  // OpenCode names the tool in the title, which for a command is always "bash"
  return i.nativeItemRef?.driver === 'opencode' && i.prompt === '*' && /^bible_[a-z_]+$/.test(i.title ?? '');
}

/** The tool call a request is about, when they can be told to belong together. */
export function toolFor(i: Item, all: Iterable<Item>): Item | undefined {
  const id = i.nativeItemRef?.nativeId;
  if (id) for (const x of all) if (x.id !== i.id && x.nativeItemRef?.nativeId === id) return x;
  return undefined;
}
/** The requests about our own tools that are waiting for an answer. */
export function oursWaiting(items: Iterable<Item>): Item[] {
  const all = [...items];
  return all.filter((i) => i.type === 'approval_request' && i.status === 'waiting' && !!i.requestId && isOurs(i, toolFor(i, all)));
}

/** The tool's own name, without where it came from. */
export function toolOf(i: Pick<Item, 'toolName'>): { name: string; ours: boolean } {
  const full = i.toolName ?? '';
  const name = full.match(OUR_TOOL)?.[1];
  return name ? { name, ours: true } : { name: full.replace(/^mcp__.+?__/, '').replace(/^.*\./, ''), ours: false };
}
// housekeeping, and questions to you, which are shown as questions
const HIDDEN = new Set(['ToolSearch', 'TodoWrite', 'AskUserQuestion', 'request_user_input', 'question', 'parse_reference', 'get_methodology', 'schema']);

/** "Highlighted John 15:4 and 2 more", or that a color came off. */
function highlighted({ highlights }: Record<string, unknown>): string {
  const all = (Array.isArray(highlights) ? highlights : []).filter((h): h is { ref: string; color?: unknown } => typeof (h as { ref?: unknown } | null)?.ref === 'string');
  if (!all.length) return 'Highlighted a verse';
  const where = `${all[0]!.ref}${all.length > 1 ? ` and ${all.length - 1} more` : ''}`;
  return all.every((h) => h.color === 'none') ? `Took the highlight off ${where}` : `Highlighted ${where}`;
}

/** What a tool is doing, in the words a person would use. */
export function step(i: Pick<Item, 'toolName' | 'title' | 'input'>): string | null {
  const { name, ours } = toolOf(i);
  if (HIDDEN.has(name)) return null;
  const input = (typeof i.input === 'object' && i.input !== null ? i.input : {}) as Record<string, unknown>;
  const say = (k: string) => (typeof input[k] === 'string' || typeof input[k] === 'number' ? String(input[k]) : '');
  const said = (k: string) => `“${say(k)}”`;
  const ref = say('ref');
  const query = say('query');
  const word = /^[GH]\d+/.test(query) ? `the ${query[0] === 'G' ? 'Greek' : 'Hebrew'} word ${query}` : query;
  if (ours)
    switch (name) {
      case 'passage':
        return `Read ${ref}${say('translation') ? ` in the ${say('translation')}` : ''}`;
      case 'read':
        return `Read ${say('scope')}`;
      case 'compare':
        return `Compared translations of ${ref}`;
      case 'interlinear':
      case 'original':
      case 'morph':
        return `Read ${ref} word by word`;
      case 'word_study':
      case 'lemma':
        return `Looked up ${word}`;
      case 'word_meanings':
        return `Looked up what the ${/^g/i.test(say('strongs')) ? 'Greek' : 'Hebrew'} word ${say('strongs')} means${ref ? ` in ${ref}` : ''}`;
      case 'search':
        return `Searched for “${query}”`;
      case 'survey':
        return `Followed “${query}” through the Bible`;
      case 'frequency':
        return `Counted ${say('word') || say('lemma') || say('strongs')}`;
      case 'cross_references':
        return `Followed the links from ${ref}`;
      case 'quotations':
        return `Looked for quotations${ref ? ` in ${ref}` : ''}`;
      case 'parallels':
      case 'similar_passages':
        return `Looked for passages like ${ref}`;
      case 'variants':
        return `Checked the manuscripts of ${ref}`;
      case 'outline':
        return `Outlined ${say('book')}`;
      case 'name_lookup':
        return `Looked up ${query}`;
      case 'bible_dictionary':
        return `Looked up ${say('topic') || say('article')} in a Bible dictionary`;
      case 'study_bible':
        // until it has said what it saw itself, only the translators' notes come
        if (say('passage') && !say('what_you_see') && input.asked_for_notes !== true && !(Number(input.part) > 1)) return `Read the translators’ notes on ${say('passage')}`;
        return `Read the study notes on ${say('essay') || say('passage') || say('book')}`;
      case 'check_study':
        return 'Checked its study against the text';
      case 'get_current_reading':
      case 'get_reading_context':
        return 'Looked at what you’re reading';
      case 'list_highlights':
        return 'Read your highlights';
      case 'search_notes':
      case 'get_note':
        return 'Read your notes';
      case 'search_research':
      case 'get_research':
      case 'open_report':
        return 'Read your saved research';
      case 'list_questions':
      case 'get_question':
        return 'Read your questions';
      case 'list_plans':
        return 'Looked at your reading plans';
      case 'get_inbox':
      case 'get_share':
        return 'Looked at what you sent';
      case 'open_page':
      case 'turn_page':
        return 'Opened a page of Bible CLI';
      case 'open_in_app':
        return input.listen === true ? `Started ${ref}` : `Opened ${ref || 'something'} in the app`;
      case 'show_verse':
      case 'show_connections':
        return 'Showed you a verse';
      case 'show_word':
        return 'Showed you a word';
      case 'show_everywhere':
        return `Showed where the Bible says ${say('words') ? `“${say('words')}”` : 'it'}`;
      case 'show_person_or_place':
        return `Looked up ${say('name') || 'a person or place'}`;
      case 'show_timeline':
        return `Looked up when ${say('name') ? `${say('name')} lived` : ref ? `${ref} was` : 'it was'}`;
      case 'show_journey':
        return `Looked up the way ${ref ? `in ${ref}` : 'they went'}`;
      case 'show_find':
        return `Looked up ${say('name') || `what was found${ref ? ` about ${ref}` : ''}`}`;
      case 'show_echoes':
        return `Looked for where ${ref || 'it'} is heard again`;
      case 'show_side_by_side':
        return 'Showed passages side by side';
      case 'show_today':
        return 'Showed what’s next in your plan';
      case 'show_kept':
        return 'Showed you what you kept';
      case 'practice':
        return 'Practiced with you';
      case 'show_report':
        return 'Laid out a report';
      case 'save_report':
      case 'save_research':
        return 'Saved it with your reports';
      case 'save_note':
        return say('folder') ? `Saved a note in ${said('folder')}` : 'Saved a note';
      case 'save_plan':
        return 'Saved a reading plan';
      case 'add_to_plan':
        return 'Added to a reading plan';
      case 'show_widget':
        return 'Designed a widget for your phone';
      case 'save_widget':
        return typeof input.draft_id === 'string' ? 'Added the widget to your app' : 'Made a widget for your phone';
      case 'answer_question':
        return 'Answered your question';
      case 'create_question':
        return 'Kept a question';
      case 'move_question':
        return 'Moved a question on your board';
      case 'search_my_study':
        return `Searched what you’ve kept${query ? ` for “${query}”` : ''}`;
      case 'format_note':
        return 'Laid out your note';
      case 'highlight':
        return highlighted(input);
      case 'name_color':
        return `Named a color${say('name') ? ` “${say('name')}”` : ''}`;
      case 'mark_report':
        return 'Marked sentences in a report';
      case 'update_plan':
        return 'Changed your reading plan';
      case 'edit_note':
        return say('add') ? 'Added to your note' : 'Changed your note';
      case 'edit_folder':
        // its name comes a moment after the call does
        if (!say('folder')) return 'Sorted your notes';
        return input.delete === true ? `Deleted the folder ${said('folder')}` : say('rename_to') ? `Renamed the folder ${said('folder')}` : `Sorted your notes: ${said('folder')}`;
      case 'edit_question':
        return 'Changed your question';
      case 'delete_items':
        return `Deleted ${Array.isArray(input.ids) && input.ids.length > 1 ? `${input.ids.length} things` : 'something'} for you`;
      case 'undo_change':
        return 'Undid a change';
    }
  const words = (i.title ?? name).replace(/[_-]+/g, ' ').trim();
  const about = query || ref || Object.values(input).find((v): v is string => typeof v === 'string' && v.length < 60);
  return `Used ${words.charAt(0).toUpperCase() + words.slice(1)}${about ? `: ${about}` : ''}`;
}

const NOW: Record<string, string> = {
  Read: 'Reading', Compared: 'Comparing', Looked: 'Looking', Searched: 'Searching', Followed: 'Following', Counted: 'Counting', Checked: 'Checking', Added: 'Adding', Outlined: 'Outlining', Laid: 'Laying',
  Saved: 'Saving', Made: 'Making', Answered: 'Answering', Kept: 'Keeping', Used: 'Using', Ran: 'Running', Changed: 'Changing', Moved: 'Moving', Highlighted: 'Highlighting', Took: 'Taking', Named: 'Naming', Marked: 'Marking', Deleted: 'Deleting', Undid: 'Undoing', Showed: 'Showing', Sorted: 'Sorting', Renamed: 'Renaming', Practiced: 'Practicing', Designed: 'Designing', Opened: 'Opening', Started: 'Starting',
};
/** The same step while it's happening, and when it didn't come to anything. */
export function told(done: string, status: string): { text: string; state: 'now' | 'done' | 'failed' } {
  if (status === 'completed') return { text: done, state: 'done' };
  if (OVER.has(status)) return { text: `${done.replace(/^Ran /, 'Tried to run ')}${/^Ran /.test(done) ? '' : '. That didn’t work'}`, state: 'failed' };
  return { text: done.replace(/^\w+/, (w) => NOW[w] ?? w), state: 'now' };
}

export const OVER = new Set(['completed', 'interrupted', 'failed', 'cancelled', 'rolled_back']);
/** What it's asking to do. */
export const WHAT: Record<string, string> = { command: 'run a command on this computer', 'file-read': 'read a file on this computer', 'file-change': 'change a file on this computer', permission: 'use something that isn’t part of Bible CLI', 'mcp-elicitation': 'use something that isn’t part of Bible CLI' };

/**
 * A tool's result. Agents hand it back in different shapes: its words as they
 * were, or the data behind them, and the engine wraps a view that can be drawn.
 */
function inside(output: unknown): { text: string; data: unknown } {
  type Loose = { result?: unknown; content?: unknown; structuredContent?: unknown };
  const loose = (x: unknown) => (typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Loose) : null);
  const o = loose(output)?.result ?? output;
  const parts = Array.isArray(o) ? o : loose(o)?.content;
  const text = typeof o === 'string' ? o : Array.isArray(parts) ? parts.map((p: { text?: unknown }) => (typeof p?.text === 'string' ? p.text : '')).join('') : '';
  let data = loose(o)?.structuredContent;
  if (!data && text.startsWith('{'))
    try {
      data = JSON.parse(text);
    } catch {
      // words that happen to start that way
    }
  return { text, data };
}
export function readResult(output: unknown): { text: string; shown: ShownReport | null } {
  const { text, data } = inside(output);
  const { report, passages, ...rest } = (data ?? {}) as Partial<ShownReport>;
  const blocks = readBlocks(report?.blocks);
  return { text, shown: report && blocks ? ({ ...rest, report: { ...report, blocks }, passages: passages ?? {} } as ShownReport) : null };
}
/** A widget it made. Only for the results of our own tools. */
export function readWidget(output: unknown): ShownWidget | null {
  const { widget, words, questions, ...rest } = (inside(output).data ?? {}) as Partial<ShownWidget>;
  const blocks = readWidgetBlocks(widget?.blocks);
  return widget && blocks ? ({ ...rest, widget: { ...widget, blocks }, words: words ?? {}, questions: questions ?? {} } as ShownWidget) : null;
}
