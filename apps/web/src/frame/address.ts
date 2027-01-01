/**
 * The address of what's open, so it can be shared, bookmarked and gone back to.
 * A passage has the address it has on biblecli.org. The browser's own way back
 * goes where the window's does.
 */
import { linkIn } from '@bible-cli/asks/links';
import type { TranslationId } from '@bible-cli/scripture/packs';
import { passagePath, readLink, SITE } from '@bible-cli/study/links';
import { follow } from '~/bible/follow';
import { pathOf, stopAt } from '~/bible/around/stops';
import { covers } from '~/bible/place';
import { back, backAround, go, idOf, lay, nameOf, openedHere, showSide, start, useRoom, type Where } from '~/bible/state';

type State = ReturnType<typeof useRoom.getState>;
const TABS = ['highlights', 'notes', 'prayers', 'research', 'deleted'] as const;
const ID = /^[\w-]{1,64}$/;

export function addressOf({ where, spot, translation, picked, trip }: Pick<State, 'where' | 'spot' | 'translation' | 'picked' | 'trip'>): string {
  switch (where.room) {
    case 'bible': {
      // what's picked, or what you came for
      const here = trip?.end && Math.floor(trip.start / 1000) === idOf(spot.book, spot.chapter, 0) / 1000 ? Array.from({ length: Math.min(200, trip.end - trip.start + 1) }, (_, i) => trip.start + i) : [];
      return passagePath(translation, spot.book, spot.chapter, picked.length ? picked : here);
    }
    case 'journal':
      return `/journal${where.folder ? `/notes/${where.folder}` : where.tab && where.tab !== 'highlights' ? `/${where.tab}` : ''}`;
    case 'questions':
    case 'plans':
      return `/${where.room}${where.id ? `/${where.id}` : ''}`;
    case 'report':
      return `/report/${where.id}`;
    case 'agents':
      return '/agents';
    case 'account':
      return '/settings';
    case 'browse':
      return pathOf(where.stop);
  }
}
function roomAt(path: string): Where | null {
  const [room, a, b] = path.split('/').slice(1);
  if (room === 'browse') {
    const stop = stopAt(path.split('/').slice(2).filter(Boolean));
    return stop && { room, stop };
  }
  const id = a && ID.test(a) ? a : undefined;
  if (room === 'journal') return { room, ...(TABS.includes(a as (typeof TABS)[number]) ? { tab: a as (typeof TABS)[number] } : null), ...(a === 'notes' && b && ID.test(b) ? { folder: b } : null) };
  if (room === 'questions' || room === 'plans') return { room, ...(id ? { id } : null) };
  if (room === 'report') return id ? { room, id } : null;
  if (room === 'agents') return { room };
  if (room === 'settings') return { room: 'account' };
  return null;
}
/** The passage an address is of, if it's of one. */
export const passageIn = (path: string, query = '') => {
  const link = readLink(`${SITE}${path}${query}`);
  return link?.to === 'passage' ? link : null;
};
/** Goes to what an address says. False when it says nothing. */
export function openAddress(path: string, query = ''): boolean {
  const passage = passageIn(path, query);
  if (passage) {
    // the address says which translation, too
    useRoom.setState({ translation: passage.translation as TranslationId });
    follow(passage);
    return true;
  }
  const room = roomAt(path);
  if (room) return go(room), true;
  // a code to enter, or a note
  const link = linkIn(`biblecli://${path.slice(1)}${query}`);
  if (link) follow(link);
  return !!link;
}
/** What the window opens with: what its address says, or where you stopped. */
export async function openFirst(path: string, query = ''): Promise<void> {
  const to = passageIn(path, query);
  await start(!!to);
  const { spot } = useRoom.getState();
  // with no verse in it, an address says less than the place you stopped at in that chapter
  if (to && !to.verses.length && to.book === spot.book && to.chapter === spot.chapter) useRoom.setState({ translation: to.translation as TranslationId });
  else if (path !== '/') openAddress(path, query);
  // a tab that's opened again was on this page for who knows how long, and that mustn't outdo what you've read since on another device
  openedHere();
}

