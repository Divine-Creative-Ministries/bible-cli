/** The agents on this computer, the models they have, and the Bible tools they're given. */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import type { Account } from '@bible-cli/account';
import { readAgent, type Agent, type Choice, type Model, type Provider } from './agent.ts';
import { layDesk } from './desk.ts';
import { DESK, keep, kept } from './folder.ts';
import { EngineError, Wire } from './wire.ts';

type Settings = { providerInstances: Record<string, unknown> };
type ConfigNews = { type: string; config?: { providers: Provider[]; settings: Settings }; payload?: { providers?: Provider[]; settings?: Settings } };

/** The programs behind the agents that are off until somebody turns them on. */
const PROGRAMS: Record<string, string[]> = { cursor: ['grok', 'cursor-agent'], opencode: ['opencode'], antigravity: ['agy'], fx: ['fx'], kiro: ['kiro-cli'], muse: ['muse'], pi: ['pi'] };
const onPath = (name: string) => (process.env.PATH ?? '').split(delimiter).some((d) => d && ['', '.exe', '.cmd'].some((x) => existsSync(join(d, name + x))));

/** The Bible tools for somebody who isn't signed in: the same Scripture tools without a study behind them. */
export type Tools = { type: 'stdio'; command: string; args: string[] } | { type: 'http'; url: string };
export const PUBLIC_TOOLS: Tools = { type: 'http', url: 'https://mcp.biblecli.org/mcp' };

export class Engine {
  readonly wire: Wire;
  agents: Agent[] = [];
  private hearing = new Set<() => void>();
  private settings: Settings = { providerInstances: {} };

  /** `dial` makes sure the engine is running and gives the address of its socket. */
  constructor(
    dial: () => Promise<string>,
    private account: Pick<Account, 'signedIn' | 'mcpUrl' | 'agentKey'>,
    private signedOut: () => Tools = () => PUBLIC_TOOLS,
  ) {
    this.wire = new Wire(dial);
  }

  /** Connects, starting it first when it isn't running, and gets it ready for the Bible. */
  async open(): Promise<void> {
    layDesk();
    await this.wire.open();
    await this.listen();
    await this.prepare();
  }
  /** Connects again after it was stopped or updated. */
  async again(): Promise<void> {
    await this.wire.open();
    await this.listen();
  }
  private listen(): Promise<void> {
    return new Promise((ok, no) => {
      this.wire.listen<ConfigNews>(
        'subscribeServerConfig',
        {},
        (v) => {
          const providers = v.config?.providers ?? v.payload?.providers;
          this.settings = v.config?.settings ?? v.payload?.settings ?? this.settings;
          if (providers) this.agents = providers.map(readAgent);
          this.hearing.forEach((f) => f());
          ok();
        },
        (e) => no(e ?? new Error('closed')),
      );
    });
  }
  onAgents(f: () => void): () => void {
    this.hearing.add(f);
    return () => this.hearing.delete(f);
  }

  private async prepare(): Promise<void> {
    const patch: Record<string, unknown> = {};
    if (!kept().settled) {
      // a Bible study has no browser to drive, no phone to tap and nothing to do behind anybody's back
      Object.assign(patch, { defaultRuntimeMode: 'approval-required', enableAgentBrowserAccess: false, enablePreviewTunnel: false, promptSuggestionsEnabled: false, keepAwakeWhileAgentsWork: false });
    }
    const tools = await this.tools();
    if (tools && tools.is !== kept().tools) patch.mcpServers = { bible: tools.server };
    if (Object.keys(patch).length) {
      await this.wire.call('server.updateSettings', { patch });
      keep({ settled: true, ...(tools ? { tools: tools.is } : {}) });
    }
    // an agent somebody has is one they can ask. One they turned off stays off
    for (const [id, names] of Object.entries(PROGRAMS)) {
      if (this.settings.providerInstances[id] || !names.some(onPath)) continue;
      await this.turnOn(id);
    }
  }
  turnOn = (id: string) => this.wire.call('server.updateSettings', { patch: {}, providerInstanceMutation: { operation: 'upsert', instanceId: id, instance: { ...((this.settings.providerInstances[id] as object | undefined) ?? { driver: id }), enabled: true } } });

