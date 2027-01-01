/**
 * What brings the recordings here. On an iPhone that's iOS itself, which goes on
 * while the app is shut (modules/recordings). Everywhere else the app fetches
 * them, a few at a time, while it's open or reading aloud.
 */
import { Directory, File, Paths } from 'expo-file-system';
import recordings, { type Events, type Now, type Piece } from '../../modules/recordings';

export type { Now, Piece };

export interface Line {
  /** `folder` is inside the app's documents. A file from before `since` counts as not here. */
  want(voice: string, folder: string, since: number, pieces: Piece[]): void;
  /** What has come stays. */
  stop(voice: string): void;
  /** the voices that were asked for and aren't all here */
  wanted(): string[];
  now(): Now;
  /** What's in a folder already: "43-3", and how large it is. */
  kept(folder: string, since: number): Record<string, number>;
}
type Tell = { [K in keyof Events]: Events[K] };

/** Each one that's all here, and isn't from before the recordings were made again. */
const kept: Line['kept'] = (folder, since) => {
  if (recordings?.kept) return recordings.kept(folder, since);
  const dir = new Directory(Paths.document, folder);
  const files = dir.exists ? dir.list().filter((f): f is File => f instanceof File && f.name.endsWith('.mp3')) : [];
  return Object.fromEntries(files.filter((f) => f.size > 0 && (f.modificationTime ?? 0) >= since).map((f) => [f.name.slice(0, -'.mp3'.length), f.size]));
};

const AT_ONCE = 3;

/** The app fetches them itself. What's wanted is a small file beside them, so it's still wanted when the app is opened again. */
export function lineHere(tell: Tell, free: () => boolean = () => recordings?.free?.() ?? true): Line {
  const wants = new Map<string, { folder: string; left: Piece[] }>();
  const near = new Map<string, { voice: string; name: string; got: number; of: number; stop: () => void }>();
  let all = 0;
  let waiting = false;
  let tries = 0;
  let rest: ReturnType<typeof setTimeout> | null = null;
  const note = (voice: string) => new File(Paths.document, `${voice}.wanted`);

  const again = (seconds: number) => {
    if (rest) return;
    rest = setTimeout(() => {
      rest = null;
      go();
    }, seconds * 1000);
  };

  function go() {
    if (rest || !wants.size) return;
    // 4 GB, and not out of someone's data plan
    waiting = !free();
    if (waiting) return again(10);
    for (const [voice, { folder, left }] of wants) {
      const dir = new Directory(Paths.document, folder);
      dir.create({ intermediates: true, idempotent: true });
      if (!left.length) {
        wants.delete(voice);
        if (note(voice).exists) note(voice).delete();
      }
      for (const p of left) {
        if (near.size >= AT_ONCE) return;
        if (!near.has(`${voice}/${p.name}`)) void fetchOne(voice, dir, p);
      }
    }
  }

  async function fetchOne(voice: string, dir: Directory, { name, url }: Piece) {
    const id = `${voice}/${name}`;
    const part = new File(dir, `${name}.part`);
    if (part.exists) part.delete();
    const task = File.createDownloadTask(url, part, {
      onProgress: ({ bytesWritten, totalBytes }) => {
        const one = near.get(id);
        if (!one) return;
        // iOS reports BigInt, despite the `number` typing
        const got = Number(bytesWritten);
        all += got - one.got;
        near.set(id, { ...one, got, of: Number(totalBytes) });
      },
    });
    near.set(id, { voice, name, got: 0, of: 0, stop: () => task.cancel() });
    try {
      await task.downloadAsync();
      const want = wants.get(voice);
      if (!want) return;
      const to = new File(dir, `${name}.mp3`);
      if (to.exists) to.delete();
      await part.move(to);
      tries = 0;
      want.left = want.left.filter((p) => p.name !== name);
      tell.came({ voice, name, bytes: to.size });
    } catch {
      if (!wants.has(voice)) return;
      // no telling a full phone from a lost connection by the error, so by the room that's left
      const full = Paths.availableDiskSpace < 50_000_000;
      if (full) wants.clear();
      tell.missed({ voice, why: full ? 'full' : 'lost' });
      if (!full) again(Math.min(60, 2 * 2 ** tries++));
    } finally {
      near.delete(id);
      const left = new File(dir, `${name}.part`);
      if (left.exists) left.delete();
      go();
    }
  }

  return {
    want(voice, folder, since, pieces) {
      const here = kept(folder, since);
      wants.set(voice, { folder, left: pieces.filter((p) => !here[p.name]) });
      if (!note(voice).exists) note(voice).create();
      if (rest) clearTimeout(rest);
      [rest, tries] = [null, 0];
      go();
    },
    stop(voice) {
      wants.delete(voice);
      if (note(voice).exists) note(voice).delete();
      for (const one of near.values()) if (one.voice === voice) one.stop();
    },
    wanted: () =>
      new Directory(Paths.document)
        .list()
        .filter((f) => f.name.endsWith('.wanted'))
        .map((f) => f.name.slice(0, -'.wanted'.length)),
    kept,
    now: () => ({ all, waiting, ones: [...near.values()].map(({ voice, name, got, of }) => ({ voice, name, got, of })) }),
  };
}

export function openLine(tell: Tell): Line {
  // Android has the module too, and only asks it about the connection
  if (typeof recordings?.want !== 'function') return lineHere(tell);
  recordings.addListener('came', tell.came);
  recordings.addListener('missed', tell.missed);
  return recordings;
}
