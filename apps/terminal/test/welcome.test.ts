/** The first steps, with somebody at the keyboard: what they're asked, and the ways out of each. */
import { rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Option } from '../src/commands/menu.ts';

/** What they do at each question, in order: an option by its name, or what they type. Each says what was on offer. */
const will: string[] = [];
const asked: string[][] = [];
const next = (what: string[]): string => {
  asked.push(what);
  const does = will.shift();
  if (does === undefined) throw new Error(`Nobody said what to do at: ${what.join(' / ')}`);
  return does;
};
const pick = (options: readonly Option[]): number | null => {
  const does = next(options.map((o) => o.name));
  if (does === 'Esc') return null;
  const at = options.findIndex((o) => o.name === does);
  if (at < 0) throw new Error(`There’s no “${does}” in: ${options.map((o) => o.name).join(', ')}`);
  return at;
};
vi.mock('../src/commands/menu.ts', async (real) => ({
  ...(await real<object>()),
  menu: async (options: Option[]) => pick(options),
  tick: async (options: Option[], on: number[]) => (next(options.map((o, i) => `${on.includes(i) ? '■' : '□'} ${o.name}${o.more ? `: ${o.more}` : ''}`)), []),
}));
vi.mock('../src/commands/prompt.ts', async (real) => ({ ...(await real<object>()), here: () => true, typed: async (ask: string) => next([ask]) }));

const post = vi.hoisted(() => ({ sent: [] as string[], answer: null as null | ((secret: string) => unknown), refuse: null as null | Error, ways: [] as string[] }));
vi.mock('@bible-cli/account', async (real) => ({
  ...(await real<object>()),
  loginWays: async () => post.ways,
  emailCode: async (_: unknown, to: string) => {
    if (post.refuse) throw post.refuse;
    return post.sent.push(to), { try: `t${post.sent.length}`, expires_in: 600, ask: 'code' };
  },
  withCode: async (_: unknown, s: { try: string }, secret: string) => post.answer!(`${s.try} ${secret}`),
}));
const { GatewayError } = await import('@bible-cli/account');
const { PACKS } = await import('@bible-cli/scripture');
const { kvGet, kvSet } = await import('@bible-cli/study');
const { byEmail } = await import('../src/commands/login.ts');
const { isThat, needs, offer, OTHERS } = await import('../src/commands/connect.ts');
const { OPTIONAL, packs, progress } = await import('../src/commands/packs.ts');
const { start, WELCOMED } = await import('../src/commands/start.ts');
const { welcome } = await import('../src/commands/welcome.ts');
const { Left } = await vi.importActual<typeof import('../src/commands/prompt.ts')>('../src/commands/prompt.ts');
const { account, PACKS_FOLDER } = await import('../src/home.ts');
const { flush } = await import('../src/look/print.ts');
const { width } = await import('../src/look/width.ts');

// the build puts it in
vi.stubGlobal('VERSION', '0.0.0');
let out = '';
/** On one line, wherever it was broken to fit the window. */
const told = () => (flush(), out.replace(/\s+/g, ' '));
beforeEach(() => {
  out = '';
  will.length = asked.length = post.sent.length = 0;
  Object.assign(post, { answer: null, refuse: null, ways: [] });
  vi.spyOn(process.stdout, 'write').mockImplementation((s) => ((out += String(s)), true));
});
afterEach(() => vi.restoreAllMocks());

