/**
 * Finding things in someone's study by what they mean, not only by the words
 * in them (search_my_study). Notes, research and questions are cut into pieces
 * of a paragraph or so. Each piece is kept twice: as words, which SQLite looks
 * up, and as a row of numbers from a model that puts pieces with a similar
 * meaning close together. A search asks both and puts the two lists together.
 *
 * It all stays inside the person's own Durable Object. The model runs on
 * Cloudflare, where the study already is; it keeps nothing and learns nothing
 * from it. Without the model, searching by word still works.
 *
 * Triggers keep track of what's changed, so nothing that writes to the study
 * has to remember to say so, and what's deleted is gone from here with it.
 */
import type { Env } from './env.ts';
import { NOTES_AVERAGE, QUESTIONS_AVERAGE } from './find-average.ts';

export const FIND_KINDS = ['note', 'research', 'question'] as const;
export type FindKind = (typeof FIND_KINDS)[number];

const MODEL = '@cf/google/embeddinggemma-2';
/** close to the full size of 768 in what it finds, at a third of the room */
export const SIZE = 256;
/** pieces sent to the model at a time */
const BATCH = 48;
/** batches one search waits for, when a lot has just arrived. The rest is read a little later. */
const WHILE_SEARCHING = 4;
/** Batches one alarm reads before it lets something else have a turn. */
const PER_ALARM = 10;
/** A note being written arrives again and again, so reading it waits until things are quiet. */
const QUIET_MS = 20_000;
const TRY_AGAIN_MS = 10 * 60_000;
const DAY_MS = 86_400_000;
/** Pieces the model reads for one account in a day: some ten thousand notes, for about a cent. More than that waits for the next day, and is found by its words until then. */
export const PIECES_A_DAY = 20_000;
/** Pieces further from the question than this aren't about it. scripts/search-average.mjs measures it. */
export const CLOSE_ENOUGH = 0.16;
const PIECE = 1200;
/** as far down each list as it's worth looking */
const DEEP = 300;

/** what goes into the queue, and what an item's trigger is called */
const WATCHED = [
  { table: 'study', kind: "'note'", when: (r: string) => `${r}.type = 'note'` },
  { table: 'items', kind: '%.kind', when: (r: string) => `${r}.kind IN ('note', 'research')` },
  { table: 'questions', kind: "'question'", when: () => '1' },
];
const watch = ({ table, kind, when }: (typeof WATCHED)[number]) => `
CREATE TRIGGER IF NOT EXISTS find_new_${table} AFTER INSERT ON ${table} WHEN ${when('NEW')} BEGIN
  INSERT OR IGNORE INTO find_queue (kind, id) VALUES (${kind.replace('%', 'NEW')}, NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS find_changed_${table} AFTER UPDATE ON ${table} WHEN ${when('NEW')} BEGIN
  INSERT OR IGNORE INTO find_queue (kind, id) VALUES (${kind.replace('%', 'NEW')}, NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS find_gone_${table} AFTER DELETE ON ${table} WHEN ${when('OLD')} BEGIN
  DELETE FROM find_words WHERE rowid IN (SELECT n FROM find_pieces WHERE kind = ${kind.replace('%', 'OLD')} AND id = OLD.id);
  DELETE FROM find_pieces WHERE kind = ${kind.replace('%', 'OLD')} AND id = OLD.id;
  DELETE FROM find_queue WHERE kind = ${kind.replace('%', 'OLD')} AND id = OLD.id;
END;`;

const FIND_SCHEMA = `
CREATE TABLE IF NOT EXISTS find_read (day INTEGER PRIMARY KEY, n INTEGER NOT NULL); -- pieces read today, days since 1970
CREATE TABLE IF NOT EXISTS find_queue (kind TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (kind, id));
CREATE TABLE IF NOT EXISTS find_pieces (
  n INTEGER PRIMARY KEY AUTOINCREMENT,  -- never used again, so a late answer from the model can't land on another piece
  kind TEXT NOT NULL,                   -- note | research | question
  id TEXT NOT NULL,
  v BLOB                                -- ${SIZE} numbers from -127 to 127; NULL until the model has read it
);
CREATE INDEX IF NOT EXISTS find_pieces_of ON find_pieces(kind, id);
CREATE INDEX IF NOT EXISTS find_pieces_unread ON find_pieces(n) WHERE v IS NULL;
CREATE VIRTUAL TABLE IF NOT EXISTS find_words USING fts5(title, body, tokenize = 'porter unicode61 remove_diacritics 2');
${WATCHED.map(watch).join('')}
`;

