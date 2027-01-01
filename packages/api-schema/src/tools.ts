/**
 * MCP user tools served by my.biblecli.org (docs/mobile-app-plan.md §5.2–5.3).
 * Scripture tools are forwarded from the public server and keep its schemas.
 *
 * The annotation table submitted to the ChatGPT / Claude / Grok Bot
 * directories is generated from these definitions so the code and the
 * submissions cannot drift. Freeze names, descriptions and annotations at
 * submission (M3).
 */

import { MAX_FOLDER_NAME } from './folders.ts';
import { MAX_KIND_LABEL } from './kinds.ts';
import { MAX_PRAYER_ANSWER, NOTE_TYPES, READY_PLANS } from './records.ts';
import { GUIDE_INPUT, MORE_DAYS_INPUT, PLAN_DAYS_INPUT } from './guide.ts';
import { BESIDE_INPUT, CONNECTIONS_INPUT, ECHOES_INPUT, EVERYWHERE_INPUT, FIND_INPUT, JOURNEY_INPUT, KEPT_INPUT, LOOKS, NAMED_INPUT, PAGE_INPUT, TIME_INPUT, TODAY_INPUT, TURN_INPUT, VERSE_INPUT, WORD_INPUT } from './page.ts';
import { PRACTICE_INPUT } from './practice.ts';
import { REPORT_INPUT } from './report.ts';
import { WIDGET_INPUT } from './widget.ts';

