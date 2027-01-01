/**
 * The books by scholars an agent can read in here: the dictionary (dictionary.ts),
 * the study notes (study-bible.ts) and what each word means (meanings.ts). Their
 * files are beside the fonts in public/, copied there by scripts/library.mjs,
 * because all of them together are more than a Worker can carry.
 */
import type { Env } from './env.ts';

/**
 * A way to read one book's files. The ones somebody has read lately stay on a
 * shelf: what they hold, and never a read still going on, which belongs to
 * whoever asked for it. Of the big ones, whose names start with `big`, only
 * `kept` stay, since a Worker hasn't room for all of them.
 */
export function library(folder: string, big: string, kept: number) {
  const shelf = new Map<string, unknown>();
  return (env: Env) =>
    async (file: string): Promise<unknown> => {
      let got = shelf.get(file);
      if (got === undefined) {
        if (!env.ASSETS) throw new Error(`${folder} isn’t here`);
        const res = await env.ASSETS.fetch(`https://assets.local/${folder}/${file}`);
        if (!res.ok) throw new Error(`${folder}/${file} answered ${res.status}`);
        got = await res.json();
      }
      // the ones used last go last
      shelf.delete(file);
      shelf.set(file, got);
      const all = [...shelf.keys()].filter((k) => k.startsWith(big));
      if (all.length > kept) shelf.delete(all[0]!);
      return got;
    };
}

/** Which part of a long one this is, and how to ask for the next. */
export const partLine = (part: number, parts: number, again: string): string => (parts > 1 ? `Part ${part} of ${parts}.${part < parts ? ` For more, ask again with ${again} and part: ${part + 1}.` : ''}` : '');
