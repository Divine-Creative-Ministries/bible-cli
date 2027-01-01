import { describe, expect, it } from 'vitest';
import { dayNumber, dayNumberOf, drawShown, drawWidget, placesAround, sizeFor, WIDGET_BLOCK_TYPES, WIDGET_COLORS, WIDGET_LOOKS, WIDGET_SIZES, wordsKey, type ShownWidget, type WidgetBlock } from '@bible-cli/api-schema';
import { widgetHtml } from '../src/widget.ts';

const at = { ref: 'John 11:35', start: 43_011_035, end: 43_011_035 };
const evil = '<img src=x onerror="alert(1)">';
const draw = (blocks: WidgetBlock[], over: { text?: string; name?: string } = {}) =>
  drawWidget({ name: over.name ?? 'A widget', look: 'paper', blocks }, { day: 20_810, words: () => over.text ?? 'Jesus wept.', question: () => ({ id: 'q', text: evil, answered: false }), ...theirs });
const theirs = {
  highlight: () => ({ at: { ...at, ref: evil }, color: 'rose' as const, label: evil }),
  note: () => ({ id: 'n', title: evil, text: evil }),
  plan: () => ({ id: 'p', name: evil, day: 2, days: 8, next: { ...at, ref: evil }, share: 0.125 }),
  stopped: () => ({ chapter: evil, verse: 5, start: at.start }),
};
const every: WidgetBlock[] = [
  { type: 'verse', at: { ...at, ref: evil }, learn: true }, { type: 'verses', label: evil, places: [{ ...at, ref: evil }] }, { type: 'words', text: evil, by: evil },
  { type: 'list', title: evil, items: [evil] }, { type: 'countdown', label: evil, to: '2027-03-28' }, { type: 'question', question_id: null },
  { type: 'highlight' }, { type: 'note', note_id: null }, { type: 'plan', plan_id: null }, { type: 'resume' },
  { type: 'word', strongs: 'G3306', word: evil, say: evil, means: evil, at: { ...at, ref: evil } }, { type: 'cards', label: evil, cards: [{ front: evil, back: evil }] },
  { type: 'buttons', buttons: [{ does: 'read', at: { ...at, ref: evil } }, { does: 'search', name: evil }] },
];

