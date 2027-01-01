/** What agents changed in your study, and what you can still bring back after it was deleted. */
import type { Deletable } from '@bible-cli/api-schema';
import { daysLeft, deleteForGood, editsHere, putBackDeleted, recentlyDeleted, STANDS, undoEdit } from '@bible-cli/study';
import { json, paint, pair, para, row, say } from '../look/print.ts';
import { fit } from '../look/width.ts';
import { stopLinks } from '../links.ts';
import { catchUp, tell } from '../step.ts';
import { count, madeBy, plain, since } from '../words.ts';
import { pick, read } from './args.ts';
import { yes } from './prompt.ts';

/** `bible agents changes`: the last 30 days of them. */
export async function changes(asJson: boolean | undefined): Promise<void> {
  await catchUp();
  const all = await editsHere();
  if (asJson) return json(all);
  if (!all.length) return para('No agent has changed anything. Ask one to highlight a verse, add to a note or mark a day read, and it’s listed here.');
  say();
  all.forEach((e, i) => {
    row(String(i + 1), e.title, 4);
    say(`    ${paint([madeBy(e.source), since(e.created_at), e.undone ? 'undone' : ''].filter(Boolean).join(' · '), 'dim')}`);
  });
  say();
  pair('Undo one, for 30 days', 'bible agents undo 1');
}
/** `bible agents undo 1` */
export async function undo(which: string | undefined, already: boolean | undefined): Promise<void> {
  // from the list as it was shown, before anything new comes in
  const e = pick(await editsHere(), which, 'change');
  if (e.undone) return say('That one’s undone already.');
  if (!(await yes(`Undo it? ${e.title}`, already))) return say('Nothing was changed.');
  say((await undoEdit(e.id)) ? 'Undone.' : STANDS);
  await tell();
}

const KIND: Record<Deletable, string> = { note: 'note', research: 'research', question: 'question', plan: 'plan' };

/** `bible deleted` */
export async function deleted(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { all: { type: 'boolean' }, yes: { type: 'boolean', short: 'y' } });
  const [what, which] = positionals;
  if (!what) await catchUp();
  const all = await recentlyDeleted();
  if (what === 'back') {
    const d = pick(all, which, 'deleted thing');
    if (!(await putBackDeleted(d.kind, d.id))) return say('It’s too late to put that back.');
    say(`Put back “${fit(plain(d.title), 60)}”.`);
    return tell().then(() => undefined);
  }
  if (what === 'erase') {
    const gone = values.all ? all : [pick(all, which, 'deleted thing')];
    if (!gone.length) return say('There’s nothing here.');
    const it = gone.length === 1 ? `“${fit(plain(gone[0]!.title), 60)}”` : `all ${gone.length}`;
    if (!(await yes(`Erase ${it} from all your devices? This can’t be undone.`, values.yes))) return say('Nothing was changed.');
    await deleteForGood(gone);
    say(gone.length === 1 ? 'Erased.' : `Erased ${gone.length}.`);
    await tell();
    const open = await stopLinks(4000);
    return open ? para(open) : undefined;
  }
  if (values.json) return json(all);
  if (!all.length) return para('Nothing here. Notes, reports, questions and plans you delete stay here for 30 days, in case you want them back.');
  say();
  para(`${count(all.length, 'thing')} you can still put back. Each is erased 30 days after it was deleted, and agents can’t read it.`);
  say();
  all.forEach((d, i) => {
    row(String(i + 1), fit(plain(d.title), 90), 4);
    say(`    ${paint([d.report ? 'report' : KIND[d.kind], d.by ? `deleted by ${d.by}` : '', daysLeft(d.left).toLowerCase()].filter(Boolean).join(' · '), 'dim')}`);
  });
  say();
  pair('Put one back', 'bible deleted back 1');
  pair('Erase it for good', 'bible deleted erase 1');
}
