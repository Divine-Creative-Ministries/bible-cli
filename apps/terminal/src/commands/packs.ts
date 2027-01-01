/** The other translations, the Greek and Hebrew, and the links between passages. Each is fetched once and works offline after that. */
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { isInstalled, PACKS, type PackId } from '@bible-cli/scripture';
import { fetchPack } from '@bible-cli/scripture/node';
import { PACKS_FOLDER, PACKS_URL } from '../home.ts';
import { json, paint, pair, say } from '../look/print.ts';
import { fit, pad } from '../look/width.ts';
import { Problem, read } from './args.ts';

/** The dictionaries behind word study and the Septuagint are only in the apps so far: they aren't on the server, and nothing here reads them. */
const ids = (Object.keys(PACKS) as PackId[]).filter((id) => id !== 'words' && id !== 'lxx' && id !== 'helps');
/** The ones that don't come with the program. The phone has search by meaning from the start; here it's fetched like the rest. */
export const OPTIONAL = ids.filter((id) => id !== 'BSB');

/** One that didn't come. What's here already still works. */
export class NotFetched extends Problem {}
const why = (e: unknown, title: string): string => {
  const { code, message } = e as NodeJS.ErrnoException;
  if (code === 'ENOSPC') return `There isn’t enough room on this computer for ${title}.`;
  // ours already say which one and what happened. Node says only “fetch failed”
  return message?.startsWith(title) ? message : `${title} couldn’t be downloaded. Check your connection, then try again.`;
};

/** How far along, on one row however narrow the window: drawn over in place, so it mustn't wrap. */
export function progress(title: string, done: number, room: number): string {
  const percent = `${Math.round(done * 100)}%`.padStart(5);
  const bar = Math.min(24, room - 34 - percent.length);
  if (bar < 8) return pad(fit(title, room - percent.length - 1), Math.min(34, room - percent.length)) + percent;
  const on = Math.round(done * bar);
  return `${pad(fit(title, 32), 34)}${paint('█'.repeat(on), 'mark')}${paint('░'.repeat(bar - on), 'dim')}${percent}`;
}

export async function packs(args: string[]): Promise<void> {
  const { values, positionals } = read(args, {});
  const [what, ...rest] = positionals;
  const named = (): PackId[] =>
    rest.length === 1 && rest[0] === 'all'
      ? ids
      : rest.map((r) => {
          const id = ids.find((i) => i.toLowerCase() === r.toLowerCase());
          if (!id) throw new Problem(`There’s no pack called “${r}”. They’re ${ids.join(', ')}.`);
          return id;
        });
  if (what === 'get') {
    const want = named();
    if (!want.length) throw new Problem(`Which one? ${ids.join(', ')}, or all.`);
    for (const id of want.filter((i) => !isInstalled(i))) {
      let shown = -1;
      const show = (done: number) => {
        const percent = Math.round(done * 100);
        if (!process.stdout.isTTY || percent === shown) return;
        shown = percent;
        process.stdout.write(`\r\x1b[2K${progress(PACKS[id].title, done, (process.stdout.columns || 80) - 1)}`);
      };
      show(0);
      try {
        await fetchPack(id, PACKS_FOLDER, PACKS_URL, show);
      } catch (e) {
        throw new NotFetched(why(e, PACKS[id].title));
      } finally {
        if (process.stdout.isTTY) process.stdout.write('\r\x1b[2K');
      }
      say(`${PACKS[id].title}: ready.`);
    }
    return say(want.length > 1 ? 'All here.' : isInstalled(want[0]!) ? `${PACKS[want[0]!].title} is here.` : '');
  }
  if (what === 'remove') {
    for (const id of named()) {
      if (id === 'BSB') throw new Problem('The BSB comes with Bible CLI, so it stays.');
      rmSync(join(PACKS_FOLDER, PACKS[id].file), { force: true });
      say(`${PACKS[id].title}: removed.`);
    }
    return;
  }
  if (what) throw new Problem(`bible packs doesn’t know “${what}”. It has get and remove.`);
  if (values.json) return json(ids.map((id) => ({ id, title: PACKS[id].title, megabytes: PACKS[id].sizeMB, here: isInstalled(id) })));
  say();
  for (const id of ids) say(`${paint(pad(id, 12), 'ref')}${pad(fit(PACKS[id].title, 32), 34)}${paint(isInstalled(id) ? 'here' : `${PACKS[id].sizeMB} MB`, 'dim')}`);
  say();
  const next = ids.find((i) => !isInstalled(i));
  if (next) pair('Get one', `bible packs get ${next}`), pair('Get them all', 'bible packs get all');
}
