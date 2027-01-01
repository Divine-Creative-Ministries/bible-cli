/** Asking an agent about the Bible: any of the ones on this computer, with any model they have. */
import { modelName, type About, type Choice } from '@bible-cli/agents';
import type { Engine } from '@bible-cli/agents/node';
import { passageName, quote, type TranslationId } from '@bible-cli/scripture';
import { listQuestions, talksHere, type TalkHere } from '@bible-cli/study';
import { newEngine } from '../engine/connect.ts';
import { settle, unsettled } from '../engine/install.ts';
import { setUp } from '../engine/setup.ts';
import { Talk } from '../engine/talk.ts';
import { lastPlace } from '../home.ts';
import { flush, isLight, json, paint, pair, para, rich, room, row, say } from '../look/print.ts';
import { reportLines } from '../look/report.ts';
import { markdown } from '../look/rich.ts';
import { run, type View } from '../screen/app.ts';
import { Chat, readAnswer, type ChatStart } from '../screen/chat.ts';
import type { About as Reading } from '../screen/reader.ts';
import { keepInStep, tell } from '../step.ts';
import { since } from '../words.ts';
import { passage, pick, Problem, read } from './args.ts';
import { type, yes } from './prompt.ts';

type Where = NonNullable<ChatStart['about']>;

/** From the reader: what you've chosen goes along with the question. */
export const talkAbout = (changed: () => void) => (question: string, a: Reading): View =>
  new Chat({ engine: newEngine(), question, about: { ref: passageName(a.start, a.end), translation: a.translation, text: a.text, anchors: [{ start: a.start, end: a.end }] }, changed });

async function whereAbout(anchors: Array<{ start: number; end: number }>, question?: string): Promise<Where | null> {
  if (!anchors.length) return question ? { ref: '', translation: '', text: '', question, anchors } : null;
  const translation: TranslationId = (await lastPlace())?.translation ?? 'BSB';
  const text = (await Promise.all(anchors.map(async (a) => `${anchors.length > 1 ? `${passageName(a.start, a.end)}: ` : ''}${await quote(translation, a.start, a.end)}`))).join('\n');
  return { ref: anchors.map((a) => passageName(a.start, a.end)).join(', '), translation, text, anchors, ...(question ? { question } : {}) };
}

async function chat(from: Omit<ChatStart, 'changed'>): Promise<void> {
  let view!: Chat;
  const step = keepInStep((text) => view.news(text));
  view = new Chat({ ...from, changed: step.changed });
  try {
    await run(view, isLight());
  } finally {
    await step.end();
  }
}

/** The one named, the one chosen last, or the first that's ready. */
async function choose(engine: Engine, said: string | undefined): Promise<Choice> {
  await engine.settle();
  if (said !== undefined) {
    const c = engine.match(said);
    if (!c) throw new Problem(`There’s no model called “${said}” here. See the ones there are with bible ask --models`);
    return engine.choose(c);
  }
  const c = engine.chosen() ?? (engine.ready[0] && engine.usual(engine.ready[0]));
  if (!c) throw new Problem('There’s no agent ready on this computer. Set one up with bible ask --set-up claude');
  return c;
}

export async function ask(args: string[]): Promise<void> {
  const { values, positionals } = read(args, {
    on: { type: 'string', multiple: true },
    question: { type: 'string', short: 'q' },
    model: { type: 'string', short: 'm' },
    models: { type: 'boolean' },
    'set-up': { type: 'string' },
    talks: { type: 'boolean' },
    talk: { type: 'string' },
    plain: { type: 'boolean' },
    yes: { type: 'boolean', short: 'y' },
  });
  let question = positionals.join(' ').trim();
  if (values.talks) return listTalks(!!values.json);
  const before = values.talk === undefined ? undefined : await talkSaid(values.talk);

  let about: Where | null = null;
  if (values.question !== undefined) {
    const board = await listQuestions();
    const q = pick([...board.researching, ...board.inbox, ...board.answered], values.question, 'question');
    question ||= q.text;
    about = await whereAbout(q.anchors, q.id);
  } else about = await whereAbout((values.on ?? []).map(passage));

  const full = !values.plain && !values.json && !!process.stdin.isTTY && !!process.stdout.isTTY && process.env.TERM !== 'dumb';
  const engine = newEngine();
  if (values.models || values['set-up'] !== undefined || values.model !== undefined || !full) {
    await settle(await unsettled().then((u) => ({ engine: u.engine, consent: u.consent && full })), values.yes);
    await engine.open();
  }
  try {
    if (values.models) return await listModels(engine, !!values.json);
    if (values['set-up'] !== undefined) return await makeReady(engine, values['set-up']);
    if (full) {
      const choice = values.model === undefined ? null : await choose(engine, values.model);
      engine.close();
      return await chat({ engine: newEngine(), about, question: question || undefined, choice, ...(before ? { resume: before } : {}) });
    }
    const choice = await choose(engine, values.model);
    if (!question) throw new Problem('What do you want to ask? bible ask "What does abide mean?" --on "John 15:4"');
    await printed(engine, choice, question, about, !!values.json, before && { ...before, itsOwn: values.model === undefined });
  } finally {
    engine.close();
  }
}