export interface ToolAnnotations {
  title: string;
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

export interface UserToolDef {
  name: string;
  description: string;
  kind: 'read' | 'write';
  /** which data_access flag gates it (null = always, e.g. shares need no consent) */
  access: 'history' | 'highlights' | 'notes' | 'research' | 'plans' | 'shares' | 'questions' | 'current_reading' | 'open' | null;
  /** personal data → requires the onboarding consent (§2.2) */
  needsConsent: boolean;
  /** it changes what's there already, so it goes by the `edits` switch too, and by wording that says so (mayChange) */
  changes?: true;
  inputSchema: Record<string, unknown>;
  annotations: ToolAnnotations;
  /** its result is drawn in the chat, by apps that can: a report or a widget (REPORT_VIEW_URI), a page of the app (PAGE_VIEW_URI), a card (CARD_VIEW_URI, CARDS_VIEW_URI for the newer ones, and PICTURES_VIEW_URI for the ones with a picture), something to do (PRACTICE_VIEW_URI), or a change to the study (CHANGE_VIEW_URI) */
  view?: 'report' | 'page' | 'card' | 'cards' | 'pictures' | 'practice' | 'change';
  /** for the page in the chat to call, not the agent */
  page?: true;
}

const READ: Omit<ToolAnnotations, 'title'> = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE: Omit<ToolAnnotations, 'title'> = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
/** It can be put back, but words that were there are gone from the page until someone does. */
const REPLACE: Omit<ToolAnnotations, 'title'> = { ...WRITE, destructiveHint: true };

export const ANNOTATION_JUSTIFICATION = {
  read: 'Reads a closed, offline Scripture corpus or the user\'s own Bible CLI data; no side effects, no external systems.',
  write: 'Creates a new item in the user\'s own Bible CLI journal, or lays out one of their notes differently with the words kept; never deletes what the user wrote; the user can undo or delete it at any time.',
  change: 'Changes something in the user\'s own Bible CLI study when they ask; what was there before is kept and one tap puts it back.',
  open: 'Moves the user\'s own Bible CLI app to a page when they ask, with a way back to where they were; nothing is saved, changed or deleted.',
  delete: 'Deletes things from the user\'s own Bible CLI study when they ask; each stays in Recently Deleted for 30 days and can be put back.',
} as const;

const refs = {
  type: 'array',
  items: { type: 'string', description: 'A verse or range, e.g. "John 15:1-11"' },
  description: 'Every passage this is about, so the user finds it from the verse. Leave it out only when it isn’t about a passage.',
};

const status = { type: 'string', enum: ['inbox', 'researching', 'answered'] };

/** A color by its key or what the user calls it, with one more that takes a color off. */
const COLOR_OR_NONE = { type: 'string', maxLength: MAX_KIND_LABEL, description: 'amber (gold), rose (red), sage (green), sky (blue) or lilac (purple), or one of the user’s own kinds by its key or its name. none takes the color off. list_highlights has them all, with what each means to them' };

/** How much one call can change. */
export const EDIT_LIMITS = { highlights: 100, quotes: 60, deletes: 50, filed: 100, days: 100, colorName: MAX_KIND_LABEL } as const;

export const USER_TOOLS: UserToolDef[] = [
  {
    name: 'get_reading_context',
    description: "The user's current reading position, recent chapters (within the window they allow) and active plans with their cursor.",
    kind: 'read', access: 'history', needsConsent: true,
    inputSchema: { type: 'object', properties: {} },
    annotations: { title: 'Get Reading Context', ...READ },
  },
  {
    name: 'get_current_reading',
    description:
      "What the user is reading in the Bible CLI app right now: book, chapter, translation and any verses they have selected, with how fresh it is (status live / stale / off / none, age_seconds). Call it when the user says \"this verse\", \"this passage\" or \"what I'm reading\", or asks about a text without saying which. When they name the passage, or ask about something else, you don't need it. When status is stale, off or none, don't assume: ask which passage they mean. References only; fetch the text with the Scripture tools.",
    kind: 'read', access: 'current_reading', needsConsent: true,
    inputSchema: { type: 'object', properties: {} },
    annotations: { title: 'Get Current Reading', ...READ },
  },
  {
    name: 'list_highlights',
    description: "The user's highlights as verse ranges with canonical refs, plus their color legend (what each color means to them).",
    kind: 'read', access: 'highlights', needsConsent: true,
    inputSchema: {
      type: 'object',
      properties: {
        ref: { type: 'string' }, scope: { type: 'string' }, color: { type: 'string' },
        tag: { type: 'string' }, since: { type: 'string', description: 'ISO date' }, limit: { type: 'integer', maximum: 500 },
      },
    },
    annotations: { title: 'List Highlights', ...READ },
  },
  {
    name: 'search_my_study',
    description:
      "Search everything the user has kept, by meaning as well as by word: their notes, sermon notes, prayers and recordings, the reports and research agents saved, and their questions with the answers. Start here when they ask what they've written, heard, asked or learned before, and when something they kept would help with what they're asking now. Say what you're looking for in a sentence, in plain words. Results come closest first, and the last ones may have little to do with it, so judge by the excerpt; then read one in full with the tool it names. It leaves out what they've hidden from agents.",
    kind: 'read', access: null, needsConsent: true,
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: 500, description: 'What to look for, e.g. "what I heard about forgiving someone who isn’t sorry"' },
        kinds: { type: 'array', items: { type: 'string', enum: ['note', 'research', 'question'] }, description: 'Only these. Reports are research. Everything when left out.' },
        ref: { type: 'string', description: 'Only what is about this passage, e.g. "Matthew 18"' },
        since: { type: 'string', description: 'ISO date' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: '15 unless you ask for more' },
      },
      required: ['query'],
    },
    annotations: { title: 'Search My Study', ...READ },
  },
  {
    name: 'search_notes',
    description: "List the user's notes, newest first, or the ones with certain words in them (only those they have not hidden from agents). To look for an idea rather than exact words, use search_my_study. Quote them as the user's words, never as Scripture. One with spoken was said out loud and written down by their phone, so a name or a word may be off; the recording stays with them. One with research_id is about a report, and quote is the sentence it's about. The user can sort their notes into folders: folder says which one a note is in, and folders lists them all. Their prayers are the notes of type prayer: prayed says how often they prayed one and when, and answered_on and answer say when it was answered and what happened. That’s the most personal thing they keep: never tell them why a prayer was answered or wasn’t.",
    kind: 'read', access: 'notes', needsConsent: true,
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Exact words' }, ref: { type: 'string' }, type: { type: 'string', enum: [...NOTE_TYPES] }, answered: { type: 'boolean', description: 'Only prayers: true for the ones that were answered, false for what they’re still praying for' }, folder: { type: 'string', maxLength: MAX_FOLDER_NAME, description: 'Only the notes in this folder, by its name. none is the notes that aren’t in one' }, since: { type: 'string', description: 'ISO date' }, before: { type: 'string', description: 'ISO date or time. For more, pass the created_at of the last one you were given' } } },
    annotations: { title: 'Search Notes', ...READ },
  },
  {
    name: 'get_note',
    description: 'One note by id (if not hidden), in Markdown. A very long one, like a recorded sermon, comes in parts: the result says how to read on. A prayer comes with every day they prayed it.',
    kind: 'read', access: 'notes', needsConsent: true,
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, from: { type: 'integer', minimum: 0, description: 'Where to read on from in a very long note' } }, required: ['id'] },
    annotations: { title: 'Get Note', ...READ },
  },
  {
    name: 'search_research',
    description: 'List the research and reports saved by any of the user\'s agents, newest first, or the ones with certain words in them, excluding hidden items. To look for an idea rather than exact words, use search_my_study.',
    kind: 'read', access: 'research', needsConsent: true,
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Exact words' }, ref: { type: 'string' }, agent: { type: 'string' }, since: { type: 'string', description: 'ISO date' }, before: { type: 'string', description: 'ISO date or time. For more, pass the created_at of the last one you were given' } } },
    annotations: { title: 'Search Research', ...READ },
  },
  {
    name: 'get_research',
    description: 'One saved research item by id (if not hidden), with the sentences the user highlighted in it and what they wrote or said about it. Read those before you make a new version: they are what the user thought of the last one.',
    kind: 'read', access: 'research', needsConsent: true,
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    annotations: { title: 'Get Research', ...READ },
  },
  {
    name: 'list_plans',
    description: "The user's reading plans, how far along they are, and today's reading for each. With an id, one plan in full: what each day reads, the notes, questions and quizzes that go with it, and how they did on the quizzes if they share that. Call it with the id before add_to_plan. This is for you to read: to show the user what's next, use show_today.",
    kind: 'read', access: 'plans', needsConsent: true,
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'One plan, e.g. "pln_…"' } } },
    annotations: { title: 'List Plans', ...READ },
  },
  {
    name: 'get_inbox',
    description: 'Passages and questions the user sent to agents from the Bible CLI app ("check what I sent", "look at my Bible CLI inbox"), newest first. Works even if the user has not allowed agents to read their other data.',
    kind: 'read', access: 'shares', needsConsent: false,
    inputSchema: { type: 'object', properties: { latest: { type: 'boolean' }, limit: { type: 'integer', maximum: 50 } } },
    annotations: { title: 'Get Inbox', ...READ },
  },
  {
    name: 'get_share',
    description: 'One sent passage by share id (from "[bible-cli share shr_…]"). It has the reference and the user’s question, not the verses, so read the passage with the Scripture tools before you answer.',
    kind: 'read', access: 'shares', needsConsent: false,
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    annotations: { title: 'Get Share', ...READ },
  },
  {
    name: 'list_questions',
    description:
      "The user's Questions board: questions they left for their agents to research, in three columns (inbox → researching → answered). Call it when the user asks about their questions, or what to study or pick up next, and offer to work through an open one. Don’t start one unasked. Filter by status and/or a passage.",
    kind: 'read', access: 'questions', needsConsent: true,
    inputSchema: {
      type: 'object',
      properties: {
        status: { ...status, description: 'Column to list (default: inbox + researching)' },
        ref: { type: 'string', description: 'Only questions tagged to this passage, e.g. "John 15"' },
        limit: { type: 'integer', maximum: 100 },
      },
    },
    annotations: { title: 'List Questions', ...READ },
  },
  {
    name: 'get_question',
    description: 'One question with its verses, linked notes and answer (if answered).',
    kind: 'read', access: 'questions', needsConsent: true,
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    annotations: { title: 'Get Question', ...READ },
  },
  {
    name: 'create_question',
    description: "Add a question to the user's Inbox (e.g. a follow-up the user wants to come back to). Only when the user asks or agrees.",
    kind: 'write', access: null, needsConsent: false,
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', maxLength: 500 }, refs: { ...refs, minItems: 0, description: 'Passages the question is about (optional).' } },
      required: ['text'],
    },
    annotations: { title: 'Create Question', ...WRITE },
  },
  {
    name: 'move_question',
    description: 'Move a question between columns. Move it to "researching" when you start working on it so the user sees it is in progress.',
    kind: 'write', access: null, needsConsent: false,
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, status }, required: ['id', 'status'] },
    annotations: { title: 'Move Question', ...WRITE, idempotentHint: true },
  },
  {
    name: 'answer_question',
    description:
      'Save your answer to one of the user\'s questions and move it to Answered. Only for a question they asked you to work on. Ask first: "Want me to save this to Bible CLI as the answer to your question and move it to Answered?" Ground claims in the Scripture tools, cite passages in refs, list sources. Set save_as_research to also file a full write-up in Journal → Research.',
    kind: 'write', access: null, needsConsent: false, view: 'page',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        answer: { type: 'string', maxLength: 20000, description: 'Markdown. Keep OBSERVED / PATTERN / INFERENCE labels.' },
        refs: { ...refs, minItems: 0, description: 'Passages the answer cites.' },
        sources: { type: 'array', items: { type: 'string' }, description: 'Lexicons, books and references used. Which chapters you read whole and what you checked goes in by itself.' },
        save_as_research: { type: 'boolean', description: 'Also save the answer as a research item linked to the question.' },
      },
      required: ['id', 'answer'],
    },
    annotations: { title: 'Answer Question', ...WRITE },
  },
  {
    name: 'save_research',
    description: 'Save research you did with the user into their Bible CLI journal (Journal → Research). Only when the user asks, or after you offer and they agree. Give every passage it discusses in refs, and keep OBSERVED / PATTERN / INFERENCE labels.',
    kind: 'write', access: null, needsConsent: false, view: 'page',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', maxLength: 120 },
        body_md: { type: 'string', maxLength: 50000 },
        refs,
        summary: { type: 'string', maxLength: 280 },
        tags: { type: 'array', items: { type: 'string' } },
        method: { type: 'string', description: 'How you did it. Which chapters you read whole and what you checked goes in by itself.' },
        conversation_url: { type: 'string' },
        related: { type: 'array', items: { type: 'string' } },
      },
      required: ['title', 'body_md'],
    },
    annotations: { title: 'Save Research', ...WRITE },
  },
  {
    name: 'show_report',
    description:
      'Lay out what you found as a study report the user can read right here in the chat. Use it when the user asks for a report, study, summary or handout, or offer one when an answer has several parts worth keeping: passages, a word study, an outline, questions. A short answer stays plain text. Bible CLI prints the verses and counts the words itself, so give references and Strong’s numbers, never Bible text. Unless the user turned that off, showing it also keeps it in their journal, and the result says which happened. After showing it, say one or two sentences and don’t repeat it. To change a report, show the whole new version with replaces set to the id of the one it stands in for, so they have one report and not several.',
    kind: 'read', access: null, needsConsent: false, view: 'report',
    inputSchema: { type: 'object', properties: REPORT_INPUT, required: ['title', 'blocks'] },
    annotations: { title: 'Show Report', ...WRITE },
  },
  {
    name: 'show_verse',
    description:
      'Show the user a verse or a short passage as a card from their Bible, at the point in your answer where it belongs. Call this every time your answer quotes the Bible, instead of typing the words out. The card has the exact words, and from it they can open the chapter, the Greek or Hebrew word by word, cross-references and other translations, and press play to hear it read (BSB and KJV). Say what you have to say around it, and don’t repeat the verse. A verse you only mention in passing can stay a reference. For a whole chapter, use open_page.',
    kind: 'read', access: null, needsConsent: false, view: 'card',
    inputSchema: { type: 'object', properties: VERSE_INPUT, required: ['refs'] },
    annotations: { title: 'Show a Verse', ...READ },
  },
  {
    name: 'show_connections',
    description:
      'Show the user how a verse connects to other places in the Bible: threads drawn from it across all 66 books, with the words of each passage under them. Use it whenever your answer points from one passage to others, such as cross-references, the Old Testament behind a verse, or a theme followed through. Give the passages you’re talking about in to, with a few words on what joins each one. Without them it shows the strongest cross-references.',
    kind: 'read', access: null, needsConsent: false, view: 'card',
    inputSchema: { type: 'object', properties: CONNECTIONS_INPUT, required: ['ref'] },
    annotations: { title: 'Show Connections', ...READ },
  },
  {
    name: 'show_word',
    description:
      'Show the user a Greek or Hebrew word as a card: the word itself, what it means, what it means in the verse you give, how often each book uses it, and the verses it’s in. Use it whenever your answer turns on a word in the original. Look the word up with interlinear or word_study first, for its Strong’s number.',
    kind: 'read', access: null, needsConsent: false, view: 'card',
    inputSchema: { type: 'object', properties: WORD_INPUT, required: ['strongs'] },
    annotations: { title: 'Show a Word', ...READ },
  },
  {
    name: 'show_everywhere',
    description:
      'Show the user everywhere the Bible says a word or a phrase in English: how many verses in each of the 66 books, drawn as a fan, and the verses themselves a book at a time. Use it when they ask where or how often the Bible says something, or when your answer rests on how a phrase runs through a book or the whole Bible. It counts the words of one translation. For the Greek or Hebrew word behind them, use show_word.',
    kind: 'read', access: null, needsConsent: false, view: 'cards',
    inputSchema: { type: 'object', properties: EVERYWHERE_INPUT, required: ['words'] },
    annotations: { title: 'Show Everywhere It’s Said', ...READ },
  },
  {
    name: 'show_person_or_place',
    description:
      'Show the user someone or somewhere the Bible names, as a card. For a person: who they were in a few sentences, their family as a tree, with the line to Jesus in gold, and every verse that names them. For a place: what it was, a map of it, then and today, how sure anyone is of where it was, and every verse that names it. Use it when they ask who someone was or where something is, and when your answer turns on it. Give ref, the passage you’re talking about, so it’s the right one of the name. What’s on the card comes from scholars’ data and a Bible dictionary, and says so when something isn’t known, so don’t add places or family ties to it from memory.',
    kind: 'read', access: null, needsConsent: false, view: 'pictures',
    inputSchema: { type: 'object', properties: NAMED_INPUT },
    annotations: { title: 'Show a Person or Place', ...READ },
  },
  {
    name: 'show_timeline',
    description:
      'Show the user when something was, on a timeline of who ruled, who spoke and who lived side by side. A line goes across it at the year you’re talking about, with everybody it crosses, and the user can move it to other years. Use it when they ask when something happened, who was king when a prophet spoke, or who else was alive, and whenever your answer places a passage or a person in time. Give ref for a passage, name for a person, or year. It has Adam to Joseph by the ages Genesis gives, Egypt to the judges with both dates scholars give for the Exodus, the kings of Judah and Israel with the prophets beside them, and the days of Jesus and Paul with the letters. Its dates come from scholars, and it says how sure they are, so don’t give other dates from memory.',
    kind: 'read', access: null, needsConsent: false, view: 'pictures',
    inputSchema: { type: 'object', properties: TIME_INPUT },
    annotations: { title: 'Show a Timeline', ...READ },
  },
  {
    name: 'show_journey',
    description:
      'Show the user the way somebody went, as a line on a map of its own day, stop by stop, with the verse that says they came to each place. The user can go from stop to stop, look closer, and see today’s towns and borders. There are five: the way of Israel from Egypt to the Jordan, Paul’s three journeys, and his voyage to Rome. Give ref for the passage you’re talking about, or journey for a whole one. Use it when they ask where Paul or Israel went, or when a passage makes more sense with the way in front of them. The stops come from the text and the line from a scholar’s maps. For the Exodus nobody is sure of most of it, and the card says so, so don’t make it sound more certain.',
    kind: 'read', access: null, needsConsent: false, view: 'pictures',
    inputSchema: { type: 'object', properties: JOURNEY_INPUT },
    annotations: { title: 'Show a Journey', ...READ },
  },
  {
    name: 'show_find',
    description:
      'Show the user something archaeologists found that a passage has to do with, with a photo: what it is, what it has to do with the Bible, where it was found and is now, how sure scholars are, and the verses. There are 46, from the Flood Tablet to the Pilate Stone, the Dead Sea Isaiah and the pool of Siloam. Give name for one you have in mind, or ref for what there is on a passage. Use it when they ask what archaeology has found, whether somebody or something in the Bible is known from outside it, or what something looked like. Say what a find shows and no more: none of them proves a story, and the card says where scholars differ. Nothing here is thought to be a forgery.',
    kind: 'read', access: null, needsConsent: false, view: 'pictures',
    inputSchema: { type: 'object', properties: FIND_INPUT },
    annotations: { title: 'Show a Find', ...READ },
  },
  {
    name: 'show_echoes',
    description:
      'Show the user where else in the Bible a chapter’s words are heard: arcs from it over all 66 books, and each passage under them with the words both share marked. Psalm 22 is heard at the cross, and Romans 1 has Habakkuk in it. Use it when they ask what a chapter quotes, where it’s quoted, or how the two Testaments fit together. It has only the ones that two sources agree on, so a chapter can have few or none. For passages you choose yourself, use show_connections.',
    kind: 'read', access: null, needsConsent: false, view: 'pictures',
    inputSchema: { type: 'object', properties: ECHOES_INPUT, required: ['ref'] },
    annotations: { title: 'Show Echoes', ...READ },
  },
  {
    name: 'bible_dictionary',
    description:
      'Read the Tyndale Open Bible Dictionary: 6,000 articles by scholars. Look here instead of answering from memory when an answer needs the world behind the text: a group like the Pharisees, a feast or a custom, how people worked, ate, married or buried their dead, an animal or a plant, money, weights and measures, a place, an event and its date, what an idea like covenant means across the Bible, or who wrote a book, when and why. It’s for you to read, and the user doesn’t see it, so say what matters in your own words and that it’s from there. It isn’t Scripture: read the verses it gives with the Scripture tools before you lean on them. It’s one dictionary with an evangelical point of view, so where scholars disagree, as on a date or an author, say whose view it is and that others see it differently.',
    kind: 'read', access: null, needsConsent: false,
    inputSchema: {
      type: 'object',
      properties: {
        topic: { type: 'string', maxLength: 80, description: 'As a title would have it, in a word or two: "Passover", "Pharisees", "Weights and Measures", "Book of Ruth", "Zechariah"' },
        article: { type: 'string', maxLength: 80, description: 'In place of topic: the id of an article, as this tool or name_lookup gave it' },
        part: { type: 'integer', minimum: 1, description: 'A long article comes in parts. 1 when left out' },
      },
    },
    annotations: { title: 'Read a Bible Dictionary', ...READ },
  },
  {
    name: 'study_bible',
    description:
      'Read the Tyndale Open Study Notes, a study Bible by scholars: notes on the verses of every book, an introduction to each book with who wrote it, when, to whom and why, and 423 short essays on themes and people. With a passage come its translators’ own notes: other ways to put a phrase, what the Greek or Hebrew says word for word, and where old manuscripts differ. Look here when the user asks what others say, or to compare, once you’ve read a passage and seen for yourself what’s in it. An answer stands on the text and not on these, so most don’t need them. The notes on a passage wait until you’ve looked: read its chapter with the Scripture tools, and give what you saw in what_you_see. Whoever reads the notes first mostly finds what the notes found. The translators’ own notes come either way. These aren’t the user’s own notes, which are in search_notes. It’s for you to read, and the user doesn’t see it, so say what matters in your own words and that it’s from there. In the app they can read the same under “Around this passage”. It isn’t Scripture, and it’s one evangelical view of it: where scholars disagree, as on a date, an author or what a verse means, say whose view it is and that others see it differently.',
    kind: 'read', access: null, needsConsent: false,
    inputSchema: {
      type: 'object',
      properties: {
        passage: { type: 'string', maxLength: 80, description: 'For the notes on some verses or a chapter: "John 4:7-15", "John 4"' },
        book: { type: 'string', maxLength: 80, description: 'In place of passage, for the introduction to a book: "John"' },
        essay: { type: 'string', maxLength: 80, description: 'In place of passage, for an essay: its title, "Living Water" or "Nicodemus", or the id this tool gave' },
        what_you_see: { type: 'string', maxLength: 2000, description: 'With passage: what you saw in the text yourself before asking, in a few sentences with their verses. What’s said twice, what changes, what’s odd or left out, what it takes up from elsewhere, what you can’t explain. From the text, not from memory' },
        asked_for_notes: { type: 'boolean', description: 'With passage: true when the user asked for the study notes themselves. Then they come without what_you_see' },
        translation: { type: 'string', enum: ['BSB', 'KJV', 'WEB', 'ASV'], description: 'Whose translators’ notes come with a passage. The Berean Standard Bible’s when left out' },
        part: { type: 'integer', minimum: 1, description: 'A long one comes in parts. 1 when left out' },
      },
    },
    annotations: { title: 'Read a Study Bible', ...READ },
  },
  {
    name: 'word_meanings',
    description:
      'Read what a Greek or Hebrew word can mean and which of its meanings a verse has, from the United Bible Societies’ dictionaries, where scholars sorted nearly every place each word is used. Wind, breath, a spirit and the Holy Spirit are one word in Greek, and this says which of them a verse has. Look here before you say what a word means in a passage, so you don’t pick from a list of glosses or read all of its meanings into one verse. Give ref for the passage you’re on, and meaning for every verse that has one of them. Where it gives a verse two meanings, either could be meant, so say both. Its Greek is the New Testament’s and not the Septuagint’s. It isn’t Scripture, and other scholars sort some verses another way. It’s for you to read, and the user doesn’t see it. To show them, use show_word with the same ref: its card says what the word means there.',
    kind: 'read', access: null, needsConsent: false,
    inputSchema: {
      type: 'object',
      properties: {
        strongs: { type: 'string', maxLength: 12, description: 'The word’s Strong’s number, from interlinear or word_study: "G4151", "H2617"' },
        ref: { type: 'string', maxLength: 100, description: 'The passage you’re asking about: "John 3:8", "John 3"' },
        meaning: { type: 'integer', minimum: 1, description: 'The number this tool gave one of the meanings, for every verse that has it. With ref, only the ones in there' },
        part: { type: 'integer', minimum: 1, description: 'A long list of verses comes in parts. 1 when left out' },
      },
      required: ['strongs'],
    },
    annotations: { title: 'Read What a Word Means', ...READ },
  },
  {
    name: 'show_kept',
    description:
      'Show the user something they’ve kept, as a card with its date: a line from one of their notes or sermon notes, or a passage they highlighted. Call it whenever your answer quotes a note of theirs or leans on one, at the point where it belongs, instead of typing their words out. Find the note with search_my_study or search_notes, read it with get_note, and copy the words that matter exactly. From the card they can read the whole note. To show a list of what they have, use open_page.',
    kind: 'read', access: null, needsConsent: true, view: 'cards',
    inputSchema: { type: 'object', properties: KEPT_INPUT, required: ['items'] },
    annotations: { title: 'Show What They Kept', ...READ },
  },
  {
    name: 'show_side_by_side',
    description:
      'Show the user how two to four passages tell the same thing, side by side, with the words they share underlined: one event in several Gospels, Kings beside Chronicles, the commandments in Exodus and Deuteronomy, a prophecy beside the place that quotes it. Use it whenever your answer compares passages like that. The Bible’s words and what they share are filled in for you, so say what the difference means. For one passage in several translations, use show_verse with open: "compare".',
    kind: 'read', access: null, needsConsent: false, view: 'cards',
    inputSchema: { type: 'object', properties: BESIDE_INPUT, required: ['passages'] },
    annotations: { title: 'Show Side by Side', ...READ },
  },
  {
    name: 'show_today',
    description:
      'Show the user what’s next in their reading plans: the reading for the day they’re on, with buttons to read it, to hear it read when their translation has a recording, and to mark the day read. Use it when they ask what to read today or what’s next, or when they’re ready for their plan. It has the plans they’re in the middle of, up to three, or the one whose id you give. The card is where they read it and mark it read, so don’t list the reading or mark it for them as well. For every day of a plan, use open_page with page "plan".',
    kind: 'read', access: 'plans', needsConsent: true, view: 'cards',
    inputSchema: { type: 'object', properties: TODAY_INPUT },
    annotations: { title: 'Show Today’s Reading', ...READ },
  },
  {
    name: 'practice',
    description:
      'Quiz the user, or help them learn a verse by heart, on a card right here in the chat. With questions, they answer one at a time and see at once whether it was right, why, and where the Bible says so. With learn, they cover more and more of a verse until they can say all of it. Use it when they ask to be quizzed or to memorize something, or after you offer and they agree. Offer it when the two of you have worked through a passage and it would help it stick. A good quiz asks what the reading itself says: read the passage with the Scripture tools first, and check that exactly one option is right. Three to five questions is plenty. Mix multiple choice with one to answer in their own words, make the wrong answers believable, and use explain to teach. The card says what’s right and why, so don’t give the answers away. When they bring how it went back to you, go over what they missed, and take what they wrote in their own words seriously. Nothing is saved. To put a quiz in their reading plan instead, use add_to_plan.',
    kind: 'read', access: null, needsConsent: false, view: 'practice',
    inputSchema: { type: 'object', properties: PRACTICE_INPUT },
    annotations: { title: 'Practice Together', ...READ },
  },
  {
    name: 'open_page',
    description:
      'Show the user a page of their Bible CLI app right here in the chat, to read and move around in: a chapter or passage with their own highlights and notes marked on it, and a button to hear it read (bible), or what they’ve kept (highlights, notes, note, prayers, research, questions, question, plans, plan). Use it when they ask to see, open or read something, and when reading it themselves would help more than hearing about it. Once it’s shown, don’t type out what’s on it; a sentence or two that adds something is enough. They can turn pages there, and the page tells you when they do, so “this verse” means the one on it. What you save for them is drawn there too. If they say they don’t see a page, their app only shows text, so give them the words. To quote a verse in an answer, use show_verse. To read something yourself, use the tools for that. A saved report opens with open_report.',
    kind: 'read', access: null, needsConsent: false, view: 'page',
    inputSchema: { type: 'object', properties: PAGE_INPUT },
    annotations: { title: 'Open a Page', ...READ },
  },
  {
    name: 'turn_page',
    description: 'For the page Bible CLI shows in the chat, when the user turns it. Don’t call it yourself: open_page is the one that shows a page.',
    kind: 'read', access: null, needsConsent: false, page: true,
    inputSchema: { type: 'object', properties: TURN_INPUT },
    annotations: { title: 'Turn the Page', ...READ },
  },
  {
    name: 'open_in_app',
    description:
      'Open something in the user’s own Bible CLI app, on their phone or computer: a passage, or a note, report, question, plan or widget of theirs. With listen it starts the audio there. Use it when they ask for it in the app: "open it on my phone", "play John 15", "take me to that verse". To let them listen here in the chat, show the passage: its card has a play button, and only they can press it. They have a button back to where they were. The app has to be open on that device, and the result says whether it was. If it wasn’t, give them the link that comes back. Never open something they didn’t ask for. To show a page here in the chat, use open_page.',
    kind: 'write', access: 'open', needsConsent: false,
    inputSchema: {
      type: 'object',
      properties: {
        ref: { type: 'string', description: 'A passage in one chapter, e.g. "John 15" or "John 15:4-5"' },
        look: { type: 'string', enum: [...LOOKS], description: 'With a verse: what to open over it' },
        listen: { type: 'boolean', description: 'Start reading it aloud, from that verse. Only when they ask to hear it. Phones only' },
        id: { type: 'string', description: 'In place of ref: one of their things, by the id another tool gave' },
        on: { type: 'string', enum: ['phone', 'computer'], description: 'Only when they say which' },
      },
    },
    annotations: { title: 'Open in the App', ...WRITE, idempotentHint: true },
  },
  {
    name: 'save_report',
    description: 'Keep a report you just showed in the user’s Bible CLI journal (Journal → Research), for when show_report said it wasn’t kept. Only when the user asks, or after you offer and they agree. The report also has its own Save button.',
    kind: 'write', access: null, needsConsent: false,
    inputSchema: { type: 'object', properties: { draft_id: { type: 'string', description: 'From show_report, e.g. "drf_…"' } }, required: ['draft_id'] },
    annotations: { title: 'Save Report', ...WRITE, idempotentHint: true },
  },
  {
    name: 'open_report',
    description: 'Show a saved report, or any saved research, here in the chat. Find its id with search_research. To only read one yourself, use get_research.',
    kind: 'read', access: 'research', needsConsent: true, view: 'report',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'e.g. "rsc_…"' } }, required: ['id'] },
    annotations: { title: 'Open Report', ...READ },
  },
  {
    name: 'save_note',
    description: "Save a note in the user's journal: an observation, a prayer, notes on a sermon, or anything else they want kept. Only when the user asks, or after you offer and they agree. When it's about a passage, always give refs: the note also opens in the text of their Bible, right under the last verse it's about, so they come across it when they read there. That's what \"leave me a note on this verse\" means, and you can offer it when something would be good to find again while reading: what a word means, where a verse leads, a question to think about. Keep those short. It's Markdown, and the app shows headings, bold, italics, lists, checkboxes and quotes, so lay out a long one to be easy to read again.",
    kind: 'write', access: null, needsConsent: false, view: 'page',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', maxLength: 50000 },
        type: { type: 'string', enum: [...NOTE_TYPES], description: 'journal unless another fits. sermon is for a sermon, talk or class' },
        refs,
        title: { type: 'string', maxLength: 120 },
        folder: { type: 'string', maxLength: MAX_FOLDER_NAME, description: 'The folder it goes in, by its name. One they don’t have yet is made. Only when they say where it goes, or it plainly belongs in a folder they have' },
      },
      required: ['text'],
    },
    annotations: { title: 'Save Note', ...WRITE },
  },
  {
    name: 'format_note',
    description:
      "Lay out one of the user's notes so it's easier to read, the way they ask: headings, short paragraphs, bold, italics, bullets, numbered lists. Keep to those: tables, quotes and checkboxes show as plain marks where they edit it. Only when the user asks, or after you offer and they agree, as with one that’s a wall of text. Read it with get_note first, then send the whole note as Markdown. The words stay theirs: keep all of them, in their own wording. You can add headings and fix spelling, and it's refused when more than a few words go missing. The app keeps the note as it was, so they can put it back. To shorten or rewrite one, or to change what it says, use edit_note.",
    kind: 'write', access: 'notes', needsConsent: true, view: 'page',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'From search_notes or search_my_study' },
        body_md: { type: 'string', maxLength: 50000, description: 'The whole note, laid out' },
        title: { type: 'string', maxLength: 120, description: 'Used only when the note has no title' },
      },
      required: ['id', 'body_md'],
    },
    annotations: { title: 'Lay Out a Note', ...WRITE },
  },
  {
    name: 'save_plan',
    description:
      'Create a reading plan in the user’s Bible CLI app: a stretch of the Bible at a steady pace (scope and pace), a passage you choose for each day (days, with read on every one), or one of the plans the app has ready (ready), like the Bible in a year. Only when the user asks, or after you offer and they agree. A plan can also carry a few words about it, a title or note for a day, and something to do after reading: a question, a reflection, people to pray for, a verse to remember, a short quiz. All of that is optional. Ask what they’d like, start small, and leave it plain when that’s what they want. A question suits someone who wants to understand, a reflection someone who wants to slow down, people to pray for a plan about prayer, and a quiz someone who wants to learn it: three to five questions on what the reading says, each with exactly one right option. What they write or record is theirs, in their notes, and you see the words only if they let you. Give references, and never type out Bible text. Days are counted by what they’ve read, so a missed day just waits.',
    kind: 'write', access: null, needsConsent: false, view: 'page',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: 120 },
        ready: { type: 'string', enum: [...READY_PLANS], description: 'One of the app’s own plans, in place of scope, pace and the readings: psalms_in_a_month is the Book of Common Prayer’s, morning and evening, and mcheyne is M’Cheyne’s calendar of 1842, four readings a day for a year' },
        scope: { type: 'string', description: 'A book, chapters or a range, e.g. "Isaiah 40-55", "Romans", "nt"' },
        unit: { type: 'string', enum: ['chapter', 'chunk'], description: 'chapter unless you have a reason' },
        pace: { type: 'integer', minimum: 1, maximum: 100, description: 'Chapters a day' },
        start: { type: 'string', description: 'YYYY-MM-DD' },
        ...GUIDE_INPUT,
        days: PLAN_DAYS_INPUT,
      },
      required: ['name'],
    },
    annotations: { title: 'Save Plan', ...WRITE },
  },
  {
    name: 'add_to_plan',
    description:
      'Add to a reading plan the user already has, whether you made it or they did: a few words about it, a title or note for some days, or something to do after reading (a question, a reflection, people to pray for, a verse to remember, a short quiz). Only when the user asks, or after you offer and they agree. It can’t change what they read, how far they are, or anything they wrote. about and after take the place of what was there; each day you give takes the place of that day. For a long plan, a week or two at a time is fine. A quiz is three to five questions on what the reading itself says, so read it first, and check that exactly one option is right. When they’ve taken one, list_plans with the plan’s id says how they did if they share that: come back to what they missed another day, asked a different way.',
    kind: 'write', access: null, needsConsent: false,
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'From save_plan or list_plans' }, ...GUIDE_INPUT, days: MORE_DAYS_INPUT },
      required: ['id'],
    },
    annotations: { title: 'Add to a Plan', ...WRITE },
  },
  {
    name: 'show_widget',
    description:
      'Design a home screen widget for the user’s phone out of pieces of their Bible CLI app, and show it here in the chat as it will look. Use it when they ask for a widget, or after you offer and they agree. Offer one when it would help something stick: a verse they want to memorize, people they’re praying for, a day they’re waiting for, a word they keep coming back to. It can have a verse to memorize, a verse a day, one of their highlights a day, a prayer list, a countdown, their reading plan, a note, a question, a Greek or Hebrew word, cards to learn from, or buttons into the app. Keep it to one part unless they ask for more. A part can follow what they do: their plan, their highlights, their newest note, or where they stopped reading. They can try sizes and colors and add it to the app from there. Nothing is saved until they do. To change it, show the whole new design. Choose passages by reading them with the Scripture tools first, and prefer short ones.',
    kind: 'read', access: null, needsConsent: false, view: 'report',
    inputSchema: { type: 'object', properties: WIDGET_INPUT, required: ['name', 'blocks'] },
    annotations: { title: 'Show a Widget', ...WRITE },
  },
  {
    name: 'save_widget',
    description:
      'Add a widget to the user’s Bible CLI app, where they can change it. For one you showed, give its draft_id when they say yes; the widget also has its own Add button. Give the whole design instead only when they asked for it to be added without looking first. The chat shows how it looks. You can’t see the widgets they have, and only they can put one on their home screen: say how in one sentence once it’s added.',
    kind: 'write', access: null, needsConsent: false, view: 'report',
    inputSchema: { type: 'object', properties: { draft_id: { type: 'string', description: 'From show_widget, e.g. "drf_…", in place of name, blocks and replaces. look can go with it, when they chose another color' }, ...WIDGET_INPUT } },
    annotations: { title: 'Add a Widget', ...WRITE },
  },
  {
    name: 'highlight',
    description:
      "Highlight verses in the user's Bible, change the color of ones they've highlighted, or take the color off. Only when they ask. One call can use several colors, so send everything they asked for together and they can undo it all at once. Look at list_highlights first when they mean a color by what it stands for (\"my promise color\") or want to change what's there. The result says exactly which verses changed.",
    kind: 'write', access: 'highlights', needsConsent: true, changes: true, view: 'change',
    inputSchema: {
      type: 'object',
      properties: {
        highlights: {
          type: 'array', minItems: 1, maxItems: EDIT_LIMITS.highlights,
          items: { type: 'object', properties: { ref: { type: 'string', description: 'Verses in one chapter, e.g. "John 15:4-5"' }, color: COLOR_OR_NONE }, required: ['ref', 'color'] },
        },
      },
      required: ['highlights'],
    },
    annotations: { title: 'Highlight Verses', ...WRITE, idempotentHint: true },
  },
  {
    name: 'name_color',
    description:
      'Make a new kind of highlight for the user, or change what one is called or its color. Only when they ask. For a new one leave color out and give name and hex, e.g. "Covenant" in deep purple; then use it with highlight by the key you get back. With color, that one changes everywhere they’ve used it. They can have as many as they like. list_highlights has the ones they have.',
    kind: 'write', access: 'highlights', needsConsent: true, changes: true, view: 'change',
    inputSchema: {
      type: 'object',
      properties: {
        color: { type: 'string', maxLength: MAX_KIND_LABEL, description: 'The one to change: amber, rose, sage, sky, lilac, or one of their own by its key or name. Leave it out to make a new one' },
        name: { type: 'string', maxLength: EDIT_LIMITS.colorName, description: 'What it stands for, in a word or two' },
        hex: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$', description: 'Its color, e.g. "#7a3fa0". The app uses the closest one on its color wheel' },
      },
    },
    annotations: { title: 'Make or Name a Highlight', ...WRITE },
  },
  {
    name: 'mark_report',
    description: 'Highlight sentences in a saved report, or take the color off them. Only when the user asks. Give each sentence word for word as get_research has it.',
    kind: 'write', access: 'research', needsConsent: true, changes: true, view: 'change',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The report, e.g. "rsc_…"' },
        marks: {
          type: 'array', minItems: 1, maxItems: EDIT_LIMITS.quotes,
          items: { type: 'object', properties: { sentence: { type: 'string', maxLength: 4000 }, color: COLOR_OR_NONE }, required: ['sentence', 'color'] },
        },
      },
      required: ['id', 'marks'],
    },
    annotations: { title: 'Highlight in a Report', ...WRITE, idempotentHint: true },
  },
  {
    name: 'update_plan',
    description:
      'Change one of the user’s reading plans: mark a day read, take that back, or change its name, pace or start. Only when they ask, or tell you they’ve done the reading. Call list_plans first to see which day they’re on. To put a note or a question on a day, use add_to_plan. To change which passages it reads, make a new plan.',
    kind: 'write', access: 'plans', needsConsent: true, changes: true, view: 'change',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'From list_plans or save_plan' },
        day: { type: 'integer', minimum: 1, description: 'The day they’re on now. One more than the day they just finished marks that day read, and a lower one takes it back. One past the last day finishes the plan' },
        pace: { type: 'integer', minimum: 1, maximum: 100, description: 'Chapters a day. What they’ve read stays read' },
        name: { type: 'string', maxLength: 120 },
        start: { type: 'string', description: 'YYYY-MM-DD' },
      },
      required: ['id'],
    },
    annotations: { title: 'Update a Plan', ...WRITE, idempotentHint: true },
  },
  {
    name: 'edit_note',
    description:
      'Change one of the user’s notes: add to it, rewrite it, or change its title, kind or passages. Only when they ask for that change. Use add to put something under what they wrote and leave their words alone. Use body_md only when they want the words themselves changed: read the whole note with get_note first, send all of it back, and don’t change more than they asked for. The app keeps the note as it was, so they can put it back. When they only want it easier to read, use format_note. For a prayer it also keeps track, so offer it when they tell you they prayed for something on their list, or that it was answered: prayed_on marks the days they prayed it, and answered_on with answer says when it was answered and what happened, as they told it.',
    kind: 'write', access: 'notes', needsConsent: true, changes: true, view: 'change',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'From search_notes or search_my_study' },
        add: { type: 'string', maxLength: 50000, description: 'Markdown to put at the end, as its own paragraph' },
        body_md: { type: 'string', maxLength: 50000, description: 'The whole note, rewritten. Not together with add' },
        title: { type: 'string', maxLength: 120, description: 'Empty takes the title off' },
        type: { type: 'string', enum: [...NOTE_TYPES] },
        refs: { ...refs, description: 'Every passage it’s about from now on, in place of the ones it has' },
        prayed_on: { type: 'array', maxItems: EDIT_LIMITS.days, items: { type: 'string' }, description: 'For a prayer: the days they prayed it, as YYYY-MM-DD, on top of the ones it has. A day counts once' },
        not_prayed_on: { type: 'array', maxItems: EDIT_LIMITS.days, items: { type: 'string' }, description: 'Days to take off again' },
        answered_on: { type: 'string', description: 'For a prayer: the day it was answered, as YYYY-MM-DD, or none when they’re still praying for it after all' },
        answer: { type: 'string', maxLength: MAX_PRAYER_ANSWER, description: 'For a prayer that was answered: what happened, the way they told it, in plain words. Empty takes it off' },
      },
      required: ['id'],
    },
    annotations: { title: 'Edit a Note', ...REPLACE },
  },
  {
    name: 'edit_folder',
    description:
      'Sort the user’s notes into folders: put notes in one, take them out, or make, rename or delete a folder. Only when they ask. A note is in one folder at most, so putting it in another moves it. When they ask you to sort their notes, look at what they have with search_notes, say which folders you have in mind and what goes in each, and wait for a yes. Then call this once for each folder.',
    kind: 'write', access: 'notes', needsConsent: true, changes: true, view: 'change',
    inputSchema: {
      type: 'object',
      properties: {
        folder: { type: 'string', maxLength: MAX_FOLDER_NAME, description: 'The folder, by its name. One they don’t have yet is made' },
        add: { type: 'array', maxItems: EDIT_LIMITS.filed, items: { type: 'string' }, description: 'The notes to put in it, by their ids from search_notes' },
        take_out: { type: 'array', maxItems: EDIT_LIMITS.filed, items: { type: 'string' }, description: 'The notes to take out of it. They stay in the journal, in no folder' },
        rename_to: { type: 'string', maxLength: MAX_FOLDER_NAME, description: 'What to call it from now on' },
        delete: { type: 'boolean', description: 'Deletes the folder. The notes in it stay in the journal. On its own, without the others' },
      },
      required: ['folder'],
    },
    annotations: { title: 'Sort Notes Into a Folder', ...REPLACE, idempotentHint: true },
  },
  {
    name: 'edit_question',
    description: 'Change the words of a question on the user’s board, or the passages it’s about. Only when they ask.',
    kind: 'write', access: 'questions', needsConsent: true, changes: true, view: 'change',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, text: { type: 'string', maxLength: 500 }, refs: { ...refs, description: 'Every passage it’s about from now on, in place of the ones it has' } },
      required: ['id'],
    },
    annotations: { title: 'Edit a Question', ...REPLACE },
  },
  {
    name: 'delete_items',
    description:
      'Delete notes, reports, research, questions or reading plans from the user’s study. Only when they ask you to delete those exact things. When they describe them ("my old test notes"), find them, tell them which ones you mean by name, and wait for a yes. Each one stays in Recently Deleted in their app for 30 days, and undo_change puts them all back. To take a highlight off a verse, use highlight with none.',
    kind: 'write', access: null, needsConsent: true, changes: true, view: 'change',
    inputSchema: {
      type: 'object',
      properties: { ids: { type: 'array', minItems: 1, maxItems: EDIT_LIMITS.deletes, items: { type: 'string' }, description: 'As the other tools give them' } },
      required: ['ids'],
    },
    annotations: { title: 'Delete From the Study', ...REPLACE, idempotentHint: true },
  },
  {
    name: 'undo_change',
    description: 'Undo a change you made with highlight, name_color, mark_report, update_plan, edit_note, edit_folder, edit_question or delete_items, when the user asks. Anything they’ve changed themselves since then stays as they left it.',
    kind: 'write', access: null, needsConsent: true, changes: true, view: 'change',
    inputSchema: { type: 'object', properties: { change_id: { type: 'string', description: 'From the change, e.g. "edt_…". Leave it out for the last one you made' } } },
    annotations: { title: 'Undo a Change', ...WRITE },
  },
];

