/**
 * Keeping this computer in step while a command runs. Your study is all here, so
 * nothing waits long for the network: a command takes what's new if it comes
 * quickly, and sends what it changed on its way out. Whatever didn't make it
 * goes the next time.
 */
import { arrived, GatewayError, keepInStep as stayInStep, type Step } from '@bible-cli/account';
import { clearOldDeleted, kvGet, kvSet } from '@bible-cli/study';
import { account } from './home.ts';
import { stopLeft } from './links.ts';

async function within(ms: number): Promise<Step | null> {
  if (!account.signedIn) return null;
  const stop = new AbortController();
  const t = setTimeout(() => stop.abort(new Error('took too long')), ms);
  try {
    return await account.step(stop.signal);
  } catch (e) {
    if (e instanceof GatewayError && e.code === 'signed_out') process.stderr.write(`${e.message}\n`);
    return null;
  } finally {
    clearTimeout(t);
  }
}
/** What was deleted 30 days ago is erased by whatever you use, once a day. */
async function clearOld(): Promise<void> {
  if (Date.now() - ((await kvGet<number>('terminal:cleared')) ?? 0) < 24 * 60 * 60_000) return;
  await clearOldDeleted();
  await kvSet('terminal:cleared', Date.now());
}
/** What's new, if it comes quickly. A link that outlived what it's to is stopped then too. */
export const catchUp = async (): Promise<Step | null> => {
  await clearOld().catch(() => undefined);
  const step = await within(1500);
  if (step) await stopLeft(1500);
  return step;
};
export const tell = () => within(4000);

/** While a full-screen view is open. */
export function keepInStep(news: (text: string) => void): { changed: () => void; soon: () => void; end: () => Promise<void> } {
  const it = stayInStep(account, (a) => news(arrived(a)));
  return {
    changed: it.changed,
    soon: it.soon,
    async end() {
      if (!(await it.end())) await tell();
      await stopLeft(1500);
    },
  };
}
