/**
 * What you share by link, as far as a command needs to know: a link is made on
 * the phone or the computer's app, but something can be deleted from here, and
 * then its link has to stop working too.
 */
import type { SharedKind } from '@bible-cli/api-schema';
import { GatewayError } from '@bible-cli/account';
import { findOwn, kvGet, kvSet, ownLinks } from '@bible-cli/study';
import { account } from './home.ts';

/** Set while something was deleted and the account couldn't be asked whether it's shared. */
const UNASKED = 'terminal:linksUnasked';
let stop: AbortSignal | undefined;
const links = ownLinks({
  api: (method, path, body) => account.api(method, path, body, stop),
  on: () => account.signedIn,
  ensure: async () => undefined,
  studyKey: () => account.studyKey,
  refuse: (says, code) => new GatewayError(says, 422, code),
  changed: () => undefined,
});

async function tend(ms: number): Promise<void> {
  stop = AbortSignal.timeout(ms);
  await links.tend();
}
/** Stops the links to what's been deleted. Gives back what there is to say when one may still open. */
export async function stopLinks(ms: number): Promise<string | null> {
  if (!account.signedIn) return null;
  await tend(ms);
  const [up, unasked] = [(await links.stillUp()).length, !links.listed()];
  if (unasked !== !!(await kvGet<boolean>(UNASKED))) await kvSet(UNASKED, unasked);
  if (up === 1) return 'Its link still works, because Bible CLI can’t be reached right now. It stops as soon as it can be: run bible sync when you’re online.';
  if (up) return `${up} links to what you deleted still work, because Bible CLI can’t be reached right now. They stop as soon as it can be: run bible sync when you’re online.`;
  return unasked ? 'Bible CLI can’t be reached right now. If you’re sharing this by link, the link works until it can be: run bible sync when you’re online.' : null;
}
/** What a command before this couldn't do. Costs nothing when that's nothing. */
export const stopLeft = async (ms: number): Promise<void> => {
  if (account.signedIn && ((await kvGet<boolean>(UNASKED)) || (await links.stillUp()).length)) await stopLinks(ms);
};
/** Whether it's shared, as far as can be found out in that time. */
export async function isShared(kind: SharedKind, id: string, ms: number): Promise<boolean> {
  if (!account.signedIn) return false;
  await tend(ms);
  return !!findOwn(links.owns(), kind, id);
}
