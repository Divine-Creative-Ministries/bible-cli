/** One conversation with an agent: what's been said, what it's doing, and what it's asking for. */
import { randomUUID } from 'node:crypto';
import { asked, isOurs, OVER, readResult, step, told, toolFor, toolOf, WHAT, withPassage, type About, type Choice, type Item, type Question } from '@bible-cli/agents';
import { EngineError, respond, type Engine } from '@bible-cli/agents/node';
import type { ShownReport } from '@bible-cli/api-schema';
import { keepTalks } from '@bible-cli/study';

// ------------------------------------------------------------ what the engine sends

interface Run {
  id: string;
  ordinal: number;
  status: string;
}
interface Projection {
  thread: { title?: string; modelSelection?: Choice };
  runs: Run[];
  turnItems: Item[];
}
type News =
  | { kind: 'snapshot'; projection: Projection }
  | { kind: 'event'; event: { type: string; payload: unknown } }
  | { kind: 'text-delta'; target: string; id: string; mirrorItemId?: string; offset: number; chunk: string };

// ------------------------------------------------------------ what's shown

export type Entry =
  | { kind: 'you'; id: string; text: string; on: string | null }
  /** `aside`: said on the way to the answer */
  | { kind: 'said'; id: string; text: string; aside: boolean }
  | { kind: 'step'; id: string; text: string; state: 'now' | 'done' | 'failed' }
  | { kind: 'report'; id: string; text: string; shown: ShownReport | null }
  | { kind: 'notice'; id: string; text: string; bad: boolean };
export type Wants =
  | { kind: 'leave'; id: string; what: string; detail: string }
  | { kind: 'answer'; id: string; questions: Question[] };

const said = (sent: string): { text: string; on: string | null } => {
  const { text, on } = asked(sent);
  return { text, on };
};

export class Talk {
  id: string | null = null;
  title = '';
  private items = new Map<string, Item>();
  private runs = new Map<string, Run>();
  private reports = new Map<string, { text: string; shown: ShownReport | null }>();
  private fetching = 0;
  private answered = new Set<string>();
  /** said here, and not back from the engine yet */
  private sending: { text: string; on: string | null } | null = null;
  private failed: string | null = null;
  private cut = false;
  /** what was said in it has come from the engine */
  private here = false;
  private itsOwn = false;
  private stop: (() => void) | null = null;
  private waiters = new Set<() => void>();

  constructor(
    private engine: Engine,
    public choice: Choice,
    private changed: () => void = () => undefined,
  ) {}

  // ---------------------------------------------------------- what's shown

  private get order(): Item[] {
    return [...this.items.values()].sort((a, b) => a.ordinal - b.ordinal);
  }
  entries(): Entry[] {
    const out: Entry[] = [];
    const asking = this.wants()?.kind === 'leave';
    for (const i of this.order) {
      // what it's asking to do hasn't happened, so it isn't one of the things it's doing
      if (asking && !OVER.has(i.status) && ['dynamic_tool', 'command_execution', 'file_change'].includes(i.type)) continue;
      if (i.type === 'user_message') out.push({ kind: 'you', id: i.id, ...said(i.text ?? '') });
      else if (i.type === 'assistant_message') {
        if (i.text?.trim()) out.push({ kind: 'said', id: i.id, text: i.text, aside: i.phase === 'commentary' });
      } else if (i.type === 'dynamic_tool') {
        const report = this.reports.get(i.id);
        if (report) out.push({ kind: 'report', id: i.id, ...report });
        else {
          const text = step(i);
          if (text) out.push({ kind: 'step', id: i.id, ...told(text, i.status) });
        }
      } else if (i.type === 'web_search') out.push({ kind: 'step', id: i.id, ...told('Searched the web', i.status) });
      else if (i.type === 'command_execution' && i.title !== 'Workspace ready') out.push({ kind: 'step', id: i.id, ...told(`Ran ${String(i.input).split('\n')[0]!.slice(0, 60)}`, i.status) });
      else if (i.type === 'file_change') out.push({ kind: 'step', id: i.id, ...told('Changed a file', i.status) });
      else if (i.type === 'error') out.push({ kind: 'notice', id: i.id, text: i.failure?.message ?? 'Something went wrong.', bad: true });
      else if (i.type === 'system_notice' && i.level && i.level !== 'info') out.push({ kind: 'notice', id: i.id, text: i.message ?? '', bad: i.level === 'error' });
    }
    if (this.sending) out.push({ kind: 'you', id: 'sending', ...this.sending });
    if (this.failed) out.push({ kind: 'notice', id: 'failed', text: this.failed, bad: true });
    return out;
  }
  /** It's thinking, or doing something. */
  get busy(): boolean {
    if (this.sending) return true;
    // what you said can arrive a moment before the news that something's answering it
    const you = this.order.findLast((i) => i.type === 'user_message');
    if (you?.runId && !this.runs.has(you.runId)) return true;
    return [...this.runs.values()].some((r) => !OVER.has(r.status));
  }
  private ours = (i: Item) => isOurs(i, toolFor(i, this.order));
  /** What it's stopped to ask, if anything. */
  wants(): Wants | null {
    for (const i of this.order) {
      if (i.status !== 'waiting' || !i.requestId || this.answered.has(i.requestId)) continue;
      if (i.type === 'approval_request' && !this.ours(i)) return { kind: 'leave', id: i.requestId, what: WHAT[i.requestKind ?? ''] ?? WHAT.permission!, detail: [i.title, i.prompt === '*' ? '' : i.prompt].filter(Boolean).join(': ') };
      if (i.type === 'user_input_request' && i.questions?.length) return { kind: 'answer', id: i.requestId, questions: i.questions };
    }
    return null;
  }
  /** The last thing you asked, and all of what it said back. */
  last(): { question: string; answer: string } | null {
    const all = this.entries();
    const at = all.findLastIndex((e) => e.kind === 'you');
    const you = all[at];
    if (you?.kind !== 'you') return null;
    const answer = all.slice(at).flatMap((e) => (e.kind === 'said' && !e.aside ? [e.text.trim()] : [])).join('\n\n');
    return answer ? { question: you.text, answer } : null;
  }

