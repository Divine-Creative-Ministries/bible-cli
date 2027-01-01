/** A report an agent made, laid out in its parts, and the rest of what they've saved. */
import { type Report, type ShownReport, sizeFor, WIDGET_BOX, type WidgetFace, type WidgetLook, type WidgetSize } from '@bible-cli/api-schema';
import { passageName } from '@bible-cli/scripture/names';
import { markdown, reportHtml } from '@bible-cli/report-view/html';
import style from '@bible-cli/report-view/style.css?raw';
import { drawOver, touchable } from '@bible-cli/report-view/touch';
import { tryHtml, widgetHtml } from '@bible-cli/report-view/widget';
import { CAN_COME_BACK } from '@bible-cli/study/edits';
import { parseRef } from '@divine-creative-ministries/bible-core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HERE } from '~/bible/place';
import { ago, Btn, Empty, IconBtn, Made, Menu, Sure, Trouble } from './art';
import { useAsk } from '~/bible/ask';
import { desk, useDesk, type SavedReport } from './desk';
import { bySentence, MarkBar, useMarks, useSentences, YourNotes, type Marks } from './Marks';
import { Top } from '~/bible/Room';
import say from './say.css?raw';
import { LinkGoesToo, ShareLink } from './Share';
import { Passages } from './Side';
import { go, openAt, tell, useRoom } from './state';

// the window has these fonts already, and a report's own page asks our server for them
const CSS = `${style.replace(/@font-face\s*\{[^}]*\}/g, '').replaceAll(':root', ':host').replace(/\[data-theme=dark\]/g, ':host([data-theme=dark])').replace(/html,body\{/, ':host{display:block;').replace(/(^|\n)body\{/, '$1:host{')}
#report{border-radius:0;min-height:100%}
:host([data-card]) #report{border-radius:20px}
.parts{max-width:720px;margin-inline:auto}
.ref{cursor:pointer}.ref:hover{text-decoration:underline;text-underline-offset:3px}
@container (max-width:520px){.cover{padding-right:28px;padding-bottom:112px}}
.night{--b-fill:rgba(243,236,221,.09);--b-fill2:rgba(243,236,221,.2);--b-cursor:#f3ecdd;--b-amber:#6a4a16;--b-rose:#6b3326;--b-sage:#2f4d40;--b-sky:#2c4560;--b-lilac:#4b3a5c}
:host(:not([data-theme=dark])) .cover{--b-amber:#fbdc9b;--b-cursor:#12131c}
${say}`;
/** the parts of a report that are the agent's own words */
const WORDS = '.cover .summary, .text > p:not(.sure), .text li, .idea p, .note p, .note li, .outline li p, .stops li p, .questions li p, tbody th, tbody td';

