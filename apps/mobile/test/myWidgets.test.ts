import appJson from '../app.json';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { covered, dayNumber, daysTo, drawWidget, markOn, readWidgetBlocks, WIDGET_BLOCK_TYPES, WIDGET_COLORS, WIDGET_LOOKS, widgetLines, widgetName, type Change, type WidgetBlock } from '@bible-cli/api-schema';
import { readBackup, restoreBackup } from '@/data/backup';
import { createQuestion } from '@/data/questions';
import * as user from '@/data/user';
import { addPlaces, blockOf, blocksOf, editCard, newPart, PART_KINDS, partOf, placesFor, settle } from '@/lib/widgetDraft';
import { mineChoices, mineDays, mineTimeline, NEWEST, stoppedAt } from '@/widgets/build';
import { plainFace, plainFits } from '@/widgets/plain';

vi.mock('@/data/packs', () => ({ TRANSLATIONS: ['BSB', 'KJV', 'WEB', 'ASV'], isInstalled: () => true }));

const T = 1_790_000_000_000;
const DAY = dayNumber('2026-12-23');
const id = (n: number) => `01HZZZZZZZZZZZZZZZZZZZZZ${String(n).padStart(2, '0')}`;
const vine = { ref: 'John 15:5', start: 43_015_005, end: 43_015_005 };
const peace = { ref: 'Philippians 4:6–7', start: 50_004_006, end: 50_004_007 };
const wept = { ref: 'John 11:35', start: 43_011_035, end: 43_011_035 };
const VINE = 'I am the vine and you are the branches. The one who remains in Me, and I in him, will bear much fruit. For apart from Me you can do nothing.';
const look = { day: DAY, words: () => VINE, question: () => null };
const LOVE = { type: 'word', strongs: 'G26', word: 'ἀγάπη', say: 'agápē', means: 'love' } as const;
const psalm = { ref: 'Psalm 23', start: 19_023_000, end: 19_023_999 };
type Part = ReturnType<typeof drawWidget>['parts'][number];
const draw = (blocks: WidgetBlock[], over: object = {}) => drawWidget({ name: 'x', look: 'paper', blocks }, { ...look, ...over });
const made = (n: number, more: object = {}, created_at = T + n): Change => ({
  rev: n, type: 'widget', id: id(n), gone: false,
  widget: { id: id(n), source: { kind: 'agent', agent_id: 'agt_1', display_name: 'Claude' }, created_at, name: `Widget ${n}`, look: 'sky', blocks: [{ type: 'verse', at: vine }], replaces: null, ...more },
});

beforeEach(() => user.deleteAllLocalData());

describe('a design', () => {
  it('is read back whole, and what can’t be drawn is left out', () => {
    const every: WidgetBlock[] = [{ type: 'verse', at: vine, learn: true }, { type: 'verses', label: 'Peace', places: [vine, peace], learn: true }, { type: 'words', text: 'Be still.', by: 'Mom' }];
    expect(readWidgetBlocks(every)).toEqual(every);
    expect(readWidgetBlocks([{ type: 'countdown', label: 'Easter', to: '2027-03-28', yearly: true }, { type: 'question', question_id: null }])).toHaveLength(2);
    expect(readWidgetBlocks([{ type: 'hologram' }, { type: 'verse', at: { ref: 'x', start: 5, end: 1 } }, { type: 'countdown', label: 'Never', to: '2027-02-30' }, { type: 'list', items: ['  '] }])).toBeNull();
    // ticked by its words, so each thing is on the list once
    expect(readWidgetBlocks([{ type: 'list', items: ['Anna', 'Anna ', 'Ben'] }])).toEqual([{ type: 'list', items: ['Anna', 'Ben'] }]);
    expect(readWidgetBlocks(Array.from({ length: 9 }, () => ({ type: 'words', text: 'a' })))).toHaveLength(3);
  });

  it('can be made of pieces of the app too, and what each one can’t do without is asked for', () => {
    const each: WidgetBlock[] = [
      { type: 'highlight', color: 'sage' }, { type: 'highlight' }, { type: 'note', note_id: null }, { type: 'plan', plan_id: id(3) }, { type: 'resume' }, { ...LOVE, at: vine },
      { type: 'cards', label: 'Greek', cards: [{ front: 'ἀγάπη', back: 'love' }] }, { type: 'buttons', buttons: [{ does: 'listen', at: psalm, name: 'Tonight' }, { does: 'ask' }] },
    ];
    for (const b of each) expect(readWidgetBlocks([b]), b.type).toEqual([b]);
    const one = (b: object) => readWidgetBlocks([b])?.[0] ?? null;
    expect(one({ type: 'highlight', color: 'puce' })).toEqual({ type: 'highlight' });
    expect(one({ type: 'word', strongs: 'love', word: 'ἀγάπη' })).toBeNull();
    expect(one({ type: 'cards', cards: [{ front: 'one side only' }] })).toBeNull();
    expect(one({ type: 'buttons', buttons: [{ does: 'erase everything' }] })).toBeNull();
    // only reading and listening go to a passage
    expect(one({ type: 'buttons', buttons: [{ does: 'ask', at: psalm }] })).toEqual({ type: 'buttons', buttons: [{ does: 'ask' }] });
    expect(one({ type: 'buttons', buttons: Array.from({ length: 9 }, () => ({ does: 'ask' })) })).toMatchObject({ buttons: { length: 4 } });
  });

  it('has a name and a line of plain words for each part', () => {
    expect(widgetName([{ type: 'verse', at: vine }])).toBe('John 15:5');
    expect(widgetName([{ type: 'countdown', label: 'Easter', to: '2027-03-28' }])).toBe('Easter');
    expect(widgetLines([{ type: 'verse', at: vine, learn: true }, { type: 'list', title: 'Pray for', items: ['Anna', 'Ben'] }, { type: 'countdown', label: 'Easter', to: '2027-03-28' }])).toEqual([
      'John 15:5, first letters only until it’s tapped', 'Pray for: Anna, Ben', 'Days until Easter, March 28, 2027',
    ]);
  });
});

