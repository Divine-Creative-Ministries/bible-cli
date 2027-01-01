/** Sentences of a report, and what you mark and say about them. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { quotesFor, quotesIn } from '../src/reportWords.ts';

type Study = typeof import('../src/index.ts');
let s: Study;
beforeEach(async () => {
  vi.resetModules();
  s = await import('../src/index.ts');
  const { nodeHost } = await import('../src/node.ts');
  s.setHost(nodeHost(':memory:'));
});

const by = { kind: 'agent' as const, agent_id: 'agt_1', display_name: 'Claude' };
let made = Date.now() - 10_000;
async function report(body_md: string, replaces: string | null = null): Promise<string> {
  const id = s.ulid(++made);
  await s.applyChanges([{ rev: 1, type: 'research', id, gone: false, research: { id, title: 'Abide', summary: null, body_md, anchors: [], tags: [], method: null, conversation_url: null, source: by, created_at: made, blocks: null, replaces } } as never]);
  return id;
}

describe('sentences', () => {
  it('put together again are the paragraph, to the letter', () => {
    for (const p of [
      'One. Two!  Three?\nFour',
      'See v. 5, cf. 1 Cor. 13:4 and Ps. 23. Then rest.',
      'C. S. Lewis said so. “He did.” Did he? (Yes.) 12 went.',
      '**Abide** is *menō*. The word means “stay.” ἀγάπη comes next. חֶסֶד too.',
      '', ' ', 'No stop at all',
    ]) expect(s.sentences(p).join('')).toBe(p);
  });
  it('end where a reader would say they do', () => {
    const cut = (p: string) => s.sentences(p).map((x) => x.trim());
    expect(cut('See v. 5, cf. 1 Cor. 13:4 and Ps. 23. Then rest.')).toEqual(['See v. 5, cf. 1 Cor. 13:4 and Ps. 23.', 'Then rest.']);
    expect(cut('C. S. Lewis said so. “He did.” Did he? (Yes.) 12 went.')).toEqual(['C. S. Lewis said so.', '“He did.”', 'Did he?', '(Yes.)', '12 went.']);
    expect(cut('It appears 40 times in John, e.g. in 15:4. ἀγάπη is another.')).toEqual(['It appears 40 times in John, e.g. in 15:4.', 'ἀγάπη is another.']);
    expect(cut('He waited... and waited. Then he went.')).toEqual(['He waited... and waited.', 'Then he went.']);
    expect(cut('The *vine.* The branches.')).toEqual(['The *vine.*', 'The branches.']);
    expect(cut('It ends here. ')).toEqual(['It ends here.']);
  });
});

describe('a line to mark', () => {
  it('keeps its bold and italics when they run over several sentences', () => {
    expect(s.toMark('**Abide. Bear fruit.** Then *rest.*')).toEqual([
      { quote: 'Abide.', md: '**Abide.** ' },
      { quote: 'Bear fruit.', md: '**Bear fruit.** ' },
      { quote: 'Then rest.', md: 'Then *rest.*' },
    ]);
    expect(s.toMark('He said *stay. Remain.* So we do.').map((x) => x.md)).toEqual(['He said *stay.* ', '*Remain.* ', 'So we do.']);
  });
  it('leaves a star that means nothing alone', () => {
    for (const p of ['5 * 3 is 15. Then more.', 'See *this. And that.', 'No stop at all', '']) expect(s.toMark(p).map((x) => x.md).join('')).toBe(p);
  });
});

describe('marks', () => {
  it('are one color a sentence, and come off', async () => {
    const id = await report('Remain in him. Bear fruit.');
    await s.markReport(id, ['Remain in *him*. ', 'Bear fruit.'], 'amber');
    await s.markReport(id, ['Remain in him.'], 'sky');
    expect((await s.marksOn(id)).map((m) => [m.quote, m.color_key]).sort()).toEqual([['Bear fruit.', 'amber'], ['Remain in him.', 'sky']]);
    await s.markReport(id, ['Remain in him.'], null);
    expect((await s.marksOn(id)).map((m) => m.quote)).toEqual(['Bear fruit.']);
  });

  it('show on a later version, and can be changed there', async () => {
    const first = await report('Remain in him. Bear fruit.');
    const second = await report('Remain in him. Bear much fruit.', first);
    await s.markReport(first, ['Remain in him.', 'Bear fruit.'], 'amber');
    expect((await s.marksOn(second)).map((m) => m.quote).sort()).toEqual(['Bear fruit.', 'Remain in him.']);
    await s.markReport(second, ['Remain in him.'], 'rose');
    expect((await s.marksOn(first)).find((m) => m.quote === 'Remain in him.')!.color_key).toBe('rose');
    await s.markReport(second, ['Bear much fruit.'], 'sage');
    // what's only in the later one isn't on the first
    expect((await s.marksOn(first)).map((m) => m.quote)).not.toContain('Bear much fruit.');
  });

  it('and comments stop at the versions of one report', async () => {
    const [a, other] = [await report('One.'), await report('Another.')];
    const b = await report('One. Two.', a);
    await s.saveNote({ body_md: 'Yes!', type: 'observation', anchors: [], agent_visible: true, report: { id: a, quote: 'One.' } });
    await s.saveNote({ body_md: 'All of it', type: 'journal', anchors: [], agent_visible: true, report: { id: b, quote: null } });
    expect((await s.notesForReport(b)).map((n) => [n.body_md, n.quote])).toEqual([['Yes!', 'One.'], ['All of it', null]]);
    expect(await s.notesForReport(other)).toEqual([]);
    expect((await s.notesForReport(a)).length).toBe(1);
  });
});

describe('what agents get of it', () => {
  it('is the marks that are still in the report, and the words of a comment', async () => {
    const first = await report('Remain in him. Bear fruit.');
    const second = await report('Remain in him. Bear much fruit.', first);
    const told = Date.now() + 1;
    vi.useFakeTimers({ now: told + 5 });
    await s.markReport(first, ['Remain in him.', 'Bear fruit.'], 'amber');
    await s.saveNote({ body_md: 'I needed this.', type: 'observation', anchors: [], agent_visible: true, report: { id: first, quote: 'Remain in him.' }, spoken: true });
    const spoken = await s.saveNote({ body_md: '', type: 'observation', anchors: [], agent_visible: true, spoken: true });
    const up = await s.collectStudy(told);
    vi.useRealTimers();
    const of = (id: string) => up.find((r) => r.id === id)?.data;
    expect(of(first)).toEqual({ marks: expect.arrayContaining([{ quote: 'Remain in him.', color_key: 'amber', own: null }, { quote: 'Bear fruit.', color_key: 'amber', own: null }]) });
    expect(of(second)).toEqual({ marks: [{ quote: 'Remain in him.', color_key: 'amber', own: null }] });
    expect(up.find((r) => r.type === 'note' && r.data)!.data).toMatchObject({ body_md: 'I needed this.', spoken: true, research_id: first, quote: 'Remain in him.' });
    // a recording with no words yet has nothing for them to read
    expect(of(spoken)).toBeNull();
    // the sound isn't mentioned at all
    expect(JSON.stringify(up)).not.toContain('voice');
  });

  it('says so when a mark comes off', async () => {
    const id = await report('Remain in him.');
    await s.markReport(id, ['Remain in him.'], 'amber');
    const told = Date.now() + 1;
    vi.useFakeTimers({ now: told + 5 });
    await s.markReport(id, ['Remain in him.'], null);
    expect((await s.collectStudy(told)).find((r) => r.id === id)!.data).toEqual({ marks: [] });
    vi.useRealTimers();
  });
});

describe('the sentences someone means', () => {
  const all = quotesIn({ summary: 'It is about abiding.', body_md: '## The verb\n\n- **OBSERVED** It is *repeated* ten times. It is a command.\n- Another thing here.\n\nOnce.' });

  it('are what the page would mark, without how they’re set', () => {
    expect(all).toEqual(['It is about abiding.', 'The verb', 'It is repeated ten times.', 'It is a command.', 'Another thing here.']);
  });
  it('come from a report’s parts, and never from its verses', () => {
    const blocks = [{ type: 'text', text: 'He stays with them.' }, { type: 'passage', ref: 'John 15:4', note: 'The branch cannot.' }];
    expect(quotesIn({ body_md: 'He stays with them.\n\nJohn 15:4\n\nAbide in me, and I in you.\n\nThe branch cannot.', blocks })).toEqual(['He stays with them.', 'The branch cannot.']);
  });
  it.each([
    ['It is a command.', ['It is a command.']],
    ['- Another thing here.', ['Another thing here.']],
    ['It is **repeated** ten times. It is a command.', ['It is repeated ten times.', 'It is a command.']],
    ['repeated ten times', ['It is repeated ten times.']],
    ['ten times', []],
    ['He never said this at all.', []],
  ])('“%s”', (given, quotes) => expect(quotesFor(all, given)).toEqual(quotes));
});