describe('an emailed code', () => {
  const wrong = (code: string, text: string) => () => Promise.reject(new GatewayError(text, 403, code));
  it('says what’s wrong with an address, and lets you leave it', async () => {
    will.push('bad-input', 'ruth@', '');
    expect(await byEmail(undefined)).toBeNull();
    expect(told()).toContain('“bad-input” isn’t a whole email address. It looks like name@example.com.');
    expect(told()).toContain('“ruth@” isn’t');
    expect(post.sent).toEqual([]);
    await expect(byEmail('bad-input')).rejects.toThrow('name@example.com');
  });
  it('can go to another address, or be sent again, from where it’s typed', async () => {
    post.answer = (got) => ({ is: 'in', got });
    will.push('rut@example.org', '', 'Use a different address', 'ruth@example.org', 'resend', 'Email me a new code', '123456');
    expect(await byEmail(undefined)).toEqual({ is: 'in', got: 't3 123456' });
    expect(post.sent).toEqual(['rut@example.org', 'ruth@example.org', 'ruth@example.org']);
    expect(told()).toContain('Wrong address, or no code? Press Enter by itself.');
    expect(asked[2]).toEqual(['Type the code', 'Email me a new code', 'Use a different address', 'Not now']);
  });
  it('can be left for later', async () => {
    for (const no of ['Not now', 'Esc']) {
      will.push('', no);
      expect(await byEmail('ruth@example.org')).toBeNull();
    }
  });
  it('asks for a new one once it ran out, and for none after too many wrong ones', async () => {
    post.answer = wrong('expired', 'That code doesn’t work any more. Get a new one.');
    will.push('123456', 'Not now');
    expect(await byEmail('ruth@example.org')).toBeNull();
    expect(asked.at(-1)).toEqual(['Email me a new code', 'Use a different address', 'Not now']);
    post.answer = wrong('too_many_guesses', 'Too many wrong codes for this address today.');
    will.push('123456', 'Not now');
    await byEmail('ruth@example.org');
    expect(asked.at(-1)).toEqual(['Use a different address', 'Not now']);
  });
  it('stays at the code when a new one can’t be sent, and at a wrong one', async () => {
    let n = 0;
    post.answer = (got) => {
      if (n++) return { is: 'in', got };
      post.refuse = new GatewayError('We’ve sent that address several codes already.', 429, 'too_many_codes');
      return wrong('wrong_code', 'That isn’t the code we sent.')();
    };
    will.push('111111', '', 'Email me a new code', '222222');
    // the one it was sent first still counts
    expect(await byEmail('ruth@example.org')).toEqual({ is: 'in', got: 't1 222222' });
    for (const text of ['That isn’t the code we sent.', 'several codes already']) expect(told()).toContain(text);
  });
});

