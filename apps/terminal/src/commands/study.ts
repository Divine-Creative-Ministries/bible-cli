/** Your questions, notes, highlights and reports. */
import { folderCalled, isPlain, isYours, kindOf, kindsAmong, kindsShown, MAX_KIND_LABEL, NOTE_TYPES, sameName, type ColorLegendEntry, type KindChange, type Note, type NoteType, type SharedKind } from '@bible-cli/api-schema';
import { freeSpot, hueCalled, hueName, hueNames, type Hue } from '@bible-cli/open-light/hues';
import { passageName, passagesFor, quote } from '@bible-cli/scripture';
import {
  addFolder, addKind, allHighlights, answeredLine, answerQuestion, changeKind, colorLegend, createQuestion, dayOf, deleteFolder, deleteNote, deleteQuestion, deleteResearch, didToNote, getNote, getQuestion, kindsUsed, listFolders, listNotes, listQuestions, listResearch, marksOn, notesForReport, notesStartVisible, putAway, putBackNote, putInFolder, renameFolder, saveNote, setHighlight, spokenSeconds,
  isRealDay, onDay, prayedLine, prayersIn, setAnswered, setPrayed, type BoardQuestion, type FolderHere,
} from '@bible-cli/study';
import { TOO_LONG, tooLongToSend } from '@bible-cli/study/tooLong';
import { chapterUnits } from '@divine-creative-ministries/bible-core';
import { inkOf } from '../look/color.ts';
import { head, json, made, paint, paintWith, pair, para, rich, room, row, say } from '../look/print.ts';
import { reportLines } from '../look/report.ts';
import { markdown } from '../look/rich.ts';
import { fit } from '../look/width.ts';
import { account } from '../home.ts';
import { isShared, stopLinks } from '../links.ts';
import { catchUp, tell } from '../step.ts';
import { count, list as inWords, madeBy, plain, recording, since } from '../words.ts';
import { passage, passageFirst, pick, Problem, read } from './args.ts';
import { yes } from './prompt.ts';

/** Deleting reaches every device, so it says what it's about to delete, and how to get it back. `of` is what its link would be to. */
export async function remove(what: string, name: string, already: boolean | undefined, gone: () => Promise<unknown>, of: { kind: SharedKind; id: string }): Promise<void> {
  const it = fit(plain(name), 60);
  const shared = await isShared(of.kind, of.id, 1500);
  if (!(await yes(`Delete the ${what} “${it}”?${shared ? ' You’re sharing it by link, and the link stops working.' : ''}`, already))) return say('Nothing was changed.');
  await gone();
  made({ deleted: of });
  say(`Deleted “${it}”.`);
  say(`${paint('You can put it back for 30 days: ', 'dim')}${paint('bible deleted', 'ref')}`);
  await tell();
  const open = await stopLinks(4000);
  if (open) para(open);
}

const names = (anchors: Array<{ start: number; end: number }>) => anchors.map((a) => passageName(a.start, a.end));
const where = (on: string[] | undefined) => (on ?? []).map(passage);
const overlaps = (anchors: Array<{ start: number; end: number }>, at: { start: number; end: number }) => anchors.some((a) => a.start <= at.end && a.end >= at.start);

// ------------------------------------------------------------------ questions

function question(q: BoardQuestion, n: number): void {
  row(`${n}`, q.text, 4);
  const about = [...names(q.anchors), q.status !== 'researching' ? '' : q.researching_by && madeBy(q.researching_by) ? `${madeBy(q.researching_by)} is on it` : 'You’re on it', since(q.created_at)].filter(Boolean).join(' · ');
  say(`    ${paint(about, 'dim')}`);
}

