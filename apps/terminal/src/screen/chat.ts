/** Talking with an agent, full screen. */
import { modelName, type About, type Choice, type Question } from '@bible-cli/agents';
import type { Engine } from '@bible-cli/agents/node';
import type { Anchor, Source } from '@bible-cli/api-schema';
import { passagesFor } from '@bible-cli/scripture';
import { keepAnswer, parseTags, talksHere } from '@bible-cli/study';
import { settle, unsettled } from '../engine/install.ts';
import { setUp } from '../engine/setup.ts';
import { Talk, type Entry } from '../engine/talk.ts';
import { account } from '../home.ts';
import type { Page, Style } from '../look/color.ts';
import { reportLines } from '../look/report.ts';
import { markdown, set, type RichLine } from '../look/rich.ts';
import { lines, wrap } from '../look/width.ts';
import { count, since } from '../words.ts';
import { suspend, type Screen, type View } from './app.ts';
import { Field } from './field.ts';
import { bar, keys } from './frame.ts';
import type { Key } from './keys.ts';
import { Models } from './models.ts';

export interface ChatStart {
  engine: Engine;
  about?: (About & { anchors: Anchor[] }) | null;
  /** asked as soon as it opens */
  question?: string;
  choice?: Choice | null;
  resume?: { id: string; title: string };
  changed?: () => void;
}
const WIDEST = 84;
const BLINK_MS = 530;
const PAUSE_MS = 800;

type Drawn = Array<{ line: RichLine; tone?: 'soft' | 'bad' | 'you' }>;

export class Chat implements View {
  private field = new Field('', true);
  private talk: Talk | null = null;
  private engine: Engine;
  private about: ChatStart['about'];
  /** The first line in view, once you've scrolled. Until then your last question stays at the top and its answer grows under it. */
  private at: number | null = null;
  private top = 0;
  private tall = 0;
  private lit = true;
  private beat: ReturnType<typeof setInterval> | null = null;
  private said: { text: string; bad?: boolean } | null = null;
  private saidAt: ReturnType<typeof setTimeout> | null = null;
  private opening = true;
  /** the engine has been reached */
  private up = false;
  /** this view was closed */
  private over = false;
  /** A request for permission only hears keys once you've stopped typing: you may have been in the middle of a word. */
  private asking: { id: string; from: number } | null = null;
  private drawn = new Map<string, { of: string; room: number; lines: Drawn }>();
  private before: Array<{ id: string; title: string; agent: string; at: number }> = [];
  private answers: Record<string, unknown> = {};
  private kept = new Set<string>();
  private s!: Screen;

  constructor(private from: ChatStart) {
    this.engine = from.engine;
    this.about = from.about ?? null;
    if (from.question) this.field.set(from.question);
  }

