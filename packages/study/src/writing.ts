/** What's being written on one page, kept every moment while it is (drafts.ts). In a file of its own, for pages that have no database. */
import type { Draft, DraftSaved } from './drafts.ts';

const OFTEN_MS = 400;
export class Writing {
  private next: Draft | null = null;
  private soon: ReturnType<typeof setTimeout> | null = null;
  private there = false;
  private key: string;
  private put: (key: string, draft: Draft | null) => Promise<unknown>;
  constructor(key: string, put: (key: string, draft: Draft | null) => Promise<unknown>) {
    this.key = key;
    this.put = put;
  }
  /** What's on the page now, and isn't saved. */
  keep(d: Draft): void {
    this.next = d;
    this.soon ??= setTimeout(this.now, OFTEN_MS);
  }
  /** The window or the app may be about to go. */
  now = (): void => {
    if (this.soon) clearTimeout(this.soon);
    this.soon = null;
    if (!this.next) return;
    this.there = true;
    void this.put(this.key, this.next).catch(() => undefined);
    this.next = null;
  };
  /** It's been saved, or let go of on purpose. */
  drop(): void {
    this.next = null;
    this.now();
    if (!this.there) return;
    this.there = false;
    void this.put(this.key, null).catch(() => undefined);
  }
}

/** What's said about one the next time there's a window. */
export const WAS_LEFT: Record<DraftSaved['kind'], string> = {
  note: 'What you were writing is in your journal',
  question: 'The question you were writing is on your board',
  answer: 'Your unfinished answer is kept with the question',
  answered: 'What you wrote about your prayer is kept with it',
};
