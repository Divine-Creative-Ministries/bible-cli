/** Questions a command stops to ask. */
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { flushForYou, paint, safe, say } from '../look/print.ts';
import { Problem } from './args.ts';

export const here = () => !!process.stdin.isTTY && !!process.stdout.isTTY;
export const NEEDS_YOU = 'This needs an answer from you, so run it in a terminal window.';
/** They pressed Ctrl+C at a question. */
export class Left extends Problem {
  constructor() {
    super('\nNothing was changed.');
  }
}

/** `skips` lets Esc answer with nothing, the same as Enter on an empty line. */
async function line(question: string, hidden = false, skips = false): Promise<string> {
  flushForYou();
  const ask = safe(question);
  // a key or a password isn't shown while it's typed
  const nowhere = new Writable({ write: (_, __, done) => done() });
  if (hidden) process.stdout.write(ask);
  const io = createInterface({ input: process.stdin, output: hidden ? nowhere : process.stdout, terminal: true });
  // Ctrl+C or a closed input is a no, and nothing has happened yet
  const gone = new Promise<never>((_, no) => io.once('close', () => no(new Left())));
  let skip = (): void => undefined;
  const skipped = new Promise<null>((ok) => (skip = () => ok(null)));
  const heard = (_: unknown, k?: { name?: string }) => void (skips && k?.name === 'escape' && skip());
  process.stdin.on('keypress', heard);
  let said: string | null = '';
  try {
    said = await Promise.race([io.question(ask), gone, skipped]);
    return said?.trim() ?? '';
  } finally {
    gone.catch(() => undefined);
    process.stdin.off('keypress', heard);
    io.close();
    if (hidden || said === null) process.stdout.write('\n');
  }
}

/** Asks for a yes. In a script there's nobody to ask, so it has to be said on the command itself. */
export async function yes(question: string, already = false): Promise<boolean> {
  if (already) return true;
  if (!here()) throw new Problem(`${question} Add --yes to say so.`);
  for (;;) {
    const a = (await line(`${question} ${paint('(y/n)', 'dim')} `)).toLowerCase();
    if (/^y(es)?$/.test(a)) return true;
    if (/^no?$/.test(a)) return false;
  }
}

/** One that --yes on the command didn't answer: what it asks about wasn't known yet. */
export function yesAfterAll(question: string): Promise<boolean> {
  if (!here()) throw new Problem(`Nothing was changed. ${NEEDS_YOU}`);
  return yes(question);
}

/** One of these, by its number. None of them is chosen for you. */
export async function choose(options: readonly string[], ask = 'Type a number: '): Promise<number> {
  if (!here()) throw new Problem(NEEDS_YOU);
  options.forEach((o, i) => say(`${paint(String(i + 1), 'ref')}  ${o}`));
  say();
  for (;;) {
    const n = Number(await line(ask));
    if (Number.isInteger(n) && n >= 1 && n <= options.length) return n - 1;
  }
}

export async function type(ask: string, hidden = false): Promise<string> {
  if (!here()) throw new Problem(NEEDS_YOU);
  for (;;) {
    const a = await line(ask, hidden);
    if (a) return a;
  }
}
/** What they typed, or nothing: Enter on an empty line and Esc both pass it by. */
export async function typed(ask: string, hidden = false): Promise<string> {
  if (!here()) throw new Problem(NEEDS_YOU);
  return line(ask, hidden, true);
}
