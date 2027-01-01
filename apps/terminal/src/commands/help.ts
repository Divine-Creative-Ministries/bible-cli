import { findPublic } from '@bible-cli/agents/public';
import { handOver } from '../public.ts';
import { Problem } from './args.ts';
import { flush, paint, para, say } from '../look/print.ts';
import { pad } from '../look/width.ts';

declare const VERSION: string;

/** The public command's, by what they're for. */
const TOOLS: Array<[string, string[]]> = [
  ['Text', ['passage', 'search', 'compare', 'read', 'outline', 'study']],
  ['Greek and Hebrew', ['word', 'lemma', 'interlinear', 'original', 'morph', 'grep-morph', 'syntax', 'variants']],
  ['Connections', ['xref', 'quotes', 'parallels', 'similar', 'cooccur', 'freq', 'survey', 'before', 'name', 'pattern']],
  ['Data', ['books', 'translations', 'editions', 'licenses', 'morph-codes', 'ref', 'schema', 'sql', 'db', 'import', 'doctor', 'mcp', 'agent-setup']],
];
export const STUDY_TOOLS = TOOLS.flatMap(([, t]) => t);

interface Help {
  says: string;
  lines: Array<[type: string, does: string]>;
}
export const HELP: Record<string, Help> = {
  open: {
    says: 'Read, full screen, with the Greek or Hebrew beside it.',
    lines: [
      ['open', 'where you were last, on any of your devices'],
      ['open John', 'where you stopped in John'],
      ['open "John 3:16" -t KJV', 'a verse, in a version'],
      ['open "Psalm 23" --plain', 'print the chapter instead'],
    ],
  },
  listen: {
    says: 'Hear the Bible read, with each word lit as it’s said.',
    lines: [
      ['listen', 'on from where you stopped, on any of your devices'],
      ['listen "John 5"', 'a chapter, or from a verse'],
      ['listen --voice kjv', 'the other voice'],
    ],
  },
  follow: {
    says: 'Follow one word through the whole Bible.',
    lines: [
      ['follow light', 'where it is, book by book'],
      ['follow "living water" --all', 'every verse'],
      ['follow light -t KJV', 'in another version'],
    ],
  },
  plan: {
    says: 'Reading plans. They count what you’ve read, not the days you missed.',
    lines: [
      ['plan', 'your plans, and where you are'],
      ['plan show 1', 'all of one: what it’s for, and every day'],
      ['plan next', 'read the next part. d marks it done'],
      ['plan done', 'mark it read without opening it'],
      ['plan ready', 'some that are ready to start, like the Bible in a year'],
      ['plan new "Luke-Acts" --pace 2', 'or your own, two chapters a day'],
      ['plan remove 1', 'delete one'],
    ],
  },
  ask: {
    says: 'Ask an AI agent about the Bible. It works with the agents already on this computer, and any model they have.',
    lines: [
      ['ask', 'talk with one, full screen'],
      ['ask "What does abide mean?" --on "John 15:4"', 'ask about a passage'],
      ['ask --question 1', 'give it one of your questions'],
      ['ask --models', 'the agents and models you can use'],
      ['ask "…" --model NAME', 'use one, and keep using it'],
      ['ask --set-up claude', 'get an agent, and sign in to it'],
      ['ask --talks', 'the ones you’ve had. --talk 1 goes on with one'],
      ['ask "…" --plain', 'print the answer and stop'],
    ],
  },
  questions: {
    says: 'The questions you’re keeping, for later or for an agent.',
    lines: [
      ['questions', 'open ones first'],
      ['questions add "What does abide mean?" --on "John 15:4"', ''],
      ['questions 1', 'read one, with its answer'],
      ['questions answer 1 "…"', 'answer it yourself'],
      ['questions remove 1', 'delete one'],
    ],
  },
  notes: {
    says: 'Your notes.',
    lines: [
      ['notes', 'the newest first'],
      ['notes "John 15"', 'about a passage, or with a word in them'],
      ['notes add "…" --on "John 15:4"', 'write one. --type sermon or prayer, --private'],
      ['notes 1', 'read one'],
      ['notes move 1 Sermons --new', 'put one in a folder, and make it. “none” takes it out'],
      ['notes --folder Sermons', 'what’s in a folder. With add, where it goes'],
      ['notes folders', 'the folders you have'],
      ['notes folders change Sermons --name "…"', 'or folders remove. The notes stay'],
      ['notes back 1', 'undo what an agent did to it'],
      ['notes remove 1', 'delete one'],
    ],
  },
  prayers: {
    says: 'What you’re praying for, and what was answered.',
    lines: [
      ['prayers', 'what you’re praying for, then what was answered'],
      ['prayers add "…"', 'write one. --on "Philippians 4:6", --private'],
      ['prayers prayed 1', 'you prayed for it today. --day 2026-12-24, or --not to take it off'],
      ['prayers answered 1 "…"', 'and what happened. --day, or --not if you’re still praying for it'],
      ['prayers 1', 'read one'],
      ['prayers remove 1', 'delete one'],
    ],
  },
  highlights: {
    says: 'What you’ve highlighted.',
    lines: [
      ['highlights', 'by what the colors mean to you'],
      ['highlight "John 15:4" promise', 'mark a verse. “none” clears it'],
      ['highlight "John 15:4" covenant --new', 'make a kind of your own. --color teal, or any color'],
      ['highlights John', 'in one book'],
      ['highlights names', 'the kinds you have'],
      ['highlights change covenant --name "…"', 'or --color blue. --away puts it away, --back brings it back'],
    ],
  },
  reports: {
    says: 'Reports and research your agents have saved.',
    lines: [
      ['reports', 'the newest first'],
      ['reports 1', 'read one'],
      ['reports covenant', 'the ones about something'],
      ['reports remove 1', 'delete one'],
    ],
  },
  login: {
    says: 'Have the same study here as on your phone, and a way back to it.',
    lines: [
      ['login', 'asks how: Apple, Google, an emailed code or another device'],
      ['login email', 'with six digits we email you'],
      ['login google', 'in your browser. Or login apple'],
      ['login device', 'shows a code to enter on a device that has it'],
      ['login --new', 'starts a new account on this computer'],
      ['login remove 1', 'takes a login off your account'],
    ],
  },
  logout: { says: 'Take this computer off your account. What’s on it stays.', lines: [['logout', ''], ['logout --delete-account', 'erase the account, everywhere']] },
  devices: { says: 'The phones and computers on your account.', lines: [['devices', ''], ['devices add K7QF-2M9X', 'let one in, by the code it shows. --no-study leaves your study out'], ['devices remove 2', 'sign one out']] },
  sync: {
    says: 'Your study, in step on all of your devices.',
    lines: [
      ['sync', 'catch up now'],
      ['sync on', ''],
      ['sync off', 'stop, on all of them'],
      ['sync unlock', 'open it here, if it’s still locked after you log in'],
      ['sync key', 'whether logging in opens your study. Then on or off'],
      ['sync recovery-code', 'make one, for when your devices are gone'],
      ['sync bring-along', 'add the study that was here before somebody else logged in, if it’s yours'],
    ],
  },
  agents: {
    says: 'The AI agents on your account, and what each may do.',
    lines: [
      ['agents', ''],
      ['agents connect', 'put the Bible in Claude Code, Codex and others here, or get the address for an app'],
      ['agents connect codex', 'one of them by name'],
      ['agents allow K7QF-2M9X', 'let one in, by the code its page shows'],
      ['agents 1', 'what it may read and do. --hide notes, --show history, --mode save|ask|read'],
      ['agents pending', 'what’s waiting for your yes. Then approve 1 or reject 1'],
      ['agents changes', 'what they’ve changed in your study. Then undo 1'],
      ['agents remove 1', 'disconnect one'],
      ['agents privacy', 'whether they may read what you’ve written'],
    ],
  },
  deleted: {
    says: 'What you’ve deleted in the last 30 days, and putting it back.',
    lines: [
      ['deleted', 'notes, reports, questions and plans'],
      ['deleted back 1', 'put one back'],
      ['deleted erase 1', 'erase one for good. --all does all of them'],
    ],
  },
  welcome: { says: 'The first steps again: the Bible, your study and your agents.', lines: [['welcome', '']] },
  packs: { says: 'More translations, the Greek and Hebrew, cross-references, and search by meaning. Each works offline once it’s here.', lines: [['packs', ''], ['packs get KJV', 'or originals, xref, search, all'], ['packs remove KJV', '']] },
};

