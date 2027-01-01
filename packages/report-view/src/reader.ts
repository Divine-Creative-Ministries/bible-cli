/**
 * Moving around the app's pages inside a chat. The first page comes from the
 * agent, and every one after it from turn_page, which checks each time what
 * this agent may see. So nothing is kept here that it couldn't read itself. What
 * you change from here goes through the agent's own tools, by the same rules.
 */
import { lookLink, type AppPage, type CanEdit, type CardPassage, type HighlightKey, type PageChapter, type ShownPage, type WordFacts } from '@bible-cli/api-schema';
import type { PlaceMap } from '@bible-cli/facts/map';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { listenLink } from '@bible-cli/study/links';
import { player } from './aloud.ts';
import { byHand, canFill, familyIn, fill, full, host, isTheirs, keyIsOld, mapIn, openLink, request, say, type Json } from './bridge.ts';
import { held, LOOK_OF, noted, opensWith, OWN_WAYS, pageHtml, panelHtml, pickedName, pickedSpan, playsOn, recolor, tabBar, toHear, versesIn, wordsOf, type Opened, type OpenWord, type Panel, type Tool, type VersePage } from './pages.ts';
import type { Family } from './family.ts';
import { heardOn } from './echoes.ts';
import { stopOn, viewOf } from './journey.ts';
import { mapHtml, opensAt, type MapView } from './map.ts';
import { more as moreButton, type Just, type Look, type NoteHere, type Turn } from './parts.ts';
import { startFor, restOf, stepFrom, yearAt, lineAt } from '@bible-cli/facts/time';
import { again, begins, compare, goOn, homeSaid, isQuiz, keptAs, learnTold, others, peek, pick as pickAnswer, quizNote, quizSaid, quizTold, showAll, step, write, type Practice, type Quizzing } from './practice.ts';
import { drawEcho, drawPicture, drawStop, drawYear, touchPictures } from './pictures.ts';
import { aloud as yearAloud, timeOpens, type TimeView } from './time.ts';
import { touchable } from './touch.ts';

interface Shown {
  page: AppPage;
  url: string | null;
  /** the whole chapter, not only the verses that were asked for */
  whole: boolean;
  /** how far down it was, to come back to */
  y: number;
  /** what's open on it, for the page of a verse and for a card */
  on: Opened;
  edit: CanEdit | null;
  /** the marks whose notes are open in the text */
  opened: Set<string>;
  /** how far along they are with a quiz, or a verse they're learning */
  practice: Practice | null;
  /** a place's map, and how it's being looked at */
  map: PlaceMap | null;
  view: MapView | null;
  /** a person's family, and whether all of it is drawn */
  family: Family | null;
  kin?: true;
  /** where the line through time is */
  time: TimeView | null;
  /** the echo that's lit, by its place */
  lit?: number;
  /** the stop a journey is at, from 0 */
  stop?: number;
  /** a plan on it has moved on since, from another page */
  old?: true;
}

const root = document.getElementById('report')!;
const dock = document.createElement('div');
dock.id = 'dock';
const heard = document.createElement('p');
heard.className = 'sr';
heard.setAttribute('role', 'status');

/** taller than this in the chat, and it starts folded */
const FOLD_OVER = 660;
/** a quote on a card has less room, because what it can be looked at with stands under it */
const QUOTE_OVER = 560;
/** and passages side by side have more, because the point is to see them all at once */
const SCENES_OVER = 1000;
/** how many verses turn_page looks at up close */
const CLOSE = 4;
/** While something waits for a yes in the app, how often it's asked about, and how many times. */
const ASK_EVERY = 10_000;
const ASK_MOST = 60;
/** a change made longer ago than this is asked about again when its card comes up, and so is what's next in a plan */
const STALE = 60_000;
const IN_APP = 'OK it in the app';

let now: Shown | null = null;
let back: Shown[] = [];
/** where the reader was, for the Bible tab to go back to */
let reading: Shown | null = null;
let who = 'your agent';
let canSave = false;
/** where the thing that was just saved stands */
let says = '';
/** verse numbers, in order, and on a card which passage and chapter of it they're in */
let picked: number[] = [];
let spotAt = '';
let panel: Panel | null = null;
let menu: Look['menu'] = null;
let book = 1;
let tab: Look['tab'] = null;
let all = false;
/** a long quote on a card, all of it */
let unfolded = false;
let busy = false;
let just: Just | null = null;
/** a note that's been started. It outlives the panel, so tapping another verse or closing it loses nothing */
let draft = '';
const close = new Map<string, VersePage>();
const facts = new Map<string, WordFacts>();
const written = new Map<string, NoteHere>();

/** this chat won't play anything */
let mute = false;
/** when the page was last moved by hand */
let moved = 0;

export const isOpen = () => now !== null;

const look = (): Look => ({ full: full(), turn: !!host.can.serverTools, save: canSave && !!host.can.serverTools, ask: !!host.can.message, open: !!now?.url && !!host.can.openLinks, back: back.length > 0, who, whole: now?.whole ?? false, all, menu, book, tab, edit: now?.edit ?? null, just, opened: now?.opened ?? new Set(), written, practice: now?.practice ?? null, map: now?.map ?? null, view: now?.view ?? null, family: now?.family ?? null, kin: !!now?.kin, time: now?.time ?? null, lit: now?.lit ?? null, stop: now?.stop ?? null, signed: isTheirs(), hear: !mute ? 'here' : host.can.openLinks ? 'app' : null, now: Date.now() });

/** What comes beside a page, for drawing on it. */
interface Drawings {
  map: PlaceMap | null;
  family: Family | null;
}
/** Where the pictures on a page start. */
const pictured = (page: AppPage, { map, family }: Drawings) => ({ map, view: map && opensAt(map), family, time: page.kind === 'time' ? timeOpens(page) : null });
/** The first page: what the agent opened, or what it has just saved. `ref` is the passage it was asked about, when there was one. */
export function start(shown: ShownPage, status: string, { map, family }: Drawings, ref?: string): void {
  who = shown.agent || who;
  canSave = shown.can_save;
  says = status;
  now = { page: shown.page, url: shown.app_url, whole: full() || !asked(shown.page).length, y: 0, on: opensWith(shown.page), edit: shown.can_edit ?? null, opened: new Set(), practice: begins(shown.page), ...pictured(shown.page, { map, family }) };
  if (!dock.isConnected) {
    root.after(dock, heard);
    root.removeAttribute('aria-live');
    document.addEventListener('click', tapped);
    // what's being written for a quiz is kept as it's typed, whatever is drawn over it
    root.addEventListener('input', (ev) => {
      if (now?.practice && isQuiz(now.practice)) now.practice = write(now.practice, (ev.target as HTMLTextAreaElement).value);
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape' || (!panel && !menu)) return;
      menu = null;
      clear();
      draw();
    });
    // back from the app, where they may have said yes, or undone it
    document.addEventListener('visibilitychange', () => !document.hidden && (now?.page.kind === 'change' || now?.page.kind === 'today') && void askAgain());
    touchPictures(root, {
      page: () => now?.page ?? null,
      time: () => now?.time ?? null,
      year: lineTo,
      echo: lightUp,
    });
    addEventListener('resize', () => {
      if (now) drawPicture(root, now.page, look());
      beside();
      placeDock();
      follow(true);
    });
    addEventListener('scroll', past, { passive: true });
    for (const by of ['wheel', 'touchmove', 'keydown']) addEventListener(by, () => (moved = Date.now()), { passive: true });
    // the typefaces change where every line ends
    void document.fonts?.ready.then(() => {
      beside();
      placeDock();
    });
  }
  draw();
  const { page } = shown;
  // a chat that's opened again draws these the way they were then
  const at = page.kind === 'change' ? page.change.at : page.kind === 'today' ? page.at : null;
  if (at && Date.now() - Date.parse(at) > STALE) void askAgain();
  if (page.kind === 'change') waitForYes();
  if (page.kind === 'named' && (page.facts.what === 'place' ? !map : !family && page.facts.family.length)) void askBeside({ page: 'named', which: page.id, ref });
  if (page.kind === 'journey' && !map) void askBeside({ page: 'journey', journey: page.id, stop: String(page.at + 1), ref: page.here?.ref });
  if (keyIsOld() && canSave) void newKey();
}

