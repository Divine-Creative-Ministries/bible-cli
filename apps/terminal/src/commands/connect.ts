/**
 * The Bible inside the agents somebody already uses on this computer: Claude
 * Code, Codex and the rest. Each is told with its own command, so its settings
 * are never written by us, and it signs in to your account on the page any
 * other agent does.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { PUBLIC_TOOLS } from '@bible-cli/agents/node';
import { kvGet, kvSet } from '@bible-cli/study';
import { browse } from '../browse.ts';
import { account } from '../home.ts';
import { flush, paint, pair, para, safe, say } from '../look/print.ts';
import { Problem } from './args.ts';
import { tick } from './menu.ts';
import { here, NEEDS_YOU } from './prompt.ts';

/** What the Bible is called in an agent's own list. */
const NAME = 'bible-cli';
export interface Other {
  id: string;
  name: string;
  program: string;
  add: (url: string) => string[];
  /** it stops at what it was given before, so that's taken out first */
  before?: string[];
  /** asks the person to sign in, in their browser */
  signIn?: string[];
  /** it only does that with a person at its keyboard, and leaves opening the page to us */
  person?: boolean;
  /** it ends the same way after a no, so what it says has to show it worked */
  worked?: RegExp;
  /** how they'd finish signing in themselves */
  finish: string;
}
/** Each signs in under its own name, with a little more after it: “Claude Code (bible-cli)”, “Gemini CLI MCP Client”. Grok Bot is the one in a browser. */
export const isThat = (o: Pick<Other, 'name'>, called: string): boolean => called.toLowerCase().startsWith(o.name.toLowerCase()) && !/^grok ?bot\b/i.test(called);
export const OTHERS: readonly Other[] = [
  {
    id: 'claude',
    name: 'Claude Code',
    program: 'claude',
    before: ['mcp', 'remove', '--scope', 'user', NAME],
    add: (url) => ['mcp', 'add', '--transport', 'http', '--scope', 'user', NAME, url],
    signIn: ['mcp', 'login', '--no-browser', NAME],
    person: true,
    finish: `open Claude Code, type /mcp and pick ${NAME}`,
  },
  // goes on to signing in by itself, as soon as it's added
  { id: 'codex', name: 'Codex', program: 'codex', add: (url) => ['mcp', 'add', NAME, '--url', url], signIn: ['mcp', 'login', NAME], finish: `run codex mcp login ${NAME}` },
  { id: 'opencode', name: 'OpenCode', program: 'opencode', before: ['mcp', 'logout', NAME], add: (url) => ['mcp', 'add', NAME, '--url', url], signIn: ['mcp', 'auth', NAME], worked: /success/i, finish: `run opencode mcp auth ${NAME}` },
  // these two only sign in from inside
  { id: 'gemini', name: 'Gemini', program: 'gemini', add: (url) => ['mcp', 'add', '--scope', 'user', '--transport', 'http', NAME, url], finish: `open Gemini and type /mcp auth ${NAME}` },
  { id: 'grok', name: 'Grok', program: 'grok', add: (url) => ['mcp', 'add', '--transport', 'http', '--scope', 'user', NAME, url], finish: `open Grok, type /mcps and press i on ${NAME}` },
];

const windows = process.platform === 'win32';
const onPath = (name: string) => (process.env.PATH ?? '').split(delimiter).some((d) => d && (windows ? ['.exe', '.cmd'] : ['']).some((x) => existsSync(join(d, name + x))));
export const found = (): Other[] => OTHERS.filter((o) => onPath(o.program));

/** Your study comes with it when you're logged in. Without an account it's the Bible's text and the study tools. */
const address = () => (account.signedIn ? account.mcpUrl : PUBLIC_TOOLS.type === 'http' ? PUBLIC_TOOLS.url : '');
/** Which address each was given last. */
const GIVEN = 'terminal:given';
type Given = Record<string, string>;
export const given = async (): Promise<Given> => (await kvGet<Given>(GIVEN)) ?? {};

