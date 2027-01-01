/** What a window and the worker behind it say to each other. */
import type { Heard } from '@bible-cli/asks';
import type { Answer } from './lead.ts';

export type FromWindow = { is: 'ask'; n: number; name: string; args: unknown[] } | { is: 'look'; shown: boolean };
export type FromWorker =
  | { is: 'answer'; n: number; answer: Answer }
  | { is: 'news'; news: Heard }
  /** Apple's or Google's own page, for the window that's waiting to open it */
  | { is: 'page'; url: string };

/** Where Apple or Google sends you back to, and the channel that page says it on. Only this site's own pages can hear it. */
export const BACK = '/signed-in';
export const LOGIN_CHANNEL = 'bible-cli signed in';
/** and the one the tab that leads says it on, when the login was started in another */
export const PAGE_CHANNEL = 'bible-cli login page';