/** One question, answered on the page: for a script, or a window that can't be drawn on. */
async function printed(engine: Engine, choice: Choice, question: string, about: About | null, asJson: boolean, before?: TalkHere & { itsOwn: boolean }): Promise<void> {
  let begun = false;
  const talk = new Talk(engine, choice, () => begun && show(false));
  const quiet = asJson || !process.stderr.isTTY;
  const shown = new Set<string>();
  if (before) {
    talk.resume(before, before.itsOwn);
    await talk.there();
    // it's been read already
    talk.entries().forEach((e) => shown.add(e.id));
  }
  const who = engine.find(talk.choice);
  if (!who) throw new Problem('The agent you had that talk with isn’t ready on this computer. Go on with another one: bible ask --talk … --model NAME');
  const { agent, model } = who;
  begun = true;
  // steps go beside the answer, not in it, so what's saved to a file is only the answer
  function show(over: boolean): void {
    const all = talk.entries();
    all.forEach((e, i) => {
      if (shown.has(e.id) || (!over && i === all.length - 1 && e.kind !== 'step')) return;
      if (e.kind === 'step' && e.state !== 'now') {
        shown.add(e.id);
        if (!quiet) process.stderr.write(`${paint(`· ${e.text}`, 'dim')}\n`);
      } else if ((e.kind === 'said' && !e.aside) || e.kind === 'report') {
        shown.add(e.id);
        if (asJson) return;
        say();
        rich(e.kind === 'report' && e.shown ? reportLines(e.shown.report.blocks, e.shown.passages, room()) : markdown(e.text, room()));
        flush();
      }
    });
  }
  const stop = () => void talk.halt().finally(() => process.exit(130));
  process.once('SIGINT', stop);
  await talk.send(question, about);
  for (;;) {
    await talk.rest();
    const w = talk.wants();
    if (!w) break;
    const here = !asJson && !!process.stdin.isTTY && !!process.stdout.isTTY;
    if (w.kind === 'leave') {
      if (here) say(), para(`${agent.name} wants to ${w.what}.`, { how: 'bold' }), para(w.detail);
      await talk.leave(w.id, here && (await yes('Let it, this once?')) ? 'yes' : 'no');
    }
    else if (here) {
      const answers: Record<string, unknown> = {};
      for (const q of w.questions) {
        say(q.question);
        q.options.forEach((o, i) => say(`${paint(String(i + 1), 'ref')}  ${o.label}`));
        while (answers[q.id] === undefined) answers[q.id] = readAnswer(q, await type('› ')) ?? undefined;
      }
      await talk.answer(w.id, answers);
    } else {
      await talk.halt();
      throw new Problem(`${agent.name} asked you something, and there’s nobody here to answer: ${w.questions[0]!.question}`);
    }
  }
  process.off('SIGINT', stop);
  show(true);
  talk.end();
  await tell();
  const all = talk.entries();
  all.splice(0, all.findLastIndex((e) => e.kind === 'you'));
  const bad = all.find((e) => e.kind === 'notice' && e.bad);
  const it = talk.last();
  const reports = all.flatMap((e) => (e.kind === 'report' ? [e.shown?.report ?? e.text] : []));
  if (!it && !reports.length) throw new Problem(bad?.kind === 'notice' ? bad.text : `${agent.name} didn’t answer.`);
  if (asJson) return json({ question, answer: it?.answer ?? null, reports, agent: agent.name, model: model.name, talk: talk.id });
  if (process.stderr.isTTY) process.stderr.write(`\n${paint(`${modelName(agent, model)}. Go on with bible ask --talk 1`, 'dim')}\n`);
}

async function listModels(engine: Engine, asJson: boolean): Promise<void> {
  await engine.settle();
  const now = engine.chosen();
  if (asJson) return json({ using: now, agents: engine.agents.map(({ id, name, ready, why, models }) => ({ id, name, ready, why, models: ready ? models.map((m) => ({ id: m.slug, name: m.name, levels: m.levels?.list.map((l) => l.id) ?? [] })) : [] })) });
  for (const a of engine.ready) {
    say();
    say(paint(a.name, 'bold'));
    for (const m of a.models) {
      const using = now?.instanceId === a.id && now.model === m.slug;
      row(`${using ? '█' : ' '} ${m.name}`, using ? 'using now' : m.slug, 34, using ? 'ref' : 'bold');
    }
  }
  const rest = engine.agents.filter((a) => !a.ready && (a.installed || a.canInstall));
  if (rest.length) {
    say();
    say(paint(engine.ready.length ? 'Not ready' : 'You can set one of these up', 'bold'));
    rest.forEach((a) => row(`  ${a.name}`, a.why ?? '', 34, 'bold'));
  }
  say();
  if (engine.ready.length) pair('Use one', 'bible ask "…" --model NAME');
  if (rest.length) pair('Set one up', `bible ask --set-up ${rest[0]!.name.toLowerCase().split(' ')[0]}`);
}
async function makeReady(engine: Engine, name: string): Promise<void> {
  await engine.settle();
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const a = engine.agents.find((x) => flat(x.name).startsWith(flat(name)) || flat(x.id).startsWith(flat(name)));
  if (!a || !name) throw new Problem(`Which one? ${engine.agents.map((x) => x.name).join(', ')}.`);
  if (a.ready) return say(`${a.name} is ready. Ask it with bible ask --model ${flat(a.name)}`);
  const done = await setUp(engine, a.id);
  engine.choose(engine.usual(done));
}
/** By its number in the list, or by the id a script was given. */
async function talkSaid(said: string): Promise<TalkHere> {
  const all = await talksHere();
  return all.find((t) => t.id === said) ?? pick(all, said, 'talk');
}
async function listTalks(asJson: boolean): Promise<void> {
  const all = await talksHere();
  if (asJson) return json(all);
  if (!all.length) return say('No talks on this computer yet. Start one with bible ask');
  all.slice(0, 20).forEach((t, i) => {
    row(String(i + 1), t.title, 4);
    say(`    ${paint([t.agent, since(t.at)].filter(Boolean).join(' · '), 'dim')}`);
  });
  say();
  pair('Go on with one', 'bible ask --talk 1');
}
