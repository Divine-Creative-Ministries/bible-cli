/** The command as it's shipped: built, then run in a folder of its own. */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyChanges, listPlans, markReport, saveNote, saveVoice, setHost } from '@bible-cli/study';
import { nodeHost } from '@bible-cli/study/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HELP, meant, STUDY_TOOLS } from '../src/commands/help.ts';
import { OPTIONAL } from '../src/commands/packs.ts';
import { yesAfterAll } from '../src/commands/prompt.ts';

const here = join(import.meta.dirname, '..');
/** The study tools' names, from the front door of the package this comes in. */
const { TOOLS } = (await import(pathToFileURL(join(here, '../bible-cli/bin/route.js')).href)) as { TOOLS: Set<string> };
const home = mkdtempSync(join(tmpdir(), 'bible-home-'));
// no `bible` of anybody else's on the PATH, and no way to reach a real account
const env = { PATH: '/usr/bin:/bin', HOME: home, BIBLE_CLI_HOME: join(home, 'cli'), BIBLE_CLI_GATEWAY_URL: 'http://127.0.0.1:9', NODE_NO_WARNINGS: '' };
const bible = (...args: string[]) => {
  const r = spawnSync(process.execPath, [join(here, 'dist/bible.mjs'), ...args], { env: { ...env, ...extra }, encoding: 'utf8' });
  return { out: r.stdout, err: r.stderr, code: r.status };
};
let extra: Record<string, string> = {};

beforeAll(() => void execFileSync(process.execPath, [join(here, 'build.mjs')], { cwd: here }), 60_000);
afterAll(() => rmSync(home, { recursive: true, force: true }));

