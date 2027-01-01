import { describe, expect, it } from 'vitest';
import { TURNS, type AppPage, type CanEdit, type CardPassage, type ChangeCard, type EchoesPage, type FindPage, type JourneyPage, type NamedPage, type PageKind, type PassageText, type PlaceFacts, type PlanDay, type TimePage, type TodayPlan } from '@bible-cli/api-schema';
import { noteWords } from '../src/html.ts';
import { colorOn, leanOf, notchPath, PAGE_OF, rayPath } from '@bible-cli/open-light/hues';
import { called, everyone, journeyById, mapOf, mapOfWay, type Place } from '@bible-cli/facts';
import { lineIn, slim, treeOf } from '@bible-cli/facts/family';
import { whenOf, whenWas } from '@bible-cli/facts/time';
import { arcsDrawing, echoAt } from '../src/echoes.ts';
import { treeDrawing, type Family } from '../src/family.ts';
import { stopHtml, viewOf } from '../src/journey.ts';
import { stepsHtml, thereHtml, timeDrawing, timeOpens } from '../src/time.ts';
import { mapHtml, opensAt, stopSeen } from '../src/map.ts';
import { ago, opensWith, pageHtml, panelHtml, pickedName, pickedSpan, playsOn, recolor, saving, sketchHtml, tabBar, toHear, versesIn, withWords, wordsOf, type BiblePage, type CardPage, type Panel, type TodayPage, type VersePage } from '../src/pages.ts';
import type { Look, NoteHere } from '../src/parts.ts';

const evil = '<img src=x onerror="alert(1)">';
const at = '2026-12-20T12:00:00Z';
const look: Look = { full: false, turn: true, save: true, ask: true, open: true, back: true, who: 'Claude', whole: true, all: true, menu: null, book: 43, tab: null, edit: null, just: null, opened: new Set(), written: new Map(), practice: null, map: null, view: null, family: null, kin: false, time: null, lit: null, stop: null, signed: false, hear: 'here', now: Date.parse('2026-12-27T12:00:00Z') };
const edit: CanEdit = { colors: [{ key: 'amber', label: 'Promise' }, { key: 'rose', label: 'Sin' }, { key: 'sage', label: 'Growth' }, { key: 'sky', label: 'Prayer' }, { key: 'lilac', label: 'Names of God' }], plans: true };
const passage = (text: string): PassageText => ({ ref: 'John 15:4', translation: 'BSB', verses: [{ id: 43015004, text }] });
const word = { strongs: 'G3306', lemma: evil, translit: evil, gloss: evil, total: 118, books: Array.from({ length: 66 }, (_, i) => (i === 42 ? 40 : 1)) };

const john = (more: Partial<BiblePage> = {}): BiblePage => ({
  kind: 'bible', book: 43, chapter: 15, translation: 'BSB', verses: [],
  parts: ['Jesus the True Vine', ['p', [1, 1, 'I am the true vine.'], [2, 1, 'He prunes it.']], 'A second heading', ['q1', [3, 1, 'You are clean']], ['q2', [3, 0, 'already.'], [4, 1, 'Remain in Me.']]],
  highlights: [], notes: [], ...more,
});
const close = (more: Partial<VersePage> = {}): VersePage => ({
  kind: 'verse', ref: 'John 15:4', start: 43015004, end: 43015004, translation: 'KJV', words: [{ verse: 43015004, surface: 'μείνατε', translit: 'meinate', gloss: 'remain', strongs: 'G3306', parsing: 'Verb' }],
  connections: [{ ref: '1 John 2:6', start: 62002006, end: 62002006, text: 'Walk as He walked.' }], versions: [passage('Remain in Me.'), { ...passage('Abide in me.'), translation: 'KJV' }], ...more,
});
/** John 15 as somebody reads it, as far as these pages have it. */
const sound = (by = 'Barry Hays') => ({ url: 'https://audio.example/15.mp3', by, at: [[3, 20.3], [4, 25.4]] as Array<[number, number]>, end: 40.6 });
const quote = (more: Partial<CardPassage> = {}): CardPassage => ({ ref: 'John 15:4', start: 43015004, end: 43015004, translation: 'BSB', url: 'https://biblecli.org/read/bsb/john/15/4', chapters: [{ book: 43, chapter: 15, parts: [['p', [4, 1, 'Remain in Me.']]], highlights: [], notes: [] }], ...more });
const card = (more: Partial<CardPage> = {}): CardPage => ({ kind: 'card', passages: [quote()], mark: [], open: null, close: null, ...more });
const days = (n: number): PlanDay[] => Array.from({ length: n }, (_, i) => ({ day: i + 1, read: [`John ${i + 1}`] }));
const plan = (more: object = {}) => ({ kind: 'plan' as const, plan: { id: 'p', name: 'Seven days', goes: 'One reading a day', by: 'Claude', days: 7, day: 2 as number | null, today: ['John 2'], read: 1, length: 7, about: null, schedule: days(7), parts: [{ name: '', from: 1, to: 7 }], every_day: [], ...more } });

const todays = (more: Partial<TodayPlan> = {}, page: object = {}): TodayPage => ({
  kind: 'today', more: 0, over: 0, one: false, at,
  plans: [{ ...plan().plan, reads: [{ ref: 'John 2', start: 43002000, end: 43002999, url: 'https://biblecli.org/read/bsb/john/2', sounds: [{ ...sound(), at: [] }] }], after: [], ...more }], ...page,
});

const changed = (more: Partial<ChangeCard> = {}): AppPage => ({
  kind: 'change',
  change: { id: 'edt_1', of: 'highlight', title: 'Highlighted John 15:4', by: 'Claude', at, state: 'done', undo: true, lines: [], passages: [quote({ chapters: [{ book: 43, chapter: 15, parts: [['p', [4, 1, 'Remain in Me.']]], highlights: [{ start: 43015004, end: 43015004, color: 'sage', meaning: 'Growth' }], notes: [] }] })], marks: [], color: null, plan: null, opens: 'read/bsb/john/15/4', ...more },
});

const kin = (name: string, ref: string, more = {}) => ({ id: `${name}@1`, name, line: null, ref, ...more });
const named = (more: Partial<NamedPage> = {}): NamedPage => ({
  kind: 'named', id: 'Barnabas@Act.4.36', name: 'Barnabas', line: 'Apostle', also: ['Joses'], about: null, translation: 'BSB', total: 33, books: word.books.map((_, i) => (i === 43 ? 28 : i === 47 ? 5 : 0)),
  facts: { what: 'person', tribe: 'Levi', note: null, family: [{ title: 'Cousin', who: [kin('Mark', 'Colossians 4:10')] }] },
  uses: { book: 44, more: false, verses: [{ ref: 'Acts 4:36', start: 44004036, text: 'Joseph, whom the apostles called Barnabas', forms: ['Barnabas'] }] }, others: [], source: 'Names: Tyndale House.', ...more,
});
const place = (more: Partial<PlaceFacts> = {}): PlaceFacts => ({ what: 'place', sure: 3, how: 'We know where it was.', today: null, way: null, same: null, spots: [], ...more });