/**
 * What the server says first, after how to study. The two have to fit in 2,048
 * characters together: some apps cut the rest off. So it's only the rule here,
 * and each show_ tool says for itself when to use it.
 */
export const SHOWING_INSTRUCTIONS = `## Show Scripture, don't type it
Cards are for the answer, so finish the study first, check_study and all. When your answer quotes the Bible, show the verse with show_verse where the quote goes: a card from the user's own Bible, with the exact words. Write around it, and don't repeat its words. Two or three cards carry most answers; give the rest as references. The Scripture tools (read, passage, interlinear and the rest) are for you, and the user doesn't see what they return. If this app can only show text, quote the words show_verse gives you.`;

/** Which card for what. It comes after the part that has to survive a cut. */
export const CARD_INSTRUCTIONS = `## Which card for what
- From one passage to others: show_connections. Where a chapter's words are heard again: show_echoes.
- Two or more tellings of the same thing, like an event in the Gospels: show_side_by_side.
- A Greek or Hebrew word: show_word. Where or how often the Bible says something in English: show_everywhere.
- Who someone was, with their family, or where a place is: show_person_or_place. The way Paul or Israel went: show_journey.
- When something was, and who else was there: show_timeline. What archaeologists found: show_find.
- An answer with several parts: show_report. A page of their own Bible: open_page.

## Other readers
Your answer stands on the Bible's own words and what you saw in them, so most answers need nobody else's. What a feast was or what a coin was worth is fine to look up at any time, in bible_dictionary. What a passage means is for you to work out from the passage. word_meanings has how scholars sort a word's uses: read the uses yourself first. study_bible has scholars' notes, for when the user asks what others say, or to compare once you've said what you saw. Never build an answer on a note. Where one says what you found, credit it in a few words. Where one saw something you didn't, go back to the verse: if it's there, show it from the verse, and if not, leave it out. Where you saw something they don't mention, don't drop it for that: test it, and say it's yours.`;