describe('what it shows', () => {
  it('covers all but the first letter of each word', () => {
    expect(covered('Jesus wept.')).toBe('J____ w___.');
    expect(covered('“Don’t fear,” He said')).toBe('“D____ f___,” H_ s___');
    expect(covered('Ἐν ἀρχῇ')).toBe('Ἐ_ ἀ___');
    expect(draw([{ type: 'verse', at: vine, learn: true }]).parts[0]).toMatchObject({ kind: 'verse', text: VINE, cover: covered(VINE) });
    expect(draw([{ type: 'verse', at: vine }]).parts[0]).toMatchObject({ cover: '' });
    expect(draw([{ type: 'verses', places: [vine, vine], learn: true }]).parts[0]).toMatchObject({ cover: covered(VINE) });
  });

  it('shows a passage whole or not at all, at the size that fits', () => {
    const fit = (text: string, n = 1) => (draw(Array.from({ length: n }, () => ({ type: 'verse', at: vine })), { words: () => text }).parts[0] as { fit: Record<string, number> }).fit;
    expect(fit('Jesus wept.')).toEqual({ small: 20, medium: 23, large: 40 });
    const f = fit(VINE);
    expect(f.small).toBe(0);
    expect(f.medium).toBeGreaterThanOrEqual(12);
    expect(f.large).toBeGreaterThan(f.medium!);
    // half of Medium is no wider than Small
    expect(fit(VINE, 2).medium).toBe(0);
    expect(fit('')).toEqual({ small: 0, medium: 0, large: 0 });
  });

  it('shows a different passage each day, and every one before any comes back', () => {
    const places = [vine, peace, wept];
    const shown = Array.from({ length: 6 }, (_, i) => (draw([{ type: 'verses', places }], { day: DAY + i }).parts[0] as { ref: string }).ref);
    const rounds = (DAY % 3 === 0 ? [shown.slice(0, 3)] : [shown.slice(3 - (DAY % 3), 6 - (DAY % 3))]);
    for (const r of rounds) expect(new Set(r).size).toBe(3);
    for (let i = 1; i < shown.length; i++) expect(shown[i]).not.toBe(shown[i - 1]);
  });

  it('counts days in the calendar, not hours', () => {
    const days = (to: string, on: string, yearly = false) => daysTo(to, yearly, dayNumber(on));
    expect(days('2027-03-28', '2026-12-23')).toBe(95);
    expect(days('2026-12-25', '2026-12-25')).toBe(0);
    expect(days('2026-12-20', '2026-12-23')).toBe(-3);
    expect(days('2019-12-25', '2026-12-26', true)).toBe(364);
    expect(days('2019-12-25', '2026-12-25', true)).toBe(0);
    expect(days('2024-02-29', '2027-01-29', true)).toBe(30);
    expect(days('2024-02-29', '2028-01-31', true)).toBe(29);
    const line = (to: string) => draw([{ type: 'countdown', label: 'the retreat', to }]).parts[0];
    expect(line('2026-12-24')).toEqual({ kind: 'days', big: '1', line: 'day until the retreat' });
    expect(line('2026-12-23')).toEqual({ kind: 'days', big: 'Today', line: 'the retreat' });
    expect(line('2026-12-20')).toEqual({ kind: 'days', big: '3', line: 'days since the retreat' });
  });

  it('brings back each highlight in turn, in its own color', () => {
    const marks = [
      { start: 43_015_005, end: 43_015_005, color: 'amber' as const, label: 'Promise' }, { start: 50_004_006, end: 50_004_007, color: 'sky' as const, label: 'Prayer' },
      { start: 19_023_001, end: 19_023_006, color: 'sage' as const, label: 'Rest' },
    ];
    const name = (start: number, end: number) => placesFor(start, end)[0]!.ref;
    const shown = Array.from({ length: 21 }, (_, i) => markOn(marks, DAY + i, name)!);
    expect(new Set(shown.map((m) => m.label)).size).toBe(3);
    // a long one is one of its verses at a time, never a wall of text
    const rest = new Set(shown.filter((m) => m.label === 'Rest').map((m) => m.at.ref));
    expect(rest.size).toBeGreaterThan(3);
    for (const ref of rest) expect(ref).toMatch(/^Psalm 23:[1-6]$/);
    // however they were read out of the database, it's the same one
    expect(markOn([...marks].reverse(), DAY, name)).toEqual(shown[0]);
    expect(markOn([], DAY, name)).toBeNull();
    expect(draw([{ type: 'highlight' }], { highlight: () => ({ at: vine, color: 'amber', label: 'Promise' }) }).parts[0]).toMatchObject({ kind: 'verse', text: VINE, ref: 'John 15:5', label: 'Promise', mark: '#f4b13e' });
  });

  it('says why when there’s nothing to show, and tells that from not being allowed to know', () => {
    const says = (b: WidgetBlock, over: object) => (draw([b], over).parts[0] as { text: string }).text;
    expect(says({ type: 'highlight' }, { highlight: () => null })).toBe('No highlights yet');
    expect(says({ type: 'highlight', color: 'sage' }, { highlight: () => null })).toBe('Nothing in this color yet');
    expect(says({ type: 'note', note_id: null }, { note: () => null })).toBe('No notes yet');
    expect(says({ type: 'plan', plan_id: id(2) }, { plan: () => null })).toBe('This plan isn’t here');
    for (const b of [{ type: 'highlight' }, { type: 'note', note_id: null }, { type: 'plan', plan_id: null }, { type: 'resume' }] as WidgetBlock[]) expect(draw([b]).parts[0], b.type).toMatchObject({ kind: 'question', line: 'It’s filled in on your phone' });
  });

  it('shows a word as large as fits, and opens it where it’s used', () => {
    const word = (b: object) => draw([{ ...LOVE, ...b }]).parts[0] as { url: string; line: string; fit: Record<string, number> };
    expect(word({})).toMatchObject({ kind: 'word', word: 'ἀγάπη', say: 'agápē', means: 'love', line: 'G26', url: 'biblecli://lexicon?q=G26' });
    expect(word({ at: vine })).toMatchObject({ line: 'John 15:5', url: 'biblecli://read/43015005?to=43015005&look=interlinear&word=G26' });
    // vowel points take no room of their own
    expect(word({ word: 'חֶסֶד' }).fit.small).toBe(word({ word: 'חסד' }).fit.small);
    expect(word({ word: 'ἀποκαραδοκία' }).fit.small).toBeLessThan(word({}).fit.small!);
  });

  it('starts on another card each day, with the rest of them after it', () => {
    const deck = (n: number, day = DAY) => (draw([{ type: 'cards', cards: Array.from({ length: n }, (_, i) => ({ front: `card ${i}`, back: `the back of card ${i}` })) }], { day }).parts[0] as Extract<Part, { kind: 'card' }>).sides;
    const first = [0, 1, 2].map((n) => deck(3, Math.floor(DAY / 3) * 3 + n)[0]!);
    expect(new Set(first.map((c) => c.front)).size).toBe(3);
    for (const c of deck(3)) expect(c.back).toBe(`the back of ${c.front}`);
    expect(new Set(deck(3).map((c) => c.front)).size).toBe(3);
    expect(deck(1)).toHaveLength(1);
    // two weeks of days are written at once, so a day has some of a tall pile and not all of it
    expect(new Set(deck(31).map((c) => c.front)).size).toBe(10);
  });

  it('has something to press wherever there’s room, and never at the cost of the words', () => {
    const part = (b: WidgetBlock, n = 1, over: object = {}) => draw(Array.from({ length: n }, () => b), over).parts[0] as Extract<Part, { kind: 'verse' }>;
    const verse: WidgetBlock = { type: 'verse', at: wept };
    const said = (text: string) => ({ words: () => text });
    expect(part(verse, 1, said('Jesus wept.')).acts).toEqual([{ does: 'listen', name: 'Listen', url: 'biblecli://read/43011035?to=43011035&listen=1' }]);
    // a round button stands for the whole part, and Listen goes somewhere of its own
    expect(part(verse, 1, said('Jesus wept.')).acting).toEqual({ small: 0, medium: 1, large: 1 });
    expect(part(verse, 2, said('Jesus wept.')).acting).toEqual({ small: 0, medium: 0, large: 0 });
    expect(part({ ...verse, learn: true }, 1, said('Jesus wept.'))).toMatchObject({ acts: [], acting: { small: 1, medium: 1, large: 1 } });
    // too long for a button on Medium, so the words have the room to themselves
    const long = part(verse, 1, said(`${VINE} ${VINE.slice(0, 125)}`));
    expect(long.acting).toMatchObject({ medium: 0, large: 1 });
    expect(long.fit.medium).toBeGreaterThan(0);
    const stopped = () => ({ chapter: 'John 15', verse: 9, start: 43_015_009 });
    expect(part({ type: 'resume' }, 1, { stopped }).acts.map((a) => a.name)).toEqual(['Read', 'Listen']);
    expect(part({ type: 'resume' }, 1, { stopped }).acting).toEqual({ small: 1, medium: 2, large: 2 });
    expect(part({ type: 'resume' }, 2, { stopped }).acting).toMatchObject({ medium: 1, large: 1 });
    // a round one always goes where the rest of its part does
    for (const b of [{ type: 'resume' }, { type: 'question', question_id: null }, { ...LOVE }] as WidgetBlock[]) {
      const p = part(b, 1, { stopped, question: () => ({ id: 'q', text: 'Why?', answered: false }) });
      if (p.acting.small) expect(p.acts[0]!.url, b.type).toBe(p.url);
    }
  });

  it('has buttons that open what they say, and say what that is right now', () => {
    const plan = () => ({ id: 'p', name: 'Psalms', day: 2, days: 9, next: psalm, share: 0.1 });
    const stopped = () => ({ chapter: 'John 15', verse: 9, start: 43_015_009 });
    const buttons = draw([{ type: 'buttons', buttons: [{ does: 'read' }, { does: 'listen', at: psalm }, { does: 'plans' }, { does: 'search', name: 'Find it' }] }], { stopped, plan }).parts[0] as Extract<ReturnType<typeof draw>['parts'][number], { kind: 'buttons' }>;
    expect(buttons.items).toEqual([
      { does: 'read', name: 'Keep reading', line: 'John 15', url: 'biblecli://read/43015009' },
      { does: 'listen', name: 'Listen', line: 'Psalm 23', url: 'biblecli://read/19023001?to=19023001&listen=1' },
      { does: 'plans', name: 'Plans', line: 'Day 2: Psalm 23', url: 'biblecli://plans' },
      { does: 'search', name: 'Find it', line: '', url: 'biblecli://search' },
    ]);
    // a small one is one button wherever it's touched
    expect([buttons.shown, buttons.cols]).toEqual([{ small: 1, medium: 4, large: 4 }, { small: 1, medium: 2, large: 1 }]);
    // somebody who hasn't started has nowhere to go back to
    expect((draw([{ type: 'buttons', buttons: [{ does: 'read' }] }], { stopped: () => null }).parts[0] as typeof buttons).items[0]!.url).toBe('biblecli:///');
  });

  it('has readable words on every color, by day and by night', () => {
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
    for (const name of WIDGET_LOOKS) {
      for (const c of Object.values(WIDGET_COLORS[name])) {
        expect(contrast(c.ground, c.ink), name).toBeGreaterThan(6);
        expect(contrast(c.ground, c.soft), name).toBeGreaterThan(4.5);
        expect(contrast(c.fill, c.onFill), name).toBeGreaterThan(4.5);
        expect(contrast(c.ground, c.strong), name).toBeGreaterThan(4.5);
        expect(contrast(c.press, c.onPress), name).toBeGreaterThan(4.5);
        expect(contrast(c.press, c.glyph), name).toBeGreaterThan(4.5);
        expect(contrast(c.wash, c.ink), name).toBeGreaterThan(4.5);
        expect(contrast(c.wash, c.soft), name).toBeGreaterThan(3);
        // a button has to stand out from what it's on
        expect(contrast(c.ground, c.press), name).toBeGreaterThan(3);
      }
    }
  });
});

