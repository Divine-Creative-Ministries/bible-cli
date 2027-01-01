/** The first time somebody types `bible`: the Bible, their study and their agents, in three short steps. `bible welcome` does it again. */
import { GatewayError, loginWays, trouble, type ComputerWay } from '@bible-cli/account';
import { isInstalled, PACKS } from '@bible-cli/scripture';
import { kvGet, kvSet, WAY } from '@bible-cli/study';
import { account } from '../home.ts';
import { banner } from '../look/banner.ts';
import { flush, paint, pair, para, say } from '../look/print.ts';
import { Problem, read } from './args.ts';
import { found, offer } from './connect.ts';
import { getIn, OTHER } from './login.ts';
import { menu } from './menu.ts';
import { NotFetched, OPTIONAL, packs } from './packs.ts';
import { here, Left, NEEDS_YOU } from './prompt.ts';
import { WELCOMED } from './start.ts';

const step = (n: number, title: string, text?: string) => {
  say();
  say(`${paint(title, 'bold')}  ${paint(`${n} of 3`, 'dim')}`);
  if (text) para(text), say();
};
const done = (text: string) => say(`${paint('✓', 'mark')} ${text}`);

async function theBible(): Promise<void> {
  const missing = () => OPTIONAL.filter((id) => !isInstalled(id));
  if (!missing().length) return step(1, 'The Bible'), done('The Berean Standard Bible, three more translations, the Greek and Hebrew, cross-references and search by meaning are all here.');
  step(1, 'The Bible', 'The Berean Standard Bible is here already. There’s also the King James, World English and American Standard, the Greek and Hebrew behind every word, cross-references, and search by meaning. They all work offline.');
  const size = Math.round(missing().reduce((mb, id) => mb + PACKS[id].sizeMB, 0));
  let go = await menu([{ name: 'Get them all', more: `${size} MB` }, { name: 'Not now', more: 'bible packs, any time' }]);
  while (go === 0) {
    flush();
    try {
      return await packs(['get', ...missing()]);
    } catch (e) {
      if (!(e instanceof NotFetched)) throw e;
      para(e.message, { how: 'bad' });
      say();
      go = await menu([{ name: 'Try again' }, { name: 'Go on without the rest', more: 'bible packs, any time' }]);
    }
  }
}

async function yourStudy(): Promise<void> {
  if (account.signedIn) {
    step(2, 'Your study');
    return done(`This computer is on your account, ${account.name}.`);
  }
  step(2, 'Your study', 'Log in and your notes, highlights and place are the same here as on your phone and in your browser. It’s up to you: everything here works without it.');
  const ways: Array<ComputerWay | 'device'> = [...(await loginWays(account)), 'device'];
  const how = await menu([...ways.map((w) => ({ name: w === 'device' ? OTHER : WAY[w] })), { name: 'Not now', more: 'bible login, any time' }]);
  const way = how === null ? undefined : ways[how];
  if (!way) return;
  say();
  await getIn([way]);
}

async function yourAgents(): Promise<void> {
  const all = found();
  const what = account.signedIn
    ? 'They get the text, the Greek and Hebrew, and your study. You choose what each one may do, and can undo what it changes.'
    : 'They get the text, the Greek and Hebrew, and the study tools, with no account needed.';
  if (!all.length) {
    step(3, 'Your agents', `Claude Code, Codex and others can use Bible CLI. ${what} None of them is on this computer yet.`);
    return pair('Get one', 'bible ask --set-up claude');
  }
  step(3, 'Your agents', `Put the Bible in the AI agents you already have here. ${what}`);
  if (await offer(all)) await (await import('../engine/install.ts')).askToShare();
}

const FIRST: Array<{ name: string; more: string; go: () => Promise<void> }> = [
  { name: 'Read John', more: 'bible open John', go: async () => (await import('./open.ts')).open(['John']) },
  { name: 'Listen to it', more: 'bible listen', go: async () => (await import('./listen.ts')).listen(['John 1']) },
  { name: 'Ask about something', more: 'bible ask', go: async () => (await import('./ask.ts')).ask([]) },
  { name: 'Nothing yet', more: 'bible help', go: async () => undefined },
];

export async function welcome(args: string[]): Promise<void> {
  read(args, {});
  if (!here()) throw new Problem(NEEDS_YOU);
  // left halfway, the front page says how to go on. Done once, it stays done
  if ((await kvGet(WELCOMED)) !== true) await kvSet(WELCOMED, 'begun');
  banner([paint('Welcome to Bible CLI', 'bold'), paint('Read, listen, study and ask, in step with your phone.', 'dim'), paint('Three short steps. You can skip any of them.', 'dim')]);
  try {
    for (const part of [theBible, yourStudy, yourAgents]) {
      try {
        await part();
      } catch (e) {
        // one that didn't work out doesn't hold up the next
        if (e instanceof Left) throw e;
        para(e instanceof Problem || e instanceof GatewayError ? trouble(e) : `That didn’t work: ${trouble(e)}`, { how: 'bad' });
      }
      flush();
    }
    await kvSet(WELCOMED, true);
    say();
    say(`${paint('You’re ready.', 'bold')} Type ${paint('bible', 'ref')} any time to come back here.`);
    say();
    const to = await menu(FIRST);
    if (to !== null) await FIRST[to]!.go();
  } catch (e) {
    if (!(e instanceof Left)) throw e;
    say();
    pair('The rest of this, any time', 'bible welcome');
  }
}
