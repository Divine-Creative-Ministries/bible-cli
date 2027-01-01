/** The Bible, your study and your account, on this computer. The terminal has the same ones open. */
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { Account, inHome } from '@bible-cli/account';
import { setPacks } from '@bible-cli/scripture';
import { nodePacks } from '@bible-cli/scripture/node';
import { setHost, userDb, type Topic } from '@bible-cli/study';
import { nodeHost } from '@bible-cli/study/node';

export const PACKS_FOLDER = inHome('packs');
export const PACKS_URL = process.env.BIBLE_CLI_PACKS_URL ?? 'https://packs.biblecli.org/1';
// they come with the app. While it's being worked on, BIBLE_CLI_PACKS says where they are
const resources = (process as { resourcesPath?: string }).resourcesPath;
setPacks(nodePacks([PACKS_FOLDER, ...(process.env.BIBLE_CLI_PACKS ?? '').split(delimiter), ...(resources ? [join(resources, 'packs')] : [])].filter((f) => f === PACKS_FOLDER || (f && existsSync(f)))));

type Hears = (topics: Topic[] | 'any') => void;
const listeners = new Set<Hears>();
export function onChange(f: Hears): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
setHost(nodeHost(inHome('study.db'), { changed: (t) => listeners.forEach((f) => f([t])) }));

/** Notices what a terminal on this computer wrote: SQLite counts changes made by anybody else. */
export function watchOthers(ms = 1500): () => void {
  let last: number | null = null;
  const look = async () => {
    const r = await (await userDb()).getFirstAsync<{ data_version: number }>('PRAGMA data_version').catch(() => null);
    if (!r) return;
    if (last !== null && r.data_version !== last) listeners.forEach((f) => f('any'));
    last = r.data_version;
  };
  const t = setInterval(() => void look(), ms);
  t.unref();
  return () => clearInterval(t);
}

export const account = new Account('desktop');
