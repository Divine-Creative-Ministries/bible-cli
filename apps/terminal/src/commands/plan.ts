import { askLine, asksOn, guideDay, quizLines, type Plan } from '@bible-cli/api-schema';
import { isInstalled } from '@bible-cli/scripture';
import { advancePlan, createPlan, dayOf, deletePlan, getGuide, getPlan, listPlans, notesForPlan, onTo, planDay, planParts, planWords, portionName, readyAbout, readyDays, readyPlans, startReady, unitsOn, type PlanGuide } from '@bible-cli/study';
import { resolveScope } from '@divine-creative-ministries/bible-core';
import { lastPlace } from '../home.ts';
import { head, json, made, pair, paint, para, row, say } from '../look/print.ts';
import { catchUp, tell } from '../step.ts';
import { count, madeBy } from '../words.ts';
import { pick, Problem, read } from './args.ts';
import { onlyWords, openReader } from './open.ts';
import { passageData, printPassage } from './passage.ts';
import { remove } from './study.ts';

const dataOf = (p: Plan) => ({ id: p.id, ...brief(p) });
const brief = (p: Plan) => ({ name: p.name, scope: p.scope, pace: p.pace, read: p.cursor, chapters: p.units.length, ...planDay(p) });

/** What to know before a day's reading. */
function before(g: PlanGuide | null, day: number): void {
  const d = guideDay(g?.guide, day);
  if (d?.title) say(paint(d.title, 'bold'));
  if (d?.note) para(d.note);
}
/** What there is to do after it. The phone and the desktop app have somewhere to write it. */
function after(g: PlanGuide | null, day: number): void {
  const asks = asksOn(g?.guide, day);
  if (!asks.length) return;
  head('After you read');
  for (const a of asks) {
    row('·', askLine(a), 2);
    for (const q of quizLines(a)) row('', q, 2);
  }
}

/** All of one plan: what it's for, where you are, and its days. */
async function show(p: Plan, all: boolean | undefined): Promise<void> {
  const [g, notes] = await Promise.all([getGuide(p.id), notesForPlan(p.id)]);
  const { day, days } = planDay(p);
  const over = p.cursor >= p.units.length;
  const by = [madeBy(p.source) ? `Made by ${madeBy(p.source)}` : '', g?.by && g.by !== madeBy(p.source) ? `more from ${g.by}` : '', planWords(p)].filter(Boolean).join(' · ');
  say(paint(p.name, 'bold'));
  say(paint(by, 'dim'));
  const about = g?.guide.about ?? readyAbout(p);
  if (about) say(), para(about);
  head(over ? 'Finished' : `Day ${day} of ${days}`);
  if (!over) {
    before(g, day);
    say(paint(portionName(unitsOn(p, day)), 'ref'));
    after(g, day);
  }
  const parts = planParts(p);
  let shut = false;
  for (const part of parts) {
    const which = part.from === part.to ? `day ${part.from}` : `days ${part.from}–${part.to}`;
    const name = !part.name ? count(days, 'day') : part.name.toLowerCase() === which ? part.name : `${part.name}, ${which}`;
    const folded = !all && !!part.name && (over || day < part.from || day > part.to);
    // the ones that are only a name sit together
    if (!(folded && shut)) say();
    say(paint(name, folded ? 'dim' : 'bold'));
    shut = folded;
    if (folded) continue;
    for (let d = part.from; d <= part.to; d++) {
      const title = guideDay(g?.guide, d)?.title;
      const wrote = notes.some((n) => n.plan_day === d);
      row(`${over || d < day ? '✓' : d === day ? '›' : ' '} ${d}`, [portionName(unitsOn(p, d)), title, wrote ? 'you wrote here' : ''].filter(Boolean).join(' · '), 7);
    }
  }
  say();
  if (!all && parts.length > 1) pair('Every day of it', 'bible plan show --all');
  if (notes.length) pair('What you wrote', 'bible notes');
}