/** A chat that's opened again after a month has a key that has run out. The shortest chapter there is brings another. */
async function newKey(): Promise<void> {
  if (!host.can.serverTools) return;
  await request('tools/call', { name: 'turn_page', arguments: { page: 'bible', ref: 'Psalm 117' } }).catch(() => null);
  // a note that's being written says whose it'll be
  if (isTheirs() && panel?.at === 'write' && !panel.saving) drawDock();
}

/** Some chats leave out what came beside the page. The map, or the family, can still be had by asking for the page from here. */
async function askBeside(to: Turn): Promise<void> {
  const mine = now;
  if (!mine || !host.can.serverTools) return;
  const r = (await request('tools/call', { name: 'turn_page', arguments: { ...to } }).catch(() => null)) ?? {};
  const got = { map: mapIn(r), family: familyIn(r) };
  if ((!got.map && !got.family) || now !== mine) return;
  Object.assign(mine, pictured(mine.page, got));
  draw(true);
}

const asked = (page: AppPage) => (page.kind === 'bible' ? page.verses : []);

/** The chat changed: its colors, or how much of the screen this has. */
export function redraw(wasFull: boolean): void {
  if (!now) return;
  if (wasFull !== full()) {
    now.whole = full() || !asked(now.page).length;
    all = false;
    menu = null;
    clear();
  }
  draw(wasFull === full());
  if (!wasFull && full()) toAsked();
}

// --------------------------------------------------------------------- drawing

/** `keep`: it's the same page as before, so what was opened on it stays open. `anew`: with something new on it, which may move into place. */
function draw(keep = false, anew = false): void {
  if (!now) return;
  const o = look();
  const { page } = now;
  document.body.classList.add('app');
  const opened = keep ? [...root.querySelectorAll('details')].map((d) => d.open) : [];
  const pressed = keep && root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.do : undefined;
  root.classList.toggle('still', keep && !anew);
  root.innerHTML = pageHtml(page, o, now.on);
  if (pressed) root.querySelector<HTMLElement>(`[data-do="${CSS.escape(pressed)}"]`)?.focus({ preventScroll: true });
  if (opened.length) root.querySelectorAll('details').forEach((d, i) => (d.open = opened[i] ?? d.open));
  const body = root.querySelector<HTMLElement>('.pg')!;
  drawPicture(root, page, o);
  if ((page.kind === 'card' || page.kind === 'change' || page.kind === 'kept' || page.kind === 'beside') && !o.full && !unfolded) foldQuotes(body);
  if (page.kind === 'beside' && !o.full && !all) fitScenes(body, page.parts.length);
  // what's looked at up close is kept short by itself, so what's under it isn't cut in half
  const more = notesTall(body);
  const tall = !o.full && !all && !menu && !OWN_WAYS.has(page.kind) && page.kind !== 'verse' && page.kind !== 'word' && page.kind !== 'everywhere' && body.scrollHeight - more > FOLD_OVER;
  const cut = tall && fit(body);
  const short = tall && !cut;
  body.classList.toggle('short', short);
  if (short && more) body.style.maxHeight = `${body.clientHeight + more}px`;
  if (!o.full) bar(o, short, cut);
  touchable(root);
  // the tab that's on can be past the edge
  const on = root.querySelector<HTMLElement>('.tabs [aria-selected=true]');
  if (on) on.parentElement!.scrollLeft = on.offsetLeft - on.parentElement!.offsetLeft - 60;
  mark();
  beside();
  drawDock();
  hearing();
}

/** The room the notes open in the text take. What's folded gets that much longer, so opening one doesn't push it out of sight. */
const notesTall = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.hn')].reduce((n, x) => n + x.offsetHeight + 28, 0);

/** On a card it's the quote that's folded, or what was written, so what's under it stays in reach. */
function foldQuotes(body: HTMLElement): void {
  for (const quote of body.querySelectorAll<HTMLElement>('.said,.would')) {
    const more = notesTall(quote);
    if (quote.scrollHeight - more <= QUOTE_OVER) continue;
    quote.classList.add('short');
    if (more) quote.style.maxHeight = `${quote.clientHeight + more}px`;
    quote.insertAdjacentHTML('afterend', moreButton('Read it all', 'unfold'));
  }
}

/** A list holds whole cards, and a plan whole days: the ones there's no room for wait behind the button. */
function fit(body: HTMLElement): boolean {
  const cards = [...body.querySelectorAll<HTMLElement>('.cards > li, .days > li')];
  const { top } = body.getBoundingClientRect();
  const over = cards.slice(1).filter((c) => c.getBoundingClientRect().bottom - top > FOLD_OVER);
  for (const c of over) c.remove();
  return over.length > 0;
}

/** Four Gospels under each other on a phone are long, so a card starts with the scenes there's room for, and always the first. */
function fitScenes(body: HTMLElement, count: number): void {
  const { top } = body.getBoundingClientRect();
  const over = [...body.querySelectorAll<HTMLElement>('.scene')].slice(1).filter((s) => s.getBoundingClientRect().bottom - top > SCENES_OVER);
  for (const s of over) s.remove();
  if (over.length && !body.querySelector('[data-do=all]')) body.insertAdjacentHTML('beforeend', `<div class="mores">${moreButton(`All ${count} parts`)}</div>`);
}

/** At most two buttons under a page in the chat, and where it stands. */
function bar(o: Look, short: boolean, cut: boolean): void {
  const { page, whole } = now!;
  // a card has its own ways on
  if (OWN_WAYS.has(page.kind)) return;
  const more = cut || held(page, o);
  const chapter = page.kind === 'verse' || (page.kind === 'bible' && (short || !whole));
  const first = chapter ? (page.kind === 'verse' ? (o.turn ? 'Read the chapter' : '') : 'Read the chapter') : more ? (page.kind === 'plan' ? 'See every day' : 'See them all') : short ? 'Read it all' : '';
  if (!first && !o.open && !says) return;
  const el = document.createElement('div');
  el.className = 'bar';
  el.innerHTML = `${first ? `<button type="button" data-do="${page.kind === 'verse' ? 'chapter' : 'grow'}">${first}</button>` : ''}${o.open ? `<button type="button" data-do="open"${first ? ' class="plain"' : ''}>Open in Bible CLI</button>` : ''}`;
  if (says) {
    const p = document.createElement('p');
    p.setAttribute('role', 'status');
    p.textContent = says;
    el.append(p);
  }
  root.append(el);
}

