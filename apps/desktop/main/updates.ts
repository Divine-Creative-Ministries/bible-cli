/**
 * Newer versions of this app. Our site says which one is the newest, in a small
 * file for each kind of computer. When that's newer than this one, the Mac's own
 * updater brings it down, checks that the same people signed it, and puts it in
 * place the next time the app starts. Nothing about you or the study goes along
 * with the question. T3 Code's updates are for T3 Code, and stay off (where.ts).
 */

/** What the file says. It's also what the Mac's updater reads, which only wants the `url`. */
export interface Newest {
  version: string;
  url: string;
}
/** The newest version this app knows of, and how far along it is. */
export interface Update {
  /** `out`: there's one, but this copy can't put it in place by itself */
  is: 'current' | 'coming' | 'ready' | 'out';
  version: string | null;
}
/** The little of Electron's autoUpdater that's used here. */
export interface Updater {
  setFeedURL(options: { url: string }): void;
  checkForUpdates(): void;
  on(event: 'update-downloaded' | 'update-not-available', f: () => void): unknown;
  on(event: 'error', f: (e: Error) => void): unknown;
}
export interface Needs {
  /** this one */
  version: string;
  /** where the file is. Null while the app is being worked on */
  feed: string | null;
  /** null where the computer has no updater of its own that can do this */
  updater: Updater | null;
  /** somebody turned it off */
  off(): Promise<boolean>;
  fetch(url: string): Promise<{ ok: boolean; json(): Promise<unknown> }>;
  /** something changed. `says`: what to tell somebody who asked */
  told(says?: string): void;
}

const parts = (v: string) => /^(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number) ?? null;
/** Is `a` newer than `b`? What isn't a version is never newer. */
export function newer(a: string, b: string): boolean {
  const [x, y] = [parts(a), parts(b)];
  if (!x || !y) return false;
  const at = x.findIndex((n, i) => n !== y[i]);
  return at >= 0 && x[at]! > y[at]!;
}

export function makeUpdates({ version, feed, updater, off, fetch, told }: Needs) {
  let now: Update = { is: 'current', version: null };
  let looking = false;
  const coming = () => now.is === 'coming';
  const set = (next: Update, says?: string) => {
    now = next;
    told(says);
  };
  updater?.on('update-downloaded', () => set({ ...now, is: 'ready' }));
  // it said there was one, so this is the file changing in between. The next look finds out
  updater?.on('update-not-available', () => set({ is: 'current', version: null }));
  updater?.on('error', () => {
    // a copy that was never moved out of the download, or one the Mac can't write over
    if (coming()) set({ ...now, is: 'out' });
  });

  /** `asked`: somebody picked it in the menu, so they're told whatever comes of it. */
  async function look(asked = false): Promise<void> {
    const say = (words: string) => asked && told(words);
    if (now.is === 'ready') return void say(`Version ${now.version} is ready. Restart to use it.`);
    if (coming()) return void say(`Version ${now.version} is on its way.`);
    if (looking) return;
    if (!feed) return void say('This copy is for working on, and has no updates.');
    if (!asked && (await off())) return;
    looking = true;
    try {
      const r = await fetch(feed);
      if (!r.ok) throw new Error('not there');
      const said = (await r.json()) as Partial<Newest> | null;
      const newest = typeof said?.version === 'string' ? said.version : '';
      if (!parts(newest)) throw new Error('not a version');
      if (!newer(newest, version)) return void say(`You have the newest version, ${version}.`);
      set({ is: updater ? 'coming' : 'out', version: newest }, asked ? (updater ? `Version ${newest} is on its way.` : `Version ${newest} is out.`) : undefined);
      updater?.setFeedURL({ url: feed });
      updater?.checkForUpdates();
    } catch {
      // without a connection there's nothing to say, unless somebody asked
      if (coming()) set({ ...now, is: 'out' });
      else say('That couldn’t be checked. Look at your connection and try again.');
    } finally {
      looking = false;
    }
  }
  return { look, now: (): Update => now };
}