describe('your widgets', () => {
  it('can be made, changed and deleted', async () => {
    const one = await user.saveWidget({ name: '  ', look: 'gold', blocks: [{ type: 'verse', at: vine }] });
    expect(await user.listWidgets()).toMatchObject([{ id: one, name: 'John 15:5', look: 'gold', source: { kind: 'user' } }]);
    await user.saveWidget({ id: one, name: 'Vine', look: 'sage', blocks: [{ type: 'verse', at: vine, learn: true }] });
    expect(await user.getWidget(one)).toMatchObject({ name: 'Vine', look: 'sage', blocks: [{ learn: true }] });
    await user.deleteWidget(one);
    expect(await user.listWidgets()).toEqual([]);
  });

  it('arrive from an agent, and a new version shows where the old one was', async () => {
    expect(await user.applyChanges([made(1)])).toMatchObject([{ kind: 'widget', title: 'Widget 1', agent: 'Claude' }]);
    await user.applyChanges([made(2, { replaces: id(1) }), made(3, { replaces: id(2) })]);
    const { widgets, standIns } = await user.widgetShelf();
    expect(widgets.map((w) => w.name)).toEqual(['Widget 3']);
    expect(standIns).toEqual({ [id(1)]: id(3), [id(2)]: id(3) });
    await user.deleteWidget(id(3));
    expect(await user.widgetShelf()).toMatchObject({ widgets: [{ name: 'Widget 2' }], standIns: { [id(1)]: id(2) } });
  });

  it('never lose what you changed to an agent’s new version', async () => {
    await user.applyChanges([made(1)]);
    await user.saveWidget({ id: id(1), name: 'Mine now', look: 'rose', blocks: [{ type: 'list', items: ['Anna'] }] });
    await user.applyChanges([made(1), made(2, { replaces: id(1) })]);
    const { widgets, standIns } = await user.widgetShelf();
    expect(widgets.map((w) => w.name)).toEqual(['Widget 2', 'Mine now']);
    expect(standIns).toEqual({});
  });

  it('two that claim to replace each other don’t hide each other', async () => {
    await user.applyChanges([made(1, { replaces: id(2) }), made(2, { replaces: id(1) })]);
    const { widgets, standIns } = await user.widgetShelf();
    expect(widgets.map((w) => w.name)).toEqual(['Widget 2']);
    expect(standIns).toEqual({ [id(1)]: id(2) });
  });

  it('one with nothing this version can draw is left alone, and so is a kind of thing it doesn’t know', async () => {
    expect(await user.applyChanges([made(1, { blocks: [{ type: 'hologram' }] }), { rev: 2, type: 'song', id: id(2), gone: false } as unknown as Change])).toEqual([]);
    expect(await user.listWidgets()).toEqual([]);
  });

  it('come back from a backup, and go to your other devices', async () => {
    await user.saveWidget({ name: 'Pray for', look: 'night', blocks: [{ type: 'list', title: 'Pray for', items: ['Anna', 'Ben'] }] });
    const before = await user.listWidgets();
    const file = JSON.stringify(await user.exportAll());
    const key = user.newKey();
    const sent = await user.collectSync(key);
    expect(sent.map((r) => r.k)).toEqual([`widget/${before[0]!.id}`]);
    expect(JSON.stringify(sent)).not.toContain('Anna');

    await user.deleteAllLocalData();
    expect((await restoreBackup(readBackup(file))).widgets).toBe(1);
    expect(await user.listWidgets()).toEqual(before);

    await user.deleteAllLocalData();
    await user.applySync(key, sent);
    expect(await user.listWidgets()).toEqual(before);
  });

  it('look up each passage once, and carry on without one that can’t be found', async () => {
    const asked: string[] = [];
    const q = await createQuestion({ text: 'Who are the branches?', anchors: [] });
    const faces = await user.widgetFaces(
      [
        { name: 'a', look: 'paper', blocks: [{ type: 'verse', at: vine }, { type: 'question', question_id: null }] },
        { name: 'b', look: 'paper', blocks: [{ type: 'verse', at: vine }, { type: 'verse', at: wept }] },
      ],
      DAY,
      async (at) => {
        asked.push(at.ref);
        if (at.ref === wept.ref) throw new Error('not downloaded');
        return VINE;
      },
    );
    expect(asked).toEqual(['John 15:5', 'John 11:35']);
    expect(faces[0]!.parts).toMatchObject([{ text: VINE, url: 'biblecli://read/43015005' }, { kind: 'question', text: 'Who are the branches?', line: 'Still open', url: `biblecli://question/${q}` }]);
    expect(faces[1]!.parts[1]).toMatchObject({ text: '', ref: 'John 11:35', fit: { small: 0 } });
  });
});

