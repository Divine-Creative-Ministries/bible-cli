/**
 * The links readers voted for, held back until whoever's asking has looked at the
 * passage. Whoever sees the list first mostly finds what the list found, and the point
 * of all this is a reader who starts from the text. What the text itself shows, its own
 * wording coming back, never waits.
 *
 * A person at the command line asks for what they want and gets it. The tools an
 * assistant uses pass --wait until it has said what it saw, or that it was asked.
 */
export const WAIT = ['--wait', "hold back the links readers voted for, and say only how many there are"] as const;

/** Less than this is "I read it", and not something anyone saw. */
const SAW_LEAST = 60;

export interface Looked {
  what_you_see?: unknown;
  asked_for_links?: unknown;
}

/** The links can come: it has looked for itself, or the user asked for them. */
export const mayCome = ({ what_you_see, asked_for_links }: Looked): boolean => typeof what_you_see === 'string' || asked_for_links === true;

/** What's wrong with what it says it saw, if anything is. */
export function notLooking({ what_you_see }: Looked): string | undefined {
  if (typeof what_you_see !== 'string') return undefined;
  const said = what_you_see.trim();
  if (said.length >= SAW_LEAST && /\d/.test(said)) return undefined;
  return "'what_you_see' is what you saw in the passage yourself, in a few sentences with their verses: what's said twice, what changes, what's odd, what you can't explain. If the user asked for cross-references themselves, leave it out and set asked_for_links to true.";
}

/** How many wait, why, and what to do about it. */
function onTheLinks(waiting: number, where: string, ask = 'ask again'): string {
  const [are, they] = waiting === 1 ? ['link that readers voted for waits', 'it comes'] : ['links that readers voted for wait', 'they come'];
  return `${waiting} ${are} until you've looked for yourself. Read ${where} with read, and what's around it, then ${ask} with what_you_see: a few sentences on what you saw there, with their verses, and ${they}. If the user asked for cross-references themselves, ${ask} with asked_for_links: true.`;
}

/** The answer, and what to do about the links it kept back. */
export function withLinks(text: string, ask?: string): string {
  const said = JSON.parse(text) as { ref?: string; query?: string; links_waiting?: number };
  return said.links_waiting ? JSON.stringify({ ...said, on_the_links: onTheLinks(said.links_waiting, said.ref ?? said.query ?? 'it', ask) }) : text;
}
