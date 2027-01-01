import { saveVoice, waitToHear } from '@/data/user';
import type { Recorded } from './recorder';
import { pieces } from './soundFile';
import { writeDownNew } from './writeDown';

/** Puts a finished recording in the study with its note, then starts turning it into words. */
export async function keepRecorded(r: Recorded, noteId: string): Promise<void> {
  const file = pieces(r.uri);
  let id: string;
  try {
    id = await saveVoice({ note_id: noteId, seconds: r.seconds, shape: r.shape, bytes: r.bytes }, file.read);
  } finally {
    file.close();
  }
  await waitToHear(id).catch(() => undefined);
  void writeDownNew(id);
}
