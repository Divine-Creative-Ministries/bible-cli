/** What opens the databases: whichever driver is there, the answers are the same. */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { builtIn } from '../src/db/built-in.js';
import { loadDriver, noDriver } from '../src/db/driver.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bible-driver-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const Own = builtIn();

describe.skipIf(!Own)('Node’s own SQLite, where the optional packages were left out', () => {
  const drivers = { usual: loadDriver(), own: Own! };
  /** The same work with each, and what came of it: an answer, or what it said was wrong. */
  const both = (work: (D: typeof Own & object, file: string) => unknown) =>
    Object.entries(drivers).map(([name, D]) => {
      try {
        return { got: JSON.parse(JSON.stringify(work(D, path.join(dir, `${name}.db`)) ?? null)) as unknown };
      } catch (e) {
        return { kind: (e as Error).constructor.name, text: (e as Error).message };
      }
    });
  const same = (work: Parameters<typeof both>[0]) => {
    const [usual, own] = both(work);
    expect(own).toEqual(usual);
    return own!;
  };

  it('writes, reads and searches like the one we ship', () => {
    same((D, file) => {
      const db = new D(file);
      db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, text TEXT, n REAL); CREATE VIRTUAL TABLE f USING fts5(text);');
      const put = db.prepare('INSERT INTO t (text, n) VALUES (?, ?)');
      db.transaction(() => ['בְּרֵאשִׁית', 'λόγος', 'living water'].forEach((w, i) => (put.run(w, i / 2), db.prepare('INSERT INTO f VALUES (?)').run(w))))();
      db.close();
    });
    const read = (D: typeof Own & object, file: string) => new D(file, { readonly: true, fileMustExist: true });
    same((D, file) => read(D, file).prepare('SELECT * FROM t ORDER BY id').all());
    same((D, file) => read(D, file).prepare('SELECT text FROM t WHERE id = ? OR n = ?').get(2, 1));
    same((D, file) => [read(D, file).prepare('SELECT 1 FROM t WHERE id = 99').get() === undefined]);
    same((D, file) => [...read(D, file).prepare('SELECT id, text FROM t WHERE id > ?').iterate(1)]);
    same((D, file) => read(D, file).prepare("SELECT rowid, snippet(f, 0, '[', ']', '…', 5) s FROM f WHERE f MATCH ?").all('water'));
    same((D, file) => read(D, file).prepare('SELECT id, text AS words FROM t').columns().map((c) => c.name));
    same((D, file) => read(D, file).pragma('table_info(t)'));
  });
  it('puts nothing in when one part of it goes wrong', () => {
    const left = same((D, file) => {
      const db = new D(file);
      try {
        db.transaction(() => {
          db.prepare('INSERT INTO t (id, text) VALUES (50, ?)').run('half');
          throw new Error('no');
        })();
      } catch {
        // as it should
      }
      return db.prepare('SELECT COUNT(*) n FROM t').get();
    });
    expect(left).toEqual({ got: { n: 3 } });
  });
  it('can’t be written to through a file that’s open for reading, and goes wrong by the same name', () => {
    const go = (sql: string) => (D: typeof Own & object, file: string) => {
      const s = new D(file, { readonly: true }).prepare(sql);
      return s.reader ? s.all() : s.run();
    };
    for (const sql of ["INSERT INTO t (text) VALUES ('x')", 'DELETE FROM t RETURNING id', 'DROP TABLE t']) expect(same(go(sql))).toEqual({ kind: 'SqliteError', text: 'attempt to write a readonly database' });
    expect(same((D, file) => new D(file, { readonly: true }).prepare('SELECT nope FROM t'))).toMatchObject({ kind: 'SqliteError', text: 'no such column: nope' });
    expect(same((D, file) => new D(file, { readonly: true }).prepare('SELECT * FROM f WHERE f MATCH ?').all('"'))).toMatchObject({ kind: 'SqliteError' });
    expect(same((D) => new D(path.join(dir, 'not-there.db'), { readonly: true, fileMustExist: true }))).toMatchObject({ text: 'unable to open database file' });
    expect(fs.existsSync(path.join(dir, 'not-there.db'))).toBe(false);
  });
  it('doesn’t answer half a question', () => {
    const on = (sql: string, ...given: string[]) => (D: typeof Own & object, file: string) => new D(file, { readonly: true }).prepare(sql).all(...given);
    expect(same(on('SELECT 1 a; SELECT 2 b'))).toEqual({ kind: 'RangeError', text: 'The supplied SQL string contains more than one statement' });
    expect(same(on('SELECT id FROM t WHERE id = ? OR text = ?', '1'))).toEqual({ kind: 'RangeError', text: 'Too few parameter values were provided' });
    expect(both(on('SELECT id FROM t WHERE id = :id')).every((r) => 'text' in r)).toBe(true);
    // none of these is a second one, or something to fill in
    for (const sql of ['SELECT 1 a;', 'SELECT 1 a; -- and ? so on; on', "SELECT '?;:x' a, \"text\" FROM t; /* ; */ ", "SELECT json_extract('{\"a\":1}', '$.a') a", "SELECT '{\"a\":1}' ->> '$.a' a"]) expect(same(on(sql)), sql).toHaveProperty('got');
  });
  it('waits for another command that’s writing, and says what really went wrong', () => {
    const waits = (D: typeof Own & object, file: string) => new D(file, { readonly: true }).pragma('busy_timeout');
    expect(same(waits)).toEqual({ got: [{ timeout: 5000 }] });
    // SQLite has let go of it by itself by the time it goes wrong
    expect(both((D, file) => {
      const db = new D(file);
      db.transaction(() => (db.exec('ROLLBACK'), db.prepare('SELECT nope')))();
    }).map((r) => r.text)).toEqual(['no such column: nope', 'no such column: nope']);
  });
  it('is remembered where nothing else runs, until there’s something else to try', () => {
    const home = fs.mkdtempSync(path.join(dir, 'home-'));
    const marker = path.join(home, '.bible-cli', '.native-driver.json');
    const script = `import { loadDriver, driverInfo } from ${JSON.stringify(path.join(import.meta.dirname, '../src/db/driver.ts'))}; loadDriver(); console.log(driverInfo().name);`;
    const run = (more: Record<string, string> = {}) => spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { encoding: 'utf8', cwd: path.join(import.meta.dirname, '..'), env: { PATH: process.env.PATH, HOME: home, ...more } }).stdout.trim();
    expect(run()).toBe('better-sqlite3');
    const was = JSON.parse(fs.readFileSync(marker, 'utf8')) as { entry: string; version: string };
    const v12 = createRequire(import.meta.url);
    const tried = `${was.entry}@${was.version} ${v12.resolve('better-sqlite3-v12')}@${(v12('better-sqlite3-v12/package.json') as { version: string }).version}`;
    const own = { driver: 'node:sqlite', abi: process.versions.modules, node: process.version, entry: tried, version: 'x' };
    fs.writeFileSync(marker, JSON.stringify(own));
    expect(run()).toBe('node:sqlite');
    for (const other of [{ node: 'v20.0.0' }, { entry: tried.replace('@', '@9') }]) {
      fs.writeFileSync(marker, JSON.stringify({ ...own, ...other }));
      expect(run()).toBe('better-sqlite3');
    }
  });
  it('tells a query that reads from one that writes', () => {
    for (const [sql, reads] of [['SELECT 1', true], ['-- a note\n/* and\n another */ with a as (select 1) select * from a', true], ['DELETE FROM t RETURNING id', false], ['INSERT INTO t (text) VALUES (1) RETURNING id', false]] as const) expect(new Own!(path.join(dir, 'own.db')).prepare(sql).readonly, sql).toBe(reads);
  });
  it('says nothing about being experimental', () => {
    const r = spawnSync(process.execPath, ['--import', 'tsx', path.join(import.meta.dirname, '../src/cli.ts'), 'doctor'], { encoding: 'utf8', env: { ...process.env, BIBLE_CLI_DATA: dir, BIBLE_CLI_SQLITE_DRIVER: 'node:sqlite' } });
    expect(r.stderr).toBe('');
    expect(r.stdout).toMatch(/sqlite driver +SQLite [\d.]+, from Node itself/);
  });
});

