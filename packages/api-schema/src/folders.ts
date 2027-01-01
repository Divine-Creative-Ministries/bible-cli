/**
 * Folders for your notes. A note is in one of them or in none. A folder has an
 * id, so giving it another name changes nothing about the notes in it.
 */
export interface Folder {
  id: string;
  name: string;
}
/** One as agents get it. `also` are others that had the same name, made on a device that hadn't heard of this one. */
export interface SentFolder extends Folder {
  also?: string[];
}
export type FolderChange = {
  name?: string;
  /** deleted, or put back. The notes in it are never touched */
  gone?: boolean;
};

export const MAX_FOLDER_NAME = 60;
/** The most of them anything takes at once. */
export const MAX_FOLDERS = 300;

/** A name the way it's kept. */
export const folderName = (said: string): string => said.replace(/\s+/g, ' ').trim().slice(0, MAX_FOLDER_NAME).trim();
export const sameFolderName = (a: string, b: string): boolean => folderName(a).toLowerCase() === folderName(b).toLowerCase();
/** The one with this name. You and your agents go by the name, so there's only one of each. */
export const folderCalled = <T extends Folder>(folders: readonly T[], name: string, but?: string): T | undefined => folders.find((f) => f.id !== but && sameFolderName(f.name, name));
/** The one an id stands for, which may be the id of another that had the same name. */
export const folderWith = <T extends SentFolder>(folders: readonly T[], id: string | null | undefined): T | undefined => (id ? folders.find((f) => f.id === id || f.also?.includes(id)) : undefined);
/** By name, with 2 before 10. */
export const byName = (a: Folder, b: Folder): number => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) || (a.id < b.id ? -1 : 1);
