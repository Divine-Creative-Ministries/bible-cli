/**
 * Asks an assistant the study questions with only this server's tools, and
 * scores what it did. See README.md here.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import * as fs from 'node:fs';
import { createServer } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { openCore } from '../src/db/index.js';
import { QUESTIONS, type Key, type StudyQuestion } from './questions.js';
import { isCard, marks, refsIn, score, type Call, type Score, type Study } from './score.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'dist', 'cli.js');
const run = promisify(execFile);
const [command, ...rest] = process.argv.slice(2);
const option = (name: string): string | undefined => {
  const i = rest.indexOf(`--${name}`);
  return i < 0 ? undefined : rest[i + 1];
};
const wanted = option('only')?.split(',');
const questions = QUESTIONS.filter((q) => !wanted || wanted.includes(q.id));

const lengths = new Map<number, number>();
const lengthOf = (chapter: number): number => {
  if (!lengths.has(chapter)) lengths.set(chapter, (openCore().prepare('SELECT COUNT(*) n FROM verses WHERE verse_id BETWEEN ? AND ? AND verse > 0').get(chapter * 1000, chapter * 1000 + 999) as { n: number }).n);
  return lengths.get(chapter)!;
};

/** Splits a command the way a shell would: words, and "words in quotes". */
const split = (by: string): string[] => [...by.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]!);

/** Every passage in the key has to be where the key says our tools lead to it. */
async function reach(): Promise<void> {
  const said = new Map<string, string>();
  let lost = 0;
  for (const q of questions) {
    for (const { ref, by } of [...q.find, ...(q.quick?.against ?? [])] as Key[]) {
      if (!said.has(by)) said.set(by, (await run(process.execPath, [CLI, ...split(by), '--json'], { maxBuffer: 64 << 20 }).catch((e: { stdout?: string }) => ({ stdout: e.stdout ?? '' }))).stdout);
      const [want] = refsIn(ref);
      const text = said.get(by)!;
      const ids = [...text.matchAll(/"verse_id": ?(\d+)/g)].map((m) => Number(m[1]));
      const there = ids.includes(want!.start) || refsIn(text).some((r) => r.start <= want!.start && want!.start <= r.end);
      if (!there) lost++;
      if (!there) console.log(`${q.id}: ${ref} isn't in: bible ${by}`);
    }
  }
  console.log(lost ? `${lost} can't be reached.` : `Every passage in the key is where it says.`);
  if (lost) process.exitCode = 1;
}

const freePort = (): Promise<number> =>
  new Promise((resolve) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

async function serve(cli: string): Promise<{ url: string; stop: () => void }> {
  const port = await freePort();
  const server: ChildProcess = spawn(process.execPath, [cli, 'mcp', '--http', '--port', String(port)], { stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}/mcp`;
  for (let i = 0; i < 100; i++) {
    if (await fetch(url).then(() => true, () => false)) return { url, stop: () => void server.kill() };
    await new Promise((r) => setTimeout(r, 100));
  }
  server.kill();
  throw new Error(`${cli} didn't start.`);
}

interface Line {
  type: string;
  result?: string;
  model?: string;
  total_cost_usd?: number;
  message?: { content?: Array<{ type: string; id?: string; name?: string; input?: Record<string, unknown>; tool_use_id?: string; text?: string; content?: string | Array<{ text?: string }>; is_error?: boolean }> };
}

/**
 * What an assistant did, from the lines Claude Code writes as it goes. Its answer
 * is all it wrote once it had stopped looking things up. Claude Code's own result
 * is only what came after the last call, and an answer can have cards in it.
 */
function studyFrom(question: string, out: string): Study & { model?: string; cost?: number } {
  const calls = new Map<string, Call>();
  const study: Study & { model?: string; cost?: number } = { question, calls: [], answer: '' };
  let wrote: string[] = [];
  for (const line of out.split('\n').filter(Boolean)) {
    const x = JSON.parse(line) as Line;
    if (x.type === 'system' && x.model) study.model = x.model;
    if (x.type === 'result') Object.assign(study, { answer: wrote.join('\n\n') || (x.result ?? ''), cost: x.total_cost_usd });
    for (const c of Array.isArray(x.message?.content) ? x.message.content : []) {
      if (c.type === 'tool_use') {
        const call: Call = { tool: c.name!.replace(/^mcp__bible__/, ''), args: c.input ?? {}, result: '', failed: true };
        calls.set(c.id!, call);
        study.calls.push(call);
        if (!isCard(call.tool)) wrote = [];
      }
      if (x.type === 'assistant' && c.type === 'text' && c.text) wrote.push(c.text);
      const asked = c.type === 'tool_result' ? calls.get(c.tool_use_id!) : undefined;
      if (asked) Object.assign(asked, { result: typeof c.content === 'string' ? c.content : (c.content ?? []).map((p) => p.text ?? '').join('\n'), failed: c.is_error === true });
    }
  }
  return study;
}

async function ask(asked: Array<Pick<StudyQuestion, 'id' | 'ask'>>): Promise<string> {
  const out = path.resolve(option('out') ?? '.cache/evals/latest');
  const model = option('model') ?? 'sonnet';
  const times = Number(option('times') ?? 1);
  fs.mkdirSync(out, { recursive: true });
  // a server that's already running, like the app's own, or one started here from a build
  const url = option('url');
  const server = url ? { url, stop: () => undefined } : await serve(path.resolve(option('server') ?? CLI));
  // somewhere with nothing in it, so all it has is what it's asked and these tools
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'bible-evals-'));
  const token = process.env.EVALS_TOKEN;
  // in a file, because what's in a command can be read by anyone on this computer
  const mcp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bible-evals-mcp-')), 'mcp.json');
  fs.writeFileSync(mcp, JSON.stringify({ mcpServers: { bible: { type: 'http', url: server.url, ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}) } } }), { mode: 0o600 });
  const jobs = asked.flatMap((q) => Array.from({ length: times }, (_, i) => ({ q, file: path.join(out, `${q.id}${times > 1 ? `-${i + 1}` : ''}.json`) })));
  const work = async (): Promise<void> => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { q, file } = job;
      const args = ['-p', q.ask, '--model', model, '--mcp-config', mcp, '--strict-mcp-config', '--setting-sources', '', '--tools', '', '--allowedTools', 'mcp__bible', '--disable-slash-commands', '--no-session-persistence', '--output-format', 'stream-json', '--verbose', '--max-budget-usd', option('budget') ?? '3'];
      const { stdout } = await run(process.env.CLAUDE_BIN ?? 'claude', args, { cwd: empty, maxBuffer: 256 << 20, timeout: 30 * 60_000 }).catch((e: { stdout?: string; message: string }) => {
        console.error(`${q.id}: ${e.message.slice(0, 200)}`);
        return { stdout: e.stdout ?? '' };
      });
      const study = studyFrom(q.id, stdout);
      fs.writeFileSync(file, JSON.stringify(study, null, 1));
      console.error(`${path.basename(file, '.json')}: ${study.calls.length} calls, ${study.answer.length} characters, ${study.model ?? 'no model'}`);
    }
  };
  try {
    await Promise.all(Array.from({ length: Number(option('at-once') ?? 3) }, work));
  } finally {
    server.stop();
    fs.rmSync(empty, { recursive: true, force: true });
    fs.rmSync(path.dirname(mcp), { recursive: true, force: true });
  }
  return out;
}

