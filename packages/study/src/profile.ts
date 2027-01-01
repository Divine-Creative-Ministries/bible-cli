/**
 * What you go by, and your picture: what shows in the corner of the app, on all
 * of your devices.
 *
 * It's one record in your own study, locked like the rest of it (sync.ts), so
 * the account never learns either of them, and agents don't see them. Without
 * one, the corner has the address of your login.
 */
import { bump } from './host.ts';
import { userDb } from './shelf.ts';

export interface Profile {
  name: string | null;
  /** a small square picture, written out as a data: address */
  photo: string | null;
}
export const NOBODY_YET: Profile = { name: null, photo: null };

/** There's one, so it's always the same record. An id has to look like all the others. */
export const PROFILE_ID = 'ME'.padStart(26, '0');
export const MAX_NAME = 60;
/** How wide and high the picture is kept, which is sharp at any size it's shown. */
export const PHOTO_SIDE = 256;
/** A picture that size takes a tenth of this or so. */
export const MAX_PHOTO = 200_000;

const PHOTO = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
/** On one line, without what can't be seen. */
export const tidyName = (x: unknown): string | null => (typeof x === 'string' ? [...x.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, MAX_NAME).join('').trim() || null : null);
export const tidyPhoto = (x: unknown): string | null => (typeof x === 'string' && x.length <= MAX_PHOTO && PHOTO.test(x) ? x : null);

export async function profile(): Promise<Profile> {
  return (await (await userDb()).getFirstAsync<Profile>('SELECT name, photo FROM profile WHERE id = ? AND deleted_at IS NULL', PROFILE_ID)) ?? NOBODY_YET;
}

/** Changes one of them, or both. */
export async function keepProfile(change: Partial<Profile>, now = Date.now()): Promise<Profile> {
  const was = await profile();
  const next: Profile = { name: 'name' in change ? tidyName(change.name) : was.name, photo: 'photo' in change ? tidyPhoto(change.photo) : was.photo };
  if (next.name === was.name && next.photo === was.photo) return was;
  await (await userDb()).runAsync(
    `INSERT INTO profile (id, name, photo, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, photo = excluded.photo, deleted_at = NULL, updated_at = MAX(excluded.updated_at, updated_at + 1)`,
    PROFILE_ID, next.name, next.photo, now, now,
  );
  bump('profile');
  return next;
}