export async function questions(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { on: { type: 'string', multiple: true }, all: { type: 'boolean' }, yes: { type: 'boolean', short: 'y' } });
  const [what, ...rest] = positionals;
  if (what === 'add') {
    const text = rest.join(' ').trim();
    if (!text) throw new Problem('What’s the question? bible questions add "What does abide mean?" --on "John 15:4"');
    made({ question: await getQuestion(await createQuestion({ text, anchors: where(values.on) })) });
    say('Kept with your questions.');
    await tell();
    return;
  }
  if (what !== 'answer' && what !== 'remove') await catchUp();
  const board = await listQuestions();
  const open = [...board.researching, ...board.inbox];
  const list = [...open, ...board.answered];
  if (what === 'answer' || what === 'remove') {
    const q = pick(list, rest[0], 'question');
    if (what === 'remove') return remove('question', q.text, values.yes, () => deleteQuestion(q.id), { kind: 'question', id: q.id });
    const body_md = rest.slice(1).join(' ').trim();
    if (!body_md) throw new Problem('Put your answer after the number: bible questions answer 1 "…"');
    await answerQuestion(q.id, { body_md, refs: q.anchors });
    made({ question: await getQuestion(q.id) });
    say(`Answered “${fit(plain(q.text), 60)}”.`);
    await tell();
    return;
  }
  if (what) {
    const q = pick(list, what, 'question');
    if (values.json) return json(q);
    say();
    para(q.text, { how: 'bold' });
    if (q.anchors.length) say(paint(names(q.anchors).join(', '), 'ref'));
    if (!q.answer) return say(), pair('Ask an agent', `bible ask --question ${what}`), pair('Answer it yourself', `bible questions answer ${what} "…"`), say();
    say();
    rich(markdown(q.answer.body_md, room()));
    say();
    if (q.answer.refs.length) row('Passages', names(q.answer.refs).join(', '), 12);
    if (q.answer.sources.length) row('From', q.answer.sources.join(', '), 12, 'dim');
    say(paint(`Answered by ${madeBy(q.answer.answered_by) ?? 'you'}, ${since(q.answer.answered_at)}`, 'dim'));
    return say();
  }
  if (values.json) return json(board);
  if (!list.length) {
    say('No questions yet. Keep one for later, or for an agent:');
    say();
    say(`  ${paint('bible questions add "What does abide mean?" --on "John 15:4"', 'ref')}`);
    return;
  }
  if (open.length) {
    head(`${count(open.length, 'question')} open`);
    open.forEach((q, i) => question(q, i + 1));
  }
  if (board.answered.length) {
    head('Answered');
    const show = values.all ? board.answered : board.answered.slice(0, 5);
    show.forEach((q, i) => question(q, open.length + i + 1));
    if (show.length < board.answered.length) say(paint(`    and ${board.answered.length - show.length} more, with --all`, 'dim'));
  }
  say();
  pair('Read one', 'bible questions 1');
}

// ------------------------------------------------------------------ notes

const yourFolders = (all: readonly FolderHere[]) => (all.length ? `Yours are ${inWords(all.map((f) => f.name))}.` : 'You have none yet.');

/** The folder with this name. A name that isn't there may be a slip, so a new one is only made when you say so. */
async function folderSaid(said: string, make?: boolean): Promise<{ id: string; name: string }> {
  const [all, name] = [await listFolders(), said.replace(/\s+/g, ' ').trim()];
  if (!name) throw new Problem(`Which folder? ${yourFolders(all)}`);
  const there = folderCalled(all, name);
  if (there) return there;
  if (!make) throw new Problem(`You have no folder called “${name}”. ${yourFolders(all)}${make === false ? ' To make it, add --new.' : ''}`);
  const id = await addFolder(name);
  return (await listFolders()).find((f) => f.id === id)!;
}

/** Your folders, and another name for one, or none at all. */
async function folders(what: string | undefined, said: string, set: { name?: string; yes?: boolean; json?: boolean }): Promise<void> {
  const all = await listFolders();
  if (what) {
    const f = folderCalled(all, said);
    if (!f) throw new Problem(`${said ? `You have no folder called “${said}”.` : 'Which one?'} ${yourFolders(all)}`);
    if (what === 'change') {
      const name = set.name?.trim();
      if (!name) throw new Problem(`What should it be called? bible notes folders change "${f.name}" --name "…"`);
      const other = folderCalled(all, name, f.id);
      if (other) throw new Problem(`You already have one called ${other.name}.`);
      await renameFolder(f.id, name);
      say(`It’s called ${folderCalled(await listFolders(), name)?.name ?? name} now.`);
    } else {
      const notes = f.notes ? (f.notes === 1 ? ' The note in it stays.' : ` The ${count(f.notes, 'note')} in it stay.`) : '';
      if (!(await yes(`Delete the folder “${f.name}”?${notes}`, set.yes))) return say('Nothing was changed.');
      await deleteFolder(f.id);
      say(`Deleted the folder “${f.name}”.${notes}`);
    }
    return tell().then(() => undefined);
  }
  if (set.json) return json(all);
  if (!all.length) return say(`No folders yet. Make one by putting a note in it: ${paint('bible notes move 1 Sermons --new', 'ref')}`);
  say();
  for (const f of all) say(`${f.name}${paint(`  ${count(f.notes, 'note')}`, 'dim')}`);
  say();
  pair('See what’s in one', `bible notes --folder "${all[0]!.name}"`);
  pair('Change one', `bible notes folders change "${all[0]!.name}" --name "…"`);
}

