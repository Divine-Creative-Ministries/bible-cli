/**
 * Your study, in the browser: one database, kept with what the site keeps, and
 * a second for the account, so nothing that's undone in the first can lose a
 * key. SQLite holds both to itself, so only one tab has them open at a time
 * (lead.ts), and the tab lets go of them for the next.
 */
import type { Keeps, Kept } from '@bible-cli/account/browser';
import type { Db, Value } from '@bible-cli/study';
import type { SAHPoolUtil } from '@sqlite.org/sqlite-wasm';
import { Shelf, sqlite } from './sqlite.ts';

export interface Room {
  study: Shelf;
  account: Shelf;
}

let pool: SAHPoolUtil | null = null;
let room: Room | null = null;
/** what's under way that can't be cut off in the middle */
let writing: Promise<unknown> = Promise.resolve();

/** Is there somewhere to put it? A private window may have nowhere, and then what's written there goes when it's closed. */
let kept: Promise<boolean> | null = null;
export const canKeep = (): Promise<boolean> =>
  (kept ??= (async () => {
    try {
      if (!('createSyncAccessHandle' in FileSystemFileHandle.prototype)) return false;
      await navigator.storage.getDirectory();
      return true;
    } catch {
      return false;
    }
  })());

export async function openStudy(): Promise<void> {
  if (room) return;
  const sqlite3 = await sqlite();
  if (await canKeep()) {
    // Without `preserveOnInitFailure` it erases everything it holds when it can't start, such as when another tab still has it open.
    // The last one lets it be tried again after that. Its own types leave it out
    const how = { name: 'bible-cli-study', directory: 'study', initialCapacity: 8, preserveOnInitFailure: true, forceReinitIfPreviouslyFailed: true };
    if (pool) await pool.unpauseVfs();
    else pool = await sqlite3.installOpfsSAHPoolVfs(how);
    room = { study: new Shelf(new pool.OpfsSAHPoolDb('/study.db')), account: new Shelf(new pool.OpfsSAHPoolDb('/account.db')) };
  } else {
    room = { study: new Shelf(new sqlite3.oo1.DB(':memory:')), account: new Shelf(new sqlite3.oo1.DB(':memory:')) };
  }
  // the package asks for this once, and here it's opened again each time it's this tab's turn
  room.study.exec('PRAGMA foreign_keys = ON; PRAGMA temp_store = MEMORY;');
  room.account.exec('CREATE TABLE IF NOT EXISTS kept (id INTEGER PRIMARY KEY CHECK (id = 1), body TEXT NOT NULL)');
}

/** Lets go of it, once what's being written is down. Kept only in memory, it stays, or it would be gone. */
export async function closeStudy(): Promise<void> {
  await writing.catch(() => undefined);
  if (!room || !pool) return;
  const was = room;
  room = null;
  was.study.close();
  was.account.close();
  pool.pauseVfs();
}

function open(): Room {
  if (!room) throw new Error('Your study is open in another tab just now. Try again in a moment.');
  return room;
}

/** What @bible-cli/study is lent. It asks for it once, and what's behind it comes and goes. */
export const studyDb: Db = {
  getAllAsync: async <T>(sql: string, ...args: Value[]) => open().study.all<T>(sql, args),
  getFirstAsync: async <T>(sql: string, ...args: Value[]) => open().study.first<T>(sql, args),
  runAsync: async (sql, ...args) => open().study.run(sql, args),
  execAsync: async (sql) => open().study.exec(sql),
  withTransactionAsync: (work) => {
    const run = (async () => {
      const { study } = open();
      study.exec('BEGIN IMMEDIATE');
      try {
        await work();
        study.exec('COMMIT');
      } catch (e) {
        study.exec('ROLLBACK');
        throw e;
      }
    })();
    writing = run;
    return run;
  },
};

/** What the account keeps: what opens it, and the key to the study. */
export const accountKept: Keeps = {
  read() {
    const r = open().account.first<{ body: string }>('SELECT body FROM kept');
    return r ? (JSON.parse(r.body) as Partial<Kept>) : {};
  },
  write(change) {
    const now = { ...this.read(), ...change };
    open().account.run('INSERT INTO kept (id, body) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET body = excluded.body', [JSON.stringify(now)]);
    return now;
  },
};
