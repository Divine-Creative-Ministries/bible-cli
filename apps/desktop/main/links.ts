/** The biblecli:// links this app was opened with. T3 Code listens for links of its own, and leaves these alone. */
import { linkIn, type Link } from '@bible-cli/asks/links';
import { app } from 'electron';

let waiting: Link | null = null;
let tell: ((l: Link) => void) | null = null;
const came = (url: string | undefined) => {
  const l = url ? linkIn(url) : null;
  if (!l) return;
  waiting = l;
  tell?.(l);
};
/** The link the app was opened with, once. The window may not have been there yet to hear of it, and says so here when it was. */
export function cameBy(): Link | null {
  const l = waiting;
  waiting = null;
  return l;
}
export const onLink = (f: (l: Link) => void): void => void (tell = f);

const among = (argv: readonly string[]) => argv.find((a) => a.startsWith('biblecli'));
app.on('open-url', (_, url) => came(url));
app.on('second-instance', (_, argv) => came(among(argv)));
came(among(process.argv.slice(1)));