  async start(s: Screen): Promise<void> {
    this.s = s;
    this.beat = setInterval(() => {
      if (!this.opening && !this.talk?.busy) return;
      this.lit = !this.lit;
      s.draw();
    }, BLINK_MS);
    this.before = this.from.resume ? [] : (await talksHere()).slice(0, 3);
    await this.getReady(!!this.from.question);
  }
  /** Starts the engine and finds who to ask. When it can't, it says why, and Enter tries again. */
  private async getReady(send: boolean): Promise<void> {
    this.opening = true;
    this.s.draw();
    try {
      const first = await unsettled();
      if (this.over) return;
      if (first.engine || first.consent) await this.s.lend(() => settle(first));
      await this.engine.open();
      this.engine.wire.onLost = () => void this.lost();
      let choice = this.from.choice ?? this.engine.chosen();
      if (!choice) {
        // the one you chose may only be a moment from ready
        await this.engine.settle();
        choice = this.engine.chosen() ?? (this.engine.ready.length === 1 ? this.engine.usual(this.engine.ready[0]!) : null);
      }
      // closed while it was getting ready: nothing is asked, and nothing opens
      if (this.over) return this.engine.close();
      this.up = true;
      this.opening = false;
      if (this.from.resume) {
        this.talk = new Talk(this.engine, choice ?? { instanceId: '', model: '' }, () => this.s.draw());
        this.talk.resume(this.from.resume, !this.from.choice);
        if (!this.engine.ready.length) this.pick('Set up an agent to go on with');
      } else if (choice) {
        this.use(choice);
        if (send) void this.send();
      } else this.pick(this.engine.ready.length ? 'Who do you want to ask?' : 'Set up an agent to ask');
      this.s.draw();
    } catch (e) {
      this.opening = false;
      if (this.over) return this.engine.close();
      this.say(e instanceof Error ? e.message : String(e), true, 0);
    }
  }
  ended(): void {
    this.over = true;
    if (this.beat) clearInterval(this.beat);
    if (this.saidAt) clearTimeout(this.saidAt);
    this.talk?.end();
    this.engine.close();
  }
  /** The engine was stopped or updated under us. */
  private async lost(): Promise<void> {
    if (this.over) return;
    const cut = !!this.talk?.busy;
    this.opening = true;
    this.answers = {};
    this.s.draw();
    try {
      await this.engine.again();
      if (this.over) return this.engine.close();
      this.talk?.again(cut);
    } catch (e) {
      this.say(e instanceof Error ? e.message : String(e), true, 0);
    }
    this.opening = false;
    this.s.draw();
  }

  private say(text: string, bad = false, ms = 5000): void {
    this.said = { text, bad };
    if (this.saidAt) clearTimeout(this.saidAt);
    if (ms) this.saidAt = setTimeout(() => ((this.said = null), this.s.draw()), ms);
    this.s.draw();
  }
  /** Something came from one of your other devices, or from an agent. */
  news(text: string): void {
    this.say(text, false, 8000);
  }

  private use(c: Choice): void {
    if (this.talk) this.talk.choice = c;
    else this.talk = new Talk(this.engine, c, () => this.s.draw());
  }
  private pick(title?: string): void {
    const first = !this.talk;
    this.s.open(
      new Models(this.engine, this.talk?.choice ?? null, (c) => {
        void this.picked(c).then((ok) => {
          if (ok && first && this.from.question && this.field.value === this.from.question) void this.send();
        });
      }, title),
    );
  }
  private async picked(c: Choice | { setUp: string }): Promise<boolean> {
    if (!('setUp' in c)) {
      this.use(this.engine.choose(c));
      this.s.draw();
      return true;
    }
    let trouble: string | null = null;
    await this.s.lend(async () => {
      try {
        this.use(this.engine.choose(this.engine.usual(await setUp(this.engine, c.setUp))));
      } catch (e) {
        trouble = e instanceof Error ? e.message : String(e);
      }
    });
    if (trouble) this.say(trouble, true, 12000);
    return !trouble;
  }

  // ------------------------------------------------------------------ keys

