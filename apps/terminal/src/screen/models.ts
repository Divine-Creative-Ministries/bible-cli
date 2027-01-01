/** Choosing who to ask: every agent on this computer, and every model each of them has. */
import type { Agent, Choice, Model } from '@bible-cli/agents';
import type { Engine } from '@bible-cli/agents/node';
import { fit, width } from '../look/width.ts';
import type { Screen, View } from './app.ts';
import { Field } from './field.ts';
import { bar, keys } from './frame.ts';
import type { Key } from './keys.ts';

type Row = { head: Agent } | { agent: Agent; model: Model | null };

export class Models implements View {
  private find = new Field();
  private at = 0;
  private top = 0;
  private level: string | null;
  private off?: () => void;
  constructor(
    private engine: Engine,
    private now: Choice | null,
    /** chosen, or an agent that has to be set up first */
    private done: (c: Choice | { setUp: string }) => void,
    private title = 'Who to ask',
  ) {
    this.level = String(now?.options?.[0]?.value ?? '') || null;
  }
  start(s: Screen): void {
    this.off = this.engine.onAgents(() => s.draw());
    const all = this.picks();
    this.at = Math.max(0, all.findIndex((r) => r.agent.id === this.now?.instanceId && r.model?.slug === this.now?.model));
  }
  ended(): void {
    this.off?.();
  }

  private rows(): Row[] {
    const want = this.find.value.toLowerCase().split(/\s+/).filter(Boolean);
    const fits = (...words: string[]) => want.every((w) => words.join(' ').toLowerCase().includes(w));
    const out: Row[] = [];
    for (const agent of this.engine.ready) {
      const models = agent.models.filter((m) => fits(agent.name, m.name, m.slug));
      if (models.length) out.push({ head: agent }, ...models.map((model) => ({ agent, model })));
    }
    // ones that need something first come after the ones that don't
    const rest = this.engine.agents.filter((a) => !a.ready && (a.installed || a.canInstall) && (a.canSignIn || a.canInstall || a.why) && fits(a.name));
    return [...out, ...rest.map((agent) => ({ agent, model: null }))];
  }
  private picks = () => this.rows().filter((r): r is Extract<Row, { agent: Agent }> => 'agent' in r);

  key(k: Key, s: Screen): void {
    const all = this.picks();
    const on = all[this.at];
    switch (k.name) {
      case 'esc':
      case 'ctrl+c':
      case 'ctrl+o':
        return s.close();
      case 'up':
        this.at = Math.max(0, this.at - 1);
        return s.draw();
      case 'down':
        this.at = Math.min(all.length - 1, this.at + 1);
        return s.draw();
      case 'pageup':
        this.at = Math.max(0, this.at - 10);
        return s.draw();
      case 'pagedown':
        this.at = Math.min(all.length - 1, this.at + 10);
        return s.draw();
      case 'left':
      case 'right': {
        const list = on?.model?.levels?.list;
        if (!list) return;
        const i = list.findIndex((l) => l.id === this.levelOf(on.model!));
        this.level = list[Math.max(0, Math.min(list.length - 1, i + (k.name === 'left' ? -1 : 1)))]!.id;
        return s.draw();
      }
      case 'enter': {
        if (!on) return;
        s.close();
        if (!on.model) return this.done({ setUp: on.agent.id });
        const { levels } = on.model;
        const level = this.levelOf(on.model);
        const usual = levels?.list.find((l) => l.usual)?.id;
        return this.done({ instanceId: on.agent.id, model: on.model.slug, ...(levels && level && level !== usual ? { options: [{ id: levels.id, value: level }] } : {}) });
      }
    }
    if (this.find.key(k)) {
      this.at = 0;
      this.top = 0;
      s.draw();
    }
  }
  private levelOf(m: Model): string | null {
    const list = m.levels?.list;
    if (!list) return null;
    return (list.find((l) => l.id === this.level) ?? list.find((l) => l.usual) ?? list[0]!).id;
  }

  render(s: Screen): void {
    const { canvas: c, page: p } = s;
    c.clear({ bg: p.bg, fg: p.ink });
    bar(c, p, this.title, []);
    const wide = Math.min(c.width, 84);
    const rows = this.rows();
    const all = this.picks();
    this.at = Math.max(0, Math.min(this.at, all.length - 1));
    const on = all[this.at];
    this.find.draw(c, 4, 2, c.width - 8, 1, { bg: p.bg, fg: p.ink }, { text: 'Type to find a model', style: { bg: p.bg, fg: p.soft } });
    const cursor = c.cursor;
    c.put(2, 2, '/', { bg: p.bg, fg: p.ref, bold: true });

    const first = 4;
    const room = c.height - 2 - first;
    // each agent has a line of space above it
    const lines: Array<Row | null> = rows.flatMap((r, i) => (i && ('head' in r || (r.model === null && (rows[i - 1] as { model?: unknown }).model !== null)) ? [null, r] : [r]));
    const here = lines.findIndex((l) => l && 'agent' in l && l.agent === on?.agent && l.model === on?.model);
    if (here >= 0) this.top = Math.max(0, Math.min(Math.max(this.top, here - room + 2), Math.max(0, here - 1)));
    lines.slice(this.top, this.top + room).forEach((l, i) => {
      const y = first + i;
      if (!l) return;
      if ('head' in l) return void c.put(2, y, l.head.name, { bg: p.bg, fg: p.ref, bold: true });
      const held = l.agent === on?.agent && l.model === on?.model;
      const st = held ? { bg: p.held.bg, fg: p.held.ink } : { bg: p.bg, fg: p.ink };
      if (held) c.fill(2, y, wide - 4, 1, st);
      const name = l.model ? l.model.name : l.agent.name;
      const x = 4 + c.put(4, y, fit(name, wide - 10), st);
      let tail = '';
      if (!l.model) tail = l.agent.looking ? 'Looking' : (l.agent.why ?? '');
      else if (held && l.model.levels) tail = `‹ ${l.model.levels.list.find((v) => v.id === this.levelOf(l.model!))!.label} ›`;
      else if (l.agent.id === this.now?.instanceId && l.model.slug === this.now.model) tail = 'using now';
      else if (l.model.usual) tail = 'usual';
      if (tail) {
        const t = fit(tail, Math.max(0, wide - x - 6));
        c.put(wide - 4 - width(t), y, t, { ...st, ...(held ? {} : { fg: p.soft }) });
      }
    });
    if (!rows.length) c.put(4, first, this.find.value ? 'Nothing by that name' : 'No agents on this computer yet', { bg: p.bg, fg: p.soft });
    keys(c, p, [['↑↓', 'choose'], ['enter', on && !on.model ? (on.agent.installed ? 'sign in' : 'set it up') : 'use it'], ...(on?.model?.levels ? [['←→', 'how hard it thinks'] as [string, string]] : []), ['esc', 'never mind']]);
    c.cursor = cursor;
  }
}