export async function plan(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { pace: { type: 'string' }, name: { type: 'string' }, plain: { type: 'boolean' }, all: { type: 'boolean' }, yes: { type: 'boolean', short: 'y' } });
  const [what, ...rest] = positionals;
  if (what === 'ready') {
    if (!rest[0]) {
      if (values.json) return json(readyPlans.map((p, i) => ({ number: i + 1, name: p.name, line: p.line, days: readyDays(p), ...(p.about ? { about: p.about } : {}) })));
      readyPlans.forEach((p, i) => {
        say(`${i ? '\n' : ''}${paint(`${i + 1}  ${p.name}`, 'bold')}`);
        row(count(readyDays(p), 'day'), p.line);
      });
      say();
      return pair('Start one', 'bible plan ready 1');
    }
    const p = readyPlans[Number(rest[0]) - 1];
    if (!p) throw new Problem(`There’s no plan ${rest[0]}. bible plan ready lists them, 1 to ${readyPlans.length}.`);
    made({ plan: dataOf((await getPlan(await startReady(p.id)))!) });
    await tell();
    say(`${p.name}. Start with ${paint('bible plan next', 'ref')}.`);
    return;
  }
  if (what === 'new' || what === 'start') {
    const scope = rest.join(' ');
    if (!scope) throw new Problem('What do you want to read? Try bible plan new "Luke-Acts" --pace 2, or bible plan ready for one that’s ready.');
    try {
      resolveScope(scope);
    } catch {
      throw new Problem(`“${scope}” isn’t part of the Bible I know. Try a book, a range like Genesis-Exodus, or NT.`);
    }
    const pace = values.pace === undefined ? 1 : Number(values.pace);
    if (!Number.isInteger(pace) || pace < 1 || pace > 50) throw new Problem('--pace is how many chapters a day, from 1 to 50.');
    made({ plan: dataOf((await getPlan(await createPlan({ name: values.name ?? scope, scope, pace, start_date: dayOf(Date.now()) })))!) });
    await tell();
    say(`Made. Start with ${paint('bible plan next', 'ref')}.`);
    return;
  }
  // a number is one from the list as it was shown
  if (!rest[0]) await catchUp();
  const all = await listPlans();
  const going = all.filter((p) => p.cursor < p.units.length);
  if (what === 'remove') {
    const p = pick(all, rest[0], 'plan');
    return remove('plan', p.name, values.yes, () => deletePlan(p.id), { kind: 'plan', id: p.id });
  }
  if (what === 'show') {
    const p = rest[0] || !all.length ? pick(all, rest[0], 'plan') : (going[0] ?? all[0]!);
    if (!values.json) return show(p, values.all);
    const g = await getGuide(p.id);
    return json({ ...brief(p), made_by: madeBy(p.source), guide: g && { by: g.by, ...g.guide }, readings: Array.from({ length: planDay(p).days }, (_, i) => ({ day: i + 1, read: unitsOn(p, i + 1).map((u) => portionName([u])) })) });
  }
  if (what === 'next' || what === 'done') {
    const p = rest[0] ? pick(all, rest[0], 'plan') : going[0];
    if (!p) throw new Problem('There’s no plan under way. Start one with bible plan new John');
    const g = await getGuide(p.id);
    const { day } = planDay(p);
    let done = false;
    const finish = async () => {
      await advancePlan(p.id, p.pace);
      done = true;
      const now = (await listPlans()).find((x) => x.id === p.id)!;
      made({ plan: dataOf(now) });
      return now.cursor >= now.units.length ? `That’s all of ${p.name}.` : `Done. Next time: ${planDay(now).today.join(', ')}.`;
    };
    if (what === 'done') {
      say(await finish());
      after(g, day);
      await tell();
      return;
    }
    const unit = p.units[p.cursor];
    if (!unit) throw new Problem(`You’ve read all of ${p.name}.`);
    // in the translation you were last reading
    const last = (await lastPlace())?.translation;
    const translation = last && isInstalled(last) ? last : 'BSB';
    const today = p.units.slice(p.cursor, p.cursor + p.pace);
    if (values.json) return json({ plan: dataOf(p), guide: guideDay(g?.guide, day) ?? null, readings: await Promise.all(today.map((u) => passageData(translation, u.start, u.end))) });
    if (values.plain || onlyWords()) {
      before(g, day);
      for (const u of today) await printPassage(translation, u.start, u.end);
      return after(g, day);
    }
    // part of a chapter opens where it starts
    await openReader({ book: Math.floor(unit.start / 1e6), chapter: Math.floor(unit.start / 1000) % 1000, verse: Math.max(1, unit.start % 1000), translation }, {
      plan: {
        name: `${p.name}, day ${day}`,
        done: finish,
        next: (book, chapter) => {
          const to = onTo(p, day, book * 1000 + chapter)?.next;
          return to ? { label: portionName([to]), start: to.start % 1000 ? to.start : to.start + 1 } : null;
        },
      },
    });
    if (done) after(g, day);
    return;
  }
  if (what) throw new Problem(`bible plan doesn’t know “${what}”. It has show, next, done, ready, new and remove.`);
  if (values.json) return json(all.map(brief));
  if (!all.length) {
    say('No reading plans yet.');
    head('Start one');
    pair('Some that are ready', 'bible plan ready');
    pair('A book', 'bible plan new John');
    pair('Two chapters a day', 'bible plan new "Luke-Acts" --pace 2');
    return;
  }
  all.forEach((p, i) => {
    const { day, days, today } = planDay(p);
    const over = p.cursor >= p.units.length;
    say(`${i ? '\n' : ''}${paint(`${i + 1}  ${p.name}`, 'bold')}`);
    row(over ? 'Finished' : `Day ${day} of ${days}`, over ? count(p.units.length, 'chapter') : today.join(', '));
  });
  say();
  if (going.length) pair('Read today’s', 'bible plan next');
  pair('See all of one', `bible plan show${all.length > 1 ? ' 1' : ''}`);
}
