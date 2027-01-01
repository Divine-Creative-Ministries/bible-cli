/** `bible` on its own: the front door. Today's verse, and the place you stopped. */
import { arrived } from '@bible-cli/account';
import { dailyVerse, isInstalled, passageName, TRANSLATIONS } from '@bible-cli/scripture';
import { kvGet, lastHeard, listPlans, listQuestions, planDay } from '@bible-cli/study';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { account, lastPlace } from '../home.ts';
import { banner } from '../look/banner.ts';
import { head, json, paint, pair, row, say } from '../look/print.ts';
import { catchUp } from '../step.ts';
import { count } from '../words.ts';
import { read } from './args.ts';
import { here } from './prompt.ts';

declare const VERSION: string;
/** True once they've been through the first steps, and `begun` when they left them halfway. Either way those don't come up by themselves again. */
export const WELCOMED = 'terminal:welcomed';

const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four'];
/** What's really here, so it never promises Greek that hasn't been fetched. */
function offline(): string {
  const n = TRANSLATIONS.filter(isInstalled).length;
  const words = n === 1 ? 'One translation' : `${NUMBERS[n]} translations`;
  return `${words}${isInstalled('originals') ? ', Greek and Hebrew' : ''}. ${n > 1 || isInstalled('originals') ? 'All offline.' : 'It works offline.'}`;
}

export async function start(args: string[]): Promise<void> {
  const { values } = read(args, {});
  const welcomed = await kvGet<true | 'begun'>(WELCOMED);
  if (!values.json && here() && !welcomed) return (await import('./welcome.ts')).welcome([]);
  const step = await catchUp();
  const [today, place, last, plans, board] = await Promise.all([dailyVerse('BSB'), lastPlace(), lastHeard(), listPlans(), listQuestions()]);
  const open = board.inbox.length + board.researching.length;
  const plan = plans.find((p) => p.cursor < p.units.length);
  const at = place && passageName(place.book * 1e6 + place.chapter * 1000 + place.verse);
  const heard = last && !last.shut ? passageName(last.book * 1e6 + last.chapter * 1000 + last.verse) : null;
  if (values.json) {
    return json({
      version: VERSION,
      today: { ref: passageName(today.start, today.end), text: today.text, translation: 'BSB' },
      stopped: at,
      heard,
      questions_open: open,
      plan: plan ? { name: plan.name, ...planDay(plan) } : null,
      signed_in: account.signedIn,
    });
  }
  banner([`${paint('Bible CLI', 'bold')} ${paint(VERSION, 'dim')}`, paint(offline(), 'dim'), `${paint('Try', 'dim')} bible John 3:16`]);

  head('Light for today');
  row(passageName(today.start, today.end), today.text);

  for (const a of step?.arrived ?? []) say(), say(paint(arrived(a), 'mark'));

  if (place || heard || open || plan) {
    head('Pick up where you stopped');
    if (place && at) pair(at, `bible open ${byBookNum.get(place.book)!.name}`);
    if (heard) pair(`${heard}, listening`, 'bible listen');
    if (open) pair(`${count(open, 'question')} open`, 'bible questions');
    if (plan) pair(`${plan.name}, day ${planDay(plan).day}`, 'bible plan next');
  } else {
    head('Start here');
    pair('Read', 'bible open John');
    pair('Follow a word', 'bible follow light');
    pair('Ask about something', 'bible ask');
    if (!account.signedIn) pair('Use your study here too', 'bible login');
  }
  if (welcomed === 'begun') pair('Finish setting up', 'bible welcome');
  say();
}