describe('from your study', () => {
  it('fills in your highlights, notes, plan and place, and keeps up with them', async () => {
    await user.setHighlight([43_011_035], 'rose');
    await user.changeKind('rose', { label: 'Comfort' });
    const plan = await user.createPlan({ name: 'John', scope: 'John', pace: 1, start_date: '2026-12-01' });
    await user.advancePlan(plan, 2);
    const note = await user.saveNote({ title: 'Abide', body_md: '# Stay\n\nHe says **remain** ten times.', type: 'journal', anchors: [], agent_visible: true });
    const blocks: WidgetBlock[] = [{ type: 'highlight' }, { type: 'plan', plan_id: null }, { type: 'note', note_id: null }];
    const face = async () => (await user.widgetFaces([{ name: 'a', look: 'paper', blocks }], DAY, async () => VINE))[0]!.parts;
    expect(await face()).toMatchObject([
      { kind: 'verse', ref: 'John 11:35', label: 'Comfort', mark: '#ef9a7d', url: 'biblecli://read/43011035' },
      { kind: 'place', top: 'John', big: 'John 3', line: 'Day 3 / 21', url: 'biblecli://read/43003001' },
      { kind: 'note', title: 'Abide', text: 'Stay\nHe says remain ten times.', url: `biblecli://note?id=${note}` },
    ]);
    // a recording by itself has nothing to show, so the newest note with words in it stays
    const spoken = await user.saveNote({ title: '', body_md: ' ', type: 'journal', anchors: [], agent_visible: true });
    expect((await face())[2]).toMatchObject({ title: 'Abide' });
    const chosen = await user.widgetFaces([{ name: 'a', look: 'paper', blocks: [{ type: 'note', note_id: spoken }] }], DAY, async () => '');
    expect(chosen[0]!.parts[0]).toMatchObject({ kind: 'question', text: 'Nothing is written in this note yet', url: `biblecli://note?id=${spoken}` });
    await user.advancePlan(plan, 1);
    await user.deleteNote(note);
    await user.setHighlight([43_011_035], null);
    expect(await face()).toMatchObject([{ text: 'No highlights yet' }, { big: 'John 4' }, { text: 'No notes yet' }]);
  });

  it('knows where you stopped, and says nothing before you’ve started', async () => {
    const parts = async (stopped: Parameters<typeof user.widgetFaces>[3]) => (await user.widgetFaces([{ name: 'a', look: 'paper', blocks: [{ type: 'resume' }] }], DAY, async () => '', stopped))[0]!.parts[0];
    // the place kept from another chapter isn't one in this one
    expect(await parts(stoppedAt({ book: 43, chapter: 15 }, 43_011_035))).toMatchObject({ big: 'John 15', line: 'From the start', url: 'biblecli://read/43015001' });
    expect(await parts(stoppedAt({ book: 43, chapter: 15 }, 43_015_009))).toMatchObject({ kind: 'place', top: 'Keep reading', big: 'John 15', line: 'From verse 9', share: -1, url: 'biblecli://read/43015009' });
    expect(await parts(null)).toMatchObject({ text: 'Start reading' });
  });
});

