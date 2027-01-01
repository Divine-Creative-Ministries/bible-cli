/**
 * Folders for your notes: making one, giving it another name, deleting it, and
 * putting notes in it. Deleting a folder never deletes a note.
 */
import { byName, folderCalled, folderName, type Folder, type SentFolder } from '@bible-cli/api-schema';
import { bump, type Db } from './host.ts';
import { folderFinder, folderIn, folderRows, KEEPS_ITS_DAY, transaction, userDb } from './shelf.ts';
import { ulid } from './ulid.ts';

/** A folder, and how many notes are in it. A link or a change can still name one of its `also`. */
export type FolderHere = SentFolder & { notes: number };

/** The ones you can put a note in, by name. */
const shown = async (db: Db) => (await folderRows(db)).filter((r) => r.deleted_at === null && !r.same_as).map(({ id, name }): Folder => ({ id, name })).sort(byName);

export async function listFolders(): Promise<FolderHere[]> {
  const db = await userDb();
  const rows = await folderRows(db);
  const [folders, at] = [await shown(db), folderIn(rows)];
  const also = (id: string) => rows.filter((r) => r.same_as && at(r.id)?.id === id).map((r) => r.id);
  const notes = new Map<string, number>();
  for (const { folder_id, n } of await db.getAllAsync<{ folder_id: string; n: number }>('SELECT folder_id, COUNT(*) AS n FROM notes WHERE deleted_at IS NULL AND folder_id IS NOT NULL GROUP BY folder_id')) {
    const id = at(folder_id)?.id;
    if (id) notes.set(id, (notes.get(id) ?? 0) + n);
  }
  return folders.map((f) => ({ ...f, notes: notes.get(f.id) ?? 0, ...(also(f.id).length ? { also: also(f.id) } : {}) }));
}

/** A new folder. When there's one with that name, that's the one you get: a button can be pressed twice. */
export async function addFolder(said: string): Promise<string> {
  const [name, now] = [folderName(said), Date.now()];
  let id = ulid(now);
  await transaction(async (db) => {
    const same = folderCalled(await shown(db), name);
    if (same) id = same.id;
    else await writeFolder(db, { id, name }, now);
  });
  bump('notes');
  return id;
}
export const writeFolder = (db: Db, { id, name }: Folder, at: number) => db.runAsync('INSERT INTO folders (id, name, created_at, updated_at) VALUES (?,?,?,?)', id, name, at, at);

/** False when it has no name to get, or another folder has that one. */
export async function renameFolder(id: string, said: string): Promise<boolean> {
  const name = folderName(said);
  let did = false;
  await transaction(async (db) => {
    const folders = await shown(db);
    const mine = folders.find((f) => f.id === id);
    if (!mine || !name || folderCalled(folders, name, id)) return;
    did = true;
    if (name !== mine.name) await db.runAsync('UPDATE folders SET name = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ?', name, Date.now(), id);
  });
  bump('notes');
  return did;
}

/** The folder goes, and the notes that were in it are in none. */
export async function deleteFolder(id: string): Promise<void> {
  const now = Date.now();
  await (await userDb()).runAsync('UPDATE folders SET deleted_at = ?, updated_at = MAX(?, updated_at + 1) WHERE id = ? AND deleted_at IS NULL', now, now, id);
  bump('notes');
}

/** Puts a note in a folder, or takes it out of the one it's in. */
export async function putInFolder(note: string, folder: string | null): Promise<void> {
  await transaction(async (db) => {
    const row = await db.getFirstAsync<{ folder_id: string | null }>('SELECT folder_id FROM notes WHERE id = ? AND deleted_at IS NULL', note);
    if (!row || ((await folderFinder(db))(row.folder_id)?.id ?? null) === folder) return;
    await db.runAsync(`UPDATE notes SET folder_id = ?, ${KEEPS_ITS_DAY}, updated_at = MAX(?, updated_at + 1) WHERE id = ?`, folder, Date.now(), note);
  });
  bump('notes');
}

/**
 * Two devices can each make a folder with the same name before they hear of each
 * other. The older one stays and the other one points to it, so not one note has
 * to change. Every device comes to the same answer by itself.
 */
export async function joinFolders(db: Db): Promise<void> {
  const first = new Map<string, string>();
  for (const { id, name } of await db.getAllAsync<Folder>('SELECT id, name FROM folders WHERE deleted_at IS NULL AND same_as IS NULL ORDER BY id')) {
    const older = first.get(name.toLowerCase());
    if (older) await db.runAsync('UPDATE folders SET same_as = ?, updated_at = updated_at + 1 WHERE id = ?', older, id);
    else first.set(name.toLowerCase(), id);
  }
}
