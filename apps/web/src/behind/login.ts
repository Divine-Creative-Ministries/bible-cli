/**
 * Apple or Google, in a window of their own. It comes back to a page of ours
 * with a ticket that's no use without the secret that never left this tab. The
 * page says so on a channel only this site is on, and closes.
 */
import { backFromPage, GatewayError, startOnPage, type Account, type Outcome } from '@bible-cli/account/browser';
import { BACK, LOGIN_CHANNEL } from './talk.ts';

const url64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function onTheirPage(account: Account, way: 'apple' | 'google', open: (url: string) => void, stop: AbortSignal): Promise<Outcome | null> {
  const verifier = url64(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = url64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const channel = new BroadcastChannel(LOGIN_CHANNEL);
  try {
    const s = await startOnPage(account, way, { return_to: `${location.origin}${BACK}`, challenge });
    stop.throwIfAborted();
    const answer = new Promise<URLSearchParams>((ok, no) => {
      const late = setTimeout(() => no(new GatewayError('That took too long. Please start again.', 0)), s.expires_in * 1000);
      stop.addEventListener('abort', () => (clearTimeout(late), no(stop.reason)), { once: true });
      channel.onmessage = (e: MessageEvent) => {
        const back = new URLSearchParams(String(e.data));
        // only the login that was started here
        if (back.get('try') === s.try) clearTimeout(late), ok(back);
      };
    });
    open(s.url);
    return await backFromPage(account, way, s.try, await answer, verifier);
  } finally {
    channel.close();
  }
}
