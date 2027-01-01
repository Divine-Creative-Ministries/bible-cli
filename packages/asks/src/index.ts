/**
 * What a window can ask for: the Bible, your study and your account, by name.
 * The desktop app answers in its background process (apps/desktop/main/desk.ts)
 * and the web app in a worker of its own (apps/web/src/behind), and the pages in
 * front of them are the same ones.
 */
import { dayNumberOf, readWidgetBlocks, type AgentPatch, type Anchor, type ConnectDecision, type Deletable, type HighlightKey, type ItemAction, type KindChange, type LinkRequest, type LoginStart, type NoteType, type OpenAnswer, type OpenAsk, type Plan, type QuestionStatus, type QuizQuestion, type ReadyPlanId, type SharedKind, type WidgetDesign } from '@bible-cli/api-schema';
import { arrived, emailCode, GatewayError, keepInStep, loginWays, Trial, trouble, withCode, type Account, type InStep, type Outcome } from '@bible-cli/account/browser';
import * as Bible from '@bible-cli/scripture';
import type { PackId, TranslationId } from '@bible-cli/scripture';
import { notesOn } from '@bible-cli/scripture/around';
import { echoesOf } from '@bible-cli/scripture/echoes';
import { find } from '@bible-cli/scripture/find';
import { helpsInstalled, theDictionary, theMeanings, theNotes } from '@bible-cli/scripture/helps';
import { credit, inShort } from '@bible-cli/senses';
import * as Study from '@bible-cli/study';
import { CONSENT_TEXT_VERSION, type Place, type Topic } from '@bible-cli/study';
import { chapterUnits, resolveScope } from '@divine-creative-ministries/bible-core';
import { encode } from 'uqr';
import { siteLink, type Link } from './links.ts';

export * from './links.ts';

/** What a menu can have the window do. */
export type Does = 'find' | 'passage' | 'talk' | 'back' | 'bible' | 'journal' | 'questions' | 'plans' | 'agents' | 'undo' | 'redo';

export type Heard =
  /** something changed: here, in a terminal, on another device, or by an agent */
  | { kind: 'changed'; topics: Array<Topic | 'links'> | 'any' }
  /** an agent saved something */
  | { kind: 'arrived'; words: string; what: Study.Arrival }
  /** signed in or out, in step or not */
  | { kind: 'account' }
  /** a Bible or a set of tools coming down. Null when it's here */
  | { kind: 'pack'; id: PackId; done: number | null }
  /** how asking to be let in by another device ended */
  | { kind: 'asked'; how: 'in' | 'denied' | 'expired' }
  /** a note was saved, and nobody has said anything yet about logging in */
  | { kind: 'offerLogin' }
  /** a biblecli:// link was opened */
  | { kind: 'link'; link: Link }
  /** an agent asks to have something open. Null when it doesn't any more */
  | { kind: 'opening'; ask: (Omit<OpenAsk, 'url'> & { link: Link }) | null }
  /** something was picked in a menu */
  | { kind: 'menu'; does: Does }
  /** a newer version of the app is coming, or here. `says`: for somebody who asked */
  | { kind: 'update'; says?: string };

/** What the app lends: where it runs decides these. */
export interface Lent {
  account: Account;
  /** what this is, to the person using it */
  here: 'computer' | 'browser';
  /** brings a Bible or a set of tools down. `done` hears how much of it is here, from 0 to 1 */
  getPack(id: PackId, done: (part: number) => void): Promise<void>;
  /** Apple or Google, on their own page. Null when you turned back */
  logInWith(way: 'apple' | 'google', stop: AbortSignal): Promise<Outcome | null>;
  /** there's a window someone could be looking at, so an agent may ask to have something open */
  seen(): boolean;
  /** signed in, or out: who the agents answer to has changed */
  moved?(): Promise<void>;
  /** There's something of yours to save. Where people only look in, an account isn't made for each of them. */
  worthSaving?(): Promise<boolean>;
}

/**
 * Saving to your account is on unless you've said not to, so it starts by
 * itself. `waiting`: it will, once Bible CLI can be reached. `settled`: it has,
 * or you said no, and from there the account knows. `untold`: this was here
 * before that was the default, so you hear about it before it starts.
 */
type Saving = 'waiting' | 'settled' | 'untold';
/** How a login went, or the question it came to. Null when you turned back. */
export type LoggedIn = { is: 'in'; made: boolean; locked: boolean } | { is: 'added'; name: string | null; /** the study was locked here, and this opened it */ opened: boolean } | { is: 'unknown'; name: string | null } | { is: 'elsewhere'; name: string | null; loses: Loses } | null;
/** What goes when this device moves to another account: the way in for an app that's connected, and the links you've shared. `last`: nobody else could open the one it leaves, so that's erased. */
export interface Loses {
  last: boolean;
  agents: boolean;
  links: boolean;
}

const problem = (says: string): never => {
  throw new Error(says);
};
const NOBODY = 'Nothing is showing that code. Codes last ten minutes, so check it or get a new one.';

/** In a while. On a computer that mustn't keep the program running; a browser's timer is only a number. */
function later(f: () => void, ms: number): void {
  const t: unknown = setTimeout(f, ms);
  (t as { unref?: () => void }).unref?.();
}
function every(f: () => void, ms: number): () => void {
  const t = setInterval(f, ms);
  (t as { unref?: () => void }).unref?.();
  return () => clearInterval(t);
}

export type Asks = ReturnType<typeof makeAsks>['asks'];

