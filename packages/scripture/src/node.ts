/** The packs on a computer: files in a folder, read with node:sqlite. */
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync, StatementSync } from 'node:sqlite';
import { PACKS, type PackDb, type PackId, type Packs } from './packs.ts';

function readOnly(db: DatabaseSync): PackDb {
  const ready = new Map<string, StatementSync>();
  const statement = (sql: string) => {
    let s = ready.get(sql);
    if (!s) ready.set(sql, (s = db.prepare(sql)));
    return s;
  };
  return {
    getAllAsync: async <T>(sql: string, ...args: Array<string | number>) => statement(sql).all(...args) as T[],
    getFirstAsync: async <T>(sql: string, ...args: Array<string | number>) => (statement(sql).get(...args) as T | undefined) ?? null,
  };
}

/** A pack that was cut short is no pack. */
const whole = (path: string, id: PackId) => existsSync(path) && statSync(path).size === PACKS[id].bytes;

/** Packs from the first of these folders that has them. */
export function nodePacks(folders: string[]): Packs {
  const opened = new Map<PackId, Promise<PackDb>>();
  const find = (id: PackId) => folders.map((f) => join(f, PACKS[id].file)).find((p) => whole(p, id));
  return {
    installed: (id) => opened.has(id) || !!find(id),
    open: (id) => {
      let db = opened.get(id);
      if (!db) {
        const path = find(id);
        if (!path) return Promise.reject(new Error(`${PACKS[id].title} is not downloaded`));
        db = import('node:sqlite').then(({ DatabaseSync }) => readOnly(new DatabaseSync(path, { readOnly: true })));
        opened.set(id, db);
      }
      return db;
    },
  };
}

/**
 * Fetches a pack into a folder and checks it's the one this version was made
 * for. `progress` hears how much of it is here, from 0 to 1.
 */
export async function fetchPack(id: PackId, folder: string, from: string, progress?: (done: number) => void, signal?: AbortSignal): Promise<void> {
  const { file, bytes, sha256, title } = PACKS[id];
  mkdirSync(folder, { recursive: true });
  const part = join(folder, `${file}.part`);
  try {
    // served gzipped, and unpacked by fetch on the way in
    const res = await fetch(`${from.replace(/\/$/, '')}/${file}`, { signal });
    if (!res.ok || !res.body) throw new Error(`${title} couldn’t be downloaded (HTTP ${res.status}).`);
    const out = createWriteStream(part);
    const failed = new Promise<never>((_, no) => out.once('error', no));
    failed.catch(() => undefined);
    const hash = createHash('sha256');
    let got = 0;
    for await (const chunk of res.body) {
      hash.update(chunk);
      got += chunk.length;
      if (!out.write(chunk)) await Promise.race([new Promise<void>((ok) => out.once('drain', () => ok())), failed]);
      progress?.(Math.min(1, got / bytes));
    }
    await Promise.race([new Promise<void>((ok) => out.end(() => ok())), failed]);
    if (hash.digest('hex') !== sha256) throw new Error(`${title} didn’t arrive in one piece. Try again.`);
    renameSync(part, join(folder, file));
  } catch (e) {
    rmSync(part, { force: true });
    throw e;
  }
}
