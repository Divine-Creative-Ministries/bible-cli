/** The study shelf on a computer: one database in the user's home folder, shared by the terminal and the desktop app. */
import { randomBytes } from 'node:crypto';
import { chmodSync, closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname } from 'node:path';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { Db, Host } from './host.ts';

/** What this package needs, over node:sqlite. */
export function nodeDb(db: DatabaseSync): Db {
  return {
    getAllAsync: async <T>(sql: string, ...args: SQLInputValue[]) => db.prepare(sql).all(...args).map((r) => ({ ...r })) as T[],
    getFirstAsync: async <T>(sql: string, ...args: SQLInputValue[]) => {
      const r = db.prepare(sql).get(...args);
      return r ? ({ ...r } as T) : null;
    },
    runAsync: async (sql, ...args) => db.prepare(sql).run(...args),
    execAsync: async (sql) => db.exec(sql),
    withTransactionAsync: async (work) => {
      db.exec('BEGIN IMMEDIATE');
      try {
        await work();
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

/**
 * The way of keeping the file that lets one window read while another writes.
 * SQLite waits its turn for everything but the switch to it, so a brand-new
 * study opened in the app and the terminal at once would fail in one of them.
 */
function shared(db: DatabaseSync): void {
  for (let tries = 0; ; tries++) {
    try {
      return db.exec('PRAGMA journal_mode = WAL');
    } catch (e) {
      const busy = (((e as { errcode?: number }).errcode ?? 0) & 0xff) === 5;
      if (!busy || tries >= 250) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
}

export function nodeHost(path: string, more: Pick<Host, 'changed' | 'notesVisible'> = {}): Host {
  return {
    ...more,
    randomBytes: (n) => new Uint8Array(randomBytes(n)),
    open: async () => {
      const { DatabaseSync } = await import('node:sqlite');
      if (path !== ':memory:') {
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        // notes and prayers: nobody else who uses this computer can open it. SQLite gives its side files the same mode
        closeSync(openSync(path, 'a', 0o600));
        chmodSync(path, 0o600);
      }
      const db = new DatabaseSync(path);
      // the terminal and the desktop app may both have it open
      db.exec('PRAGMA busy_timeout = 5000');
      shared(db);
      return nodeDb(db);
    },
  };
}
