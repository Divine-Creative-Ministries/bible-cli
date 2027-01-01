/** How much one record can hold on its way to your other devices. In a file of its own, for pages that have no database. */
import { MAX_SYNC_BOX } from '@bible-cli/api-schema';

const bytes = new TextEncoder();
/** Whether a box with this in it would be more than the gateway takes. One is a third longer than what's in it, so there's no need to lock it to find out. */
export const tooLong = (plain: unknown): boolean => (bytes.encode(JSON.stringify(plain)).length + 64) * (4 / 3) > MAX_SYNC_BOX;
/** A note this long stays on this device. Goes by its words: the rest of it is next to nothing. */
export const tooLongToSend = (note: { title: string | null; body_md: string }): boolean => tooLong([note.title, note.body_md, ' '.repeat(2000)]);

/** What's said on the page it's written on. */
export const TOO_LONG = 'This is too long to reach your other devices, so it’s only on this one. Split it in two, and both will.';
/** And wherever it says that everything's in step. */
export const staysHere = (names: readonly string[]): string => (names.length === 1 ? `“${names[0]}” is too long to send, so it’s only here. Split it in two, and both will go.` : `${names.length} notes are too long to send, so they’re only here. Split each in two, and they’ll go.`);