/** How many letters are wrong, missing, extra or swapped with the next. */
function apart(a: string, b: string): number {
  let two: number[] = [];
  let one = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(one[j]! + 1, row[j - 1]! + 1, one[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j]!, two[j - 2]! + 1);
    }
    [two, one] = [one, row];
  }
  return one[b.length]!;
}
/** The command somebody most likely meant, if one is close. */
export function meant(typed: string, among = ['help', ...Object.keys(HELP), ...STUDY_TOOLS]): string | null {
  const word = typed.toLowerCase();
  const near = among.map((name) => ({ name, off: apart(word, name) })).sort((a, b) => a.off - b.off)[0]!;
  return near.off <= (word.length < 5 ? 1 : 2) ? near.name : null;
}
/** `about` when it was asked what one does. */
export function noSuch(name: string, about = false): Problem {
  const near = meant(name);
  return new Problem(`There’s no bible ${name}. ${near ? `Did you mean bible ${about && near !== 'help' ? 'help ' : ''}${near}? ` : ''}See what there is with bible help`);
}
export const notHere = (tool: string) => new Problem(`bible ${tool} is one of the study tools, which aren’t on this computer yet. Get them with npm install -g @divine-creative-ministries/bible-cli`);

const show = (lines: Help['lines'], col: number) => lines.forEach(([t, d]) => say(`  ${paint(t.length < col || !d ? pad(t, col) : `${t}  `, 'ref')}${paint(d, 'dim')}`));

