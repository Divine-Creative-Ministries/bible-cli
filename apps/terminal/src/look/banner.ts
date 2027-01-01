/** The logo with a few words beside it: what you see when you come in. */
import { inks } from './color.ts';
import { logo, LOGO_WIDTH } from './logo.ts';
import { isLight, room, say } from './print.ts';

/** Three lines fit beside it. Only the lines, where the window is too narrow for both. */
export function banner(beside: [string, string, string]): void {
  const ink = inks(isLight());
  say();
  if (room() < LOGO_WIDTH + 44) return beside.forEach((l) => say(l));
  logo(ink.mark.fg!, ink.needle.fg ?? null).forEach((l, i) => say(i ? `${l}   ${beside[i - 1]!}` : l));
}