export function makeAsks(lent: Lent) {
  const { account, here } = lent;
  const hears = new Set<(n: Heard) => void>();
  const say = (n: Heard) => hears.forEach((f) => f(n));
  const noKey = `Your study is still locked on this ${here}. Open it first, under Your devices in Settings.`;

  // ---------------------------------------------------------- keeping in step

  let step: InStep | null = null;
  let stops: Array<() => void> = [];
  let reached = true;
  function stayInStep(): void {
    void step?.end();
    step = null;
    if (!account.signedIn) return;
    step = keepInStep(account, (a) => say({ kind: 'arrived', words: arrived(a), what: a }), (yes) => {
      if (yes !== reached) (reached = yes), say({ kind: 'account' });
      // the key is on its way from another device
      if (yes && account.locked && (account.keyCopy === 'send' || account.keyCopy === 'here')) void look().catch(() => undefined);
    }, { can: lent.seen, asked });
  }
  function asked(a: OpenAsk | null): void {
    const link = a && siteLink(a.url);
    say({ kind: 'opening', ask: a && link ? { id: a.id, agent: a.agent, name: a.name, go: a.go, link } : null });
  }

  /** Signed in, or out: who the agents answer to changes, and so does what's kept in step. */
  async function moved(): Promise<void> {
    stayInStep();
    await shared.moved().catch(() => undefined);
    say({ kind: 'account' });
    await lent.moved?.();
  }
  /** What the account says now. It may bring the key to a study that was locked here, and then the study comes down. */
  async function look(): Promise<void> {
    if (!account.signedIn) return;
    const locked = account.locked;
    await account.refresh();
    if (locked && !account.locked) await opened();
    else say({ kind: 'account' });
  }
  async function opened(): Promise<void> {
    await account.step().catch(() => undefined);
    await moved();
  }
  /** Something of yours changed here, so your other devices can be told. */
  const told = <A extends unknown[], R>(work: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => {
    const r = await work(...a);
    if (step) step.changed();
    // the first thing you write may be what saving was waiting for
    else if (lent.worthSaving) void keepStudy();
    return r;
  };

  /** Reading isn't written down while its history is paused, in Settings. */
  const paused = Study.historyPaused;

  let asking: AbortController | null = null;
  /** what makes the recovery code on the screen count */
  let keepCode: (() => Promise<void>) | null = null;
  /** An account made only to look up a code. It goes away again if nothing comes of it. */
  const trial = new Trial(account);
  /** Something came of it. `first` when this computer is on an account it wasn't on before. */
  async function settled(first: boolean): Promise<void> {
    await account.refresh().catch(() => undefined);
    if (first) await moved();
    else say({ kind: 'account' });
  }
  /** The device that was let in has still to pick up its key, so how many there are is asked again once it has. */
  function countAgain(): void {
    for (const s of [4, 15, 60]) later(() => void account.refresh().then(() => say({ kind: 'account' }), () => undefined), s * 1000);
  }

  // -------------------------------------------------- what you share by link

  /** Signed in only to look up a code doesn't count: that account may go again. */
  const onAccount = (): boolean => account.signedIn && !trial.on;
  const shared = Study.ownLinks({
    api: (method, path, body) => account.api(method, path, body),
    on: onAccount,
    ensure: async () => {
      if (!onAccount()) await settled(await trial.keeping(async () => undefined));
    },
    studyKey: () => account.studyKey,
    refuse: (says, code) => new GatewayError(says, 422, code),
    changed: () => say({ kind: 'changed', topics: ['links'] }),
  });
  /** What you delete isn't shared either, wherever you deleted it. One look for however much changed at once. */
  const CAN_BE_SHARED: readonly string[] = ['notes', 'research', 'plans', 'questions'];
  let looks = 0;
  function tendSoon(ms: number): void {
    const mine = ++looks;
    later(() => mine === looks && void shared.tend(), ms);
  }
  hears.add((n) => {
    if (n.kind === 'changed' && (n.topics === 'any' || n.topics.some((t) => CAN_BE_SHARED.includes(t)))) tendSoon(3000);
  });

  // ---------------------------------------------- saving your study, by default

  const settle = (now: Exclude<Saving, 'untold'>) => Study.kvSet('desktop:saving', now);
  async function saving(): Promise<Saving> {
    const said = await Study.kvGet<Saving>('desktop:saving');
    if (said) return said;
    // whoever is on an account, or was, has said already
    return account.signedIn || typeof (await Study.kvGet<boolean>('syncOn')) === 'boolean' ? 'settled' : 'untold';
  }
  let starting: Promise<void> | null = null;
  function keepStudy(): Promise<void> {
    starting ??= (async () => {
      // a code on the screen, or a login half done, is this computer joining another account: it doesn't need one of its own
      if (asking || login || (await saving()) !== 'waiting') return;
      // what somebody left here isn't put away, or saved for anybody else, only because that's the default
      if (await Study.leftStudy()) return;
      if (lent.worthSaving && !(await lent.worthSaving())) return;
      try {
        const first = await trial.keeping(() => account.turnOnSync(true));
        // switched off while it was starting
        if ((await saving()) !== 'waiting') await account.turnOffSync();
        await settle('settled');
        await settled(first);
      } catch (e) {
        // on an account whose other devices didn't hand over the key, or where saving was turned off: trying again won't change that
        if (e instanceof GatewayError && (e.code === 'other_key' || e.code === 'sync_off')) await settle('settled');
      }
    })().finally(() => (starting = null));
    return starting;
  }
  /** A code was put away. Soon, in case it's only making room for a new one. */
  const keepSoon = (): void => later(() => void keepStudy(), 3000);

  // ------------------------------------------------------------- logging in

  /** A login that's been started: what puts a stop to it, the code that was sent, and what a yes would go on to. */
  let login: { stop: AbortController; locked: boolean; sent?: LoginStart; yes?: () => Promise<Outcome> } | null = null;

  /** One at a time, and never while this computer is starting an account of its own. */
  async function beginLogin(): Promise<NonNullable<typeof login>> {
    login?.stop.abort(new Error('started again'));
    const mine = (login = { stop: new AbortController(), locked: account.locked });
    await starting;
    await trial.end();
    return mine;
  }
  function endLogin(): void {
    login?.stop.abort(new Error('put away'));
    login = null;
  }
  async function losing(): Promise<Loses> {
    const [agents] = await Promise.all([account.agents(), account.refresh(), shared.load()]);
    const last = account.onlyWayIn;
    // the ones this computer runs come along
    return { last, agents: agents.some((a) => a.id !== account.ownAgents), links: last && !!shared.listed()?.length };
  }
  async function came(o: Outcome | null): Promise<LoggedIn> {
    if (o && 'yes' in o) {
      if (login) login.yes = o.yes;
      return o.is === 'unknown' ? { is: o.is, name: o.name } : { is: o.is, name: o.name, loses: await losing() };
    }
    const unlocked = !!login?.locked && !account.locked;
    login = null;
    if (!o) return keepSoon(), null;
    await Study.kvSet('desktop:loginOffered', true);
    if (o.is === 'added') {
      if (unlocked) await opened();
      else say({ kind: 'account' });
      return { is: 'added', name: o.login.name, opened: unlocked };
    }
    // what agents saved before today comes with the rest of the study, and isn't news
    await account.step().catch(() => undefined);
    // nobody said no, so it's only that Bible CLI couldn't be reached just now
    await settle(account.locked || (await account.syncOn()) || (await account.saidNo()) ? 'settled' : 'waiting');
    await moved();
    return { is: 'in', made: o.made, locked: account.locked };
  }
  /** It asks once, ever, and never of someone who already has a login. Offline, or with nothing to offer yet, it waits for another note. */
  async function offerLogin(): Promise<void> {
    if (await Study.kvGet<boolean>('desktop:loginOffered')) return;
    if (!account.status?.logins && !(await loginWays(account)).length) return;
    await Study.kvSet('desktop:loginOffered', true);
    if (!account.status?.logins) say({ kind: 'offerLogin' });
  }

  /** Shows a code for another device to enter. `then` is what being let in goes on to, before anyone hears of it. */
  async function showCode(stop: AbortController, then: () => Promise<void>): Promise<{ code: string; square: boolean[][] }> {
    const { code, url, answer } = await account.ask(stop.signal);
    void answer.then(
      async (how) => {
        if (stop.signal.aborted) return;
        if (how === 'in') await then();
        if (asking === stop) asking = null;
        say({ kind: 'asked', how });
      },
      () => undefined,
    );
    // for a phone's camera, a row at a time
    return { code, square: encode(url, { ecc: 'L', border: 0 }).data };
  }

  const plainly = (e: unknown): never => {
    if (e instanceof GatewayError && e.status === 404) problem(NOBODY);
    if (e instanceof GatewayError && e.code === 'other_key') problem(noKey);
    throw e;
  };

  const asks = {
    // -------------------------------------------------------------- the Bible
    chapter: (t: TranslationId, book: number, chapter: number) => Bible.loadChapter(t, book, chapter),
    search: (t: TranslationId, q: string, scope?: { start: number; end: number }) => Bible.search(t, q, scope ? { scope } : {}),
    /** by what somebody remembers, when it isn't word for word */
    find: async (t: TranslationId, q: string) => (Bible.isInstalled('search') ? find(t, q, { limit: 12 }) : []),
    searchByBook: (t: TranslationId, q: string) => Bible.searchByBook(t, q),
    quote: (t: TranslationId, start: number, end: number) => Bible.quote(t, start, end),
    /** passages, each with its first few verses */
    quotes: async (t: TranslationId, spans: Anchor[]) => Promise.all(spans.map(async ({ start, end }) => ({ start, end, text: await Bible.quote(t, start, Math.min(end, start + 4)) }))),
    /** a passage's verses, each by itself */
    verses: (t: TranslationId, start: number, end: number) => Bible.verseTexts(t, start, end),
    compare: (start: number, end: number) => Bible.compare(start, end, Bible.TRANSLATIONS),
    links: (verses: number[]) => Bible.crossRefs(verses),
    /** every Greek or Hebrew word of a verse beside its English, what each does there, and which one is under `at`. With `greek`, an Old Testament verse as the Septuagint has it */
    verseWords: async (t: TranslationId, verse: number, at?: number, greek = false) => {
      const old = Bible.inOldTestament(verse) && Bible.septuagintInstalled();
      const [mine, roles, lxx, echoes] = await Promise.all([Bible.interlinear(t, verse), Bible.verseRoles(verse), old ? Bible.greekVerse(verse) : null, Bible.echoes(verse, t).catch(() => [])]);
      const il = greek ? (lxx?.il ?? { ...mine, text: '', words: [], supplied: [], elsewhere: [] }) : mine;
      const { steps, silent } = Bible.inEnglishOrder(il);
      return {
        ...il,
        words: il.words.map((w) => ({
          ...w,
          part: greek ? null : Bible.partInSentence(il, roles, w.key),
          notes: Bible.formNotes(w).filter((n) => n.means),
          twins: Bible.twinsOf(w.key, mine, lxx),
        })),
        /** the English in its own order, each piece with the word behind it, then the words with no English */
        steps: steps.map(({ word, ...s }) => ({ ...s, word: word?.key })),
        silent: silent.map((w) => w.key),
        hit: at === undefined || greek ? undefined : Bible.wordAt(il, at),
        /** can it be read in the Septuagint, is this that, is it missing there, and its number there when that's another */
        septuagint: { can: old, on: greek, gone: greek && !lxx, ref: lxx?.ref ?? '' },
        echoes: echoes.map((e) => ({ ...e, mine: [...e.mine] })),
      };
    },
    /** the Greek or Hebrew to go under each verse of a chapter */
    wordsUnder: Bible.wordsUnder,
    /** the verses that were picked, and every way of cutting them short to go on a poster */
    posterWords: Bible.posterWords,
    /** what the dictionaries have on a word, how a translation puts it, and how much each book uses it. `english` is the word it was looked up by, and `at` where it stands on the page */
    word: async (t: TranslationId, strongs: string, english?: string, at?: { verse: number; word: number }) => {
      const { study, meanings, ...found } = await Bible.findWord(strongs, t, english);
      const lexicon = study?.lexicon && {
        title: study.lexicon.title,
        about: study.lexicon.about,
        outline: Bible.outline(study.lexicon.entries),
        entries: study.lexicon.entries.map((e) => ({ ...e, head: Bible.pieces(e.head), lines: e.lines.map((l) => ({ ...l, text: Bible.pieces(l.text) })) })),
      };
      /** everything it can mean, in a few words and in a few more, and the ones it has `at` */
      const senses = (meanings?.senses ?? []).map((s) => ({ ...s, brief: inShort(s), name: inShort(s, 5) }));
      const here = at && meanings ? meanings.at(at.verse, at.word).map((s) => s.id) : [];
      const credits = [meanings ? credit(strongs) : '', Bible.credits(strongs), found.all.septuagint || found.across.length ? Bible.SEPTUAGINT_CREDIT : ''].filter(Boolean).join(' ');
      return { ...found, number: Bible.numbered(strongs) ? Bible.numericStrongs(strongs) : '', study: study && { ...study, lexicon }, senses, here, credits };
    },
    /** `sense` keeps to where it means that, by its id */
    places: async (t: TranslationId, strongs: string, { sense, ...which }: { book?: number | null; way?: Bible.Way | null; sense?: number | null; after?: number }) => {
      const only = typeof sense === 'number' && helpsInstalled() ? (await theMeanings().of(strongs))?.spots(sense) : null;
      return Bible.placesAnywhere(strongs, t, { ...which, only, limit: 20 });
    },
    /** the Hebrew and Greek behind an English word, or the word itself when that's what was typed */
    lookUp: (t: TranslationId, word: string) => Bible.lookUp(word, t),
    today: (t: TranslationId) => Bible.dailyVerse(t),
    passagesFor: (blocks: Parameters<typeof Bible.passagesFor>[0]) => Bible.passagesFor(blocks),

    // What's written about the Bible. Without the study notes and the dictionary there's nothing to say, which is no trouble.
    /** what the notes and the translators say on a passage, or on the verses that were picked */
    written: (t: TranslationId, on: Anchor | number[]) => notesOn(on, t),
    /** where else a chapter's words are heard, by its number (43015) */
    echoes: (t: TranslationId, chapter: number) => echoesOf(t, chapter),
    /** what to know before reading a book */
    intro: async (book: number) => (helpsInstalled() ? theNotes().intro(book) : null),
    essay: async (id: string) => (helpsInstalled() ? theNotes().essay(id) : null),
    /** an article of the dictionary, and where one that's only a line sends you on to */
    article: async (id: string) => {
      const book = helpsInstalled() ? theDictionary() : null;
      const found = await book?.article(id);
      return book && found ? { ...found, on: await book.sentOn(found) } : null;
    },
    /** what there is about somebody or a place, by their id in packages/facts. `whole` when the article says a good deal more */
    tells: async (id: string) => {
      if (!helpsInstalled()) return { article: null, whole: false, essay: null };
      const book = theDictionary();
      const [article, essay] = await Promise.all([book.about(id).catch(() => null), theNotes().about(id).catch(() => null)]);
      const all = article && (await book.article(article.article.id).catch(() => null));
      return { article, whole: !!all && all.blocks.reduce((n, [, words]) => n + words.length, 0) > article.long.length * 1.25, essay: essay && { id: essay.id, title: essay.title } };
    },

    sources: () => Bible.sources(),
    packs: async () => (Object.keys(Bible.PACKS) as PackId[]).filter(Bible.isInstalled),
    getPack: async (id: PackId) => {
      if (!Object.hasOwn(Bible.PACKS, id)) problem('There’s no such thing to get.');
      await lent.getPack(id, (done) => say({ kind: 'pack', id, done }));
      say({ kind: 'pack', id, done: null });
    },

    // ------------------------------------------------------------- your study
    lastPlace: (book?: number) => Study.lastPlace(book),
    /** where to open the window */
    takePlace: () => Study.takePlace(),
    /** you've read on since, on another device */
    placeElsewhere: () => Study.placeElsewhere(),
    seePlace: () => Study.seePlace(),
    keepPlace: async (p: Place) => {
      if (await paused()) return Study.keepPlaceHere(p);
      if (await Study.keepPlace(p)) step?.soon();
    },
    lastHeard: () => Study.lastHeard(),
    keepHeard: async (h: Study.Heard) => {
      if (!(await paused()) && (await Study.keepHeard(h))) step?.changed();
    },
    shutHeard: async () => {
      if (await Study.shutHeard()) step?.changed();
    },
    /** the window is out of sight, or another app is in front of it */
    leaving: async () => step?.leaving(),
    setting: (key: string) => Study.kvGet<unknown>(`desktop:${key}`),
    keepSetting: (key: string, value: unknown) => Study.kvSet(`desktop:${key}`, value),
    /** what somebody is writing, as they write it, and what a window left when it went (drafts.ts) */
    keepDraft: (key: string, draft: Study.Draft | null) => Study.keepDraft(key, draft),
    draftsLeft: () => Study.draftsLeft(),
    saveDraft: told((key: string) => Study.saveDraft(key)),

    highlights: (start: number, end: number) => Study.highlightsInRange(start, end),
    allHighlights: () => Study.allHighlights(),
    legend: () => Study.colorLegend(),
    highlight: told((verses: number[], color: HighlightKey | null) => Study.setHighlight(verses, color)),
    /** how many things each kind of highlight is on */
    kindsUsed: () => Study.kindsUsed(),
    /** the ones you've put away, and there's something to bring back for */
    putAway: async () => Study.putAway(await Study.colorLegend(), await Study.kindsUsed()),
    addKind: told((kind: { label: string; page: number; shade: number }) => Study.addKind(kind)),
    changeKind: told((key: HighlightKey, set: KindChange) => Study.changeKind(key, set)),
    moveKind: told((key: HighlightKey, to: number) => Study.moveKind(key, to)),

    notes: (type?: NoteType) => Study.listNotes(type ? { type } : {}),
    notesIn: (start: number, end: number) => Study.notesInRange(start, end),
    note: (id: string) => Study.getNote(id),
    /** says which note it is now, and what became of anyone else's words in it (shelf.ts) */
    saveNote: told(async (n: Omit<Study.NoteInput, 'made' | 'plan'>) => {
      const kept = await Study.keepNote(n);
      if (!n.id) void offerLogin().catch(() => undefined);
      return kept;
    }),
    /** how it was before an agent laid it out */
    putBackNote: told((id: string) => Study.putBackNote(id)),
    showNote: told((id: string, visible: boolean) => Study.setNoteVisible(id, visible)),
    deleteNote: told((id: string) => Study.deleteNote(id)),
    /** you prayed it that day, or you didn't after all */
    prayed: told((id: string, day: string, on: boolean) => Study.setPrayed(id, day, on)),
    /** the day a prayer was answered and what happened, or null when you're still praying for it */
    answered: told((id: string, as: { on: string; how: string | null } | null) => Study.setAnswered(id, as)),
    /** by name, with how many notes are in each */
    folders: () => Study.listFolders(),
    addFolder: told((name: string) => Study.addFolder(name)),
    renameFolder: told((id: string, name: string) => Study.renameFolder(id, name)),
    /** the notes in it stay */
    deleteFolder: told((id: string) => Study.deleteFolder(id)),
    putInFolder: told((note: string, folder: string | null) => Study.putInFolder(note, folder)),
    /** what was said in a note, and how much of each recording has reached this computer */
    voices: (note: string) => Study.voicesOf(note),
    /** the sound of one. Null until all of it is here */
    sound: async (id: string) => {
      const v = await Study.getVoice(id);
      const pieces: Uint8Array[] = [];
      for (let n = 0; v && n < v.parts; n++) {
        const piece = await Study.voicePiece(id, n);
        if (!piece) return null;
        pieces.push(piece);
      }
      if (!pieces.length) return null;
      const all = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of pieces) all.set(p, at), (at += p.length);
      return all;
    },
    /** puts what was just recorded with its note */
    keepVoice: told((note: string, { sound, seconds, shape }: { sound: Uint8Array; seconds: number; shape: string }) => Study.saveVoice({ note_id: note, seconds, shape, bytes: sound.length }, (from, length) => sound.subarray(from, from + length))),
    deleteVoice: told((id: string) => Study.deleteVoice(id)),

    questions: () => Study.listQuestions(),
    question: (id: string) => Study.getQuestion(id),
    notesOn: (question: string) => Study.notesForQuestion(question),
    questionsIn: (start: number, end: number) => Study.openQuestionsForRange(start, end),
    ask: told((text: string, anchors: Anchor[]) => Study.createQuestion({ text, anchors })),
    editQuestion: told((id: string, patch: { text?: string; anchors?: Anchor[] }) => Study.updateQuestion(id, patch)),
    moveQuestion: told((id: string, status: QuestionStatus) => Study.moveQuestion(id, status)),
    /** an answer from a talk. One that's there already isn't kept twice */
    keepAnswer: told((a: Parameters<typeof Study.keepAnswer>[0]) => Study.keepAnswer(a)),
    /** the talks there are, so a terminal on this computer can go on with them */
    keepTalks: (some: Study.TalkHere[]) => Study.keepTalks(some),
    forgetTalk: (id: string) => Study.forgetTalk(id),
    talksPutAway: () => Study.talksPutAway(),
    answerQuestion: told((id: string, a: { body_md: string; refs: Anchor[]; by?: { kind: 'agent'; agent_id: string; display_name: string } }) => Study.answerQuestion(id, a)),
    deleteQuestion: told((id: string) => Study.deleteQuestion(id)),

    reports: () => Study.listResearch(),
    report: (id: string) => Study.getResearch(id),
    reportVersions: (id: string) => Study.researchVersions(id),
    /** what you've marked in one, and what you've written or said about it */
    marksOn: (id: string) => Study.marksOn(id),
    markReport: told((id: string, quotes: readonly string[], color: HighlightKey | null) => Study.markReport(id, quotes, color)),
    notesForReport: (id: string) => Study.notesForReport(id),
    showReport: told((id: string, visible: boolean) => Study.setResearchVisible(id, visible)),
    deleteReport: told((id: string) => Study.deleteResearch(id)),

    plans: () => Study.listPlans(),
    /** what agents put around your plans, by plan */
    guides: () => Study.allGuides(),
    /** one of them opened up: what goes with it, and what you've written and answered along the way */
    plan: async (id: string) => {
      const [plan, guide, notes, answers, started] = await Promise.all([Study.getPlan(id), Study.getGuide(id), Study.notesForPlan(id), Study.answersFor(id), Study.listsStarted(id)]);
      return plan && { plan, guide, notes, answers, started };
    },
    writeForPlan: told((plan: Pick<Plan, 'id' | 'pace' | 'units'>, ask: Study.Written, w: { id: string | null; day: number | null; text: string; visible: boolean; spoken?: boolean }) => Study.writeForPlan(plan, ask, w)),
    saveAnswer: told((plan: string, day: number, q: QuizQuestion, picked: string, visible: boolean) => Study.saveAnswer(plan, day, q, picked, visible)),
    showAnswers: told((plan: string, day: number, visible: boolean) => Study.setAnswersVisible(plan, day, visible)),
    scope: async (words: string) => {
      try {
        return chapterUnits(resolveScope(words)).length;
      } catch {
        return null;
      }
    },
    startReady: told((id: ReadyPlanId) => Study.startReady(id)),
    makePlan: told((p: { name: string; scope: string; pace: number }) => Study.createPlan({ ...p, start_date: Study.dayOf(Date.now()) })),
    advancePlan: told((id: string, by: number) => Study.advancePlan(id, by)),
    /** back to a day you've read, or ahead to one you haven't */
    planFrom: told((id: string, cursor: number) => Study.setPlanCursor(id, cursor, null)),
    /** takes out what agents added. The plan stays, and so does what you wrote */
    removeGuide: told((id: string) => Study.removeGuide(id)),
    deletePlan: told((id: string) => Study.deletePlan(id)),

    read: told(async (book: number, chapter: number, t: TranslationId) => {
      if (!(await paused())) await Study.recordRead(book, chapter, t);
    }),
    history: () => Study.history(),
    chaptersRead: () => Study.chaptersRead(),
    forgetRead: told((id: string) => Study.deleteHistoryEntry(id)),
    clearHistory: told(() => Study.clearHistory()),
    spent: told(async (spent: Study.Spent[]) => {
      if (!(await paused())) await Study.addTime(spent);
    }),
    timeByBook: (year: number) => Study.timeByBook(year),

    // --------------------------------------- what agents changed, and what was deleted
    /** in the last 30 days: everybody's, or one agent's */
    changes: (agent?: string) => Study.editsHere(agent),
    /** false when you've changed it since, and there's nothing of it left to undo */
    undoChange: told((id: string) => Study.undoEdit(id)),
    deleted: () => Study.recentlyDeleted(),
    putBack: told((kind: Deletable, id: string) => Study.putBackDeleted(kind, id)),
    deleteForGood: told((things: Array<{ kind: Deletable; id: string }>) => Study.deleteForGood(things)),

    // ------------------------------------------------------------ sharing by link
    /** puts up a copy of it as it is now, and answers with the link. Something that's shared already keeps the one it has */
    share: (t: TranslationId, kind: SharedKind, id: string) => shared.share(kind, id, t),
    stopSharing: (link: string) => shared.stop(link),
    /** the link to something of yours, when it has one */
    linkTo: async (kind: SharedKind, id: string) => {
      await shared.read();
      const link = Study.findOwn(shared.owns(), kind, id);
      return link && { id: link, url: Study.urlOf(link, shared.owns()[link]!) };
    },
    /** everything you share, newest first. Null until the account has been asked, which `askForLinks` does */
    sharedLinks: async () => {
      await shared.read();
      const [owns, listed] = [shared.owns(), shared.listed()];
      return { any: Object.keys(owns).length > 0 || !!listed?.length, all: listed && Study.listOf(owns, listed) };
    },
    /** another of your devices may have shared something, or stopped */
    askForLinks: () => shared.load(),

    // ----------------------------------------------------------- your account
    /** what you go by, and your picture. They're in your study, and the account never learns them */
    profile: () => Study.profile(),
    keepProfile: told((change: Partial<Study.Profile>) => Study.keepProfile(change)),
    account: async () => ({
      signedIn: onAccount(),
      name: account.name,
      inStep: await account.syncOn(),
      saving: await saving(),
      /** saving waits for something to save */
      nothingYet: !!lent.worthSaving && !(await lent.worthSaving()),
      reached,
      consent: account.status?.consent ?? null,
      /** yes, but to wording that has changed since */
      newWording: !!account.status?.consent && account.status.consent_text !== CONSENT_TEXT_VERSION,
      /** the wording it was */
      agreedTo: account.status?.consent_text ?? null,
      prayersHidden: await account.prayersHidden(),
      /** null until the account has said, and when it's an older one that can't */
      keepReports: account.status?.keep_reports ?? null,
      owner: account.status?.owner ?? null,
      others: account.status?.other_phones ?? null,
      /** how many logins open it. Null until the account has said */
      logins: account.status?.logins ?? null,
      /** it's on the account, and hasn't got the key to the study there */
      locked: account.locked,
      /** whether logging in is all it takes to open it, where there's a login. Null until the account has said, and when it keeps no keys */
      keyCopy: account.keyCopy,
      recoveryAt: account.status?.recovery_at ?? null,
      /** nobody else could open it again */
      onlyWayIn: account.onlyWayIn,
      /** the agents that run here go by one name in the account */
      ownAgents: account.ownAgents,
      /** notes too long to send to your other devices, by name */
      tooLong: await Study.notesTooLong(),
    }),
    refresh: look,
    /** a new account, with this computer as its first device, so agents have somewhere to save */
    start: async () => {
      await trial.keeping(async () => undefined);
      await settled(true);
    },
    /** what you chose at the start, or when you heard it's the default now. It begins when it can */
    saveFromNow: async (on: boolean) => {
      await account.saySaving(on);
      await settle(on ? 'waiting' : 'settled');
      say({ kind: 'account' });
      void keepStudy();
    },
    /** the switch. Throws, and changes nothing, when Bible CLI couldn't be told */
    save: async (on: boolean) => {
      if (on) await settled(await trial.keeping(() => account.turnOnSync().catch(plainly)));
      // not begun yet, so there's nothing up there to erase
      else if (await account.syncOn()) await account.turnOffSync();
      await account.saySaving(on);
      await settle('settled');
      say({ kind: 'account' });
    },
    /**
     * Asks to join the account on another device. How it ended comes as news. An
     * account this computer has to itself makes way, and the study here goes along.
     */
    join: async () => {
      asking?.abort();
      const stop = (asking = new AbortController());
      await starting;
      await trial.end();
      if (account.signedIn) {
        await account.refresh();
        if (!account.onlyWayIn) problem('Something else opens this computer’s account too. Leave that one first.');
        const kept = await account.syncOn();
        await account.bringHere();
        await account.deleteAccount();
        await settle(kept ? 'waiting' : 'settled');
        await moved();
      }
      return showCode(stop, async () => {
        // what agents saved before today comes with the rest of the study, and isn't news
        await account.step(stop.signal).catch(() => undefined);
        await account.refresh(stop.signal).catch(() => undefined);
        await settle('settled');
        await moved();
      });
    },
    stopJoining: async () => {
      asking?.abort();
      asking = null;
      keepSoon();
    },

    // -------------------------------------------------------------- logging in
    /** the ways that are ready. None on a gateway from before there were logins */
    loginWays: () => loginWays(account),
    logins: () => account.logins(),
    removeLogin: async (id: string) => {
      await account.removeLogin(id);
      say({ kind: 'account' });
    },
    /** Apple or Google, in the browser. Answers when it has come back */
    logInWith: async (way: 'apple' | 'google'): Promise<LoggedIn> => {
      const mine = await beginLogin();
      try {
        return await came(await lent.logInWith(way, mine.stop.signal));
      } catch (e) {
        if (mine.stop.signal.aborted) return null;
        throw e;
      }
    },
    /** emails six digits, or for the reviewers' address, asks for its password */
    emailCode: async (address: string): Promise<'code' | 'password'> => {
      const before = login;
      const mine = await beginLogin();
      try {
        mine.sent = await emailCode(account, address);
      } catch (e) {
        // no new one was sent, so the one they have goes on working
        if (login === mine && before?.sent) mine.sent = before.sent;
        throw e;
      }
      return mine.sent.ask ?? 'code';
    },
    logInWithCode: async (secret: string): Promise<LoggedIn> => (login?.sent ? came(await withCode(account, login.sent, secret)) : problem('That code was put away. Get a new one.')),
    /** yes to the question the login came to */
    logInAnyway: async (): Promise<LoggedIn> => (login?.yes ? came(await login.yes()) : problem('That login was put away. Please start again.')),
    stopLogin: async () => {
      endLogin();
      keepSoon();
    },

    // --------------------------------------------------------- a locked study
    /** this computer is on the account already: what it's after is the key. How it ended comes as news */
    askForKey: async () => {
      asking?.abort();
      const stop = (asking = new AbortController());
      return showCode(stop, async () => {
        await account.refresh(stop.signal).catch(() => undefined);
        await account.step(stop.signal).catch(() => undefined);
        await moved();
      });
    },
    /** with the code you wrote down. False when it isn't the one */
    openWithRecovery: async (typed: string) => {
      if (!(await account.openWithRecovery(typed))) return false;
      await opened();
      return true;
    },
    /** erases the locked one, and starts again with what's here. False when that hasn't started yet: it will once Bible CLI can be reached */
    startAgain: async () => {
      const saved = await account.startAgain();
      await settle(saved ? 'settled' : 'waiting');
      await moved();
      return saved;
    },
    /** whether logging in opens your study from now on. With a no, the account's copy of the key is erased */
    openByLogin: async (on: boolean) => {
      await account.openByLogin(on);
      say({ kind: 'account' });
    },
    /** a code to show. It counts once you say you've kept it */
    recoveryCode: async () => {
      const { code, keep } = await account.makeRecoveryCode();
      keepCode = keep;
      return code;
    },
    keepRecoveryCode: async () => {
      if (!keepCode) return problem('That code was put away. Get a new one.');
      await keepCode();
      keepCode = null;
      say({ kind: 'account' });
    },

    leave: async () => {
      // when it's now the only way in, the page says that instead
      await account.leave().catch((e) => (say({ kind: 'account' }), Promise.reject(e)));
      await settle('settled');
      await moved();
    },
    /** Leaves, and takes your study off this device too, once it's certain that all of it is in the account and that you could open it again. Throws, with nothing changed, when it isn't */
    leaveNothing: async () => {
      // nothing may be on its way while it's looked at
      await step?.end();
      step = null;
      try {
        await account.savedThere();
      } catch (e) {
        stayInStep();
        throw e;
      }
      await account.leave({ clear: true });
      // The way it was before you came. Somebody else's study that's put away here isn't yours to erase
      await Study.deleteAllLocalData({ mine: true });
      await moved();
      say({ kind: 'changed', topics: 'any' });
    },
    /** studies that were on this device before somebody else logged in (packages/study, aside.ts) */
    studiesAside: () => Study.putAwayHere(),
    bringAlong: async (id: string) => {
      await Study.bringAlong(id);
      step?.changed();
      say({ kind: 'account' });
    },
    /** it says what's here stays here, so what's still up there comes down first. `anyway` when it couldn't, and you said so */
    deleteAccount: async (anyway?: boolean) => {
      if (!anyway) {
        await account.bringHere().catch((e: unknown) => {
          throw new GatewayError(`Some of it isn’t on this ${here} yet. ${trouble(e)} If you delete the account now, whatever hasn’t come down is gone for good.`, 409, 'not_here_yet');
        });
      }
      await account.deleteAccount();
      await settle('settled');
      await moved();
    },

    devices: () => account.devices(),
    signOutDevice: async (id: string) => void (await account.signOutDevice(id)),
    whoIsAsking: (code: string) => trial.during(() => account.whoIsAsking(code).catch(plainly)),
    letIn: async (code: string, who: LinkRequest, study: boolean) => {
      await settled(await trial.keeping(() => account.letIn(code, who, study).catch(plainly)));
      countAgain();
    },
    /** an agent's page is showing this code */
    asksToConnect: (code: string) =>
      trial.during(() =>
        account.request(code).catch((e: unknown) => {
          if (e instanceof GatewayError && e.status === 404) problem('That code isn’t waiting for anything. Codes last ten minutes, so it may have run out.');
          throw e;
        }),
      ),
    decide: async (d: ConnectDecision) => {
      if (d.decision === 'deny') {
        await trial.during(() => account.decide(d));
        return trial.end();
      }
      await settled(await trial.keeping(() => account.decide(d)));
      // so what it's allowed to read is there when it first asks
      await account.tellAgents({ first: true }).catch(() => undefined);
    },
    /** the code was put away without an answer */
    neverMind: () => trial.end(),

    /** True when a study somebody else left here was put away for it */
    consent: async (granted: boolean) => {
      const left = granted && !!(await Study.leftStudy());
      await account.consent(granted);
      if (granted) await account.tellAgents({ first: true }).catch(() => undefined);
      say({ kind: 'account' });
      return left;
    },
    keepReports: async (on: boolean) => {
      await account.keepReports(on);
      say({ kind: 'account' });
    },
    agents: () => account.agents(),
    patchAgent: (id: string, p: AgentPatch) => account.patchAgent(id, p),
    disconnectAgent: async (id: string) => void (await account.disconnectAgent(id)),
    activity: () => account.activity(),
    pending: () => account.pending(),
    /** what a widget waiting for a yes would show today */
    widgetFace: async (t: TranslationId, design: WidgetDesign) => (await Study.widgetFaces([design], dayNumberOf(new Date()), (at) => Bible.quote(t, at.start, at.end)))[0]!,
    /** has one that an agent only showed been added since? It goes by its name and what's in it, which is all the two have in common */
    hasWidget: async ({ name, blocks }: WidgetDesign) => {
      // the gateway puts a kind before the ids it gave out, and a device doesn't
      const inside = (from: unknown) => JSON.stringify(readWidgetBlocks(from), (_, v: unknown) => (typeof v === 'string' ? v.replace(/^(qst|nte|pln)_/, '') : v));
      return (await Study.listWidgets()).some((w) => w.name === name && inside(w.blocks) === inside(blocks));
    },
    act: async (id: string, action: ItemAction) => {
      await account.act(id, action);
      if (action === 'approve') await account.step().catch(() => undefined);
    },
    connectAddress: async () => account.mcpUrl,
  };

  return {
    asks,
    say,
    news: (f: (n: Heard) => void): void => void hears.add(f),
    /** Once everything it needs is there: it stays in step from here on, and tidies up now and then, until `end`. */
    begin(): void {
      stayInStep();
      void keepStudy();
      // what was deleted 30 days ago. The app can be open for weeks
      const clear = () => void Study.clearOldDeleted().catch(() => undefined);
      clear();
      tendSoon(8000);
      stops = [every(() => (void keepStudy(), tendSoon(0)), 5 * 60_000), every(clear, 24 * 60 * 60_000)];
    },
    /** In the middle of something that would be lost if this stopped now: a login, a code that's showing, or one that's being looked up. */
    busy: (): boolean => !!asking || !!login || !!keepCode || trial.on,
    /** Stops listening. What was changed here has gone out when this is true. */
    end: async (): Promise<boolean> => {
      stops.forEach((f) => f());
      stops = [];
      looks++;
      const was = step;
      step = null;
      return (await was?.end()) ?? true;
    },
  };
}
