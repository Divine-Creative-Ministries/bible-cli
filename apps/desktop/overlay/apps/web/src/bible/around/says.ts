/** A line about somebody or somewhere, for a list. */
import { lineOf, sureOfPlace, type Named, type Person } from '@bible-cli/facts';

export const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Who somebody was, or what a place was, and that nobody is sure where. */
export function saysOf(x: Named, all: readonly Person[]): string | undefined {
  const line = lineOf(x, all);
  if (x.what === 'person') return line ?? undefined;
  const sure = sureOfPlace(x);
  return `${upper(line!)}${sure > 1 ? '' : sure ? '. Nobody is sure where' : '. Nobody knows where'}`;
}