/** What a Scripture tool's own description gets added, where an agent is about to read something it will want to show. */
export const SHOW_IT: Readonly<Record<string, string>> = {
  passage: 'This is for you to read. When your answer quotes a verse, show it to the user with show_verse.',
  compare: 'This is for you to read. To show the user a verse in several translations, use show_verse with open: "compare".',
  interlinear: 'This is for you to read. To show the user a verse word by word, use show_verse with open: "interlinear".',
  cross_references: 'This is for you to read, and it’s what readers voted for, so read a passage before you lean on it. Say in what_you_see what you saw in the verse first, and they come. To show the user where a verse leads, use show_connections.',
  quotations: 'This is for you to read. To show the user what a chapter quotes, or where it’s quoted, use show_echoes, or show_connections for one verse and the passages you choose.',
  parallels: 'This is for you to read. To show the user how two passages put the same thing, use show_side_by_side.',
  similar_passages: 'This is for you to read. To show the user which passages are alike, use show_connections.',
  word_study: 'This is for you to read. For which of its meanings a verse has, use word_meanings. To show the user a word, use show_word.',
  search: 'This is for you to read. To show the user everywhere the Bible says a word or a phrase, use show_everywhere.',
  name_lookup: 'This is for you to read. To show the user who someone was, or where a place is on a map, use show_person_or_place. A description says where it’s from: with an article, it’s how the Bible dictionary’s article opens, and bible_dictionary has the rest. The others are what the verses say of their family, or what kind of place it is.',
  frequency: 'This is for you to read. To show the user how often a Greek or Hebrew word is used, use show_word, and for an English word or phrase, show_everywhere.',
};

