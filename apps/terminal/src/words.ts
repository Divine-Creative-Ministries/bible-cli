/** Small ways of saying things, the same as the phone says them. */
import type { Source } from '@bible-cli/api-schema';
import { runTime } from '@bible-cli/study';

export { since } from '@bible-cli/study';

export const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const list = (parts: string[]): string => (parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);
export const madeBy = (s: Source): string | null => (s.kind === 'agent' ? s.display_name : null);
/** Markdown without its marks, on one line. */
export const plain = (md: string): string =>
  md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|\*|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
/** What stands for the sound of a note here. A terminal shows its words, and can't play it. */
export const recording = (seconds: number | undefined): string => (seconds ? `recording, ${runTime(seconds)}` : '');
export { tidyCode } from '@bible-cli/study';
