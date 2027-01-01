/** Everything the window can ask for in a browser. It's the desktop's list (@bible-cli/asks), with what only a page can do. */
import type { Account } from '@bible-cli/account/browser';
import type { Asks, Link } from '@bible-cli/asks';
import type { PackId } from '@bible-cli/scripture/packs';

export type { Heard, LoggedIn } from '@bible-cli/asks';

/** Whether your study stays in this browser. */
export interface Keeping {
  /** the browser has nowhere to put it, so it's gone when the last window closes */
  onlyForNow: boolean;
  /** which Bibles and tools are here */
  packs: PackId[];
}
export type Desk = Asks & {
  version(): Promise<string>;
  cameBy(): Promise<Link | null>;
  answerOpening(id: string, how: Parameters<Account['answerOpening']>[1]): ReturnType<Account['answerOpening']>;
  open(url: string): Promise<void>;
  keeping(): Promise<Keeping>;
};