  /** After signing in or out: the Bible tools change with it. */
  async retool(): Promise<void> {
    await this.prepare();
  }
  /** The Bible, and your study when you're signed in. */
  private async tools(): Promise<{ is: string; server: object } | null> {
    let transport: object;
    if (this.account.signedIn) {
      const key = await this.account.agentKey().catch(() => null);
      // offline: whatever they were given last still holds
      if (!key) return null;
      transport = { type: 'http', url: this.account.mcpUrl, headers: [{ name: 'Authorization', value: `Bearer ${key}`, sensitive: true }] };
    } else transport = this.signedOut();
    return { is: createHash('sha256').update(JSON.stringify(transport)).digest('hex').slice(0, 16), server: { enabled: true, transport } };
  }

  private home: string | null = null;
  /** Where every talk is kept: one project, for the folder the agents work in. The app may have made it already. */
  async project(): Promise<string> {
    if (this.home) return this.home;
    type Shell = { kind: string; snapshot?: { projects: Array<{ id: string; workspaceRoot: string }> } };
    const all = await new Promise<Array<{ id: string; workspaceRoot: string }>>((ok, no) => {
      const stop = this.wire.listen<Shell>('orchestration.subscribeShell', {}, (v) => v.snapshot && (stop(), ok(v.snapshot.projects)), (e) => no(e ?? new EngineError('The engine that runs your agents stopped.')));
    });
    const desk = [DESK, realpathSync(DESK)];
    const id = all.find((p) => desk.includes(p.workspaceRoot))?.id ?? 'bible-cli';
    if (!all.some((p) => p.id === id)) await this.wire.call('projects.mutate', { type: 'project.create', commandId: randomUUID(), projectId: id, title: 'Bible', workspaceRoot: DESK });
    return (this.home = id);
  }

  // --------------------------------------------------------------- models

  get ready(): Agent[] {
    return this.agents.filter((a) => a.ready);
  }
  find(c: Choice | undefined): { agent: Agent; model: Model } | null {
    const agent = this.ready.find((a) => a.id === c?.instanceId);
    const model = agent?.models.find((m) => m.slug === c?.model);
    return agent && model ? { agent, model } : null;
  }
  /** The one you chose last. Null until you've chosen, or when it's gone. */
  chosen(): Choice | null {
    const c = kept().model;
    return c && this.find(c) ? c : null;
  }
  choose(c: Choice): Choice {
    keep({ model: c });
    return c;
  }
  /** An agent's own usual model. OpenCode doesn't name one, and lists some it can't run, so its own free one stands in. */
  usual(agent: Agent): Choice {
    const model = agent.models.find((m) => m.usual) ?? agent.models.find((m) => m.slug === 'opencode/big-pickle') ?? agent.models[0]!;
    return { instanceId: agent.id, model: model.slug };
  }
  /** "sonnet", "gpt-6.3", "opencode": the first that fits, newest first, the way each agent lists them. */
  match(said: string): Choice | null {
    const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const want = flat(said);
    if (!want) return null;
    const all = this.ready.flatMap((agent) => agent.models.map((m) => ({ agent, m })));
    const by = (f: (x: (typeof all)[number]) => boolean) => all.find(f);
    const hit = by(({ m }) => flat(m.slug) === want || flat(m.name) === want);
    if (hit) return { instanceId: hit.agent.id, model: hit.m.slug };
    const agent = this.ready.find((a) => flat(a.name) === want || flat(a.id) === want);
    if (agent) return this.usual(agent);
    const near = by(({ agent: a, m }) => flat(a.name + m.name).includes(want) || flat(m.slug).includes(want));
    return near ? { instanceId: near.agent.id, model: near.m.slug } : null;
  }
  /** Waits for the ones still being looked at, a few seconds at most. */
  async settle(ms = 6000): Promise<void> {
    if (!this.agents.some((a) => a.looking)) return;
    await new Promise<void>((ok) => {
      const t = setTimeout(end, ms);
      const off = this.onAgents(() => !this.agents.some((a) => a.looking) && end());
      function end() {
        clearTimeout(t);
        off();
        ok();
      }
    });
  }
  close(): void {
    this.wire.close();
  }
}
