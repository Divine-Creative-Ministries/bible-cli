import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { compare, layoutChapter, loadChapter, search, setPacks, verseTexts, type TranslationId } from '../src/index.ts';
import { goesOn, isLine } from '../src/layout.ts';
import { marksIn } from '../src/lines.ts';
import { nodePacks } from '../src/node.ts';
import { asPrinted, versesAsPrinted } from '../src/printed.ts';
import { interlinear } from '../src/words.ts';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const FOLDERS = [at('../../../apps/mobile/packs'), at('../../../apps/mobile/assets/packs')];

describe('the words of a verse', () => {
  it('go without the marks a publisher sets its lines with', () => {
    expect(asPrinted('¶ And God said, Let there be light').text).toBe('And God said, Let there be light');
    expect(asPrinted('one saying, i1 Holy, holy, holy, is the Lord').text).toBe('one saying, Holy, holy, holy, is the Lord');
    expect(asPrinted('beyond the River: i Peace. i1').text).toBe('beyond the River: Peace.');
    expect(asPrinted('Oh forsake me not utterly. c ב BETH.').text).toBe('Oh forsake me not utterly.');
    // nothing that only looks like one
    for (const same of ['Then I said, “It is I.”', 'a c in the text', 'verse i12 stays']) expect(asPrinted(same).text).toBe(same);
  });
  it('keep their places, for the Greek and Hebrew lined up with them', () => {
    const raw = 'saying, i1 Holy, holy, i1';
    const { text, moved } = asPrinted(raw);
    const [say, holy, mark] = moved([{ start: 0, end: 6 }, { start: 11, end: 15 }, { start: 8, end: 10 }]);
    expect(text.slice(say!.start, say!.end)).toBe('saying');
    expect(text.slice(holy!.start, holy!.end)).toBe('Holy');
    // a mark that was taken for a word isn't one
    expect(mark).toBeUndefined();
    expect(asPrinted('¶ And God').moved([{ start: 6, end: 9 }])).toEqual([{ start: 4, end: 7 }]);
  });
  it('are where the publisher has them', () => {
    const rows = [{ verse_id: 35_003_000, text: 'For the Chief Musician, on my stringed instruments.' }, { verse_id: 35_003_019, text: 'Jehovah, the Lord, is my strength.' }];
    const closed = [{ verse_id: 35_003_019, text: 'Jehovah, the Lord, is my strength. For the Chief Musician, on my stringed instruments.' }];
    expect(versesAsPrinted('ASV', rows)).toEqual(closed);
    // a pack that has it right already is left alone
    expect(versesAsPrinted('ASV', closed)).toEqual(closed);
    expect(versesAsPrinted('WEB', [{ verse_id: 19_119_000, text: 'TAV' }, { verse_id: 19_023_000, text: 'A Psalm by David.' }])).toHaveLength(1);
  });
});

it('reads a verse’s marks', () => {
  expect(marksIn(5, '0+q1 30q2 61p')).toEqual([
    { verse_id: 5, eng_offset: 0, style: 'q1', stanza: true },
    { verse_id: 5, eng_offset: 30, style: 'q2' },
    { verse_id: 5, eng_offset: 61, style: 'p' },
  ]);
});

