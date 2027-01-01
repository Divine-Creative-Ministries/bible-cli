/** What a day may come to, for one connection and for everyone. */
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { allow, type Env } from '../src/env.ts';
import { Finder, PIECES_A_DAY, SIZE } from '../src/find.ts';
import { A_DAY, add, roomToday, type Count, type Counted } from '../src/limits.ts';

const DAY = 86_400_000;
const T = 1_800_000_000_000;

describe('one count', () => {
  it('goes up to the limit and no further', () => {
    let c: Count | null = null;
    for (let i = 0; i < 3; i++) c = add(c, 1, 3, T + i);
    expect(c).toEqual({ n: 3, until: T + DAY });
    expect(add(c, 1, 3, T + 5)).toBeNull();
  });
  it('starts again a day after the first one, not the last', () => {
    const c = add(add(null, 1, 2, T), 1, 2, T + DAY - 1);
    expect(add(c, 1, 2, T + DAY - 1)).toBeNull();
    expect(add(c, 1, 2, T + DAY)).toEqual({ n: 1, until: T + 2 * DAY });
  });
  it('refuses what doesn’t fit, and still takes what does', () => {
    const c = add(null, 80, 100, T);
    expect(add(c, 30, 100, T)).toBeNull();
    expect(add(c, 20, 100, T)?.n).toBe(100);
  });
});

/** The counters as they are at Cloudflare, without the disk. */
function counters(fail?: (name: string) => Error | null) {
  const counts = new Map<string, Count>();
  const env = {
    SESSION_SECRET: 'x'.repeat(32),
    METER: {
      idFromName: (name: string) => name,
      get: (name: string) => ({
        take: async (n: number, most: number) => {
          const broken = fail?.(name);
          if (broken) throw broken;
          const next = add(counts.get(name) ?? null, n, most, Date.now());
          if (next) counts.set(name, next);
          return !!next;
        },
      }),
    },
  } as unknown as Env;
  return { env, counts, everyone: (what: Counted) => counts.get(`everyone:${what}`)?.n ?? 0 };
}
const times = async (n: number, ask: () => Promise<boolean>) => {
  let yes = 0;
  for (let i = 0; i < n; i++) if (await ask()) yes++;
  return yes;
};

describe('what a day may come to', () => {
  afterEach(() => void vi.restoreAllMocks());

  it('stops one connection, and nobody else', async () => {
    const { env, everyone } = counters();
    expect(await times(A_DAY.codes.each + 50, () => roomToday(env, 'codes', '203.0.113.7'))).toBe(A_DAY.codes.each);
    expect(await roomToday(env, 'codes', '203.0.113.8')).toBe(true);
    // what was refused isn't held against everyone
    expect(everyone('codes')).toBe(A_DAY.codes.each + 1);
    // and each thing has a count of its own
    expect(await roomToday(env, 'accounts', '203.0.113.7')).toBe(true);
  });
  it('stops a crowd too, and says so in the log without saying who', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { env } = counters();
    let n = 0;
    expect(await times(A_DAY.codes.all + 20, () => roomToday(env, 'codes', `2001:db8:0:${n++ >> 6}`))).toBe(A_DAY.codes.all);
    expect(log).toHaveBeenCalledTimes(20);
    expect(JSON.stringify(log.mock.calls)).not.toContain('2001');
  });
  it('counts bytes by how many there are', async () => {
    const { env } = counters();
    expect(await roomToday(env, 'bytes', 'a', A_DAY.bytes.each - 10)).toBe(true);
    expect(await roomToday(env, 'bytes', 'a', 11)).toBe(false);
    expect(await roomToday(env, 'bytes', 'a', 10)).toBe(true);
  });
  it('never writes down whose connection it is', async () => {
    const { env, counts } = counters();
    await roomToday(env, 'codes', '203.0.113.7');
    expect([...counts.keys()].join(' ')).not.toContain('203.0');
    expect(counts.size).toBe(2);
  });
  it('lets people in when it’s broken, and not when it’s swamped', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await roomToday(counters(() => new Error('down')).env, 'codes', 'a')).toBe(true);
    expect(await roomToday(counters(() => Object.assign(new Error('busy'), { overloaded: true })).env, 'codes', 'a')).toBe(false);
  });
  it('can be made smaller, larger, or taken away', async () => {
    const with_ = (DAY_LIMITS?: string) => ({ ...counters().env, DAY_LIMITS }) as Env;
    const yes = async (limits?: string) => {
      const env = with_(limits);
      return times(A_DAY.codes.each * 2 + 1, () => roomToday(env, 'codes', 'a'));
    };
    expect(await yes('0.01')).toBe(A_DAY.codes.each / 100);
    expect(await yes('2')).toBe(A_DAY.codes.each * 2);
    expect(await yes('0')).toBe(A_DAY.codes.each * 2 + 1);
    // a slip of the hand doesn't turn them off
    for (const wrong of ['off', '-1', undefined]) expect(await yes(wrong)).toBe(A_DAY.codes.each);
  });
});

