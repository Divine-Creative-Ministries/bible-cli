/**
 * What you share by link. A copy is locked here with a key of its own, and the
 * key goes only in the link. The account holds the locked copy for whoever opens
 * the link, and a line about it for the list on your devices, locked with the
 * study key. So neither can be read there.
 *
 * The phone, the desktop app and the web app each lend this their own way to the
 * account.
 */
import { SHARED_LIMITS, type OwnSharedLinks, type Shared, type SharedKind, type SharedPush } from '@bible-cli/api-schema';
import { lockLabel, lockShared, openLabel, sharedLink, type LinkLabel } from './links.ts';
import { noteName } from './noteWords.ts';
import { getQuestion } from './questions.ts';
import { copyToShare } from './sharing.ts';
import { getNote, getPlan, getResearch, kvGet, kvSet, userDb } from './shelf.ts';
import { newKey } from './vault.ts';

export interface OwnLink extends LinkLabel {
  /** what it's of has been on this device, so when it isn't, it was deleted */
  here?: boolean;
}
export type OwnLinks = Record<string, OwnLink>;

export interface LinksLent {
  /** asks the account. What it throws has the answer's `status` */
  api<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T>;
  /** this device is on an account */
  on(): boolean;
  /** makes one to hold the copy, where there's none yet */
  ensure(): Promise<unknown>;
  /** null when this device hasn't got the key to the study */
  studyKey(): string | null | Promise<string | null>;
  /** what to throw when it can't be shared */
  refuse(says: string, code: string): Error;
  /** the links this device knows the key to, and all of the account's, newest first. Null until it has been asked */
  changed(owns: OwnLinks, listed: Array<{ id: string; at: number }> | null): void;
}
export interface ListedLink {
  id: string;
  at: number;
  /** null for one this device has no label for: it was made where the study key here doesn't reach */
  own: LinkLabel | null;
  url: string | null;
}

export const findOwn = (all: OwnLinks, kind: SharedKind, of: string): string | null => Object.keys(all).find((id) => all[id]!.kind === kind && all[id]!.of === of) ?? null;
export const urlOf = (id: string, own: LinkLabel): string => sharedLink(own.kind, id, own.key);
export const listOf = (all: OwnLinks, listed: ReadonlyArray<{ id: string; at: number }>): ListedLink[] => listed.map(({ id, at }) => ({ id, at, own: all[id] ?? null, url: all[id] ? urlOf(id, all[id]) : null }));

const nameOf = (s: Shared): string => (s.kind === 'plan' ? s.name : s.kind === 'question' ? s.text : s.kind === 'note' ? noteName(s) : s.title).slice(0, 120);
const TABLE = { note: 'notes', report: 'research', plan: 'plans', question: 'questions' } as const satisfies Record<SharedKind, string>;
/** It was deleted: here, or on another device that has said so. One this device has never heard of may only be on its way. */
async function wasDeleted({ kind, of, here }: OwnLink): Promise<boolean> {
  if (await find[kind](of)) return false;
  return !!here || !!(await (await userDb()).getFirstAsync(`SELECT 1 FROM ${TABLE[kind]} WHERE id = ?`, of));
}
const isGone = (e: unknown): boolean => (e as { status?: unknown } | null)?.status === 404;
const find = { note: getNote, report: getResearch, plan: getPlan, question: getQuestion } satisfies Record<SharedKind, (id: string) => Promise<unknown>>;

