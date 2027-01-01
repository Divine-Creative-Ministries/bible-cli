/** The window beside the sidebar: a room, a talk, or both next to each other. */
import { useRouterState } from '@tanstack/react-router';
import { type ReactNode, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SidebarInset } from '~/components/ui/sidebar';
import { useShownThreadRouteTarget } from '~/hooks/useShownThreadRouteTarget';
import { AccountRoom } from './Account';
import { AgentsRoom, AskAgain, ConsentOver } from './Agents';
import { openPlace, takeBack } from './Changes';
import { follow } from './follow';
import { CodeOver } from './Codes';
import { HighlightsOver } from './Colors';
import { FolderOver } from './Folders';
import { Btn, IconBtn, keys, MAC } from './art';
import { useAsk, useCloseTalk } from './ask';
import { desk, onNews, type Heard } from './desk';
import { keepWhatWasLeft } from './drafts';
import { Go } from './Go';
import { Journal } from './Journal';
import { NoteOver, QuestionOver } from './Notes';
import { Listening, useGoingAlong } from './Listening';
import { playing, toggle, usePlayer } from './player';
import { useTellTalks } from './Nav';
import { Plans } from './Plans';
import { AnsweredOver } from './Prayers';
import { Questions } from './Questions';
import { Reader } from './Reader';
import { ReportRoom } from './Report';
import { late } from './late';
import { useOpening } from './Opening';
import { back, go, lay, nameOf, pickAll, setBeside, setSplit, showSide, start, tell, turn, useRoom, type RoomName } from './state';
import { watchTalk } from './Talk';
import { NowOpens, OfferLogin } from './Login';
import { isMeOver, MeOver } from './Me';
import { useUnsent } from './unsent';
import { NowSaved, Welcome } from './Welcome';

/** The narrowest a page and a talk can each be and still be read. */
const LEAST = 420;

const Browse = late(async () => (await import('./around/Around')).BrowseRoom);
const ROOMS: Record<RoomName, () => ReactNode> = { bible: () => <Reader />, journal: () => <Journal />, questions: () => <Questions />, plans: () => <Plans />, agents: () => <AgentsRoom />, report: () => <ReportRoom />, account: () => <AccountRoom />, browse: () => <Browse /> };
export const ORDER = ['bible', 'journal', 'questions', 'plans', 'agents'] as const;

