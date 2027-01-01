import { describe, expect, it } from 'vitest';
import { WIDGET_BLOCK_TYPES, WIDGET_DOES, WIDGET_INPUT, WIDGET_LIMITS } from '@bible-cli/api-schema';
import type { Lookup } from '../src/report.ts';
import { UpstreamError } from '../src/upstream.ts';
import { ValidationError } from '../src/validate.ts';
import { checkWidget, widgetWords } from '../src/widget.ts';

const vine = { ref: 'John 15:5', start: 43_015_005, end: 43_015_005 };
const one = (block: Record<string, unknown>, more: Record<string, unknown> = {}) => ({ name: 'A widget', blocks: [block], ...more });

describe('a widget an agent designed', () => {
  it('has its passages read and named, and keeps only what it uses', () => {
    expect(checkWidget(one({ type: 'verse', ref: 'jn 15:5', learn: true, text: 'I am the wine', colour: 'red' }, { name: ' Vine ', look: 'sage', replaces: 'wgt_1' }))).toEqual({
      name: 'Vine', look: 'sage', blocks: [{ type: 'verse', at: vine, learn: true }], replaces: 'wgt_1', places: [vine],
    });
    expect(checkWidget({ blocks: [{ type: 'verses', refs: ['John 15:5', 'Phil 4:6-7'], label: 'Peace' }, { type: 'verse', ref: 'John 15:5' }] })).toMatchObject({
      name: 'Peace', look: 'paper', replaces: null, places: [{ ref: 'John 15:5' }, { ref: 'Philippians 4:6–7' }],
    });
    expect(checkWidget(one({ type: 'countdown', date: '2027-03-28', label: 'Easter' })).blocks).toEqual([{ type: 'countdown', label: 'Easter', to: '2027-03-28' }]);
    expect(checkWidget(one({ type: 'question' })).blocks).toEqual([{ type: 'question', question_id: null }]);
    expect(checkWidget({ blocks: [{ type: 'buttons', buttons: [{ does: 'listen', ref: 'Psalm 23' }, { does: 'record', name: 'Sermon' }] }] })).toMatchObject({
      name: 'My buttons', blocks: [{ buttons: [{ does: 'listen', at: { ref: 'Psalm 23' } }, { does: 'record', name: 'Sermon' }] }], places: [],
    });
    expect(checkWidget(one({ type: 'verse', ref: 'Psalm 117' })).places[0]).toEqual({ ref: 'Psalm 117', start: 19_117_001, end: 19_117_002 });
  });

  it.each([
    ['nothing in it', { name: 'x', blocks: [] }, 'at least one part'],
    ['a part we don’t draw', one({ type: 'html', text: '<b>' }), 'blocks[0].type must be one of'],
    ['a color we don’t have', one({ type: 'question' }, { look: 'hotpink' }), "'look' must be one of"],
    ['a reference that isn’t one', one({ type: 'verse', ref: 'Hezekiah 3:1' }), 'is not a Bible reference'],
    ['a whole chapter', one({ type: 'verse', ref: 'Romans 8' }), 'too long for a widget'],
    ['a passage over two chapters', one({ type: 'verse', ref: 'John 14:31-15:1' }), 'too long for a widget'],
    ['a verse a day with one verse', one({ type: 'verses', refs: ['John 15:5'] }), 'at least two passages'],
    ['an empty list', one({ type: 'list', items: [] }), 'needs at least one'],
    ['a day that doesn’t exist', one({ type: 'countdown', date: '2027-02-30', label: 'x' }), 'not a day in the calendar'],
    ['a countdown to nothing', one({ type: 'countdown', date: '2027-02-28' }), 'label is required'],
    ['learn as a word', one({ type: 'verse', ref: 'John 15:5', learn: 'yes' }), 'true or false'],
    ['four parts', { name: 'x', blocks: Array.from({ length: 4 }, () => ({ type: 'question' })) }, 'the limit is 3'],
    ['too many words', one({ type: 'words', text: 'a'.repeat(WIDGET_LIMITS.words + 1) }), 'the limit is'],
    ['an odd id', one({ type: 'question', question_id: '../x' }), 'is not an id'],
    ['an odd id for a note', one({ type: 'note', note_id: '../x' }), 'is not an id'],
    ['a color nothing’s highlighted in', one({ type: 'highlight', color: 'gold' }), 'color must be one of: amber'],
    ['a word with no number', one({ type: 'word', strongs: 'meno' }), "not a Strong's number"],
    ['a card with one side', one({ type: 'cards', cards: [{ front: 'x' }] }), 'cards[0].back is required'],
    ['a button that does nothing we know', one({ type: 'buttons', buttons: [{ does: 'delete' }] }), 'does must be one of'],
    ['a passage for a button that has no use for it', one({ type: 'buttons', buttons: [{ does: 'search', ref: 'John 15' }] }), 'ref is only for read and listen'],
    ['a passage for a button under a name we don’t know', one({ type: 'buttons', buttons: [{ does: 'listen', at: 'John 15' }] }), '"at" can\'t be used'],
    ['five buttons', one({ type: 'buttons', buttons: WIDGET_DOES.slice(0, 5).map((does) => ({ does })) }), 'the limit is 4'],
  ])('is refused with a reason when there’s %s', (_, args, why) => {
    expect(() => checkWidget(args)).toThrow(ValidationError);
    expect(() => checkWidget(args)).toThrow(why);
  });

  it('can use every field the tool lists', () => {
    // the schema agents read, and the checks here, must not drift apart
    const all = [
      { type: 'verse', ref: 'John 15:5', learn: true }, { type: 'verses', refs: ['John 15:5', 'John 15:6'], label: 'x' }, { type: 'words', text: 'x', by: 'y' },
      { type: 'list', title: 'x', items: ['y'] }, { type: 'countdown', date: '2027-01-01', label: 'x', yearly: true }, { type: 'question', question_id: 'qst_1' },
      { type: 'highlight', color: 'rose' }, { type: 'note', note_id: 'nte_1' }, { type: 'plan', plan_id: 'pln_1' }, { type: 'resume' }, { type: 'word', strongs: 'G3306', ref: 'John 15:4' },
      { type: 'cards', label: 'x', cards: [{ front: 'x', back: 'y' }] }, { type: 'buttons', buttons: [{ does: 'read', ref: 'John 15', name: 'x' }] },
    ];
    expect(all.map((b) => b.type)).toEqual(WIDGET_BLOCK_TYPES);
    expect(new Set(all.flatMap(Object.keys))).toEqual(new Set(Object.keys(WIDGET_INPUT.blocks.items.properties)));
    for (const b of all) expect(checkWidget(one(b)).blocks[0]!.type).toBe(b.type);
  });
});

describe('its words', () => {
  const psalm = { ref: 'Psalm 23:1', start: 19_023_001, end: 19_023_001 };
  const look: Lookup = async (tool, args) => {
    if (args.ref === 'John 15:5') throw new UpstreamError('down');
    return { passages: [{ translation: args.translation, verses: [{ verse_id: 19_023_001, text: 'A Psalm of David. The LORD is my shepherd; I shall not want.' }] }] };
  };
  it('come from the Bible, set the way the phone sets them', async () => {
    expect(await widgetWords(look, [psalm], 'BSB')).toEqual({ '19023001-19023001': 'The LORD is my shepherd; I shall not want.' });
  });
  it('are left out when they can’t be had, so its reference shows', async () => {
    expect(await widgetWords(look, [vine, psalm], null)).toEqual({ '19023001-19023001': 'The LORD is my shepherd; I shall not want.' });
  });
});
