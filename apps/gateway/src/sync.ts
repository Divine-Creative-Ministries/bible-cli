/**
 * The locked copy of someone's study that keeps their devices in step. Each
 * record arrives in a box only their devices can open, so all this knows is
 * which record it is, when it changed and which device sent it. The later
 * change wins; a deleted record is one more box.
 *
 * It has nothing to do with agents. What they may read is `study` (companion.ts),
 * which the user agrees to separately.
 */
import { MAX_GONE_BOX, MAX_SYNC_BATCH, MAX_SYNC_BOX, type SyncPage, type SyncPush, type SyncRecord } from '@bible-cli/api-schema';
import { InputError } from './study.ts';
import { ulid } from './util.ts';

export const SYNC_SCHEMA = `
CREATE TABLE IF NOT EXISTS sync (
  rev INTEGER PRIMARY KEY AUTOINCREMENT, -- its place in line, for other devices to pick up
  k TEXT NOT NULL UNIQUE,                -- which record: note/01J…
  at INTEGER NOT NULL,                   -- when it changed
  device TEXT NOT NULL,                  -- who sent it
  box TEXT NOT NULL                      -- what it says, locked by the user's own devices
);
`;

/** What one answer may carry. A box can be as long as a page by itself. */
const PAGE = 200;
const PAGE_CHARS = 1_500_000;
/** What one account may come to, with everything in it. Far more than a lifetime of notes; an anonymous account can't fill the disk. */
export const MAX_BYTES = 512 * 1024 * 1024;
/** Recordings stop here, a day or so of talking, so there's always room left for words. */
const VOICE_BYTES = 400 * 1024 * 1024;
const AHEAD_MS = 5 * 60_000;

export type SyncRefusal = 'sync_off' | 'other_key' | 'full';

export const KEY_ID = /^[A-Za-z0-9_-]{16}$/;
const RECORD = /^[a-z_]{1,20}\/[A-Za-z0-9_-]{1,64}$/;
const BOX = /^[A-Za-z0-9_-]+$/;

export function validateSync(raw: unknown, now = Date.now()): SyncPush {
  const b = raw as Partial<Record<keyof SyncPush, unknown>> | null | undefined;
  if (!b || typeof b !== 'object' || typeof b.key_id !== 'string' || !KEY_ID.test(b.key_id)) throw new InputError("'key_id' is required.");
  if (!Number.isSafeInteger(b.after) || (b.after as number) < 0) throw new InputError("'after' must be a whole number.");
  if (!Array.isArray(b.records) || b.records.length > MAX_SYNC_BATCH) throw new InputError(`'records' must be a list of at most ${MAX_SYNC_BATCH}.`);
  const records = b.records.map((x): SyncRecord => {
    const r = x as Partial<Record<keyof SyncRecord, unknown>> | null;
    if (!r || typeof r.k !== 'string' || !RECORD.test(r.k)) throw new InputError('Each record needs to say which one it is.');
    if (!Number.isSafeInteger(r.at) || (r.at as number) <= 0 || (r.at as number) > now + AHEAD_MS) throw new InputError('A record has a time that hasn’t come yet.');
    if (typeof r.box !== 'string' || r.box.length > MAX_SYNC_BOX || !BOX.test(r.box)) throw new InputError('A record isn’t in a box this gateway takes.');
    return { k: r.k, at: r.at as number, box: r.box };
  });
  return { key_id: b.key_id, after: b.after as number, records, mine: b.mine === true, start: b.start === true, by_itself: b.by_itself === true };
}

type Row = { rev: number; k: string; at: number; box: string };

export class SyncCopy {
  constructor(
    private sql: SqlStorage,
    private transaction: <T>(f: () => T) => T,
  ) {}

  /** null when no copy is kept */
  private state(): { key_id: string; epoch: string } | null {
    const row = this.sql.exec<{ value: string }>("SELECT value FROM settings WHERE key = 'sync'").toArray()[0];
    return row ? (JSON.parse(row.value) as { key_id: string; epoch: string }) : null;
  }
  on(): boolean {
    return this.state() !== null;
  }
  /** Which key it's locked with, so a new device knows whether the one it has fits. It doesn't open anything. */
  keyId(): string | null {
    return this.state()?.key_id ?? null;
  }

  /** The newest change that didn't come from this device. */
  newest(device: string): number {
    return this.sql.exec<{ n: number | null }>('SELECT MAX(rev) AS n FROM sync WHERE device != ?', device).one().n ?? 0;
  }

  /** Takes what a device changed and gives it what the others did. */
  exchange(device: string, push: SyncPush): SyncPage | SyncRefusal {
    let state = this.state();
    if (!state) {
      if (!push.start || (push.by_itself && this.saidNo())) return 'sync_off';
      state = { key_id: push.key_id, epoch: ulid() };
      this.sql.exec("DELETE FROM settings WHERE key = 'sync_no'");
      this.sql.exec("INSERT INTO settings (key, value) VALUES ('sync', ?)", JSON.stringify(state));
    }
    if (state.key_id !== push.key_id) return 'other_key';
    if (push.records.length && this.sql.databaseSize > MAX_BYTES) return 'full';
    const quiet = this.sql.databaseSize > VOICE_BYTES;
    this.transaction(() => {
      for (const r of push.records) {
        // word that one was deleted is always taken: that's what makes room
        if (quiet && r.k.startsWith('voice_part/') && r.box.length > MAX_GONE_BOX) continue;
        const have = this.sql.exec<{ at: number }>('SELECT at FROM sync WHERE k = ?', r.k).toArray()[0];
        // an equal time is the same change sent twice, or two at once: the first one here stands
        if (have && have.at >= r.at) continue;
        this.sql.exec('DELETE FROM sync WHERE k = ?', r.k);
        this.sql.exec('INSERT INTO sync (k, at, device, box) VALUES (?, ?, ?, ?)', r.k, r.at, device, r.box);
      }
    });
    const records: SyncRecord[] = [];
    let rev = push.after;
    let chars = 0;
    let more = false;
    for (const r of this.sql.exec<Row>('SELECT rev, k, at, box FROM sync WHERE rev > ? AND (device != ? OR ?) ORDER BY rev LIMIT ?', push.after, device, push.mine ? 1 : 0, PAGE + 1)) {
      if (records.length === PAGE || (records.length && chars + r.box.length > PAGE_CHARS)) {
        more = true;
        break;
      }
      chars += r.box.length;
      records.push({ k: r.k, at: r.at, box: r.box });
      rev = r.rev;
    }
    if (!more) rev = Math.max(rev, this.sql.exec<{ n: number | null }>('SELECT MAX(rev) AS n FROM sync').one().n ?? 0);
    return { records, rev, more, now: Date.now(), epoch: state.epoch, ...(quiet ? { voice_full: true as const } : {}) };
  }

  /** Somebody turned saving off, so it doesn't start by itself again on the next device that logs in. */
  private saidNo(): boolean {
    return this.sql.exec("SELECT 1 FROM settings WHERE key = 'sync_no'").toArray().length > 0;
  }

  /** Stop keeping a copy. What's on the devices stays there. `again`: only to start a new one, so it isn't a no. */
  clear(again = false): void {
    this.sql.exec('DELETE FROM sync');
    this.sql.exec("DELETE FROM settings WHERE key = 'sync'");
    if (!again) this.sql.exec("INSERT INTO settings (key, value) VALUES ('sync_no', '1') ON CONFLICT(key) DO NOTHING");
  }
}