describe('no driver at all', () => {
  it('says which package to put back, and never to rebuild one that isn’t there', () => {
    const none = noDriver([], 20);
    expect(none).toContain('--include=optional');
    expect(none).toContain('Node 22.16 or newer');
    expect(none).not.toContain('rebuild');
    // v13 can't be built for Node 20
    expect(noDriver(['better-sqlite3', 'better-sqlite3-v12'], 20)).toContain("'npm rebuild better-sqlite3-v12 --build-from-source'");
    expect(noDriver(['better-sqlite3', 'better-sqlite3-v12'], 22)).toContain("'npm rebuild better-sqlite3 --build-from-source'");
    expect(noDriver(['better-sqlite3-v12'], 22)).toContain("'npm rebuild better-sqlite3-v12 --build-from-source'");
  });
  it('is a sentence on the way out, before anything is downloaded', () => {
    const r = spawnSync(process.execPath, ['--import', 'tsx', path.join(import.meta.dirname, '../src/cli.ts'), 'passage', 'John 3:16'], { encoding: 'utf8', env: { ...process.env, BIBLE_CLI_DATA: path.join(dir, 'empty'), BIBLE_CLI_NO_AUTO_DOWNLOAD: '0', BIBLE_CLI_RELEASE_BASE: 'http://127.0.0.1:9', BIBLE_CLI_SQLITE_DRIVER: 'no-such-driver' } });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/^error: BIBLE_CLI_SQLITE_DRIVER='no-such-driver' could not be loaded/);
    expect(r.stderr).not.toMatch(/\n\s+at |Downloading/);
  });
});