interface Ran {
  ok: boolean;
  /** the last thing it said */
  said: string;
  /** it got as far as a page to sign in on */
  asked: boolean;
}
const MINUTE = 60_000;
/** How the keyboard is set up, and putting it back that way. */
const keys = (how = '-g'): string => (windows || !how ? '' : spawnSync('stty', [how], { stdio: ['inherit', 'pipe', 'ignore'], encoding: 'utf8' }).stdout?.trim() ?? '');

/** Runs one of its own commands. `asked` is called with the page when it has one to sign in on. */
function run(o: Other, args: string[], asked?: (page: string) => void): Promise<Ran> {
  return new Promise((ok) => {
    const keyboard = !!asked && !!o.person && here();
    const were = keyboard ? keys() : '';
    // from the home folder, so a project's own settings don't get in the way
    const child = spawn(o.program, args, { cwd: homedir(), stdio: [keyboard ? 'inherit' : 'ignore', 'pipe', 'pipe'], shell: windows, windowsHide: true });
    let out = '';
    let page = '';
    let back: Array<ReturnType<typeof setTimeout>> = [];
    let late = setTimeout(() => child.kill(), MINUTE / 2);
    // Ctrl+C is for leaving it, and we go on
    let left = false;
    const leave = () => ((left = true), void child.kill());
    process.on('SIGINT', leave);
    const hear = (d: Buffer) => {
      // eslint-disable-next-line no-control-regex
      out = (out + d.toString()).replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[\d;?]*[A-Za-z]/g, '').slice(-20_000);
      // all of the address, and not the half that came first
      const at = asked && !page && out.match(/https?:\/\/\S*[?&]response_type=\S+(?=\s)/)?.[0];
      if (!at) return;
      asked((page = at));
      // that page lasts ten minutes
      clearTimeout(late);
      late = setTimeout(() => child.kill(), 10 * MINUTE);
      // Claude Code keeps every key to itself while it waits, Ctrl+C as well, and does nothing with them
      if (keyboard) back = [100, 500, 2000].map((ms) => setTimeout(() => keys(were), ms));
    };
    child.stdout!.on('data', hear);
    child.stderr!.on('data', hear);
    const end = (how: boolean) => {
      clearTimeout(late);
      back.forEach(clearTimeout);
      process.off('SIGINT', leave);
      keys(were);
      ok({ ok: how && !left && (!page || !o.worked || o.worked.test(out)), said: safe(out.trim().split('\n').at(-1)?.trim() ?? ''), asked: !!page });
    };
    child.once('error', () => end(false));
    child.once('close', (code) => end(code === 0));
  });
}

/** Takes back a line that only said what's happening. */
const clear = () => void (process.stdout.isTTY && process.stdout.write('\r\x1b[2K'));

/** Runs one that signs in, and says what there is to do meanwhile. */
async function signingIn(o: Other, args: string[]): Promise<Ran> {
  let slow: ReturnType<typeof setTimeout> | undefined;
  const r = await run(o, args, (page) => {
    if (o.person) browse(page);
    clear();
    say();
    say(`${paint(o.name, 'bold')} is opening a page in your browser. Approve it there, or with your phone.`);
    // no login to use on that page and no phone to point at it: this computer can still say yes
    if (!account.status?.logins && !account.status?.other_phones) say('Or in another window, with the code it shows: bible agents allow CODE');
    say(paint('Waiting for it. Ctrl+C leaves it for later.', 'dim'));
    flush();
    slow = setTimeout(() => {
      say(paint('No page? This is its address:', 'dim'));
      say(paint(page, 'dim'));
      flush();
    }, MINUTE / 3);
  });
  clearTimeout(slow);
  return r;
}