describe('a widget as HTML', () => {
  it('has something to draw for every part, in every color', () => {
    expect(every.map((b) => b.type).sort()).toEqual([...WIDGET_BLOCK_TYPES].sort());
    for (const b of every) expect(widgetHtml(draw([b]), false)).toContain('class="wp"');
    for (const look of WIDGET_LOOKS) {
      const face = drawWidget({ name: 'x', look, blocks: [every[2]!] }, { day: 1, words: () => '', question: () => null });
      expect(widgetHtml(face, true)).toContain(`--g:${face.night.ground}`);
      expect(widgetHtml(face, false)).toContain(`--g:${face.day.ground}`);
    }
  });

  it('never lets an agent’s words become markup', () => {
    for (const b of every) {
      for (const size of WIDGET_SIZES) {
        const html = widgetHtml(draw([b], { text: evil, name: evil }), false, size);
        expect(html).not.toMatch(/<img/i);
        expect(html).not.toMatch(/ onerror="/);
      }
    }
  });

  it('covers a verse being learned, and keeps the words ready', () => {
    const html = widgetHtml(draw([{ type: 'verse', at, learn: true }]), false);
    expect(html).toContain('J____ w___.</p>');
    expect(html).toMatch(/<p class="all wv"[^>]* hidden>Jesus wept\.<\/p>/);
    expect(html).toMatch(/<p class="hid wv" aria-hidden="true"/);
    expect(html).toContain('aria-label="John 11:35, covered. Show the words"');
    expect(widgetHtml(draw([{ type: 'verse', at }]), false)).not.toContain('data-cover');
  });

  it('offers to open a verse there’s no room for', () => {
    const long = draw([{ type: 'verse', at, learn: true }], { text: 'and he said to them '.repeat(90) });
    expect(long.parts[0]).toMatchObject({ fit: { small: 0 } });
    const small = widgetHtml(long, false, 'small');
    expect(small).toMatch(/<button type="button" class="wj" data-says="On your phone, this opens John 11:35\."\s+aria-label="Read"/);
    expect(small).not.toContain('data-cover');
  });

  it('keeps the back of a card until it’s turned over', () => {
    const one = { front: 'μένω', back: 'to remain' };
    const html = widgetHtml(draw([{ type: 'cards', cards: [one] }]), false);
    expect(html).toMatch(/aria-label="μένω\. Turn it over"/);
    expect(html).toMatch(/<p class="all wn"[^>]* hidden>to remain<\/p>/);
    expect(html).not.toContain('data-next');
    const two = widgetHtml(draw([{ type: 'cards', cards: [one, { front: 'ἀγάπη', back: 'love' }] }]), false);
    expect(two.match(/data-next/g)).toHaveLength(2);
    expect(two.match(/data-card="0" hidden/g)).toHaveLength(1);
  });

  it('shows which color a highlight is', () => {
    expect(widgetHtml(draw([{ type: 'highlight' }]), true)).toContain(`background:${WIDGET_COLORS.rose.day.ground}`);
    expect(widgetHtml(draw([{ type: 'verse', at }]), false)).not.toContain('class="wo"');
  });

  it('sets Hebrew the way Hebrew is read', () => {
    const word = (w: string) => widgetHtml(draw([{ type: 'word', strongs: 'H2617', word: w }]), false);
    expect(word('חֶ֫סֶד')).toContain('lang="he" dir="rtl"');
    expect(word('μένω')).toContain('lang="grc"');
  });

  it('says what a button would do on your phone, since here it’s only a picture', () => {
    const html = widgetHtml(draw([{ type: 'buttons', buttons: [{ does: 'listen', at }, { does: 'record' }] }]), false);
    expect(html).toContain('data-says="On your phone, this starts playing John 11:35."');
    expect(html).toContain('data-says="On your phone, this starts recording a note."');
    expect(widgetHtml(draw([{ type: 'verse', at }]), false)).toContain('data-says="On your phone, this starts playing John 11:35."');
  });

  it('has as many buttons as there’s room for', () => {
    const face = draw([{ type: 'buttons', buttons: [{ does: 'read' }, { does: 'note' }, { does: 'ask' }] }]);
    const count = (size: 'small' | 'medium') => widgetHtml(face, false, size).match(/<li>/g)!.length;
    expect([count('small'), count('medium')]).toEqual([1, 3]);
  });

  it('is shown at the smallest size with room for all of it', () => {
    const words = (n: number): WidgetBlock => ({ type: 'words', text: 'word '.repeat(n).trim() });
    expect(sizeFor(draw([{ type: 'verse', at }]))).toBe('medium');
    expect(sizeFor(draw([words(48)]))).toBe('medium');
    expect(sizeFor(draw([words(48), words(48)]))).toBe('large');
    expect(sizeFor(draw([words(2), words(2), words(2)]))).toBe('large');
    expect(sizeFor(draw([{ type: 'list', items: Array.from({ length: 12 }, (_, i) => `Person ${i}`) }]))).toBe('large');
    // too long for any size: the reference shows, and there's no reason to be large for that
    expect(sizeFor(draw([{ type: 'verse', at }], { text: 'word '.repeat(400) }))).toBe('medium');
  });
});

describe('one in a chat', () => {
  const places = [1, 2, 3, 4, 5].map((n) => ({ ref: `John 1:${n}`, start: 43_001_000 + n, end: 43_001_000 + n }));
  const shown = (blocks: WidgetBlock[], made: number): ShownWidget => ({
    widget: { name: 'x', look: 'paper', blocks }, words: Object.fromEntries(placesAround(blocks, made).map((p) => [wordsKey(p), `The words of ${p.ref}`])), questions: {}, id: 'wgt_1', status: 'saved', app_url: '',
  });

  it('counts from the day it is where it’s seen, not where it was made', () => {
    // 9 in the evening in Chicago, when it’s already the 24th in Greenwich
    const s = shown([{ type: 'countdown', label: 'Easter', to: '2027-03-28' }], dayNumber('2026-12-24'));
    expect(drawShown(s, dayNumberOf(new Date(2026, 11, 23, 21))).parts[0]).toMatchObject({ big: '95' });
    expect(drawShown(s, dayNumber('2027-03-27')).parts[0]).toMatchObject({ big: '1', line: 'day until Easter' });
  });

  it('has the words of a verse a day for every day that’s today somewhere, and only its reference after that', () => {
    const made = dayNumber('2026-12-24');
    const s = shown([{ type: 'verses', places }], made);
    expect(Object.keys(s.words)).toHaveLength(3);
    for (const d of [made - 1, made, made + 1]) {
      const p = drawShown(s, d).parts[0]!;
      expect(p).toMatchObject({ kind: 'verse', text: `The words of ${'ref' in p ? p.ref : ''}` });
    }
    const later = Array.from({ length: 5 }, (_, i) => drawShown(s, made + 2 + i).parts[0]!);
    for (const p of later) expect('ref' in p && widgetHtml({ ...drawShown(s, made), parts: [p] }, false)).toContain('ref' in p ? p.ref : '');
    expect(later.some((p) => 'text' in p && p.text === '')).toBe(true);
  });
});
