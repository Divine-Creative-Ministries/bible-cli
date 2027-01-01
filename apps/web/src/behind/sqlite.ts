/** SQLite in the browser, and the little that's used of it. */
import init, { type Database, type PreparedStatement, type Sqlite3Static } from '@sqlite.org/sqlite-wasm';

export type { Database, Sqlite3Static };
export type Value = string | number | null;

let loading: Promise<Sqlite3Static> | null = null;
export function sqlite(): Promise<Sqlite3Static> {
  if (!loading) {
    // its other ways to a file need a page that's shut off from every other site, and logging in with Apple or Google opens one
    (globalThis as { sqlite3ApiConfig?: unknown }).sqlite3ApiConfig = { disable: { vfs: { opfs: true, 'opfs-wl': true, kvvfs: true } } };
    loading = init();
    loading.catch(() => (loading = null));
  }
  return loading;
}

function read<T>(s: PreparedStatement, args: readonly Value[], most = Infinity): T[] {
  try {
    if (args.length) s.bind(args as Value[]);
    const out: T[] = [];
    let names: string[] | null = null;
    while (out.length < most && s.step()) {
      names ??= s.getColumnNames([]) as string[];
      const row = s.get([]) as unknown[];
      out.push(Object.fromEntries(names.map((n, i) => [n, row[i]])) as T);
    }
    return out;
  } finally {
    s.reset();
    if (args.length) s.clearBindings();
  }
}

/** One database. A question that's asked again is kept ready. */
export class Shelf {
  private ready = new Map<string, PreparedStatement>();
  constructor(readonly db: Database) {}

  private statement(sql: string): PreparedStatement {
    let s = this.ready.get(sql);
    if (s) this.ready.delete(sql); // so the one that's gone unasked the longest is first
    else {
      s = this.db.prepare(sql);
      if (this.ready.size >= 120) {
        const [oldest, was] = this.ready.entries().next().value!;
        this.ready.delete(oldest);
        was.finalize();
      }
    }
    this.ready.set(sql, s);
    return s;
  }
  all<T>(sql: string, args: readonly Value[] = []): T[] {
    return read<T>(this.statement(sql), args);
  }
  first<T>(sql: string, args: readonly Value[] = []): T | null {
    return read<T>(this.statement(sql), args, 1)[0] ?? null;
  }
  run(sql: string, args: readonly Value[] = []): void {
    read(this.statement(sql), args);
  }
  exec(sql: string): void {
    this.db.exec(sql);
  }
  close(): void {
    for (const s of this.ready.values()) s.finalize();
    this.ready.clear();
    this.db.close();
  }
}