  private async send(): Promise<void> {
    const text = this.field.value.trim();
    // what's typed while it gets ready stays where it is
    if (this.opening) return;
    if (!this.up) return this.getReady(!!text);
    if (!text) return;
    if (!this.talk) return this.pick();
    this.field.set('');
    this.at = null;
    // the passage goes with the first question; after that it's known
    const about = this.talk.id ? null : (this.about ?? null);
    this.s.draw();
    if (await this.talk.send(text, about)) return;
    // what you typed comes back, and what went wrong is where you can see it
    if (!this.field.value) this.field.set(text);
    this.at = Infinity;
    this.s.draw();
  }
  /** Which report the last answer ended in, when it's one that isn't saved. */
  private report(): boolean {
    const all = this.talk?.entries() ?? [];
    const at = all.findLastIndex((e) => e.kind === 'report');
    return at >= 0 && !all.slice(at).some((e) => e.kind === 'you');
  }
  private async keep(): Promise<void> {
    if (!this.talk || this.talk.busy) return;
    if (this.report()) {
      this.field.set('Save that report.');
      return this.send();
    }
    const it = this.talk.last();
    if (!it) return;
    if (this.kept.has(it.answer)) return this.say('It’s already with your questions.');
    this.kept.add(it.answer);
    // the passage it was about, which a talk from before still says
    const on = this.talk.entries().findLast((e) => e.kind === 'you' && e.on) as Extract<Entry, { kind: 'you' }> | undefined;
    const anchors = this.about?.anchors ?? parseTags(on?.on?.replace(/, \w+$/, '') ?? '').anchors;
    const found = this.engine.find(this.talk.choice);
    const by: Source = { kind: 'agent', agent_id: 'terminal', display_name: found?.agent.name ?? 'An agent' };
    const first = this.talk.entries().filter((e) => e.kind === 'you').length === 1;
    const { already } = await keepAnswer({ question: first ? this.about?.question : null, text: it.question, anchors, body_md: it.answer, by });
    if (already) return this.say('It’s already with your questions.');
    this.from.changed?.();
    this.say('Kept with your questions, with its answer.');
  }

  async key(k: Key, s: Screen): Promise<void> {
    if (k.name === 'ctrl+c') return s.close();
    if (k.name === 'ctrl+z') return suspend(s);
    if (this.said) {
      this.said = null;
      s.draw();
    }
    const page = Math.max(1, s.canvas.height - 8);
    const wants = this.talk?.wants() ?? null;
    switch (k.name) {
      case 'pageup':
        return this.scroll(-page);
      case 'pagedown':
        return this.scroll(page);
      case 'shift+up':
      case 'ctrl+up':
        return this.scroll(-1);
      case 'shift+down':
      case 'ctrl+down':
        return this.scroll(1);
      case 'ctrl+o':
        if (this.up && !this.opening) this.pick();
        return;
      case 'ctrl+s':
        return this.keep();
      case 'esc':
        if (this.talk?.busy) {
          await this.talk.halt();
          return this.say('Stopped.');
        }
        return s.close();
    }
    if (wants && this.midWord(k)) return;
    if (wants?.kind === 'leave') {
      const say = ({ y: 'yes', a: 'always', n: 'no' } as const)[k.name.toLowerCase() as 'y'];
      if (say) await this.talk!.leave(wants.id, say);
      return;
    }
    if (k.name === 'enter') return wants?.kind === 'answer' ? this.reply(wants.id, wants.questions) : this.send();
    // with nothing typed on more than one line, up and down move through what's been said
    if ((k.name === 'up' || k.name === 'down') && !this.field.value.includes('\n')) return this.scroll(k.name === 'up' ? -1 : 1);
    if (this.field.key(k)) s.draw();
  }
  /** Whether this key was meant for what was being typed when an agent stopped to ask something. It's kept with the rest of it. */
  private midWord(k: Key): boolean {
    if (!this.asking || Date.now() >= this.asking.from) return false;
    this.asking.from = Date.now() + PAUSE_MS;
    this.s.draw();
    setTimeout(() => this.s.draw(), PAUSE_MS + 10);
    if (k.name !== 'enter') this.field.key(k);
    return true;
  }
  private scroll(by: number): void {
    this.at = Math.max(0, Math.min(Math.max(0, this.tall - this.room()), this.top + by));
    this.s.draw();
  }

  private open(questions: Question[]): Question | undefined {
    return questions.find((q) => !(q.id in this.answers));
  }
  private async reply(id: string, questions: Question[]): Promise<void> {
    const q = this.open(questions)!;
    const got = readAnswer(q, this.field.value);
    if (got === null) return this.say(q.options.length ? 'Type the number of one of these.' : 'Type your answer first.', true);
    this.answers[q.id] = got;
    this.field.set('');
    if (this.open(questions)) return this.s.draw();
    const answers = this.answers;
    this.answers = {};
    await this.talk!.answer(id, answers);
  }

  // ------------------------------------------------------------------ the page

