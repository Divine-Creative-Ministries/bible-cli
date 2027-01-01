/** What a talk gains from being beside a Bible: what it's about, passages that open, and answers that are kept. */
import { asked, readResult, readWidget, toolOf } from '@bible-cli/agents';
import { drawShown, LOOK_NAMES, type ShownReport, type ShownWidget } from '@bible-cli/api-schema';
import { chapterName, passageName } from '@bible-cli/scripture/names';
import { resolveProviderInstanceDisplayName } from '@t3tools/client-runtime/state/provider-instance-display';
import type { EnvironmentId, ProviderInstanceId, ScopedThreadRef } from '@t3tools/contracts';
import { useAtomValue } from '@effect/atom-react';
import { type ReactNode, useMemo, useState } from 'react';
import { type DraftId, useComposerDraftStore } from '~/composerDraftStore';
import { readThreadTurnItems, useThreadShell } from '~/state/entities';
import { serverEnvironment } from '~/state/server';
import { Btn, Icon, IconBtn, keys, Menu } from './art';
import { leaveOut, useMatter, useTalking } from './about';
import { toComposer, useCloseTalk } from './ask';
import { desk, says, useDesk } from './desk';
import { anchorsIn, refsIn, type Found } from './refs';
import { Drawn, DrawnWidget } from './Report';
import { A_REPORT, OF_A_PASSAGE, OF_ANYTHING } from './starters';
import { go, nameOf, openAt, openChapter, pickedName, setBeside, spotOf, tell, useRoom } from './state';

/** What each of the agents here is called. */
/** `unknown`: what to say until the engine has said who there is. */
export function useAgentNames(environment: EnvironmentId | null): (id: ProviderInstanceId, unknown?: string) => string {
  const providers = useAtomValue(serverEnvironment.providersValueAtom(environment ?? ('' as EnvironmentId)));
  return (id, unknown = 'An agent') => {
    const p = providers?.find((x) => x.instanceId === id);
    return p ? resolveProviderInstanceDisplayName(p) : unknown;
  };
}

// --------------------------------------------------- passages that open

/**
 * Every reference an agent writes opens at a click. They're marked with the
 * browser's own highlights, so nothing in the talk's own pages is touched. The
 * same passages are in a list under each answer, for the keyboard and for
 * screen readers.
 */
export function watchTalk(el: HTMLElement | null): (() => void) | undefined {
  if (!el || !('highlights' in CSS)) return undefined;
  const marked = new Map<Range, Found>();
  const light = new Highlight();
  CSS.highlights.set('bible-ref', light);
  const look = () => {
    marked.clear();
    light.clear();
    for (const words of el.querySelectorAll('.chat-markdown')) {
      const walk = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const text = n.nodeValue ?? '';
        if (!/\d[:.]\d/.test(text) || n.parentElement?.closest('a, button, pre, code')) continue;
        for (const f of refsIn(text)) {
          const r = document.createRange();
          r.setStart(n, f.at);
          r.setEnd(n, f.end);
          marked.set(r, f);
          light.add(r);
        }
      }
    }
  };
  let soon = 0;
  const later = () => {
    if (soon) return;
    soon = window.setTimeout(() => {
      soon = 0;
      look();
    }, 180);
  };
  const watch = new MutationObserver(later);
  watch.observe(el, { childList: true, subtree: true, characterData: true });
  look();
  const under = (e: MouseEvent): Found | undefined => {
    const p = document.caretPositionFromPoint(e.clientX, e.clientY);
    if (!p) return undefined;
    for (const [r, f] of marked) {
      if (r.startContainer !== p.offsetNode || p.offset < r.startOffset || p.offset > r.endOffset) continue;
      // the caret goes to the nearest letter, even from the empty end of a line
      if ([...r.getClientRects()].some((b) => e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom)) return f;
    }
    return undefined;
  };
  const click = (e: MouseEvent) => {
    if (e.button || !getSelection()?.isCollapsed) return;
    const f = under(e);
    if (!f) return;
    e.preventDefault();
    e.stopPropagation();
    openAt(f.start, f.stop);
  };
  const move = (e: MouseEvent) => el.toggleAttribute('data-over-ref', !e.buttons && !!under(e));
  el.addEventListener('click', click);
  el.addEventListener('mousemove', move);
  return () => {
    clearTimeout(soon);
    watch.disconnect();
    CSS.highlights.delete('bible-ref');
    el.removeEventListener('click', click);
    el.removeEventListener('mousemove', move);
  };
}

// ----------------------------------------------------------- across the top

