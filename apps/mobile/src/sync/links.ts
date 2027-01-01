/**
 * What you share by link, and what others share with you. How a link is made,
 * kept and stopped is the same on all your devices (packages/study, ownLinks);
 * this is the phone's way to the account, and what its pages listen to.
 */
import { AppState } from 'react-native';
import type { Shared, SharedBox, SharedKind } from '@bible-cli/api-schema';
import { findOwn, listOf, ownLinks, urlOf, type LinkLabel, type ListedLink, type OwnLinks } from '@bible-cli/study';
import { settings } from '@/data/settings';
import { openShared } from '@/data/user';
import { createStore, revisions, useStore } from '@/lib/store';
import { studyKey } from './devices';
import { api, ensureAccount, GatewayError, isLinked, whenLinked, whenUnlinked } from './gateway';

export type { ListedLink };

/** Your links this phone knows the key to, by id. */
const owns = createStore<OwnLinks>({});
/** All of the account's links, newest first, once they've been asked for. */
const listed = createStore<Array<{ id: string; at: number }> | null>(null);

const links = ownLinks({
  api,
  on: isLinked,
  ensure: ensureAccount,
  studyKey,
  refuse: (says, code) => new GatewayError(says, 422, code),
  changed: (now, all) => {
    owns.set(now);
    listed.set(all);
  },
});
export const shareByLink = (kind: SharedKind, of: string): Promise<string> => links.share(kind, of, settings.get().translation);
export const stopSharing = links.stop;
export const loadLinks = links.load;

/** The link to something of yours, when it has one. */
export function useLinkTo(kind: SharedKind, of: string): { id: string; url: string } | null {
  const id = useStore(owns, (all) => findOwn(all, kind, of));
  const own = useStore(owns, (all) => (id ? all[id]! : null));
  return id && own ? { id, url: urlOf(id, own) } : null;
}
/** What a question about deleting it adds when it's shared, since the link goes with it. */
export const linkGoesToo = (kind: SharedKind, of: string): string => (findOwn(owns.get(), kind, of) ? '\n\nYou’re sharing it by link, and the link stops working.' : '');
/** What of yours a link leads to, when it's one of your own. */
export const useOwnLink = (id: string): LinkLabel | null => useStore(owns, (all) => all[id] ?? null);
/** Anything at all is shared, as far as this phone knows. */
export const sharesAny = () => Object.keys(owns.get()).length > 0 || !!listed.get()?.length;
/** Null until the account has been asked. */
export function useLinks(): ListedLink[] | null {
  const all = useStore(owns);
  const list = useStore(listed);
  return list && listOf(all, list);
}

// ------------------------------------------- what you delete isn't shared either

const TOPICS = ['notes', 'research', 'plans', 'questions'];
let started = false;
/** Before the account is read, so a sign-out found then isn't missed. */
export function startLinks(): void {
  if (started) return;
  started = true;
  void links.read();
  whenUnlinked(links.forget);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const soon = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void links.tend(), ms);
  };
  const at = () => TOPICS.map((t) => revisions.get()[t] ?? 0).join();
  let seen = at();
  revisions.subscribe(() => {
    if (at() === seen) return;
    seen = at();
    if (Object.keys(owns.get()).length) soon(3000);
  });
  whenLinked(() => soon(8000));
  AppState.addEventListener('change', (s) => s === 'active' && soon(8000));
  soon(8000);
}

// -------------------------------------------------------------- opening somebody's

export type Opened = { is: 'open'; copy: Shared } | { is: 'cut' | 'gone' | 'busy' | 'away' | 'shut' };
/** Why there's nothing to show is said the way the website says it. */
export async function openLink(kind: string, id: string, key: string | undefined): Promise<Opened> {
  if (!key) return { is: 'cut' };
  try {
    const { box } = await api<SharedBox>('GET', `/shared-links/${encodeURIComponent(id)}`, undefined, { auth: false });
    const copy = openShared(key, box);
    return copy?.kind === kind ? { is: 'open', copy } : { is: 'shut' };
  } catch (e) {
    const status = e instanceof GatewayError ? e.status : null;
    return { is: status === 404 ? 'gone' : status === 429 ? 'busy' : 'away' };
  }
}
