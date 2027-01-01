/** A recording as a file for a moment: to play it, write its words down, or send it to somebody. */
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { voicePiece, type VoiceHere } from '@/data/user';

const folder = () => new Directory(Paths.cache, 'spoken');
const fileOf = (id: string) => new File(folder(), `${id}.m4a`);

/** Null when part of it hasn't reached this phone yet. */
export async function soundFile(v: Pick<VoiceHere, 'id' | 'parts'>): Promise<File | null> {
  const whole = fileOf(v.id);
  if (whole.exists && whole.size > 0) return whole;
  folder().create({ intermediates: true, idempotent: true });
  // under another name until it's all there, so half of one is never played
  const part = new File(folder(), `${v.id}.${Math.random().toString(36).slice(2)}.part`);
  part.create();
  const handle = part.open(FileMode.WriteOnly);
  try {
    for (let n = 0; n < v.parts; n++) {
      const piece = await voicePiece(v.id, n);
      if (!piece) return null;
      await handle.writeBytes(new Uint8Array(piece));
    }
    handle.close();
    if (whole.exists) whole.delete();
    await part.move(whole);
    return fileOf(v.id);
  } finally {
    try {
      handle.close();
    } catch {
      // closed already
    }
    const left = new File(part.uri);
    if (left.uri.endsWith('.part') && left.exists) left.delete();
  }
}

/** Reads a file a piece at a time. */
export function pieces(uri: string): { read: (from: number, length: number) => Promise<Uint8Array>; close: () => void } {
  const handle = new File(uri).open(FileMode.ReadOnly);
  return {
    read: async (from, length) => {
      handle.offset = from;
      return handle.readBytes(length);
    },
    close: () => handle.close(),
  };
}

/** The same sound under a name that means something to whoever gets it. */
export async function namedCopy(file: File, made: number): Promise<File> {
  const d = new Date(made);
  const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const copy = new File(folder(), `Recording ${day}.m4a`);
  if (copy.exists) copy.delete();
  await file.copy(copy);
  return copy;
}

export function forgetSound(id: string): void {
  try {
    const f = fileOf(id);
    if (f.exists) f.delete();
  } catch {
    // the phone clears the cache by itself
  }
}
/** Everything here can be made again, and what's private shouldn't lie about: cleared each time the app starts. */
export function clearSounds(): void {
  for (const dir of [folder(), new Directory(Paths.cache, 'Audio'), new Directory(Paths.cache, 'ExpoAudio')]) {
    try {
      if (dir.exists) dir.delete();
    } catch {
      // in use, or gone
    }
  }
}
