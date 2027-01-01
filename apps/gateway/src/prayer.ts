/** What's kept of a prayer besides its words: the days it was prayed, when it was answered, and how. Nothing else has any of it, not even a note that was a prayer once. */
type Raw = Record<string, unknown>;

export interface OfPrayer {
  /** the first one first */
  prayed: string[];
  answered_on: string | null;
  answer: string | null;
}
export const ofPrayer = (d: Raw): OfPrayer => ({
  prayed: Array.isArray(d.prayed) ? (d.prayed as string[]) : [], answered_on: typeof d.answered_on === 'string' ? d.answered_on : null, answer: typeof d.answer === 'string' ? d.answer : null,
});

/** as much of an answer as a list says, like the start of a note */
const START = 280;
/** A note the way an agent is told of it. A list says how often a prayer was prayed, and from when to when. One that's read by itself has every day. */
export function prayerTold(d: Raw, whole: boolean): Raw {
  const { prayed: _, answered_on: _on, answer: _how, ...rest } = d;
  if (d.type !== 'prayer') return rest;
  const { prayed: days, answered_on, answer } = ofPrayer(d);
  return {
    ...rest, ...(days.length ? { prayed: { times: days.length, first: days[0], last: days.at(-1), ...(whole ? { days } : {}) } } : {}),
    answered_on, ...(answer ? { answer: whole ? answer : answer.slice(0, START) } : {}),
  };
}
