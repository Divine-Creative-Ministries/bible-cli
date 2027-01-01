/**
 * Lets SQLite read a file the browser holds, a piece at a time, so a Bible of 8
 * MB or 80 takes no more memory than what's being read. Nothing is ever written,
 * so any number of tabs can have the same one open.
 */
import { Shelf, type Sqlite3Static } from './sqlite.ts';

const PIECE = 64 * 1024;
/** about 24 MB, for all of them together */
const MOST = 384;

export interface Source {
  size: number;
  /** what's from `from` up to `to` */
  read(from: number, to: number): Uint8Array;
}
export function fromBlob(blob: Blob): Source {
  const reader = new FileReaderSync();
  return { size: blob.size, read: (from, to) => new Uint8Array(reader.readAsArrayBuffer(blob.slice(from, to))) };
}

/** Pieces that were read lately. The one that's gone unread the longest makes room. */
export class Pieces {
  private kept = new Map<string, Uint8Array>();
  constructor(private most = MOST) {}

  /** Copies `into.length` bytes from `at` on, and says how many there were. */
  copy(name: string, source: Source, at: number, into: Uint8Array): number {
    let done = 0;
    while (done < into.length && at + done < source.size) {
      const n = Math.floor((at + done) / PIECE);
      const piece = this.piece(name, source, n);
      const from = at + done - n * PIECE;
      const part = piece.subarray(from, from + into.length - done);
      if (!part.length) break;
      into.set(part, done);
      done += part.length;
    }
    return done;
  }
  private piece(name: string, source: Source, n: number): Uint8Array {
    const key = `${name} ${n}`;
    let p = this.kept.get(key);
    if (p) this.kept.delete(key);
    else {
      p = source.read(n * PIECE, Math.min(source.size, (n + 1) * PIECE));
      if (this.kept.size >= this.most) this.kept.delete(this.kept.keys().next().value!);
    }
    this.kept.set(key, p);
    return p;
  }
}

const VFS = 'bible-cli-files';
const sources = new Map<string, Source>();
const pieces = new Pieces();
let added = false;

/* eslint-disable @typescript-eslint/no-explicit-any -- SQLite's own structures come without types */
function addTo(sqlite3: Sqlite3Static): void {
  if (added) return;
  added = true;
  const { capi, wasm } = sqlite3 as any;
  const open = new Map<number, { name: string; source: Source }>();
  const heap = (): Uint8Array => wasm.heap8u();
  const io = new capi.sqlite3_io_methods();
  io.$iVersion = 1;
  const vfs = new capi.sqlite3_vfs();
  const usual = new capi.sqlite3_vfs(capi.sqlite3_vfs_find(null));
  vfs.$iVersion = 1;
  vfs.$szOsFile = capi.sqlite3_file.structInfo.sizeof;
  vfs.$mxPathname = 256;
  vfs.$xRandomness = usual.$xRandomness;
  vfs.$xSleep = usual.$xSleep;
  vfs.$xCurrentTime = usual.$xCurrentTime;
  usual.dispose();
  const no = () => capi.SQLITE_READONLY;
  const fine = () => 0;
  sqlite3.vfs.installVfs({
    io: {
      struct: io,
      methods: {
        xClose: (f: number) => (open.delete(Number(f)), 0),
        xRead: (f: number, to: number, n: number, at: bigint) => {
          const file = open.get(Number(f));
          if (!file) return capi.SQLITE_IOERR_READ;
          const into = heap().subarray(Number(to), Number(to) + n);
          try {
            const got = pieces.copy(file.name, file.source, Number(at), into);
            if (got === n) return 0;
            into.fill(0, got);
            return capi.SQLITE_IOERR_SHORT_READ;
          } catch {
            // the browser cleared what this site keeps while the page was open
            return capi.SQLITE_IOERR_READ;
          }
        },
        xWrite: no,
        xTruncate: no,
        xSync: fine,
        xFileSize: (f: number, to: number) => (wasm.poke(to, BigInt(open.get(Number(f))?.source.size ?? 0), 'i64'), 0),
        xLock: fine,
        xUnlock: fine,
        xCheckReservedLock: (_f: number, to: number) => (wasm.poke(to, 0, 'i32'), 0),
        xFileControl: () => capi.SQLITE_NOTFOUND,
        xSectorSize: () => 4096,
        xDeviceCharacteristics: () => capi.SQLITE_IOCAP_IMMUTABLE,
      },
    },
  } as any);
  sqlite3.vfs.installVfs({
    vfs: {
      struct: vfs,
      name: VFS,
      methods: {
        xOpen: (_v: number, zName: number, f: number, flags: number, outFlags: number) => {
          const name = zName ? String(wasm.cstrToJs(zName)).replace(/^\//, '') : '';
          const source = sources.get(name);
          if (!source) return capi.SQLITE_CANTOPEN;
          open.set(Number(f), { name, source });
          const file = new capi.sqlite3_file(f);
          file.$pMethods = io.pointer;
          file.dispose();
          if (outFlags) wasm.poke(outFlags, flags, 'i32');
          return 0;
        },
        xDelete: no,
        xAccess: (_v: number, _name: number, _flags: number, to: number) => (wasm.poke(to, 0, 'i32'), 0),
        xFullPathname: (_v: number, zName: number, n: number, to: number) => (wasm.cstrncpy(to, zName, n) < n ? 0 : capi.SQLITE_CANTOPEN),
        xGetLastError: fine,
      },
    },
  } as any);
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Opens a database that only ever gets read. */
export function openToRead(sqlite3: Sqlite3Static, name: string, source: Source): Shelf {
  addTo(sqlite3);
  sources.set(name, source);
  const db = new sqlite3.oo1.DB({ filename: `file:${name}?immutable=1`, flags: 'r', vfs: VFS });
  const shelf = new Shelf(db);
  shelf.exec('PRAGMA temp_store = MEMORY');
  return shelf;
}