/** What there is to find in one thing. */
export interface Findable {
  title: string;
  body: string;
}

/** One thing a search found, closest first. */
export interface Hit {
  kind: FindKind;
  id: string;
  /** the part of it that fits best */
  excerpt: string;
  /** it has some of the words, it means something close, or both */
  by: 'words' | 'meaning' | 'both';
}

/** Cuts a text where it pauses: between paragraphs, then sentences, then words. */
export function pieces(body: string, most = PIECE): string[] {
  const out: string[] = [];
  let now = '';
  const add = (part: string, gap: string) => {
    if (now && now.length + gap.length + part.length > most) {
      out.push(now);
      now = '';
    }
    now = now ? now + gap + part : part;
  };
  for (const para of body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)) {
    if (para.length <= most) {
      add(para, '\n\n');
      continue;
    }
    // something said out loud can be one long paragraph, or have no full stops at all
    for (const sentence of para.match(/[^.!?\n]+[.!?]*["”’)]*\s*|\n+|[.!?]+\s*/g) ?? [para]) {
      for (let rest = sentence.trim(); rest; ) {
        const space = rest.length > most ? rest.lastIndexOf(' ', most) : -1;
        const cut = rest.length <= most ? rest.length : space > 0 ? space : most;
        add(rest.slice(0, cut).trim(), ' ');
        rest = rest.slice(cut).trim();
      }
    }
  }
  if (now) out.push(now);
  return out;
}

// words so common that having them in common says nothing
const COMMON = new Set('a about all am an and any are as at be been but by can did do does for from had has have he her him his how i if in into is it its just me my no not of on or our she so that the their them then there they this to up was we were what when where which who why will with you your'.split(' '));
/** The question as SQLite's search wants it: any of its words, none of them read as a command. */
export function anyOf(query: string): string | null {
  const all = [...new Set(query.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])].slice(0, 40);
  const telling = all.filter((w) => !COMMON.has(w));
  const words = telling.length ? telling : all;
  return words.length ? words.map((w) => `"${w}"`).join(' OR ') : null;
}

const unpacked = (base64: string): number[] => {
  const raw = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return Array.from(new Int16Array(raw.buffer), (x) => x / 32767);
};
/** What all notes have in common, and all questions (scripts/search-average.mjs). */
export const AVERAGE = { note: unpacked(NOTES_AVERAGE), question: unpacked(QUESTIONS_AVERAGE) };

const oneLong = (numbers: readonly number[]): number[] => {
  const far = Math.hypot(...numbers) || 1;
  return numbers.map((x) => x / far);
};
/** The model's numbers less what they all have in common, each rounded to a byte. */
export function pack(numbers: readonly number[], average: readonly number[] = []): Uint8Array {
  const own = oneLong(oneLong(numbers).map((x, i) => x - (average[i] ?? 0)));
  // the largest fills the byte, so little is lost to rounding
  const most = Math.max(...own.map(Math.abs)) || 1;
  return new Uint8Array(Int8Array.from(own, (x) => Math.round((x / most) * 127)).buffer);
}
const bytes = (v: ArrayBuffer | Uint8Array): Int8Array => (v instanceof Uint8Array ? new Int8Array(v.buffer, v.byteOffset, v.byteLength) : new Int8Array(v));
/** 1 is the same meaning, 0 has nothing to do with it. */
export function closeness(a: Int8Array, b: Int8Array): number {
  let sum = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i]! * b[i]!;
    aa += a[i]! * a[i]!;
    bb += b[i]! * b[i]!;
  }
  return aa && bb ? sum / Math.sqrt(aa * bb) : 0;
}

const asAsked = (query: string) => `task: search result | query: ${query}`;
const asKept = (title: string, body: string) => `title: ${title || 'none'} | text: ${body || title}`;

export class Finder {
  /** after the model didn't answer: not before this */
  private notBefore = 0;