/** The way back to what you were reading, when the talk is all there is to see. */
export function TalkLead() {
  const fits = useRoom((s) => s.fits);
  const beside = useRoom((s) => s.beside);
  const where = useRoom((s) => s.where);
  const spot = useRoom((s) => s.spot);
  const close = useCloseTalk();
  if (fits && beside) return null;
  return (
    <span className="b b-lead">
      <Btn small icon="left" onClick={() => (fits ? setBeside(true) : close())}>
        {nameOf({ where, spot })}
      </Btn>
    </span>
  );
}
export function TalkEnd() {
  const fits = useRoom((s) => s.fits);
  const beside = useRoom((s) => s.beside);
  const close = useCloseTalk();
  return (
    <span className="b b-lead b-lead-end">
      {fits ? <IconBtn icon="compare" says={beside ? 'Give the talk the whole window' : 'Show the page beside it'} keys={keys('\\')} aria-pressed={beside} onClick={() => setBeside(!beside)} /> : null}
      <IconBtn icon="close" says="Close this talk. It stays in the list" onClick={close} />
    </span>
  );
}

// ---------------------------------------------------------- where you type

/** What goes along with the next thing you say, shown before you say it. */
export function AboutStrip({ thread, children }: { thread: string; children?: ReactNode }) {
  const m = useMatter(thread);
  if (!m && !children) return null;
  return (
    <div className="b b-strip">
      {m ? (
        <span className="b-about">
          <Icon name={m.question ? 'questions' : 'bible'} size={15} />
          <span className="b-ref" title={m.verses ? 'These verses go along with what you say next' : m.question ? 'Your question goes along with what you say next' : 'They’ll know this is the chapter you have open'}>
            {m.ref ? `${m.ref} · ${m.translation}` : 'From your questions'}
          </span>
          <IconBtn icon="close" size={13} says={m.ref ? `Leave ${m.ref} out` : 'Leave the question out'} onClick={() => (leaveOut(thread, m), toComposer())} />
        </span>
      ) : null}
      <span style={{ flex: 1 }} />
      {children}
    </div>
  );
}

