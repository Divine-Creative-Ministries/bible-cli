import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { everyone } from '../src/index.ts';
import { nameWide, plotWide } from '../src/letters.ts';
import { chartIn, DATED, ERAS, eraWhen, everyIn, handleWords, lineAt, lineParts, lineWords, nextChange, pictureOf, restOf, startFor, stepFrom, whenOf, whenWas, whenWords, whoIn, whoKey, yearAt, yearsWords, type Seen, type When } from '../src/time.ts';
import { FATHERS, FIRST, FLOOD, LETTERS, REIGNS, STRETCHES, TURNS, type Says } from '../src/reigns.ts';

// ---------------------------------------------------------------- what the sources say

const json = (path: string) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
/** Only the words, without the marks that lead somewhere. */
const plain = (s: string) => s.replace(/\{[^|{}]+\|([^{}]*)\}/g, '$1').replace(/[*_]/g, '');
const books = new Map<number, { intro: unknown[]; notes: Array<[number, number, string, string[]]> }>();
const bookFile = (n: number) => {
  if (!books.has(n)) books.set(n, json(`study-notes/data/book-${String(n).padStart(2, '0')}.json`));
  return books.get(n)!;
};
const articles: Array<[string, string, number, number]> = json('dictionary/data/index.json');
/** Everything a page says, as one run of words. */
function pageOf([where]: Says): string {
  if (typeof where === 'number') return bookFile(Math.floor(where / 1e6)).notes.filter((n) => n[0] === where).map((n) => n[3].map(plain).join('\n')).join('\n');
  const [kind, id] = where.split(' ') as [string, string];
  if (kind === 'book') return plain(bookFile(Number(id)).intro.flat(2).join('\n'));
  const at = articles.find((a) => a[0] === id);
  if (!at) return '';
  return (json(`dictionary/data/text-${String(at[2]).padStart(2, '0')}.json`)[at[3]] as Array<[unknown, string]>).map(([, s]) => plain(s)).join('\n');
}

describe('the dates', () => {
  const said: Array<[string, Says]> = [
    ...REIGNS.flatMap((s) => s.says.map((w): [string, Says] => [s.name, w])),
    ...TURNS.map((t): [string, Says] => [t.name, t.says]),
    ...LETTERS.map((l): [string, Says] => [l.name, l.says]),
    ...STRETCHES.map((s): [string, Says] => [s.name, s.says]),
  ];
  it.each(said)('%s: the source has the words', (_, says) => {
    expect(pageOf(says)).toContain(says[1]);
  });
});

describe('when a chapter happened', () => {
  const pageAt = (s: Seen): string | null => ('verse' in s ? null : pageOf(['note' in s ? s.note : s.page, '']));
  /** Both of these are in the source, but as words, or a step away from it. */
  const COUNTED: Record<string, string> = {
    '39 1-4: -499': '“Likely sometime in the 400s BC”',
    '58 1-13: 64': '“Most likely the early 60s AD”',
  };
  it('has its years in the place it was read', () => {
    const missing = DATED.flatMap(([b, first, last, w]) => {
      const pages = w.seen.map(pageAt);
      if (pages.includes(null) || w.chart === 'exodus') return [];
      const page = pages.join('\n');
      return [w.from, w.to].filter((y) => !new RegExp(`(?<!\\d)${Math.abs(y)}(?!\\d)`).test(page)).map((y) => `${b} ${first}-${last}: ${y}`);
    });
    expect(missing.filter((m) => !COUNTED[m]).join('\n')).toBe('');
  });
});

