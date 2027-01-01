/** What was typed after a command. */
import { parseArgs, type ParseArgsConfig } from 'node:util';
import { notThere } from '@bible-cli/api-schema';
import { asReference } from '@bible-cli/scripture';
import { parseRef, RefError } from '@divine-creative-ministries/bible-core';
import { forProgram } from '../look/print.ts';

/** Something the person can put right. Printed as it is, without a stack. */
export class Problem extends Error {}

type Options = NonNullable<ParseArgsConfig['options']>;
export function read<T extends Options>(args: string[], options: T) {
  let it;
  try {
    it = parseArgs({ args, options: { ...options, json: { type: 'boolean' } } as T & { json: { type: 'boolean' } }, allowPositionals: true, allowNegative: true });
  } catch (e) {
    throw new Problem(e instanceof Error ? e.message.split('. ')[0]! + '.' : String(e));
  }
  if ((it.values as { json?: boolean }).json) forProgram();
  return it;
}

export function passage(text: string): { start: number; end: number } {
  let at;
  try {
    at = parseRef(text);
  } catch (e) {
    throw new Problem(e instanceof RefError ? e.message : `“${text}” isn’t a passage. Try John 15:5, or Psalm 23.`);
  }
  const wrong = notThere(at);
  if (wrong) throw new Problem(wrong);
  return { start: at.start, end: at.end };
}
/** Takes a passage off the front of the words: `John 3:16 rest of it`. */
export function passageFirst(words: string[]): { at: { start: number; end: number }; rest: string[] } | null {
  for (let n = Math.min(5, words.length); n > 0; n--) {
    const text = words.slice(0, n).join(' ');
    if (asReference(text)) return { at: passage(text), rest: words.slice(n) };
  }
  return null;
}
/** "2" from a numbered list that was just printed. Anything that changes what it finds has to look before taking in what's new, or 2 may be something else by then. */
export function pick<T>(list: T[], n: string | undefined, what: string): T {
  const it = list[Number(n) - 1];
  if (!n || !/^\d+$/.test(n) || !it) throw new Problem(list.length ? `Which ${what}? Give its number, from 1 to ${list.length}.` : `There’s no ${what} yet.`);
  return it;
}
