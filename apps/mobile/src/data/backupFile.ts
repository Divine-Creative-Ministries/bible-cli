/** The backup as a file: saved or handed to the share sheet, and picked and read. */
import { Platform } from 'react-native';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { BackupError, readBackup, type Backup } from './backup';
import { backupText, openBackup } from './user';

const folder = () => new Directory(Paths.cache, 'backups');
/** Years of notes fit in a small part of this. Recordings come after them in the file, and aren't counted. */
const TOO_BIG = 50 * 1024 * 1024;

/** The app keeps no copy of its own beyond the last one it shared. */
export function clearBackups(): void {
  const dir = folder();
  if (dir.exists) dir.delete();
}

const TYPE = 'application/json';
async function fill(file: File): Promise<void> {
  const to = file.open(FileMode.WriteOnly);
  const bytes = new TextEncoder();
  try {
    for await (const some of backupText()) await to.writeBytes(bytes.encode(some));
  } finally {
    to.close();
  }
}
function fileName(): string {
  const d = new Date();
  const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  return `bible-cli-backup-${day}.json`;
}

export async function shareBackup(): Promise<void> {
  clearBackups();
  folder().create({ intermediates: true });
  const file = new File(folder(), fileName());
  file.create();
  await fill(file);
  await Sharing.shareAsync(file.uri, { mimeType: TYPE, UTI: 'public.json', dialogTitle: 'Save your backup' });
}

/** Android's share sheet has no "save to this phone", so there you can pick a folder too. False when the picker was closed. */
export async function saveBackup(): Promise<boolean> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_PICKER_CANCELLED') return false;
    throw e;
  }
  const file = dir.createFile(fileName(), TYPE);
  try {
    await fill(file);
  } catch (e) {
    // half a backup is worse than none
    file.delete();
    throw e;
  }
  return true;
}

/** Null when the picker was closed without choosing. `done` is for when it's been restored, or not. */
export async function pickBackup(): Promise<{ backup: Backup; done: () => void } | null> {
  // Android apps label .json files too loosely to filter by type
  const picked = await File.pickFileAsync(Platform.OS === 'ios' ? { mimeTypes: ['application/json'] } : {});
  if (picked.canceled) return null;
  const handle = await openPicked(picked.result);
  try {
    const parts = await openBackup({ size: handle.size ?? 0, read: (from, length) => ((handle.offset = from), handle.readBytes(length)) }, TOO_BIG);
    if (parts) return { backup: readBackup(parts.text, Date.now(), parts.sound), done: () => handle.close() };
    if ((handle.size ?? 0) > TOO_BIG) throw new BackupError('That file is too big to be a Bible CLI backup.');
    handle.offset = 0;
    const text = new TextDecoder().decode(await handle.readBytes(handle.size ?? 0));
    handle.close();
    return { backup: readBackup(text), done: () => undefined };
  } catch (e) {
    handle.close();
    throw e;
  }
}

/** Some of Android's file apps only hand a file over from start to end, so then it's copied here first. */
async function openPicked(file: File) {
  try {
    return file.open(FileMode.ReadOnly);
  } catch {
    clearBackups();
    folder().create({ intermediates: true });
    const here = new File(folder(), 'picked.json');
    await file.copy(here);
    return new File(folder(), 'picked.json').open(FileMode.ReadOnly);
  }
}