/** The words of the Bible the app opens with, for ages. */
const bsb = new URL('../../../apps/mobile/assets/packs/bible-mobile-BSB.db', import.meta.url);
describe.skipIf(!existsSync(bsb))('the ages in Genesis', () => {
  const says = (v: number) => (db.prepare('SELECT text FROM verses WHERE verse_id = ?').get(v) as { text: string }).text;
  const db = existsSync(bsb) ? new DatabaseSync(bsb, { readOnly: true }) : (null as never);
  it.each([...FIRST, ...FATHERS].map((l) => [l.name, l] as const))('%s lived as long as it says', (_, l) => {
    expect(l.verses.map(says).join(' ')).toMatch(new RegExp(`(?<!\\d)${l.lived}(?!\\d)`));
  });
  it('has each born when his father was as old as it says', () => {
    FIRST.slice(1).forEach((l, i) => {
      const father = FIRST[i]!;
      // Seth's is in 5:3, and from there every father's own first verse has his age
      const verse = [1005003, 1005006, 1005009, 1005012, 1005015, 1005018, 1005021, 1005025, 1005028][i]!;
      expect(says(verse), l.name).toMatch(new RegExp(`\\b${l.born - father.born} years`));
    });
    // Noah was 600 when the flood came
    expect(says(1007006)).toMatch(/\b600 years/);
    expect(FLOOD - FIRST.at(-1)!.born).toBe(600);
  });
});

// ---------------------------------------------------------------- the picture

/** From the smallest phone to a tablet. */
const WIDTHS = [268, 308, 323, 341, 378, 584];
/** Every chapter that has a picture of time, and everybody who has one of their own. */
const pictures: Array<[string, When, string | null]> = [...DATED.map(([b, first, , w]): [string, When, null] => [`${b} ${first}`, w, null]), ...[...REIGNS.map((s) => s.id), ...FATHERS.map((l) => l.id), 'Paul@Act.7.58'].flatMap((id): Array<[string, When, string]> => (id && whenWas(id) ? [[id, whenWas(id)!, id]] : []))];