/** One of them, whole. `number` is where it is in your notes. */
function readOut(n: Note, seconds: number | undefined, number: string): void {
  say();
  if (n.title) say(paint(n.title, 'bold'));
  if (n.anchors.length) say(paint(names(n.anchors).join(', '), 'ref'));
  if (n.quote) para(`About: “${n.quote.replace(/\n/g, ' ')}”`, { how: 'dim' });
  if (n.title || n.anchors.length || n.quote) say();
  if (n.body_md) rich(markdown(n.body_md, room())), say();
  if (seconds !== undefined) para(`There’s a ${recording(seconds)}. Your phone and the desktop app can play it.`), say();
  if (n.type === 'prayer') {
    const today = dayOf(Date.now());
    const [answered, prayed] = [n.answered_on ? answeredLine(n.answered_on, today) : null, prayedLine(n.prayed, today)];
    if (answered) say(paint(answered, 'bold'));
    if (n.answer) rich(markdown(n.answer, room()));
    if (prayed) say(prayed);
    if (answered || prayed) say();
  }
  say(paint([madeBy(n.source) ? `Saved by ${madeBy(n.source)}` : 'Yours', n.folder ? `in ${n.folder.name}` : '', since(n.created_at), n.agent_visible ? '' : 'hidden from agents'].filter(Boolean).join(' · '), 'dim'));
  if (n.earlier) {
    const did = didToNote(n.earlier, n);
    say(), say(`${n.earlier.by || 'An agent'} ${did}.${did === 'laid this out' ? ' The words are yours.' : ''}`), pair('Put it back how it was', `bible notes back ${number}`);
  }
}

