/**
 * Making a copy of something of yours to share, and keeping a copy somebody
 * shared with you.
 *
 * A copy holds what the page shows and nothing around it: no recording, no link
 * to the conversation it came from, not who may read it, not how far you are in
 * a plan or what you've written along the way.
 */
import type { Anchor, Guide, Shared, SharedKind, Source } from '@bible-cli/api-schema';
import { dayOf } from './days.ts';
import { getGuide } from './guides.ts';
import { bump } from './host.ts';
import { answerQuestion, createQuestion, getQuestion } from './questions.ts';
import { getNote, getPlan, getResearch, kvGet, kvSet, saveNote, transaction, userDb } from './shelf.ts';
import { ulid } from './ulid.ts';

const nameOf = (s: Source): string | null => (s.kind === 'agent' ? s.display_name : null);

/** The names of people in a guide came from you, so they stay with you. */
function withoutPeople(guide: Guide): Guide {
  const clean = (after: Guide['after']) => after?.map((a) => (a.type === 'pray' && a.people ? { type: a.type, text: a.text, ...(a.voice ? { voice: a.voice } : {}) } : a));
  return { ...guide, ...(guide.after ? { after: clean(guide.after) } : {}), ...(guide.days ? { days: guide.days.map((d) => ({ ...d, ...(d.after ? { after: clean(d.after) } : {}) })) } : {}) };
}

/** A copy of it as it is now. Null when it's gone, or there's nothing in it to read. */
export async function copyToShare(kind: SharedKind, id: string, translation: Shared['translation'], now = Date.now()): Promise<Shared | null> {
  const common = (by: string | null) => ({ at: now, by, translation });
  switch (kind) {
    case 'note': {
      const n = await getNote(id);
      return n && (n.body_md.trim() || n.title?.trim()) ? { kind, ...common(nameOf(n.source)), title: n.title, body_md: n.body_md, type: n.type, anchors: n.anchors, quote: n.quote ?? null } : null;
    }
    case 'report': {
      const r = await getResearch(id);
      return r && { kind, ...common(nameOf(r.source)), title: r.title, summary: r.summary, body_md: r.body_md, anchors: r.anchors, method: r.method, blocks: r.blocks };
    }
    case 'plan': {
      const p = await getPlan(id);
      const g = p && (await getGuide(id));
      return p && { kind, ...common(nameOf(p.source) ?? (g?.by || null)), name: p.name, scope: p.scope, unit: p.unit, units: p.units, pace: p.pace, guide: g && withoutPeople(g.guide) };
    }
    case 'question': {
      const q = await getQuestion(id);
      const a = q?.answer;
      return q && { kind, ...common(nameOf(q.source)), text: q.text, anchors: q.anchors, answer: a ? { body_md: a.body_md, refs: a.refs, sources: a.sources, by: nameOf(a.answered_by) } : null };
    }
  }
}

// --------------------------------------------------- something shared with you

/** An agent of somebody else's. It isn't connected here, so its name is all there is. */
const from = (by: string | null): Source => (by ? { kind: 'agent', agent_id: 'shared', display_name: by } : { kind: 'user' });
/** Said in the thing itself, so months later you, and your agents, can tell it wasn't yours to begin with. */
const credit = (now: number) => `*Shared with me ${new Date(now).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}*`;
const edges = (a: readonly Anchor[]): [number | null, number | null] => (a.length ? [Math.min(...a.map((x) => x.start)), Math.max(...a.map((x) => x.end))] : [null, null]);

export interface Kept {
  kind: SharedKind;
  id: string;
}
type KeptLinks = Record<string, Kept>;

/** What you kept from this link before, if it's still here. */
export async function keptFrom(link: string): Promise<Kept | null> {
  const kept = (await kvGet<KeptLinks>('keptLinks'))?.[link];
  if (!kept) return null;
  const still = kept.kind === 'note' ? await getNote(kept.id) : kept.kind === 'report' ? await getResearch(kept.id) : kept.kind === 'plan' ? await getPlan(kept.id) : await getQuestion(kept.id);
  return still ? kept : null;
}

/** Keeps a copy in this study, as yours to change. `visible`: agents may read it. */
export async function keepShared(link: string, s: Shared, visible: boolean, now = Date.now()): Promise<Kept> {
  const before = await keptFrom(link);
  if (before) return before;
  const signed = (body: string) => [body.trim(), credit(now)].filter(Boolean).join('\n\n');
  let id: string;
  if (s.kind === 'note') {
    const body = s.quote ? `> ${s.quote.replace(/\n/g, '\n> ')}\n\n${s.body_md}` : s.body_md;
    id = await saveNote({ title: s.title, body_md: signed(body), type: s.type, anchors: s.anchors, agent_visible: visible });
  } else if (s.kind === 'question') {
    id = await createQuestion({ text: s.text, anchors: s.anchors });
    if (s.answer) await answerQuestion(id, { body_md: signed(s.answer.body_md), refs: s.answer.refs, sources: s.answer.sources, by: from(s.answer.by) });
  } else if (s.kind === 'report') {
    id = ulid(now);
    await (await userDb()).runAsync(
      `INSERT INTO research (id, title, summary, body_md, anchors, anchor_start, anchor_end, tags, method, blocks, agent_visible, source, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, s.title, s.summary, s.body_md, JSON.stringify(s.anchors), ...edges(s.anchors), JSON.stringify(['shared with me']), s.method, s.blocks ? JSON.stringify(s.blocks) : null, visible ? 1 : 0, JSON.stringify(from(s.by)), now, now,
    );
    bump('research');
  } else {
    id = ulid(now);
    await transaction(async (db) => {
      await db.runAsync(
        'INSERT INTO plans (id, name, scope, unit, units, pace, start_date, cursor, source, created_at, updated_at) VALUES (?,?,?,?,?,?,?,0,?,?,?)',
        id, s.name, s.scope, s.unit, JSON.stringify(s.units), s.pace, dayOf(now), JSON.stringify(from(s.by)), now, now,
      );
      if (s.guide) await db.runAsync('INSERT INTO guides (id, body, made_at, source, created_at, updated_at) VALUES (?,?,?,?,?,?)', id, JSON.stringify(s.guide), now, JSON.stringify(from(s.by)), now, now);
    });
    bump('plans');
  }
  const kept: Kept = { kind: s.kind, id };
  await kvSet('keptLinks', { ...(await kvGet<KeptLinks>('keptLinks')), [link]: kept });
  return kept;
}