  constructor(
    private sql: SqlStorage,
    private transaction: <T>(f: () => T) => T,
    private ai: Env['AI'],
    /** what one thing says, or null when agents may not find it */
    private look: (kind: FindKind, id: string) => Findable | null,
    /** agents may read the study at all */
    private allowed: () => boolean,
    /** and the model may too. When it may not, things are found by their words. */
    private mayRead: () => boolean,
  ) {}

  /** Call it after every table it watches is there. */
  prepare(): void {
    const isNew = !this.sql.exec('PRAGMA table_info(find_pieces)').toArray().length;
    this.sql.exec(FIND_SCHEMA);
    // an account from before there was this has everything still to read
    if (isNew) for (const { table, kind, when } of WATCHED) this.sql.exec(`INSERT OR IGNORE INTO find_queue (kind, id) SELECT ${kind.replace('%', table)}, id FROM ${table} WHERE ${when(table)}`);
  }

  private any(sql: string): boolean {
    return this.sql.exec(sql).toArray().length > 0;
  }
  /** When there's next something to read, or null when it's all been read. */
  next(): number | null {
    if (!this.allowed()) return null;
    const waiting = this.any('SELECT 1 FROM find_queue LIMIT 1') || (this.ai && this.mayRead() && this.any('SELECT 1 FROM find_pieces WHERE v IS NULL LIMIT 1'));
    if (!waiting) return null;
    return Math.max(Date.now() + QUIET_MS, this.notBefore, this.left() ? 0 : (Math.floor(Date.now() / DAY_MS) + 1) * DAY_MS);
  }

  /** How many more pieces may be read today. */
  private left(): number {
    const today = this.sql.exec<{ n: number }>('SELECT n FROM find_read WHERE day = ?', Math.floor(Date.now() / DAY_MS)).toArray()[0];
    return Math.max(0, PIECES_A_DAY - (today?.n ?? 0));
  }
  private count(n: number): void {
    const today = Math.floor(Date.now() / DAY_MS);
    this.sql.exec('DELETE FROM find_read WHERE day <> ?', today);
    this.sql.exec('INSERT INTO find_read (day, n) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET n = n + excluded.n', today, n);
  }

  /** Cuts up what's changed since last time. What hasn't changed keeps its numbers. */
  private take(): void {
    this.transaction(() => {
      for (const { kind, id } of this.sql.exec<{ kind: FindKind; id: string }>('SELECT kind, id FROM find_queue').toArray()) {
        const have = this.sql.exec<{ n: number; title: string; body: string }>('SELECT p.n, w.title, w.body FROM find_pieces p JOIN find_words w ON w.rowid = p.n WHERE p.kind = ? AND p.id = ? ORDER BY p.n', kind, id).toArray();
        const it = this.look(kind, id);
        const want = it ? (it.body.trim() ? pieces(it.body) : it.title ? [''] : []) : [];
        const same = have.filter((h) => it && h.title === it.title && want.includes(h.body));
        for (const h of have) {
          if (same.includes(h)) continue;
          this.sql.exec('DELETE FROM find_words WHERE rowid = ?', h.n);
          this.sql.exec('DELETE FROM find_pieces WHERE n = ?', h.n);
        }
        for (const body of want) {
          if (same.some((h) => h.body === body)) continue;
          const { n } = this.sql.exec<{ n: number }>('INSERT INTO find_pieces (kind, id) VALUES (?, ?) RETURNING n', kind, id).one();
          this.sql.exec('INSERT INTO find_words (rowid, title, body) VALUES (?, ?, ?)', n, it!.title, body);
        }
        this.sql.exec('DELETE FROM find_queue WHERE kind = ? AND id = ?', kind, id);
      }
    });
  }

