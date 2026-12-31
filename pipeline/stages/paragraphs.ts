import type { Database } from 'better-sqlite3';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { lookupBook, makeVerseId } from '../../src/canon.js';
import { RAW, log, parseStepRef, stepRows } from '../lib.js';

/**
 * Where the text starts a new paragraph.
 *
 * The Hebrew Bible marks its own: the scribes left a gap, and the manuscripts and
 * printed texts write פ for an open one (a new line) and ס for a closed one (a space).
 * They're far older than chapters, which came in the thirteenth century, and they often
 * run straight across them: the servant song is Isaiah 52:13–53:12, one paragraph. TAHOT
 * keeps them behind the last word before the gap.
 *
 * The Greek manuscripts have no agreed set, so the New Testament's come from an edition,
 * the SBL Greek New Testament, and say so: 'edition'.
 *
 * A gap inside a verse (91 in the Hebrew, 34 in the Greek) isn't kept: our texts are
 * cut by verse, so there's no place in an English verse to put it.
 */
export const PARAGRAPHS_DDL = `
CREATE TABLE paragraphs (
  verse_id INTEGER PRIMARY KEY,   -- the verse that begins it
  mark     TEXT NOT NULL CHECK (mark IN ('open','closed','edition'))
) WITHOUT ROWID;
`;

const MARKS: Record<string, 'open' | 'closed'> = { H9017: 'open', H9018: 'closed' };

function hebrewMarks(put: (verse: number, mark: 'open' | 'closed') => void): { inside: number } {
  let inside = 0;
  for (const file of ['TAHOT-1.txt', 'TAHOT-2.txt', 'TAHOT-3.txt', 'TAHOT-4.txt']) {
    let waiting: { mark: 'open' | 'closed'; verse: number } | null = null;
    for (const cells of stepRows(path.join(RAW, 'stepbible', file), /^[1-9A-Za-z]+\.\d+\.\d+/)) {
      const ref = parseStepRef(cells[0]!);
      if (!ref) continue;
      if (waiting) {
        // the paragraph starts with whatever comes next, unless that's another book
        if (ref.verseId === waiting.verse) inside++;
        else if (Math.floor(ref.verseId / 1_000_000) === Math.floor(waiting.verse / 1_000_000)) put(ref.verseId, waiting.mark);
        waiting = null;
      }
      const found = /\\(H901[78])/.exec(cells[4] ?? '');
      if (found) waiting = { mark: MARKS[found[1]!]!, verse: ref.verseId };
    }
  }
  return { inside };
}

/** The verse each paragraph of the edition starts with, in its own numbering. */
export function editionParagraphs(xml: string): { starts: string[]; inside: number } {
  const starts: string[] = [];
  let inside = 0;
  for (const [, body] of xml.matchAll(/<p>([\s\S]*?)<\/p>/g)) {
    const first = /<verse-number id="([^"]+)"|<w>/.exec(body!);
    if (first?.[1]) starts.push(first[1]);
    else if (first) inside++;
  }
  return { starts, inside };
}

/** Needs the numbering map, for the few Greek verses the English counts with another. */
export function stageParagraphs(core: Database): void {
  const has = core.prepare('SELECT 1 FROM verses WHERE verse_id = ?');
  const greek = core.prepare("SELECT spine_verse_id v FROM versification_map WHERE tradition = 'Greek' AND book_num = ? AND chapter = ? AND verse = ?");
  const ins = core.prepare('INSERT OR IGNORE INTO paragraphs (verse_id, mark) VALUES (?,?)');
  const open = core.prepare("UPDATE paragraphs SET mark = 'open' WHERE verse_id = ?");
  core.transaction(() => {
    const missing: number[] = [];
    const hebrew = hebrewMarks((verse, mark) => {
      if (!has.get(verse)) return void missing.push(verse);
      if (ins.run(verse, mark).changes === 0 && mark === 'open') open.run(verse);
    });
    if (missing.length > 0) throw new Error(`paragraphs start at verses that aren't in the text: ${missing.slice(0, 5).join(', ')}`);
    const n = core.prepare("SELECT SUM(mark='open') o, SUM(mark='closed') c FROM paragraphs").get() as { o: number; c: number };
    log(`hebrew paragraphs: ${n.o} open, ${n.c} closed (${hebrew.inside} more fall inside a verse)`);

    const at = path.join(RAW, 'sblgnt');
    const dir = fs.readdirSync(at).map((d) => path.join(at, d, 'data', 'sblgnt', 'xml')).find((d) => fs.existsSync(d));
    if (!dir) throw new Error('SBLGNT not found in .cache/raw/sblgnt — run pipeline/download.sh first.');
    let count = 0;
    let inside = 0;
    for (const file of fs.readdirSync(dir).sort()) {
      if (!file.endsWith('.xml') || file === 'sblgnt.xml') continue;
      const found = editionParagraphs(fs.readFileSync(path.join(dir, file), 'utf8'));
      inside += found.inside;
      for (const ref of found.starts) {
        const m = /^(.+?) (\d+):(\d+)$/.exec(ref);
        const book = m && lookupBook(m[1]!);
        if (!book) throw new Error(`${file}: can't read the reference '${ref}'`);
        const [chapter, verse] = [Number(m[2]), Number(m[3])];
        const id = makeVerseId(book.bookNum, chapter, verse);
        const spine = has.get(id) ? id : (greek.get(book.bookNum, chapter, verse) as { v: number } | undefined)?.v;
        if (!spine) throw new Error(`${file}: ${ref} has no place in the text`);
        count += ins.run(spine, 'edition').changes;
      }
    }
    log(`greek paragraphs from the SBL edition: ${count} (${inside} more fall inside a verse)`);
  })();
}