describe('bible', () => {
  it('reads a passage with nothing set up', () => {
    const r = bible('John', '3:16');
    expect(r.code).toBe(0);
    expect(r.out).toContain('For God so loved the world');
    // no color codes and no warnings in a pipe
    expect(r.out + r.err).not.toMatch(/\x1b|Warning/);
  });
  it('keeps a question, and gives it to a program', () => {
    expect(bible('questions', 'add', 'What does abide mean?', '--on', 'John 15:4').out).toContain('Kept');
    const board = JSON.parse(bible('questions', '--json').out) as { inbox: Array<{ text: string; anchors: unknown[] }> };
    expect(board.inbox).toMatchObject([{ text: 'What does abide mean?', anchors: [{ start: 43015004, end: 43015004 }] }]);
  });
  it('leaves Hebrew as it was written on its way to a file or another program', () => {
    const words = 'בְּרֵאשִׁית שלום λόγος 🌍';
    bible('notes', 'add', words, '--on', 'Genesis 1:1');
    for (const r of [bible('notes', '1'), bible('notes'), bible('notes', 'remove', '1', '--yes')]) expect(r.out).toContain(words);
    bible('deleted', 'erase', '1', '--yes');
  });
  it('marks a verse with a kind of your own, and lets you rename it', () => {
    const list = () => JSON.parse(bible('highlights', '--json').out) as Array<{ ref: string; color: string; meaning: string }>;
    const no = bible('highlight', 'John 3:16', 'covenant');
    expect(no.err).toContain('Yours are Promise, Command, Insight, Question, Prayer.');
    expect(list()).toEqual([]);
    expect(bible('highlight', 'John 3:16', 'Covenant', '--new', '--color', 'teal').out).toContain('John 3:16: Covenant.');
    // by name from then on, and one of the first five by its color as well
    bible('highlight', 'John 3:17', 'covenant');
    bible('highlight', 'John 3:18', 'gold');
    expect(list().map((h) => [h.ref, h.meaning]).sort()).toEqual([['John 3:16', 'Covenant'], ['John 3:17', 'Covenant'], ['John 3:18', 'Promise']]);
    expect(bible('highlights', 'change', 'covenant', '--name', 'promise').err).toContain('already have one called Promise');
    expect(bible('highlights', 'change', 'covenant', '--name', 'The covenant', '--color', 'deep blue').out).toContain('The covenant, deep blue. It’s on 2 highlights.');
    expect(bible('highlights', 'change', 'the covenant', '--away').out).toContain('put away. What’s marked with it stays.');
    expect(list().find((h) => h.ref === 'John 3:16')?.meaning).toBe('The covenant');
    const names = JSON.parse(bible('highlights', 'names', '--json').out) as Array<{ name: string; color: string; away: boolean }>;
    expect(names.at(-1)).toMatchObject({ name: 'The covenant', color: 'deep blue', away: true });
    expect(names.filter((n) => !n.away).map((n) => n.name)).toEqual(['Promise', 'Command', 'Insight', 'Question', 'Prayer']);
    expect(bible('highlight', 'John 3:16-18', 'none').out).toContain('isn’t highlighted now');
  });
  it('reads a passage in the translation asked for', () => {
    expect(bible('John', '3:16', '-t', 'BSB').out).toContain('John 3:16  BSB');
    // one that isn't here yet is named, and it isn't taken for a command
    expect(bible('John', '3:16', '-t', 'KJV').err).toContain('bible packs get KJV');
  });
  it('says what it can read aloud when it’s asked for something else', () => {
    expect(bible('listen', 'Atlantis').err).toContain('no place called “Atlantis”');
    expect(bible('listen', 'John 40').err).toContain('no place called “John 40”');
    expect(bible('listen', 'John 3', '--voice', 'gandalf').err).toMatch(/no voice called “gandalf”.*hays.*BSB.*david.*KJV/);
    // with no screen there's nowhere to show the words
    const r = bible('listen', 'John 3');
    expect([r.code, r.err]).toEqual([1, expect.stringContaining('https://app.biblecli.org/read/bsb/john/3')]);
  });
  it('deletes only what you said yes to, by name', () => {
    bible('notes', 'add', 'The vine carries the branch', '--on', 'John 15:4');
    bible('notes', 'add', 'Second thoughts');
    expect(bible('notes', 'remove', '1').err).toContain('Second thoughts');
    expect(bible('notes', 'remove', '1', '--yes').out).toContain('Deleted “Second thoughts”');
    expect((JSON.parse(bible('notes', '--json').out) as unknown[]).length).toBe(1);
  });
  it('sorts notes into folders, and deletes a folder without its notes', () => {
    const notes = () => JSON.parse(bible('notes', '--json').out) as Array<{ body_md: string; folder: { name: string } | null }>;
    const inside = (name: string) => (JSON.parse(bible('notes', '--folder', name, '--json').out) as Array<{ body_md: string }>).map((n) => n.body_md);
    // a slip in the name doesn't make a folder
    expect(bible('notes', 'add', 'Branches', '--on', 'John 15:4', '--folder', 'Sermons').err).toContain('You have no folder called “Sermons”. You have none yet. To make it, add --new.');
    expect(notes()).toHaveLength(1);
    // two on one verse, each of them there
    expect(bible('notes', 'add', 'Branches', '--on', 'John 15:4', '--folder', 'Sermons', '--new').out).toContain('Note saved in Sermons.');
    expect(bible('notes', 'John 15:4').out).toMatch(/1 +Branches\n +John 15:4 · in Sermons[^]*2 +The vine carries the branch\n +John 15:4 · /);
    expect(bible('notes', 'move', '2', 'sermons').out).toContain('“The vine carries the branch” is in Sermons now.');
    // moving one isn't writing it, so they're still in the order they were written
    expect(notes().map((n) => [n.body_md, n.folder?.name])).toEqual([['Branches', 'Sermons'], ['The vine carries the branch', 'Sermons']]);
    expect(bible('notes', 'folders').out).toMatch(/Sermons +2 notes/);
    expect(bible('notes', 'folders', 'change', 'sermons', '--name', 'Sunday  mornings').out).toContain('It’s called Sunday mornings now.');
    expect(inside('sunday mornings')).toEqual(['Branches', 'The vine carries the branch']);
    expect(bible('notes', 'move', '1', 'none').out).toContain('“Branches” is in no folder now.');
    expect(bible('notes', 'move', '1').err).toContain('Which folder?');
    expect(inside('Sunday mornings')).toEqual(['The vine carries the branch']);
    expect(bible('notes', 'folders', 'remove', 'Sunday mornings').err).toContain('Delete the folder “Sunday mornings”? The note in it stays.');
    expect(bible('notes', 'folders', 'remove', 'Sunday mornings', '--yes').out).toContain('Deleted the folder “Sunday mornings”.');
    expect(notes().map((n) => [n.body_md, n.folder])).toEqual([['Branches', null], ['The vine carries the branch', null]]);
    expect(bible('notes', 'folders').out).toContain('No folders yet.');
    bible('notes', 'remove', '1', '--yes');
    bible('deleted', 'erase', '1', '--yes');
  });
  it('puts back what was deleted, or erases it when you say so', () => {
    const notes = () => (JSON.parse(bible('notes', '--json').out) as Array<{ body_md: string }>).map((n) => n.body_md);
    expect(bible('notes', 'remove', '1', '--yes').out).toContain('bible deleted');
    expect(bible('deleted').out).toMatch(/1 +The vine carries the branch\n +note · 30 days left/);
    expect(bible('deleted', 'back', '1').out).toContain('Put back “The vine carries the branch”');
    expect(notes()).toEqual(['The vine carries the branch']);
    // the one deleted before it is still there, until it's erased
    expect(bible('deleted', 'erase', '1').err).toContain('This can’t be undone');
    expect(bible('deleted', 'erase', '1', '--yes').out).toContain('Erased.');
    expect(bible('deleted').out).toContain('Nothing here');
    expect(bible('deleted', 'back', '1').err).toContain('There’s no deleted thing yet.');
  });
  it('shows all of a plan, and what an agent put with it', async () => {
    bible('plan', 'new', 'Matthew-John', '--pace', '2', '--name', 'Four accounts');
    const mine = bible('plan', 'show').out;
    expect(mine).toMatch(/Day 1 of 45\nMatthew 1–2\n/);
    // its books, with the days of the one you're in
    expect(mine).toMatch(/› 1 +Matthew 1–2\n +2 +Matthew 3–4/);
    expect(mine).toMatch(/\nMark, days 15–22\nLuke, days 23–34\nJohn, days 35–45\n/);
    expect(mine).not.toContain('Mark 1–2');
    expect(bible('plan', 'show', '--all').out).toContain('Mark 1–2');

    // what an agent added comes in with the rest of the study
    setHost(nodeHost(join(home, 'cli', 'study.db')));
    const [plan] = await listPlans();
    const guide = { about: 'Why it goes in this order.', days: [{ day: 1, title: 'A family tree', note: 'Watch for the women.', after: [{ type: 'question' as const, text: 'Why begin with names?' }] }] };
    await applyChanges([{ rev: 1, gone: false, id: plan!.id, type: 'guide', guide: { id: plan!.id, guide, source: { kind: 'agent', agent_id: 'a', display_name: 'Claude' }, created_at: 1, at: 1 } }]);
    const now = bible('plan', 'show', '1').out;
    for (const words of ['more from Claude', 'Why it goes in this order.', 'A family tree', 'Watch for the women.', '· Answer: Why begin with names?']) expect(now).toContain(words);
    // read, and then what there is to do about it
    const done = bible('plan', 'done').out;
    expect(done).toMatch(/Next time: Matthew 3, Matthew 4\.[^]*After you read\n· Answer: Why begin with names\?/);
    expect(bible('plan', 'show').out).toMatch(/✓ 1 +Matthew 1–2 · A family tree\n› 2/);
    bible('plan', 'remove', '1', '--yes');
  });
  it('puts the Bible in the agents that are here, with their own commands', () => {
    // three that are here: one that had it already, one that takes it, and one that won't
    const bin = join(home, 'agents');
    const log = join(home, 'said.txt');
    mkdirSync(bin);
    const agent = (name: string, does = '') => writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $*" >> ${log}\n${does}\n`, { mode: 0o755 });
    agent('claude');
    agent('codex');
    agent('opencode', 'echo "no such option"; exit 1');
    extra = { PATH: `${bin}:${env.PATH}` };
    try {
      const url = 'https://mcp.biblecli.org/mcp';
      const r = bible('agents', 'connect', 'claude', 'Codex');
      expect([r.code, r.out]).toEqual([0, '✓ Claude Code has the Bible.\n✓ Codex has the Bible.\n']);
      expect(readFileSync(log, 'utf8').trim().split('\n')).toEqual(['claude mcp remove --scope user bible-cli', `claude mcp add --transport http --scope user bible-cli ${url}`, `codex mcp add bible-cli --url ${url}`]);
      // what it said, and the command, so they can try it themselves
      expect(bible('agents', 'connect', 'opencode').out).toMatch(/✗ OpenCode didn’t take it: no such option\n +opencode mcp add bible-cli --url/);
      expect(bible('agents', 'connect', 'grok').err).toContain('Grok isn’t on this computer.');
      expect(bible('agents', 'connect', 'gandalf').err).toContain('It knows claude, codex, opencode, gemini, grok.');
      // in a script there's nobody to pick, so nothing is given to anybody
      writeFileSync(log, '');
      expect(bible('agents', 'connect').out).toContain('Give this address to the app you want to connect:');
      expect(readFileSync(log, 'utf8')).toBe('');
    } finally {
      extra = {};
    }
  });
  it('asks the first questions only when there’s somebody to answer', () => {
    expect(bible().out).toContain('Light for today');
    expect(bible('welcome').err).toContain('run it in a terminal window');
  });
  it('starts a plan that’s ready', async () => {
    expect(bible('plan', 'ready').out).toMatch(/1  John in three weeks\n21 days +A chapter a day/);
    const all = JSON.parse(bible('plan', 'ready', '--json').out) as Array<{ number: number; name: string }>;
    const { number } = all.find((p) => p.name.startsWith('M’Cheyne'))!;
    expect(bible('plan', 'ready', String(number)).out).toContain('Start with bible plan next');
    const mine = bible('plan', 'show').out;
    for (const words of ['Four readings a day', 'a minister in Dundee', 'Day 1 of 365\nGenesis 1, Matthew 1, Ezra 1, Acts 1']) expect(mine).toContain(words);
    expect(bible('plan', 'done').out).toContain('Next time: Genesis 2, Matthew 2, Ezra 2, Acts 2.');
    expect(bible('plan', 'ready', '99').err).toContain('There’s no plan 99');
    bible('plan', 'remove', '1', '--yes');
  });
  it('says what was recorded, what you marked, and what a quiz asks', async () => {
    setHost(nodeHost(join(home, 'cli', 'study.db')));
    const id = '01HZZZZZZZZZZZZZZZZZZZZZZR';
    const by = { kind: 'agent' as const, agent_id: 'a', display_name: 'Claude' };
    await applyChanges([{ rev: 1, type: 'research', id, gone: false, research: { id, title: 'Abide', summary: null, body_md: 'Remain in him. Bear fruit.', anchors: [], tags: [], method: null, conversation_url: null, source: by, created_at: 1, blocks: null, replaces: null } } as never]);
    await markReport(id, ['Bear fruit.'], 'sage');
    const note = await saveNote({ body_md: '', type: 'observation', anchors: [], agent_visible: true, spoken: true, report: { id, quote: 'Remain in him.' } });
    await saveVoice({ note_id: note, seconds: 92, shape: '1', bytes: 3 }, () => new Uint8Array([1, 2, 3]));
    const report = bible('reports', '1').out;
    expect(report).toMatch(/What you marked\nInsight +Bear fruit\./);
    expect(report).toMatch(/Your notes on it\n“Remain in him\.”\n\(recording, 1:32\)/);
    expect(bible('notes').out).toMatch(/1 +Not written down yet\n +recording, 1:32 · about a report/);
    expect(bible('notes', '1').out).toContain('There’s a recording, 1:32.');
    expect(bible('notes', 'remove', '1').err).toContain('Delete the note and its recording, “recording, 1:32”?');
    bible('notes', 'remove', '1', '--yes');

    bible('plan', 'new', 'Mark', '--name', 'Mark');
    const [plan] = await listPlans();
    const quiz = { type: 'quiz' as const, questions: [{ text: 'Who wrote it?', options: ['Mark', 'Luke'], right: 'Mark' }, { text: 'Tell it in your own words.' }] };
    await applyChanges([{ rev: 2, gone: false, id: plan!.id, type: 'guide', guide: { id: plan!.id, guide: { days: [{ day: 1, after: [quiz] }] }, source: by, created_at: 1, at: 1 } }]);
    const day = bible('plan', 'show', '1').out;
    expect(day).toMatch(/· Quiz: 2 questions\n +1\. Who wrote it\? \(Mark \/ Luke\)\n +2\. Tell it in your own words\./);
    bible('plan', 'remove', '1', '--yes');
  });
  it('lists what agents changed, and undoes it', async () => {
    setHost(nodeHost(join(home, 'cli', 'study.db')));
    expect(bible('agents', 'changes').out).toContain('No agent has changed anything');
    const [{ id }] = JSON.parse(bible('notes', '--json').out) as [{ id: string }];
    const at = Date.now() + 1000;
    const edit = { id: 'edt_01HZZZZZZZZZZZZZZZZZZZZZZE', source: { kind: 'agent' as const, agent_id: 'a', display_name: 'Claude' }, created_at: at, upto: at, title: 'Added to “The vine carries the branch”', op: { do: 'note' as const, id, add: 'And the fruit.', set: {} }, was: { do: 'note' as const, set: { body_md: 'The vine carries the branch' } } };
    await applyChanges([{ rev: 1, type: 'edit', id: edit.id, gone: false, edit }]);
    expect(bible('notes', '1').out).toMatch(/And the fruit\.[^]*Claude changed this\./);
    expect(bible('agents', 'changes').out).toMatch(/1 +Added to “The vine carries the branch”\n +Claude/);
    expect(bible('agents', 'undo', '1', '--yes').out).toContain('Undone.');
    expect(bible('notes', '1').out).not.toContain('And the fruit');
    expect(bible('agents', 'undo', '1', '--yes').out).toContain('undone already');
  });
  it('doesn’t ask for a --yes that was given already', () => {
    // in a script, a question that only came up on the way there can’t be answered at all
    expect(() => yesAfterAll('Delete it anyway?')).toThrow(/^Nothing was changed\. .*in a terminal window/);
  });
  it('keeps the study where only you can read it', () => {
    expect(statSync(join(home, 'cli', 'study.db')).mode & 0o077).toBe(0);
  });
  it('says what’s wrong in a sentence', () => {
    const r = bible('notes', 'add', 'x', '--on', 'Hezekiah 3:1');
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/Hezekiah/);
    expect(r.err).not.toMatch(/\bat .*\.mjs/);
    expect(bible('nonsense').err).toContain('There’s no bible nonsense');
  });
  it('says so when there’s no such command, and which one you may have meant', () => {
    expect(bible('nopts').err).toBe('There’s no bible nopts. Did you mean bible notes? See what there is with bible help\n');
    // asking what it does is no different, and isn't answered with somebody else's list
    expect(bible('help', 'nopts')).toEqual({ out: '', err: 'There’s no bible nopts. Did you mean bible help notes? See what there is with bible help\n', code: 1 });
    expect(bible('help', 'nonsense').err).toBe('There’s no bible nonsense. See what there is with bible help\n');
    expect(bible('help', 'word').err).toContain('is one of the study tools, which aren’t on this computer yet');
    for (const args of [['help'], ['help', 'help'], ['--help'], ['help', '--all']]) expect(bible(...args).out, args.join(' ')).toContain('Study tools');
    for (const [typed, name] of [['pasage', 'passage'], ['higlights', 'highlights'], ['lsiten', 'listen'], ['hlep', 'help'], ['ope', 'open'], ['Genesis', null], ['zz', null], ['toString', null]] as const) expect(meant(typed), typed).toBe(name);
  });
  it('starts with something to try that works with nothing fetched, and “all” is the same everywhere', () => {
    expect(bible().out).toContain('Try bible John 3:16');
    const all = (JSON.parse(bible('packs', '--json').out) as Array<{ id: string }>).map((p) => p.id);
    expect(['BSB', ...OPTIONAL]).toEqual(all);
  });
  it('works signed out, and says how to sign in', () => {
    expect(bible('devices').err).toContain('bible login');
    expect(bible('login', 'passkey').err).toContain('It has email, google, apple, device and remove');
    for (const way of ['login email', 'login google', 'login device', 'login remove 1']) expect(bible('help', 'login').out).toContain(way);
  });
  it('opens the public package, which has the study tools in it', () => {
    // the package as people get it: the front door, this build in app/, and tools that say they were asked
    const pkg = join(home, 'package');
    for (const folder of ['bin', 'dist', 'app']) mkdirSync(join(pkg, folder), { recursive: true });
    for (const file of ['bible.js', 'route.js']) cpSync(join(here, '../bible-cli/bin', file), join(pkg, 'bin', file));
    for (const folder of ['dist', 'packs', 'times']) cpSync(join(here, folder), join(pkg, 'app', folder), { recursive: true });
    cpSync(join(here, '../bible-cli/package.json'), join(pkg, 'package.json'));
    writeFileSync(join(pkg, 'dist/cli.js'), 'console.log("tools:", process.argv.slice(2).join(" "));');
    const run = (...args: string[]) => {
      const r = spawnSync(process.execPath, [join(pkg, 'bin/bible.js'), ...args], { env, encoding: 'utf8' });
      return r.stdout + r.stderr;
    };
    expect(run('xref', 'John 3:16')).toBe('tools: xref John 3:16\n');
    expect(run('John 3:16')).toContain('For God so loved the world');
    expect(run('help', 'xref')).toContain('tools: xref --help');
    expect(run('nonsense')).toContain('There’s no bible nonsense');
    expect(run('--version').trim()).toBe((JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')) as { version: string }).version);
  });
  it('lists the study tools the front door knows, and has none of their names itself', () => {
    expect([...STUDY_TOOLS].sort()).toEqual([...TOOLS].sort());
    expect(Object.keys(HELP).filter((name) => TOOLS.has(name))).toEqual([]);
  });
  it('hands the study tools to the public command, with its answer and its exit code', () => {
    const pub = join(home, 'pub', 'lib', 'node_modules', '@divine-creative-ministries', 'bible-cli');
    mkdirSync(pub, { recursive: true });
    writeFileSync(join(pub, 'package.json'), JSON.stringify({ name: '@divine-creative-ministries/bible-cli', type: 'module', bin: { bible: 'cli.js' } }));
    writeFileSync(join(pub, 'cli.js'), 'console.log("public:", process.argv.slice(2).join("|")); process.exit(7);');
    expect(bible('word', 'G26').err).toContain('npm install -g @divine-creative-ministries/bible-cli');
    extra = { PATH: `${env.PATH}:${join(home, 'pub', 'lib')}` };
    expect(bible('word', 'G26', '--json')).toMatchObject({ out: 'public: word|G26|--json\n', code: 7 });
    // a passage on its own is still ours
    expect(bible('John 3:16').out).toContain('For God so loved');
    extra = {};
  });
  it('keeps what you’re praying for, the days you prayed, and how it was answered', () => {
    const list = () => JSON.parse(bible('prayers', '--json').out) as Array<{ body_md: string; type: string; prayed: string[]; answered_on: string | null; answer: string | null }>;
    expect(bible('prayers').out).toContain('No prayers yet.');
    expect(bible('prayers', 'add', 'Rain', 'for', 'the', 'wheat').out).toContain('Prayer saved.');
    bible('prayers', 'add', 'Rosa’s visa', '--on', 'Philippians 4:6', '--private');
    expect(list().map((n) => [n.body_md, n.type])).toEqual([['Rosa’s visa', 'prayer'], ['Rain for the wheat', 'prayer']]);

    expect(bible('prayers', 'prayed', '2', '--day', '2025-07-02').out).toContain('Prayed on July 2, 2025 for “Rain for the wheat”.');
    expect(bible('prayer', 'prayed', '2').out).toContain('Prayed today for “Rain for the wheat”.');
    expect(bible('prayers').out).toMatch(/Praying for\n1 +Rosa’s visa\n +Philippians 4:6 · hidden from agents\n2 +Rain for the wheat\n +Prayed 2 times since July 2, 2025/);
    expect(bible('prayers', 'prayed', '2', '--not').out).toContain('No longer marked as prayed today: “Rain for the wheat”.');
    expect(list()[1]!.prayed).toEqual(['2025-07-02']);
    // days there aren't, or that haven't come
    expect(bible('prayers', 'prayed', '2', '--day', '2025-02-30').err).toContain('--day is a date like');
    expect(bible('prayers', 'answered', '2', '--day', '2999-01-01').err).toContain('That day hasn’t come yet.');
    expect(bible('prayers', 'prayed').err).toContain('Which prayer? Give its number, from 1 to 2.');

    expect(bible('prayers', 'answered', '2', 'It came', 'on a Wednesday.', '--day', '2025-07-09').out).toContain('“Rain for the wheat” is marked as answered.');
    expect(list()[1]).toMatchObject({ answered_on: '2025-07-09', answer: 'It came on a Wednesday.' });
    expect(bible('prayers', '2').out).toMatch(/Rain for the wheat\n\nAnswered on July 9, 2025\nIt came on a Wednesday\.\nPrayed on July 2, 2025\n/);
    // putting the day right keeps what was said
    bible('prayers', 'answered', '2', '--day', '2025-07-10');
    expect(list()[1]).toMatchObject({ answered_on: '2025-07-10', answer: 'It came on a Wednesday.' });
    expect(bible('prayers', 'answered', '2', '--not').err).toContain('Still praying for “Rain for the wheat”? What you wrote about how it was answered goes.');
    expect(list()[1]!.answered_on).toBe('2025-07-10');
    expect(bible('prayers', 'answered', '2', '--not', '--yes').out).toContain('is back with what you’re praying for.');
    expect(list()[1]).toMatchObject({ answered_on: null, answer: null, prayed: ['2025-07-02'] });

    expect(bible('prayers', 'remove', '1', '--yes').out).toContain('Deleted “Rosa’s visa”.');
    bible('prayers', 'remove', '1', '--yes');
    expect(list()).toEqual([]);
  });

  describe('with --json', () => {
    it('shows the code for another device beside what a program reads, while it waits', async () => {
      let shown = false;
      const server = createServer((q, r) => {
        const is = q.url!.replace('/app/v1/', '');
        const said = is === 'link/start' ? { code: 'K7QF-2M9X', poll_token: 'p', verification_url: 'http://127.0.0.1/link', expires_in: 60, interval: 0.05 } : is === 'link/poll' ? { status: shown ? 'denied' : 'pending' } : { ways: [] };
        q.resume().on('end', () => r.writeHead(is === 'link/start' ? 201 : 200, { 'Content-Type': 'application/json' }).end(JSON.stringify(said)));
      });
      await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
      const p = spawn(process.execPath, [join(here, 'dist/bible.mjs'), 'login', 'device', '--json'], { env: { ...env, BIBLE_CLI_HOME: join(home, 'asks'), BIBLE_CLI_GATEWAY_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` } });
      const [out, err] = [[] as string[], [] as string[]];
      p.stdout.on('data', (d) => out.push(String(d)));
      p.stderr.on('data', (d) => (err.push(String(d)), (shown ||= err.join('').includes('K7QF-2M9X'))));
      const over = setTimeout(() => p.kill(), 8000);
      const code = await new Promise((ok) => p.on('close', ok));
      clearTimeout(over);
      server.close();
      expect([shown, code, out.join('')]).toEqual([true, 1, '']);
      expect(err.join('')).toContain('The other device said no');
    }, 12_000);
    const given = (...args: string[]) => {
      const r = bible(...args, '--json');
      expect([r.code, r.err]).toEqual([0, '']);
      expect(r.out).not.toMatch(/\x1b/);
      return JSON.parse(r.out) as Record<string, any>;
    };
    it('gives a program what was made, and what was said about it', () => {
      expect(given('notes', 'add', 'sample', '--on', 'John 15:4')).toMatchObject({ note: { id: expect.any(String), body_md: 'sample', anchors: [{ start: 43015004 }] }, said: 'Note saved.' });
      expect(given('notes')[0]).toMatchObject({ body_md: 'sample' });
      expect(given('prayers', 'add', 'For rain')).toMatchObject({ note: { type: 'prayer', body_md: 'For rain' } });
      expect(given('prayers', 'prayed', '1').prayer.prayed).toHaveLength(1);
      expect(given('questions', 'add', 'Why vines?')).toMatchObject({ question: { text: 'Why vines?', status: 'inbox' }, said: 'Kept with your questions.' });
      expect(given('highlight', 'John 3:16', 'promise')).toEqual({ ref: 'John 3:16', color: 'amber', meaning: 'Promise', said: 'John 3:16: Promise.' });
      expect(given('highlight', 'John 3:16', 'none')).toMatchObject({ ref: 'John 3:16', color: null });
      expect(given('notes', 'remove', '1', '--yes')).toMatchObject({ deleted: { kind: 'note', id: expect.any(String) } });
    });
    it('gives it a plan, and what there is to read', () => {
      const { plan } = given('plan', 'new', 'Jude');
      expect(plan).toMatchObject({ id: expect.any(String), name: 'Jude', read: 0, chapters: 1 });
      expect(given('plan', 'next')).toMatchObject({ plan: { id: plan.id }, readings: [{ ref: 'Jude', passages: [{ translation: 'BSB', verses: expect.arrayContaining([expect.objectContaining({ ref: 'Jude 1:3' })]) }] }] });
      expect(given('plan', 'done')).toMatchObject({ plan: { id: plan.id, read: 1 }, said: expect.stringContaining('That’s all of Jude.') });
      expect(given('open', 'John 3:16')).toMatchObject({ at: 'John 3:16', ref: 'John 3', passages: [{ verses: expect.any(Array) }] });
    });
    it('says nothing on the way out when it went wrong', () => {
      const r = bible('notes', 'add', '--json');
      expect([r.code, r.out]).toEqual([1, '']);
      expect(r.err).toContain('What do you want to remember?');
    });
  });
});
