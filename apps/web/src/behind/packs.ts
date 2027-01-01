/**
 * The Bibles and the study tools, in the browser. Each is a file that's fetched
 * once, checked, and kept with what the site keeps, and read from there without
 * a connection. A tab reads its own, so nothing here waits for another one.
 */
import { PACKS, type PackDb, type PackId, type Packs } from '@bible-cli/scripture/packs';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { fromBlob, openToRead } from './files.ts';
import { sqlite, type Shelf } from './sqlite.ts';

const FOLDER = 'packs';
const ALL = Object.keys(PACKS) as PackId[];
/** A new version of a pack is another file, so one that's being read is never changed. */
const nameOf = (id: PackId): string => `${id}-${PACKS[id].sha256.slice(0, 12)}.db`;

/** Where the site keeps its files. Null where there's no such place, such as some private windows. */
async function folder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (!('createSyncAccessHandle' in FileSystemFileHandle.prototype)) return null;
    return await (await navigator.storage.getDirectory()).getDirectoryHandle(FOLDER, { create: true });
  } catch {
    return null;
  }
}

class NotWhole extends Error {}
/** Its last piece is only put down once all of it has proved to be right, so a file of the full size is a whole one. */
async function fetchInto(id: PackId, from: string, put: (piece: Uint8Array<ArrayBuffer>, at: number) => void, done: (part: number) => void): Promise<void> {
  const { file, bytes, sha256: sum, title } = PACKS[id];
  const res = await fetch(`${from}/${file}`);
  if (!res.ok || !res.body) throw new Error(`${title} couldn’t be downloaded (HTTP ${res.status}).`);
  const hash = sha256.create();
  let got = 0;
  let last: Uint8Array<ArrayBuffer> | null = null;
  const reader = res.body.getReader();
  for (;;) {
    const { done: end, value } = await reader.read();
    if (end) break;
    if (!value.length) continue;
    if (last) put(last, got - last.length);
    hash.update(value);
    got += value.length;
    last = value;
    if (got > bytes) break;
    done(Math.min(1, got / bytes));
  }
  if (!last || got !== bytes || bytesToHex(hash.digest()) !== sum) {
    void reader.cancel().catch(() => undefined);
    throw new NotWhole(`${title} didn’t arrive in one piece. Try again.`);
  }
  put(last, got - last.length);
}

export interface WebPacks extends Packs {
  /** brings one down, unless it's here. `done` hears how much of it is, from 0 to 1 */
  get(id: PackId, done?: (part: number) => void): Promise<void>;
  /** knows which are here already */
  ready: Promise<void>;
}

/** `opening` hears of one that something can't go on without, so it's fetched then and there. */
export function webPacks(from: string, opening: (id: PackId) => Promise<void>): WebPacks {
  const here = new Map<PackId, Blob>();
  const opened = new Map<PackId, Promise<PackDb>>();
  const coming = new Map<PackId, { hears: Set<(part: number) => void>; all: Promise<void> }>();

  async function look(id: PackId, dir: FileSystemDirectoryHandle): Promise<boolean> {
    try {
      const file = await (await dir.getFileHandle(nameOf(id))).getFile();
      if (file.size !== PACKS[id].bytes) return false;
      here.set(id, file);
      return true;
    } catch {
      return false;
    }
  }
  const ready = (async () => {
    const dir = await folder();
    if (!dir) return;
    await Promise.all(ALL.map((id) => look(id, dir)));
    // ones from an earlier version of the app
    const names = new Set(ALL.map(nameOf));
    for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) if (!names.has(name)) await dir.removeEntry(name).catch(() => undefined);
  })().catch(() => undefined);

  async function bring(id: PackId, done: (part: number) => void): Promise<void> {
    const dir = await folder();
    if (dir) {
      // one tab at a time. The next one finds it here
      const kept = await navigator.locks.request(`bible-cli pack ${nameOf(id)}`, async () => {
        if (await look(id, dir)) return true;
        let to: FileSystemSyncAccessHandle | null = null;
        try {
          to = await (await dir.getFileHandle(nameOf(id), { create: true })).createSyncAccessHandle();
          to.truncate(0);
          await fetchInto(
            id,
            from,
            (piece, at) => {
              if (to!.write(piece, { at }) !== piece.length) throw new DOMException('No room', 'QuotaExceededError');
            },
            done,
          );
          to.flush();
        } catch (e) {
          to?.close();
          to = null;
          await dir.removeEntry(nameOf(id)).catch(() => undefined);
          // there's no room to keep it, or no leave to. It can still be read while this window is open
          if (e instanceof DOMException && e.name !== 'AbortError') return false;
          throw e;
        }
        to.close();
        return look(id, dir);
      });
      if (kept) return;
    }
    const parts: Array<Uint8Array<ArrayBuffer>> = [];
    await fetchInto(id, from, (piece) => void parts.push(piece), done);
    here.set(id, new Blob(parts));
  }

  const packs: WebPacks = {
    ready,
    installed: (id) => here.has(id),
    get: async (id, done) => {
      await ready;
      if (here.has(id)) return;
      let c = coming.get(id);
      if (!c) {
        const hears = new Set<(part: number) => void>();
        c = { hears, all: bring(id, (part) => hears.forEach((f) => f(part))).finally(() => coming.delete(id)) };
        coming.set(id, c);
      }
      if (done) c.hears.add(done);
      await c.all;
    },
    open: (id) => {
      let db = opened.get(id);
      if (!db) {
        db = (async () => {
          await ready;
          if (!here.has(id)) await opening(id);
          const file = here.get(id);
          if (!file) throw new Error(`${PACKS[id].title} is not downloaded`);
          const shelf: Shelf = openToRead(await sqlite(), nameOf(id), fromBlob(file));
          return {
            getAllAsync: async <T>(sql: string, ...args: Array<string | number>) => shelf.all<T>(sql, args),
            getFirstAsync: async <T>(sql: string, ...args: Array<string | number>) => shelf.first<T>(sql, args),
          };
        })();
        opened.set(id, db);
        db.catch(() => opened.delete(id));
      }
      return db;
    },
  };
  return packs;
}
