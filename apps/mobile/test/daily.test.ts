import { beforeAll, describe, expect, it, vi } from 'vitest';
import { dailyVerse, DAILY, easter, passageFor } from '@/data/daily';
import { quote, tidyQuote, withoutTitle } from '@/data/quote';
import { expoDatabase } from './native';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/data/packs', () => ({ openPack: async () => db.current }));

beforeAll(() => {
  const pack = new DatabaseSync(':memory:');
  pack.exec('CREATE TABLE verses (verse_id INTEGER PRIMARY KEY, text TEXT NOT NULL, bridge_end INTEGER)');
  const verses: Array<[number, string]> = [
    [19_023_001, 'A Psalm of David. The LORD is my shepherd; I shall not want.'],
    [19_023_002, 'He makes me lie down in green pastures; He leads me beside quiet waters.'],
    [19_052_001, 'For the choirmaster. A Maskil of David. After Doeg the Edomite went to Saul and told him, “David has gone to the house of Ahimelech.” Why do you boast of evil, O mighty man? The loving devotion of God endures all day long.'],
    [43_001_014, 'The Word became flesh and made His dwelling among us. We have seen His glory, the glory of the one and only Son from the Father, full of grace and truth.'],
  ];
  for (const [id, text] of verses) pack.prepare('INSERT INTO verses VALUES (?,?,NULL)').run(id, text);
  db.current = expoDatabase(pack);
});

describe('light for today', () => {
  it('finds Easter', () => {
    const dates = { 2000: '4/23', 2024: '3/31', 2025: '4/20', 2026: '4/5', 2027: '3/28', 2038: '4/25' };
    for (const [year, date] of Object.entries(dates)) {
      const e = easter(Number(year));
      expect(`${e.month}/${e.day}`, year).toBe(date);
    }
  });

  it('keeps the feasts, and is the same all day', () => {
    expect(passageFor(new Date(2026, 3, 3)).start).toBe(60_002_024);
    expect(passageFor(new Date(2026, 3, 5)).start).toBe(40_028_006);
    expect(passageFor(new Date(2026, 11, 25)).start).toBe(43_001_014);
    expect(passageFor(new Date(2026, 5, 1, 0, 1))).toEqual(passageFor(new Date(2026, 5, 1, 23, 59)));
  });

  it('goes round the whole list before anything comes back', () => {
    expect(new Set(DAILY.map((p) => p.start)).size).toBe(DAILY.length);
    const run = DAILY.map((_, i) => passageFor(new Date(2027, 4, 1 + i)).start);
    expect(new Set(run).size).toBe(DAILY.length);
  });

  it('brings the words', async () => {
    expect((await dailyVerse('BSB', new Date(2026, 11, 25))).text).toMatch(/^The Word became flesh .* truth\.$/);
  });
});

describe('a passage on its own', () => {
  it('leaves out the title of a psalm', async () => {
    expect(await quote('BSB', 19_023_001, 19_023_002)).toBe('The LORD is my shepherd; I shall not want. He makes me lie down in green pastures; He leads me beside quiet waters.');
    expect(await quote('BSB', 19_052_001)).toMatch(/^Why do you boast/);
    expect(withoutTitle('KJV', 19_023_001, 'The LORD is my shepherd; I shall not want.')).toBe('The LORD is my shepherd; I shall not want.');
  });

  it('never leaves a quotation mark hanging', () => {
    expect(tidyQuote('The LORD will fight for you; you need only to be still.”')).toBe('The LORD will fight for you; you need only to be still.');
    expect(tidyQuote('“For God so loved the world')).toBe('For God so loved the world');
    expect(tidyQuote('Jesus answered, “I am the bread of life.')).toBe('Jesus answered, “I am the bread of life.”');
    expect(tidyQuote('He said, “Peace.” They were glad,')).toBe('He said, “Peace.” They were glad');
  });
});
