/** The window in a browser: the same rooms as the desktop app's, with a sidebar where there's room and tabs along the bottom on a phone. */
import { Component, type ReactNode, useEffect, useRef, useState, type TouchEvent } from 'react';
import { AccountRoom } from '~/bible/Account';
import { AgentsRoom, AskAgain, ConsentOver } from '~/bible/Agents';
import { Btn, IconBtn, MAC } from '~/bible/art';
import { openPlace, takeBack } from '~/bible/Changes';
import { CodeOver } from '~/bible/Codes';
import { HighlightsOver } from '~/bible/Colors';
import { onNews } from '~/bible/desk';
import { keepWhatWasLeft } from '~/bible/drafts';
import { FolderOver } from '~/bible/Folders';
import { Go } from '~/bible/Go';
import { Journal } from '~/bible/Journal';
import { late } from '~/bible/late';
import { Listening, Small, useGoingAlong } from '~/bible/Listening';
import { NowOpens, OfferLogin } from '~/bible/Login';
import { isMeOver, MeBtn, MeOver } from '~/bible/Me';
import { useTaking } from '~/bible/mic';
import { NoteOver, QuestionOver } from '~/bible/Notes';
import { useOpening } from '~/bible/Opening';
import { playing, toggle, usePlayer } from '~/bible/player';
import { Plans } from '~/bible/Plans';
import { AnsweredOver } from '~/bible/Prayers';
import { Questions } from '~/bible/Questions';
import { Reader } from '~/bible/Reader';
import { Unkept } from '~/bible/Recorder';
import { ReportRoom } from '~/bible/Report';
import { back, go, lay, nameOf, pickAll, showSide, tell, turn, useRoom, type RoomName } from '~/bible/state';
import { keepAddress, openFirst } from './address.ts';
import { AskOver, useAsking } from './ask.tsx';
import { Getting } from './Extras.tsx';
import { Hello } from './Hello.tsx';
import { Nav, Tabs } from './Nav.tsx';

// the maps, the names and the photos are only fetched once they're asked for
const Browse = late(async () => (await import('~/bible/around/Around')).BrowseRoom);
const ROOMS: Record<RoomName, () => ReactNode> = { bible: () => <Reader />, journal: () => <Journal />, questions: () => <Questions />, plans: () => <Plans />, agents: () => <AgentsRoom />, report: () => <ReportRoom />, account: () => <AccountRoom />, browse: () => <Browse /> };
export const ORDER = ['bible', 'journal', 'questions', 'plans', 'agents'] as const;

/** Opens what the address says, or where you stopped. */
let opened: Promise<void> | null = null;
const opens = (): Promise<void> =>
  (opened ??= openFirst(location.pathname, location.search).then(() => {
    // where you've been in this window starts here, not at the page it would have opened by itself
    useRoom.setState({ past: [] });
    keepAddress([
      { away: () => (useAsking.getState().how ? () => useAsking.setState({ how: null }) : null), subscribe: useAsking.subscribe },
      { away: () => (usePlayer.getState().open ? () => usePlayer.setState({ open: false }) : null), subscribe: usePlayer.subscribe },
    ]);
  }));

export function Room() {
  const ready = useRoom((s) => s.ready);
  const { room } = useRoom((s) => s.where);
  const over = useRoom((s) => s.over);
  const asking = useAsking((s) => s.how);
  const listening = usePlayer((s) => s.open);
  const unkept = useTaking((t) => !!t.now?.over);
  const [here, setHere] = useState(false);
  useEffect(() => {
    void opens().then(() => setHere(true));
    void keepWhatWasLeft().catch(console.error);
  }, []);
  useKeys();
  useOpening(false);
  useArrivals();
  useGoingAlong();
  const swipe = useSwipe();
  return (
    <Whole>
      <div className="web-window" inert={listening}>
        <Nav />
        <main className="b web-main" {...swipe}>
          <div className="b-room">{ready && here ? <Whole key={room}>{ROOMS[room]()}</Whole> : null}</div>
          <Getting opening={!here} />
        </main>
        <Small />
        <Tabs />
      </div>
      {listening ? <Listening /> : null}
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
      <AskOver />
      <Unkept />
      <Word />
      <AskAgain clear={over === null && !asking && !listening} />
      <OfferLogin clear={over === null && !asking && !listening && !unkept} />
      <NowOpens clear={over === null && !asking && !listening && !unkept} />
      {here ? <Hello clear={over === null && !asking && !listening} /> : null}
    </Whole>
  );
}

