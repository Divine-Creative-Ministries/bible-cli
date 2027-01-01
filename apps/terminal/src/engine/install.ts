/** What has to be settled once, before the first question: the download, and whether agents may read your study. */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { clean, FOLDER } from '@bible-cli/agents/node';
import { kvGet, kvSet } from '@bible-cli/study';
import { askConsent } from '../commands/agents.ts';
import { Problem } from '../commands/args.ts';
import { yes } from '../commands/prompt.ts';
import { account } from '../home.ts';
import { flush, paint, para, say } from '../look/print.ts';
import { launcher, program, runsHere } from './home.ts';
import { lent } from './server.ts';

async function fetchEngine(already: boolean): Promise<void> {
  if (!runsHere()) throw new Problem('Asking from the terminal needs a Mac with Apple silicon, or Windows or Linux. On this computer you can connect the agent you use instead: bible agents connect');
  if (!already) {
    say();
    say(paint('One thing to download first', 'bold'));
    say();
    para('Bible CLI runs the agents you already have, such as Claude Code or Codex, with your own sign-in to them. It does that with T3 Code’s open-source engine: about 165 MB from T3 Code’s releases on GitHub, kept in Bible CLI’s own folder. You only do this once.');
    say();
  }
  if (!(await yes('Download it?', already))) throw new Problem('Nothing was downloaded. You can also ask from Claude, ChatGPT or another app: bible agents connect');
  flush();
  mkdirSync(FOLDER, { recursive: true, mode: 0o700 });
  // it checks what it downloads against the release's own checksums, and says how far along it is
  const code = await new Promise<number>((ok) => {
    const child = spawn(process.execPath, [launcher().file, '--version'], { env: clean(), stdio: ['ignore', 'ignore', 'inherit'] });
    child.once('error', () => ok(1));
    child.once('close', (c) => ok(c ?? 1));
  });
  if (code !== 0 || !program()) throw new Problem('The download didn’t finish. Try again in a minute.');
}

/** Whether they've still to be asked if agents may read what they've written. Somebody else on the account decides that for them when it isn't theirs. */
async function toShare(): Promise<boolean> {
  if (!account.signedIn || (await kvGet<boolean>('askedToShare'))) return false;
  const s = await account.refresh().catch(() => null);
  return !!s?.owner && !s.consent;
}
/** Asks that once. After that it's in settings, and the answer can change either way. */
export async function askToShare(): Promise<void> {
  if (!(await toShare())) return;
  const agreed = await askConsent();
  await kvSet('askedToShare', true);
  if (agreed) await account.tellAgents({ first: true }).catch(() => undefined);
  flush();
}

/** Whether there's something to ask first, which needs the window to itself. */
export async function unsettled(): Promise<{ engine: boolean; consent: boolean }> {
  const consent = await toShare();
  return { engine: !program() && !(await lent()), consent };
}
export async function settle(first: { engine: boolean; consent: boolean }, already = false): Promise<void> {
  if (first.engine) await fetchEngine(already);
  if (first.consent) await askToShare();
}