  private lay(e: Entry, room: number): Drawn {
    const of = 'text' in e ? `${e.text}${'state' in e ? e.state : ''}` : '';
    const had = this.drawn.get(e.id);
    if (had?.of === of && had.room === room) return had.lines;
    let out: Drawn = [];
    if (e.kind === 'you') {
      out = [...wrap(e.text, room - 2).map((t, i): Drawn[number] => ({ line: [{ text: i ? '  ' : '› ', as: 'ref' }, { text: t, as: 'bold' }] })), ...(e.on ? [{ line: [{ text: `  ${e.on}`, as: 'ref' as const }] }] : [])];
    } else if (e.kind === 'said') out = markdown(e.text, room).map((line) => ({ line, ...(e.aside ? { tone: 'soft' as const } : {}) }));
    else if (e.kind === 'step') out = set([{ text: e.text }], room, '· ').map((line) => ({ line, tone: 'soft' as const }));
    else if (e.kind === 'notice') out = wrap(e.text, room).map((t) => ({ line: [{ text: t }], tone: e.bad ? ('bad' as const) : ('soft' as const) }));
    else {
      const inner = room - 2;
      const title = e.shown ? [[{ text: e.shown.report.title, as: 'bold' as const }], ...(e.shown.report.summary ? set([{ text: e.shown.report.summary, as: 'dim' }], inner) : []), []] : [];
      const body = e.shown ? [...title, ...reportLines(e.shown.report.blocks, e.shown.passages, inner)] : markdown(e.text, inner);
      out = body.map((line) => ({ line: [{ text: '▎ ', as: 'mark' as const }, ...line] }));
      // passages in translations the gateway left out may be on this computer
      if (e.shown && !had) void passagesFor(e.shown.report.blocks).then((p) => Object.assign(e.shown!.passages, { ...p, ...e.shown!.passages }));
    }
    this.drawn.set(e.id, { of, room, lines: out });
    return out;
  }

  private body(room: number): { all: Drawn; asked: number } {
    const out: Drawn = [];
    let last: Entry['kind'] | null = null;
    let asked = 0;
    for (const e of this.talk?.entries() ?? []) {
      // steps sit together; everything else has a line of space above it
      if (last && !(last === 'step' && e.kind === 'step')) out.push({ line: [] });
      if (e.kind === 'you') asked = out.length;
      out.push(...this.lay(e, room));
      last = e.kind;
    }
    return { all: out, asked };
  }
  private empty(room: number): Drawn {
    const out: Drawn = [];
    const soft = (t: string) => out.push(...wrap(t, room).map((x): Drawn[number] => ({ line: [{ text: x }], tone: 'soft' })));
    if (this.about?.ref) {
      out.push({ line: [{ text: `${this.about.ref}, ${this.about.translation}`, as: 'ref' }] });
      for (const l of set([{ text: this.about.text }], room - 2)) out.push({ line: [{ text: '▎ ', as: 'mark' }, ...l] });
      out.push({ line: [] });
      soft('This goes along with your question.');
    } else soft('Ask anything about the Bible. Whoever you ask can look up any passage, the Greek and Hebrew under it, and where else it’s said.');
    if (!account.signedIn) {
      out.push({ line: [] });
      soft('It can’t see your notes or highlights, or save anything for you, until you sign in: bible login');
    }
    if (this.before.length && !this.about?.ref) {
      out.push({ line: [] }, { line: [{ text: 'Before', as: 'bold' }] });
      this.before.forEach((t, i) => out.push({ line: set([{ text: t.title }], room - 4)[0]!, tone: undefined }, { line: [{ text: `bible ask --talk ${i + 1}`, as: 'ref' }, { text: `  ${since(t.at)}`, as: 'dim' }] }));
    }
    return out;
  }

