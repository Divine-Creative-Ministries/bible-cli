/** Folders for your notes, wherever a page has them: the list, and putting a note in one. */
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { listFolders, type FolderHere } from '@/data/user';
import { useRevision } from '@/lib/store';
import { showMenu } from './ActionMenu';

/** as it was the last time it was read, so a page that opens has it at once */
let known: FolderHere[] | null = null;
/** By name. Null until they've been read. */
export function useFolders(): FolderHere[] | null {
  const rev = useRevision('notes');
  const [folders, setFolders] = useState(known);
  useEffect(() => {
    let live = true;
    void listFolders().then((f) => {
      known = f;
      if (live) setFolders(f);
    });
    return () => {
      live = false;
    };
  }, [rev]);
  return folders;
}

let then: ((id: string) => void) | null = null;
/** Opens the page for a new one. `onMade` hears of it once it's there, and never does if you change your mind. */
export function newFolder(onMade: (id: string) => void) {
  then = onMade;
  router.push('/folder');
}
export function folderMade(id: string) {
  then?.(id);
  then = null;
}

/** Asks which folder. Without any yet, it goes straight to making the first. */
export function chooseFolder({ folders, now, onPick }: { folders: readonly FolderHere[]; now: string | null; onPick: (id: string | null) => void }) {
  if (!folders.length) return newFolder(onPick);
  showMenu({
    title: 'Put it in a folder',
    items: [
      { label: 'New folder', icon: 'plus', onPress: () => newFolder(onPick) },
      ...folders.map((f) => ({ label: f.name, selected: f.id === now, onPress: () => onPick(f.id) })),
      ...(now ? [{ label: 'Take it out', onPress: () => onPick(null) }] : []),
    ],
  });
}
