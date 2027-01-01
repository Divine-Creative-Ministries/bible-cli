#!/usr/bin/env node
/**
 * Opens a finished app the way somebody would the first time, and tries it:
 *
 *   node apps/desktop/try.mjs "<the app's program>" <a folder for pictures>
 *
 * It gets a new, empty home, so it never sees the study or the agents of whoever
 * runs this, and no account server, so it never makes an account. It reads,
 * searches, marks a verse, closes, and looks whether the mark is still there.
 * Anything that isn't as it should be ends it with a 1. It needs Node 22 and
 * nothing else.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const [program, pictures = 'tried'] = process.argv.slice(2);
if (!program) throw new Error('Which app? node apps/desktop/try.mjs "<the app’s program>" <a folder for pictures>');
const VERSION = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'package.json'), 'utf8')).version;
const PORT = Number(process.env.TRY_PORT ?? 9477);
mkdirSync(resolve(pictures), { recursive: true });

const home = mkdtempSync(join(tmpdir(), 'bible-try-'));
const env = { ...process.env, BIBLE_CLI_HOME: join(home, 'cli'), BIBLE_CLI_GATEWAY_URL: 'http://127.0.0.1:9', XDG_CONFIG_HOME: join(home, 'config'), XDG_DATA_HOME: join(home, 'data'), XDG_CACHE_HOME: join(home, 'cache'), CLAUDE_CONFIG_DIR: join(home, 'claude'), CODEX_HOME: join(home, 'codex') };
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME']) mkdirSync(env[k], { recursive: true });
// started from inside an agent or T3 Code, it isn't part of either
for (const k of Object.keys(env)) if (/^(T3CODE_|VITE_|CLAUDECODE|ELECTRON_)/.test(k)) delete env[k];

/** The app, and a line to its window. */
async function open() {
  const started = Date.now();
  const app = spawn(program, [`--remote-debugging-port=${PORT}`, '--mute-audio', ...(process.platform === 'darwin' ? ['--use-mock-keychain'] : []), ...(process.env.TRY_ARGS ?? '').split(' ').filter(Boolean)], { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let said = '';
  let gone = null;
  app.stderr.on('data', (d) => (said = (said + d).slice(-4000)));
  app.on('exit', (code, signal) => (gone = `It closed by itself (${code ?? signal}).`));
  app.on('error', (e) => (gone = String(e)));
  let page;
  for (let i = 0; i < 240 && !page; i++) {
    if (gone) throw new Error(`${gone}\n${said}`);
    await wait(500);
    const all = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json(), () => []);
    page = all.find((p) => p.type === 'page' && p.url.startsWith('biblecli://'));
  }
  if (!page) throw new Error(`No window came up.\n${said}`);
  const line = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => ((line.onopen = ok), (line.onerror = () => no(new Error('The window can’t be reached.')))));
  const waiting = new Map();
  let n = 0;
  line.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  };
  const send = (method, params = {}) =>
    new Promise((ok, no) => {
      const id = ++n;
      waiting.set(id, (m) => (m.error ? no(new Error(m.error.message)) : ok(m.result)));
      line.send(JSON.stringify({ id, method, params }));
    });
  /** Runs in the window, and gives back what it comes to. */
  const see = async (js) => {
    const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return {
    started,
    see,
    /** asks the app something the way its own pages do */
    ask: async (name, ...args) => {
      const r = await see(`window.bible.ask(${JSON.stringify(name)}, ${JSON.stringify(args)})`);
      if (!r || r.no) throw new Error(`${name}: ${r?.no ?? 'no answer'}`);
      return r.ok;
    },
    /** waits until the window says it */
    says: async (words, seconds = 60) => {
      for (let i = 0; i < seconds * 4; i++) {
        if (await see(`document.body.innerText.includes(${JSON.stringify(words)})`).catch(() => false)) return;
        await wait(250);
      }
      throw new Error(`It never said “${words}”. It says:\n${(await see('document.body.innerText')).slice(0, 800)}`);
    },
    press: (words) => see(`(() => { const b = [...document.querySelectorAll('button, a')].find((b) => b.offsetParent && (b.innerText.trim().split('\\n')[0] === ${JSON.stringify(words)} || b.ariaLabel === ${JSON.stringify(words)})); if (!b) throw new Error('There’s no ' + ${JSON.stringify(words)}); b.click(); })()`),
    picture: async (name) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(resolve(pictures), `${name}.png`), Buffer.from(data, 'base64'));
    },
    close: async () => {
      line.close();
      const over = new Promise((ok) => (gone ? ok() : app.once('exit', ok)));
      // the way the computer asks an app to close. Windows has none for this, so there it's just stopped
      app.kill('SIGTERM');
      await Promise.race([over, wait(20_000)]);
      if (!gone) app.kill('SIGKILL');
      await wait(1500);
    },
  };
}