describe('the first steps', () => {
  let server: Server | undefined;
  const PATH = process.env.PATH;
  beforeEach(async () => {
    process.env.PATH = '/nowhere';
    rmSync(PACKS_FOLDER, { recursive: true, force: true });
    await kvSet(WELCOMED, null);
  });
  afterEach(() => ((process.env.PATH = PATH), server?.close()));

  it('go on when a Bible can’t be fetched, and try again when you say so', async () => {
    const tries = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    will.push('Get them all', 'Try again', 'Go on without the rest', 'Not now', 'Nothing yet');
    await welcome([]);
    expect(tries).toHaveBeenCalledTimes(2);
    expect(told()).toContain('King James Version couldn’t be downloaded. Check your connection, then try again.');
    expect(told()).not.toContain('fetch failed');
    for (const title of ['Your study', 'Your agents', 'You’re ready.']) expect(told()).toContain(title);
    expect(await kvGet(WELCOMED)).toBe(true);
    tries.mockRestore();
    out = '';
    await start([]);
    expect(told()).toContain('Light for today');
    expect(told()).not.toContain('Finish setting up');
  });
  it('left halfway, can be picked up from the front page until they’re done', async () => {
    const menus = vi.spyOn(will, 'shift').mockImplementationOnce(() => {
      throw new Left();
    });
    await welcome([]);
    menus.mockRestore();
    expect(told()).toMatch(/The rest of this, any time +bible welcome/);
    for (let i = 0; i < 2; i++) {
      out = '';
      await start([]);
      expect(told()).toMatch(/Finish setting up +bible welcome/);
    }
    will.push('Not now', 'Not now', 'Nothing yet');
    await welcome([]);
    out = '';
    await start([]);
    expect(told()).not.toContain('Finish setting up');
    // doing it all again and leaving that halfway isn't something to finish
    vi.spyOn(will, 'shift').mockImplementationOnce(() => {
      throw new Left();
    });
    await welcome([]);
    expect(await kvGet(WELCOMED)).toBe(true);
  });
  it('says plainly what a server answered with instead of a Bible', async () => {
    server = createServer((_, res) => void res.writeHead(404).end()).listen(0);
    const real = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation((_, how) => real(`http://127.0.0.1:${(server!.address() as AddressInfo).port}`, how));
    await expect(packs(['get', 'KJV'])).rejects.toThrow('King James Version couldn’t be downloaded (HTTP 404).');
  });
  it('shows how far along it is on one row, in any window', () => {
    for (const id of OPTIONAL) for (let room = 10; room <= 120; room++) for (const done of [0, 0.06, 0.5, 1]) {
      const row = progress(PACKS[id].title, done, room);
      expect(width(row.replace(/\x1b\[[\d;]*m/g, '')), `${id} in ${room}`).toBeLessThanOrEqual(room);
      expect(row).toContain(`${Math.round(done * 100)}%`);
    }
    expect(progress('King James Version', 0.5, 79)).toMatch(/^King James Version {16}█{12}░{12} {2}50%$/);
    expect(progress('King James Version', 0.5, 39)).toMatch(/^King James Version +50%$/);
  });
});

describe('the agents here', () => {
  const claude = OTHERS.find((o) => o.id === 'claude')!;
  const gemini = OTHERS.find((o) => o.id === 'gemini')!;
  it('are known by the name they sign in under', () => {
    for (const [id, called] of [['claude', 'Claude Code (bible-cli)'], ['codex', 'Codex'], ['opencode', 'OpenCode'], ['gemini', 'Gemini CLI MCP Client'], ['grok', 'Grok']] as const) expect(OTHERS.filter((o) => isThat(o, called)).map((o) => o.id)).toEqual([id]);
    // those are the ones in a browser
    for (const called of ['Claude', 'Grok Bot', 'GrokBot', 'ChatGPT']) expect(OTHERS.filter((o) => isThat(o, called)), called).toEqual([]);
  });
  it('have it only while they’re on your account', () => {
    const mine = 'https://my/mcp';
    const had = { claude: mine, gemini: 'https://text/mcp' };
    expect(needs(claude, {}, mine, true, [])).toBe('it');
    expect(needs(claude, had, mine, true, ['Claude Code (bible-cli)'])).toBeNull();
    expect(needs(claude, had, mine, true, ['Claude', 'Grok'])).toBe('signing in');
    // nobody could look, so it isn't said to be off
    expect(needs(claude, had, mine, true, null)).toBeNull();
    expect(needs(gemini, had, mine, true, [])).toBe('study');
    expect(needs(gemini, had, 'https://text/mcp', false, null)).toBeNull();
  });
  it('are ticked when they were taken off, or never signed in', async () => {
    vi.spyOn(account, 'signedIn', 'get').mockReturnValue(true);
    vi.spyOn(account, 'refresh').mockResolvedValue(undefined as never);
    vi.spyOn(account, 'agents').mockResolvedValue([{ name: 'Claude Code (bible-cli)' }] as never);
    await kvSet('terminal:given', { claude: account.mcpUrl, gemini: account.mcpUrl });
    will.push('Enter', 'Enter');
    await offer([claude, gemini]);
    expect(asked[0]).toEqual(['□ Claude Code: has it', '■ Gemini: needs signing in']);
    vi.spyOn(account, 'agents').mockRejectedValue(new GatewayError('no network', null, 'offline'));
    await offer([claude, gemini]);
    expect(asked[1]).toEqual(['□ Claude Code: has it', '□ Gemini: has it']);
  });
});

describe('a question you can pass by', () => {
  it('takes Esc as well as Enter for nothing, and keeps the rest of what’s typed', async () => {
    const { typed } = await vi.importActual<typeof import('../src/commands/prompt.ts')>('../src/commands/prompt.ts');
    const real = { in: Object.getOwnPropertyDescriptor(process, 'stdin')!, out: process.stdout.isTTY };
    const keys = Object.assign(new PassThrough(), { isTTY: true, setRawMode: () => undefined });
    Object.defineProperty(process, 'stdin', { value: keys, configurable: true });
    process.stdout.isTTY = true;
    try {
      for (const [pressed, got] of [['ruth@example.org\r', 'ruth@example.org'], ['\r', ''], ['\x1b', ''], ['half\x1b', '']] as const) {
        const answer = typed('Your email address: ');
        keys.write(pressed);
        expect(await answer).toBe(got);
      }
    } finally {
      Object.defineProperty(process, 'stdin', real.in);
      process.stdout.isTTY = real.out;
    }
  });
});
