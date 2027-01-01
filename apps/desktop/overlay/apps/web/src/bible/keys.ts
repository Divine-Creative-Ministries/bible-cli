/**
 * The engine's shortcuts, without the ones for a terminal, a diff, files and
 * branches. The rest of ours are in Room.tsx. The engine keeps its own whole
 * list: it looks things up in it by name when it moves to a new version.
 */
const NOT_OURS =
  /^(terminal|rightPanel|threadPanel|diff|preview|filePicker|projectSearch|pullRequest|editor|themeEditor|navigation|usage|theme|script)\.|^composer\.(host|cycleHost|workspace|branch|previousWorktree|mode)$|^chat\.(newLocal|newWithoutProject)$|^thread\.(copyReference|settle|pin|jump\.\d+)$|^commandPalette\.toggle$/;

const seen = new WeakMap<object, unknown>();
/** The same list for the same list, so nothing that reads it starts over. */
export function ourKeys<T extends ReadonlyArray<{ readonly command: string }>>(all: T): T {
  let mine = seen.get(all) as T | undefined;
  if (!mine) seen.set(all, (mine = all.filter((k) => !NOT_OURS.test(k.command)) as unknown as T));
  return mine;
}