/** If a page can't be drawn, the rest of the window still works, and nothing you've saved is touched. */
class Whole extends Component<{ children: ReactNode }, { broke: boolean }> {
  override state = { broke: false };
  static getDerivedStateFromError = () => ({ broke: true });
  override render() {
    if (!this.state.broke) return this.props.children;
    return (
      <div className="b b-empty">
        <h2>This page couldn’t be shown</h2>
        <p className="b-soft">What you’ve saved is still here.</p>
        <div style={{ marginTop: 18 }}>
          <Btn kind="main" onClick={() => location.reload()}>
            Load it again
          </Btn>
        </div>
      </div>
    );
  }
}

/** Something an agent did while you were here, in a few words, with a way to it. */
function useArrivals(): void {
  useEffect(
    () =>
      onNews((n) => {
        if (n.kind !== 'arrived') return;
        const w = n.what;
        if (w.kind === 'edit') useRoom.setState({ word_: { text: n.words, ...(w.where ? { open: () => openPlace(w.where!) } : null), ...(w.undid ? null : { undo: w.id }) } });
        else tell(n.words, w.kind === 'widget' ? undefined : w.kind === 'research' ? { room: 'report', id: w.id } : w.kind === 'plan' || w.kind === 'guide' ? { room: 'plans', id: w.id } : w.kind === 'note' ? { room: 'journal', tab: 'notes' } : { room: 'questions', id: w.id });
      }),
    [],
  );
}

/** Back to the page or room you came here from. */
export function BackButton() {
  const from = useRoom((s) => s.past.at(-1));
  // a page somebody sent you a link to has nothing before it, but it's one of many
  const alone = useRoom((s) => s.where.room === 'browse' && s.where.stop.at !== 'browse');
  if (from) return <IconBtn icon="return" says={`Back to ${nameOf(from)}`} onClick={back} />;
  return alone ? <IconBtn icon="return" says="Browse" onClick={() => go({ room: 'browse', stop: { at: 'browse' } })} /> : null;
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
const covered = () => !!document.querySelector('.b-over, .hear-page');

/** The desktop's keys, but for the ones a browser needs itself. `/` finds, the way it does on most sites. */
function useKeys(): void {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented) return;
      const s = useRoom.getState();
      const k = e.key.toLowerCase();
      const run = (f: () => void) => {
        e.preventDefault();
        f();
      };
      if ((MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey && !e.shiftKey) {
        if (k === 'k') return run(() => (s.over === 'go' ? lay(null) : covered() ? undefined : lay('go')));
        if (k === 'c' && !covered() && s.picked.length && !typing(e.target) && getSelection()?.isCollapsed !== false) return run(() => document.querySelector<HTMLElement>('[data-copy]')?.click());
        return;
      }
      if (covered() || typing(e.target) || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key === '/') return run(() => lay('go'));
      if (e.key === 'Escape') {
        if (document.querySelector('.b-pop, .b-peek')) return;
        if (s.picked.length) return run(() => pickAll([]));
        if (s.side) return run(() => showSide(null));
        return;
      }
      if (e.shiftKey) return;
      const on = e.target instanceof Element ? e.target : null;
      if (e.key === ' ' && playing() && !on?.closest('button, a, summary, [role="slider"]')) return run(toggle);
      if (s.where.room !== 'bible') return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (on?.closest('[role="radiogroup"], [role="slider"], [role="separator"], [role="menu"]')) return;
        run(() => turn(e.key === 'ArrowLeft' ? -1 : 1));
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
}

/** A swipe across the page turns it, as on the phone. One that began at the edge is the browser's own. */
function useSwipe() {
  const from = useRef<{ x: number; y: number; at: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      const t = e.touches[0]!;
      const page = e.target instanceof Element && e.target.closest('[data-reader]');
      from.current = page && e.touches.length === 1 && t.clientX > 28 && t.clientX < innerWidth - 28 ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
    },
    onTouchEnd: (e: TouchEvent) => {
      const a = from.current;
      from.current = null;
      if (!a || getSelection()?.isCollapsed === false) return;
      const t = e.changedTouches[0]!;
      const [x, y] = [t.clientX - a.x, t.clientY - a.y];
      if (Math.abs(x) > 70 && Math.abs(x) > 2.5 * Math.abs(y) && Date.now() - a.at < 600) turn(x < 0 ? 1 : -1);
    },
    onTouchCancel: () => void (from.current = null),
  };
}

/** A room's name across its top, with what can be done there. */
export function Top({ title, children }: { title: ReactNode; children?: ReactNode }) {
  const settings = useRoom((s) => s.where.room === 'account');
  return (
    <header className="b-top">
      <BackButton />
      <h1 style={{ fontSize: 19, letterSpacing: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</h1>
      <span className="b-space" />
      {children}
      <IconBtn icon="search" says="Search" className="b-icon web-phone" onClick={() => lay('go')} />
      {settings ? null : <MeBtn />}
    </header>
  );
}