it('asks for nothing the oldest Node it runs on would refuse', () => {
  const root = path.join(import.meta.dirname, '..');
  const { dependencies, engines } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { dependencies: Record<string, string>; engines: { node: string } };
  const least = /^>=(20)\.(\d+)$/.exec(engines.node)!.slice(1).map(Number) as [number, number];
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')) as { packages: Record<string, { engines?: { node?: string }; dependencies?: Record<string, string>; optional?: boolean }> };
  // everything that has to be there, and what those need in turn
  const need = Object.keys(dependencies);
  for (const name of need) for (const n of Object.keys(lock.packages[`node_modules/${name}`]?.dependencies ?? {})) if (!need.includes(n)) need.push(n);
  // “^18 || ^20 || >=21”: one of them has to let the oldest in
  const letsIn = (range: string) =>
    range.split('||').some((r) => {
      const [, how, major, minor] = /^\s*(>=|\^|~)?\s*(\d+)(?:\.(\d+))?/.exec(r) ?? [];
      if (!major) return r.trim() === '*';
      const [a, b] = [Number(major), Number(minor ?? 0)];
      return a === least[0] ? b <= least[1] : how === '>=' && a < least[0];
    });
  expect(['*', '>=18', '>= 0.8', `>=20.${least[1]}`, '^18 || ^20 || >= 21', '20.x || 22.x', `>=20.${least[1] + 1}`, '>=22', '>=22.12.0', '^22', '^18'].map(letsIn)).toEqual([true, true, true, true, true, true, false, false, false, false, false]);
  expect(need.length).toBeGreaterThan(20);
  expect(need.filter((name) => !letsIn(lock.packages[`node_modules/${name}`]?.engines?.node ?? '*'))).toEqual([]);
});
