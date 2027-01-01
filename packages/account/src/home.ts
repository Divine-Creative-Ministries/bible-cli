/**
 * Where Bible CLI keeps things on a computer. The public `bible` command already
 * keeps its Scripture databases here, and the desktop app uses the same folder,
 * so there's one study and one sign-in however you open it.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { DeviceKind } from '@bible-cli/api-schema';
import { Account } from './account.ts';
import type { Keeps, Kept } from './kept.ts';

export const homeFolder = (): string => process.env.BIBLE_CLI_HOME ?? join(homedir(), '.bible-cli');
export const inHome = (...parts: string[]): string => join(homeFolder(), ...parts);

export class AccountFile implements Keeps {
  constructor(readonly path = inHome('account.json')) {}

  /** Read fresh every time: the terminal and the desktop app share it. */
  read(): Partial<Kept> {
    if (!existsSync(this.path)) return {};
    try {
      return JSON.parse(readFileSync(this.path, 'utf8')) as Partial<Kept>;
    } catch {
      return {};
    }
  }

  write(change: Partial<Kept>): Partial<Kept> {
    const now = { ...this.read(), ...change };
    mkdirSync(join(this.path, '..'), { recursive: true, mode: 0o700 });
    const next = `${this.path}.${process.pid}`;
    try {
      writeFileSync(next, `${JSON.stringify(now, null, 2)}\n`, { mode: 0o600 });
      chmodSync(next, 0o600);
      renameSync(next, this.path); // never half a file
    } finally {
      rmSync(next, { force: true });
    }
    return now;
  }
}

/** What the owner's other devices call this one. The computer's own name often has a person's name in it, so it isn't used. */
export function computerLabel(): string {
  if (process.platform === 'win32') return 'Windows PC';
  if (process.platform !== 'darwin') return 'Linux computer';
  const out = spawnSync('/usr/sbin/system_profiler', ['SPHardwareDataType'], { encoding: 'utf8', timeout: 4000 }).stdout ?? '';
  return out.match(/Model Name: (.+)/)?.[1]?.trim().slice(0, 40) ?? 'Mac';
}

/** Signed in on a computer, in a file only its user can read. */
export class ComputerAccount extends Account {
  constructor(kind: Exclude<DeviceKind, 'phone'>, { file = new AccountFile(), url }: { file?: AccountFile; url?: string } = {}) {
    super(kind, { file, url, label: computerLabel });
  }
}