  /** What's under the text: where you type, or what you're being asked. */
  private foot(room: number): { rows: number; draw: (y: number) => void } {
    const { canvas: c, page: p } = this.s;
    const on: Style = { bg: p.raised, fg: p.ink };
    const wants = this.talk?.wants() ?? null;
    const who = (this.talk && this.engine.find(this.talk.choice)?.agent.name) || 'It';
    if (wants?.kind === 'leave') {
      const ask = wrap(`${who} wants to ${wants.what}.`, room);
      const all = lines(wants.detail, room).map((l) => wants.detail.slice(l.start, l.end));
      // you're saying yes to all of it, so it says when there's more than fits
      const most = Math.max(3, Math.floor(this.s.canvas.height / 2) - ask.length);
      const detail = all.length > most ? [...all.slice(0, most - 1), `And ${count(all.length - most + 1, 'more line')} that don’t fit in this window.`] : all;
      return {
        rows: ask.length + detail.length + 1,
        draw: (y) => {
          ask.forEach((t, i) => c.put(2, y + i, t, { ...on, bold: true }));
          detail.forEach((t, i) => c.put(2, y + ask.length + i, t, { ...on, fg: p.soft }));
        },
      };
    }
    const q = wants?.kind === 'answer' ? this.open(wants.questions) : undefined;
    const above: Array<{ text: string; style: Style; x?: number; number?: number }> = [];
    if (q) {
      wrap(q.question, room).forEach((text) => above.push({ text, style: { ...on, bold: true } }));
      above.push({ text: '', style: on });
      // what each one means is left out when there's no room for all of them
      const brief = q.options.reduce((n, o) => n + wrap(o.label, room - 3).length + wrap(o.description, room - 3).length, 0) > this.s.canvas.height / 2;
      q.options.forEach((o, i) => {
        wrap(o.label, room - 3).forEach((text, l) => above.push({ text, style: on, x: 3, ...(l ? {} : { number: i + 1 }) }));
        if (o.description && o.description !== o.label && !brief) wrap(o.description, room - 3).forEach((text) => above.push({ text, style: { ...on, fg: p.soft }, x: 3 }));
      });
      if (q.options.length) above.push({ text: '', style: on });
    }
    const h = this.field.height(room - 2, 6);
    const hint = q ? (q.options.length ? (q.multiSelect ? 'The numbers you want, like 1, 3' : 'A number, or your own words') : 'Your answer') : this.talk?.id ? 'Ask more' : this.about?.ref ? `Ask about ${this.about.ref}` : 'What does “abide” mean in John 15?';
    return {
      rows: above.length + h + 1,
      draw: (y) => {
        above.forEach((a, i) => {
          if (a.number) c.put(2, y + i, String(a.number), { ...on, fg: p.ref, bold: true });
          c.put(2 + (a.x ?? 0), y + i, a.text, a.style);
        });
        c.put(2, y + above.length, '›', { ...on, fg: p.ref, bold: true });
        this.field.draw(c, 4, y + above.length, room - 2, h, on, { text: hint, style: { ...on, fg: p.soft } });
      },
    };
  }
  private width = () => Math.min(this.s.canvas.width - 4, WIDEST);
  /** How many lines of the talk fit. */
  private room(): number {
    return Math.max(1, this.s.canvas.height - 3 - this.foot(this.width()).rows - 1);
  }