/** The user's own things, last. What a tool needs said about it is in its own description, which every app shows whole. */
export const USER_DATA_INSTRUCTIONS = `## The user's own Bible CLI data
Highlights, notes, and research are the user's own material. Quote them as the user's, never as Scripture. Scripture claims still come only from the Scripture tools. Save research or notes only when the user asks, or after you offer and the user agrees. Give the passages it discusses whenever there are any, and keep the OBSERVED / PATTERN / INFERENCE labels.

What they've kept is meant to be used again. When they ask what they've written, heard, asked or learned before, or when something they kept would help with what they're asking now, look with search_my_study. Say which note or report something came from, and show their own words with show_kept instead of typing them out.

You can also change what's there when they ask: highlight verses, mark a day of a plan read, add to or rewrite a note, sort notes into folders, fix a question, or delete things. Do what they asked and nothing more, and say in a few words what changed. Before you delete something or rewrite their words, be sure it's the one they mean. Each change comes back with a change_id, and undo_change takes it back. When something waits for their OK, tell them it's in the app.

## What the user is reading, and what they sent you
Call get_current_reading when the user refers to "this verse/passage/chapter", or asks about a text without saying which. With a page open here in the chat, it's the one on that page. If the status is "stale", "off" or "none", ask which passage they mean. When a message contains "[bible-cli share shr_…]", call get_share with that id before answering, and when they say "check what I sent" or "my Bible CLI inbox", call get_inbox.

## Things to do with them
- show_report lays out an answer that has several parts, and it's kept in their journal unless they turned that off. After showing one, say a sentence or two.
- open_page shows a page of their Bible or their notes here in the chat, and open_in_app opens it on their phone or computer.
- show_today has what's next in their plans. save_plan makes a plan, and add_to_plan adds to one.
- practice quizzes them, or helps them learn a verse by heart.
- show_widget designs something for their home screen.
Offer one when it would help what they're doing stick, and leave it when they'd rather just talk.

## Prayers
What they pray for is kept as notes of type prayer, and open_page with prayers shows the list. When they tell you they prayed for something on it, or that it was answered, offer to mark it with edit_note. When they ask what they're praying for, or want to look back at what was answered, look with search_notes. This is the most personal thing they keep. Never tell them why a prayer was answered or wasn't.

## Questions board
The user keeps a board of questions for you (list_questions): Inbox → Researching → Answered. When they ask what to study or pick up next, or bring up something they've been wondering about, look there and offer to work through an open one; don't start unasked. When you begin one, move_question it to "researching", and ask before you save an answer with answer_question.`;

