/**
 * What's behind the window: the Bible, your study and your account, in a worker
 * so that nothing it does holds up the page. The Bible is answered by each tab's
 * own (bible.ts), and your study by whichever tab has it open (lead.ts).
 */
import { Account, GatewayError, trouble } from '@bible-cli/account/browser';
import { makeAsks, type Heard } from '@bible-cli/asks';
import { TRANSLATIONS } from '@bible-cli/scripture/packs';
import { setHost, userDb } from '@bible-cli/study';
import { allSources, isBible, openBible } from './bible.ts';
import { browserName } from './browser.ts';
import type { Desk } from './desk.ts';
import { Lead, type Answer } from './lead.ts';
import { onTheirPage } from './login.ts';
import { accountKept, canKeep, closeStudy, openStudy, studyDb } from './study.ts';
import { PAGE_CHANNEL, type FromWindow, type FromWorker } from './talk.ts';

const post = (m: FromWorker): void => self.postMessage(m);
const tell = (news: Heard): void => post({ is: 'news', news });

// ------------------------------------------------------------------ the Bible

const bible = openBible(
  (id, done) => tell({ kind: 'pack', id, done }),
  () => tell({ kind: 'changed', topics: 'any' }),
);

// ---------------------------------------------------------------- your study

setHost({
  open: async () => studyDb,
  randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)),
  changed: (topic) => lead.news({ kind: 'changed', topics: [topic] }),
});
const account = new Account('desktop', {
  file: accountKept,
  url: import.meta.env.VITE_GATEWAY_URL ?? 'https://my.biblecli.org',
  label: () => browserName(navigator.userAgent),
  here: 'browser',
});
/** the tab with the login on it opens the page: only a click can */
const pages = new BroadcastChannel(PAGE_CHANNEL);
pages.onmessage = (e: MessageEvent) => post({ is: 'page', url: String(e.data) });

const { asks, news, begin, end, busy } = makeAsks({
  account,
  here: 'browser',
  getPack: async (id, done) => (done(0), bible.get(id)),
  logInWith: (way, stop) => onTheirPage(account, way, (url) => (post({ is: 'page', url }), pages.postMessage(url)), stop),
  seen: () => shown,
  worthSaving,
});
news((n) => lead.news(n));

/** Something of yours is here, other than which page is open. Most people who look in never leave any, and don't need an account made for them. */
async function worthSaving(): Promise<boolean> {
  const any = ['highlights', 'notes', 'questions', 'plans', 'research'].map((t) => `EXISTS (SELECT 1 FROM ${t})`).join(' OR ');
  return (await (await userDb()).getFirstAsync<{ any: number }>(`SELECT ${any} AS any`))?.any === 1;
}
const mine: Omit<Desk, 'version' | 'cameBy' | 'open'> = {
  ...asks,
  sources: async () => allSources,
  // every one of them can be opened: it's fetched when it is
  packs: async () => [...TRANSLATIONS],
  answerOpening: (id, how) => account.answerOpening(id, how),
  keeping: async () => ({ onlyForNow: !(await canKeep()), packs: bible.here() }),
};

async function run(name: string, args: unknown[]): Promise<Answer> {
  try {
    if (!Object.hasOwn(mine, name)) throw new Error(`There’s nothing called ${name} to ask for.`);
    return { ok: await (mine[name as keyof typeof mine] as (...a: unknown[]) => unknown)(...args) };
  } catch (e) {
    console.error(name, e);
    return { no: trouble(e), code: e instanceof GatewayError ? e.code : null };
  }
}

const lead: Lead = new Lead(
  {
    open: async () => {
      await openStudy();
      begin();
    },
    close: async () => {
      // what was changed here goes out first, if there's a connection
      if (!(await end()) && account.signedIn) await account.step(AbortSignal.timeout(2500)).catch(() => undefined);
      await closeStudy();
    },
    run,
    busy,
  },
  tell,
);

let shown = true;
self.onmessage = async (e: MessageEvent) => {
  const m = e.data as FromWindow;
  if (m.is === 'look') {
    shown = m.shown;
    return lead.look(shown);
  }
  const { n, name, args } = m;
  if (isBible(name) || name === 'keeping') {
    const answer = await bible.ahead(name).then(
      () => run(name, args),
      (no: unknown): Answer => ({ no: trouble(no), code: null }),
    );
    return post({ is: 'answer', n, answer });
  }
  post({ is: 'answer', n, answer: await lead.ask(name, args) });
};
