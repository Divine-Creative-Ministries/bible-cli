import { describe, expect, it } from 'vitest';
import { reportMarkdown, REPORT_INPUT, REPORT_LIMITS, type Report } from '@bible-cli/api-schema';
import { asResearch, fillReport, fromResearch, sketchReport, type Lookup } from '../src/report.ts';
import { UpstreamError } from '../src/upstream.ts';
import { ValidationError } from '../src/validate.ts';

/** Stands in for the Scripture server, and remembers what it was asked. */
function bible() {
  const asked: string[] = [];
  const look: Lookup = async (tool, args) => {
    asked.push(`${tool} ${Object.values(args).join(' ')}`);
    if (tool === 'passage') {
      const ref = String(args.ref);
      const verses = ref === 'Psalm 119:1–60' ? Array.from({ length: 60 }, (_, i) => ({ verse_id: 19119001 + i, text: 'Blessed.' })) : [{ verse_id: 43015004, text: 'Remain in Me.' }];
      return { passages: String(args.translation).split(',').map((translation) => ({ translation, verses })) };
    }
    if (args.strongs === 'G9999' || args.query === 'G9999') return { error: 'not found' };
    if (tool === 'frequency') return { total: 118, distribution: [{ group: 'John', count: 40 }, { group: '1 John', count: 24 }, { group: 'Genesis', count: 1 }] };
    return { results: [{ lexicon_entries: [{ lemma: 'μ\u1F73νω', translit: 'menō', short_gloss: 'to stay' }] }] };
  };
  return { look, asked };
}
const one = (block: Record<string, unknown>, more: Record<string, unknown> = {}) => ({ title: 'A report', refs: ['John 15:4'], blocks: [block], ...more });

describe('what an agent sends for a report', () => {
  it('has its references read, named and collected', () => {
    const { report, blocks } = sketchReport({ title: ' Abide ', blocks: [{ type: 'scripture', ref: 'jn 15:4-5' }, { type: 'thread', items: [{ ref: 'John 15:1', text: 'vine' }, { ref: 'Ps 80:8', text: 'vine' }] }, { type: 'scripture', ref: 'John 15:4-5', translation: 'KJV' }] });
    expect(report).toMatchObject({ title: 'Abide', refs: ['John 15:4–5', 'John 15:1', 'Psalm 80:8'], anchors: [{ start: 43015004, end: 43015005 }, { start: 43015001, end: 43015001 }, { start: 19080008, end: 19080008 }] });
    expect(blocks[0]).toEqual({ type: 'scripture', at: { ref: 'John 15:4–5', start: 43015004, end: 43015005 }, translation: 'BSB' });
  });

  it('can be about something other than a passage', () => {
    expect(sketchReport({ title: 'Leading a group', blocks: [{ type: 'text', text: 'Start on time.' }] }).report).toMatchObject({ anchors: [], refs: [] });
  });

  it.each([
    ['no title', { blocks: [{ type: 'idea', text: 'x' }] }, "'title' is required"],
    ['nothing in it', { title: 'x', blocks: [] }, 'at least one part'],
    ['a part we don’t draw', one({ type: 'video', text: 'x' }), 'blocks[0].type must be one of'],
    ['a reference that isn’t one', one({ type: 'scripture', ref: 'Hezekiah 3:1' }), 'is not a Bible reference'],
    ['a word with no number', one({ type: 'word', strongs: 'agape' }), 'is not a Strong’s number'.replace('’', "'")],
    ['a translation we don’t have', one({ type: 'scripture', ref: 'John 1:1', translation: 'NIV' }), "isn't here"],
    ['one version to compare', one({ type: 'compare', ref: 'John 1:1', translations: ['BSB'] }), 'at least two to compare'],
    ['a whole book printed', one({ type: 'scripture', ref: 'Romans 1-16' }), 'too long to print'],
    ['a thread that goes nowhere', one({ type: 'thread', items: [{ ref: 'John 1:1', text: 'x' }] }), 'needs at least 2'],
    ['a stop with no passage', one({ type: 'outline', items: [{ text: 'x' }, { text: 'y' }] }), 'items[0].ref is required'],
    ['a row that doesn’t fit', one({ type: 'table', columns: ['a', 'b'], rows: [['1']] }), 'has 1 cells'],
    ['two main ideas', { title: 'x', refs: ['John 1:1'], blocks: [{ type: 'idea', text: 'a' }, { type: 'idea', text: 'b' }] }, 'Use idea once'],
    ['an odd id', one({ type: 'idea', text: 'x' }, { replaces: '../x' }), 'is not an id'],
    ['far too much', { title: 'x', refs: ['John 1:1'], blocks: Array.from({ length: 20 }, () => ({ type: 'text', text: 'a'.repeat(3900) })) }, 'too long'],
  ])('is refused with a reason when there’s %s', (_, args, why) => {
    expect(() => sketchReport(args)).toThrow(ValidationError);
    expect(() => sketchReport(args)).toThrow(why);
  });

  it('may leave the corner of a table empty', () => {
    expect(sketchReport(one({ type: 'table', columns: ['', 'Then', 'Now'], rows: [['Where', 'Egypt', '']] })).blocks[0]).toMatchObject({ columns: ['', 'Then', 'Now'], rows: [['Where', 'Egypt', '']] });
  });

  it('can use every field the tool lists', () => {
    // the schema agents read, and the checks here, must not drift apart
    const fields = Object.keys(REPORT_INPUT.blocks.items.properties);
    expect(fields.sort()).toEqual(['columns', 'heading', 'items', 'label', 'mark', 'note', 'ref', 'rows', 'strongs', 'text', 'translation', 'translations', 'type'].sort());
  });
});