describe('making one', () => {
  it('takes passages as you’d type them, and keeps what it can’t read', () => {
    const typed = (what: string, more = {}) => settle(newPart('verses', { typed: what, ...more }));
    expect(typed('John 15:5; phil 4:6-7')).toMatchObject({ places: [vine, peace], typed: '', problem: null });
    expect(typed('John 15:5, Jhon 99')).toMatchObject({ places: [vine], typed: 'Jhon 99', problem: expect.stringContaining('Jhon 99') });
    expect(typed('Romans 8')).toMatchObject({ places: [], typed: 'Romans 8', problem: expect.stringContaining('too long') });
    expect(typed('John 15:5', { places: [vine] }).places).toHaveLength(1);
    // a whole psalm is fine when it's a short one, and says so by its name
    expect(typed('Psalm 23; ps 117').places).toEqual([{ ref: 'Psalm 23', start: 19_023_001, end: 19_023_006 }, { ref: 'Psalm 117', start: 19_117_001, end: 19_117_002 }]);
    expect(typed('John 14:31-15:1').problem).toContain('too long');
    expect(addPlaces(newPart('verses'), Array.from({ length: 40 }, (_, i) => placesFor(19_119_001 + i, 19_119_001 + i)[0]!))).toMatchObject({ places: { length: 31 }, problem: expect.stringContaining('31') });
  });

  it('makes a verse of one passage and a verse a day of more', () => {
    const one = newPart('verses', { places: [vine], learn: true, label: 'Peace' });
    expect(blockOf(one)).toEqual({ type: 'verse', at: vine, learn: true });
    expect(blockOf(addPlaces(one, [peace]))).toEqual({ type: 'verses', label: 'Peace', places: [vine, peace], learn: true });
    expect(blockOf(newPart('verses'))).toBeNull();
    expect(blockOf(newPart('countdown'))).toBeNull(); // days until what?
    expect(settle(newPart('list', { items: ['Anna'], typed: ' Ben\nAnna \n\n' }))).toMatchObject({ items: ['Anna', 'Ben'], typed: '' });
  });

  it('opens one you have as it was', () => {
    const blocks: WidgetBlock[] = [
      { type: 'verse', at: vine, learn: true }, { type: 'verses', label: 'Peace', places: [vine, peace] }, { type: 'words', text: 'Be still.', by: 'Mom' },
      { type: 'list', title: 'Pray for', items: ['Anna'] }, { type: 'countdown', label: 'Easter', to: '2027-03-28', yearly: true }, { type: 'question', question_id: null }, { type: 'question', question_id: id(4) },
      { type: 'highlight' }, { type: 'highlight', color: 'lilac' }, { type: 'note', note_id: null }, { type: 'note', note_id: id(5) }, { type: 'plan', plan_id: id(6) }, { type: 'resume' }, { ...LOVE, at: vine },
      { type: 'cards', label: 'Greek', cards: [{ front: 'ἀγάπη', back: 'love' }, { front: 'χάρις', back: 'grace' }] },
      // an agent's own way of naming a passage is kept as it is
      { type: 'buttons', buttons: [{ does: 'listen', at: { ...psalm, ref: 'The Shepherd Psalm' }, name: 'Tonight' }, { does: 'read' }, { does: 'journal' }] },
    ];
    expect(blocksOf(blocks.map(partOf))).toEqual(blocks);
    // every part a design can have, the app can change
    expect(new Set(blocks.map((b) => b.type))).toEqual(new Set(WIDGET_BLOCK_TYPES));
    expect(new Set(blocks.map((b) => partOf(b).kind))).toEqual(new Set(PART_KINDS));
  });

  it('draws a card as it’s written, and asks for a side that’s missing', () => {
    const half = newPart('cards', { front: ' χάρις ' });
    expect(blockOf(half)).toBeNull();
    expect(settle(half)).toMatchObject({ cards: [], front: ' χάρις ', problem: 'What’s on the other side?' });
    const whole = { ...half, back: 'grace' };
    expect(blockOf(whole)).toEqual({ type: 'cards', cards: [{ front: 'χάρις', back: 'grace' }] });
    const kept = settle(whole);
    expect(kept).toMatchObject({ cards: [{ front: 'χάρις', back: 'grace' }], front: '', back: '', problem: null });
    expect(settle(kept)).toBe(kept);
    // one that's opened again leaves the pile, and what was being written joins it
    expect(editCard({ ...kept, front: 'ἀγάπη', back: 'love' }, kept.cards[0]!)).toMatchObject({ cards: [{ front: 'ἀγάπη', back: 'love' }], front: 'χάρις', back: 'grace' });
    expect(editCard({ ...kept, front: 'half' }, kept.cards[0]!)).toMatchObject({ cards: kept.cards, front: 'half', problem: 'What’s on the other side?' });
  });

  it('takes a button to a passage as you’d type it, and never quietly somewhere else', () => {
    const typed = (where: string) => newPart('buttons', { buttons: [{ does: 'listen', name: '', where }] });
    expect(blockOf(typed('ps 23'))).toMatchObject({ buttons: [{ does: 'listen', at: { ref: 'Psalm 23' } }] });
    expect(blockOf(typed(''))).toEqual({ type: 'buttons', buttons: [{ does: 'listen' }] });
    expect(settle(typed('ps 23')).problem).toBeNull();
    expect(settle(typed('Slam 23')).problem).toContain('Slam 23');
    expect(blockOf(newPart('buttons'))).toBeNull();
  });
});