export async function notes(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { on: { type: 'string', multiple: true }, title: { type: 'string' }, type: { type: 'string' }, private: { type: 'boolean' }, folder: { type: 'string' }, new: { type: 'boolean' }, name: { type: 'string' }, all: { type: 'boolean' }, yes: { type: 'boolean', short: 'y' } });
  const [what, ...rest] = positionals;
  const [first] = rest;
  if (what === 'folders' && (!first || first === 'change' || first === 'remove')) return folders(first, rest.slice(1).join(' '), values);
  if (what === 'add') {
    const body_md = rest.join(' ').trim();
    if (!body_md) throw new Problem('What do you want to remember? bible notes add "…" --on "John 15:4"');
    const type = (values.type ?? 'journal') as NoteType;
    if (!NOTE_TYPES.includes(type)) throw new Problem(`--type is one of ${NOTE_TYPES.join(', ')}.`);
    const agent_visible = !(values.private ?? (type === 'prayer' && (await account.prayersHidden()))) && (values.private === false || (await notesStartVisible()));
    const anchors = where(values.on);
    const folder = values.folder === undefined ? undefined : await folderSaid(values.folder, !!values.new);
    made({ note: await getNote(await saveNote({ title: values.title ?? null, body_md, type, anchors, agent_visible, folder: folder?.id })) });
    say(`${type === 'prayer' ? 'Prayer' : 'Note'} saved${folder ? ` in ${folder.name}` : ''}.${agent_visible ? '' : ' Agents won’t see it.'}`);
    if (tooLongToSend({ title: values.title ?? null, body_md }) && (await account.syncOn())) para(TOO_LONG);
    await tell();
    return;
  }
  const numbered = /^\d+$/.test(first ?? '');
  const [moves, undoes] = [what === 'move' && numbered, what === 'back' && numbered];
  if (what !== 'remove' && !moves && !undoes) await catchUp();
  const [all, spoken] = await Promise.all([listNotes(), spokenSeconds()]);
  if (what === 'remove') {
    const n = pick(all, rest[0], 'note');
    return remove(spoken.has(n.id) ? 'note and its recording,' : 'note', (n.title ?? n.body_md) || recording(spoken.get(n.id)), values.yes, () => deleteNote(n.id), { kind: 'note', id: n.id });
  }
  if (moves) {
    const [n, to] = [pick(all, first, 'note'), rest.slice(1).join(' ')];
    const out = to.toLowerCase() === 'none';
    if (!to) throw new Problem(`Which folder? bible notes move ${first} "…", or none to take it out. ${yourFolders(await listFolders())}`);
    const folder = out ? null : await folderSaid(to, !!values.new);
    await putInFolder(n.id, folder?.id ?? null);
    made({ note: await getNote(n.id) });
    say(`“${fit(plain((n.title ?? n.body_md) || recording(spoken.get(n.id))), 60)}” is in ${folder ? folder.name : 'no folder'} now.`);
    await tell();
    return;
  }
  if (undoes) {
    const n = pick(all, first, 'note');
    if (!n.earlier) throw new Problem('No agent has changed that one, or you’ve changed it since.');
    await putBackNote(n.id);
    made({ note: await getNote(n.id) });
    say('It’s back how it was.');
    return tell().then(() => undefined);
  }
  if (what && /^\d+$/.test(what) && !rest.length) {
    const n = pick(all, what, 'note');
    if (values.json) return json(n);
    readOut(n, spoken.get(n.id), what);
    return;
  }
  const said = positionals.join(' ');
  const at = said ? passageFirst(positionals) : null;
  const folder = values.folder === undefined ? null : await folderSaid(values.folder);
  const mine = all.map((n, i) => ({ n, i })).filter(({ n }) => !folder || n.folder?.id === folder.id).filter(({ n }) => !said || (at && !at.rest.length ? overlaps(n.anchors, at.at) : `${n.title ?? ''} ${n.body_md}`.toLowerCase().includes(said.toLowerCase())));
  if (values.json) return json(mine.map(({ n }) => n));
  // A passage and then words is someone writing a note, not looking for one.
  if (!mine.length && at?.rest.length) return say(`Nothing was written. To write a note: ${paint(`bible notes add "…" --on "${names([at.at])[0]}"`, 'ref')}`);
  if (!mine.length && folder) return say(said ? `No notes for “${said}” in ${folder.name}.` : `Nothing in ${folder.name} yet. Put a note in it: ${paint(`bible notes move 1 "${folder.name}"`, 'ref')}`);
  if (!mine.length) return say(said ? `No notes for “${said}”.` : `No notes yet. Write one with ${paint('bible notes add "…" --on "John 15:4"', 'ref')}`);
  const show = values.all ? mine : mine.slice(0, 20);
  say();
  for (const { n, i } of show) {
    row(`${i + 1}`, fit(plain((n.title ?? n.body_md) || 'Not written down yet'), room() - 5), 5);
    say(`     ${paint([recording(spoken.get(n.id)), ...names(n.anchors).slice(0, 3), n.folder && !folder ? `in ${n.folder.name}` : '', n.research_id ? 'about a report' : '', madeBy(n.source) ?? '', since(n.created_at), n.agent_visible ? '' : 'hidden from agents'].filter(Boolean).join(' · '), 'dim')}`);
  }
  if (show.length < mine.length) say(paint(`     and ${mine.length - show.length} more, with --all`, 'dim'));
  say();
  pair('Read one', `bible notes ${show[0]!.i + 1}`);
}

// ------------------------------------------------------------------ prayers

/** The day you said, or today. */
function daySaid(said: string | undefined): string {
  const today = dayOf(Date.now());
  if (said === undefined) return today;
  if (!isRealDay(said)) throw new Problem(`--day is a date like ${today}.`);
  if (said > today) throw new Problem('That day hasn’t come yet.');
  return said;
}

