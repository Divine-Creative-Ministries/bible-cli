/**
 * The user's folders for notes, the way agents know them: by name. The list is
 * the one their devices send (packages/study/src/forAgents.ts). A folder an agent
 * makes goes in it here, so the next agent finds it too, and in line for the
 * devices with whatever it was made for.
 */
import { byName, folderCalled, MAX_FOLDERS, sameFolderName, type Folder, type SentFolder } from '@bible-cli/api-schema';
import { ulid } from './util.ts';

/** Two with one name are one, as they are on every device: the older stays, and the newer's id leads to it. */
function joined(folders: readonly SentFolder[]): SentFolder[] {
  const out: SentFolder[] = [];
  for (const f of [...folders].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const older = out.findIndex((o) => sameFolderName(o.name, f.name));
    if (older < 0) out.push(f);
    else out[older] = { ...out[older]!, also: [...(out[older]!.also ?? []), f.id, ...(f.also ?? [])] };
  }
  return out.sort(byName).slice(0, MAX_FOLDERS);
}

export class Folders {
  constructor(
    private sql: SqlStorage,
    /** They let agents read their study, so there's a list to keep. */
    private agreed: () => boolean,
  ) {}

  private row(): { folders: SentFolder[]; at: number } {
    const r = this.sql.exec<{ data: string; updated_at: number }>("SELECT data, updated_at FROM study WHERE type = 'folders'").toArray()[0];
    return { folders: r ? (JSON.parse(r.data) as { entries: SentFolder[] }).entries : [], at: r?.updated_at ?? 0 };
  }
  all(): SentFolder[] {
    return this.row().folders;
  }
  /** When the list last changed. */
  changed(): number {
    return this.row().at;
  }
  keep(folders: readonly SentFolder[], at: number): void {
    if (this.agreed()) this.sql.exec("INSERT OR REPLACE INTO study (type, id, updated_at, v_start, v_end, data) VALUES ('folders', 'folders', ?, NULL, NULL, ?)", at, JSON.stringify({ entries: joined(folders) }));
  }

  /** The folder an id stands for. None for one that's been deleted, or that has only hidden notes in it. */
  at(id: unknown): SentFolder | null {
    return this.finder()(id);
  }
  /** The same for many, from one look at the list. */
  finder(): (id: unknown) => SentFolder | null {
    const by = new Map(this.all().flatMap((f) => [f.id, ...(f.also ?? [])].map((id) => [id, f] as const)));
    return (id) => (typeof id === 'string' ? (by.get(id) ?? null) : null);
  }
  called(name: string): SentFolder | null {
    return folderCalled(this.all(), name) ?? null;
  }
  /** Each with how many notes agents may read in it. */
  counted(): Array<Folder & { notes: number }> {
    const at = this.finder();
    const notes = new Map<string, number>();
    for (const { folder, n } of this.sql.exec<{ folder: string; n: number }>(
      `SELECT folder, COUNT(*) AS n FROM (
         SELECT json_extract(data, '$.folder_id') AS folder FROM study WHERE type = 'note'
         UNION ALL SELECT json_extract(payload, '$.folder_id') FROM items WHERE kind = 'note' AND status = 'saved')
       WHERE folder IS NOT NULL GROUP BY folder`,
    ).toArray()) {
      const id = at(folder)?.id;
      if (id) notes.set(id, (notes.get(id) ?? 0) + n);
    }
    return this.all().map(({ id, name }) => ({ id, name, notes: notes.get(id) ?? 0 }));
  }

  /**
   * An agent's note, once it's saved, goes in the folder the agent named. One
   * they don't have is made. Without their consent there's no list to look in,
   * and the devices see to it that two with one name end up as one.
   */
  file(item: string, now: number): void {
    const name = this.sql.exec<{ name: string | null }>("SELECT json_extract(payload, '$.folder_name') AS name FROM items WHERE id = ?", item).one().name;
    if (!name) return;
    const { folders, at } = this.row();
    const have = folderCalled(folders, name);
    const folder = have ?? { id: ulid(now), name };
    if (!have) this.keep([...folders, folder], Math.max(now, at + 1));
    this.sql.exec("UPDATE items SET payload = json_set(payload, '$.folder_id', ?, '$.folder_name', ?) WHERE id = ?", folder.id, folder.name, item);
  }

  /** The folder of a note an agent made, for a device. The list says what it's called by now, and the name it was saved with does when that hasn't come yet. */
  ofMade(p: { folder_id?: unknown; folder_name?: unknown }): Folder | null {
    const f = this.at(p.folder_id);
    if (f) return { id: f.id, name: f.name };
    return typeof p.folder_id === 'string' && typeof p.folder_name === 'string' ? { id: p.folder_id, name: p.folder_name } : null;
  }
}
