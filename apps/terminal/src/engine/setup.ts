/** Getting an agent and signing in to it, for somebody who doesn't have one here yet. The engine does the work; this shows it. */
import type { Agent } from '@bible-cli/agents';
import type { Engine } from '@bible-cli/agents/node';
import { browse } from '../browse.ts';
import { Problem } from '../commands/args.ts';
import { type, yes } from '../commands/prompt.ts';
import { flush, paint, para, say } from '../look/print.ts';

interface Install {
  phase: 'idle' | 'downloading' | 'extracting' | 'verifying' | 'succeeded' | 'failed' | 'cancelled';
  downloadedBytes: number;
  totalBytes: number | null;
  message: string | null;
}
type Interaction =
  | { type: 'browser'; id: string; url: string; requiresConsent: boolean; acceptsCallback?: boolean; callbackKind?: 'url' | 'code' }
  | { type: 'deviceCode'; id: string; url: string; userCode: string }
  | { type: 'terminal'; id: string; output: string }
  | { type: 'credentials'; id: string; fields: Array<{ name: string; label: string; secret: boolean }> };
interface SignIn {
  phase: 'idle' | 'starting' | 'waiting' | 'verifying' | 'succeeded' | 'failed' | 'cancelled';
  flowId: string | null;
  authorizationUrl: string | null;
  message: string | null;
  interaction?: Interaction | null;
}

/** Follows one of the engine's progress streams until it says it's over. */
function until<T extends { phase: string }>(engine: Engine, tag: string, instanceId: string, each: (v: T) => void): Promise<T> {
  return new Promise((ok, no) => {
    // the first thing it says is how the last time ended
    let begun = false;
    const stop = engine.wire.listen<T>(
      tag,
      { instanceId },
      (v) => {
        if (!['idle', 'succeeded', 'failed', 'cancelled'].includes(v.phase)) begun = true;
        else if (!begun) return;
        each(v);
        if (!['succeeded', 'failed', 'cancelled'].includes(v.phase)) return;
        stop();
        ok(v);
      },
      (e) => no(e ?? new Problem('That stopped before it was finished.')),
    );
  });
}

async function install(engine: Engine, a: Agent): Promise<void> {
  if (!a.canInstall) throw new Problem(`${a.name} isn’t on this computer. Install it the way its maker says to, then come back.`);
  if (!(await yes(`${a.name} isn’t on this computer yet. Download it from its maker?`))) throw new Problem('Nothing was downloaded.');
  const end = until<Install>(engine, 'provider.install.subscribe', a.id, (v) => {
    const share = v.totalBytes ? ` ${Math.round((100 * v.downloadedBytes) / v.totalBytes)}%` : '';
    process.stdout.write(`\r\x1b[2KGetting ${a.name}${share}`);
  });
  await engine.wire.call('provider.install.start', { instanceId: a.id });
  const r = await end;
  process.stdout.write('\r\x1b[2K');
  if (r.phase !== 'succeeded') throw new Problem(r.message ?? `${a.name} couldn’t be installed.`);
  say(`${a.name} is here.`);
  flush();
}

async function signIn(engine: Engine, a: Agent): Promise<void> {
  const seen = new Set<string>();
  let shown = '';
  const answer = (v: SignIn, response: object) => engine.wire.call('provider.auth.respond', { instanceId: a.id, flowId: v.flowId, interactionId: v.interaction!.id, response });
  const page = (url: string, more: string) => {
    if (seen.has(url)) return;
    seen.add(url);
    say();
    say(`Sign in to ${a.name} in your browser${more}. If it didn’t open:`);
    say(paint(url, 'ref'));
    flush();
    browse(url);
  };
  const waiting = () => {
    say();
    say(paint('Waiting for you to finish there. Ctrl+C stops.', 'dim'));
    flush();
  };
  let gaveUp!: (e: unknown) => void;
  const gone = new Promise<never>((_, no) => (gaveUp = no));
  let flowId: string | null = null;
  const step = async (v: SignIn): Promise<void> => {
    const i = v.interaction;
    if (!i) return v.authorizationUrl ? page(v.authorizationUrl, '') : undefined;
    if (i.type === 'terminal') {
      const words = i.output.replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').trim();
      if (words && words !== shown) say(words), flush();
      shown = words;
      const url = words.match(/https:\/\/\S+/)?.[0];
      return url ? page(url, '') : undefined;
    }
    if (seen.has(i.id)) return;
    seen.add(i.id);
    if (i.type === 'deviceCode') {
      page(i.url, ', and type this code there');
      say();
      say(`  ${paint(i.userCode, 'bold')}`);
      waiting();
    } else if (i.type === 'browser') {
      page(i.url, '');
      if (i.requiresConsent) await answer(v, { type: 'browser', action: 'accept' });
      if (!i.acceptsCallback || i.callbackKind !== 'code') return waiting();
      await engine.wire.call('provider.auth.complete', { instanceId: a.id, flowId: v.flowId, callbackUrl: await type('Paste the code it gives you: ') });
    } else {
      const values: Record<string, string> = {};
      for (const f of i.fields) values[f.name] = await type(`${f.label}: `, f.secret);
      await answer(v, { type: 'credentials', values });
    }
  };
  const end = until<SignIn>(engine, 'provider.auth.subscribe', a.id, (v) => {
    flowId = v.flowId;
    step(v).catch(gaveUp);
  });
  await engine.wire.call('provider.auth.start', { instanceId: a.id });
  const r = await Promise.race([end, gone]).catch(async (e) => {
    if (flowId) await engine.wire.call('provider.auth.cancel', { instanceId: a.id, flowId }).catch(() => undefined);
    end.catch(() => undefined);
    throw e;
  });
  if (r.phase !== 'succeeded') throw new Problem(r.message ?? `You weren’t signed in to ${a.name}.`);
  say();
  say(`You’re signed in to ${a.name}.`);
  flush();
}

/** Leaves the agent ready to be asked, or says why it can't be. */
export async function setUp(engine: Engine, id: string): Promise<Agent> {
  const now = () => engine.agents.find((a) => a.id === id)!;
  if (now().ready) return now();
  say();
  say(paint(`Setting up ${now().name}`, 'bold'));
  flush();
  if (now().why !== 'Not signed in') await engine.turnOn(id);
  await engine.settle();
  if (!now().installed) {
    await install(engine, now());
    await engine.wire.call('server.refreshProviders', { instanceId: id }).catch(() => undefined);
    await engine.settle();
  }
  if (now().why === 'Not signed in' || (!now().ready && now().canSignIn)) {
    await signIn(engine, now());
    await engine.wire.call('server.refreshProviders', { instanceId: id }).catch(() => undefined);
    for (let i = 0; i < 20 && !now().ready; i++) await new Promise((r) => setTimeout(r, 500));
  }
  if (!now().ready) throw new Problem(now().why ?? `${now().name} isn’t ready yet. Try again in a minute.`);
  para(`${now().name} is ready.`);
  flush();
  return now();
}