export async function help(about?: string): Promise<number> {
  const h = about && Object.hasOwn(HELP, about) && HELP[about];
  if (about && !h && about !== 'help' && !about.startsWith('-')) {
    if (!STUDY_TOOLS.includes(about)) throw noSuch(about, true);
    const there = findPublic();
    if (!there) throw notHere(about);
    return handOver(there, [about, '--help']);
  }
  if (h) {
    say();
    para(h.says);
    say();
    show(h.lines.map(([t, d]) => [`bible ${t}`, d]), Math.min(48, Math.max(...h.lines.filter(([, d]) => d).map(([t]) => t.length + 6)) + 3));
    say();
    if (about !== 'login' && about !== 'logout' && about !== 'welcome') say(paint('Add --json for a program to read.', 'dim'));
    flush();
    return 0;
  }
  say();
  say(`${paint('Bible CLI', 'bold')} ${paint(VERSION, 'dim')}`);
  const group = (title: string, names: string[]) => {
    say();
    say(paint(title, 'bold'));
    show(names.map((n) => [n, HELP[n]!.says]), 14);
  };
  group('Read', ['open', 'listen', 'follow', 'plan']);
  group('Ask', ['ask', 'questions', 'reports', 'agents']);
  group('Keep', ['highlights', 'notes', 'prayers', 'deleted']);
  group('Everywhere you are', ['login', 'devices', 'sync', 'logout', 'packs', 'welcome']);
  say();
  say(paint('Study tools', 'bold'));
  for (const [name, tools] of TOOLS) say(`  ${pad(name, 20)}${paint(tools.join('  '), 'dim')}`);
  say();
  say(`${paint('bible help open', 'ref')} says more about one. ${paint('bible John 3:16', 'ref')} reads a passage.`);
  say();
  flush();
  return 0;
}