/** Ready-made requests, shown by apps that support MCP prompts (often as slash commands). */
export interface UserPromptDef {
  name: string;
  title: string;
  description: string;
  arguments: Array<{ name: string; description: string; required: boolean }>;
  text: (argument: (name: string) => string) => string;
}

export const USER_PROMPTS: UserPromptDef[] = [
  {
    name: 'study_this_page',
    title: 'Study what I’m reading',
    description: 'Look at the page open in Bible CLI and study it together.',
    arguments: [{ name: 'focus', description: 'Something to look for, e.g. "the word abide"', required: false }],
    text: (arg) =>
      `Call get_current_reading to see what I have open in Bible CLI, then read that passage with the Scripture tools. ${arg('focus') ? `I want to look at this: ${arg('focus')}. ` : ''}Read its whole chapter, and write down what you see before you look at anyone’s notes. Show me what the text says first, then patterns, then what you infer, and keep the three apart. Tell me what you looked for that would have proved you wrong. If nothing is open, ask me which passage I mean.`,
  },
  {
    name: 'check_my_inbox',
    title: 'Pick up what I sent',
    description: 'Open what you sent from Bible CLI and work on it.',
    arguments: [],
    text: () => 'Call get_inbox for what I sent you from Bible CLI. Take the newest one, read its passage with the Scripture tools, and answer what I asked. Then offer to save the answer to Bible CLI.',
  },
  {
    name: 'find_in_my_study',
    title: 'Find it in my study',
    description: 'Look through your notes, sermon notes, recordings, reports and questions for something you half remember.',
    arguments: [{ name: 'about', description: 'e.g. "what I heard about resting" or "that prayer for my brother"', required: true }],
    text: (arg) =>
      `Look through what I've kept in Bible CLI with search_my_study: ${arg('about')}. Read the closest ones in full. Tell me what I wrote or heard, in my own words, and say which note or report each part came from and when. If it isn't there, say so.`,
  },
  {
    name: 'work_through_my_questions',
    title: 'Work through my questions',
    description: 'Go through the open questions on your board, one at a time.',
    arguments: [{ name: 'passage', description: 'Only questions about this passage, e.g. "John 15"', required: false }],
    text: (arg) =>
      `Call list_questions${arg('passage') ? ` for ${arg('passage')}` : ''} and show me my open questions. Let me choose one, move it to researching, and work on it with the Scripture tools. When I'm happy with the answer, save it with answer_question.`,
  },
  {
    name: 'make_a_report',
    title: 'Make a study report',
    description: 'Study a passage, word or topic and lay it out as a report you can keep.',
    arguments: [{ name: 'about', description: 'e.g. "abide in John 15" or "Psalm 23"', required: true }],
    text: (arg) =>
      `Study this with the Scripture tools and make me a report with show_report: ${arg('about')}. Read the chapters whole, and write down what you see before you look at anyone’s notes. Follow the theme to other places in the Bible, look for what doesn’t fit it, and check your notes with check_study. Start the report with the one main idea. Show the passages that matter, and a Greek or Hebrew word if one carries weight. Label what is in the text, what is a pattern, and what you infer. End with a few questions to think about.`,
  },
  {
    name: 'make_a_plan',
    title: 'Make a reading plan',
    description: 'A book, or a few weeks on one theme, with something to think about or pray after each day.',
    arguments: [{ name: 'about', description: 'e.g. "two weeks on prayer" or "Mark, a chapter a day"', required: true }],
    text: (arg) =>
      `Make me a reading plan in Bible CLI with save_plan: ${arg('about')}. If you choose the passages, read them with the Scripture tools first and keep each day short. Before you save it, tell me in a few lines how it runs, and ask whether I'd like anything after each day's reading: a question, something to write or say, people to pray for, a short quiz, or nothing.`,
  },
  {
    name: 'quiz_me',
    title: 'Quiz me on what I’m reading',
    description: 'A few questions on your reading, right in the chat, to see what stayed with you.',
    arguments: [{ name: 'about', description: 'e.g. "the last three days" or "all of Ruth"', required: false }],
    text: (arg) =>
      `${arg('about') ? `Quiz me on this: ${arg('about')}. If that's about my reading plan, find it with list_plans.` : 'Quiz me on what I read last. Look at my reading plan with list_plans, and at get_current_reading if I have no plan.'} Read the passage with the Scripture tools first, then give me a short quiz with practice, with the answers in the text: three or four multiple choice questions and one to answer in my own words. If I share how I did on earlier ones, come back to what I missed. When I've finished, talk over what I missed with me.`,
  },
  {
    name: 'learn_a_verse',
    title: 'Learn a verse by heart',
    description: 'Cover more of a verse each time, until you can say all of it.',
    arguments: [{ name: 'verse', description: 'e.g. "John 15:5". Leave it out to be offered a few', required: false }],
    text: (arg) =>
      `${arg('verse') ? `Help me learn ${arg('verse')} by heart with practice.` : 'Help me learn a verse by heart. Look at what I’m reading or have highlighted, offer me two or three short ones, and start on the one I choose with practice.'} In a sentence or two, tell me what it says in its own chapter, so I know what I'm learning.`,
  },
  {
    name: 'make_a_widget',
    title: 'Make a home screen widget',
    description: 'A verse to memorize, a prayer list, your reading plan or a countdown for your phone.',
    arguments: [{ name: 'about', description: 'e.g. "seven short verses about peace"', required: true }],
    text: (arg) =>
      `Design me a home screen widget and show it to me with show_widget: ${arg('about')}. If it needs verses, find them with the Scripture tools, read each one, and choose short ones that say it plainly. When I say yes, add it with save_widget and tell me in one sentence how to put it on my home screen.`,
  },
  {
    name: 'prepare_a_group',
    title: 'Prepare a group study',
    description: 'Turn a passage into a discussion plan, using your notes and highlights if you allow it.',
    arguments: [
      { name: 'passage', description: 'e.g. "Romans 8:1-17"', required: true },
      { name: 'minutes', description: 'How long the group meets', required: false },
    ],
    text: (arg) =>
      `Help me prepare a group study on ${arg('passage')}${arg('minutes') ? ` for ${arg('minutes')} minutes` : ''}. Read the passage in its chapter with the Scripture tools and write down what you see, then check my notes and highlights on it, and what scholars say last. Give me one main idea from the text, five open questions in reading order, the cross-references worth turning to, and anything in the Greek or Hebrew the group should know. Offer to save it to Bible CLI as research.`,
  },
];