export function BibleDesk({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  // pairing and the rest of the engine's own pages are shown as they are
  const ours = path === '/' || /^\/(draft|settings|usage)(\/|$)/.test(path) || /^\/[^/]+\/[^/]+\/?$/.test(path);
  return ours && window.bible ? <Desk>{children}</Desk> : children;
}

function Desk({ children }: { children: ReactNode }) {
  const { shownTarget } = useShownThreadRouteTarget();
  const ready = useRoom((s) => s.ready);
  const { room } = useRoom((s) => s.where);
  const beside = useRoom((s) => s.beside);
  const split = useRoom((s) => s.split);
  const over = useRoom((s) => s.over);
  const fits = useRoom((s) => s.fits);
  const came = useRoom((s) => s.came);
  const listening = usePlayer((s) => s.open);
  const close = useCloseTalk();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void start();
    void keepWhatWasLeft().catch(console.error);
    const watch = new ResizeObserver(([e]) => useRoom.setState({ fits: e!.contentRect.width >= LEAST * 2 }));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  useKeys(!!shownTarget);
  useUnsent(shownTarget);
  useTellTalks();
  useOpening(!!shownTarget && !(beside && fits));
  useGoingAlong();
  useEffect(() => {
    void desk.cameBy().then((link) => link && follow(link));
    return onNews((n) => {
      if (n.kind === 'link') {
        void desk.cameBy(); // it was heard here, so it isn't waiting any more
        follow(n.link);
      }
      if (n.kind === 'arrived' && n.what.kind === 'edit') {
        const { id, where, undid } = n.what;
        useRoom.setState({ word_: { text: n.words, ...(where ? { open: () => openPlace(where) } : null), ...(undid ? null : { undo: id }) } });
      } else if (n.kind === 'arrived') tell(n.words, n.what.kind === 'widget' ? undefined : n.what.kind === 'research' ? { room: 'report', id: n.what.id } : n.what.kind === 'plan' || n.what.kind === 'guide' ? { room: 'plans', id: n.what.id } : n.what.kind === 'note' ? { room: 'journal', tab: 'notes' } : { room: 'questions', id: n.what.id });
    });
  }, []);

  // the page with the words lies over all of it, the engine's own parts too
  useLayoutEffect(() => {
    const root = document.getElementById('root');
    if (!listening || !root) return;
    root.inert = true;
    return () => void (root.inert = false);
  }, [listening]);

  const talking = !!shownTarget;
  const both = talking && beside && fits;
  // where there's only space for one, going somewhere puts the talk away
  const last = useRef(came);
  useEffect(() => {
    if (last.current === came) return;
    last.current = came;
    if (talking && !fits) close();
  }, [came]);
  return (
    <SidebarInset className="h-dvh min-h-0 min-w-0 overflow-hidden">
      <div ref={box} className="b-desk">
        <section className="b b-pane b-first b-last" hidden={talking && !both} data-room={room} style={both ? { width: `${split * 100}%` } : { flex: 1 }}>
          <div className="b-room">{ready ? ROOMS[room]() : null}</div>
        </section>
        {both ? <Split box={box} /> : null}
        <section className="b-pane b-last" hidden={!talking} data-talk="" data-alone={both ? undefined : ''} style={{ flex: 1 }} ref={watchTalk}>
          {children}
        </section>
      </div>
      {listening ? createPortal(<Listening />, document.body) : null}
      {over === 'go' ? <Go /> : null}
      {over === 'consent' ? <ConsentOver /> : null}
      {over === 'highlights' ? <HighlightsOver /> : null}
      {isMeOver(over) ? <MeOver at={over} /> : null}
      {over && typeof over === 'object' && 'kind' in over ? <HighlightsOver key={over.kind} open={over.kind} /> : null}
      {over && typeof over === 'object' && 'code' in over ? <CodeOver key={over.given} {...over} /> : null}
      {over && typeof over === 'object' && 'folder' in over ? <FolderOver key={over.folder} id={over.folder === 'new' ? undefined : over.folder} /> : null}
      {over && typeof over === 'object' && 'answered' in over ? <AnsweredOver key={over.answered} id={over.answered} /> : null}
      {over && typeof over === 'object' && 'note' in over ? <NoteOver key={JSON.stringify(over.note)} {...over.note} /> : null}
      {over && typeof over === 'object' && 'question' in over ? <QuestionOver key={JSON.stringify(over.question)} {...over.question} /> : null}
      <Word />
      <AskAgain clear={over === null && !listening} />
      <OfferLogin clear={over === null && !listening} />
      <NowOpens clear={over === null && !listening} />
      <NowSaved />
      <Welcome />
    </SidebarInset>
  );
}

/** The line between the page and the talk. Drag it, or move it with the arrow keys. */
function Split({ box }: { box: React.RefObject<HTMLDivElement | null> }) {
  const split = useRoom((s) => s.split);
  const [held, setHeld] = useState(false);
  const move = (e: PointerEvent) => {
    if (!held) return;
    const r = box.current!.getBoundingClientRect();
    setSplit(Math.max(LEAST, Math.min(r.width - LEAST, e.clientX - r.left)) / r.width);
  };
  return (
    <div
      className="b-split"
      role="separator"
      aria-orientation="vertical"
      aria-label="How wide the page is"
      aria-valuenow={Math.round(split * 100)}
      aria-valuemin={30}
      aria-valuemax={74}
      tabIndex={0}
      data-held={held ? '' : undefined}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setHeld(true);
      }}
      onPointerMove={move}
      onPointerUp={() => setHeld(false)}
      onPointerCancel={() => setHeld(false)}
      onDoubleClick={() => setSplit(0.56)}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowLeft' ? -0.03 : e.key === 'ArrowRight' ? 0.03 : 0;
        if (!by) return;
        e.preventDefault();
        e.stopPropagation();
        setSplit(split + by);
      }}
    />
  );
}

/** Back to the page or room you came here from. */
export function BackButton() {
  const from = useRoom((s) => s.past.at(-1));
  return from ? <IconBtn icon="return" says={`Back to ${nameOf(from)}`} keys={keys('[')} onClick={back} /> : null;
}