const spotOf = (verse: HTMLElement) => verse.closest<HTMLElement>('.chapter')?.dataset.spot ?? '';
/** Shades the verses that are picked. */
function mark(): void {
  const on = new Set(picked);
  root.querySelectorAll<HTMLElement>('.v').forEach((v) => {
    const is = on.has(Number(v.dataset.v)) && spotOf(v) === spotAt;
    v.classList.toggle('on', is);
    v.querySelector('.n')?.setAttribute('aria-pressed', String(is));
  });
}

/** In a whole chapter, a gold line stands beside the verses that were asked for. */
function beside(): void {
  root.querySelector('.asked')?.remove();
  const verses = now?.whole ? asked(now.page) : [];
  const chapter = root.querySelector<HTMLElement>('.chapter');
  if (!verses.length || !chapter) return;
  const line = document.createElement('i');
  line.className = 'asked';
  if (stand(line, chapter, new Set(verses))) chapter.append(line);
}
/** Puts a line beside some verses of a chapter, as tall as they are. False when none of them are there. */
function stand(line: HTMLElement, chapter: HTMLElement, verses: ReadonlySet<number>): boolean {
  const boxes = [...chapter.querySelectorAll<HTMLElement>('.v')].filter((v) => verses.has(Number(v.dataset.v))).flatMap((v) => [...v.getClientRects()]);
  if (!boxes.length) return false;
  const { top } = chapter.getBoundingClientRect();
  const from = Math.min(...boxes.map((b) => b.top)) - top;
  line.style.top = `${from}px`;
  line.style.height = `${Math.max(...boxes.map((b) => b.bottom)) - top - from}px`;
  return true;
}
function toAsked(): void {
  const line = root.querySelector('.asked');
  if (line && full()) scrollTo(0, Math.max(0, line.getBoundingClientRect().top + scrollY - innerHeight * 0.24));
}

function drawDock(): void {
  const o = look();
  draft = dock.querySelector('textarea')?.value ?? draft;
  if (panel) {
    dock.className = 'panel';
    dock.setAttribute('role', 'region');
    dock.setAttribute('aria-label', panel.name);
    dock.innerHTML = panelHtml(panel, o);
    const field = dock.querySelector('textarea');
    if (field) field.value = draft;
    touchable(dock);
  } else {
    dock.className = '';
    dock.removeAttribute('role');
    dock.removeAttribute('aria-label');
    dock.innerHTML = o.full && o.turn && now ? tabBar(now.page) : '';
  }
  placeDock();
  keepInSight();
}