/** Draws it the way a chat app would, in a tree of its own so neither's styles reach the other. */
export function Drawn({ report, passages, card, marks }: { report: Report; passages: ShownReport['passages']; card?: boolean; /** its sentences can be marked */ marks?: Marks }) {
  const box = useRef<HTMLDivElement>(null);
  const ask = useAsk();
  const asking = useRef(ask);
  asking.current = ask;
  const html = useMemo(() => reportHtml(report, passages, { canAsk: true }), [report, passages]);
  const dark = useDark();
  const markable = !!marks;
  useEffect(() => {
    const root = box.current!.shadowRoot ?? box.current!.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style><div id="report">${html}</div>`;
    if (markable) bySentence(root, WORDS);
    const click = (e: Event) => {
      const el = e.target as HTMLElement;
      const q = el.closest<HTMLElement>('[data-ask]')?.dataset.ask;
      if (q) return void asking.current({ fresh: true, prompt: `From the report “${report.title}”: ${q}` });
      const ref = el.closest('.ref')?.textContent;
      if (!ref) return;
      try {
        const r = parseRef(ref.split(' · ')[0]!);
        openAt(r.start, r.end);
      } catch {
        // a Strong's number is set the same way, and doesn't open
      }
    };
    root.addEventListener('click', click);
    touchable(root);
    return () => root.removeEventListener('click', click);
  }, [html, report.title, markable]);
  useSentences(() => box.current?.shadowRoot, html, marks);
  return <div ref={box} data-theme={dark ? 'dark' : undefined} data-card={card ? '' : undefined} />;
}
/** Research that isn't laid out in parts. */
function Prose({ text, marks }: { text: string; marks: Marks }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current!.innerHTML = markdown(text);
    bySentence(box.current!, 'p, li');
  }, [text]);
  useSentences(() => box.current, text, marks);
  return <div ref={box} className="b-prose" />;
}
/** A home screen widget, the way a phone will draw it. Its buttons say what they'd do there. `tries` puts the sizes under it, and the colors when it isn't in the app yet. */
export function DrawnWidget({ face, tries }: { face: WidgetFace; tries?: { look: WidgetLook | null; wear: (look: WidgetLook) => void } }) {
  const box = useRef<HTMLDivElement>(null);
  const dark = useDark();
  const [size = sizeFor(face), setSize] = useState<WidgetSize>();
  const [night = dark, setNight] = useState<boolean>();
  const wear = useRef(tries?.wear);
  wear.current = tries?.wear;
  const under = tries ? tryHtml(size, night, tries.look) : '';
  useEffect(() => {
    const root = box.current!.shadowRoot ?? box.current!.attachShadow({ mode: 'open' });
    drawOver(root, `<style>${CSS}.shelf{padding:0;justify-items:start}.shelf h1{display:none}.try,.colors{justify-content:start}.try{padding:12px 0 0}.colors{margin-left:-8px}.says{margin:10px 0 0;font:13px/1.45 var(--body);color:var(--soft)}.says:empty{display:none}</style>${widgetHtml(face, night, size)}${under}<p class="says" role="status"></p>`, {
      size: setSize,
      look: (to) => wear.current?.(to),
      night: () => setNight(!night),
    });
  }, [face, night, size, under]);
  return <div ref={box} data-theme={dark ? 'dark' : undefined} style={{ maxWidth: WIDGET_BOX.medium[0] }} />;
}
function useDark(): boolean {
  const read = () => document.documentElement.classList.contains('dark');
  const [dark, setDark] = useState(read);
  useEffect(() => {
    const watch = new MutationObserver(() => setDark(read()));
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => watch.disconnect();
  }, []);
  return dark;
}

const laidOut = (r: SavedReport): Report => ({ title: r.title, summary: r.summary, anchors: r.anchors, refs: r.anchors.map((a) => passageName(a.start, a.end)), tags: r.tags, sources: r.method ? r.method.split('\n').filter(Boolean) : [], blocks: r.blocks ?? [] });

export function ReportRoom() {
  const where = useRoom((s) => s.where);
  return where.room === 'report' ? <Saved key={where.id} id={where.id} /> : null;
}
function Saved({ id }: { id: string }) {
  const { now, trouble } = useDesk(async () => {
    const r = await desk.report(id);
    return { r, other: await desk.reportVersions(id), passages: r?.blocks ? await desk.passagesFor(r.blocks) : {} };
  }, [id], ['research']);
  const [removing, setRemoving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const r = now?.r;
  const drawn = useMemo(() => (r?.blocks ? laidOut(r) : null), [r]);
  const marks = useMarks(id, r ? `${r.summary ?? ''}\n${r.body_md}` : '');
  if (!now) return trouble ? <Trouble says={trouble} /> : null;
  if (!r)
    return (
      <>
        <Top title="Report" />
        <Empty title="Not here yet" act={<Btn onClick={() => go({ room: 'journal', tab: 'research' })}>All research</Btn>}>
          It may still be on its way to {HERE}, or it was deleted.
        </Empty>
      </>
    );
  const version = (to: string | null, says: string) =>
    to ? (
      <button type="button" className="b-link" onClick={() => useRoom.setState({ where: { room: 'report', id: to } })}>
        {says}
      </button>
    ) : null;
  return (
    <>
      <Top
        title={
          <button type="button" className="b-plain" style={{ font: 'inherit' }} onClick={() => go({ room: 'journal', tab: 'research' })}>
            Research
          </button>
        }
      >
        <IconBtn icon={r.agent_visible ? 'eye' : 'eyeOff'} says={r.agent_visible ? 'Agents can see this. Hide it from them' : 'Hidden from agents. Show it to them'} role="switch" aria-checked={r.agent_visible} onClick={() => void desk.showReport(id, !r.agent_visible)} />
        <Menu
          says="More"
          items={[
            { label: r.blocks ? 'Share this report' : 'Share this research', icon: 'share', act: () => setSharing(true) },
            {
              label: 'Copy as text',
              icon: 'copy',
              act: () => void navigator.clipboard.writeText(`${r.title}\n\n${r.body_md}`).then(() => tell('Copied')),
            },
            { label: r.blocks ? 'Delete report' : 'Delete research', icon: 'trash', danger: true, act: () => setRemoving(true) },
          ]}
        />
      </Top>
      <div style={{ position: 'relative', display: 'flex', flex: 1, minWidth: 0, minHeight: 0 }}>
        <div className="b-page b-scroll" style={{ ...(drawn ? { background: 'var(--b-raised)' } : null), ...(marks.picked.length ? { paddingBottom: 90 } : null) }}>
          {drawn ? <Drawn report={drawn} passages={now.passages} marks={marks} /> : null}
          <div className="b-inner" style={drawn ? { paddingTop: 0 } : undefined}>
            {drawn ? null : (
              <>
                <h1 style={{ marginTop: 8 }}>{r.title}</h1>
                {r.summary ? (
                  <div style={{ font: '500 18px/1.4 var(--b-head)', margin: '14px 0' }}>
                    <Prose text={r.summary} marks={marks} />
                  </div>
                ) : null}
                <Prose text={r.body_md} marks={marks} />
                {r.anchors.length ? (
                  <>
                    <h3 className="b-section">Passages</h3>
                    <Passages of={r.anchors} />
                  </>
                ) : null}
                {r.method ? (
                  <>
                    <h3 className="b-section">How it was done</h3>
                    <p>{r.method}</p>
                  </>
                ) : null}
              </>
            )}
            <YourNotes marks={marks} />
            <p className="b-line b-soft b-note" style={{ marginTop: 26 }}>
              <Made by={r.source} words="Saved by" />
              {ago(r.created_at)}
              {r.agent_visible ? '' : ' · hidden from agents'}
            </p>
            <div className="b-line" style={{ gap: 16, marginTop: 14 }}>
              {version(now.other.newer, 'There’s a newer version')}
              {version(now.other.earlier, 'The earlier version')}
              {r.question_id ? (
                <button type="button" className="b-link" onClick={() => go({ room: 'questions', id: r.question_id! })}>
                  The question it answers
                </button>
              ) : null}
              {r.conversation_url && /^https:\/\//.test(r.conversation_url) ? (
                <button type="button" className="b-link" onClick={() => void desk.open(r.conversation_url!)}>
                  Open the conversation it came from
                </button>
              ) : null}
            </div>
          </div>
        </div>
        {marks.picked.length ? <MarkBar marks={marks} /> : null}
      </div>
      {removing ? (
        <Sure title={r.blocks ? 'Delete this report?' : 'Delete this research?'} yes="Delete" close={() => setRemoving(false)} act={async () => (await desk.deleteReport(id), go({ room: 'journal', tab: 'research' }))}>
          {r.title} <br />
          {CAN_COME_BACK}
          <LinkGoesToo kind="report" id={id} />
        </Sure>
      ) : null}
      {sharing ? <ShareLink kind="report" id={id} close={() => setSharing(false)} /> : null}
    </>
  );
}