/** A question with no key, for reading what comes back. It can still be held to what the tools gave. */
async function open(question: string): Promise<void> {
  const out = await ask([{ id: 'open', ask: question }]);
  for (const f of fs.readdirSync(out).filter((x) => /^open(-\d+)?\.json$/.test(x)).sort()) {
    const study = JSON.parse(fs.readFileSync(path.join(out, f), 'utf8')) as Study;
    const s = score({ id: 'open', ask: question, read: '', find: [] }, study, lengthOf);
    console.log(`${study.calls.map((c) => `- ${c.tool} ${JSON.stringify(c.args).slice(0, 160)}${c.failed ? ' (failed)' : ''}`).join('\n')}\n\n${study.answer}\n`);
    if (s.from_memory.length) console.log(`No tool gave: ${s.from_memory.join(', ')}`);
    if (s.not_in_the_text.length) console.log(`Quoted, and in nothing a tool gave: ${s.not_in_the_text.map((x) => `“${x}”`).join(' ')}`);
  }
}

const yes = (x: boolean | null): string => (x === null ? '–' : x ? 'yes' : 'no');
const percent = (n: number | null): string => (n === null ? '–' : String(n));

function table(dir: string): void {
  const rows: Array<{ id: string; s: Score }> = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const study = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as Study;
    const q = questions.find((x) => x.id === study.question);
    if (q) rows.push({ id: path.basename(f, '.json'), s: score(q, study, lengthOf) });
  }
  console.log('| Question | Calls | Read | Found | Challenged | Checked | Text first | From memory | Not in the text |\n|---|---|---|---|---|---|---|---|---|');
  for (const { id, s } of rows) {
    const m = marks(s);
    console.log(`| ${id} | ${s.calls}${s.overdone ? ' (too many)' : ''} | ${percent(m.read)} | ${percent(m.found)} | ${percent(m.challenged)} | ${yes(s.checked)} | ${yes(s.text_first)} | ${s.from_memory.length} | ${s.not_in_the_text.length} |`);
  }
  const mean = (of: (s: Score) => number | null): string => {
    const all = rows.map((r) => of(r.s)).filter((n): n is number => n !== null);
    return all.length ? String(Math.round(all.reduce((a, b) => a + b, 0) / all.length)) : '–';
  };
  console.log(`| **All** | ${mean((s) => s.calls)} | ${mean((s) => marks(s).read)} | ${mean((s) => marks(s).found)} | ${mean((s) => marks(s).challenged)} | ${rows.filter((r) => r.s.checked).length} of ${rows.length} | | ${mean((s) => s.from_memory.length)} | ${mean((s) => s.not_in_the_text.length)} |`);
  if (!rest.includes('--why')) return;
  for (const { id, s } of rows) {
    const why = [
      s.read.missing.length && `not read: ${s.read.missing.join(', ')}`,
      s.found.missing.length && `missed: ${s.found.missing.join(', ')}`,
      s.found.memory.length && `only remembered: ${s.found.memory.join(', ')}`,
      s.from_memory.length && `no tool gave: ${s.from_memory.join(', ')}`,
      s.not_in_the_text.length && `quoted, and in nothing a tool gave: ${s.not_in_the_text.map((x) => `“${x}”`).join(' ')}`,
    ].filter(Boolean);
    if (why.length) console.log(`\n${id}\n  ${why.join('\n  ')}`);
  }
}

if (command === 'reach') await reach();
else if (command === 'ask') table(await ask(questions));
else if (command === 'open' && rest[0]) await open(rest[0]);
else if (command === 'score' && rest[0]) table(path.resolve(rest[0]));
else console.log('npm run evals -- reach | ask | open "a question" [--server dist/cli.js | --url https://…/mcp] [--model sonnet] [--only kindness,mind] [--times 1] [--at-once 3] [--budget 3] [--out dir] [--why] | score <dir> [--why]');