  // ---------------------------------------------------------- hearing

  private follow(id: string): void {
    this.id = id;
    this.stop = this.engine.wire.listen<News>('orchestration.subscribeThread', { threadId: id, acceptTextDeltas: true }, (n) => this.heard(n), (e) => e && this.fail(e));
  }
  heard(n: News): void {
    if (n.kind === 'snapshot') {
      this.here = true;
      this.items = new Map(n.projection.turnItems.map((i) => [i.id, i]));
      this.runs = new Map(n.projection.runs.map((r) => [r.id, r]));
      this.title = n.projection.thread.title ?? this.title;
      if (this.itsOwn && n.projection.thread.modelSelection) this.choice = n.projection.thread.modelSelection;
      this.itsOwn = false;
      n.projection.turnItems.forEach((i) => this.look(i));
      if (this.items.size) this.sending = null;
      if (this.cut && !this.busy) this.failed = 'That was cut off when the engine that runs your agents stopped. Ask again to go on.';
      this.cut = false;
    } else if (n.kind === 'text-delta') {
      const i = this.items.get(n.target === 'turn-item' ? n.id : (n.mirrorItemId ?? ''));
      if (i) this.items.set(i.id, { ...i, text: (i.text ?? '').slice(0, n.offset) + n.chunk });
    } else if (n.event?.type === 'turn-item.updated') {
      const i = n.event.payload as Item;
      if (i.type === 'user_message') this.sending = null;
      this.items.set(i.id, i);
      this.look(i);
    } else if (n.event?.type === 'run.updated') {
      const r = n.event.payload as Run;
      this.runs.set(r.id, r);
    } else return;
    this.letThrough();
    this.changed();
    this.waiters.forEach((f) => f());
  }
  /** The Bible tools don't wait for anybody. */
  private letThrough(): void {
    for (const i of this.items.values())
      if (i.type === 'approval_request' && i.status === 'waiting' && i.requestId && !this.answered.has(i.requestId) && this.ours(i)) this.respond(i.requestId, { decision: 'acceptForSession' }).catch((e: Error) => this.fail(e));
  }
  /** Fetches a report once it's been made. */
  private look(i: Item): void {
    if (i.type === 'dynamic_tool' && i.status === 'completed' && !this.reports.has(i.id) && ['show_report', 'open_report'].includes(toolOf(i).name)) void this.fetchReport(i.id);
  }
  private async fetchReport(itemId: string): Promise<void> {
    this.fetching++;
    const got = await this.engine.wire.call<{ item: { output?: unknown } | null }>('orchestration.getTurnItem', { threadId: this.id, itemId }).catch(() => null);
    this.fetching--;
    const { text, shown } = readResult(got?.item?.output);
    // what comes before the line is for the agent
    const words = text.split('\n\n---\n\n').slice(1).join('\n\n---\n\n');
    if (shown || words) this.reports.set(itemId, { text: words, shown });
    this.changed();
    this.waiters.forEach((f) => f());
  }
  private fail(e: Error): void {
    this.sending = null;
    this.failed = e.message;
    this.changed();
    this.waiters.forEach((f) => f());
  }