  /** Has the model read some pieces, and the question if there is one. Null when it can't. */
  private async read(query?: string): Promise<{ query: Int8Array | null; more: boolean } | null> {
    if (!this.ai || Date.now() < this.notBefore || !this.mayRead()) return null;
    const waiting = this.sql.exec<{ n: number; title: string; body: string }>('SELECT w.rowid AS n, w.title, w.body FROM find_pieces p JOIN find_words w ON w.rowid = p.n WHERE p.v IS NULL ORDER BY p.n DESC LIMIT ?', Math.min(BATCH, this.left())).toArray();
    const input = [...(query ? [asAsked(query)] : []), ...waiting.map((w) => asKept(w.title, w.body))];
    if (!input.length) return { query: null, more: false };
    if (waiting.length) this.count(waiting.length);
    try {
      const said = (await this.ai.run(MODEL, { input, dimensions: SIZE })) as { data?: Array<{ embedding?: number[] }> };
      const read = input.map((_, i) => said.data?.[i]?.embedding);
      if (read.some((v) => v?.length !== SIZE)) throw new Error(`expected ${input.length} rows of ${SIZE}`);
      const asked = query ? bytes(pack(read.shift()!, AVERAGE.question)) : null;
      const packed = read.map((v) => pack(v!, AVERAGE.note));
      waiting.forEach((w, i) => this.sql.exec('UPDATE find_pieces SET v = ? WHERE n = ?', packed[i] as unknown as ArrayBuffer, w.n));
      return { query: asked, more: waiting.length === BATCH };
    } catch (err) {
      // what it was about stays out of the log
      console.error('the search model didn’t answer', err instanceof Error ? err.name : '');
      this.notBefore = Date.now() + TRY_AGAIN_MS;
      return null;
    }
  }

  /** Reads what's waiting, a limited amount at a time. */
  async catchUp(): Promise<void> {
    if (!this.allowed()) return;
    this.take();
    for (let i = 0; i < PER_ALARM; i++) if (!(await this.read())?.more) return;
  }

  /** What fits the question, closest first, and whether meaning was looked at as well as words. */
  async find(query: string, kinds: readonly FindKind[]): Promise<{ hits: Hit[]; byMeaning: boolean }> {
    this.take();
    let answer = await this.read(query);
    const asked = answer?.query ?? null;
    for (let i = 1; answer?.more && i < WHILE_SEARCHING; i++) answer = await this.read();

    const wanted = (kind: string) => kinds.includes(kind as FindKind);
    const match = anyOf(query);
    const byWord = match
      ? this.sql.exec<{ n: number; kind: string; id: string }>('SELECT p.n, p.kind, p.id FROM find_words w JOIN find_pieces p ON p.n = w.rowid WHERE find_words MATCH ? ORDER BY bm25(find_words, 2.0, 1.0) LIMIT ?', match, DEEP * 2).toArray().filter((r) => wanted(r.kind))
      : [];
    const near: Array<{ n: number; kind: string; id: string; close: number }> = [];
    if (asked) {
      for (const r of this.sql.exec<{ n: number; kind: string; id: string; v: ArrayBuffer }>('SELECT n, kind, id, v FROM find_pieces WHERE v IS NOT NULL')) {
        if (!wanted(r.kind)) continue;
        const close = closeness(asked, bytes(r.v));
        if (close >= CLOSE_ENOUGH) near.push({ n: r.n, kind: r.kind, id: r.id, close });
      }
      near.sort((a, b) => b.close - a.close);
    }

    // each list says only what comes before what, so a place in one counts the same as a place in the other
    const found = new Map<string, { kind: FindKind; id: string; n: number; words: number; meaning: number }>();
    const count = (list: Array<{ n: number; kind: string; id: string }>, way: 'words' | 'meaning') => {
      let place = 0;
      for (const r of list) {
        const key = `${r.kind}/${r.id}`;
        const f = found.get(key) ?? { kind: r.kind as FindKind, id: r.id, n: r.n, words: 0, meaning: 0 };
        if (f[way]) continue; // a better piece of the same thing was there already
        if (++place > DEEP) break;
        f[way] = 1 / (20 + place);
        // the piece that means it is a better one to show than one that shares a word
        if (way === 'meaning') f.n = r.n;
        found.set(key, f);
      }
    };
    count(byWord, 'words');
    count(near, 'meaning');
    const hits = [...found.values()]
      .sort((a, b) => b.words + b.meaning - (a.words + a.meaning))
      .map(({ kind, id, n, words, meaning }): Hit => ({
        kind, id, by: words && meaning ? 'both' : words ? 'words' : 'meaning',
        excerpt: this.sql.exec<{ body: string }>('SELECT body FROM find_words WHERE rowid = ?', n).toArray()[0]?.body ?? '',
      }));
    return { hits, byMeaning: asked !== null };
  }
}