/** Something that just happened, in a few words, with a way to it. */
function Word() {
  const word = useRoom((s) => s.word_);
  useEffect(() => {
    if (!word) return;
    const t = setTimeout(() => useRoom.setState({ word_: null }), word.go || word.open || word.undo ? 9000 : 3600);
    return () => clearTimeout(t);
  }, [word]);
  return (
    <div role="status">
      {word ? (
        <div className="b b-night b-word">
          <span className="b-clamp">{word.text}</span>
          {word.undo ? (
            <Btn small onClick={() => void takeBack(word.undo!)}>
              Undo
            </Btn>
          ) : null}
          {word.go || word.open ? (
            <Btn
              kind="gold"
              small
              onClick={() => {
                useRoom.setState({ word_: null });
                if (word.go) go(word.go);
                else word.open!();
              }}
            >
              {word.does ?? 'Open'}
            </Btn>
          ) : (
            <span style={{ width: 8 }} />
          )}
        </div>
      ) : null}
    </div>
  );
}

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/** Is something laid over the window, with keys of its own: settings and the like, a page of ours, the one for listening, or the first ones there are? */
const covered = () => !!document.querySelector('[role="dialog"][data-open], .b-over, .hear-page, .b-welcome');
/** The Settings in the app's menu, and its key. */
export const openSettings = () => (covered() ? undefined : go({ room: 'account' }));
/** On the last of the first pages, going to a passage is how you begin. Anywhere else over the window it does nothing. */
const beginElsewhere = () => document.querySelector<HTMLElement>('[data-elsewhere]')?.click();
/**
 * Undo from the menu. It's handed to what you're writing in as the key for it,
 * because that keeps its own list of what to take back. A plain field doesn't
 * take the key, and the browser does it there.
 */
function undo(what: 'undo' | 'redo'): void {
  const key = new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', keyCode: 90, metaKey: MAC, ctrlKey: !MAC, shiftKey: what === 'redo', bubbles: true, cancelable: true });
  if ((document.activeElement ?? document.body).dispatchEvent(key)) document.execCommand(what);
}
function useKeys(talking: boolean): void {
  const ask = useAsk();
  const close = useCloseTalk();
  const now = useRef({ ask, close, talking });
  now.current = { ask, close, talking };
  useEffect(
    () =>
      onNews((n) => {
        if (n.kind !== 'menu') return;
        const does = n.does;
        if (does === 'undo' || does === 'redo') return undo(does);
        if (covered()) return does === 'passage' ? beginElsewhere() : undefined;
        if (does === 'find') lay('go');
        else if (does === 'passage') (go({ room: 'bible' }), lay('books'));
        else if (does === 'talk') void now.current.ask({ fresh: true });
        else if (does === 'back') back();
        else go({ room: does });
      }),
    [],
  );
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const s = useRoom.getState();
      if (e.isComposing || e.defaultPrevented) return;
      const mod = MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      const k = e.key.toLowerCase();
      const run = (f: () => void) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        f();
      };
      if (mod && !e.altKey && !e.shiftKey) {
        // with something else open it does nothing, rather than open their own search over it
        if (k === 'k') return run(() => (s.over === 'go' ? lay(null) : covered() ? undefined : lay('go')));
        // a new talk is the engine's own key too, and it would start one underneath
        if (covered()) return k === 'l' ? run(beginElsewhere) : k === 'n' ? run(() => undefined) : undefined;
        if (k === 'l') return run(() => (s.where.room === 'bible' ? lay('books') : (go({ room: 'bible' }), lay('books'))));
        if (k === 'n') return run(() => void now.current.ask({ fresh: true }));
        if (k === 'j') return run(() => void now.current.ask());
        if (k === '[') return run(back);
        if (k === '\\' && now.current.talking) return run(() => setBeside(!s.beside));
        const to = ORDER[Number(k) - 1];
        if (to) return run(() => go({ room: to }));
        if (k === 'c' && s.picked.length && !typing(e.target) && getSelection()?.isCollapsed !== false) return run(() => document.querySelector<HTMLElement>('[data-copy]')?.click());
        return;
      }
      if (covered() || typing(e.target) || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key === 'Escape') {
        // your colors or a menu, open over the verses you picked, and a passage over a page close first
        if (document.querySelector('.b-pop, .b-peek, .b-menu')) return;
        if (s.picked.length) return run(() => pickAll([]));
        if (s.side) return run(() => showSide(null));
        return;
      }
      const inTalk = e.target instanceof Element && e.target.closest('[data-talk]');
      if (inTalk || e.shiftKey) return;
      if (e.key === ' ' && playing() && !(e.target instanceof Element && e.target.closest('button, a, summary, [role="slider"]'))) return run(toggle);
      if (s.where.room !== 'bible') return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        // a tab or a slider with the focus keeps its arrows
        if (e.target instanceof Element && e.target.closest('[role="radiogroup"], [role="slider"], [role="separator"], [role="menu"]')) return;
        run(() => turn(e.key === 'ArrowLeft' ? -1 : 1));
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
}

/** A room's name across its top, with what can be done there. */
export function Top({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <header className="b-top">
      <BackButton />
      <h1 style={{ fontSize: 19, letterSpacing: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</h1>
      <span className="b-space" />
      {children}
    </header>
  );
}