let wrong = 0;
const ok = (what, is, got) => {
  console.log(`${is ? 'ok   ' : 'WRONG'} ${what}${is ? '' : `: ${JSON.stringify(got)?.slice(0, 400)}`}`);
  if (!is) wrong++;
};

let app;
try {
  app = await open();
  await app.says('Bible CLI');
  ok(`opens, in ${((Date.now() - app.started) / 1000).toFixed(1)} s`, true);
  await wait(2500);
  await app.picture('1-first');
  const version = await app.ask('version');
  ok(`is version ${VERSION}`, version === VERSION, version);

  // the Bibles come with it, so all of this is there without the network
  const words = (v) => JSON.stringify(v);
  const packs = await app.ask('packs');
  ok('has its Bibles with it', ['BSB', 'KJV', 'WEB', 'ASV'].every((t) => words(packs).includes(t)), packs);
  const kjv = await app.ask('verses', 'KJV', 43003016, 43003016);
  ok('reads the King James', words(kjv).includes('only begotten Son'), kjv);
  const greek = await app.ask('verseWords', 'BSB', 43015004);
  ok('has the Greek behind it', words(greek).includes('G3306'), greek?.words?.length);
  const found = await app.ask('search', 'BSB', 'vineyard');
  ok('finds a word', words(found).length > 500, found);
  const meant = await app.ask('find', 'BSB', 'the one where he feeds five thousand people');
  ok('finds what somebody half remembers', words(meant).includes('feed') || meant.length > 0, meant);

  // a typeface that didn't come along doesn't stop anything, and it's easy to miss on a computer that has it
  const faces = await app.see(`Promise.all([...document.fonts].map((f) => f.load().then(() => null, () => f.family + ' ' + f.weight))).then((all) => ({ all: [...new Set([...document.fonts].map((f) => f.family.replaceAll('"', '')))], lost: all.filter(Boolean) }))`);
  ok('has its own letters', ['Compass Sans', 'Plot Mono', 'Figtree', 'Literata', 'Noto Serif Hebrew'].every((f) => faces.all.includes(f)) && !faces.lost.length, faces);

  // past the first pages, with a no to keeping this study anywhere else
  await app.ask('saveFromNow', false);
  await app.ask('keepSetting', 'welcomed', true);
  await app.ask('highlight', [43015005], 'amber');
  await app.close();

  app = await open();
  await app.says('Genesis', 60).catch(() => app.says('John', 5));
  const marks = await app.ask('highlights', 43015001, 43015027);
  ok('keeps what you mark', words(marks).includes('43015005'), marks);
  await wait(2500);
  await app.picture('2-reading');
  await app.press('Agents');
  await wait(4000);
  await app.picture('3-agents');
  await app.press('Ask');
  // the box to write in comes from the engine that runs the agents, so this says it started
  await app.says('Ask', 60);
  let box = false;
  for (let i = 0; i < 80 && !box; i++) {
    box = await app.see(`!!document.querySelector('.composer-tiptap, [contenteditable=true]')`);
    if (!box) await wait(500);
  }
  await app.picture('4-ask');
  ok('the engine that runs the agents is up', box, (await app.see('document.body.innerText')).slice(-400));
  await app.close();
} catch (e) {
  ok('got to the end', false, e instanceof Error ? e.message : String(e));
  await app?.picture('9-stopped').catch(() => undefined);
  await app?.close().catch(() => undefined);
} finally {
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
console.log(wrong ? `\n${wrong} not as it should be.` : '\nAll good.');
process.exit(wrong ? 1 : 0);
