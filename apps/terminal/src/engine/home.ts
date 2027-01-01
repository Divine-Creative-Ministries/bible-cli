/**
 * The engine: T3 Code's open-source server, which knows how to run the agents
 * people already have (Claude, Codex, Grok, OpenCode and others) with their own
 * sign-ins. We use its published build as it is, so what it learns, we get by
 * changing one version number.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { FOLDER } from '@bible-cli/agents/node';

export const LOG = join(FOLDER, 'engine.log');
/** One file for each open window, so the engine knows when it can stop. */
export const IN_USE = join(FOLDER, 'in-use');

const require = createRequire(import.meta.url);
/** The launcher npm installed beside this, and the version it's for. */
export function launcher(): { file: string; version: string } {
  const at = require.resolve('t3/package.json');
  const { version, bin } = JSON.parse(readFileSync(at, 'utf8')) as { version: string; bin: { t3: string } };
  return { file: join(dirname(at), bin.t3), version };
}

const CAN = ['darwin-arm64', 'linux-arm64', 'linux-x64', 'win32-arm64', 'win32-x64'];
export const runsHere = (): boolean => CAN.includes(`${process.platform}-${process.arch}`);

/** The program itself, once it's here. One that T3 Code already downloaded for somebody is as good as ours. */
export function program(): string | null {
  const { version } = launcher();
  for (const home of [FOLDER, join(homedir(), '.t3')]) {
    const dir = join(home, 'runtime', 'versions', version);
    const file = join(dir, process.platform === 'win32' ? 't3.exe' : 't3');
    if (existsSync(join(dir, '.install-complete')) && existsSync(file)) return file;
  }
  return null;
}
