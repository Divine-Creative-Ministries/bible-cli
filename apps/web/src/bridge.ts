/**
 * The window's way to the worker behind it. The pages ask window.bible the same
 * things here as in the desktop app. What only a page can do, such as opening
 * another one, is answered here.
 */
import type { Heard } from '@bible-cli/asks';
import type { Answer } from './behind/lead.ts';
import type { FromWindow, FromWorker } from './behind/talk.ts';

const worker = new Worker(new URL('./behind/worker.ts', import.meta.url), { type: 'module', name: 'bible-cli' });
const send = (m: FromWindow): void => worker.postMessage(m);
const waiting = new Map<number, (a: Answer) => void>();
const hears = new Set<(n: Heard) => void>();
let n = 0;
/** the empty page that was opened for Apple's or Google's */
let page: Window | null = null;

worker.onmessage = (e: MessageEvent) => {
  const m = e.data as FromWorker;
  if (m.is === 'news') return hears.forEach((f) => f(m.news));
  if (m.is === 'page') {
    if (page && /^https?:\/\//.test(m.url)) page.location.href = m.url;
    page = null;
    return;
  }
  waiting.get(m.n)?.(m.answer);
  waiting.delete(m.n);
};
worker.onerror = (e) => {
  console.error(e.message);
  const no = { no: 'Something went wrong. Reload the page, and try again.', code: null };
  waiting.forEach((done) => done(no));
  waiting.clear();
};
const ask = (name: string, args: unknown[]): Promise<Answer> =>
  new Promise((done) => {
    waiting.set(++n, done);
    send({ is: 'ask', n, name, args });
  });

/** The first thing you save. From then on the browser is asked not to clear it to make room. */
const SAVES = new Set(['highlight', 'saveNote', 'ask', 'startReady', 'makePlan', 'saveFromNow']);
let asked = false;
function stay(): void {
  if (asked) return;
  asked = true;
  void navigator.storage?.persisted?.().then((already) => already || navigator.storage.persist()).catch(() => undefined);
}

/** What the page answers itself. Null for everything else. */
function here(name: string, args: unknown[]): Promise<Answer> | null {
  if (name === 'version') return Promise.resolve({ ok: __VERSION__ });
  if (name === 'cameBy') return Promise.resolve({ ok: null });
  if (name === 'open') {
    if (/^https:\/\//.test(String(args[0]))) window.open(String(args[0]), '_blank', 'noopener');
    return Promise.resolve({ ok: undefined });
  }
  if (name === 'logInWith') {
    // a browser only lets a click open a page, and by the time its address is known the click is long over
    page?.close();
    page = window.open('about:blank', 'bible-cli-login', 'popup,width=520,height=720');
    if (!page) return Promise.resolve({ no: 'Your browser stopped that page from opening. Allow pop-ups for this site, or use your email.', code: null });
    page.document.title = 'Bible CLI';
    const mine = page;
    return ask(name, args).then((a) => (page === mine && ((page = null), mine.close()), a));
  }
  return null;
}

window.bible = {
  ask: (name, args) => {
    if (SAVES.has(name)) stay();
    return here(name, args) ?? ask(name, args);
  },
  news: (f) => {
    hears.add(f);
    return () => void hears.delete(f);
  },
};

const look = () => send({ is: 'look', shown: document.visibilityState === 'visible' });
document.addEventListener('visibilitychange', look);
window.addEventListener('pagehide', () => send({ is: 'look', shown: false }));
window.addEventListener('pageshow', look);
look();