/** What you're praying for, the days you prayed, and what was answered. A prayer is a note, so what notes can do to one still works. */
export async function prayers(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { on: { type: 'string', multiple: true }, title: { type: 'string' }, private: { type: 'boolean' }, day: { type: 'string' }, not: { type: 'boolean' }, all: { type: 'boolean' }, yes: { type: 'boolean', short: 'y' } });
  const [what, ...rest] = positionals;
  if (what === 'add') {
    if (!rest.join(' ').trim()) throw new Problem('What are you praying for? bible prayers add "…"');
    return notes([...args, '--type', 'prayer']);
  }
  const marks = what === 'prayed' || what === 'answered';
  if (what !== 'remove' && !marks) await catchUp();
  const [everything, spoken] = await Promise.all([listNotes(), spokenSeconds()]);
  const { open, answered } = prayersIn(everything);
  const all = [...open, ...answered];
  const called = (n: Note) => (n.title ?? n.body_md) || recording(spoken.get(n.id));
  if (what === 'remove') {
    const n = pick(all, rest[0], 'prayer');
    return remove(spoken.has(n.id) ? 'prayer and its recording,' : 'prayer', called(n), values.yes, () => deleteNote(n.id), { kind: 'note', id: n.id });
  }
  if (marks) {
    const n = pick(all, rest[0], 'prayer');
    const [day, name] = [daySaid(values.day), fit(plain(called(n)), 60)];
    const today = dayOf(Date.now());
    if (what === 'prayed') {
      await setPrayed(n.id, day, !values.not);
      say(values.not ? `No longer marked as prayed ${onDay(day, today)}: “${name}”.` : `Prayed ${onDay(day, today)} for “${name}”.`);
    } else if (values.not) {
      if (n.answer && !(await yes(`Still praying for “${name}”? What you wrote about how it was answered goes.`, values.yes))) return say('Nothing was changed.');
      await setAnswered(n.id, null);
      say(`“${name}” is back with what you’re praying for.`);
    } else {
      // a second one to put the day right keeps what was said
      const how = rest.slice(1).join(' ').trim() || (n.answer ?? null);
      await setAnswered(n.id, { on: values.day === undefined && n.answered_on ? n.answered_on : day, how });
      say(`“${name}” is marked as answered.`);
    }
    made({ prayer: await getNote(n.id) });
    await tell();
    return;
  }
  if (what !== undefined) {
    const n = pick(all, rest.length ? undefined : what, 'prayer');
    if (values.json) return json(n);
    return readOut(n, spoken.get(n.id), `${everything.indexOf(n) + 1}`);
  }
  if (values.json) return json(all);
  if (!all.length) return say(`No prayers yet. Write down what you’re praying for: ${paint('bible prayers add "…"', 'ref')}`);
  const today = dayOf(Date.now());
  const show = (n: Note, i: number) => {
    row(`${i + 1}`, fit(plain(called(n)), room() - 5), 5);
    const about = [...names(n.anchors).slice(0, 3), n.answered_on ? answeredLine(n.answered_on, today) : '', prayedLine(n.prayed, today) ?? '', madeBy(n.source) ?? '', n.agent_visible ? '' : 'hidden from agents'].filter(Boolean).join(' · ');
    if (about) say(`     ${paint(about, 'dim')}`);
  };
  if (open.length) head('Praying for'), open.forEach(show);
  if (answered.length) {
    head('Answered');
    const some = values.all ? answered : answered.slice(0, 5);
    some.forEach((n, i) => show(n, open.length + i));
    if (some.length < answered.length) say(paint(`     and ${answered.length - some.length} more, with --all`, 'dim'));
  }
  say();
  if (open.length) pair('You prayed for one', 'bible prayers prayed 1'), pair('It was answered', 'bible prayers answered 1 "…"');
  else pair('Read one', 'bible prayers 1');
}

// ------------------------------------------------------------------ highlights

/** The kind of highlight you mean: by its name, or by its color when no other has that one. */
function kindSaid(legend: readonly ColorLegendEntry[], said: string): ColorLegendEntry | undefined {
  const low = said.trim().toLowerCase();
  const colored = kindsShown(legend).filter((l) => hueName(l) === low);
  return sameName(legend, low) ?? legend.find((l) => l.key === low && (isYours(l.key) || isPlain(l))) ?? (colored.length === 1 ? colored[0] : undefined) ?? legend.find((l) => l.label.toLowerCase() === low);
}
function colorSaid(said: string): Hue {
  const hue = hueCalled(said);
  if (!hue) throw new Problem(`“${said}” isn’t a color here. Try ${hueNames.join(', ')}, any of them light, deep or dark, or a code like #2a9d8f.`);
  return hue;
}
const theNames = (legend: readonly ColorLegendEntry[]) => kindsShown(legend).map((l) => l.label).join(', ');
const swatch = (l: ColorLegendEntry) => paintWith('■', { fg: inkOf(l) });