describe('a picture of time', () => {
  const at = (w: When) => startFor(w.chart, restOf(w));
  it('is of people there are', async () => {
    const all = new Set((await everyone()).map((p) => p.id));
    for (const { id, name } of [...REIGNS, ...FATHERS, ...FIRST]) if (id) expect(all, name).toContain(id);
  });
  it.each(WIDTHS)('keeps everything on it, %i points wide', (wide) => {
    for (const [what, w, about] of pictures) {
      const p = pictureOf(w, wide, at(w), about);
      for (const b of p.bars) {
        expect(b.x, `${what} ${b.key}`).toBeGreaterThanOrEqual(p.left - 0.01);
        expect(b.x + b.w, `${what} ${b.key}`).toBeLessThanOrEqual(wide + 1);
        expect(b.y, `${what} ${b.key}`).toBeGreaterThanOrEqual(0);
        expect(b.y + b.h, `${what} ${b.key}`).toBeLessThanOrEqual(p.high + 3);
      }
      for (const d of p.dots) if (!d.words.turned) expect(d.x + 9 + nameWide(d.words.text, d.words.size), `${what} ${d.key}`).toBeLessThanOrEqual(wide + 3);
      for (const t of p.ticks) expect(plotWide(t.text, 11), `${what} ${t.text}`).toBeLessThanOrEqual(p.left);
    }
  });
  it.each(WIDTHS)('writes a name only where there’s room for it, %i points wide', (wide) => {
    for (const [what, w, about] of pictures)
      for (const b of pictureOf(w, wide, at(w), about).bars) {
        if (!b.name) continue;
        const long = nameWide(b.name.text, b.name.size);
        // one too short for its name has it under itself instead
        const outside = b.name.y > b.y + b.h || b.name.y < b.y;
        expect(b.name.turned ? b.name.size : long, `${what} ${b.key}`).toBeLessThanOrEqual(b.w);
        if (!outside) expect(b.name.turned ? long : b.name.size, `${what} ${b.key}`).toBeLessThanOrEqual(b.h);
        if (b.under) expect(b.look === 'empire' ? 0 : plotWide(b.under.text, b.under.size), `${what} ${b.key}`).toBeLessThanOrEqual(b.w);
      }
  });
  it.each(WIDTHS)('has nobody over anybody else, %i points wide', (wide) => {
    for (const [what, w, about] of pictures) {
      const { bars } = pictureOf(w, wide, at(w), about);
      bars.forEach((a, i) => {
        for (const b of bars.slice(i + 1)) {
          const across = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const down = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          expect(across > 1 && down > 3.5, `${what}: ${a.key} and ${b.key}`).toBe(false);
        }
      });
    }
  });
  it('has the line on it, and says who the line crosses', () => {
    for (const [what, w, about] of pictures) {
      if (w.chart === 'exodus') continue;
      const [year, start] = [restOf(w), at(w)];
      const p = pictureOf(w, 341, start, about);
      const y = lineAt(w.chart, start, year);
      expect(y >= 0 && y <= p.high, what).toBe(true);
      // and a touch there is the same year again
      expect(yearAt(w.chart, start, y), what).toBe(year);
      // Paul has a row of his own, with where he was
      if (about === 'Paul@Act.7.58') expect(whoIn(w.chart, year).map((g) => g.title)).toContain('Paul');
      else if (about) expect(whoIn(w.chart, year).flatMap((g) => g.all.map((o) => o.id)).concat('Jesus@Isa.7.14'), what).toContain(about);
    }
  });
  it('goes earlier and later until there’s no more', () => {
    for (const chart of ['kings', 'church'] as const) {
      let start = startFor(chart, chart === 'kings' ? -734 : 30);
      for (const by of [-1, 1] as const) {
        for (let i = 0; i < 12; i++) start = stepFrom(chart, start, by);
        const p = pictureOf(whenOf(chart === 'kings' ? 23 : 43, 1)!, 341, start);
        expect(by < 0 ? p.ends.up : p.ends.down).toBe(true);
        expect(stepFrom(chart, start, by)).toBe(start);
      }
    }
  });
  it.each(WIDTHS)('has a line that never strikes a name out, %i points wide', (wide) => {
    for (const [, w, about] of pictures) {
      if (w.chart === 'exodus') continue;
      const p = pictureOf(w, wide, at(w), about);
      for (const d of p.dots.filter((one) => !one.words.turned)) {
        const middle = d.y - 3.5 - d.words.size * 0.36;
        expect(lineParts(p, middle).some(([from, to]) => from < d.x + 9 + nameWide(d.words.text, d.words.size) && to > d.x + 9), d.words.text).toBe(false);
      }
      for (let y = 0; y <= p.high; y += 7) {
        const parts = lineParts(p, y);
        parts.forEach(([from, to], i) => expect(from < to && from >= (parts[i - 1]?.[1] ?? 0) && to <= wide, `${from}–${to}`).toBe(true));
        for (const t of p.bars.flatMap((b) => (b.name ? [b.name] : []))) {
          const [x, h] = t.turned ? [0, nameWide(t.text, t.size) / 2] : [nameWide(t.text, t.size) / 2, t.size * 0.4];
          if (Math.abs(t.y - y) < h) expect(parts.some(([from, to]) => from < t.x + x && to > t.x - x), `${t.text} at ${y}`).toBe(false);
        }
      }
    }
  });
  it('steps to the next year that has somebody else in it', () => {
    // Pekah dies in 732
    expect(nextChange('kings', -734, 1)).toBeGreaterThan(-734);
    expect(whoKey('kings', nextChange('kings', -734, 1))).not.toBe(whoKey('kings', -734));
    expect(nextChange('first', 930, 1)).toBe(931);
    expect(nextChange('first', 2010, 1)).toBe(2010);
    // and over the years on both sides of the first
    let year = -8;
    for (let i = 0; i < 80; i++) year = nextChange('church', year, 1);
    expect(year).toBeGreaterThan(90);
  });
  it('puts Isaiah 7 in the days of Ahaz and Pekah', () => {
    const w = whenOf(23, 7)!;
    expect(whenWords(w)).toBe('About 734 BC');
    const who = Object.fromEntries(whoIn('kings', restOf(w)).map((g) => [g.title, g.all.map((o) => o.name)]));
    expect(who).toMatchObject({ Judah: ['Ahaz'], Israel: ['Pekah'], Prophets: expect.arrayContaining(['Hosea', 'Isaiah', 'Micah']) });
  });
  it('tells a son who ruled along with his father from one who came after him', () => {
    const judah = (year: number) => whoIn('kings', year).find((g) => g.title === 'Judah')!.all.map((o) => [o.name, o.after]);
    // Hezekiah's 2 Kings 18:1 beside his father, and then on his own
    expect(judah(-725)).toEqual([['Ahaz', undefined], ['Hezekiah', 'with']]);
    expect(judah(-715)).toEqual([['Ahaz', undefined], ['Hezekiah', 'then']]);
    expect(judah(-700)).toEqual([['Hezekiah', undefined]]);
  });
  it('says years the way people do', () => {
    expect([yearsWords(-874, -853), yearsWords(-4, 6), yearsWords(60, 62), yearsWords(-734, -734)]).toEqual(['874–853 BC', '4 BC–AD 6', 'AD 60–62', '734 BC']);
    expect([lineWords('fathers', 99), lineWords('first', 930), lineWords('church', 30), handleWords('church', -4)]).toEqual(['Abraham is 99', '930 years from Adam', 'AD 30', '4 BC']);
    expect(whenWords(whenOf(45, 1)!)).toBe('Written about AD 57');
    expect(whenWords(whenOf(41, 15)!)).toBe('AD 30 or 33');
    expect(whenWords(whenOf(1, 17)!)).toBeNull();
  });
  it('has none for what nobody can date', () => {
    for (const [b, ch] of [[19, 23], [18, 1], [20, 1], [29, 1], [65, 1], [1, 1], [9, 1]]) expect(whenOf(b!, ch!)).toBeNull();
  });
  it('has nobody alive after he died', () => {
    const at930 = whoIn('first', 930).flatMap((g) => g.all.map((o) => o.name));
    expect(at930).toHaveLength(9);
    expect(whoIn('first', 931).flatMap((g) => g.all.map((o) => o.name))).not.toContain('Adam');
  });
});

