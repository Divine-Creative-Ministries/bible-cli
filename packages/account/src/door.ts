/** Logging in with Apple or Google from a program on a computer: its browser opens, and comes back to an address only this computer answers. */
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { cursorBox, fanPath } from '@bible-cli/open-light/fan';
import type { Account } from './account.ts';
import { GatewayError } from './gateway.ts';
import { backFromPage, startOnPage, type Outcome } from './login.ts';

/**
 * Apple or Google, in the computer's own browser. It comes back to an address
 * only this computer answers, with a ticket that's no use without the secret
 * that never left this program. Null when you turned back.
 */
export async function inBrowser(account: Account, way: 'apple' | 'google', open: (url: string) => unknown, signal?: AbortSignal): Promise<Outcome | null> {
  const verifier = randomBytes(32).toString('base64url');
  const door = await listen();
  try {
    const s = await startOnPage(account, way, { return_to: door.url, challenge: createHash('sha256').update(verifier).digest('base64url') });
    signal?.throwIfAborted();
    // listening first: someone who's signed in to Google already can be back before `open` is done
    const answer = door.answer(s.try, s.expires_in * 1000, signal);
    answer.catch(() => undefined);
    await open(s.url);
    return await backFromPage(account, way, s.try, await answer, verifier);
  } finally {
    door.close();
  }
}

/** Somewhere for the browser to come back to: this computer only, for as long as the login takes. */
async function listen(): Promise<{ url: string; answer: (id: string, ms: number, signal?: AbortSignal) => Promise<URLSearchParams>; close: () => void }> {
  let hear: ((q: URLSearchParams) => void) | null = null;
  let wanted: string | null = null;
  const server = createServer((req, res) => {
    const at = new URL(req.url ?? '/', 'http://127.0.0.1');
    const q = at.searchParams;
    // anything can knock on this door, and only the login that was started here knows its own name
    const ours = req.method === 'GET' && at.pathname === '/signed-in' && wanted !== null && q.get('try') === wanted;
    const good = q.has('ticket');
    const [title, says] = !ours ? ['Nothing here', 'This page is only for logging in to Bible CLI.'] : good ? ['Back to Bible CLI', 'You can close this page. Bible CLI has what it needs.'] : ['Nothing was changed', 'You can close this page and go back to Bible CLI.'];
    res.writeHead(ours ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", Connection: 'close' }).end(page(title!, says!));
    if (ours) hear?.(q);
  });
  await new Promise<void>((ok, no) => {
    server.once('error', no);
    server.listen(0, '127.0.0.1', ok);
  });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/signed-in`,
    answer: (id, ms, signal) => {
      wanted = id;
      return new Promise((ok, no) => {
        const over = (end: () => void) => {
          clearTimeout(late);
          signal?.removeEventListener('abort', stop);
          end();
        };
        const stop = () => over(() => no(signal!.reason));
        const late = setTimeout(() => over(() => no(new GatewayError('That took too long. Please start again.', 0))), ms);
        late.unref(); // the door itself keeps the program waiting
        hear = (q) => over(() => ok(q));
        if (signal?.aborted) stop();
        signal?.addEventListener('abort', stop, { once: true });
      });
    },
    // the page it's just been sent finishes first
    close: () => void server.close(),
  };
}

const { x, y, width, height } = cursorBox('full');
const STYLE = `:root{color-scheme:light dark;--bg:#f3ecdd;--ink:#12131c;--soft:rgba(18,19,28,.68);--fan:#12131c;--cursor:#c97a14}
@media(prefers-color-scheme:dark){:root{--bg:#12131c;--ink:#f3ecdd;--soft:rgba(243,236,221,.7);--fan:#f4b13e;--cursor:#f3ecdd}}
body{margin:0;min-height:100vh;box-sizing:border-box;display:grid;place-content:center;justify-items:center;text-align:center;padding:24px;background:var(--bg);color:var(--ink);font:17px/1.5 system-ui,sans-serif}
h1{font:600 30px/1.16 "Avenir Next",Avenir,Figtree,system-ui,sans-serif;margin:26px 0 8px}p{margin:0;color:var(--soft)}`;
/** The last thing the browser shows. It stands on its own: the program that sent it is about to stop answering. */
const page = (title: string, says: string): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>${STYLE}</style></head>
<body><svg width="188" viewBox="0 0 300 150" aria-hidden="true"><path fill="var(--fan)" d="${fanPath.full}"/><rect fill="var(--cursor)" x="${x}" y="${y}" width="${width}" height="${height}"/></svg><h1>${title}</h1><p>${says}</p></body></html>`;
