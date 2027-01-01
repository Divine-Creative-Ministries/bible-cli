import { beforeEach, describe, expect, it, vi } from 'vitest';
import { booksIn, markParts, readBlocks, type Change, type ReportBlock } from '@bible-cli/api-schema';
import { readBackup, restoreBackup } from '@/data/backup';
import { createQuestion, deleteQuestion, questionsAsked } from '@/data/questions';
import * as user from '@/data/user';

vi.mock('@/data/packs', () => ({ TRANSLATIONS: ['BSB', 'KJV', 'WEB', 'ASV'], isInstalled: () => true }));

const T = 1_790_000_000_000;
const claude = { kind: 'agent' as const, agent_id: 'agt_1', display_name: 'Claude' };
const id = (n: number) => `01HZZZZZZZZZZZZZZZZZZZZZ${String(n).padStart(2, '0')}`;
const at = { ref: 'John 15:4–5', start: 43_015_004, end: 43_015_005 };
const books = Array.from({ length: 66 }, (_, i) => (i === 42 ? 40 : 0));
const every: ReportBlock[] = [
  { type: 'text', heading: 'Seen', label: 'observed', text: 'Ten times.' },
  { type: 'idea', text: 'Stay.', at },
  { type: 'scripture', at, translation: 'KJV', mark: ['abide'], note: 'Twice.' },
  { type: 'compare', at, translations: ['BSB', 'KJV'] },
  { type: 'word', word: { strongs: 'G3306', lemma: 'μένω', translit: 'menō', gloss: 'to stay', total: 40, books }, at },
  { type: 'outline', items: [{ at, text: 'a' }, { at, text: 'b' }] },
  { type: 'thread', items: [{ at, text: 'a' }, { at, text: 'b' }] },
  { type: 'table', columns: ['', 'x'], rows: [['1', '2']] },
  { type: 'questions', items: [{ text: 'Where?' }] },
];
const report = (n: number, more: object = {}, created_at = T + n): Change => ({
  rev: n, type: 'research', id: id(n), gone: false,
  research: { id: id(n), source: claude, created_at, title: `Report ${n}`, summary: null, body_md: 'Ten times.', anchors: [{ start: at.start, end: at.end }], tags: [], method: null, conversation_url: null, question_id: null, blocks: every, replaces: null, ...more },
});

beforeEach(() => user.deleteAllLocalData());

describe('a report in the journal', () => {
  it('keeps every part, and comes back whole from a backup', async () => {
    expect(await user.applyChanges([report(1)])).toMatchObject([{ kind: 'research', report: true }]);
    expect((await user.getResearch(id(1)))!.blocks).toEqual(every);
    const file = JSON.stringify(await user.exportAll());
    await user.deleteAllLocalData();
    await restoreBackup(readBackup(file));
    expect((await user.getResearch(id(1)))!.blocks).toEqual(every);
  });

  it('research that’s only text has none', async () => {
    expect(await user.applyChanges([report(1, { blocks: null })])).not.toHaveProperty('0.report');
    expect((await user.getResearch(id(1)))!.blocks).toBeNull();
  });

  it('a new version takes the old one’s place in the list, and leads back to it', async () => {
    await user.applyChanges([report(1), report(2, { replaces: id(1) }), report(3)]);
    expect((await user.listResearch()).map((r) => r.title)).toEqual(['Report 3', 'Report 2']);
    expect(await user.researchVersions(id(2))).toEqual({ earlier: id(1), newer: null });
    expect(await user.researchVersions(id(1))).toEqual({ earlier: null, newer: id(2) });
  });

  it('deleting the new version brings the old one back', async () => {
    await user.applyChanges([report(1), report(2, { replaces: id(1) })]);
    await user.deleteResearch(id(2));
    expect((await user.listResearch()).map((r) => r.title)).toEqual(['Report 1']);
    expect(await user.researchVersions(id(1))).toEqual({ earlier: null, newer: null });
  });

  it('one that says it replaces itself still shows', async () => {
    await user.applyChanges([report(1, { replaces: id(1) })]);
    expect(await user.listResearch()).toHaveLength(1);
    expect(await user.researchVersions(id(1))).toEqual({ earlier: null, newer: null });
  });
});

describe('parts read back from anywhere', () => {
  it('drops nothing it knows', () => {
    expect(readBlocks(JSON.parse(JSON.stringify(every)))).toEqual(every);
  });

  it('says so where a part can’t be drawn, instead of leaving a hole', () => {
    expect(readBlocks([{ type: 'map', heading: 'Paul’s road' }, every[1], { type: 'word', word: { strongs: 'G1', lemma: 'x', total: 1, books: [1] } }, null])).toEqual([
      { type: 'text', heading: 'Paul’s road', text: 'This part needs a newer version of Bible CLI.' },
      every[1],
      { type: 'text', text: 'This part needs a newer version of Bible CLI.' },
      { type: 'text', text: 'This part needs a newer version of Bible CLI.' },
    ]);
  });

  it.each([[null], ['x'], [[]], [[{ type: 'map' }]], [[{ type: 'scripture', at: { ref: 'x', start: 5, end: 9 } }]], [[{ type: 'table', columns: ['a', 'b'], rows: [['1']] }]]])('is no report when there’s nothing to draw: %j', (x) => {
    expect(readBlocks(x)).toBeNull();
  });

  it('a broken report in a backup still brings its text', () => {
    const row = { id: id(1), title: 'x', body_md: 'y', blocks: '{oops', created_at: T, updated_at: T };
    expect(readBackup(JSON.stringify({ format: 'bible-cli-export', version: 1, research: [row] })).research[0]).toMatchObject({ body_md: 'y', blocks: null, replaces: null });
  });
});

it('lights the books it’s about, right across a long passage', () => {
  const lit = booksIn([{ start: 43_015_001, end: 43_015_011 }, { start: 1_001_001, end: 5_034_012 }]).flatMap((n, i) => (n ? [i + 1] : []));
  expect(lit).toEqual([1, 2, 3, 4, 5, 43]);
});

it('marks whole words, in any case, and longer phrases first', () => {
  expect(markParts('Remain in Me; those remaining remain.', ['remain'])).toEqual(['', 'Remain', ' in Me; those remaining ', 'remain', '.']);
  expect(markParts('steadfast love, love', ['love', 'steadfast love'])).toEqual(['', 'steadfast love', ', ', 'love', '']);
  expect(markParts('a (b)', ['(b'])).toEqual(['a ', '(b', ')']);
  expect(markParts('as it was', [' '])).toEqual(['as it was']);
});

it('knows which of a report’s questions you’ve taken up', async () => {
  const mine = await createQuestion({ text: 'Where? ', anchors: [] });
  expect(await questionsAsked(['Where?', 'When?'])).toEqual(new Map([['Where?', mine]]));
  await deleteQuestion(mine);
  expect(await questionsAsked(['Where?'])).toEqual(new Map());
  expect(await questionsAsked([])).toEqual(new Map());
});