/** On the whole screen the panel mustn't cover the verse it's about, however tall it gets. */
function keepInSight(): void {
  if (!panel || !full()) return;
  const boxes = [...root.querySelectorAll<HTMLElement>('.v.on')].map((v) => v.getBoundingClientRect());
  if (!boxes.length) return;
  const over = Math.max(...boxes.map((b) => b.bottom)) - (dock.getBoundingClientRect().top - 16);
  // a long one stops where it starts, under the row at the top
  const most = Math.min(...boxes.map((b) => b.top)) - (root.querySelector('.top')?.getBoundingClientRect().bottom ?? 0) - 8;
  const by = Math.min(over, most);
  if (by > 0) scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/** On the whole screen it's at the bottom, as in the app. In the chat, where the bottom may be out of sight, it's right under the verse. */
function placeDock(): void {
  dock.style.top = '';
  root.style.minHeight = '';
  if (!panel || full()) return;
  const verses = [...root.querySelectorAll<HTMLElement>('.v.on')];
  const page = root.getBoundingClientRect();
  const low = Math.max(...verses.flatMap((v) => [...v.getClientRects()].map((b) => b.bottom)), page.top);
  const top = Math.min(low, root.querySelector('.pg')!.getBoundingClientRect().bottom) + scrollY + 8;
  dock.style.top = `${top}px`;
  root.style.minHeight = `${top + dock.offsetHeight + 12 - (page.top + scrollY)}px`;
}

// --------------------------------------------------------------- read out loud

const aloud = player({
  changed: () => hearing(),
  moved: () => {
    const on = aloud.now();
    if (on) root.style.setProperty('--done', String(on.done));
    follow();
  },
  failed: (never) => {
    if (!never) return tell('That didn’t play. Try again.');
    mute = true;
    draw(true);
    tell(host.can.openLinks ? 'This chat can’t play sound. Tap again to listen in the app.' : 'This chat can’t play sound.');
  },
});
/** Plays a passage or holds it. In a chat that doesn't let a page play anything, it opens in the app and plays there. */
function hear(which: number): void {
  const { page, url, whole } = now!;
  const sound = toHear(page, whole)[which];
  if (!sound) return;
  if (mute) {
    const at = page.kind === 'card' ? page.passages[which]!.url : page.kind === 'today' ? page.plans.flatMap((p) => p.reads)[which]!.url : url;
    return at ? openLink(listenLink(at)) : undefined;
  }
  moved = 0;
  aloud.press(which, sound.parts);
  // what the lock screen says is playing
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: sound.name, artist: sound.by, album: 'Bible CLI' });
}
/** Shows on the buttons what's playing. They're changed in place, so nothing somebody is in the middle of is drawn over. */
function hearing(): void {
  const on = aloud.now();
  document.body.classList.toggle('hearing', !!on);
  root.querySelectorAll<HTMLElement>('.hear').forEach((b) => {
    const how = on && b.dataset.do === `hear:${on.which}` ? on.how : null;
    if (how) b.dataset.how = how;
    else delete b.dataset.how;
    b.setAttribute('aria-label', how === 'on' || how === 'wait' ? 'Pause' : b.dataset.says!);
  });
  root.querySelectorAll<HTMLElement>('.rb').forEach((p) => (p.hidden = !on || p.dataset.by !== String(on.which)));
  if (!on) root.style.removeProperty('--done');
  past();
  follow();
}
/** Once the button by a chapter's name is out of sight, the one in the row over the page takes its place. */
function past(): void {
  const by = aloud.now() && root.querySelector('.hd .hear');
  const over = root.querySelector('.top');
  document.body.classList.toggle('past', !!by && !!over && by.getBoundingClientRect().bottom < over.getBoundingClientRect().bottom);
}
/** As in the app, a gold line goes down beside the verse that's being read, and on the whole screen the page keeps up with it. */
function follow(anew = false): void {
  const on = aloud.now();
  const chapter = on && root.querySelector<HTMLElement>(now?.page.kind === 'bible' ? '.chapter' : `.chapter[data-spot="${on.which}.${on.part}"]`);
  const was = root.querySelector<HTMLElement>('.at');
  if (!on?.verse || !chapter) return was?.remove();
  const same = was?.parentElement === chapter ? was : null;
  if (same && !anew && same.dataset.at === String(on.verse)) return;
  if (!same) was?.remove();
  const line = same ?? document.createElement('i');
  line.className = 'at';
  line.dataset.at = String(on.verse);
  if (!stand(line, chapter, new Set([on.verse]))) return line.remove();
  if (!same) chapter.append(line);
  // somebody who has moved the page, or picked a verse, is looking at something else
  if (!full() || panel || menu || Date.now() - moved < 6000) return;
  // the line may still be on its way there
  const top = chapter.getBoundingClientRect().top + parseFloat(line.style.top);
  const over = root.querySelector('.top')?.getBoundingClientRect().bottom ?? 0;
  if (top < over || top + Math.min(parseFloat(line.style.height), innerHeight * 0.3) > innerHeight * 0.72) scrollBy({ top: top - over - innerHeight * 0.1, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/** Lights up the same words in every passage that has them, or puts them out again. */
function light(run: string): void {
  const all = [...root.querySelectorAll<HTMLElement>('[data-run]')];
  const was = all.some((m) => m.dataset.run === run && m.classList.contains('lit'));
  for (const m of all) m.classList.toggle('lit', !was && m.dataset.run === run);
}

/** The map from closer or farther, then or today. Only the map is drawn again, so the page stays where it is. */
function lookAt(view: Partial<MapView>): void {
  const was = root.querySelector('.map');
  if (!was || !now?.map) return;
  const pressed = (document.activeElement as HTMLElement | null)?.dataset.do;
  const next = { ...(now.view ?? opensAt(now.map)), ...view };
  if (!now.map.levels[next.level]) return;
  now.view = next;
  was.outerHTML = mapHtml(now.map, next, now.page.kind === 'journey' ? stopOn(now.page, look()) + 1 : 0);
  const again = pressed && root.querySelector<HTMLButtonElement>(`.map [data-do="${CSS.escape(pressed)}"]`);
  // the last step out turns its button off, and then the one back in is next
  if (again) (again.disabled ? root.querySelector<HTMLElement>('.map .near button:enabled') : again)?.focus({ preventScroll: true });
  heard.textContent = `${next.when === 'then' ? 'Then' : 'Today'}, ${['close by', 'from farther out', 'from far out'][next.level]}`;
}

/** On to another stop of a journey, or back to one. The map stays as close as it was, as long as that stop is on it. */
function goTo(stop: number): void {
  const page = now?.page;
  if (page?.kind !== 'journey' || !page.stops[stop]) return;
  now!.stop = stop;
  const { map } = now!;
  if (map) lookAt(viewOf(map, now!.view ?? opensAt(map), stop));
  drawStop(root, page, look());
  heard.textContent = `${page.stops[stop].name}. Stop ${stop + 1} of ${page.stops.length}`;
  telling();
}

/** Moves the line through time. */
function lineTo(time: TimeView): void {
  if (!now) return;
  now.time = time;
  drawYear(root, now.page, look());
  telling();
}
/** Earlier or later along it, or 0 for back to what the card is about. The line stays where it is, and the years go by under it. */
function stepTime(by: number): void {
  const { page, time } = now!;
  if (page.kind !== 'time' || !time || page.years.chart === 'exodus') return;
  const { chart } = page.years;
  if (!by) return lineTo({ year: restOf(page.years), start: startFor(chart, restOf(page.years)) });
  const start = stepFrom(chart, time.start, by < 0 ? -1 : 1);
  lineTo({ start, year: yearAt(chart, start, lineAt(chart, time.start, time.year)) });
}
/** Lights another echo. `still`: a finger is on its way over them. */
function lightUp(lit: number, still = false): void {
  if (now?.page.kind !== 'echoes') return;
  now.lit = lit;
  drawEcho(root, now.page, look(), still);
  if (still) return;
  if (full()) root.querySelector('.heard [data-here]')?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  telling();
}
function stepEcho(by: number): void {
  if (now?.page.kind !== 'echoes') return;
  const all = heardOn(now.page);
  const lit = ((now.lit ?? now.page.lit) + by + all.length) % all.length;
  lightUp(lit);
  heard.textContent = `${all[lit]!.from.ref} and ${all[lit]!.h.ref}`;
}

// -------------------------------------------------------------- under a finger

function tapped(ev: MouseEvent): void {
  const at = ev.target as Element;
  const el = at.closest<HTMLElement>('[data-turn],[data-do],[data-ask]');
  if (!el) {
    const same = at.closest<HTMLElement>('[data-run]');
    if (same && !String(getSelection())) return light(same.dataset.run!);
    const verse = at.closest<HTMLElement>('.v');
    // words that are being selected to copy aren't a tap
    if (verse && !String(getSelection())) pick(Number(verse.dataset.v), spotOf(verse));
    return;
  }
  if (el.dataset.ask) return void say(`Let’s talk about this question from the report: ${el.dataset.ask}`).catch(() => tell('That didn’t send. Ask in the chat.'));
  if (el.dataset.turn) {
    const to = JSON.parse(el.dataset.turn) as Turn;
    const tabs = !!el.closest('.tabbar');
    // the Bible tab goes back to where you were reading
    if (tabs && to.page === 'bible' && reading && now?.page.kind !== 'bible') {
      back = [];
      return go(reading);
    }
    return void turn(to, tabs ? 'fresh' : el.closest('.beside,.pf,.places,.tabs') ? 'same' : 'on');
  }
  const [what, which, whose] = el.dataset.do!.split(':') as [string, string?, string?];
  switch (what) {
    case 'back': {
      const last = back.pop();
      if (last) go(last);
      return;
    }
    case 'open':
      return now?.url ? openLink(address(now)) : undefined;
    case 'photo':
      return now?.page.kind === 'find' ? openLink(now.page.photo.page) : undefined;
    case 'places':
    case 'versions':
      return choose(what);
    case 'book':
      book = Number(which);
      draw();
      root.querySelector<HTMLElement>('.nums button')?.focus({ preventScroll: true });
      if (full()) scrollTo(0, 0);
      return;
    case 'grow':
      return void grow();
    case 'chapter': {
      const { page } = now!;
      const at = page.kind === 'verse' ? page : page.kind === 'kept' ? passagesOn(page)[Number(which)] : quoted(now!);
      return at ? void fill().then(() => turn({ page: 'bible', ref: at.ref, translation: at.translation }, 'on', true)) : undefined;
    }
    case 'all':
      all = true;
      // an answer is being read around a card, so it stays where it is. The rest of a page opens on the whole screen when there is one
      if (now!.page.kind === 'card') return draw(true);
      return void fill().then(() => {
        draw();
        // what was asked for is under all that was there already
        if (full()) root.querySelector('.named-in')?.scrollIntoView({ block: 'start' });
      });
    case 'unfold':
      unfolded = true;
      return draw(true);
    case 'passage':
      return choosePassage(Number(which));
    case 'look':
      return lookUnder(which as Tool);
    case 'tab':
      tab = which as Look['tab'];
      return draw();
    case 'clear':
      clear();
      return drawDock();
    case 'tool':
      return which === 'start' || which === 'colors' || which === 'write' ? show(which) : up(which as Tool);
    case 'word':
      return hold(Number(which));
    case 'note':
      return openNotes(which!);
    case 'again':
      return fetchNotes(which!);
    case 'ask':
      return ask();
    case 'when':
      return lookAt({ when: which as MapView['when'] });
    case 'near':
      return lookAt({ level: (now?.view?.level ?? 0) + Number(which) });
    case 'time':
      return stepTime(Number(which));
    case 'way':
      return now?.page.kind === 'journey' ? goTo(stopOn(now.page, look()) + Number(which)) : undefined;
    case 'stop':
      goTo(Number(which));
      return root.querySelector('.map')?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    case 'echo':
      return stepEcho(Number(which));
    case 'kin':
      now!.kin = true;
      drawPicture(root, now!.page, look());
      return root.querySelector<HTMLElement>('.ft button.kn')?.focus({ preventScroll: true });
    case 'pick':
    case 'compare':
    case 'next':
    case 'retake':
    case 'step':
    case 'peek':
    case 'others':
    case 'show':
      return practise(what, which);
    case 'keep':
      return void keepAnswers();
    case 'talk':
    case 'home':
      return handOver();
    case 'color':
      return void color(which as HighlightKey | 'none');
    case 'undo':
      return void undo();
    case 'day':
      return void markDay(Number(which), whose!);
    case 'save':
      return void save();
    case 'copy':
      return void copy();
    case 'hear':
      return hear(Number(which));
  }
}

/** The picker needs room, so in a chat it opens on the whole screen when there is one. */
function choose(what: 'places' | 'versions'): void {
  menu = menu === what ? null : what;
  clear();
  if (now?.page.kind === 'bible') book = now.page.book;
  if (menu === 'places' && canFill()) void fill().then((got) => (got && now && (now.whole = true), draw()));
  else draw();
}

async function grow(): Promise<void> {
  const got = await fill();
  if (!now) return;
  now.whole = true;
  if (!got) all = true;
  draw();
  if (got) toAsked();
}

function clear(): void {
  picked = [];
  spotAt = '';
  panel = null;
  mark();
}

/** `stay`: it's another book of the same person or place, so it stays open where it was, at the tabs. */
function go(to: Shown, stay = false): void {
  aloud.stop();
  now = to;
  now.whole ||= full();
  menu = null;
  all &&= stay;
  unfolded = false;
  just = null;
  clear();
  draw();
  if (full()) scrollTo(0, to.y);
  root.querySelector<HTMLElement>(stay ? '.tabs [aria-selected=true]' : 'h1,.qh button')?.focus({ preventScroll: true });
  telling();
  if (to.old) {
    delete to.old;
    void askAgain();
  }
}

/** `how`: "on" from here, so there's a way back; "same" place, another part of it; or "fresh", from a tab. */
async function turn(to: Turn, how: 'on' | 'same' | 'fresh', whole = false): Promise<void> {
  if (busy || !now) return;
  busy = true;
  document.body.classList.add('turning');
  try {
    const r = await request('tools/call', { name: 'turn_page', arguments: { ...to } });
    const next = r.structuredContent as ShownPage | undefined;
    if (r.isError || !next?.page) throw new Error();
    if (now.page.kind === 'bible') reading = now;
    now.y = scrollY;
    if (how === 'on') back.push(now);
    if (how === 'fresh') back = [];
    says = '';
    if (how !== 'same') tab = null;
    // another book of the same place is still on the same map
    const map = mapIn(r);
    const view = how === 'same' ? now.view : null;
    const stay = how === 'same' && next.page.kind === 'named';
    // `whole` for a chapter somebody asked for by a verse of it
    go({ page: next.page, url: next.app_url, whole: whole || full() || !asked(next.page).length, y: stay ? now.y : 0, on: opensWith(next.page), edit: next.can_edit ?? null, opened: new Set(), practice: begins(next.page), ...pictured(next.page, { map, family: familyIn(r) }), ...(map && view && map.levels[view.level] ? { view } : {}), ...(how === 'same' && now.kin ? { kin: now.kin } : {}) }, stay);
    toAsked();
  } catch {
    tell('That page didn’t open. Try again.');
  } finally {
    busy = false;
    document.body.classList.remove('turning');
  }
}

/** Says something out loud for a screen reader, and on the panel when it's up. */
function tell(what: string): void {
  heard.textContent = what;
  if (!panel) {
    const p = document.createElement('p');
    p.className = 'toast';
    p.textContent = what;
    document.body.append(p);
    setTimeout(() => p.remove(), 2600);
    return;
  }
  const mine = panel;
  mine.said = what;
  drawDock();
  setTimeout(() => {
    mine.said = '';
    if (panel === mine) drawDock();
  }, what === IN_APP ? 3200 : 1800);
}

// ------------------------------------------------------------------ the verses

/** The passages on a card, each in its place. A note among them has none. */
const passagesOn = (page: AppPage | undefined): Array<CardPassage | undefined> => (page?.kind === 'card' ? page.passages : page?.kind === 'change' ? page.change.passages : page?.kind === 'kept' ? page.things.map((t) => (t.of === 'highlight' ? t.passage : undefined)) : []);
/** The chapter on the page, or the part of one that's quoted on a card. */
function chapterAt(where: string): PageChapter | null {
  if (now?.page.kind === 'bible') return now.page;
  const [i, j] = where.split('.').map(Number) as [number, number];
  return passagesOn(now?.page)[i]?.chapters[j] ?? null;
}
/** The one the picked verses are in. */
const chapterHere = () => chapterAt(spotAt);
function spot(): (PageChapter & { translation: string }) | null {
  const chapter = chapterHere();
  const translation = now?.page.kind === 'bible' ? now.page.translation : passagesOn(now?.page)[Number(spotAt.split('.')[0])]?.translation;
  return chapter && translation ? { ...chapter, translation } : null;
}
/** The color each picked verse has. */
/** The color of each picked verse, and what the first one's is called and looks like. */
function colorsOn(page: PageChapter): Pick<Panel, 'on' | 'worn'> {
  const marks = picked.map((v) => page.highlights.filter((h) => h.start <= page.book * 1e6 + page.chapter * 1e3 + v && h.end >= page.book * 1e6 + page.chapter * 1e3 + v).at(-1));
  const [first] = marks;
  return { on: marks.map((m) => m?.color ?? null), worn: first && { key: first.color, label: first.meaning, ...(first.hue ? { hue: first.hue } : {}) } };
}

function pick(verse: number, at: string): void {
  if (at !== spotAt) picked = [];
  spotAt = at;
  const page = spot();
  if (!page) return;
  picked = picked.includes(verse) ? picked.filter((v) => v !== verse) : [...picked, verse].sort((a, b) => a - b);
  mark();
  if (picked.length) {
    const here = page.book * 1e6 + page.chapter * 1e3;
    panel = {
      name: pickedName(page.book, page.chapter, picked), at: panel?.at === 'write' ? 'write' : 'start', close: false, word: null, said: '', saving: false, save: canSave && !!host.can.serverTools,
      colors: host.can.serverTools ? (now?.edit?.colors ?? []) : [], ...colorsOn(page),
      notes: page.notes.filter((n) => picked.some((v) => n.start <= here + v && n.end >= here + v)),
    };
  } else panel = null;
  drawDock();
  telling();
}

function show(at: 'start' | 'colors' | 'write'): void {
  if (!panel) return;
  panel.at = at;
  panel.said = '';
  drawDock();
  (at === 'write' ? dock.querySelector('textarea') : dock.querySelector<HTMLElement>('button'))?.focus({ preventScroll: !full() });
}

const keyOf = (ref: string, translation: string) => `${ref.replaceAll('–', '-')} ${translation}`;
/** A verse up close. Once it's here it's kept, so opening it again is at once. */
async function upClose(ref: string, translation: string): Promise<VersePage> {
  const have = close.get(keyOf(ref, translation));
  if (have) return have;
  const r = await request('tools/call', { name: 'turn_page', arguments: { page: 'verse', ref: ref.replaceAll('–', '-'), translation } });
  const got = (r.structuredContent as ShownPage | undefined)?.page;
  if (r.isError || got?.kind !== 'verse') throw new Error();
  close.set(keyOf(ref, translation), got);
  return got;
}

/** The passage on a card that its tools are open under. */
const quoted = ({ page, on }: Shown) => (page.kind === 'card' ? (page.passages[on.at] ?? null) : null);
/** Where this opens in the app, with the same thing open over it. */
function address(at: Shown): string {
  const { tool, close, word } = at.on;
  const link = quoted(at)?.url ?? at.url!;
  if (!tool) return link;
  return lookLink(link, LOOK_OF[tool], tool === 'words' && word && close && close !== 'wait' ? close.words[word.at]?.strongs : undefined);
}

/** On a card of several passages, brings the tools to one of them, or puts them away. */
function choosePassage(i: number): void {
  const { page, on } = now!;
  if (page.kind !== 'card') return;
  Object.assign(on, { at: on.at === i ? -1 : i, tool: null, word: null, close: i === 0 && page.close ? page.close : false } satisfies Opened);
  all = false;
  clear();
  draw(true);
}
/** Opens one of the tools under a passage on a card, or puts it away again. */
function lookUnder(which: Tool): void {
  const mine = now!;
  const { on } = mine;
  const passage = quoted(mine);
  if (!passage) return;
  clear();
  all = false;
  on.word = null;
  if (on.tool === which && on.close) {
    on.tool = null;
    return draw(true);
  }
  on.tool = which;
  if (!on.close) {
    const { at } = on;
    on.close = close.get(keyOf(passage.ref, passage.translation)) ?? 'wait';
    if (on.close === 'wait')
      void upClose(passage.ref, passage.translation)
        .catch(() => false as const)
        .then((got) => {
          if (on.at !== at) return;
          on.close = got;
          if (now === mine) draw(true, true);
        });
  }
  draw(true, true);
  telling();
}

const notesAt = (at: string) => {
  const [where, verse] = at.split('/') as [string, string];
  const chapter = chapterAt(where);
  return (chapter && noted(chapter).get(Number(verse))) || [];
};
/** Opens the notes on a verse right under it, or puts them away. */
function openNotes(at: string): void {
  clear();
  if (now!.opened.delete(at)) draw(true);
  else {
    now!.opened.add(at);
    fetchNotes(at);
  }
  telling();
}
/** Draws the open notes, and goes to get what isn't here yet. */
function fetchNotes(at: string): void {
  const mine = now!;
  const again = () => {
    if (now !== mine || !mine.opened.has(at)) return;
    draw(true, true);
    showNotes(at);
  };
  const missing = notesAt(at).filter((n) => !written.get(n.id));
  for (const { id } of missing) written.set(id, 'wait');
  again();
  if (!missing.length) return;
  void Promise.all(
    missing.map(async ({ id }) => {
      const r = await request('tools/call', { name: 'turn_page', arguments: { page: 'note', id } }).catch(() => null);
      const got = (r?.structuredContent as ShownPage | undefined)?.page;
      written.set(id, !r?.isError && got?.kind === 'note' ? got.note : null);
    }),
  ).then(again);
}
/** On the whole screen, what opened under the edge comes up, as far as the verse it's under can stay too. */
function showNotes(at: string): void {
  if (!full()) return;
  const mark = root.querySelector<HTMLElement>(`.nt[data-do="${CSS.escape(`note:${at}`)}"]`);
  const box = root.querySelector<HTMLElement>(`.fold[data-do="${CSS.escape(`note:${at}`)}"]`)?.parentElement;
  if (!mark || !box) return;
  const over = box.getBoundingClientRect().bottom - (dock.getBoundingClientRect().top - 16);
  const most = mark.getBoundingClientRect().top - (root.querySelector('.top')?.getBoundingClientRect().bottom ?? 0) - 48;
  const by = Math.min(over, most);
  if (by > 0) scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/** Opens one of the tools, in the panel or on the page of a verse. */
function up(which: Tool): void {
  if (!panel) {
    if (now?.page.kind !== 'verse') return;
    now.on.tool = which;
    return draw(true, true);
  }
  const page = spot()!;
  const mine = panel;
  mine.at = which;
  mine.said = '';
  mine.word = null;
  // the first verses that stand together, as many as can be looked at up close
  const first = picked[0]!;
  let last = first;
  while (picked.includes(last + 1) && last + 1 < first + CLOSE) last++;
  const ref = pickedName(page.book, page.chapter, Array.from({ length: last - first + 1 }, (_, i) => first + i));
  const have = close.get(keyOf(ref, page.translation));
  mine.close = have ?? 'wait';
  drawDock();
  dock.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  if (have) return;
  upClose(ref, page.translation)
    .then((got) => (mine.close = got))
    .catch(() => (mine.close = false))
    .finally(() => panel === mine && drawDock());
}

/** Opens a Greek or Hebrew word, and goes to see where else it's used. */
function hold(at: number): void {
  const place = panel;
  const holder = panel ?? now!.on;
  const page = holder.close;
  if (!page || page === 'wait') return;
  const next: OpenWord | null = holder.word?.at === at ? null : { at, facts: null };
  holder.word = next;
  const mine = now;
  const again = () => holder.word === next && (place ? panel === place && drawDock() : now === mine && draw(true));
  const strongs = page.words[at]?.strongs;
  if (next && strongs && host.can.serverTools) {
    next.facts = facts.get(strongs) ?? 'wait';
    if (next.facts === 'wait') {
      request('tools/call', { name: 'turn_page', arguments: { page: 'word', strongs } })
        .then((r) => {
          const got = (r.structuredContent as ShownPage | undefined)?.page;
          next.facts = got?.kind === 'word' ? got.word : null;
          if (got?.kind === 'word') facts.set(strongs, got.word);
        })
        .catch(() => (next.facts = null))
        .finally(again);
    }
  }
  again();
  if (next) (place ? dock : root).querySelector('.held')?.scrollIntoView({ block: 'nearest' });
}

function ask(): void {
  const page = spot();
  if (!panel || !page) return;
  say(`Let’s talk about ${panel.name} (${page.translation}).`)
    .then(() => tell('Sent'))
    .catch(() => tell('That didn’t send. Ask in the chat.'));
}

async function copy(): Promise<void> {
  const page = spot();
  if (!panel || !page) return;
  const text = `“${picked.map((v) => `${picked.length > 1 ? `${v} ` : ''}${wordsOf(page.parts, new Set([v]))}`).join(' ')}”\n— ${panel.name} (${page.translation})`;
  let done = await navigator.clipboard?.writeText(text).then(() => true, () => false);
  if (!done) {
    // chats often keep the clipboard from a page inside them, but not this older way
    const field = document.createElement('textarea');
    field.value = text;
    field.className = 'sr';
    document.body.append(field);
    field.select();
    done = document.execCommand('copy');
    field.remove();
  }
  tell(done ? 'Copied with reference' : 'This chat won’t let me copy');
}

async function save(): Promise<void> {
  const page = spot();
  const mine = panel;
  const text = dock.querySelector('textarea')?.value.trim();
  if (!page || !mine || mine.saving || !text) return;
  const here = page.book * 1e6 + page.chapter * 1e3;
  const at = { start: here + picked[0]!, end: here + picked.at(-1)! };
  mine.saving = true;
  drawDock();
  const r = await byHand('save_note', { text, refs: pickedRefs(mine.name) }).catch(() => ({ isError: true }) as Json);
  const out = r.structuredContent as { status?: string; id?: string; error?: string; page?: AppPage } | undefined;
  mine.saving = false;
  if (r.isError || !out?.id) return tell(out?.error ?? 'That didn’t save. Try again.');
  // they may have gone to another verse by now, or typed on
  const field = dock.querySelector('textarea');
  if ((field?.value ?? draft).trim() === text) {
    draft = '';
    if (field) field.value = '';
    if (panel?.at === 'write') panel.at = 'start';
  }
  if (out.status === 'saved') {
    const title = text.split('\n')[0]!.slice(0, 60);
    page.notes.push({ id: out.id, title, ...at, by: out.page?.kind === 'note' ? out.page.note.by : who || null });
    mine.notes = [{ id: out.id, title }, ...mine.notes];
    draw(true);
    // one that joins others that are open comes up with them
    for (const at of now?.opened ?? []) if (notesAt(at).some((n) => n.id === out.id)) fetchNotes(at);
  }
  tell(out.status === 'saved' ? 'Saved in your journal' : 'Waiting for your OK in the app');
}

// ----------------------------------------------------------- changing something

type Change = { status?: string; change_id?: string };
/** Calls one of the agent's tools that change something. Null when it didn't work. */
const change = (name: string, args: Json): Promise<Change | null> =>
  byHand(name, args).then((r) => (r.isError ? null : ((r.structuredContent as Change | undefined) ?? null)), () => null);
/** What's picked, the way a tool takes it: "John 15:2", "John 15:4-5". */
function pickedRefs(name: string): string[] {
  const at = name.indexOf(':');
  return name.slice(at + 1).split(', ').map((v) => `${name.slice(0, at)}:${v.replace('–', '-')}`);
}

let painting = 0;
/** Colors the picked verses. The color they all have already comes off. It shows at once, and goes back if it couldn't be. */
async function color(key: HighlightKey | 'none'): Promise<void> {
  const page = chapterHere();
  const mine = panel;
  if (!page || !mine) return;
  const was = page.highlights;
  const kind = mine.colors.find((c) => c.key === key);
  const next = key === 'none' || mine.on.every((c) => c === key) ? null : { color: key, meaning: kind?.label ?? '', hue: kind?.hue };
  // picked from all of them, it goes back to where it shows which one they have
  if (mine.at === 'colors') mine.at = 'start';
  const here = page.book * 1e6 + page.chapter * 1e3;
  const run = ++painting;
  const wear = (marks: typeof was) => {
    page.highlights = marks;
    if (panel === mine) Object.assign(mine, colorsOn(page));
    draw(true);
  };
  wear(recolor(was, picked.map((v) => here + v), next));
  const out = await change('highlight', { highlights: pickedRefs(mine.name).map((ref) => ({ ref, color: next?.color ?? 'none' })) });
  if (out?.status === 'saved' || out?.status === 'unchanged') {
    heard.textContent = next ? `Highlighted ${next.meaning}` : 'Highlight removed';
    return;
  }
  // another color was picked since, and that one says how it went
  if (run !== painting) return;
  wear(was);
  tell(out?.status === 'pending_approval' ? IN_APP : 'That didn’t change. Try again.');
}

/** Asks again how the change or the plan on the page stands by now, and draws it. False when it didn't. `only` is one of several plans, and the others stay where they are. */
async function askAgain(only?: string): Promise<boolean> {
  const mine = now;
  const page = mine?.page;
  if (!mine || !host.can.serverTools || (page?.kind !== 'change' && page?.kind !== 'plan' && page?.kind !== 'plans' && page?.kind !== 'today') || just?.wait) return false;
  const id = page.kind === 'change' ? page.change.id : page.kind === 'plan' ? page.plan.id : page.kind === 'plans' ? undefined : (only ?? (page.one ? page.plans[0]?.id : undefined));
  const r = await request('tools/call', { name: 'turn_page', arguments: { page: page.kind, ...(id ? { id } : {}) } }).catch(() => null);
  const next = r?.structuredContent as ShownPage | undefined;
  if (!r || r.isError || !next?.page || now !== mine) return false;
  if (page.kind === 'today' && next.page.kind === 'today') {
    const { plans } = next.page;
    if (only) next.page.plans = page.plans.map((p) => plans.find((n) => n.id === p.id) ?? p);
    // what's playing goes by its place on the page, and there may be something else there now
    const on = aloud.now();
    if (on && !playsOn(page, next.page, mine.whole, on.which)) aloud.stop();
  }
  if (page.kind === 'today' && only && next.page.kind === 'today') page.plans = next.page.plans;
  else if (next.page.kind === page.kind) Object.assign(mine, { page: next.page, url: next.app_url, edit: next.can_edit ?? null });
  else if (page.kind === 'change') {
    const { change } = page;
    const never = change.state === 'waiting';
    // turned down, so nothing got its color, or let go after 30 days
    just = { says: never ? 'Not done' : change.undo ? 'Too late to undo' : '' };
    const passages = never ? change.passages.map((p) => ({ ...p, chapters: p.chapters.map((c) => ({ ...c, highlights: [] })) })) : change.passages;
    mine.page = { kind: 'change', change: { ...change, passages, state: never ? 'over' : change.state, undo: false } };
    if (never) mine.url = passages[0]?.url ?? null;
  } else return false;
  draw(true, true);
  return true;
}
let askedAgain = 0;
function waitForYes(): void {
  setTimeout(() => {
    if (now?.page.kind !== 'change' || now.page.change.state !== 'waiting' || ++askedAgain > ASK_MOST) return;
    if (!document.hidden) void askAgain();
    waitForYes();
  }, ASK_EVERY);
}

/** Takes back the change on the page, or the one just made from it. */
async function undo(): Promise<void> {
  const mine = now;
  const id = mine?.page.kind === 'change' ? mine.page.change.id : just?.id;
  const plan = just?.plan;
  if (!mine || !id || just?.wait) return;
  just = { says: '', wait: true };
  draw(true);
  const out = await change('undo_change', { change_id: id });
  if (now !== mine) return;
  just = out?.status === 'pending_approval' ? { says: IN_APP } : null;
  if (!out) tell('That didn’t work. Try again.');
  if (out && !just) {
    outdate();
    if (mine.page.kind === 'bible') delete mine.page.foot?.read;
    // it's all drawn at once, so nothing stands there for a moment that isn't so any more
    if (await askAgain(plan)) return;
  }
  if (now === mine) draw(true);
}
/** Marks everything before this day read, in the plan on the page, one of those on it, or the one whose reading ends there. */
async function markDay(day: number, plan: string): Promise<void> {
  const mine = now;
  if (!mine || just?.wait) return;
  just = { says: '', wait: true, plan };
  draw(true);
  const out = await change('update_plan', { id: plan, day });
  if (out?.status === 'saved' || out?.status === 'unchanged') outdate();
  if (now !== mine) return;
  just = out?.status === 'pending_approval' ? { says: IN_APP, plan } : out?.status === 'saved' ? { says: `Day ${day - 1} is read.`, plan, ...(out.change_id ? { id: out.change_id } : {}) } : null;
  if (!out) tell('That didn’t work. Try again.');
  const done = !!out && out.status !== 'pending_approval';
  if (done && mine.page.kind === 'bible' && mine.page.foot) mine.page.foot.read = true;
  telling();
  if (!(done && (await askAgain(plan))) && now === mine) draw(true);
}
/** The pages there are to go back to have a plan the way it was. */
function outdate(): void {
  for (const page of [...back, ...(reading ? [reading] : [])]) if (page !== now && (page.page.kind === 'today' || page.page.kind === 'plan' || page.page.kind === 'plans')) page.old = true;
}

// ------------------------------------------------------------------- practice

/** A tap on a quiz, or on a verse they're learning. */
function practise(what: string, which = ''): void {
  const { page, practice: s } = now!;
  if (page.kind === 'quiz' && s && isQuiz(s)) now!.practice = what === 'pick' ? pickAnswer(page, s, Number(which)) : what === 'compare' ? compare(s) : what === 'next' ? goOn(s) : what === 'retake' ? again(page, s, which) : s;
  else if (page.kind === 'learn' && s && !isQuiz(s)) now!.practice = what === 'step' ? step(s, Number(which)) : what === 'peek' ? peek(s, Number(which)) : what === 'others' ? others(s) : what === 'show' ? showAll(s) : s;
  draw(true);
  // the answer is read out, and what comes after it is the next thing a keyboard gets to
  if (what === 'pick' || what === 'compare') root.querySelector<HTMLElement>('.why-so')?.focus({ preventScroll: true });
  if (what === 'next' || what === 'retake') root.querySelector<HTMLElement>('.qq,.did')?.focus({ preventScroll: true });
  telling();
}
/** Keeps what they wrote in a quiz as a note of theirs. */
async function keepAnswers(): Promise<void> {
  const mine = now!;
  const { page: quiz, practice: s } = mine;
  if (quiz.kind !== 'quiz' || !s || !isQuiz(s) || s.kept) return;
  const note = quizNote(quiz, s);
  if (!note) return;
  const set = (kept: Quizzing['kept']) => {
    if (quiz.kind === 'quiz' && mine.practice && isQuiz(mine.practice)) mine.practice = keptAs(quiz, mine.practice, note, kept);
    if (now === mine) draw(true);
  };
  set('wait');
  const r = await byHand('save_note', note).catch(() => ({ isError: true }) as Json);
  const out = r.structuredContent as { status?: string; id?: string } | undefined;
  const ok = !r.isError && !!out?.id;
  set(ok ? (out.status === 'saved' ? 'saved' : 'asked') : undefined);
  if (!ok) tell('That didn’t save. Try again.');
}
/** Hands it to the agent in the person's own words: how the quiz went, or the verse they'd like on their home screen. */
function handOver(): void {
  const { page, practice: s } = now!;
  const words = page.kind === 'quiz' && s && isQuiz(s) ? quizSaid(page, s) : page.kind === 'learn' ? homeSaid(page) : '';
  if (!words) return;
  say(words)
    .then(() => tell('Sent'))
    .catch(() => tell('That didn’t send. Ask in the chat.'));
}

// ---------------------------------------------------------- telling the agent

let soon = 0;
/** Keeps the agent up with what's on the page, so "this verse" means the one you picked. It hears it with your next message. */
function telling(): void {
  if (!host.can.updateModelContext) return;
  clearTimeout(soon);
  soon = window.setTimeout(() => {
    if (!now) return;
    void request('ui/update-model-context', { content: [{ type: 'text', text: onScreen(now.page) }] }).catch(() => undefined);
  }, 500);
}
function selected(): string {
  const page = spot();
  return page && picked.length ? ` They selected ${pickedName(page.book, page.chapter, picked)}: “${wordsOf(page.parts, new Set(picked)).slice(0, 1200)}”` : '';
}
/** The notes that are open in the text, for "this note". */
function notesRead(): string {
  const open = [...(now?.opened ?? [])].flatMap(notesAt);
  return open.length ? ` They opened ${open.map((n) => `the note “${n.title}” (id ${n.id})`).join(' and ')} in the text.` : '';
}
/** A day they've just said they've read, so it isn't marked for them again. */
const marked = (): string => (just?.id && just.plan ? ` They marked it read here: ${just.says}` : '');
function onScreen(page: AppPage): string {
  const see = (what: string) => `On the Bible CLI page in this chat, the user is looking at ${what}.`;
  switch (page.kind) {
    case 'bible': {
      const name = pickedName(page.book, page.chapter, picked.length ? picked : [versesIn(page.parts).find(Boolean) ?? 1]);
      const at = now?.whole ? name.slice(0, name.indexOf(':')) : pickedSpan(page);
      return `${see(`${at} (${page.translation})`)}${notesRead()}${selected()}${marked()}`;
    }
    case 'card': {
      const { on } = now!;
      const near = quoted(now!) ?? page.passages[0]!;
      return `${see(`a card of ${page.passages.map((p) => p.ref).join('; ')} (${near.translation})`)}${on.tool ? ` They opened ${LOOK_OF[on.tool].replace('_', '-')} on ${near.ref}.` : ''}${notesRead()}${selected()}`;
    }
    case 'verse':
      return see(`${page.ref} up close`);
    case 'word':
      return see(`the word ${page.word.lemma} (${page.word.strongs})`);
    case 'everywhere':
      return see(`everywhere the ${page.translation} says “${page.words}”${page.uses ? `, at ${byBookNum.get(page.uses.book)?.name}` : ', which is nowhere'}`);
    case 'named':
      return `${see(`a card about ${page.name}${page.line ? ` (${page.line})` : ''}`)}${page.facts.what === 'place' && now?.view ? ` Its map shows ${now.view.when === 'then' ? 'the names of its own day' : 'today’s towns and borders'}.` : ''}`;
    case 'time':
      return `${see(`the timeline of ${page.of}`)}${now?.time && page.years.chart !== 'exodus' ? ` The line on it is at ${yearAloud(page.years.chart, now.time.year)}.` : ''}`;
    case 'journey': {
      const at = stopOn(page, look());
      return `${see(`the way of ${page.name} on a map`)} They’re at stop ${at + 1} of ${page.stops.length}, ${page.stops[at]!.name} (${page.stops[at]!.ref}).`;
    }
    case 'find':
      return see(`a card about ${page.name}, with its photo`);
    case 'echoes': {
      const { from, h } = heardOn(page)[now?.lit ?? page.lit]!;
      return `${see(`where else ${page.ref} is heard`)} The one that’s lit is ${from.ref} with ${h.ref}.`;
    }
    case 'note':
      return see(`a note${page.note.title ? `, “${page.note.title}”` : ''} (id ${page.note.id})`);
    case 'report':
      return see(`the report “${page.report.title}” (id ${page.id})`);
    case 'question':
      return see(`the question “${page.question.text}” (id ${page.question.id})`);
    case 'change':
      return `${see(`what changed: “${page.change.title}” (change_id ${page.change.id}, ${{ done: 'done', waiting: 'waiting for their OK in the app', undone: 'undone', over: 'changed again since' }[page.change.state]})`)}${selected()}`;
    case 'beside':
      return see(`${page.title ? `“${page.title}”: ` : ''}${page.passages.map((p) => p.ref).join(', ')} side by side (${page.translation})`);
    case 'kept':
      return `${see(`a card of what they kept: ${page.things.map((t) => (t.of === 'note' ? `the note${t.title ? ` “${t.title}”` : ''} (id ${t.id})` : `their highlight on ${t.passage.ref}`)).join('; ')}`)}${selected()}`;
    case 'quiz':
    case 'learn': {
      const s = now?.practice;
      return page.kind === 'quiz' ? (s && isQuiz(s) ? quizTold(page, s) : '') : s && !isQuiz(s) ? learnTold(page, s) : '';
    }
    case 'plan':
      return `${see(`the reading plan “${page.plan.name}” (id ${page.plan.id})`)}${marked()}`;
    case 'today':
      return `${see(page.plans.length ? `what’s next in their reading plans: ${page.plans.map((p) => `“${p.name}” (id ${p.id}), ${p.day ? `day ${p.day}, ${p.reads.map((r) => r.ref).join(', ')}` : 'finished'}`).join('; ')}` : 'a card that says there’s no plan to read')}${marked()}`;
    case 'closed':
    case 'missing':
      return see('a page that has nothing on it');
    default:
      return see(`their ${page.kind}`);
  }
}