const time = (more: Partial<TimePage> = {}): TimePage => {
  const { seen: _, ...years } = whenOf(23, 7)!;
  return { kind: 'time', of: 'Isaiah 7', years, about: null, chapter: 23007, why: null, source: 'Read in a study note.', ...more };
};
const heard = (ref: string, start: number, words: EchoesPage['verses'][number]['heard'][number]['words'] = [{ s: 'My God', both: true }, { s: ', why?' }]) => ({ ref, start, end: start, words });
const echoes = (more: Partial<EchoesPage> = {}): EchoesPage => ({
  kind: 'echoes', ref: 'Psalm 22', book: 19, chapter: 22, translation: 'BSB', lit: 1, source: 'Two sources agree.',
  verses: [{ ref: 'Psalm 22:1', start: 19022001, text: 'My God, my God', heard: [heard('Mark 15:34', 41015034)] }, { ref: 'Psalm 22:18', start: 19022018, text: 'They divide my garments', heard: [heard('John 19:24', 43019024), heard('Luke 23:34', 42023034)] }], ...more,
});
const journey = (more: Partial<JourneyPage> = {}): JourneyPage => ({
  kind: 'journey', id: 'paul-2', name: 'Paul’s second journey', ref: 'Acts 15:36–18:22', when: 'About AD 49–52', translation: 'BSB', at: 6, here: { ref: 'Acts 16', stops: [1, 2, 3, 4, 5, 6] }, more: null, also: [], source: 'A scholar drew the line.',
  who: [{ id: 'Paul@Act.7.58', name: 'Paul', line: null, ref: 'Acts 7:58' }],
  stops: journeyById('paul-2')!.stops.map((s, i) => ({ name: `Stop ${i + 1}`, which: s.place, ref: `Acts ${Math.floor(s.verse / 1000) % 1000}:${s.verse % 1000}`, start: s.verse, text: `They came to ${i + 1}` })), ...more,
});
const find = (more: Partial<FindPage> = {}): FindPage => ({
  kind: 'find', id: 'pilate-stone', name: 'The Pilate Stone', what: 'Pilate’s own name, cut in stone', when: 'AD 26–36', about: 'A block from a building Pilate put up.', means: 'The Gospels say he judged Jesus.', doubt: null, found: 'Caesarea, in 1961', now: 'The Israel Museum, Jerusalem', translation: 'BSB',
  photo: { src: 'https://connect.example/finds/pilate-stone.webp', shows: 'A worn block with four lines of Latin', wide: 1100, high: 1320, by: 'BRBurton, public domain', page: 'https://commons.wikimedia.org/wiki/File:Pilate.jpg', license: null },
  verses: [passage('Pilate went out to them'), { ...passage('Pontius Pilate was governor'), ref: 'Luke 3:1' }],
  who: [{ id: 'Pilate@Mat.27.2', name: 'Pilate', line: null, ref: 'Matthew 27:2' }], also: [], wiki: null, article: null, source: 'The words are ours.', ...more,
});
/** A photo of ours, whole: nothing of anybody's has got out of its place in it. */
const PHOTO = /<img src="[^"<>]*" alt="[^"<>]*" width="\d+" height="\d+" decoding="async">/g;
/** Every kind of page, with somebody's markup wherever words can go. */
const every: Record<PageKind | 'kept' | 'beside' | 'quiz' | 'learn' | 'closed' | 'missing', AppPage> = {
  bible: john({ translation: evil, parts: [evil, ['p', [1, 1, evil]]], highlights: [{ start: 43015001, end: 43015001, color: evil as never, meaning: evil }], notes: [{ id: evil, title: evil, start: 43015001, end: 43015001, by: evil }], sound: sound(evil), foot: { id: evil, name: evil, day: 2, days: 7, ref: evil, next: evil, after: [evil], read: true } }),
  verse: close({ ref: evil, words: [{ verse: 1, surface: evil, translit: evil, gloss: evil, strongs: evil, parsing: evil }], connections: [{ ref: evil, start: 62002006, end: 62002006, text: evil, why: evil }], versions: [passage(evil)] }),
  card: card({ mark: [evil, 'onerror'], open: 'cross_references', close: close({ ref: evil, chosen: true, connections: [{ ref: evil, start: 62002006, end: 62002006, text: evil, why: evil }] }), passages: [quote({ ref: evil, translation: evil, url: evil, chapters: [{ book: 43, chapter: 15, parts: [['p', [4, 1, evil]]], highlights: [], notes: [{ id: evil, title: evil, start: 43015004, end: 43015004, by: evil }], sound: { ...sound(evil), url: evil } }] })] }),
  word: { kind: 'word', word, uses: { book: 43, more: true, verses: [{ ref: evil, start: 43015004, text: evil, forms: [evil], here: true }] }, means: { ref: evil, says: [[evil, evil], [evil]], credit: evil } },
  change: changed({ id: evil, title: evil, by: evil, lines: [evil, `> ${evil}`], passages: [quote({ ref: evil, translation: evil }), quote({ ref: evil })], marks: [{ text: evil, color: evil as never, meaning: evil }, { text: evil, color: null, meaning: null }], color: { key: evil as never, name: evil }, plan: { ...plan().plan, today: [evil] }, of: 'note', opens: evil }),
  highlights: { kind: 'highlights', count: 1, highlights: [{ start: 1, end: 1, color: 'rose', meaning: evil, ref: evil, text: evil }] },
  notes: { kind: 'notes', more: true, notes: [{ id: evil, title: evil, excerpt: evil, type: evil as never, refs: [evil], folder: evil, by: evil, created_at: evil }] },
  prayers: { kind: 'prayers', more: true, open: [{ id: evil, title: evil, excerpt: evil, type: 'prayer', refs: [evil], by: evil, created_at: evil, prayer: { times: 2, first: evil, answered_on: null, answer: null } }], answered: [{ id: evil, title: null, excerpt: evil, type: 'prayer', refs: [], by: null, created_at: at, prayer: { times: 1, first: evil, answered_on: evil, answer: evil } }] },
  note: { kind: 'note', note: { id: evil, title: evil, excerpt: evil, type: 'journal', refs: [evil], folder: evil, by: evil, created_at: at, body_md: `${evil}\n\n> ${evil}\n\n- [ ] ${evil}\n\nOBSERVED: ${evil}`, cut: true } },
  research: { kind: 'research', more: false, research: [{ id: evil, title: evil, excerpt: evil, refs: [evil], by: evil, created_at: at }] },
  report: { kind: 'report', id: evil, by: evil, passages: {}, report: { title: evil, summary: evil, anchors: [], refs: [evil], tags: [], sources: [evil], blocks: [{ type: 'text', text: `OBSERVED: ${evil}` }] } },
  questions: { kind: 'questions', questions: [{ id: evil, text: evil, status: 'inbox', refs: [evil], by: evil, created_at: at }] },
  question: { kind: 'question', passage: passage(evil), question: { id: evil, text: evil, status: 'answered', refs: [evil], by: evil, created_at: at, answer: { body_md: evil, refs: [evil], sources: [evil], by: evil } } },
  plans: { kind: 'plans', plans: [{ ...plan().plan, id: evil, name: evil, today: [evil], by: evil }] },
  plan: plan({ name: evil, goes: evil, by: evil, about: evil, every_day: [evil], schedule: [{ day: 2, read: [evil], title: evil, note: evil, after: [evil] }], parts: [{ name: evil, from: 1, to: 1 }, { name: evil, from: 2, to: 2 }] }),
  beside: { kind: 'beside', title: evil, translation: evil, passages: [{ ref: evil, start: 1, end: 1 }, { ref: evil, start: 2, end: 2 }], parts: [{ title: evil, at: [quote({ ref: evil, translation: evil, url: evil, chapters: [{ book: 43, chapter: 15, parts: [evil, ['p', [4, 1, `one two ${evil}`]]], highlights: [], notes: [] }] }), quote({ ref: evil, chapters: [{ book: 43, chapter: 15, parts: [['p', [4, 1, `one two ${evil}`]]], highlights: [], notes: [] }] })] }, { title: null, at: [quote({ ref: evil }), null] }] },
  today: todays({ id: evil, name: evil, title: evil, note: evil, after: [evil], reads: [{ ref: evil, start: 1, end: 1, url: evil, sounds: [sound(evil)] }] }, { more: 2 }),
  everywhere: { kind: 'everywhere', words: evil, translation: evil, forms: [evil, 'onerror'], total: 3, books: word.books, uses: { book: 43, more: true, verses: [{ ref: evil, start: 43015004, text: evil, forms: ['onerror', evil] }] } },
  named: named({ id: evil, name: evil, line: evil, also: [evil], about: { from: evil, article: evil, short: evil, long: evil }, translation: evil, source: evil, others: [{ id: evil, name: evil, line: evil, ref: evil }, { id: evil, name: 'x', line: null, ref: evil }], facts: { what: 'person', tribe: evil, note: evil, family: [{ title: evil, who: [{ id: evil, name: evil, line: evil, ref: evil, maybe: true }] }] } }),
  time: time({ of: evil, about: evil, why: evil, source: evil, years: { ...time().years, more: evil } }),
  journey: journey({ id: evil, name: evil, ref: evil, when: evil, translation: evil, at: 0, here: { ref: evil, stops: [0] }, more: evil, source: evil, also: [{ id: evil, name: evil }], who: [{ id: evil, name: evil, line: evil, ref: evil }], stops: [{ name: evil, which: evil, stands: evil, ref: evil, start: 44016001, text: evil }] }),
  find: find({ id: evil, name: evil, what: evil, when: evil, about: evil, means: evil, doubt: evil, found: evil, now: evil, translation: evil, photo: { src: evil, shows: evil, wide: 4, high: 3, by: evil, page: evil, license: evil }, verses: [{ ...passage(evil), ref: evil, translation: evil }], who: [{ id: evil, name: evil, line: evil, ref: evil }], also: [{ id: evil, name: evil }], wiki: evil, article: evil, source: evil }),
  echoes: echoes({ ref: evil, translation: evil, source: evil, verses: [{ ref: evil, start: 19022001, text: evil, heard: [heard(evil, 41015034, [{ s: evil, both: true }, { s: evil }]), heard(evil, 41015035)] }] }),
  kept: { kind: 'kept', things: [{ of: 'note', id: evil, title: evil, type: evil as never, text: `${evil}\n\n- ${evil}`, more: true, refs: [evil], by: evil, created_at: evil }, { of: 'highlight', passage: quote({ ref: evil, translation: evil }), color: evil as never, meaning: evil, updated_at: evil }] },
  quiz: { kind: 'quiz', title: evil, questions: [{ text: evil, options: [evil, `${evil}2`], right: evil, explain: evil, at: { ref: evil, start: 1, end: 1 } }, { text: `${evil}3`, explain: evil }], passages: { [evil]: passage(evil) } },
  learn: { kind: 'learn', passage: quote({ ref: evil, translation: evil, chapters: [{ book: 43, chapter: 15, parts: [['p', [4, 1, evil]]], highlights: [], notes: [], sound: sound(evil) }] }) },
  closed: { kind: 'closed', of: 'notes' },
  missing: { kind: 'missing', of: 'plan' },
};
/** The words somebody sees, without their markup. */
const text = (html: string) => html.replace(/<[^>]*>/g, '');
const panel = (more: Partial<Panel> = {}): Panel => ({ name: 'John 15:4', at: 'start', close: false, word: null, notes: [], save: true, saving: false, colors: [], on: [null], said: '', ...more });

describe('a page of the app as HTML', () => {
  it('has something to draw for every kind there is', () => {
    expect(Object.keys(every).sort()).toEqual([...TURNS, 'beside', 'kept', 'quiz', 'learn', 'closed', 'missing'].sort());
    for (const page of Object.values(every)) for (const o of [look, { ...look, full: true }, { ...look, turn: false, ask: false, open: false, back: false, all: false }]) expect(pageHtml(page, o)).toContain(`class="pg p-${page.kind}"`);
  });

  it('never lets anybody’s words become markup', () => {
    const html = [
      ...Object.values(every).flatMap((page) => [pageHtml(page, { ...look, who: evil }), pageHtml(page, { ...look, menu: 'places', hear: 'app' }), tabBar(page)]),
      pageHtml(every.verse, look, { tool: 'refs' }), pageHtml(every.verse, look, { tool: 'versions' }), pageHtml(every.verse, look, { word: { at: 0, facts: word } }), pageHtml({ ...(every.card as CardPage), passages: [...(every.card as CardPage).passages, quote({ ref: evil })] }, { ...look, who: evil }),
      panelHtml(panel({ name: evil, said: evil, notes: [{ id: evil, title: evil }] }), { ...look, who: evil }), panelHtml(panel({ colors: [{ key: evil as never, label: evil }], on: [evil as never] }), look), pageHtml(every.change, { ...look, just: { says: evil, id: evil } }), pageHtml(every.bible, { ...look, opened: new Set(['/1']), written: new Map([[evil, (every.note as Extract<AppPage, { kind: 'note' }>).note]]) }), pageHtml(every.plan, { ...look, edit, just: { says: evil, id: evil } }), pageHtml(every.today, { ...look, edit, just: { says: evil, id: evil, plan: evil } }), pageHtml(john({ foot: { ...(every.bible as BiblePage).foot!, read: undefined } }), { ...look, edit, just: { says: evil } }), sketchHtml('change', { add: evil }), panelHtml(panel({ name: evil, at: 'write' }), { ...look, who: evil }), panelHtml(panel({ at: 'refs', close: every.verse as VersePage }), look),
      sketchHtml('note', { title: evil, text: evil, refs: [evil] }), sketchHtml('answer', { answer: evil }), sketchHtml('named', { name: evil }), sketchHtml('journey', { ref: evil }), sketchHtml('find', { name: evil }), sketchHtml('find', { ref: evil }), sketchHtml('plan', { name: evil, about: evil, days: [{ read: evil, title: evil }] }), sketchHtml('page', { ref: evil }), sketchHtml('card', { refs: [evil] }), sketchHtml('card', { strongs: evil }), sketchHtml('everywhere', { words: evil }), sketchHtml('time', { name: evil }), sketchHtml('time', { ref: evil }), sketchHtml('time', { year: evil }), sketchHtml('echoes', { ref: evil }),
      arcsDrawing(every.echoes as EchoesPage, 0, 320), timeDrawing(every.time as TimePage, timeOpens(every.time as TimePage), 320), treeDrawing({ line: [], tree: { me: { id: evil, name: evil, sex: 'm', verses: [1] }, up: [{ main: { p: { id: evil, name: evil, sex: 'm', verses: [1] }, verse: 1, kin: 'father', maybe: true }, beside: null }], homes: [], siblings: [] } }, 320, true, look).html,
    ].join('');
    expect(html.match(PHOTO)).toHaveLength(2);
    expect(html.replace(PHOTO, '')).not.toMatch(/<img/i);
    // and an attribute can't be broken out of either
    expect(html).not.toMatch(/ onerror="/);
    expect(html).toContain('&#60;img');
  });

  it('offers nothing a chat can’t do', () => {
    const plain = { ...look, turn: false, ask: false, open: false, back: false };
    for (const page of Object.values(every)) expect(pageHtml(page, plain)).not.toContain('data-turn');
    expect(panelHtml(panel({ save: false }), plain).match(/data-do="[^"]*"/g)).toEqual(['data-do="clear"', 'data-do="copy"']);
  });
});

describe('a chapter', () => {
  it('shows only the verses that were asked for, with a heading when its first verse is one of them', () => {
    const html = pageHtml(john({ verses: [3, 4] }), { ...look, whole: false });
    expect(html).toContain('15:3–4');
    expect(html).toContain('A second heading');
    expect(text(html)).not.toMatch(/true vine|prunes|Jesus the True Vine/i);
    expect(pageHtml(john({ verses: [4] }), { ...look, whole: false })).not.toContain('A second heading');
    expect(text(pageHtml(john({ verses: [3, 4] }), look))).toContain('I am the true vine.');
  });

  it('gives a highlight its shape and says its meaning, and puts one mark at the end of a note', () => {
    const page = john({ highlights: [{ start: 43015003, end: 43015003, color: 'rose', meaning: 'Command' }], notes: [{ id: 'n', title: 'x', start: 43015002, end: 43015003, by: null }] });
    const html = pageHtml(page, look);
    expect(html).toContain('aria-label="Verse 3, highlighted Command"');
    expect(html.match(/data-hl="rose"/g)).toHaveLength(2);
    expect(html.match(/class="nt"/g)).toHaveLength(1);
    // after the verse's last word, and outside its color
    expect(html).toMatch(/already\.<\/span>\u00a0<button type="button" class="nt" aria-expanded="false" aria-label="Open a note" data-do="note:\/3">/);
    // nothing to press where nothing can be fetched
    expect(pageHtml(page, { ...look, turn: false })).toMatch(/<span class="nt" role="img" aria-label="a note">/);
  });

  it('leaves room between two stanzas, and none before the first one shown', () => {
    const parts: BiblePage['parts'] = [['p', [1, 1, 'A Psalm.']], ['q1', [1, 0, 'One.']], ['q2', [2, 1, 'Two.']], ['b'], ['q1', [3, 1, 'Three.']], ['q2', [3, 0, 'Four.']]];
    const lines = (html: string) => [...html.matchAll(/<p class="((?:p|q[12])[^"]*)">/g)].map((m) => m[1]);
    expect(lines(pageHtml(john({ parts }), look))).toEqual(['p', 'q1', 'q2', 'q1 st', 'q2']);
    expect(lines(pageHtml(john({ parts, verses: [3] }), { ...look, whole: false }))).toEqual(['q1', 'q2']);
  });

  it('says over a passage that some early manuscripts don’t have it, before its heading', () => {
    const mark = john({ book: 41, chapter: 16, parts: [['p', [8, 1, 'They fled.']], 'Jesus Appears to Mary Magdalene', ['p', [9, 1, 'Early on the first day.'], [10, 1, 'She went.']]] });
    expect(pageHtml(mark, look)).toMatch(/They<\/span> fled\..*<p class="doubted">Some early manuscripts end the Gospel of Mark after verse 8\.<\/p><h2>Jesus Appears to Mary Magdalene<\/h2><p class="p">.*Early/s);
    // and on a chapter that it goes on in, but nowhere else
    expect(pageHtml(john({ chapter: 8 }), look)).toContain('Some early manuscripts do not include John 7:53 through John 8:11.');
    expect(pageHtml(john(), look)).not.toContain('class="doubted"');
  });

  it('opens a note right under its verse, and the paragraph goes on after it', () => {
    const mine = { id: 'n1', title: 'Fruit', start: 43015002, end: 43015002, by: null };
    const theirs = { id: 'n2', title: 'Pruned', start: 43015002, end: 43015002, by: 'Claude' };
    const words = { id: 'n1', title: 'Fruit', excerpt: '', type: 'journal' as const, refs: [], by: null, created_at: at, body_md: 'He **prunes**.', cut: false };
    const parts: BiblePage['parts'] = [['p', [1, 1, 'First.'], [2, 1, 'Second.'], [3, 1, 'Third.']]];
    const page = john({ parts, notes: [theirs, mine] });
    // yours come first, however they arrive
    expect(pageHtml(page, look)).toContain('aria-label="Open 2 notes"');
    const html = pageHtml(page, { ...look, opened: new Set(['/2']), written: new Map<string, NoteHere>([['n1', words], ['n2', 'wait']]) });
    const [before, after] = html.split('<section class="hn"');
    expect(before).toMatch(/Second\.(?!.*Third)/s);
    expect(after).toMatch(/Your note.*<h3>Fruit<\/h3>.*<strong>prunes<\/strong>.*From Claude.*One moment.*<\/section><p class="p">.*Third\./s);
    // a long one says how it starts, and the rest is a page of its own
    const long = pageHtml(page, { ...look, opened: new Set(['/2']), written: new Map<string, NoteHere>([['n1', { ...words, body_md: 'word '.repeat(300) }], ['n2', null]]) });
    expect(long).toContain('Read it all');
    expect(long).toContain('Try again');
    expect(html).not.toContain('Read it all');
  });

  it('keeps a verse’s number beside its first word, without breaking what’s marked', () => {
    const parts = (text: string): BiblePage['parts'] => [['p', [5, 1, text]]];
    expect(pageHtml(john({ parts: parts('Pray without ceasing.') }), look)).toMatch(/<span class="nb"><button[^>]*>5<\/button>Pray<\/span> without/);
    const quoted = (mark: string[]) => pageHtml({ kind: 'card', mark, open: null, close: null, passages: [quote({ chapters: [{ book: 52, chapter: 5, parts: parts('Pray without ceasing.'), highlights: [], notes: [] }] })] }, look);
    expect(quoted(['pray'])).toContain('</button><mark>Pray</mark></span> without');
    expect(quoted(['pray without'])).toContain('</button><mark>Pray without</mark> ceasing.');
  });

  it('has no chapter before the first or after the last', () => {
    const near = (book: number, chapter: number) => [...pageHtml(john({ book, chapter }), look).matchAll(/ref&#34;:&#34;([^&]*)&#34;/g)].map((m) => m[1]);
    expect(near(43, 1)).toEqual(['John 2']);
    expect(near(43, 21)).toEqual(['John 20']);
    expect(near(65, 1)).toEqual([]);
  });

  it('names what’s picked the way it’s written', () => {
    expect(pickedName(43, 15, [4])).toBe('John 15:4');
    expect(pickedName(19, 23, [1, 2, 3, 6])).toBe('Psalm 23:1–3, 6');
    expect(pickedSpan(john({ verses: [2, 3, 4] }))).toBe('John 15:2–4');
    expect(versesIn(john().parts)).toEqual([1, 2, 3, 4]);
    // a verse of poetry is in more than one line
    expect(wordsOf(john().parts, new Set([3]))).toBe('You are clean already.');
  });
});

describe('a verse up close', () => {
  it('starts from the translation they read', () => {
    const html = pageHtml(close(), look, { tool: 'versions' });
    expect(html.indexOf('Abide in me.')).toBeLessThan(html.indexOf('Remain in Me.'));
    expect(html.match(/reading now/g)).toHaveLength(1);
  });

  it('reads Hebrew from the right', () => {
    const word = close().words[0]!;
    expect(pageHtml(close({ start: 1001001, words: [{ ...word, strongs: 'H1254', surface: 'בָּרָא' }] }), look)).toMatch(/class="chips" dir="rtl"/);
    expect(pageHtml(close(), look)).toMatch(/class="chips">/);
  });

  it('keeps to a few words in a chat, and says how many there are', () => {
    const many = close({ words: Array.from({ length: 30 }, () => close().words[0]!) });
    expect(pageHtml(many, { ...look, all: false }).match(/class="chip"/g)).toHaveLength(8);
    expect(pageHtml(many, { ...look, all: false })).toContain('All 30 words');
    expect(pageHtml(many, { ...look, all: false, full: true }).match(/class="chip"/g)).toHaveLength(30);
  });
});

describe('a card in an answer', () => {
  const does = (html: string) => [...html.matchAll(/data-do="([^"]*)"/g)].map((m) => m[1]);
  const first = { ...look, back: false, all: false };

  it('is the verse, its name, and ways to look closer', () => {
    const html = pageHtml(card(), first);
    expect(html).toMatch(/John 15:4 <span class="ref">BSB<\/span>/);
    expect(text(html)).toContain('Remain in Me.');
    expect(does(html)).toEqual(['open', 'chapter', 'look:words', 'look:refs', 'look:versions']);
    expect(html).not.toContain('class="close');
    // on the whole screen the way back and into the app are over the page
    expect(pageHtml(card(), { ...look, full: true }).match(/data-do="(open|back)"/g)).toHaveLength(2);
    expect(does(pageHtml(card(), { ...first, turn: false, open: false }))).toEqual([]);
  });

  it('opens a tool under the verse, and leaves out the translation that’s quoted already', () => {
    const versions = pageHtml(card(), first, { tool: 'versions', close: close() });
    expect(versions).toContain('Abide in me.');
    expect(text(versions).match(/Remain in Me\./g)).toHaveLength(1);
    expect(versions).toMatch(/aria-expanded="true" data-do="look:versions"/);
    expect(pageHtml(card(), first, { tool: 'refs', close: 'wait' })).toContain('One moment…');
    expect(pageHtml(card(), first, { tool: 'refs', close: false })).toMatch(/didn’t open[\s\S]*data-do="look:refs"/);
  });

  it('starts with what the agent opened, and brings several passages’ tools out one at a time', () => {
    const two = card({ passages: [quote(), quote({ ref: 'Psalm 80:8' })] });
    expect(opensWith(two)).toMatchObject({ at: -1, tool: null });
    expect(opensWith(card({ open: 'interlinear', close: close() }))).toMatchObject({ at: 0, tool: 'words' });
    expect(does(pageHtml(two, first))).toEqual(['passage:0', 'passage:1']);
    expect(does(pageHtml(two, first, { at: 1 }))).toEqual(['passage:0', 'passage:1', 'chapter', 'look:words', 'look:refs', 'look:versions', 'open']);
    expect(pageHtml(two, first).match(/data-spot="[^"]*"/g)).toEqual(['data-spot="0.0"', 'data-spot="1.0"']);
  });

  it('draws a thread to every place a verse leads, and says who chose them', () => {
    const connections = Array.from({ length: 9 }, (_, i) => ({ ref: `Psalm ${i + 1}`, start: 19001001 + i * 1000, end: 19001006 + i * 1000, text: 'x' }));
    const strongest = pageHtml(card(), first, { tool: 'refs', close: close({ connections }) });
    expect(strongest.match(/class="thread"/g)).toHaveLength(9);
    expect(strongest.match(/<li data-stop/g)).toHaveLength(4);
    expect(strongest).toContain('All 9 of them');
    expect(strongest).toContain('OpenBible.info');
    const chosen = pageHtml(card(), first, { tool: 'refs', close: close({ chosen: true, connections: [{ ...connections[0]!, why: 'the same tree' }] }) });
    expect(chosen).toContain('the same tree');
    expect(chosen).toContain('Chosen by Claude');
    expect(chosen).not.toContain('OpenBible.info');
    // from an answer it leads to another card, and on the whole screen to the reader
    expect(chosen).toContain('&#34;page&#34;:&#34;card&#34;');
    expect(pageHtml(close({ connections }), { ...look, full: true }, { tool: 'refs' })).not.toContain('&#34;card&#34;');
  });

  it('underlines what the agent points at, across lines of poetry too', () => {
    const poem = quote({ chapters: [{ book: 23, chapter: 53, parts: [['q1', [5, 1, 'the punishment that brought']], ['q2', [5, 0, 'us peace was on Him,']]], highlights: [], notes: [] }] });
    const html = pageHtml(card({ passages: [poem], mark: ['brought us peace', 'him'] }), first);
    expect(html.match(/<mark>[^<]*<\/mark>/g)).toEqual(['<mark>brought</mark>', '<mark>us peace</mark>', '<mark>Him</mark>']);
    expect(text(html)).toContain('the punishment that brought us peace was on Him,');
  });
});

describe('something they kept', () => {
  const own = { of: 'note' as const, id: 'n1', title: 'Abiding', type: 'sermon' as const, text: 'It **stays**.', more: true, refs: ['John 15:4', 'John 15:5', 'John 15:6', 'John 15:7'], by: null, created_at: '2026-03-02T12:00:00Z' };
  const lit = { of: 'highlight' as const, passage: quote(), color: 'amber' as const, meaning: 'Promise', updated_at: '2026-12-01T12:00:00Z' };
  const first = { ...look, back: false };

  it('says whose it is and when, and leads to all of it', () => {
    const html = pageHtml({ kind: 'kept', things: [own] }, first);
    expect(html).toMatch(/<h1[^>]*>Abiding<\/h1>/);
    expect(text(html)).toContain('Your sermon note · Mar 2');
    expect(html).toContain('It <strong>stays</strong>.');
    expect(html).toContain('&#34;page&#34;:&#34;note&#34;,&#34;id&#34;:&#34;n1&#34;');
    expect(html).toContain('data-do="open"');
    expect(text(html)).toContain('1 more');
    // one an agent saved is never called theirs, and there's nothing to read on to when it's all here
    const other = pageHtml({ kind: 'kept', things: [{ ...own, by: 'Claude', title: null, more: false }] }, first);
    expect(other).toMatch(/<h1[^>]*>From Claude<\/h1>/);
    expect(other).not.toMatch(/Your|Read all of it/);
  });

  it('is a passage in the color they gave it, by the name they gave that', () => {
    const html = pageHtml({ kind: 'kept', things: [lit, own] }, first);
    expect(html).toMatch(/<h1[^>]*>John 15:4 <span class="ref">BSB/);
    expect(html).toMatch(/<h2>Abiding/);
    expect(text(html)).toContain('Promise · Dec 1');
    // each has its own way on, and what opens in the app is one thing
    expect(html).toContain('data-do="chapter:0">Read the chapter');
    expect(html).not.toContain('data-do="open"');
    expect(pageHtml({ kind: 'kept', things: [lit, own] }, { ...first, turn: false })).not.toMatch(/data-turn|Read the chapter/);
  });
});

describe('prayers', () => {
  const p = (id: string, prayer: object, more: object = {}) => ({ id, title: null, excerpt: `Words ${id}`, type: 'prayer' as const, refs: [], by: null, created_at: '2026-12-01T12:00:00Z', prayer: { times: 0, first: null, answered_on: null, answer: null, ...prayer }, ...more });
  const page = { kind: 'prayers' as const, more: false, open: [p('a', { times: 6, first: '2026-03-03' }), p('b', {}, { by: 'Claude' })], answered: [p('c', { times: 1, first: '2026-03-04', answered_on: '2026-03-09', answer: 'It came.' })] };

  it('are the ones they’re praying for, and under them the ones that were answered, with how', () => {
    const html = pageHtml(page, look);
    const [open, answered] = html.split('<h2 class="lh">Answered</h2>').map(text);
    expect(open).toContain('Words a');
    expect(open).toContain('Prayed 6 times since March 3');
    expect(open).toContain('Saved by Claude');
    expect(open).not.toContain('Words c');
    expect(answered).toContain('Answered on March 9');
    expect(answered).toContain('Prayed on March 4');
    expect(answered).toContain('It came.');
    expect(pageHtml({ ...page, open: [], answered: [] }, look)).toContain('No prayers yet');
  });

  it('say on their own page when they were prayed, and what happened', () => {
    const one = (n: ReturnType<typeof p>) => pageHtml({ kind: 'note', note: { ...n, body_md: n.excerpt, cut: false } }, look);
    expect(text(one(p('c', { times: 1, first: '2026-03-04', answered_on: '2026-03-09', answer: 'It **came**.' })))).toMatch(/Words c.*Prayed on March 4.*Answered on March 9.*It came\./s);
    expect(one(page.open[1]!)).not.toMatch(/Prayed|Answered/);
  });
});

describe('a word', () => {
  const uses = { book: 43, more: false, verses: Array.from({ length: 5 }, (_, i) => ({ ref: `John 15:${i + 4}`, start: 43015004 + i, text: 'Remain in Me.', forms: ['μείνατε'] })) };
  const page = { kind: 'word' as const, word: { ...word, lemma: 'μένω' }, uses };

  it('has its verses a book at a time, with the ones that use it most first', () => {
    const html = pageHtml(page, { ...look, all: false });
    expect(html).toMatch(/aria-selected="true"[^>]*>John <span class="ref">40<\/span>/);
    expect(html.match(/<li><button type="button" class="card"/g)).toHaveLength(3);
    expect(pageHtml(page, look).match(/<li><button type="button" class="card"/g)).toHaveLength(5);
    expect(pageHtml(page, look)).not.toContain('more verses than these');
    expect(pageHtml({ ...page, uses: { ...uses, more: true } }, look)).toContain('John has it in more verses than these.');
  });

  it('keeps the book that’s open among the ones to choose, however seldom it’s used there', () => {
    expect(pageHtml({ ...page, uses: { ...uses, book: 66 } }, look)).toMatch(/aria-selected="true"[^>]*>Revelation /);
  });

  it('says what it means in the verse it came from, and whose work that is', () => {
    const means = { ref: 'John 3:8', says: [['wind', 'breath'], ['Spirit']], credit: 'By the dictionary.' };
    const html = pageHtml({ ...page, means }, look);
    expect(text(html)).toContain('In John 3:8 it means wind, or breath; and Spirit');
    expect(html).toContain('<p class="credit">By the dictionary.</p>');
    expect(pageHtml(page, look)).not.toMatch(/it means|class="credit"/);
  });

  it('still has its facts when its verses can’t be had', () => {
    expect(pageHtml({ ...page, uses: null }, look)).toContain('μένω');
  });
});

describe('someone or somewhere the Bible names', () => {
  it('has a person on the night box with the books that name them, and their family under it', () => {
    const html = pageHtml(named({ facts: { what: 'person', tribe: 'Judah', note: 'The tribe has his name too.', family: [{ title: 'Sons', who: Array.from({ length: 9 }, (_, i) => kin(`Son${i}`, `Ruth 4:${i + 1}`, i === 1 ? { maybe: true } : {})) }] } }), { ...look, all: false });
    expect(text(html)).toContain('33 verses in 2 books');
    expect(html).toContain('Also called <span><span class="nb">Joses</span></span>');
    expect(text(html)).toContain('Tribe' + 'Judah');
    // six of nine, and it says so. The scholars' doubt about one of them is there too
    expect(html.match(/class="kin"/g)).toHaveLength(6);
    expect(text(html)).toContain('perhaps Son1');
    expect(text(html)).toContain('and 3 more');
    expect(html).toContain('&#34;page&#34;:&#34;named&#34;,&#34;which&#34;:&#34;Son0@1&#34;');
    expect(html).toContain('data-do="all"');
    expect(text(html)).toContain('The tribe has his name too.');
    // no verse yet: that's what the button is for
    expect(html).not.toContain('Joseph, whom');
  });
  it('has all of them with the verse that says so, and what the verses say, with the whole page', () => {
    const html = pageHtml(named(), look);
    expect(text(html)).toContain('Mark Colossians 4:10');
    expect(html).toContain('called <mark>Barnabas</mark>');
    expect(html).toContain('&#34;page&#34;:&#34;named&#34;,&#34;which&#34;:&#34;Barnabas@Act.4.36&#34;,&#34;translation&#34;:&#34;BSB&#34;,&#34;ref&#34;:&#34;Galatians&#34;');
    expect(html).not.toContain('data-do="all"');
  });
  it('says how sure anyone is of a place, and names the suggestions by the numbers on the map', () => {
    const sinai = named({ id: 'a1', name: 'Mount Sinai', line: 'Mountain', facts: place({ sure: 1, how: 'Nobody is sure where it was.', spots: ['Jebel Musa, in Egypt', 'Har Karkom, in Israel'] }) });
    const html = pageHtml(sinai, { ...look, all: false });
    expect(html).toContain('<p class="how-sure" data-sure="1">');
    expect(text(html)).toContain('Nobody is sure where it was.');
    expect(html).toContain('<ol class="spots"><li>Jebel Musa, in Egypt</li><li>Har Karkom, in Israel</li></ol>');
    expect(html).not.toContain('Today');
    // with one there's no number to go by
    expect(pageHtml(named({ facts: place({ sure: 1, spots: ['Jebel Musa'] }) }), look)).toContain('<dt>Suggested</dt><dd>Jebel Musa</dd>');
    expect(pageHtml(named({ facts: place({ way: '5 miles south of Jerusalem', today: 'Bethlehem, in the West Bank', same: kin('Ephrath', 'Genesis 35:19') }) }), look)).toMatch(/<dt>Where<.*<dt>Today<.*<dt>The same as<.*Ephrath/);
  });
  it('says who they were in a scholar’s words, and whose words they are, and more of them with the whole page', () => {
    const about = { from: 'A Bible Dictionary', article: 'Barnabas', short: 'A Levite from Cyprus.', long: 'A Levite from Cyprus. He sold a field.' };
    const card = pageHtml(named({ about }), { ...look, all: false });
    expect(card).toContain('<p>A Levite from Cyprus.</p><p class="whose">A Bible Dictionary</p>');
    expect(pageHtml(named({ about }), look)).toContain('<p>A Levite from Cyprus. He sold a field.</p>');
    // what it was comes before how sure anyone is of where
    expect(pageHtml(named({ about, facts: place() }), look)).toMatch(/class="tells".*class="how-sure"/);
    expect(pageHtml(named(), look)).not.toContain('class="tells"');
  });
  it('offers the others of the name, and says who’s only sometimes called that', () => {
    const html = pageHtml(named({ name: 'Mary', others: [kin('Mary', 'Luke 10:39', { line: 'Sister of Martha' }), kin('Mary Magdalene', 'Luke 8:2'), kin('Mary', 'Romans 16:6'), kin('Mary', 'Acts 12:12')] }), { ...look, all: false });
    expect(text(html)).toContain('Others called Mary');
    expect(html).toContain('<b>Sister of Martha</b><span class="ref">Luke 10:39</span>');
    expect(html).toContain('<b>Mary Magdalene: Named in Luke 8:2</b>');
    expect(text(html)).not.toContain('Acts 12:12');
    // where nothing can be turned to, they're words and not buttons
    expect(pageHtml(named({ others: [kin('Barnabas', 'Acts 1:1')] }), { ...look, turn: false })).toContain('<span class="other">');
  });
  it('is told from what an agent is still writing', () => {
    expect([saving('show_person_or_place', {}), saving(undefined, { which: 'x' }), saving(undefined, { name: 'Mary', ref: 'Luke 10:39' }), saving(undefined, { name: 'Seven days', days: [] })]).toEqual(['named', 'named', 'named', 'plan']);
    expect(sketchHtml('named', { name: 'Mary' })).toContain('Finding Mary…');
    expect(sketchHtml('named', { name: evil })).not.toContain('<img');
  });
});

describe('a place’s map', () => {
  const mapped = async (name: string) => (await mapOf((await called(name)).find((x): x is Place => x.what === 'place')!))!;
  it('has the names of its own day, and then today’s with the borders', async () => {
    const map = await mapped('Bethlehem');
    const then = mapHtml(map, opensAt(map));
    const today = mapHtml(map, { ...opensAt(map), when: 'today' });
    expect(text(then)).toContain('Salt Sea');
    expect(text(then)).not.toContain('Dead Sea');
    expect(then).not.toContain('class="borders"');
    expect(today).toContain('class="borders"');
    expect(text(today)).toContain('Dead Sea');
    // measured for two lines, so it has to be drawn on two
    expect(today).toMatch(/data-two style="[^"]*--n:17[^"]*">Mediterranean Sea</);
    expect(then).toMatch(/aria-pressed="true" data-do="when:then".*aria-pressed="false" data-do="when:today"/);
    // for somebody who can't see it, its names are said in words
    expect(then).toMatch(/<figcaption class="sr">Map of Bethlehem, with the names of its own day\. Around it: [^<]*Moab/);
  });
  it('goes closer and farther as far as there are sizes', async () => {
    const map = await mapped('Bethlehem');
    const at = (level: number) => mapHtml(map, { level, when: 'then' });
    expect(at(0)).toMatch(/aria-label="Closer" data-do="near:-1" disabled/);
    expect(at(0)).toMatch(/aria-label="Farther out" data-do="near:1">/);
    expect(at(map.levels.length - 1)).toMatch(/aria-label="Farther out" data-do="near:1" disabled/);
  });
  it('fills a pin only where it’s known or likely, and lets none hide another', async () => {
    const known = await mapped('Jericho');
    expect(mapHtml(known, opensAt(known))).toMatch(/<i class="pin" style="[^"]*"><\/i>/);
    const sinai = await mapped('Mount Sinai');
    for (const [level, l] of sinai.levels.entries()) {
      const pins = [...mapHtml(sinai, { level, when: 'then' }).matchAll(/<i class="pin"( data-open)?[^>]*>([^<]*)</g)];
      expect(pins.every((p) => p[1])).toBe(true);
      expect(pins.flatMap((p) => p[2]!.split(', ')).map(Number).sort()).toEqual(l.pins.map((p) => p.n).sort());
    }
  });
  it('is on the card of a place when the chat passed it on', async () => {
    const map = await mapped('Jericho');
    const page = named({ name: 'Jericho', facts: place() });
    expect(pageHtml(page, { ...look, map })).toContain('<figure class="map"');
    expect(pageHtml(page, look)).not.toContain('<figure');
  });
});

describe('everywhere the Bible says something', () => {
  const page = { kind: 'everywhere' as const, words: 'love', translation: 'BSB', forms: ['love', 'loved'], total: 5, books: word.books.map((_, i) => (i === 42 ? 3 : i === 61 ? 2 : 0)), uses: { book: 62, more: false, verses: [{ ref: '1 John 4:19', start: 62004019, text: 'We love because He first loved us. My beloved…', forms: ['love', 'loved'] }] } };

  it('has the words, how many verses say them in which books, and those verses with them underlined', () => {
    const html = pageHtml(page, look);
    expect(html).toMatch(/<h1[^>]*>love<\/h1>/);
    expect(text(html)).toContain('5 verses in 2 books');
    expect(html).toContain('“love” is in 5 verses in 2 books. Most in John, 3; 1 John, 2.');
    expect(text(html)).toContain('Counts love, loved');
    expect(html).toMatch(/aria-selected="true"[^>]*>1 John <span class="ref">2<\/span>/);
    expect(html).toContain('We <mark>love</mark> because He first <mark>loved</mark> us. My beloved…');
    // another book looks for the same thing the same way
    expect(html).toContain('&#34;page&#34;:&#34;everywhere&#34;,&#34;words&#34;:&#34;love&#34;,&#34;translation&#34;:&#34;BSB&#34;,&#34;forms&#34;:true,&#34;ref&#34;:&#34;John&#34;');
  });

  it('goes on counting other forms when only one was found, or none', () => {
    const one = pageHtml({ ...page, words: 'lovest', forms: ['loved'] }, look);
    expect(text(one)).toContain('Counts loved');
    expect(one).toContain('&#34;forms&#34;:true,&#34;ref&#34;:&#34;John&#34;');
    // there's nothing to say about one that's only the words themselves
    const same = pageHtml({ ...page, words: 'Love', forms: ['love'] }, look);
    expect(text(same)).not.toContain('Counts');
    expect(same).toContain('&#34;forms&#34;:true');
    const none = pageHtml({ ...page, total: 0, books: page.books.map(() => 0), forms: [], uses: null, elsewhere: [{ translation: 'KJV', total: 1 }] }, look);
    expect(text(none)).not.toContain('Counts');
    expect(none).toContain('&#34;translation&#34;:&#34;KJV&#34;,&#34;forms&#34;:true');
    expect(pageHtml({ ...page, forms: null }, look)).not.toContain('&#34;forms&#34;');
  });

  it('says it’s nowhere, and leads to a translation that has it', () => {
    const none = { ...page, total: 0, books: page.books.map(() => 0), forms: null, uses: null, elsewhere: [{ translation: 'KJV', total: 1 }] };
    expect(text(pageHtml(none, look))).toContain('The Berean Standard Bible never says this, word for word. Others do:KJV, 1 verse');
    expect(pageHtml(none, look)).toContain('“love” is in no verse.');
    expect(pageHtml({ ...none, elsewhere: [] }, look)).not.toContain('Others do');
    expect(pageHtml(none, { ...look, turn: false })).not.toContain('data-turn');
  });
});

describe('something an agent changed', () => {
  it('says what, who and when, with the verses in the color they got, and can be taken back', () => {
    const html = pageHtml(changed(), look);
    expect(text(html)).toContain('Highlighted John 15:4');
    expect(text(html)).toContain(`Claude · ${ago(at, look.now)}`);
    expect(html).toContain('data-hl="sage"');
    expect(html).toContain('data-do="undo"');
    expect(text(html)).toContain('Open in Bible CLI');
  });

  it('says that something waits, and is only answered in the app', () => {
    const html = pageHtml(changed({ title: 'Highlight John 15:4', state: 'waiting', undo: false, opens: 'waiting' }), look);
    expect(text(html)).toContain('Waiting for your OK');
    expect(text(html)).toContain('Nothing changes until you say yes in the app.');
    expect(text(html)).toContain('Answer in Bible CLI');
    expect(html).not.toContain('data-do="undo"');
  });

  it('puts back what was deleted, and says how long it’s kept', () => {
    const gone = changed({ of: 'delete', title: 'Deleted a note', passages: [], lines: ['Abiding'] });
    expect(text(pageHtml(gone, look))).toContain('In Recently Deleted for 30 days.');
    expect(text(pageHtml(gone, look))).toContain('Put back');
    // it's back, so it isn't there
    const back = pageHtml(changed({ of: 'delete', title: 'Deleted a note', passages: [], state: 'undone', undo: false }), look);
    expect(text(back)).toContain('Undone');
    expect(text(back)).not.toContain('Recently Deleted');
  });

  it('sets Hebrew the way Hebrew is read', () => {
    const html = pageHtml(changed({ of: 'question', title: 'Changed a question', passages: [], lines: ['After: What does בָּרָא mean?'] }), look);
    expect(html).toContain('After: What does <span lang="he" dir="rtl">בָּרָא</span> mean?');
  });

  it('can’t be undone twice, or where a chat has no way to', () => {
    expect(pageHtml(changed(), { ...look, just: { says: '', wait: true } })).toMatch(/data-do="undo" disabled>.*Undoing…/);
    expect(pageHtml(changed(), { ...look, turn: false })).not.toContain('data-do="undo"');
  });

  it('is known by its tool, or by what’s in it', () => {
    for (const tool of ['highlight', 'name_color', 'mark_report', 'update_plan', 'edit_note', 'edit_folder', 'edit_question', 'delete_items', 'undo_change']) expect(saving(tool, {})).toBe('change');
    expect(saving(undefined, { highlights: [] })).toBe('change');
    expect(saving(undefined, { ids: ['nte_1'] })).toBe('change');
    expect(saving(undefined, { text: 'x' })).toBe('note');
  });
});

describe('changing something by hand', () => {
  it('says whose name a note will have on it', () => {
    expect(panelHtml(panel({ at: 'write' }), look)).toContain('marked as saved by Claude');
    expect(panelHtml(panel({ at: 'write' }), { ...look, signed: true })).toContain('It goes in your journal, as your own.');
  });
  it('has the five colors by the names they have for this person, and rings the one that’s on', () => {
    const html = panelHtml(panel({ colors: edit.colors, on: ['sage', 'sage'] }), look);
    expect(html.match(/data-do="color:(amber|rose|sage|sky|lilac)"/g)).toHaveLength(5);
    expect(html).toContain('aria-label="Highlight Names of God"');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toContain('data-do="color:none"');
  });

  it('rings none when the verses differ, and takes nothing off what has nothing', () => {
    expect(panelHtml(panel({ colors: edit.colors, on: ['sage', null] }), look)).not.toContain('aria-pressed="true"');
    expect(panelHtml(panel({ colors: edit.colors, on: ['sage', null] }), look)).toContain('color:none');
    expect(panelHtml(panel({ colors: edit.colors, on: [null] }), look)).not.toContain('color:none');
  });

  it('isn’t offered when this agent may not', () => {
    expect(panelHtml(panel(), look)).not.toContain('data-do="color');
    expect(pageHtml(plan(), look)).not.toContain('data-do="day');
    expect(pageHtml(plan(), { ...look, edit: { colors: [], plans: false } })).not.toContain('data-do="day');
  });

  it('marks the day they’re on read, and then offers to take that back', () => {
    expect(pageHtml(plan(), { ...look, edit })).toMatch(/data-do="day:3:p">.*Mark day 2 read/);
    const html = pageHtml(plan({ day: 3 }), { ...look, edit, just: { says: 'Day 2 is read.', id: 'edt_1' } });
    expect(text(html)).toContain('Day 2 is read.');
    expect(html).toContain('data-do="undo"');
  });

  it('leaves the rest of a highlight alone when a verse in the middle changes', () => {
    const was = [{ start: 43015001, end: 43015005, color: 'sage' as const, meaning: 'Growth' }];
    const next = recolor(was, [43015003], { color: 'rose', meaning: 'Sin' });
    expect(next).toEqual([{ ...was[0], end: 43015002 }, { ...was[0], start: 43015004 }, { start: 43015003, end: 43015003, color: 'rose', meaning: 'Sin' }]);
    expect(recolor(was, [43015001, 43015002, 43015003, 43015004, 43015005], null)).toEqual([]);
    expect(was[0]!.end).toBe(43015005);
  });
});

describe('highlights of their own', () => {
  const teal = { page: 49, shade: 1 };
  const own = { key: 'sage.names1' as const, label: 'Names of God', hue: teal };
  const six: CanEdit['colors'] = [...edit.colors.slice(0, 4), { key: 'lilac', label: 'Covenant' }, own];

  it('wear the color they were given, and the ray of the fan it’s on', () => {
    const html = pageHtml(john({ highlights: [{ start: 43015003, end: 43015003, color: own.key, meaning: own.label, hue: teal }] }), look);
    expect(html).toContain(`data-hl="own" style="--l:${colorOn('light', teal)};--d:${colorOn('dark', teal)};--s:${colorOn('swatch', teal)}"`);
    expect(html).toContain(rayPath(leanOf(teal)));
    // and so do the five the app starts with
    expect(pageHtml(john({ highlights: [{ start: 43015003, end: 43015003, color: 'sky', meaning: 'Question' }] }), look)).toContain(rayPath(leanOf({ page: PAGE_OF.sky })));
    expect(html).toContain('aria-label="Verse 3, highlighted Names of God"');
  });

  it('look like the nearest of the five when their color hasn’t come', () => {
    expect(pageHtml(john({ highlights: [{ start: 43015003, end: 43015003, color: own.key, meaning: own.label }] }), look)).toContain('data-hl="sage"');
  });

  it('are one tap further than the first five', () => {
    const front = panelHtml(panel({ colors: six, on: [null] }), look);
    expect(front.match(/data-do="color:/g)).toHaveLength(5);
    expect(front).toContain(notchPath(leanOf({ page: PAGE_OF.amber })));
    expect(front).toContain('data-do="tool:colors"');
    expect(front).not.toContain('Names of God');
    const all = panelHtml(panel({ at: 'colors', colors: six, on: [null] }), look);
    expect(all.match(/data-do="color:/g)).toHaveLength(6);
    expect(all).toContain('data-do="color:sage.names1"');
    expect(panelHtml(panel({ colors: edit.colors, on: [null] }), look)).not.toContain('tool:colors');
  });

  it('show in the row when it’s the one a verse has', () => {
    const front = panelHtml(panel({ colors: six, on: [own.key] }), look);
    expect(front).toMatch(/aria-label="Highlighted Names of God\. All your highlights" aria-pressed="true" data-do="tool:colors"/);
    expect(front).toContain('data-do="color:none"');
  });

  it('show in the row when they’ve been put away and a verse still has one', () => {
    const colors = six.slice(0, 5);
    const front = panelHtml(panel({ colors, on: [own.key], worn: own }), look);
    expect(front).toMatch(/aria-label="Highlighted Names of God\. All your highlights" aria-pressed="true"/);
    // not to be picked, though
    expect(panelHtml(panel({ at: 'colors', colors, on: [own.key], worn: own }), look)).not.toContain('Names of God');
    // and only when all of them have it
    expect(panelHtml(panel({ colors, on: [own.key, null], worn: own }), look)).not.toContain('Names of God');
  });

  it('are shown by name when an agent makes one', () => {
    const page = changed({ of: 'kind', title: 'Made a highlight', passages: [], color: { key: own.key, name: own.label, hue: teal } });
    const html = pageHtml(page, look);
    expect(html).toContain('<b>Names of God</b>');
    expect(html).toContain('class="kind" data-hl="own"');
  });
});

describe('a plan', () => {
  it('is today and the days right after it in a chat, and every day on the whole screen', () => {
    const chat = pageHtml(plan(), { ...look, all: false });
    expect(chat).toContain('Coming up');
    expect([...chat.matchAll(/aria-label="Day (\d+)/g)].map((m) => m[1])).toEqual(['3', '4', '5', '6']);
    const whole = pageHtml(plan(), { ...look, all: false, full: true });
    expect([...whole.matchAll(/aria-label="Day (\d+)/g)]).toHaveLength(7);
    expect(whole).toContain('aria-label="Day 1, John 1, read"');
    expect(whole).toContain('aria-label="Day 2, John 2, where you are"');
  });

  it('opens a long one at the part they’re in', () => {
    const html = pageHtml(plan({ days: 60, day: 40, schedule: days(60), parts: [{ name: 'John', from: 1, to: 30 }, { name: 'Days 31–60', from: 31, to: 60 }] }), look);
    expect(html.match(/<details class="part"[^>]*>/g)).toEqual(['<details class="part">', '<details class="part" open>']);
    expect(html).toContain('Days 1–30');
  });

  it('says when it’s finished', () => {
    expect(pageHtml(plan({ day: null, today: [], read: 7 }), { ...look, all: false })).toMatch(/Finished[\s\S]*You’ve read all of it/);
  });

  it('never says it’s finished when it can’t tell', () => {
    // where they are is known, and what the day reads isn't
    const some = pageHtml(plan({ today: [], schedule: [] }), { ...look, edit });
    expect(some).toMatch(/Day 2 \/ 7[\s\S]*What it reads is in the app\.[\s\S]*Mark day 2 read/);
    // and nothing is
    for (const html of [pageHtml(plan({ day: null, today: [], days: 0, read: 0, length: 0, schedule: [] }), look), pageHtml({ kind: 'plans', plans: [{ ...plan().plan, day: null, days: 0, read: 0, length: 0 }] }, look)]) expect(html).not.toMatch(/Finished|read all of it/);
  });
});

describe('one story in several places', () => {
  const at = (book: number, chapter: number, verses: Record<number, string>) => {
    const all = Object.keys(verses).map(Number);
    const name = `${{ 40: 'Matthew', 41: 'Mark', 42: 'Luke' }[book]} ${chapter}:${all[0]}`;
    const here = book * 1e6 + chapter * 1e3;
    return quote({ ref: name, start: here + all[0]!, end: here + all.at(-1)!, chapters: [{ book, chapter, parts: [['p', ...all.map((v): [number, 1, string] => [v, 1, verses[v]!])]], highlights: [], notes: [] }] });
  };
  const [matthew, mark, luke] = [at(40, 3, { 17: 'And a voice from heaven said, “This is My beloved Son.”' }), at(41, 1, { 11: 'And a voice came from heaven: “You are My beloved Son.”' }), at(42, 3, { 22: 'He came like a dove. And a voice came from heaven: “You are My beloved Son.”' })];
  const page = (parts: Extract<AppPage, { kind: 'beside' }>['parts'], n = 3): AppPage => ({ kind: 'beside', title: 'The voice', translation: 'BSB', passages: [matthew, mark, luke].slice(0, n), parts });
  const inChat = { ...look, back: false, all: false };

  it('underlines what they share, told apart by how many say it, with the same number everywhere', () => {
    const html = pageHtml(page([{ title: null, at: [matthew, mark, luke] }]), inChat);
    expect(text(html)).toMatch(/In all three\s*In two/);
    const son = [...html.matchAll(/<mark data-run="(\d+)">My beloved Son<\/mark>/g)].map((m) => m[1]);
    expect(son).toHaveLength(3);
    expect(new Set(son).size).toBe(1);
    expect(html.match(/<mark class="some" data-run="\d+">You are<\/mark>/g)).toHaveLength(2);
    // what only one of them says stays plain
    expect(html).not.toMatch(/<mark[^>]*>[^<]*(This|dove)/);
    expect(html).toContain('data-turn="{&#34;page&#34;:&#34;bible&#34;,&#34;ref&#34;:&#34;Mark 1:11&#34;,&#34;translation&#34;:&#34;BSB&#34;}"');
  });

  it('never says a passage leaves out what it says in another part', () => {
    const opened = at(42, 3, { 21: 'Heaven was opened.' });
    const lost = text(pageHtml(page([{ title: 'It opens', at: [null, null, luke] }, { title: 'The voice', at: [matthew, mark, null] }]), inChat));
    expect(lost).toMatch(/The voice.*Some of this is in Luke 3:22/);
    expect(lost).toMatch(/Some of this is in Matthew 3:17/);
    expect(text(pageHtml(page([{ title: 'It opens', at: [null, null, opened] }, { title: 'The voice', at: [matthew, mark, null] }]), inChat))).toMatch(/Not in Matthew 3:17.*Not in Mark 1:11.*Not in Luke 3:22/);
  });

  it('says so when they share no words, and starts with a few scenes of a long one', () => {
    const other = at(41, 1, { 11: 'Quite something else.' });
    expect(text(pageHtml(page([{ title: null, at: [matthew, other] }], 2), inChat))).toContain('None of the same words in the BSB.');
    const five = page(Array.from({ length: 5 }, (_, i) => ({ title: `Scene ${i + 1}`, at: [matthew, mark, luke] })));
    expect(pageHtml(five, inChat)).toMatch(/Scene 3[\s\S]*data-do="all">All 5 parts/);
    expect(pageHtml(five, inChat)).not.toContain('Scene 4');
    expect(pageHtml(five, { ...inChat, all: true })).toContain('Scene 5');
    expect(saving('show_side_by_side', {})).toBe('beside');
  });
});

describe('what’s next in a plan', () => {
  const inChat = { ...look, edit, back: false, all: false };

  it('is the day’s reading, to read, to hear, and to mark read', () => {
    const html = pageHtml(todays({ title: 'Water into wine', note: 'Who knew?', after: ['Pray for Ana'] }), inChat);
    const name = /<h1[^>]*><button[^>]*data-turn="([^"]*)">([\s\S]*?)<\/button>/.exec(html)!;
    expect(name[1]).toContain('plan');
    expect(text(name[2]!)).toBe('Seven days');
    expect(text(html)).toMatch(/Day 2 \/ 7.*Water into wine.*Who knew\?.*John 2.*Read.*After you read.*Pray for Ana.*Mark day 2 read.*Open in Bible CLI/);
    expect(html).toMatch(/aria-label="Listen to John 2, read by Barry Hays"/);
    expect(html).toContain('data-do="day:3:p"');
    // an agent that may only read has nothing to mark it with
    expect(pageHtml(todays(), { ...inChat, edit: null })).not.toContain('Mark day');
    expect(saving('show_today', {})).toBe('today');
    expect(saving(undefined, { passages: ['Matthew 3:13-17'] })).toBe('beside');
  });

  it('plays a chapter from its name on, and part of one from its first verse', () => {
    const [whole] = toHear(todays(), true);
    expect(whole).toMatchObject({ name: 'John 2', by: 'Barry Hays', parts: [{ src: 'https://audio.example/15.mp3?from=0' }] });
    const read = { ref: 'John 15:3–16:2', start: 43015003, end: 43016002, url: 'https://x' };
    const parts = toHear(todays({ reads: [{ ...read, sounds: [sound(), { ...sound(), at: [] }] }] }), true)[0]!.parts.map((p) => p.src);
    expect(parts).toEqual(['https://audio.example/15.mp3?from=20.3&to=40.6', 'https://audio.example/15.mp3?from=0']);
    // each button plays its own, with one in between that nobody reads
    const page = todays({ reads: [{ ...read, ref: 'John 1' }, { ...read, ref: 'John 2', sounds: [sound()] }] });
    expect(toHear(page, true).map((h) => h?.name)).toEqual([undefined, 'John 2']);
    expect(pageHtml(page, inChat).match(/data-do="hear:\d"/g)).toEqual(['data-do="hear:1"']);
  });

  it('goes on playing when it’s asked for again, unless something else is there by then', () => {
    const read = (ref: string, sounds?: ReturnType<typeof sound>[]) => ({ ref, start: 43015003, end: 43016002, url: 'https://x', ...(sounds ? { sounds } : {}) });
    const was = todays({ reads: [read('John 1'), read('John 15', [sound()])] });
    expect(playsOn(was, todays({ day: 2, reads: [read('John 1'), read('John 15', [sound()])] }), true, 1)).toBe(true);
    expect(playsOn(was, todays({ reads: [read('John 15', [sound()])] }), true, 1)).toBe(false);
    expect(playsOn(was, todays({ reads: [read('John 1'), read('John 16', [{ ...sound(), url: 'https://audio.example/16.mp3' }])] }), true, 1)).toBe(false);
    expect(playsOn(was, todays({ reads: [] }), true, 1)).toBe(false);
  });

  it('says what was marked on the plan it was marked in', () => {
    const two = todays();
    two.plans.push({ ...two.plans[0]!, id: 'q', name: 'Other' });
    const html = pageHtml(two, { ...inChat, just: { says: 'Day 1 is read.', id: 'edt_1', plan: 'q' } });
    expect(html.match(/Day 1 is read\./g)).toHaveLength(1);
    expect(html.indexOf('Day 1 is read.')).toBeGreaterThan(html.indexOf('Other'));
    expect(html).not.toContain('<h1');
  });

  it('has something to say with nothing to read', () => {
    expect(pageHtml(todays({ day: null, read: 7, reads: [] }), inChat)).toMatch(/Finished[\s\S]*You’ve read all of it/);
    expect(pageHtml(todays({ reads: [] }), inChat)).toMatch(/What it reads is in the app\.[\s\S]*Mark day 2 read/);
    expect(pageHtml({ ...todays(), plans: [] }, inChat)).toContain('Read with a plan');
    expect(pageHtml({ ...todays(), plans: [], over: 2 }, inChat)).toContain('You’ve finished every plan');
  });

  it('stands under the chapter its reading ends in, and goes on from there', () => {
    const foot = { id: 'p', name: 'Seven days', day: 2, days: 7, ref: 'John 14–15', next: 'John 16', after: ['Pray for Ana'] };
    const html = pageHtml(john({ foot }), inChat);
    expect(text(html)).toMatch(/Seven days.*Day 2 \/ 7 · John 14–15.*Mark day 2 read/);
    expect(html).not.toMatch(/Next: John 16|Pray for Ana/);
    const done = pageHtml(john({ foot: { ...foot, read: true } }), { ...inChat, just: { says: 'Day 2 is read.', id: 'edt_1', plan: 'p' } });
    expect(text(done)).toMatch(/Day 2 \/ 7 · Read.*Pray for Ana.*Next: John 16.*Undo/);
    expect(done).not.toContain('Mark day');
    // nothing to do there for an agent that may only read
    expect(pageHtml(john({ foot }), { ...inChat, edit: null })).not.toContain('Seven days');
    expect(pageHtml(john({ foot }), { ...inChat, just: { says: 'OK it in the app', plan: 'p' } })).toContain('OK it in the app');
  });
});

describe('words an agent wrote', () => {
  it('sets apart how sure it is, quotes and checkboxes', () => {
    const html = noteWords('OBSERVED: It is there. INFERENCE: It matters.\n\n> a quote\n\n- [ ] one\n- [x] two');
    expect(html.match(/<p class="sure ref">(\w+)<\/p><p>/g)).toEqual(['<p class="sure ref">OBSERVED</p><p>', '<p class="sure ref">INFERENCE</p><p>']);
    expect(html).toContain('<blockquote class="q"><p>a quote</p></blockquote>');
    expect(html).toContain('<li class="box"><span class="sr">To do: </span>one');
    expect(html).toContain('<li class="box" data-done><span class="sr">Done: </span>two');
  });

  it('are drawn on the page while they’re written, and are still there once it’s saved', () => {
    expect(saving('save_note', {})).toBe('note');
    expect(saving('show_report', { title: 'x' })).toBeNull();
    // a chat that doesn't say which tool it is
    expect([saving(undefined, { text: 'x' }), saving(undefined, { answer: 'x' }), saving(undefined, { days: [] }), saving(undefined, { blocks: [] })]).toEqual(['note', 'answer', 'plan', null]);
    expect([saving(undefined, { refs: ['John 15:4'] }), saving(undefined, { strongs: 'G3306' }), saving(undefined, { title: 'x', refs: ['John 15'] }), saving(undefined, { ref: 'John 15' }), saving('show_connections', { ref: 'John 15:4' })]).toEqual(['card', 'card', null, 'page', 'card']);
    // halfway through being written, anything can be missing
    expect(() => sketchHtml('plan', { name: 'x', days: [null, { day: 1 }, { read: 'John 1' }] })).not.toThrow();

    const note = { ...(every.note as Extract<AppPage, { kind: 'note' }>) };
    expect(withWords({ ...note, note: { ...note.note, body_md: '' } }, { text: 'It stays.' })).toMatchObject({ note: { body_md: 'It stays.' } });
    expect(withWords(note, { text: 'It stays.' })).toBe(note);
    const report = every.report as Extract<AppPage, { kind: 'report' }>;
    expect(withWords({ ...report, report: { ...report.report, blocks: [] } }, { body_md: 'Words.' })).toMatchObject({ report: { blocks: [{ type: 'text', text: 'Words.' }] } });
  });
});

it('says when something was, by the day', () => {
  const noon = new Date(2026, 11, 27, 12).getTime();
  const said = (...d: [number, number, number, number]) => ago(new Date(...d).toISOString(), noon);
  expect([said(2026, 11, 27, 1), said(2026, 11, 26, 23), said(2026, 11, 22, 9), said(2026, 10, 3, 9), said(2025, 10, 3, 9)]).toEqual(['Today', 'Yesterday', 'Tuesday', 'Nov 3', 'Nov 3, 2025']);
  expect(ago(null, noon)).toBe('Just now');
  expect(ago('soon', noon)).toBe('');
});

describe('listening', () => {
  const heard = { chapters: [{ ...quote().chapters[0]!, sound: sound() }] };
  const buttons = (html: string) => [...html.matchAll(/<button[^>]*data-do="hear:(\d)"/g)].map(([b, which]) => [which, /aria-label="([^"]*)"/.exec(b)![1]]);

  it('has a button by the name of every passage somebody reads, and none by one that nobody does', () => {
    expect(buttons(pageHtml(card({ passages: [quote(heard)] }), look))).toEqual([['0', 'Listen to John 15:4, read by Barry Hays']]);
    expect(buttons(pageHtml(card({ passages: [quote(), quote({ ...heard, ref: 'John 15:5' })] }), look))).toEqual([['1', 'Listen to John 15:5, read by Barry Hays']]);
    expect(buttons(pageHtml({ kind: 'learn', passage: quote(heard) }, look))).toHaveLength(1);
    for (const page of [card(), john(), every.verse, every.change]) expect(pageHtml(page, look)).not.toContain('hear:');
  });

  it('plays a chapter, or only the verses of it that are shown', () => {
    const page = john({ verses: [3, 4], sound: sound() });
    expect(buttons(pageHtml(page, { ...look, whole: false }))).toEqual([['0', 'Listen to John 15:3–4, read by Barry Hays']]);
    expect(toHear(page, false)).toMatchObject([{ parts: [{ src: 'https://audio.example/15.mp3?from=20.3&to=40.6' }] }]);
    expect(buttons(pageHtml(page, look))).toEqual([['0', 'Listen to John 15, read by Barry Hays']]);
    expect(toHear(page, true)).toMatchObject([{ parts: [{ src: 'https://audio.example/15.mp3?from=0' }] }]);
    // on the whole screen there's one more, in the row that stays while the chapter goes by
    expect(buttons(pageHtml(page, { ...look, full: true }))).toHaveLength(2);
  });

  it('goes to the app where the chat plays nothing, and is gone when that can’t be reached either', () => {
    const page = card({ passages: [quote(heard)] });
    expect(buttons(pageHtml(page, { ...look, hear: 'app' }))).toEqual([['0', 'Listen to John 15:4 in Bible CLI']]);
    expect(pageHtml(page, { ...look, hear: null })).not.toContain('hear:');
  });

  it('says who’s reading once they are', () => {
    expect(pageHtml(card({ passages: [quote({ chapters: [{ ...heard.chapters[0]!, sound: sound('David, likely a computer') }] })] }), look)).toContain('<p class="rb" data-by="0" hidden>Read by David, likely a computer</p>');
  });
});

describe('when something was', () => {
  const words = (page: TimePage, year: number) => text(thereHtml(page, { ...timeOpens(page), year }, look));
  it('has the year on a line, and whoever it crosses under the picture, each a way to their own card', () => {
    const page = time();
    const html = pageHtml(page, { ...look, all: false });
    expect(text(html)).toContain('Isaiah 7About 734 BC');
    expect(html).toMatch(/role="slider"[^>]*aria-valuenow="-734" aria-valuetext="734 BC\. Judah: Ahaz\. Israel: Pekah\./);
    expect(words(page, -734)).toMatch(/^734 BCJudahAhazIsraelPekah/);
    expect(html).toContain('&#34;page&#34;:&#34;named&#34;,&#34;which&#34;:&#34;Ahaz@');
    // once it's somewhere else there's a way back, and not before that
    expect(html).not.toContain('Back to');
    expect(words(page, -700)).toMatch(/^700 BCBack to Isaiah 7JudahHezekiah/);
  });
  it('lights who the line crosses, and never strikes out a name', () => {
    const page = time();
    const at = timeOpens(page);
    const svg = timeDrawing(page, at, 340);
    const lit = [...svg.matchAll(/<g class="bn [a-z]+ lit">(.*?)<\/g>/g)].map((m) => text(m[1]!));
    expect(lit.join(' ')).toMatch(/Pekah.*Ahaz|Ahaz.*Pekah/);
    expect(lit.join(' ')).not.toContain('Hezekiah');
    // Ahaz's own name is in the way of his line, so it's in pieces
    expect(/<path class="ln" d="([^"]*)"/.exec(svg)![1]!.match(/M/g)!.length).toBeGreaterThan(1);
    expect(svg).not.toMatch(/NaN|undefined/);
  });
  it('is drawn for any width there is, and from far away in time', () => {
    for (const page of [time(), time({ of: 'Romans 8', years: whenOf(45, 8)! }), time({ of: 'Genesis 21', years: whenOf(1, 21)! }), time({ of: 'Genesis 5', years: whenOf(1, 5)! }), time({ of: 'Exodus 14', years: whenOf(2, 14)! }), time({ of: 'Jesus', about: 'Jesus@Isa.7.14', years: whenWas('Jesus@Isa.7.14')! })])
      for (const wide of [260, 340, 700]) expect(timeDrawing(page, timeOpens(page), wide)).not.toMatch(/NaN|undefined|Infinity/);
  });
  it('gives both dates for the Exodus, and no line to move', () => {
    const page = time({ of: 'Exodus 14', years: whenOf(2, 14)! });
    const html = pageHtml(page, look);
    expect(text(html)).toMatch(/If the Exodus was early[\d–]+ BCIf it was late[\d–]+ BC/);
    expect(html).not.toContain('role="slider"');
    expect(stepsHtml(page, timeOpens(page))).toBe('');
  });
  it('says whose years they are when nobody knows somebody’s own', () => {
    const html = pageHtml(time({ of: 'Naaman', about: 'Naaman@2Ki.5.1', chapter: null, years: whenOf(12, 5)!, why: 'Nobody knows Naaman’s own years. These are the ones of 2 Kings 5.' }), look);
    expect(text(html)).toMatch(/NaamanNobody knows Naaman’s own years\. These are the ones of 2 Kings 5: about \d+–\d+ BC\./);
    // and not under the name, as if they were
    expect(html).not.toContain('<p class="by">');
  });
  it('stops at either end', () => {
    const page = time({ of: 'Romans 8', years: whenOf(45, 8)! });
    expect(stepsHtml(page, { year: -5, start: -8 })).toMatch(/data-do="time:-1" disabled>.*data-do="time:1">/);
  });
});

describe('the way somebody went', () => {
  const text = (html: string) => html.replace(/<[^>]*>/g, '');
  it('is one stop at a time under the map, with the ways on and back', () => {
    const html = pageHtml(journey(), { ...look, all: false });
    expect(text(html)).toContain('Paul’s second journeyActs 15:36–18:22 · about AD 49–52Stop 7Stop 7 of 18Acts 16:12They came to 7About Stop 7');
    expect(text(html)).toContain('All 18 stops');
    expect(text(html)).not.toContain('Who went');
    expect(text(stopHtml(journey(), { ...look, stop: 11 }))).toContain('Stop 12 of 18Acts 17:15');
    // there's nothing before the first of them, and nothing after the last
    expect(stopHtml(journey(), { ...look, stop: 0 })).toMatch(/data-do="way:-1" disabled>.*data-do="way:1">/);
    expect(stopHtml(journey(), { ...look, stop: 17 })).toMatch(/data-do="way:-1">.*data-do="way:1" disabled>/);
  });
  it('has every stop on the whole page, each a way to go there, and who went', () => {
    const html = pageHtml(journey(), look);
    expect(html.match(/data-do="stop:\d+"/g)).toHaveLength(18);
    expect(html).toMatch(/data-do="stop:6" aria-current="step"/);
    expect(text(html)).toContain('Who wentPaul');
  });
  it('says what nobody is sure of, and which town a land stands for', () => {
    const [a, b] = journey().stops;
    expect(text(pageHtml(journey({ at: 0, stops: [{ ...a!, unsure: true }, { ...b!, stands: 'Corinth' }], more: 'Nobody can draw this way for certain.' }), { ...look, all: false }))).toMatch(/Stop 1 of 2 · nobody is sure where.*Nobody can draw this way for certain\./);
    expect(text(stopHtml(journey({ stops: [a!, { ...b!, stands: 'Corinth' }] }), { ...look, stop: 1 }))).toContain('most likely Corinth');
  });
  it('draws the line with the way to this stop in gold, and its pin larger', async () => {
    const map = await mapOfWay(journeyById('paul-2')!, [6]);
    const html = mapHtml(map, { level: 1, when: 'then' }, 7);
    expect(html).toContain('A line shows the way they went.');
    expect(html.match(/class="leg gold"/g)).toHaveLength(1);
    expect(html.match(/class="pin now"/g)).toHaveLength(1);
    // every leg but this one is ink, and none of the pins has a number
    expect(html.match(/class="leg"/g)).toHaveLength(map.levels[1]!.routes![0]!.legs.length - 1);
    expect(html).not.toMatch(/<i class="pin[^>]*>\d/);
    // where they set out from has no way to it
    expect(mapHtml(map, { level: 1, when: 'then' }, 1)).not.toContain('leg gold');
    expect(mapHtml(map, { level: 1, when: 'then' }, 1)).toContain('class="pin now"');
    // and a line nobody can be sure of is broken
    expect(html).not.toContain('way loose');
    expect(mapHtml(await mapOfWay(journeyById('exodus')!, [9]), { level: 1, when: 'then' }, 10)).toContain('way loose');
  });
  it('goes farther out for a stop that’s off the map, and stays as close as it was for one that’s on it', async () => {
    const map = await mapOfWay(journeyById('paul-2')!, [6]);
    const near = { level: 0, when: 'today' as const };
    expect([stopSeen(map.levels[0]!, 7), stopSeen(map.levels[0]!, 17)]).toEqual([true, false]);
    expect(viewOf(map, near, 6)).toEqual(near);
    expect(viewOf(map, near, 16)).toEqual({ level: 1, when: 'today' });
    for (let i = 0; i < 18; i++) expect(stopSeen(map.levels[1]!, i + 1)).toBe(true);
  });
  it('leads on from somebody’s page, and from a passage that’s on two of them', () => {
    const journeys = [{ id: 'paul-2', name: 'Paul’s second journey', stop: 7 }];
    const page = named({ facts: place(), journeys });
    expect(pageHtml(page, look)).toContain('{&#34;page&#34;:&#34;journey&#34;,&#34;journey&#34;:&#34;paul-2&#34;,&#34;stop&#34;:&#34;7&#34;}');
    // on a card it would be one thing more to look past
    expect(text(pageHtml(page, { ...look, all: false }))).not.toContain('Journeys');
    expect(pageHtml(journey({ also: [{ id: 'paul-3', name: 'Paul’s third journey' }] }), { ...look, all: false })).toContain('{&#34;page&#34;:&#34;journey&#34;,&#34;journey&#34;:&#34;paul-3&#34;,&#34;ref&#34;:&#34;Acts 16&#34;}');
  });
  it('is told from what an agent is still writing', () => {
    expect([saving('show_journey', {}), saving(undefined, { journey: 'exodus' })]).toEqual(['journey', 'journey']);
    expect(text(sketchHtml('journey', { ref: 'Acts 16' }))).toContain('Drawing the way in Acts 16…');
  });
});

describe('something dug up', () => {
  it('has its photo with who took it, what it means and the verse it has most to do with', () => {
    const html = pageHtml(find(), { ...look, all: false });
    expect(html).toContain('<img src="https://connect.example/finds/pilate-stone.webp" alt="A worn block with four lines of Latin" width="1100" height="1320" decoding="async">');
    // the name of whoever took it is the way to where it's from
    expect(html).toContain('data-do="photo">BRBurton, public domain</button>');
    expect(text(html)).toContain('Pilate went out to them');
    expect(text(html)).toContain('More about it');
    for (const later of ['Luke 3:1', 'Caesarea', 'Israel Museum', 'Who, where', 'How sure', 'Also']) expect(text(html)).not.toContain(later);
  });
  it('has the rest on its whole page, and leads on', () => {
    const html = pageHtml(find({ doubt: 'Nobody doubts it.', also: [{ id: 'caiaphas-ossuary', name: 'The Caiaphas Ossuary' }] }), look);
    expect(text(html)).toContain('Pontius Pilate was governor');
    expect(text(html)).toContain('How sureNobody doubts it.');
    expect(html).toContain('{&#34;page&#34;:&#34;named&#34;,&#34;which&#34;:&#34;Pilate@Mat.27.2&#34;}');
    expect(html).toContain('{&#34;page&#34;:&#34;find&#34;,&#34;which&#34;:&#34;caiaphas-ossuary&#34;}');
    expect(text(html)).toContain('Caesarea, in 1961');
    expect(text(html)).not.toContain('More about it');
  });
  it('says whose the photo is where there’s no way out to it', () => {
    const html = pageHtml(find(), { ...look, open: false });
    expect(html).toContain('<span class="by-whom">BRBurton, public domain</span>');
    expect(html).not.toContain('data-do="photo"');
  });
  it('is on the whole page of who and where it’s about', () => {
    const page = named({ finds: [{ id: 'pilate-stone', name: 'The Pilate Stone' }] });
    expect(pageHtml(page, look)).toContain('{&#34;page&#34;:&#34;find&#34;,&#34;which&#34;:&#34;pilate-stone&#34;}');
    expect(text(pageHtml(page, { ...look, all: false }))).not.toContain('Finds');
  });
  it('is told from what an agent is still writing', () => {
    expect(saving('show_find', {})).toBe('find');
    expect(text(sketchHtml('find', { name: 'Pilate Stone' }))).toContain('Finding Pilate Stone…');
    expect(text(sketchHtml('find', { ref: 'John 18' }))).toContain('Looking for what was found about John 18…');
  });
});

describe('somebody’s family on their card', () => {
  const beside = async (id: string): Promise<{ family: Family; page: NamedPage }> => {
    const all = await everyone();
    const x = all.find((p) => p.id === id)!;
    const tree = treeOf(x, all)!;
    return { family: { tree: slim(tree), line: lineIn(tree, all) }, page: named({ id, name: x.name }) };
  };
  it('is the one picture on it, with a few of them and a way to the rest', async () => {
    const { family, page } = await beside('David@Rut.4.17');
    const html = pageHtml(page, { ...look, all: false, family });
    expect(html).toContain('class="ft"');
    // the fan of the books waits for the whole page, and so do the verses
    expect(html).not.toContain('data-fan');
    expect(pageHtml(page, { ...look, family })).toContain('data-fan');
    expect(text(html)).toContain('Brothers and sistersEliab');
    const some = treeDrawing(family, 340, false, look);
    expect(some.under).toMatch(/Show \d+ more/);
    expect(some.under).toContain('The gold line leads to Jesus.');
    const every = treeDrawing(family, 340, true, look);
    expect(every.under).not.toContain('Show');
    expect(every.html).toContain('aria-label="Solomon, son"');
    expect(every.html.match(/<button/g)!.length).toBeGreaterThan(some.html.match(/<button/g)!.length);
    expect(every.high).toBeGreaterThan(some.high);
  });
  it('is only names where nothing can be turned to, and lists when the chat left the tree out', async () => {
    const { family, page } = await beside('David@Rut.4.17');
    expect(treeDrawing(family, 340, true, { ...look, turn: false }).html).not.toContain('<button');
    expect(text(pageHtml(page, { ...look, all: false }))).toContain('CousinMark');
  });
  it('has the way to the timeline for somebody with years', () => {
    const html = pageHtml(named({ facts: { what: 'person', when: 'About 740–685 BC', tribe: null, note: null, family: [] } }), look);
    expect(html).toContain('&#34;page&#34;:&#34;time&#34;,&#34;which&#34;:&#34;Barnabas@Act.4.36&#34;');
    expect(text(html)).toContain('TimeAbout 740–685 BC');
  });
});

describe('where else a chapter is heard', () => {
  it('has one pair at a time on a card, with what both say marked, and every one on the whole page', () => {
    const card = pageHtml(echoes(), { ...look, all: false });
    expect(text(card)).toContain('Psalm 22:18They divide my garmentsJohn 19:24My God, why?');
    expect(card).toContain('<mark>My God</mark>, why?');
    expect(text(card)).not.toContain('Luke 23:34');
    expect(text(card)).toContain('2 of 3');
    expect(text(card)).toContain('All 3 passages');
    expect(text(pageHtml(echoes(), { ...look, all: false, lit: 2 }))).toContain('Luke 23:34');
    const whole = pageHtml(echoes(), look);
    for (const ref of ['Mark 15:34', 'John 19:24', 'Luke 23:34']) expect(text(whole)).toContain(ref);
    // the one that's lit is marked in the list
    expect(whole.match(/data-here/g)).toHaveLength(1);
    expect(whole).not.toContain('data-do="echo:1"');
  });
  it('draws the lit one over the rest, and knows which one a finger is on', () => {
    const page = echoes();
    const svg = arcsDrawing(page, 1, 340);
    expect(svg.match(/class="arc[ "]/g)).toHaveLength(3);
    expect([...svg.matchAll(/class="(arc[^"]*)"/g)].at(-1)![1]).toBe('arc lit');
    expect(text(svg)).toContain('Psalm 22:18John 19:24');
    const top = /class="arc lit" d="M[\d.]+ ([\d.]+)C[\d.]+ [-\d.]+ ([\d.]+)/.exec(svg)!;
    expect(echoAt(page, 340, Number(top[2]), Number(top[1]) - 8)).not.toBeNull();
    expect(echoAt(page, 340, 0, 0)).toBeNull();
  });
  it('is told from what an agent is still writing', () => {
    expect([saving('show_timeline', {}), saving('show_echoes', {}), saving(undefined, { year: '701 BC' })]).toEqual(['time', 'echoes', 'time']);
    expect(text(sketchHtml('time', { name: 'Isaiah' }))).toContain('Finding when Isaiah lived…');
    expect(text(sketchHtml('echoes', { ref: 'Psalm 22' }))).toContain('Finding where else Psalm 22 is heard…');
  });
});
