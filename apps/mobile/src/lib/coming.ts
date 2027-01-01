/** How fast something large is coming, and how long it may still take. */

/** Goes by what came in the last quarter of a minute. A while when nothing did doesn't count. */
export function paceOf() {
  let marks: Array<{ at: number; all: number }> = [];
  let last = { at: 0, all: -1 };
  /** `all` is every byte so far. Gives MB a second once that's known, and whether anything came just now. */
  return (now: number, all: number): { pace: number | null; moving: boolean } => {
    if (all !== last.all) last = { at: now, all };
    if (now - last.at > 3000) marks = [];
    if (!marks.length || now - marks[marks.length - 1]!.at >= 900) marks.push({ at: now, all });
    marks = marks.filter((m) => now - m.at <= 15_000);
    const lately = [...marks].reverse().find((m) => now - m.at >= 1500) ?? marks[0];
    const moving = !!lately && all > lately.all;
    const first = marks[0];
    // a few seconds are too few to go by
    if (!first || now - first.at < 5000 || all <= first.all) return { pace: null, moving };
    return { pace: (all - first.all) / 1e6 / ((now - first.at) / 1000), moving };
  };
}

/** "About 35 min left", in steps that don't jump about. */
export function timeLeft(mb: number, pace: number): string {
  const minutes = mb / Math.max(0.001, pace) / 60;
  if (minutes < 1.5) return 'About a minute left';
  if (minutes < 10) return `About ${Math.round(minutes)} min left`;
  if (minutes < 58) return `About ${Math.round(minutes / 5) * 5} min left`;
  if (minutes < 600) {
    const halves = Math.round(minutes / 30);
    return `About ${Math.floor(halves / 2)}${halves % 2 ? '½' : ''} h left`;
  }
  return `About ${Math.round(minutes / 60)} h left`;
}

/** "58 MB", "4.2 GB" */
export const sizeOf = (mb: number): string => (mb >= 950 ? `${(mb / 1000).toFixed(1)} GB` : `${Math.max(1, Math.round(mb))} MB`);
/** "148 MB", and "1.24 GB", so it can be seen to grow. */
export const fineSize = (mb: number): string => (mb >= 1000 ? `${(mb / 1000).toFixed(2)} GB` : `${Math.floor(mb)} MB`);