  render(s: Screen): void {
    const { canvas: c, page: p } = s;
    const room = this.width();
    c.clear({ bg: p.bg, fg: p.ink });
    const found = this.talk && this.engine.find(this.talk.choice);
    const level = this.talk?.choice.options?.[0]?.value;
    bar(c, p, 'Ask', [this.talk?.id ? this.talk.title : (this.about?.ref ?? '')], found ? `${modelName(found.agent, found.model)}${level ? `, ${found.model.levels?.list.find((l) => l.id === level)?.label ?? level}` : ''}` : '');

    const busy = this.opening || !!this.talk?.busy;
    const wants = this.talk?.wants() ?? null;
    if (wants?.id !== this.asking?.id) {
      this.asking = wants && { id: wants.id, from: Date.now() + PAUSE_MS };
      if (wants) setTimeout(() => this.s.draw(), PAUSE_MS + 10);
    }
    const foot = this.foot(room);
    const height = this.room();
    const talking = !!this.talk?.entries().length;
    const { all: body, asked } = talking ? this.body(room) : { all: this.empty(room), asked: 0 };
    if (busy && !wants) {
      const now = this.talk?.entries().findLast((e) => e.kind !== 'said');
      // the cursor that blinks while somebody's at work, the same as everywhere in Bible CLI
      if (talking || this.opening) body.push(...(now?.kind === 'step' ? [] : [{ line: [] }]), { line: [{ text: this.lit ? '█' : ' ', as: 'mark' }, { text: this.opening ? ' Getting ready' : '', as: 'dim' }] });
    }
    this.tall = body.length;
    const end = Math.max(0, body.length - height);
    const top = (this.top = Math.min(this.at ?? asked, end));
    body.slice(top, top + height).forEach((d, i) => putRich(s, 2, 2 + i, d));
    if (top > 0) c.put(c.width - 3, 2, '↑', { bg: p.bg, fg: p.soft });
    if (top < end) c.put(c.width - 3, 1 + height, '↓', { bg: p.bg, fg: p.soft });

    const y = c.height - 1 - foot.rows;
    c.fill(0, y, c.width, foot.rows, { bg: p.raised });
    if (this.said) {
      keys(c, p, []);
      c.put(2, c.height - 1, this.said.text, { bg: p.bg, fg: this.said.bad ? p.bad : p.ink });
    } else if (wants?.kind === 'leave' && Date.now() < this.asking!.from) keys(c, p, [['esc', 'stop']]);
    else if (wants?.kind === 'leave') keys(c, p, [['y', 'let it, this once'], ['a', 'let it for this talk'], ['n', 'no'], ['esc', 'stop']]);
    else {
      const can: Array<[string, string]> = [['enter', wants ? 'answer' : 'ask']];
      if (!busy && this.talk?.last()) can.push(this.report() ? ['ctrl+s', 'save the report'] : ['ctrl+s', 'keep the answer']);
      keys(c, p, [...can, ['ctrl+o', 'another model'], ['↑↓', 'scroll'], ['alt+enter', 'new line'], ['esc', busy ? 'stop' : 'close']]);
    }
    foot.draw(y);
    if (wants?.kind === 'leave') c.cursor = null;
  }
}

/** What was typed, as the answer to a question with choices. Null when it isn't one of them. */
export function readAnswer(q: Question, typed: string): unknown {
  const said = typed.trim();
  if (!q.options.length) return said || null;
  const numbers = /^\d+(?:[\s,]+\d+)*$/.test(said) ? said.split(/[\s,]+/).map(Number) : null;
  if (numbers) {
    const picked = numbers.map((n) => q.options[n - 1]);
    if (picked.some((o) => !o) || (!q.multiSelect && picked.length > 1)) return null;
    const values = picked.map((o) => o!.value ?? o!.label);
    return q.multiSelect ? values : values[0];
  }
  return said && q.allowCustomAnswer !== false ? said : null;
}

const look = (p: Page, tone: Drawn[number]['tone']): Style => ({ bg: p.bg, fg: tone === 'soft' ? p.soft : tone === 'bad' ? p.bad : p.ink });
function putRich(s: Screen, x: number, y: number, { line, tone }: Drawn[number]): void {
  const { canvas: c, page: p } = s;
  const base = look(p, tone);
  for (const r of line) {
    const as: Style = r.as === 'bold' ? { bold: true } : r.as === 'dim' ? { fg: p.soft } : r.as === 'ref' ? { fg: p.ref } : r.as === 'mark' ? { fg: p.held.bg } : r.as === 'italic' ? { italic: true } : {};
    x += c.put(x, y, r.text, { ...base, ...as });
  }
}
