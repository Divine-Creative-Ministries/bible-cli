/** Printed output: what every command that isn't full screen writes with. */
import { inks, styled, type Inks, type Style } from './color.ts';
import type { RichLine } from './rich.ts';
import { forScreen, lines, pad, width } from './width.ts';

let light = false;
let ink: Inks = inks(false);
export const setLight = (yes: boolean) => {
  light = yes;
  ink = inks(yes);
};
export const isLight = () => light;
export const paint = (text: string, how: keyof Inks): string => styled(forScreen(text), ink[how]);
export const paintWith = (text: string, s: Style): string => styled(forScreen(text), s);

/** Wide enough to read, never wider than the window. A program isn't given lines at all. */
export const room = (): number => (program ? 2000 : Math.min(process.stdout.columns ?? 80, 96));

/** Colors are the only codes that ever go out in what's printed, whoever's words are in it. */
// eslint-disable-next-line no-control-regex
export const safe = (line: string): string => line.replace(/\x1b(?!\[[\d;]*m)/g, '␛').replace(/[\x00-\x08\x0b-\x1a\x1c-\x1f\x7f-\x9f]/g, '');
const buffer: string[] = [];
/** With --json what goes out is one thing a program can read, whatever the command has to say: its words, and what it made or changed. */
let program: { said: string[]; made: Record<string, unknown>; told?: true } | null = null;
export const forProgram = () => void (program ??= { said: [], made: {} });
export const made = (what: Record<string, unknown>) => void (program && Object.assign(program.made, what));
export const say = (line = '') => void (program?.said ?? buffer).push(line);
export function flush(): void {
  if (buffer.length) process.stdout.write(`${safe(buffer.join('\n'))}\n`);
  buffer.length = 0;
}
/** What was said so far, for somebody who's about to be asked something. With --json it goes beside what the program reads. */
export function flushForYou(): void {
  flush();
  if (program?.said.length) process.stderr.write(`${safe(program.said.splice(0).join('\n'))}\n`);
}
/** The end of a command that went well. */
export function finish(): void {
  if (program && !program.told) {
    // eslint-disable-next-line no-control-regex
    const said = program.said.join('\n').replace(/\x1b\[[\d;]*m/g, '').trim();
    json({ ...program.made, said });
  }
  flush();
}

export const head = (text: string) => (say(), say(paint(text, 'bold')));
/** A paragraph, wrapped, hanging from `indent`. */
export function para(text: string, { indent = 0, how }: { indent?: number; how?: keyof Inks } = {}): void {
  for (const l of lines(text, Math.max(20, room() - indent))) {
    const t = text.slice(l.start, l.end).trimEnd();
    say(' '.repeat(indent) + (how ? paint(t, how) : forScreen(t)));
  }
}
/** A name in the margin and text beside it. The name goes above when there's no room for both. */
export function row(name: string, text: string, col = 16, how: keyof Inks = 'ref'): void {
  if (room() < col + 24 || width(name) >= col) {
    say(paint(name, how));
    para(text, { indent: 2 });
    return;
  }
  const rows = lines(text, room() - col).map((l) => forScreen(text.slice(l.start, l.end).trimEnd()));
  rows.forEach((t, i) => say((i ? ' '.repeat(col) : paint(name, how) + ' '.repeat(col - width(name))) + t));
}
/** What something is, and what to type for it. */
export const pair = (what: string, type: string, col = 26) => say(`${width(what) < col ? pad(forScreen(what), col) : `${forScreen(what)}  `}${paint(type, 'ref')}`);

/** Rich text: a report, or what an agent wrote. */
export const rich = (ls: RichLine[], indent = 0) => ls.forEach((l) => say(' '.repeat(indent) + l.map((r) => (r.as === 'italic' ? paintWith(r.text, { italic: true }) : r.as ? paint(r.text, r.as) : forScreen(r.text))).join('').trimEnd()));

export function json(value: unknown): void {
  if (program) program.told = true;
  buffer.push(JSON.stringify(value, null, 2).replace(/[\x7f-\x9f]/g, (c) => `\\u00${c.charCodeAt(0).toString(16)}`));
}