export function ownLinks(lent: LinksLent) {
  let owns: OwnLinks = {};
  let listed: Array<{ id: string; at: number }> | null = null;
  /** Stopped from here. An answer the account gave before that, and that comes after it, still has them. */
  const stopped = new Set<string>();
  /** goes up when this device may be on another account, so an answer about the last one isn't taken for this one's */
  let turn = 0;
  const list = (next: typeof listed) => {
    listed = next;
    lent.changed(owns, listed);
  };
  let writing: Promise<unknown> = Promise.resolve();
  /** What's written down here. Another program on the same computer may have written since, or left the account. */
  function read(): Promise<void> {
    const next = writing.then(async () => {
      const now = (await kvGet<OwnLinks>('sharedLinks')) ?? {};
      const same = JSON.stringify(now) === JSON.stringify(owns);
      owns = now;
      if (!same) lent.changed(owns, listed);
    });
    writing = next.catch(() => undefined);
    return next;
  }
  /** One change at a time, each to what the one before it left. */
  function change(f: (now: OwnLinks) => OwnLinks): Promise<void> {
    const next = writing.then(async () => {
      const now = f((await kvGet<OwnLinks>('sharedLinks')) ?? {});
      await kvSet('sharedLinks', now);
      owns = now;
      lent.changed(owns, listed);
    });
    writing = next.catch(() => undefined);
    return next;
  }
  const without = (id: string) => (now: OwnLinks): OwnLinks => Object.fromEntries(Object.entries(now).filter(([x]) => x !== id));

  /** The link stops working at once, everywhere. */
  async function stop(id: string): Promise<void> {
    await lent.api('DELETE', `/app/v1/shared-links/${id}`).catch((e) => {
      if (!isGone(e)) throw e;
    });
    stopped.add(id);
    await change(without(id));
    list(listed && listed.filter((x) => x.id !== id));
  }

  /** Puts up a copy of it as it is now, and gives back the link. Something that's shared already keeps the link it has, so whoever got it sees the new copy. */
  async function share(kind: SharedKind, of: string, translation: Shared['translation']): Promise<string> {
    const copy = await copyToShare(kind, of, translation);
    if (!copy) throw lent.refuse('There’s nothing in it to share yet.', 'empty');
    await lent.ensure();
    const study = await lent.studyKey();
    const put = async (id: string | null, key: string): Promise<string> => {
      const box = lockShared(key, copy);
      if (box.length > SHARED_LIMITS.box) throw lent.refuse('It’s too long to share by link.', 'too_long');
      const own: OwnLink = { kind, of, key, title: nameOf(copy), here: true };
      const push: SharedPush = { box, label: study && lockLabel(study, own) };
      const made = await lent.api<{ id: string }>(id ? 'PUT' : 'POST', `/app/v1/shared-links${id ? `/${id}` : ''}`, push);
      await change((now) => ({ ...now, [made.id]: own }));
      list(listed && [{ id: made.id, at: Date.now() }, ...listed.filter((x) => x.id !== made.id)]);
      return urlOf(made.id, own);
    };
    await read();
    const id = findOwn(owns, kind, of);
    if (id) {
      try {
        return await put(id, owns[id]!.key);
      } catch (e) {
        // stopped from another device since: it gets a new link, and the old one stays shut
        if (!isGone(e)) throw e;
        await change(without(id));
      }
    }
    return put(null, newKey());
  }

  /** Asks the account what it's sharing: another of your devices may have shared something, or stopped. */
  async function load(): Promise<void> {
    if (!lent.on()) return list([]);
    const mine = turn;
    await read();
    const before = owns;
    const all = (await lent.api<OwnSharedLinks>('GET', '/app/v1/shared-links')).links;
    const study = await lent.studyKey();
    if (mine !== turn) return load();
    const links = all.filter((l) => !stopped.has(l.id));
    const up = new Set(links.map((l) => l.id));
    await change((now) => {
      const next = Object.fromEntries(Object.entries(now).filter(([id]) => up.has(id) || !before[id]));
      for (const l of links) {
        const label = l.label && study ? openLabel(study, l.label) : null;
        if (label) next[l.id] = { ...label, here: next[l.id]?.here };
      }
      return next;
    });
    list(links.map((l) => ({ id: l.id, at: l.updated_at })).sort((a, b) => b.at - a.at));
  }

  let tending: Promise<void> | null = null;
  return {
    share,
    stop,
    load,
    owns: () => owns,
    listed: () => listed,
    read,
    /** This device may be on another account now, so the list is asked for again. */
    moved(): Promise<void> {
      turn++;
      list(null);
      return read();
    },
    /** Stops the links to what's been deleted, here or on another device. What can't be told now is told next time. */
    tend(): Promise<void> {
      tending ??= (async () => {
        if (!lent.on()) return;
        // so a question about deleting something can say it's shared, whichever device shared it
        if (!listed) await load().catch(() => undefined);
        await read();
        for (const [id, own] of Object.entries(owns)) {
          if (await wasDeleted(own)) await stop(id);
          else if (!own.here && (await find[own.kind](own.of))) await change((now) => (now[id] ? { ...now, [id]: { ...now[id], here: true } } : now));
        }
      })()
        .catch(() => undefined)
        .finally(() => (tending = null));
      return tending;
    },
    /** The ones to something deleted that still open, because the account couldn't be told. */
    async stillUp(): Promise<OwnLink[]> {
      await read();
      const up: OwnLink[] = [];
      for (const own of Object.values(owns)) if (await wasDeleted(own)) up.push(own);
      return up;
    },
    /** They belong to the account this device has left. What it erased is down, and what it only left stays up. */
    async forget(): Promise<void> {
      turn++;
      await change(() => ({}));
      list(null);
    },
  };
}
export type OwnLinksHere = ReturnType<typeof ownLinks>;