/** The packs that are downloaded aren't in the repository, so a fresh copy of it hasn't got them. */
describe.skipIf(!['WEB', 'ASV', 'KJV'].every((t) => existsSync(`${FOLDERS[0]}/bible-mobile-${t}.db`)))('every version on this computer', () => {
  const lines = async (t: TranslationId, book: number, chapter: number, from = 0, to = 200) =>
    layoutChapter(await loadChapter(t, book, chapter), { versePerLine: false, headings: false }).flatMap((b) => {
      const pieces = b.kind === 'para' ? b.pieces.filter((p) => p.verseId % 1000 >= from && p.verseId % 1000 <= to) : [];
      return pieces.length && b.kind === 'para' ? [`${b.stanza ? '+' : ''}${b.style} ${pieces.map((p) => p.text.trim()).join(' ')}`] : [];
    });
  setPacks(nodePacks(FOLDERS));

  it('breaks its poetry where its publisher does', async () => {
    expect(await lines('WEB', 19, 23, 0, 2)).toEqual(['p A Psalm by David.', 'q1 Yahweh is my shepherd;', 'q2 I shall lack nothing.', 'q1 He makes me lie down in green pastures.', 'q2 He leads me beside still waters.']);
    expect(await lines('ASV', 19, 23, 3, 3)).toEqual(['q1 He restoreth my soul:', 'q1 He guideth me in the paths of righteousness for his name’s sake.']);
    // the Berean's once had "and" at the end of the line before
    expect(await lines('BSB', 24, 5, 6, 6)).toEqual([
      'q1 Therefore a lion from the forest will strike them down,',
      'q2 a wolf from the desert will ravage them.',
      'q1 A leopard will lie in wait near their cities,',
      'q2 and everyone who ventures out will be torn to pieces.',
      'q1 For their rebellious acts are many,',
      'q2 and their unfaithful deeds are numerous.',
    ]);
    expect(await lines('BSB', 19, 3, 6, 7)).toEqual(['q1 I will not fear the myriads', 'q2 set against me on every side.', '+q1 Arise, O LORD!', 'q2 Save me, O my God!', 'q1 Strike all my enemies on the jaw;', 'q2 break the teeth of the wicked.']);
    expect(await lines('WEB', 27, 4, 1, 2)).toEqual(['p Nebuchadnezzar the king,', 'p to all the peoples, nations, and languages, who dwell in all the earth:', 'p Peace be multiplied to you.', 'p It has seemed good to me to show the signs and wonders that the Most High God has worked toward me.']);
  });

  it('keeps the King James’s own paragraphs', async () => {
    const { paragraphs } = await loadChapter('KJV', 1, 1);
    expect(paragraphs.every((p) => p.style === 'p' && p.eng_offset === 0)).toBe(true);
    expect(paragraphs.length).toBeGreaterThan(5);
  });

  it('has every mark at the start of a word, in order, in a verse that’s there', async () => {
    const wrong: string[] = [];
    let marks = 0;
    for (const file of readdirSync(at('../lines'))) {
      const [, book, name] = /^book-(\d\d)-(\w+)\.json$/.exec(file)!;
      const version = name!.toUpperCase() as TranslationId;
      const text = new Map((await verseTexts(version, Number(book) * 1e6, Number(book) * 1e6 + 999_999)).map((v) => [v.verse_id, v.text]));
      for (const [verse, line] of Object.entries(JSON.parse(readFileSync(at(`../lines/${file}`), 'utf8')) as Record<string, string>)) {
        const words = text.get(Number(verse));
        const found = marksIn(Number(verse), line);
        marks += found.length;
        if (found.length !== line.split(' ').length || found.some((m, i) => i > 0 && m.eng_offset <= found[i - 1]!.eng_offset)) wrong.push(`${version} ${verse}: ${line}`);
        // where a verse starts is a start, whatever it starts with: "... for this reason"
        for (const { eng_offset: n } of found) if (!words || (n > 0 && (!/^[“‘([]*[\p{L}\p{N}]/u.test(words.slice(n)) || !/[\s—–]/.test(words[n - 1]!)))) wrong.push(`${version} ${verse} at ${n}: ${words?.slice(Math.max(0, n - 8), n + 12)}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(marks).toBeGreaterThan(80_000);
  });

  it('shows no publisher’s mark, wherever a verse is read', async () => {
    const MARK = /(?:^|\s)(?:i1?|c)(?=\s|$)|¶/;
    for (const t of ['BSB', 'KJV', 'WEB', 'ASV'] as const) expect((await verseTexts(t, 0, 99e6)).filter((v) => MARK.test(v.text) || v.text === 'TAV').map((v) => v.verse_id)).toEqual([]);
    expect((await compare(66_004_008, 66_004_008, ['ASV']))[0]!.verses[0]!.text).toContain('saying, Holy, holy, holy');
    expect((await search('ASV', 'Holy holy holy Almighty who was')).hits.map((h) => h.text)).toEqual([expect.stringContaining('saying, Holy, holy, holy')]);
  });

  it.skipIf(!FOLDERS.some((f) => existsSync(`${f}/bible-mobile-words.db`)))('shows none of them word by word either', async () => {
    const { text, words } = await interlinear('ASV', 66_004_008);
    expect(text).toContain('saying, Holy, holy, holy');
    expect(words.filter((w) => w.strongs.startsWith('G0040')).map((w) => w.eng)).toEqual(['Holy', 'holy', 'holy']);
  });
});

it('knows which line follows close', () => {
  const line = (style: 'p' | 'q1' | 'q2', stanza?: boolean) => ({ kind: 'para' as const, key: style, style, pieces: [], ...(stanza ? { stanza } : {}) });
  expect(isLine(line('p'))).toBe(false);
  expect(goesOn(line('q1'), line('q2'))).toBe(true);
  expect(goesOn(line('q2'), line('q1', true))).toBe(false);
  expect(goesOn(line('q2'), line('p'))).toBe(false);
  expect(goesOn(line('p'), line('p'))).toBe(false);
});
