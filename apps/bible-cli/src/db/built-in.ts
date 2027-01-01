import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import type DatabaseT from 'better-sqlite3';

/**
 * The SQLite that comes with Node (22.16 and newer, for all of it), behind the part of
 * better-sqlite3 these tools use. It's the last one tried: for an install that
 * left the optional packages out, or a computer neither of their binaries runs on.
 */

const req = createRequire(import.meta.url);

// commands tell a query they can't read by this name
class SqliteError extends Error {}
function told<T>(work: () => T): T {
  try {
    return work();
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_SQLITE_ERROR') throw new SqliteError((e as Error).message);
    throw e;
  }
}

/** What a query says, without its text in quotes and its comments. */
const bare = (sql: string) => sql.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]|--[^\n]*|\/\*[^]*?\*\//g, ' ');
/** How many values it's waiting for. Node would fill in what's missing with nothing, and answer a question nobody asked. */
function wants(sql: string): number {
  const marks = bare(sql);
  return (marks.match(/\?/g) ?? []).length + new Set(marks.match(/[:@$][A-Za-z_]\w*/g)).size;
}

export function builtIn(): typeof DatabaseT | null {
  let sqlite: typeof import('node:sqlite');
  // Node says out loud that it's experimental, and a person looking up a verse can't do anything with that
  const warn = process.emitWarning;
  process.emitWarning = () => undefined;
  try {
    sqlite = req('node:sqlite') as typeof import('node:sqlite');
  } catch {
    return null; // an older Node, which doesn't have it
  } finally {
    process.emitWarning = warn;
  }
  // the first ones that had it couldn't name a query's columns
  if (!('columns' in sqlite.StatementSync.prototype)) return null;

  type Given = import('node:sqlite').SQLInputValue[];
  class Statement {
    readonly #it: import('node:sqlite').StatementSync;
    /** whether it gives rows back */
    readonly reader: boolean;
    /** Node doesn't say. Nothing is written either way: what asks has the file open to read only. */
    readonly readonly: boolean;
    readonly #wants: number;
    constructor(it: import('node:sqlite').StatementSync, sql: string) {
      // it reads the first and leaves the rest without a word
      if (bare(sql.slice(it.sourceSQL.length)).trim()) throw new RangeError('The supplied SQL string contains more than one statement');
      this.#it = it;
      this.#wants = wants(sql);
      this.reader = it.columns().length > 0;
      this.readonly = /^(?:\s|--[^\n]*\n|\/\*[^]*?\*\/)*(?:select|with|values|explain|pragma)\b/i.test(sql);
    }
    #enough(given: Given) {
      if (given.length < this.#wants) throw new RangeError('Too few parameter values were provided');
      return given;
    }
    all(...given: Given) {
      return told(() => this.#it.all(...this.#enough(given)));
    }
    get(...given: Given) {
      return told(() => this.#it.get(...this.#enough(given)));
    }
    run(...given: Given) {
      return told(() => this.#it.run(...this.#enough(given)));
    }
    *iterate(...given: Given) {
      const rows = told(() => this.#it.iterate(...this.#enough(given)));
      for (;;) {
        const { done, value } = told(() => rows.next());
        if (done) return;
        yield value;
      }
    }
    columns() {
      return this.#it.columns();
    }
  }
  class Database {
    readonly #it: import('node:sqlite').DatabaseSync;
    constructor(file: string, how: { readonly?: boolean; fileMustExist?: boolean } = {}) {
      if (how.fileMustExist && !fs.existsSync(file)) throw new SqliteError('unable to open database file');
      // another command may be writing to it, and is soon done
      this.#it = told(() => new sqlite.DatabaseSync(file, { readOnly: !!how.readonly, timeout: 5000 }));
    }
    prepare(sql: string) {
      return told(() => new Statement(this.#it.prepare(sql), sql));
    }
    exec(sql: string) {
      told(() => this.#it.exec(sql));
      return this;
    }
    pragma(text: string) {
      return this.prepare(`PRAGMA ${text}`).all();
    }
    /** All of it or none of it. */
    transaction<A extends unknown[], R>(work: (...a: A) => R) {
      return (...a: A): R => {
        this.exec('BEGIN');
        try {
          const made = work(...a);
          this.exec('COMMIT');
          return made;
        } catch (e) {
          try {
            this.exec('ROLLBACK');
          } catch {
            // a full disk has undone it already, and that's what to hear about
          }
          throw e;
        }
      };
    }
    close() {
      this.#it.close();
      return this;
    }
  }
  return Database as unknown as typeof DatabaseT;
}