/** A talk that hasn't started. The page beside it is what it's about, unless you say otherwise. */
export function Hero({ draft }: { draft: DraftId | null }) {
  const where = useRoom((s) => s.where);
  const spot = useRoom((s) => s.spot);
  const picked = useRoom((s) => s.picked);
  const pinned = useTalking((t) => Object.values(t.pinned).at(-1));
  const setPrompt = useComposerDraftStore((s) => s.setPrompt);
  const typed = useComposerDraftStore((s) => (draft ? (s.getComposerDraft(draft)?.prompt ?? '') : ''));
  const { now: acct } = useDesk(() => desk.account(), [], ['account']);
  const on = where.room === 'bible' ? (picked.length ? pickedName(picked) : chapterName(spot.book, spot.chapter)) : null;
  const starts = on ? [...OF_A_PASSAGE, ...(acct?.signedIn ? [A_REPORT] : [])] : OF_ANYTHING;
  return (
    <div className="b b-hero">
      <h1>{typed.trim() && pinned ? 'Research your question' : on ? `Ask about ${on}` : 'What do you want to understand?'}</h1>
      {typed.trim() ? null : (
        <div className="b-starts">
          {starts.map((s) => (
            <button
              key={s}
              type="button"
              className="b-chip"
              onClick={() => {
                if (draft) setPrompt(draft, s);
                toComposer();
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// --------------------------------------------------------- what's been said

/** What a question was about, over the question. */
export function SentAbout({ text }: { text: string }) {
  const { on } = asked(text);
  if (!on) return null;
  const open = () => {
    const a = anchorsIn(on)[0];
    if (!a) return;
    const whole = a.start % 1000 === 1 && a.end - a.start > 60;
    if (whole) openChapter(spotOf(a.start).book, spotOf(a.start).chapter);
    else openAt(a.start, a.end);
  };
  return (
    <span className="b" style={{ lineHeight: 1 }}>
      <button type="button" className="b-chip" title="Open it" onClick={open}>
        <Icon name="bible" size={13} />
        {on.replace(/, (\w+)$/, ' · $1')}
      </button>
    </span>
  );
}

/** The question an answer is to, and everything it was about. */
function questionOf(ref: ScopedThreadRef, run: string | null): ReturnType<typeof asked> | null {
  let last: string | null = null;
  for (const { item } of readThreadTurnItems(ref)) {
    if (item.type !== 'user_message') continue;
    if (run && item.runId !== run) continue;
    last = item.text;
    if (run) break;
  }
  return last === null ? null : asked(last);
}

/** Under an answer: the passages it names, and a place for it with your questions. */
export function UnderAnswer({ thread, run, text }: { thread: ScopedThreadRef | null; run: string | null; text: string }) {
  const shell = useThreadShell(thread);
  const nameOfAgent = useAgentNames(thread?.environmentId ?? null);
  const [kept, setKept] = useState<string | 'now' | null>(null);
  const found = useMemo(() => {
    const seen = new Map<string, Found>();
    for (const f of refsIn(text)) seen.set(passageName(f.start, f.stop), f);
    return [...seen].slice(0, 14);
  }, [text]);
  if (!thread || !text.trim()) return null;
  const keep = async () => {
    setKept('now');
    try {
      const q = questionOf(thread, run);
      const anchors = q?.on ? anchorsIn(q.on) : found.slice(0, 1).map(([, f]) => ({ start: f.start, end: f.stop }));
      const by = { kind: 'agent', agent_id: 'desktop', display_name: shell ? nameOfAgent(shell.modelSelection.instanceId) : 'An agent' } as const;
      const { id, already } = await desk.keepAnswer({ question: q?.question ?? null, text: q?.text.trim() || shell?.title || 'A question', anchors, body_md: text, by });
      setKept(id);
      tell(already ? 'It’s already with your questions' : 'Kept with your questions', { room: 'questions', id });
    } catch (e) {
      setKept(null);
      tell(says(e));
    }
  };
  return (
    <span className="b b-under">
      {kept && kept !== 'now' ? (
        <button type="button" onClick={() => go({ room: 'questions', id: kept })}>
          <Icon name="check" size={14} /> Kept
        </button>
      ) : (
        <button type="button" disabled={kept === 'now'} title="Keep this answer with your questions" onClick={() => void keep()}>
          <Icon name="questions" size={14} /> Keep
        </button>
      )}
      {found.length ? <Menu says="Passages in this answer" icon="bible" items={found.map(([name, f]) => ({ label: name, act: () => openAt(f.start, f.stop) }))} /> : null}
    </span>
  );
}

/** A report an agent laid out, drawn where it was made. */
export function InlineReport({ shown, send }: { shown: ShownReport; send: ((text: string) => Promise<void>) | undefined }) {
  const [asking, setAsking] = useState(false);
  // a draft that's been saved since has a page of its own, under the same title and passages
  const { now: kept } = useDesk(
    async () => {
      if (shown.id) return (await desk.report(shown.id)) ? shown.id : null;
      const on = (r: { anchors: ReadonlyArray<{ start: number; end: number }> }) => r.anchors.map((a) => `${a.start}-${a.end}`).join();
      return (await desk.reports()).find((r) => r.title === shown.report.title && on(r) === on(shown.report))?.id ?? null;
    },
    [shown.id, shown.report.title],
    ['research'],
  );
  return (
    <div className="b b-inline">
      <Drawn report={shown.report} passages={shown.passages} card />
      <div className="b-line b-note">
        {kept ? (
          <Btn small icon="journal" onClick={() => go({ room: 'report', id: kept })}>
            Open
          </Btn>
        ) : shown.status === 'draft' && send && kept === null ? (
          <Btn
            small
            kind="gold"
            disabled={asking}
            onClick={() => {
              setAsking(true);
              send('Save that report.').catch((e) => (setAsking(false), tell(says(e))));
            }}
          >
            {asking ? 'Asked it to save this' : 'Save with my reports'}
          </Btn>
        ) : null}
        <span className="b-soft">{kept ? 'In your journal, under Research.' : shown.status === 'pending_approval' ? 'Waiting for your OK, under Agents.' : shown.id ? 'Saved. It’s on its way here.' : ''}</span>
      </div>
    </div>
  );
}
/** A widget an agent designed, as it'll look on the phone. One that's only been shown can be tried in other colors, and added. */
export function InlineWidget({ shown, send }: { shown: ShownWidget; send: ((text: string) => Promise<void>) | undefined }) {
  const [look, setLook] = useState(shown.widget.look);
  const [asking, setAsking] = useState(false);
  const face = useMemo(() => drawShown({ ...shown, widget: { ...shown.widget, look } }), [shown, look]);
  const draft = shown.status === 'draft';
  const { now: kept } = useDesk(() => desk.hasWidget(shown.widget), [shown.widget.name], ['widgets']);
  const there = kept || shown.status === 'saved';
  return (
    <div className="b b-inline">
      <DrawnWidget face={face} tries={{ look: draft && !there ? look : null, wear: setLook }} />
      <div className="b-line b-note">
        {draft && shown.draft_id && send && kept === false ? (
          <Btn
            small
            kind="gold"
            disabled={asking}
            onClick={() => {
              setAsking(true);
              send(`Add that widget to Bible CLI${look === shown.widget.look ? '' : `, in ${LOOK_NAMES[look]}`}.`).catch((e) => (setAsking(false), tell(says(e))));
            }}
          >
            {asking ? 'Asked it to add this' : 'Add to Bible CLI'}
          </Btn>
        ) : null}
        <span className="b-soft">{there ? 'On your phone, under My widgets. Put it on your home screen from there.' : shown.status === 'pending_approval' ? 'Waiting for your OK, under Agents.' : ''}</span>
      </div>
    </div>
  );
}
/** What our own tool made, when it's a widget. */
export const widgetIn = (item: { toolName?: string | null; output?: unknown }): ShownWidget | null => (toolOf({ toolName: item.toolName ?? null }).ours ? readWidget(item.output) : null);
/** A tool's result as a report, when that's what it is. */
export const reportIn = (output: unknown): ShownReport | null => readResult(output).shown;
