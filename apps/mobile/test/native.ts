/// <reference types="node" />
/** Stand-ins for the native modules, with real SQLite underneath, so the tests run the app's own queries. */
import type { DatabaseSync as Database, SQLInputValue } from 'node:sqlite';
import { vi } from 'vitest';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');

/** The part of expo-sqlite the app uses, over node:sqlite. */
export function expoDatabase(db: Database) {
  return {
    getAllAsync: async (sql: string, ...args: SQLInputValue[]) => db.prepare(sql).all(...args).map((r) => ({ ...r })),
    getFirstAsync: async (sql: string, ...args: SQLInputValue[]) => {
      const r = db.prepare(sql).get(...args);
      return r ? { ...r } : null;
    },
    runAsync: async (sql: string, ...args: SQLInputValue[]) => db.prepare(sql).run(...args),
    execAsync: async (sql: string) => db.exec(sql),
    withTransactionAsync: async (work: () => Promise<void>) => {
      db.exec('BEGIN');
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

vi.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => expoDatabase(new DatabaseSync(':memory:')) }));
vi.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => crypto.getRandomValues(new Uint8Array(n)) }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default } }));