/** Something that can lie over the page and keeps by itself whether it does. */
export interface Cover {
  /** puts it away. Null while it isn't there */
  away: () => (() => void) | null;
  subscribe: (heard: () => void) => unknown;
}
/** What the window lays over the page. A phone's own way back is expected to put it away. */
function laid(): (() => void) | null {
  const s = useRoom.getState();
  if (s.over) return () => lay(null);
  // there's room beside the page for this, but not on a phone
  if (!s.side || s.where.room !== 'bible' || !covers()) return null;
  return s.side === 'around' && s.around.length ? backAround : () => showSide(null);
}

interface Entry {
  /** how many of the window's own pages are under this one */
  steps?: number;
  /** a second entry for the page under it, there for as long as something's over the page. Going back from it puts that away */
  cover?: boolean;
}

/** Keeps the address and the window together from here on. */
export function keepAddress(covers: readonly Cover[] = []): void {
  const over = () => covers.map((c) => c.away()).find(Boolean) ?? laid();
  let past = useRoom.getState().past;
  /** what's to be there once the browser has gone back */
  let going: string | null = null;
  let quiet = false;
  let entry = (history.state as Entry | null) ?? {};
  const named = () => {
    const s = useRoom.getState();
    document.title = `${nameOf(s).replace(/^the r/, 'R')} · Bible CLI`;
  };
  const at = () => location.pathname + location.search;
  const steps = () => entry.steps ?? 0;
  const push = (to: string, next: Entry) => history.pushState((entry = next), '', to);
  const replace = (to: string, next = entry) => history.replaceState((entry = next), '', to);
  const goBack = (by: number, to: string) => {
    going = to;
    history.go(-by);
  };
  // once everything that happens at the same time has: reading something from beside the page opens it and then puts that away
  let soon = false;
  const settle = () => {
    if (soon) return;
    soon = true;
    queueMicrotask(() => {
      soon = false;
      if (quiet || going !== null) return;
      if (over() && !entry.cover) push(at(), { steps: steps(), cover: true });
      else if (!over() && entry.cover) goBack(1, at());
    });
  };
  const put = () => {
    if (quiet || going !== null) return;
    const s = useRoom.getState();
    const to = addressOf(s);
    // the list stops growing at 41, and then a step is a new last one
    const on = s.past !== past && (s.past.length > past.length || (s.past.length === past.length && s.past.at(-1) !== past.at(-1)));
    const off = s.past.length < past.length;
    past = s.past;
    // a new page goes where what was over the last one had its place
    if (on) (entry.cover ? replace : push)(to, { steps: steps() + 1 });
    else if (off && steps()) goBack(entry.cover ? 2 : 1, to);
    else if (to !== at()) replace(to);
    named();
    settle();
  };
  window.addEventListener('popstate', () => {
    const from = entry;
    entry = (history.state as Entry | null) ?? {};
    if (going !== null) {
      replace(going);
      going = null;
      return put();
    }
    // back from what was over the page
    if (from.cover && !entry.cover && steps() === (from.steps ?? 0)) {
      over()?.();
      return put();
    }
    // or forward to it again, where there's nothing any more
    if (entry.cover && !from.cover && steps() === (from.steps ?? 0)) return settle();
    quiet = true;
    for (let away = over(); away; away = over()) away();
    const s = useRoom.getState();
    const last = s.past.at(-1);
    const chapter = (path: string) => path.split('/').slice(0, 5).join('/');
    if (last && chapter(addressOf({ ...s, ...last, picked: [], trip: null })) === chapter(location.pathname)) back();
    else openAddress(location.pathname, location.search);
    quiet = false;
    past = useRoom.getState().past;
    named();
    settle();
  });
  useRoom.subscribe(put);
  for (const c of covers) c.subscribe(settle);
  put();
}