/** Puts it in one of them. True when it's there and on your account. */
async function give(o: Other, url: string): Promise<boolean> {
  // over SSH the browser is on another computer, and the page couldn't come back here
  const signsIn = account.signedIn && !!o.signIn && !process.env.SSH_CONNECTION;
  flush();
  if (process.stdout.isTTY) process.stdout.write(paint(`  ${o.name}…`, 'dim'));
  if (o.before) await run(o, o.before);
  let r = signsIn ? await signingIn(o, o.add(url)) : await run(o, o.add(url));
  clear();
  if (!r.ok && !r.asked) {
    say(`${paint('✗', 'bad')} ${o.name} didn’t take it${r.said ? `: ${r.said}` : '.'}`);
    say(paint(`  ${[o.program, ...o.add(url)].join(' ')}`, 'dim'));
    return false;
  }
  const keep = async () => kvSet(GIVEN, { ...(await given()), [o.id]: url });
  if (!account.signedIn) {
    await keep();
    say(`${paint('✓', 'mark')} ${o.name} has the Bible.`);
    return false;
  }
  if (signsIn && !r.asked) r = await signingIn(o, o.signIn!);
  clear();
  // one that only signs in from inside has all we can give it
  if (!o.signIn || (signsIn && r.ok)) await keep();
  if (signsIn && r.ok) {
    say(`${paint('✓', 'mark')} ${o.name} has the Bible, and is on your account.`);
    return true;
  }
  say(`${paint('·', 'mark')} ${o.name} has one step left. To sign in, ${o.finish}.`);
  return false;
}

/** Goes through them one at a time. True when one of them is on your account now. */
async function giveAll(all: Other[]): Promise<boolean> {
  const url = address();
  let any = false;
  if (account.signedIn) await account.refresh();
  for (const o of all) {
    any = (await give(o, url)) || any;
    flush();
  }
  return any;
}

/** What one of them still needs, or null when it's all there. `on` are the names of the agents on your account, when we could look. */
export function needs(o: Pick<Other, 'id' | 'name'>, had: Given, url: string, signedIn: boolean, on: readonly string[] | null): 'it' | 'study' | 'signing in' | null {
  if (!had[o.id]) return 'it';
  if (!signedIn) return null;
  // given the Bible's text before you logged in, it can have your study too
  if (had[o.id] !== url) return 'study';
  // it has the address, and was never let in, or was taken off your account since
  return on && !on.some((name) => isThat(o, name)) ? 'signing in' : null;
}
const NEEDS = { it: undefined, study: 'has the Bible, and not your study yet', 'signing in': 'needs signing in' } as const;

/** Asks which of the ones found here, and puts it in them. */
export async function offer(all: Other[]): Promise<boolean> {
  const url = address();
  const had = await given();
  // nobody waits long for a look that only makes the list truer
  const on = account.signedIn ? await account.agents(AbortSignal.timeout(4000)).then((as) => as.map((a) => a.name), () => null) : null;
  const what = all.map((o) => needs(o, had, url, account.signedIn, on));
  const which = await tick(
    all.map((o, i) => ({ name: o.name, more: what[i] ? NEEDS[what[i]] : 'has it' })),
    what.flatMap((w, i) => (w ? [i] : [])),
  );
  return giveAll(which.map((i) => all[i]!));
}

/** `bible agents connect`: the ones on this computer, or an address for any other. */
export async function connect(names: string[]): Promise<boolean> {
  if (names.length) {
    const all = names.map((n) => {
      const o = OTHERS.find((x) => x.id === n.toLowerCase() || x.name.toLowerCase() === n.toLowerCase());
      if (!o) throw new Problem(`Bible CLI doesn’t know how to connect “${n}” by itself. It knows ${OTHERS.map((x) => x.id).join(', ')}. For any other: bible agents connect`);
      if (!onPath(o.program)) throw new Problem(`${o.name} isn’t on this computer.`);
      return o;
    });
    if (account.signedIn && !here()) throw new Problem(NEEDS_YOU);
    return giveAll(all);
  }
  const all = here() ? found() : [];
  let any = false;
  if (all.length) {
    say();
    say(paint('Which of these should have the Bible?', 'bold'));
    say();
    any = await offer(all);
    say();
  }
  say(all.length ? 'For any other app, give it this address:' : 'Give this address to the app you want to connect:');
  say();
  say(`  ${paint(account.mcpUrl, 'ref')}`);
  say();
  para('In Claude it’s Settings, Connectors, “Add custom connector”. In ChatGPT it’s Settings, Connectors, with developer mode on. It opens a page with a code. Then come back here:');
  say();
  pair('Let it in', 'bible agents allow CODE');
  return any;
}
