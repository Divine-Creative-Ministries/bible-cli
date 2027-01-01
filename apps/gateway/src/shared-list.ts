/** An account's own list of the links it has shared (shared-links.ts has the pages themselves). */
import { SHARED_LIMITS, type OwnSharedLink, type SharedPush } from '@bible-cli/api-schema';
import { InputError } from './study.ts';

export const SHARED_SCHEMA = `
CREATE TABLE IF NOT EXISTS shared_links (
  id TEXT PRIMARY KEY,                -- the page's own Durable Object
  label TEXT,                         -- what it is, locked with the study key; NULL when there isn't one
  size INTEGER NOT NULL,              -- of the locked copy
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
`;

const BOX = /^[A-Za-z0-9_-]+$/;
export interface CleanPush {
  box: string;
  label: string | null;
}
export function validateSharedPush(raw: unknown): CleanPush {
  const b = raw as Partial<Record<keyof SharedPush, unknown>> | null | undefined;
  if (typeof b?.box !== 'string' || !BOX.test(b.box)) throw new InputError('Body must be {box, label?}: a copy, locked on your device.');
  if (b.box.length > SHARED_LIMITS.box) throw new InputError('That’s too long to share with a link.');
  const label = b.label ?? null;
  if (label !== null && (typeof label !== 'string' || !BOX.test(label) || label.length > SHARED_LIMITS.label)) throw new InputError("'label' isn't one.");
  return { box: b.box, label };
}

export type SharedRefusal = 'missing' | 'full';

export class SharedList {
  constructor(private sql: SqlStorage) {}

  all(): OwnSharedLink[] {
    return this.sql.exec<{ id: string; label: string | null; created_at: number; updated_at: number }>('SELECT id, label, created_at, updated_at FROM shared_links ORDER BY updated_at DESC, id').toArray();
  }
  has(id: string): boolean {
    return this.sql.exec('SELECT 1 FROM shared_links WHERE id = ?', id).toArray().length > 0;
  }
  /** What everything but this one comes to. */
  private others(id: string): { n: number; size: number } {
    return this.sql.exec<{ n: number; size: number }>('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS size FROM shared_links WHERE id <> ?', id).one();
  }
  private room(id: string, size: number): boolean {
    const o = this.others(id);
    return o.n < SHARED_LIMITS.links && o.size + size <= SHARED_LIMITS.size;
  }

  add(id: string, size: number, label: string | null, now = Date.now()): SharedRefusal | null {
    if (!this.room(id, size)) return 'full';
    this.sql.exec('INSERT INTO shared_links (id, label, size, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', id, label, size, now, now);
    return null;
  }
  /** A new copy under the same link. It keeps the label it has when none comes with it. */
  renew(id: string, size: number, label: string | null, now = Date.now()): SharedRefusal | null {
    if (!this.has(id)) return 'missing';
    if (!this.room(id, size)) return 'full';
    this.sql.exec('UPDATE shared_links SET label = COALESCE(?, label), size = ?, updated_at = ? WHERE id = ?', label, size, now, id);
    return null;
  }
  drop(id: string): void {
    this.sql.exec('DELETE FROM shared_links WHERE id = ?', id);
  }
}
