/** The `bible` command. */
import { parseArgs } from 'node:util';
import { GatewayError, trouble } from '@bible-cli/account';
import { asReference } from '@bible-cli/scripture';
import { findPublic } from '@bible-cli/agents/public';
import { handOver } from './public.ts';
import { finish, flush, paint, setLight } from './look/print.ts';
import { Problem } from './commands/args.ts';
import { help, noSuch, notHere, STUDY_TOOLS } from './commands/help.ts';

declare const VERSION: string;

type Command = (args: string[]) => Promise<void> | void;
const OURS: Record<string, () => Promise<Command>> = {
  open: async () => (await import('./commands/open.ts')).open,
  listen: async () => (await import('./commands/listen.ts')).listen,
  follow: async () => (await import('./commands/follow.ts')).followWord,
  questions: async () => (await import('./commands/study.ts')).questions,
  notes: async () => (await import('./commands/study.ts')).notes,
  prayers: async () => (await import('./commands/study.ts')).prayers,
  highlights: async () => (await import('./commands/study.ts')).highlights,
  reports: async () => (await import('./commands/study.ts')).reports,
  plan: async () => (await import('./commands/plan.ts')).plan,
  ask: async () => (await import('./commands/ask.ts')).ask,
  login: async () => (await import('./commands/login.ts')).login,
  logout: async () => (await import('./commands/account.ts')).logout,
  devices: async () => (await import('./commands/account.ts')).devices,
  sync: async () => (await import('./commands/account.ts')).sync,
  agents: async () => (await import('./commands/agents.ts')).agents,
  packs: async () => (await import('./commands/packs.ts')).packs,
  deleted: async () => (await import('./commands/changes.ts')).deleted,
  welcome: async () => (await import('./commands/welcome.ts')).welcome,
};
/** What people type when they mean one of those. */
const ALSO: Record<string, string> = { question: 'questions', note: 'notes', prayer: 'prayers', highlight: 'highlights', report: 'reports', plans: 'plan', device: 'devices', agent: 'agents', pack: 'packs', setup: 'welcome' };

async function look(): Promise<void> {
  if (!process.stdout.isTTY || process.env.NO_COLOR) return;
  setLight(await (await import('./screen/app.ts')).pageIsLight());
}

async function main(args: string[]): Promise<number> {
  const [first, ...rest] = args;
  if (first === '--version' || first === '-V' || first === 'version') return console.log(VERSION), 0;
  // started by `bible ask`, in the background
  if (first === '__engine') return await (await import('./engine/server.ts')).keeper(), 0;
  const name = first && (ALSO[first] ?? first);
  if (name === 'help' || name === '--help' || name === '-h') return help(rest[0] && (ALSO[rest[0]] ?? rest[0]));
  if (!name || name === '--json' || name === 'start') {
    await look();
    await (await import('./commands/start.ts')).start(name === '--json' ? args : rest);
    return 0;
  }
  if (Object.hasOwn(OURS, name)) {
    if (rest.includes('--help') || rest.includes('-h')) return help(name);
    const run = await OURS[name]!();
    if (!rest.includes('--json')) await look();
    await run(rest);
    return 0;
  }

  // everything else is the public command's, and a passage on its own is something to read
  const there = findPublic();
  const { positionals } = parseArgs({ args, options: { translation: { type: 'string', short: 't' }, json: { type: 'boolean' } }, allowPositionals: true, strict: false });
  const isPassage = !!asReference(positionals.join(' '));
  const isTheirs = STUDY_TOOLS.includes(name) || name.startsWith('-');
  if (there && isTheirs && !isPassage) return handOver(there, args);
  if (isPassage || name === 'passage') {
    if (there && name === 'passage') return handOver(there, args);
    await look();
    await (await import('./commands/passage.ts')).passage(name === 'passage' ? rest : args);
    return 0;
  }
  throw STUDY_TOOLS.includes(name) ? notHere(name) : noSuch(name);
}

// Bible CLI reads its databases with node:sqlite, which Node still calls experimental out loud
const warn = process.emitWarning.bind(process);
process.emitWarning = ((w: string | Error, ...more: unknown[]) => (/SQLite/.test(String(w)) ? undefined : (warn as (...a: unknown[]) => void)(w, ...more))) as typeof process.emitWarning;
// `bible follow light --all | head` stops reading before it's all said
process.stdout.on('error', (e: NodeJS.ErrnoException) => process.exit(e.code === 'EPIPE' ? 0 : 1));

try {
  process.exitCode = await main(process.argv.slice(2));
  finish();
} catch (e) {
  flush();
  const said = e instanceof Problem || e instanceof GatewayError ? trouble(e) : `Something went wrong: ${e instanceof Error ? e.message : String(e)}`;
  process.stderr.write(`${process.stderr.isTTY ? paint(said, 'bad') : said}\n`);
  if (process.env.BIBLE_CLI_DEBUG && e instanceof Error) process.stderr.write(`${e.stack}\n`);
  process.exitCode = 1;
}
// a request that was given up on can hold the program open a few seconds more
process.stdout.write('', () => process.exit());