describe('so many a minute', () => {
  it('goes by the connection, or by the account', async () => {
    const limit = vi.fn(async () => ({ success: false }));
    expect(await allow({ limit }, new Request('https://my.biblecli.org/', { headers: { 'CF-Connecting-IP': '203.0.113.7' } }))).toBe(false);
    expect(await allow({ limit }, 'usr_1')).toBe(false);
    expect(limit.mock.calls).toEqual([[{ key: '203.0.113.7' }], [{ key: 'usr_1' }]]);
    expect(await allow(undefined, 'usr_1')).toBe(true);
  });
});

describe('what the search model reads for one account', () => {
  afterEach(() => void vi.useRealTimers());

  const db = new DatabaseSync(':memory:');
  const sql = {
    exec(q: string, ...args: never[]) {
      const rows = args.length || /^\s*(SELECT|PRAGMA|DELETE|UPDATE|INSERT)/.test(q) ? db.prepare(q).all(...args) : (db.exec(q), []);
      return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  } as unknown as SqlStorage;
  db.exec('CREATE TABLE study (type TEXT, id TEXT, data TEXT); CREATE TABLE items (id TEXT, kind TEXT); CREATE TABLE questions (id TEXT)');

  it('stops for the day at the limit, still finds by words, and goes on the next day', async () => {
    vi.useFakeTimers({ now: T });
    const asked: string[][] = [];
    const ai = { run: async (_: string, { input }: { input: string[] }) => (asked.push(input), { data: input.map(() => ({ embedding: Array.from({ length: SIZE }, (_, i) => (i % 7) + 1) })) }) };
    const finder = new Finder(sql, (f) => f(), ai as unknown as Env['AI'], (_kind, id) => ({ title: `Note ${id}`, body: 'The vine and the branches' }) as never, () => true, () => true);
    finder.prepare();
    // nearly a day's worth has been read already
    db.prepare('INSERT INTO find_read (day, n) VALUES (?, ?)').run(Math.floor(T / DAY), PIECES_A_DAY - 2);
    for (let i = 0; i < 5; i++) db.prepare("INSERT INTO study (type, id, data) VALUES ('note', ?, '{}')").run(`n${i}`);

    await finder.catchUp();
    expect(asked.flat()).toHaveLength(2);
    expect(finder.next()).toBe((Math.floor(T / DAY) + 1) * DAY); // not every twenty seconds until then

    const found = await finder.find('branches', ['note']);
    expect(found.hits).toHaveLength(5);
    expect(asked.at(-1)).toHaveLength(1); // the question itself is always read
    expect(found.byMeaning).toBe(true);

    vi.setSystemTime(T + DAY);
    await finder.catchUp();
    expect(asked.flat()).toHaveLength(2 + 1 + 3);
    expect(finder.next()).toBeNull();
  });
});