describe('all of time', () => {
  it('has every picture once, from Adam on, and opens each with somebody on the line', () => {
    expect(ERAS.map((e) => e.chart)).toEqual(['first', 'fathers', 'exodus', 'kings', 'church']);
    for (const { chart } of ERAS)
      for (const from of ['before', 'after'] as const) {
        const w = eraWhen(chart, from);
        // it's nobody's own time, so there's nothing to say of it
        expect(whenWords(w)).toBeNull();
        const start = startFor(chart, restOf(w));
        const p = pictureOf(w, 330, start);
        expect(p.bars.some((b) => b.here)).toBe(false);
        if (chart === 'exodus') continue;
        expect(whoIn(chart, restOf(w)).length, `${chart} ${from}`).toBeGreaterThan(0);
        // the end you come in at
        expect(from === 'before' ? p.ends.up : p.ends.down, `${chart} ${from}`).toBe(true);
      }
  });
});

describe('told in words', () => {
  const told = (chart: 'kings' | 'church' | 'fathers', from: number, to: number) => Object.fromEntries(everyIn(chart, from, to).map((g) => [g.title, g.all]));
  it('has every king while a prophet spoke, and not only the one the line is on', () => {
    const { from, to } = whenWas('Isaiah@2Ki.19.2')!;
    const { Judah, Prophets } = told('kings', from, to);
    expect(Judah!.map((k) => k.split(' (')[0])).toEqual(['Uzziah', 'Jotham', 'Ahaz', 'Hezekiah', 'Manasseh']);
    expect(Prophets!.join()).toContain('Micah');
  });
  it('has the letters of a year, and who was alive', () => {
    expect(told('church', 57, 57)).toMatchObject({ Rome: ['Nero (AD 54–68)'], Written: ['Romans (about AD 57)'] });
    expect(told('fathers', 100, 100).Alive).toEqual(expect.arrayContaining(['Isaac (lived 180 years)', 'Ishmael (lived 137 years)']));
  });
  it('knows which picture a year is on', () => {
    expect([-1060, -734, -400, -399, -9, -8, 0, 1, 100, 101].map(chartIn)).toEqual(['kings', 'kings', 'kings', null, null, 'church', null, 'church', 'church', null]);
  });
});