/** The kinds of highlights you have, and another name or color for one. */
async function kinds(what: string, said: string, set: { name?: string; color?: string; away?: boolean; back?: boolean }, asJson?: boolean): Promise<void> {
  const [legend, used] = [await colorLegend(), await kindsUsed()];
  if (what === 'change') {
    const kind = kindSaid(legend, said);
    if (!kind) throw new Problem(`${said ? `You have no highlight called “${said}”.` : 'Which one?'} Yours are ${theNames(legend)}.`);
    const name = set.name?.replace(/\s+/g, ' ').trim();
    const other = name ? sameName(legend, name, kind.key) : undefined;
    if (other) throw new Problem(`You already have one called ${other.label}.`);
    if (set.away && kindsShown(legend).length < 2 && !kind.hidden) throw new Problem('That’s the only one you have left.');
    const next: KindChange = { ...(name ? { label: name } : {}), ...(set.color !== undefined ? colorSaid(set.color) : {}), ...(set.away || set.back ? { hidden: !!set.away } : {}) };
    if (!Object.keys(next).length) throw new Problem(`What should change? bible highlights change ${kind.label.toLowerCase()} --name "…", --color teal, --away or --back`);
    await changeKind(kind.key, next);
    const now = kindOf(await colorLegend(), kind.key);
    const n = used.get(kind.key) ?? 0;
    say(set.away ? `${now.label} is put away.${n ? ' What’s marked with it stays.' : ''}` : `${swatch(now)} ${now.label}, ${hueName(now)}.${n ? ` It’s on ${count(n, 'highlight')}.` : ''}`);
    await tell();
    return;
  }
  const away = putAway(legend, used);
  if (asJson) return json([...kindsShown(legend), ...away].map((l) => ({ key: l.key, name: l.label, color: hueName(l), on: used.get(l.key) ?? 0, away: l.hidden })));
  const line = (l: ColorLegendEntry) => say(`${swatch(l)} ${l.label}${paint(`  ${[hueName(l), used.get(l.key) ? `on ${used.get(l.key)}` : ''].filter(Boolean).join(' · ')}`, 'dim')}`);
  say();
  kindsShown(legend).forEach(line);
  if (away.length) say(), say(paint('Put away', 'bold')), away.forEach(line);
  say();
  pair('Make another', 'bible highlight "John 15:4" covenant --new --color teal');
  pair('Change one', 'bible highlights change covenant --name "…" --color blue');
}

export async function highlights(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { all: { type: 'boolean' }, new: { type: 'boolean' }, color: { type: 'string' }, name: { type: 'string' }, away: { type: 'boolean' }, back: { type: 'boolean' } });
  await catchUp();
  const [what, ...said] = positionals;
  if (what === 'names' || what === 'change') return kinds(what, said.join(' '), values, values.json);
  const legend = await colorLegend();
  const at = passageFirst(positionals);
  if (positionals.length && !at) throw new Problem(`“${positionals.join(' ')}” isn’t a passage.`);
  if (at?.rest.length) {
    const said = at.rest.join(' ');
    const off = ['none', 'off', 'remove'].includes(said.toLowerCase());
    let kind = off ? undefined : kindSaid(legend, said);
    if (!off && !kind && !values.new) throw new Problem(`You have no highlight called “${said}”. Yours are ${theNames(legend)}. To make it, add --new, and a color if you like: --color teal`);
    if (kind && values.color !== undefined) throw new Problem(`You already have ${kind.label}. To give it another color: bible highlights change ${kind.label.toLowerCase()} --color ${values.color}`);
    const { start, end } = at.at;
    if (chapterUnits([{ start, end, label: '' }]).length !== 1) throw new Problem('A highlight stays inside one chapter.');
    // whole verses that are really there, so a chapter can be marked by its name
    const { verseTexts } = await import('@bible-cli/scripture');
    const verses = (await verseTexts('BSB', start, end)).map((v) => v.verse_id);
    if (!off && !kind) {
      const hue = values.color === undefined ? freeSpot(kindsShown(legend)) : colorSaid(values.color);
      kind = { key: await addKind({ label: said, ...hue }), label: said.slice(0, MAX_KIND_LABEL), ...hue, hidden: false };
    }
    await setHighlight(verses, kind?.key ?? null);
    made({ ref: passageName(start, end), color: kind?.key ?? null, meaning: kind?.label ?? null });
    say(kind ? `${passageName(start, end)}: ${kind.label}.` : `${passageName(start, end)} isn’t highlighted now.`);
    await tell();
    return;
  }
  const all = (await allHighlights()).filter((h) => !at || (h.verse_start <= at.at.end && h.verse_end >= at.at.start));
  if (values.json) return json(all.map((h) => ({ ref: passageName(h.verse_start, h.verse_end), color: h.color_key, meaning: kindOf(legend, h.color_key).label, at: h.created_at })));
  if (!all.length) return say(`Nothing highlighted${at ? ' there' : ' yet'}. Mark something with ${paint('bible highlight "John 15:4" promise', 'ref')}`);
  const show = values.all ? all : all.slice(0, 15);
  for (const l of kindsAmong(legend, show.map((h) => h.color_key))) {
    const mine = show.filter((h) => h.color_key === l.key).sort((a, b) => a.verse_start - b.verse_start);
    say();
    say(`${swatch(l)} ${paint(l.label, 'bold')}`);
    for (const h of mine) row(passageName(h.verse_start, h.verse_end), await quote('BSB', h.verse_start, Math.min(h.verse_end, h.verse_start + 3)), 20);
  }
  if (show.length < all.length) say(), say(paint(`and ${all.length - show.length} more, with --all`, 'dim'));
  say();
}