describe('on the home screen', () => {
  const words = async () => VINE;
  const now = new Date(2026, 11, 23, 14, 5).getTime();
  const list = { type: 'list', title: 'Pray for', items: ['Anna', 'Ben'] } as const;
  const shelf = async () => {
    const pray = await user.saveWidget({ name: 'Pray', look: 'night', blocks: [{ ...list, items: [...list.items] }] });
    await new Promise((r) => setTimeout(r, 2)); // the same instant has no newest
    const verse = await user.saveWidget({ name: 'Vine', look: 'gold', blocks: [{ type: 'verse', at: vine, learn: true }] });
    return { pray, verse, all: await user.listWidgets() };
  };

  it('has two weeks ready, each day from midnight', async () => {
    const id = await user.saveWidget({ name: '', look: 'gold', blocks: [{ type: 'countdown', label: 'Christmas', to: '2026-12-25' }] });
    const line = await mineTimeline(await user.listWidgets(), {}, now, words);
    expect(line).toHaveLength(14);
    expect(line.map((e) => new Date(e.at).getHours())).toEqual(Array(14).fill(0));
    expect(line[0]!.at).toBeLessThanOrEqual(now);
    expect(line.slice(0, 4).map((e) => (e.props.faces[id]!.parts[0] as { big: string }).big)).toEqual(['2', '1', 'Today', '1']);
  });

  it('keeps what you ticked today through a change, and starts fresh tomorrow', async () => {
    const { pray, verse, all } = await shelf();
    const [today] = await mineTimeline(all, {}, now, words);
    const was = { ...today!.props, ticked: { [pray]: ['Anna', 'Ben'], gone: ['x'] }, open: { [verse]: [0], gone: [0] }, moved: { [verse]: [2], gone: [1] } };
    await user.saveWidget({ id: pray, name: 'Pray', look: 'night', blocks: [{ type: 'list', items: ['Anna', 'Cara'] }] });
    const line = await mineTimeline(await user.listWidgets(), {}, now, words, was);
    expect(line[0]!.props).toMatchObject({ ticked: { [pray]: ['Anna'] }, open: { [verse]: [0] }, moved: { [verse]: [2] } });
    expect(Object.keys(line[0]!.props.moved!)).toEqual([verse]);
    expect(Object.keys(line[0]!.props.ticked)).toEqual([pray]);
    expect(line[1]!.props).toEqual({ ...line[1]!.props, ticked: {}, open: {}, moved: {} });
    // opened again tomorrow, yesterday's ticks are gone
    expect((await mineTimeline(all, {}, now + 86_400_000, words, was))[0]!.props.ticked).toEqual({});
  });

  it('has tomorrow’s highlight and card ready too', async () => {
    await user.setHighlight([43_015_005], 'amber');
    await user.setHighlight([43_011_035], 'sky');
    const cards = ['one', 'two'].map((front) => ({ front, back: front }));
    const w = await user.saveWidget({ name: 'Mine', look: 'paper', blocks: [{ type: 'highlight' }, { type: 'cards', cards }, { type: 'resume' }] });
    const line = await mineTimeline(await user.listWidgets(), {}, now, words, null, { chapter: 'John 15', verse: 9, start: 43_015_009 });
    const parts = line.map((e) => e.props.faces[w]!.parts);
    expect(new Set(parts.map((p) => (p[0] as { ref: string }).ref))).toEqual(new Set(['John 15:5', 'John 11:35']));
    for (let i = 1; i < parts.length; i++) {
      expect(parts[i]![0]).not.toEqual(parts[i - 1]![0]);
      expect(parts[i]![1]).not.toEqual(parts[i - 1]![1]);
      expect(parts[i]![2]).toMatchObject({ big: 'John 15', line: 'From verse 9' });
    }
    // a home screen can't be handed an empty value
    expect(JSON.stringify(line)).not.toMatch(/null|undefined/);
  });

  it('can be chosen by name, with the newest first in line', async () => {
    const { pray, verse, all } = await shelf();
    expect(mineChoices(all)).toEqual([
      { name: 'The newest', value: NEWEST },
      { name: 'Vine', value: verse, subtitle: 'John 15:5, first letters only until it’s tapped' },
      { name: 'Pray', value: pray, subtitle: 'Pray for: Anna, Ben' },
    ]);
    const mine = appJson.expo.plugins.flatMap((p) => (Array.isArray(p) && p[0] === 'expo-widgets' ? (p[1] as { widgets: Array<{ name: string; ios: { configuration?: { parameters: { show: { default: string } } } } }> }).widgets : [])).find((w) => w.name === 'Mine')!;
    expect(mine.ios.configuration!.parameters.show.default).toBe(NEWEST);
  });

  it('shows the one you chose on Android, the version that took its place, or the newest', async () => {
    const { pray, all } = await shelf();
    const line = await mineTimeline(all, { old: pray }, now, words);
    const named = (chosen: string | null) => (mineDays(line, chosen)[0]!.face.items.length ? 'Pray' : 'Vine');
    expect([named(null), named(pray), named('old'), named('deleted')]).toEqual(['Vine', 'Pray', 'Pray', 'Vine']);
    expect(mineDays(await mineTimeline([], {}, now, words), null)).toEqual([]);
  });

  it('has every one ready, however many your agents have made', async () => {
    const all = Array.from({ length: 40 }, (_, n) => ({ id: id(n), name: `Widget ${n}`, look: 'sky' as const, blocks: [{ type: 'verse' as const, at: vine }], source: { kind: 'user' as const }, replaces: null, created_at: T - n, updated_at: T - n, deleted_at: null }));
    expect(mineChoices(all)).toHaveLength(41);
    const line = await mineTimeline(all, {}, now, words);
    expect(Object.keys(line[0]!.props.faces)).toHaveLength(40);
    // half as many days, so it's no more for the phone to hold
    expect(line).toHaveLength(7);
  });
});