describe('what we fill in', () => {
  it('takes a word’s facts from the server, never from the agent', async () => {
    const { look } = bible();
    const { report } = await fillReport(look, one({ type: 'word', strongs: 'g03306', word: { total: 9000 }, total: 9000 }));
    const block = report.blocks[0]!;
    expect(block).toMatchObject({ type: 'word', word: { strongs: 'G3306', lemma: 'μ\u03ADνω', translit: 'menō', gloss: 'to stay', total: 118 } });
    if (block.type !== 'word') throw new Error();
    expect([block.word.books[0], block.word.books[42], block.word.books[61], block.word.books.length]).toEqual([1, 40, 24, 66]);
  });

  it('asks once for each passage, with every translation it needs', async () => {
    const { look, asked } = bible();
    const { passages } = await fillReport(look, { title: 'x', blocks: [{ type: 'scripture', ref: 'John 15:4' }, { type: 'compare', ref: 'John 15:4', translations: ['BSB', 'KJV'] }] });
    expect(asked).toEqual(['passage John 15:4 BSB,KJV']);
    expect(Object.keys(passages).sort()).toEqual(['43015004-43015004-BSB', '43015004-43015004-KJV']);
  });

  it('says so when a number has no word, or a passage is too long', async () => {
    const { look } = bible();
    await expect(fillReport(look, one({ type: 'word', strongs: 'G9999' }))).rejects.toThrow('G9999 isn\'t used');
    await expect(fillReport(look, one({ type: 'scripture', ref: 'Psalm 119:1-60' }))).rejects.toThrow(`at most ${REPORT_LIMITS.verses} verses`);
  });

  it('fails as an outage, not as the agent’s mistake, when the server is down', async () => {
    const down: Lookup = async () => Promise.reject(new UpstreamError('down'));
    await expect(fillReport(down, one({ type: 'word', strongs: 'G3306' }))).rejects.toBeInstanceOf(UpstreamError);
  });
});

describe('a report kept as research', () => {
  it('comes back the same', async () => {
    const { look } = bible();
    const made = await fillReport(look, one({ type: 'word', strongs: 'G3306', note: 'Stay.' }, { summary: 'S', tags: ['abide'], sources: ['Interlinear', 'Lexicon'], replaces: 'res_1' }));
    const kept = asResearch(made);
    expect(kept).toMatchObject({ replaces: 'res_1', method: 'Interlinear\nLexicon', body_md: 'μένω (menō), G3306, “to stay”, 118 times in 3 books\n\nStay.' });
    const back = fromResearch({ ...kept, anchors: made.report.anchors, refs: made.report.refs });
    expect(back).toEqual<Report>(made.report);
  });

  it('research written as plain text opens as a report too', () => {
    expect(fromResearch({ title: 'Old', body_md: '# Notes', tags: [], method: null }).blocks).toEqual([{ type: 'text', text: '# Notes' }]);
  });

  it('reads well as Markdown', () => {
    const at = { ref: 'John 15:4', start: 43015004, end: 43015004 };
    const blocks: Report['blocks'] = [
      { type: 'text', heading: 'Seen', label: 'pattern', text: 'Twice.' },
      { type: 'scripture', at, translation: 'BSB' },
      { type: 'table', columns: ['a|b', 'c'], rows: [['1\n2', '3']] },
      { type: 'questions', items: [{ at, text: 'Where?' }] },
    ];
    const verse = { '43015004-43015004-BSB': { ref: 'John 15:4', translation: 'BSB', verses: [{ id: 43015004, text: 'Remain in Me.' }] } };
    expect(reportMarkdown(blocks, verse)).toBe('## Seen\n\nPATTERN: Twice.\n\n> Remain in Me.\n> John 15:4, BSB\n\n| a\\|b | c |\n| --- | --- |\n| 1 2 | 3 |\n\n1. John 15:4: Where?');
    expect(reportMarkdown(blocks)).toContain('John 15:4 (BSB)');
  });
});