// ------------------------------------------------------------------ reports

/** What you've marked in a report, and written or said about it. */
async function yours(id: string): Promise<void> {
  const [marks, notes, spoken, legend] = await Promise.all([marksOn(id), notesForReport(id), spokenSeconds(), colorLegend()]);
  if (marks.length) {
    head('What you marked');
    for (const l of kindsAmong(legend, marks.map((m) => m.color_key))) for (const m of marks) if (m.color_key === l.key) row(l.label, m.quote, 10);
    say();
  }
  if (!notes.length) return;
  head('Your notes on it');
  for (const n of notes) {
    if (n.quote) para(`“${n.quote.replace(/\n/g, ' ')}”`, { how: 'dim' });
    para([n.title, plain(n.body_md), spoken.has(n.id) ? `(${recording(spoken.get(n.id))})` : ''].filter(Boolean).join(' '));
    say();
  }
}

/** Everything agents have saved: reports laid out in parts, and plain research. */
export async function reports(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { all: { type: 'boolean' }, yes: { type: 'boolean', short: 'y' } });
  const [what, ...rest] = positionals;
  if (what !== 'remove') await catchUp();
  const all = await listResearch();
  if (what === 'remove') {
    const r = pick(all, rest[0], 'report');
    return remove('report', r.title, values.yes, () => deleteResearch(r.id), { kind: 'report', id: r.id });
  }
  if (what && /^\d+$/.test(what)) {
    const r = pick(all, what, 'report');
    if (values.json) return json(r);
    const wide = Math.min(room(), 84);
    say();
    para(r.title, { how: 'bold' });
    if (r.summary) para(r.summary, { how: 'dim' });
    say(paint(names(r.anchors).slice(0, 6).join(', '), 'ref'));
    say();
    rich(r.blocks ? reportLines(r.blocks, await passagesFor(r.blocks), wide) : markdown(r.body_md, wide));
    say();
    await yours(r.id);
    say(paint([`Saved by ${madeBy(r.source) ?? 'you'}`, since(r.created_at)].join(', '), 'dim'));
    if (r.conversation_url) say(paint(r.conversation_url, 'dim'));
    return;
  }
  const said = positionals.join(' ').toLowerCase();
  const mine = all.map((r, i) => ({ r, i })).filter(({ r }) => !said || `${r.title} ${r.summary ?? ''} ${r.body_md} ${names(r.anchors).join(' ')}`.toLowerCase().includes(said));
  if (values.json) return json(mine.map(({ r }) => r));
  if (!mine.length) return say(said ? `No reports about “${positionals.join(' ')}”.` : 'No reports yet. Ask an agent for one, in here with bible ask or in an app you’ve connected.');
  const show = values.all ? mine : mine.slice(0, 20);
  say();
  for (const { r, i } of show) {
    row(`${i + 1}`, r.title, 5);
    say(`     ${paint([...names(r.anchors).slice(0, 3), madeBy(r.source) ?? '', since(r.created_at)].filter(Boolean).join(' · '), 'dim')}`);
  }
  if (show.length < mine.length) say(paint(`     and ${mine.length - show.length} more, with --all`, 'dim'));
  say();
  pair('Read one', `bible reports ${show[0]!.i + 1}`);
}