describe('the plainer one on Android', () => {
  const names = (n: number) => Array.from({ length: n }, (_, i) => `Person ${i + 1}`);
  it('never leaves anything out: what may not fit scrolls', () => {
    const all = plainFace(draw([{ type: 'list', title: 'Pray for', items: names(12) }]));
    expect(all).toMatchObject({ title: 'Pray for', items: names(12), text: '', scrolls: true });
    expect(plainFace(draw([{ type: 'list', items: names(3) }])).scrolls).toBe(false);
    // a few long ones take as much room as many short ones
    expect(plainFace(draw([{ type: 'list', items: names(3).map((n) => `${n} and everyone who is staying with them`) }])).scrolls).toBe(true);

    const long = plainFace(draw([{ type: 'verse', at: vine }]));
    expect(long).toMatchObject({ text: VINE, foot: 'John 15:5', light: true, scrolls: true });
    expect([plainFits(long, 'small'), plainFits(long, 'medium')]).toEqual([false, true]);
    expect(plainFace(draw([{ type: 'verse', at: wept }], { words: () => 'Jesus wept.' }))).toMatchObject({ text: 'Jesus wept.', size: 18, scrolls: false });
    // or with the phone's text made larger
    const three = draw([{ type: 'list', items: names(3) }]);
    expect([plainFace(three, 1).scrolls, plainFace(three, 2).scrolls]).toEqual([false, true]);
    expect(plainFace(draw([{ type: 'words', text: 'word '.repeat(60).trim(), by: 'Mom' }]))).toMatchObject({ foot: 'Mom', scrolls: true });
  });
  it('shows the first part, covered if it’s being learned, and where to find a verse it has no words for', () => {
    const p = plainFace(draw([{ type: 'verse', at: vine, learn: true }, { type: 'words', text: 'Second' }]));
    expect(p.text).toBe(covered(VINE));
    expect(JSON.stringify(p)).not.toContain('Second');
    expect(plainFace(draw([{ type: 'verse', at: vine }], { words: () => '' }))).toMatchObject({ text: 'John 15:5', size: 24, scrolls: false });
    expect(plainFace(draw([{ type: 'countdown', label: 'Christmas', to: '2026-12-25' }]))).toMatchObject({ text: '2', strong: true, scrolls: false });
  });
  it('has every kind of part, with a tap that goes where it should', () => {
    const stopped = () => ({ chapter: 'John 15', verse: 9, start: 43_015_009 });
    const plain = (b: WidgetBlock) => plainFace(draw([b], { stopped }));
    expect(plain({ type: 'resume' })).toMatchObject({ title: 'Keep reading', text: 'John 15', foot: 'From verse 9', url: 'biblecli://read/43015009', scrolls: false });
    expect(plain({ ...LOVE })).toMatchObject({ text: 'ἀγάπη', foot: 'agápē · love', url: 'biblecli://lexicon?q=G26' });
    // there's no turning it over, so both sides are there
    expect(plain({ type: 'cards', cards: [{ front: 'χάρις', back: 'grace' }] })).toMatchObject({ text: 'χάρις', foot: 'grace', scrolls: false });
    // and a long one is reached by scrolling, not cut off
    expect(plain({ type: 'cards', cards: [{ front: 'χάρις', back: 'a gift nobody earned, and the thanks that goes back for it; what the whole letter turns on' }] }).scrolls).toBe(true);
    const note = (text: string) => plainFace(draw([{ type: 'note', note_id: null }], { note: () => ({ id: 'n', title: '', text }) })).scrolls;
    expect([note('one two three four five six'), note('one\ntwo\nthree\nfour\nfive\nsix\nseven')]).toEqual([false, true]);
    const buttons = plain({ type: 'buttons', buttons: [{ does: 'read' }, { does: 'ask' }, { does: 'journal' }] });
    expect(buttons.items).toEqual(['Keep reading: John 15', 'Ask a question', 'Journal']);
    expect(buttons.urls).toEqual(['biblecli://read/43015009', 'biblecli://ask', 'biblecli://journal']);
    expect(buttons.scrolls).toBe(true);
  });
});