  // ---------------------------------------------------------- saying

  /** False when it couldn't be sent, so what was typed isn't lost. */
  async send(text: string, about: About | null = null): Promise<boolean> {
    // said while it's still working, it waits its turn
    const dispatchMode = { type: this.busy ? 'queue_after_active' : 'start_immediately' };
    this.failed = null;
    const words = withPassage(text, about);
    this.sending = said(words);
    this.changed();
    const { agents } = this.engine;
    const agent = agents.find((a) => a.id === this.choice.instanceId)?.name ?? '';
    try {
      if (!this.id) {
        this.title = text.replace(/\s+/g, ' ').slice(0, 80);
        const id = randomUUID();
        const projectId = await this.engine.project();
        await this.engine.wire.call('orchestration.launchThread', { commandId: randomUUID(), threadId: id, projectId, title: this.title, modelSelection: this.choice, runtimeMode: 'approval-required', interactionMode: 'default', workspaceStrategy: { type: 'root' }, initialMessage: { text: words, attachments: [] } });
        this.follow(id);
      } else await this.engine.wire.call('orchestration.dispatchCommand', { type: 'message.dispatch', commandId: randomUUID(), threadId: this.id, messageId: randomUUID(), text: words, attachments: [], modelSelection: this.choice, dispatchMode, createdBy: 'user', creationSource: 'web' });
      await keepTalks([{ id: this.id!, title: this.title, agent, at: Date.now() }]);
      return true;
    } catch (e) {
      this.fail(e instanceof Error ? e : new EngineError(String(e)));
      return false;
    }
  }
  /** Goes on with one from before, and with whoever it was with unless another was asked for. */
  resume(k: { id: string; title: string }, itsOwn = false): void {
    this.title = k.title;
    this.itsOwn = itsOwn;
    this.follow(k.id);
  }
  /** After the engine went away and came back. `cut`: it was in the middle of something. */
  again(cut: boolean): void {
    this.failed = null;
    this.cut = cut;
    if (this.id) this.follow(this.id);
  }

  private async respond(requestId: string, answer: { decision?: string; answers?: Record<string, unknown> }): Promise<void> {
    if (this.answered.has(requestId)) return;
    this.answered.add(requestId);
    const about = this.order.find((i) => i.requestId === requestId);
    try {
      await respond(this.engine.wire, this.id!, requestId, answer, () => !about || this.items.get(about.id)?.status === 'waiting');
    } catch (e) {
      this.answered.delete(requestId);
      throw e;
    }
  }
  async leave(id: string, say: 'yes' | 'always' | 'no'): Promise<void> {
    await this.respond(id, { decision: { yes: 'accept', always: 'acceptForSession', no: 'decline' }[say] }).catch((e: Error) => this.fail(e));
    this.changed();
  }
  async answer(id: string, answers: Record<string, unknown>): Promise<void> {
    await this.respond(id, { answers }).catch((e: Error) => this.fail(e));
    this.changed();
  }
  /** Stops it where it is. What it said so far stays. */
  async halt(): Promise<void> {
    const r = [...this.runs.values()].find((x) => !OVER.has(x.status));
    if (r) await this.engine.wire.call('orchestration.dispatchCommand', { type: 'run.interrupt', commandId: randomUUID(), threadId: this.id, runId: r.id }).catch((e: Error) => this.fail(e));
  }
  /** Resolves once what was said in it before is here. Throws when it couldn't be found. */
  async there(): Promise<void> {
    while (!this.here && !this.failed) await this.news();
    if (this.failed) throw new EngineError(this.failed);
  }
  private news = (): Promise<void> =>
    new Promise<void>((ok) => {
      const f = () => (this.waiters.delete(f), ok());
      this.waiters.add(f);
    });
  /** Resolves when it's finished, or needs something from you. */
  async rest(): Promise<void> {
    while ((this.busy || this.fetching) && !this.wants() && !this.failed) await this.news();
  }
  end(): void {
    this.stop?.();
    this.stop = null;
  }
}
