import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type DatabaseT from 'better-sqlite3';
import { builtIn } from './built-in.js';

/**
 * Native-driver selection with a crash-proof probe.
 *
 * better-sqlite3 v13 ships bundled prebuilds that require newer glibc on some
 * Linux platforms; where they are incompatible the failure can be a hard
 * SIGSEGV at first database open — which an in-process try/catch can never
 * survive (this took down the CLI inside ChatGPT/Codex sandboxes, exit 139).
 * So the first run probes each candidate driver in a THROWAWAY CHILD PROCESS
 * and caches which one works; the parent only ever loads a driver that has
 * already proven itself. Cached per node-ABI in ~/.bible-cli.
 *
 * Both are optional dependencies: v13 wants Node 22 and the package runs on 20,
 * so as a required one it would stop a strict install there. Where neither is
 * installed, or neither runs, Node's own SQLite does (22.16 and newer).
 *
 * Override with BIBLE_CLI_SQLITE_DRIVER=better-sqlite3|better-sqlite3-v12|node:sqlite.
 */

const req = createRequire(import.meta.url);
const CANDIDATES = ['better-sqlite3', 'better-sqlite3-v12'];
const BUILT_IN = 'node:sqlite';

export class DriverError extends Error {}

interface Marker {
  driver: string;
  abi: string;
  node: string;
  entry: string; // resolved path of the probed binary's package entry; for Node's own, what was tried before it
  version: string;
}

function versionOf(pkg: string): string {
  try {
    return (req(`${pkg}/package.json`) as { version: string }).version;
  } catch {
    return 'unknown';
  }
}

function markerPath(): string {
  return path.join(os.homedir(), '.bible-cli', '.native-driver.json');
}

function installedAt(pkg: string): string | null {
  try {
    return req.resolve(pkg);
  } catch {
    return null; // the optional dependency was skipped
  }
}

function probeWorks(pkg: string): boolean {
  const entry = installedAt(pkg);
  if (!entry) return false;
  const code = `const D=require(${JSON.stringify(entry)});const d=new D(':memory:');d.prepare('SELECT 1 x').get();d.close();`;
  const r = spawnSync(process.execPath, ['-e', code], { stdio: 'ignore', timeout: 20000 });
  return r.status === 0;
}

function platformDetail(): string {
  let glibc = '';
  try {
    const rep = (process.report?.getReport() as { header?: { glibcVersionRuntime?: string } })?.header;
    if (rep?.glibcVersionRuntime) glibc = `, glibc ${rep.glibcVersionRuntime}`;
  } catch {
    // no report available
  }
  return `${process.platform}-${process.arch}, node ${process.version}${glibc}`;
}

let loaded: { name: string; ctor: typeof DatabaseT } | null = null;

/** Which driver is active (loads it if needed). Exposed for `bible doctor`. */
export function driverInfo(): { name: string; version: string } {
  loadDriver();
  const { name } = loaded!;
  return { name, version: name === BUILT_IN ? (process.versions.sqlite ?? 'unknown') : versionOf(name) };
}

/** What to do about having no driver. It only ever names a package to rebuild that's really there. */
export function noDriver(installed: string[], nodeMajor: number): string {
  const newer = `Node 22.16 or newer has SQLite built in, so updating Node is enough (https://nodejs.org)`;
  if (!installed.length) {
    return (
      `No SQLite driver is installed (${platformDetail()}). It's an optional dependency, and this install left those out. ${newer}. ` +
      `Or install again with it: 'npm install -g --include=optional @divine-creative-ministries/bible-cli'.`
    );
  }
  const rebuild = nodeMajor >= 22 && installed.includes('better-sqlite3') ? 'better-sqlite3' : installed.at(-1)!;
  return (
    `No working SQLite driver on this platform (${platformDetail()}). ` +
    `The ${installed.join(' and ')} binary doesn't run here, often because of an older glibc. ${newer}. ` +
    `Or rebuild it (needs python3, make and a C++ compiler): 'npm rebuild ${rebuild} --build-from-source'.`
  );
}

export function loadDriver(): typeof DatabaseT {
  if (loaded) return loaded.ctor;

  const forced = process.env.BIBLE_CLI_SQLITE_DRIVER;
  if (forced === BUILT_IN) {
    const ctor = builtIn();
    if (!ctor) throw new DriverError(`BIBLE_CLI_SQLITE_DRIVER='${BUILT_IN}' needs Node 22.16 or newer, and this is ${process.version}.`);
    loaded = { name: BUILT_IN, ctor };
    return ctor;
  }
  if (forced) {
    try {
      loaded = { name: forced, ctor: req(req.resolve(forced)) as typeof DatabaseT };
      return loaded.ctor;
    } catch (e) {
      throw new DriverError(`BIBLE_CLI_SQLITE_DRIVER='${forced}' could not be loaded: ${(e as Error).message.split('\n')[0]}`);
    }
  }

  // Fast path: a previously probed driver — but only when the marker refers
  // to the SAME binary (resolved path + version + node ABI). An npm upgrade,
  // rebuild, or a different installation sharing this home directory must
  // fall through to a fresh child-process probe, or a cached "works" verdict
  // could reintroduce the parent-process SIGSEGV this file exists to prevent.
  const mp = markerPath();
  const keep = (m: Marker): void => {
    try {
      fs.mkdirSync(path.dirname(mp), { recursive: true });
      fs.writeFileSync(mp, JSON.stringify(m));
    } catch {
      // caching is best-effort
    }
  };
  // what was tried before Node's own was: another set of binaries gets its own try
  const tried = CANDIDATES.map((pkg) => `${installedAt(pkg)}@${versionOf(pkg)}`).join(' ');
  try {
    const m = JSON.parse(fs.readFileSync(mp, 'utf8')) as Marker;
    if (m.driver === BUILT_IN && m.node === process.version && m.entry === tried) {
      const ctor = builtIn();
      if (ctor) {
        loaded = { name: BUILT_IN, ctor };
        return ctor;
      }
    }
    if (
      m.abi === process.versions.modules &&
      CANDIDATES.includes(m.driver) &&
      m.entry === req.resolve(m.driver) &&
      m.version === versionOf(m.driver)
    ) {
      loaded = { name: m.driver, ctor: req(m.entry) as typeof DatabaseT };
      return loaded.ctor;
    }
  } catch {
    // no/stale marker, or the cached driver disappeared — reprobe below
  }

  for (const pkg of CANDIDATES) {
    if (probeWorks(pkg)) {
      keep({ driver: pkg, abi: process.versions.modules, node: process.version, entry: req.resolve(pkg), version: versionOf(pkg) });
      loaded = { name: pkg, ctor: req(req.resolve(pkg)) as typeof DatabaseT };
      return loaded.ctor;
    }
  }

  const ctor = builtIn();
  if (ctor) {
    keep({ driver: BUILT_IN, abi: process.versions.modules, node: process.version, entry: tried, version: process.versions.sqlite ?? 'unknown' });
    loaded = { name: BUILT_IN, ctor };
    return ctor;
  }
  throw new DriverError(noDriver(CANDIDATES.filter(installedAt), Number(process.versions.node.split('.')[0])));
}
