/**
 * A backup as text. Everything but the sound comes first. Then each piece of
 * sound is on a line of its own, so a file with hours of talking in it is written
 * and read without ever being in memory whole. It's still one JSON file, and a
 * copy of the app that knows nothing of recordings can read the rest of it.
 */
import { exportAll } from './shelf.ts';
import { voicePieces } from './voices.ts';

/** Only ever found where the sound starts: a line break inside a word is written \n, and every other line is indented. */
const SOUND = '\n"voice_parts":[\n';

export async function* backupText(): AsyncGenerator<string> {
  const all = JSON.stringify(await exportAll(), null, 2);
  let begun = false;
  for await (const piece of voicePieces()) {
    yield (begun ? ',\n' : `${all.slice(0, -2)},${SOUND}`) + JSON.stringify(piece);
    begun = true;
  }
  yield begun ? '\n]\n}\n' : all;
}

export interface Bytes {
  size: number;
  read: (from: number, length: number) => Promise<Uint8Array> | Uint8Array;
}
const STEP = 1 << 20;
/** Far longer than a line of sound ever is. */
const LONGEST = 1 << 22;
const LINE = 10;

/** The backup without its sound, and the sound a piece at a time. Null for one that has none, or that something else has laid out anew: that one is read whole. */
export async function openBackup(file: Bytes, most: number): Promise<{ text: string; sound: () => AsyncGenerator<unknown> } | null> {
  const mark = new TextEncoder().encode(SOUND);
  const at = await find(file, mark, most);
  if (at < 0) return null;
  // up to the comma before it
  const text = `${new TextDecoder().decode(await file.read(0, at - 1))}\n}`;
  return { text, sound: () => lines(file, at + mark.length) };
}

async function find(file: Bytes, mark: Uint8Array, most: number): Promise<number> {
  const end = Math.min(file.size, most);
  for (let from = 0; from < end; from += STEP) {
    const some = await file.read(from, Math.min(STEP + mark.length - 1, file.size - from));
    for (let i = some.indexOf(LINE); i >= 0; i = some.indexOf(LINE, i + 1)) if (mark.every((b, k) => some[i + k] === b)) return from + i;
  }
  return -1;
}

async function* lines(file: Bytes, from: number): AsyncGenerator<unknown> {
  const words = new TextDecoder();
  let left: Uint8Array = new Uint8Array();
  while (from < file.size && left.length < LONGEST) {
    const some = await file.read(from, Math.min(STEP, file.size - from));
    if (!some.length) return;
    from += some.length;
    const all = new Uint8Array(left.length + some.length);
    all.set(left);
    all.set(some, left.length);
    let start = 0;
    for (let end = all.indexOf(LINE); end >= 0; end = all.indexOf(LINE, start)) {
      const line = words.decode(all.subarray(start, end)).replace(/,$/, '');
      start = end + 1;
      if (line === ']') return;
      try {
        yield JSON.parse(line);
      } catch {
        // a damaged line loses that piece and no other
      }
    }
    left = all.slice(start);
  }
}
