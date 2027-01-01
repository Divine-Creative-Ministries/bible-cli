/** The Bible room: the page, the verses you pick on it, and what's beside it. */
import { kindOf, type HighlightKey, type Note } from '@bible-cli/api-schema';
import { isLine, lastOffsets, layoutChapter, notesByVerse, splitAfter, withDoubted, type PageBlock, type Piece } from '@bible-cli/scripture/layout';
import { chapterName } from '@bible-cli/scripture/names';
import { TRANSLATIONS, type TranslationId } from '@bible-cli/scripture/packs';
import { passageLink } from '@bible-cli/study/links';
import { type CSSProperties, memo, type MouseEvent, Fragment, type ReactNode, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from 'react';
import { Btn, dayOf, glyphOf, Icon, IconBtn, inkBehind, keys, Mark, Menu, Over, Seg, SwitchRow, Trouble, withKeys, type Kind } from './art';
import { canSend, sendWhat } from './clip';
import { Colors, useLegend } from './Colors';
import { useAsk } from '~/bible/ask';
import { LooksMore, PageExtras } from '~/bible/Extras';
import { NoteLine, NoteMark, NotesHere } from './Here';
import { BackButton } from '~/bible/Room';
import { desk, says, useDesk } from './desk';
import { late } from './late';
import { Picker } from './Picker';
import { PlanFoot } from './Plan';
import { Second } from './Second';
import { Side } from './Side';
import { useUnder, WordsHere, type Under } from './Under';
import { asOpened, chapterBeside, idOf, lay, openAt, LEADS, pick, pickAll, pickedName, secondTo, setEnglishOrder, setLook, setTranslation, showSide, SIZES, spans, tell, turn, useRoom, type Spot } from './state';

const PosterOver = late(
  async () => (await import('./Poster')).default,
  (sorry, { close }) => (
    <Over says="Make a poster" close={close} width={420}>
      {sorry}
    </Over>
  ),
);
export const NAMES: Record<TranslationId, string> = { BSB: 'Berean Standard Bible', KJV: 'King James Version', WEB: 'World English Bible', ASV: 'American Standard Version' };

export function Reader() {
  const spot = useRoom((s) => s.spot);
  const translation = useRoom((s) => s.translation);
  const side = useRoom((s) => s.side);
  const over = useRoom((s) => s.over);
  const two = useRoom((s) => s.look.two);
  const { book, chapter } = spot;
  const [looks, setLooks] = useState(false);
  const [before, after] = [chapterBeside(spot, -1), chapterBeside(spot, 1)];
  return (
    <>
      <header className="b-top">
        <BackButton />
        <button type="button" className="b-place" aria-haspopup="dialog" aria-expanded={over === 'books'} title={withKeys('Choose a book and chapter', 'L')} onClick={() => lay('books')}>
          <Mark width={30} />
          <h1 style={{ font: 'inherit', letterSpacing: 0 }}>{chapterName(book, chapter)}</h1>
        </button>
        <IconBtn icon="left" says={before ? `Back to ${chapterName(before.book, before.chapter)}` : 'This is the first chapter'} keys="←" disabled={!before} data-turn="" onClick={() => turn(-1)} />
        <IconBtn icon="right" says={after ? `On to ${chapterName(after.book, after.chapter)}` : 'This is the last chapter'} keys="→" disabled={!after} data-turn="" onClick={() => turn(1)} />
        <span className="b-space" />
        <PageExtras />
        <div className="b-version" data-two={two ? '' : undefined}>
          <TranslationMenu is={translation} pick={setTranslation} />
        </div>
        <IconBtn icon="settings" says="How the page looks" onClick={() => setLooks(true)} aria-haspopup="dialog" />
        <IconBtn icon="around" says="What’s beside the page" on={!!side} aria-pressed={!!side} onClick={() => showSide(side ? null : 'around')} />
      </header>
      <div className="b-read">
        <Page />
        {side ? <Side /> : null}
      </div>
      {over === 'books' ? <Picker /> : null}
      {looks ? <Looks close={() => setLooks(false)} /> : null}
    </>
  );
}

/** The versions that are here. */
export function useVersions(): readonly TranslationId[] {
  const { now: here } = useDesk(() => desk.packs(), []);
  return TRANSLATIONS.filter((t) => !here || here.includes(t));
}
export function TranslationMenu({ is, not, long, pick }: { is: TranslationId; not?: TranslationId; long?: boolean; pick: (t: TranslationId) => void }) {
  const all = useVersions();
  const { two, second } = useRoom((s) => s.look);
  const others = all.filter((t) => t !== is);
  return (
    <div className="b-wide">
      <Menu
        says={`${not ? 'Second version' : 'Translation'}: ${NAMES[is]}`}
        words={long ? NAMES[is] : is}
        icon="down"
        items={[
          ...TRANSLATIONS.filter((t) => t === is || (all.includes(t) && t !== not)).map((t) => ({ label: NAMES[t], on: t === is, act: () => pick(t) })),
          !not && !two && others.length ? { label: 'Read two at once', icon: 'split' as const, act: () => setLook({ two: true, second: others.includes(second) ? second : others[0]! }) } : null,
        ]}
      />
    </div>
  );
}

function Looks({ close }: { close: () => void }) {
  const look = useRoom((s) => s.look);
  const english = useRoom((s) => s.englishOrder);
  const translation = useRoom((s) => s.translation);
  const others = useVersions().filter((t) => t !== translation);
  return (
    <Over says="How the page looks" close={close} width={460}>
      <div style={{ padding: '22px 24px 24px' }}>
        <div className="b-line" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <h2>The page</h2>
          <IconBtn icon="close" says="Close" onClick={close} />
        </div>
        <p className="b-quote" style={{ fontSize: SIZES[look.size], lineHeight: LEADS[look.spacing], minHeight: 118, overflow: 'hidden' }}>
          Your word is a lamp to my feet and a light to my path.
        </p>
        <div className="b-rows" style={{ marginTop: 16 }}>
          <div className="b-row">
            <h3 style={{ flex: 1 }}>Size</h3>
            <IconBtn icon="minus" says="Smaller" data-first="" disabled={look.size === 0} onClick={() => setLook({ size: look.size - 1 })} />
            <span className="b-ref" style={{ minWidth: 22, textAlign: 'center' }}>
              {SIZES[look.size]}
            </span>
            <IconBtn icon="plus" says="Larger" disabled={look.size === SIZES.length - 1} onClick={() => setLook({ size: look.size + 1 })} />
          </div>
          <div className="b-row">
            <h3 style={{ flex: 1 }}>Lines</h3>
            <Seg
              says="Space between lines"
              is={look.spacing}
              pick={(spacing) => setLook({ spacing })}
              of={[
                { value: 'compact', label: 'Close' },
                { value: 'normal', label: 'Normal' },
                { value: 'airy', label: 'Airy' },
              ]}
            />
          </div>
          {look.words ? null : <SwitchRow title="Each verse on its own line" on={look.lines} set={(lines) => setLook({ lines })} />}
          <SwitchRow title="Section headings" on={look.headings} set={(headings) => setLook({ headings })} />
          <div className="b-row">
            <h3 style={{ flex: 1 }}>Your notes</h3>
            <Seg
              says="Your notes in the text"
              is={look.notes}
              pick={(notes) => setLook({ notes })}
              of={[
                { value: 'marks', label: 'Marks' },
                { value: 'lines', label: 'First lines' },
                { value: 'hidden', label: 'Hidden' },
              ]}
            />
          </div>
        </div>
        <div className="b-rows" style={{ marginTop: 12 }}>
          <SwitchRow title="Greek or Hebrew under every verse" on={look.words} set={(words) => setLook({ words })} />
          {look.words ? <SwitchRow title="In English order" on={english} set={setEnglishOrder} /> : null}
          {others.length ? (
            <div className="b-row">
              <h3 style={{ flex: 1 }}>Second version</h3>
              <Seg says="A second version next to this one" is={secondTo(translation, look) ?? 'off'} pick={(t) => setLook(t === 'off' ? { two: false } : { two: true, second: t })} of={[{ value: 'off' as TranslationId | 'off', label: 'Off' }, ...others.map((t) => ({ value: t, label: t }))]} />
            </div>
          ) : null}
        </div>
        <LooksMore close={close} />
      </div>
    </Over>
  );
}

// ------------------------------------------------------------------ the page

function useMarks(lo: number) {
  const { now: marks } = useDesk(() => desk.highlights(lo, lo + 999), [lo], ['highlights']);
  const { now: notes } = useDesk(() => desk.notesIn(lo, lo + 999), [lo], ['notes']);
  const legend = useLegend();
  const colors = useMemo(() => {
    const m = new Map<number, Kind>();
    for (const h of marks ?? []) for (let v = Math.max(h.verse_start, lo); v <= Math.min(h.verse_end, lo + 999); v++) m.set(v, kindOf(legend, h.color_key));
    return m;
  }, [marks, lo, legend]);
  return { colors, notes };
}

function Page() {
  const spot = useRoom((s) => s.spot);
  const translation = useRoom((s) => s.translation);
  const look = useRoom((s) => s.look);
  const trip = useRoom((s) => s.trip);
  const picked = useRoom((s) => s.picked);
  const lo = idOf(spot.book, spot.chapter, 0);
  const { now, trouble } = useDesk(async () => ({ for: lo, in: translation, ch: await desk.chapter(translation, spot.book, spot.chapter) }), [lo, translation]);
  const { colors, notes } = useMarks(lo);
  const box = useRef<HTMLDivElement>(null);
  const shown = now?.for === lo ? now : undefined;
  const all = useMemo(() => shown?.ch.verses.map((v) => v.verse_id) ?? [], [shown]);
  const noted = useMemo(() => (look.notes === 'hidden' ? new Map<number, Note[]>() : notesByVerse(notes ?? [], all)), [notes, all, look.notes]);
  /** the verses with their notes open. One that's folding away is false until it's gone, so the words don't close over it first */
  const [unfolded, setUnfolded] = useState<ReadonlyMap<number, boolean>>(new Map());
  const unfold = useCallback((verse: number) => setUnfolded((was) => new Map(was).set(verse, !was.get(verse))), []);
  const { under, english, trouble: noWords } = useUnder(spot.book, spot.chapter);
  const folded = useCallback((verse: number) => setUnfolded((was) => (was.get(verse) === false ? new Map([...was].filter(([v]) => v !== verse)) : was)), []);
  const blocks = useMemo(() => {
    const whole = shown ? layoutChapter(shown.ch, { versePerLine: look.lines || look.words, headings: look.headings }) : [];
    return withDoubted(splitAfter(whole, new Set(look.notes === 'lines' ? noted.keys() : [...unfolded.keys()].filter((v) => noted.has(v)))));
  }, [shown, look.lines, look.words, look.headings, look.notes, noted, unfolded]);

  // a new page starts at its top, unless you came for a verse
  const goal = trip && Math.floor(trip.start / 1000) === lo / 1000 ? trip : null;
  const hold = useSteady(box, picked, useRoom((s) => s.word?.verse), goal?.start);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !shown) return;
    const at = goal && goal.start % 1000 > 1 ? el.querySelector<HTMLElement>(`[data-v="${goal.start}"]`) : null;
    if (!at) el.scrollTop = 0;
    else {
      const y = at.getBoundingClientRect().top - el.getBoundingClientRect().top;
      // a verse you came for sits a little way down. The place you left off is the top line again
      el.scrollTop += y - (goal!.end ? el.clientHeight * 0.27 : 26);
    }
    // what comes under the verses a moment later doesn't push this one away
    hold();
  }, [lo, goal?.n, !!shown]);

  useReading(spot.book, spot.chapter, translation, box);

  const picking = usePicking(box, all, openWord);
  const second = secondTo(translation, look);

  return (
    <div className="b-both">
      <div className="b-leaf">
        {second ? (
          <div className="b-leaf-top">
            <TranslationMenu is={translation} long pick={setTranslation} />
          </div>
        ) : null}
        <div ref={box} className="b-page b-scroll" tabIndex={0} aria-label={chapterName(spot.book, spot.chapter)} data-reader="" {...picking} style={{ outline: 'none' }}>
          <div className="b-text" lang="en" style={{ '--size': `${SIZES[look.size]}px`, '--lead': LEADS[look.spacing] } as CSSProperties}>
            <h1>{shown ? chapterName(spot.book, spot.chapter) : ' '}</h1>
            <Trouble says={trouble ?? noWords} />
            <Text blocks={blocks} colors={colors} noted={noted} lines={look.notes === 'lines'} unfolded={unfolded} unfold={unfold} folded={folded} picked={picked} goal={goal} under={under} english={english} />
            {shown ? <PlanFoot key={lo} book={spot.book} chapter={spot.chapter} /> : null}
            {shown ? <AroundFoot name={chapterName(spot.book, spot.chapter)} /> : null}
            {shown ? <Turns /> : null}
          </div>
        </div>
      </div>
      {second ? <Second t={second} first={box} colors={colors} goal={goal} /> : null}
      {picked.length ? <PickedBar colors={colors} /> : <GoOn />}
    </div>
  );
}

/** Picking verses with a mouse or a finger. `all` are the ones on the page, and `open` is for the word under a double click, which the second version doesn't have. */
export function usePicking(box: RefObject<HTMLDivElement | null>, all: readonly number[], open: ((at: { verse: number; at: number }) => void) | null) {
  // dragged across: the verses it touched are picked, and nothing else stays marked
  const dragged = useRef(false);
  const onUp = () => {
    const s = getSelection();
    dragged.current = false;
    if (!s || s.isCollapsed || !s.rangeCount || !box.current?.contains(s.anchorNode)) return;
    const r = s.getRangeAt(0);
    const text = s.toString().trim();
    const hit = [...new Set([...box.current.querySelectorAll<HTMLElement>('[data-v]')].filter((x) => r.intersectsNode(x)).map((x) => Number(x.dataset.v)))].sort((a, b) => a - b);
    // a double click marks one word, and that's a question about the word
    if (!hit.length || !/\s/.test(text)) return;
    dragged.current = true;
    s.removeAllRanges();
    pickAll(hit);
  };
  const onClick = (e: MouseEvent) => {
    if (dragged.current) return void (dragged.current = false);
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-v]');
    if (!el) return pickAll([]);
    const verse = Number(el.dataset.v);
    if (e.detail === 2) {
      // the first click of the two picked the verse. Put that back
      pick(verse, false, all, !open);
      const at = open && wordAt(e);
      if (at) open(at);
      getSelection()?.removeAllRanges();
    } else if (e.detail < 2) {
      if (e.shiftKey) getSelection()?.removeAllRanges();
      pick(verse, e.shiftKey, all, !open);
    }
  };
  return { onMouseUp: onUp, onMouseDown: (e: MouseEvent) => void (e.shiftKey && e.preventDefault()), onClick };
}

/** Which letter of which verse is under the pointer. */
function wordAt(e: MouseEvent): { verse: number; at: number } | null {
  // browsers have had two names for this
  const p = document.caretPositionFromPoint?.(e.clientX, e.clientY);
  const r = p ? null : document.caretRangeFromPoint?.(e.clientX, e.clientY);
  const [node, off] = p ? [p.offsetNode, p.offset] : r ? [r.startContainer, r.startOffset] : [null, 0];
  const el = node?.parentElement?.closest<HTMLElement>('[data-v]');
  if (!node || !el || node.nodeType !== Node.TEXT_NODE || node.parentElement?.closest('.b-num')) return null;
  let before = 0;
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n && n !== node; n = walk.nextNode()) if (!n.parentElement?.closest('.b-num')) before += n.textContent!.length;
  return { verse: Number(el.dataset.v), at: Number(el.dataset.at) + before + off };
}
const openWord = ({ verse, at }: { verse: number; at: number }) => useRoom.setState({ side: 'words', word: { verse, off: at }, lexicon: null, held: null, picked: [] });

interface Words {
  blocks: PageBlock[];
  colors: Map<number, Kind>;
  /** the notes marked on each verse */
  noted: Map<number, Note[]>;
  /** how each note starts, in place of a mark */
  lines: boolean;
  unfolded: ReadonlyMap<number, boolean>;
  unfold: (verse: number) => void;
  folded: (verse: number) => void;
  picked: number[];
  goal: { start: number; end: number; n: number } | null;
  /** the Greek or Hebrew to go under each verse, and whether it's in English order */
  under?: ReadonlyMap<number, Under> | null;
  english?: boolean;
  /** it's the second version: the word that's open is one of the first's */
  second?: boolean;
}
export const Text = memo(function Text({ blocks, colors, noted, lines, unfolded, unfold, folded, picked, goal, under, english = false, second }: Words) {
  const held = useRoom((s) => (second ? null : s.held));
  const on = new Set(picked);
  const last = useMemo(() => lastOffsets(blocks), [blocks]);
  const ends = (p: Piece) => last.get(p.verseId) === p.offset;
  // while a note is open, the verses it's about are underlined. One about half the chapter would only underline everything
  const told = useMemo(() => {
    const out = new Set<number>();
    for (const [verse, open] of unfolded) if (open) for (const a of (noted.get(verse) ?? []).flatMap((n) => n.anchors)) if (a.end - a.start < 12) for (let v = a.start; v <= a.end; v++) out.add(v);
    return out;
  }, [unfolded, noted]);
  const piece = (p: Piece) => {
    const color = colors.get(p.verseId);
    const verse = p.verseId % 1000;
    const arrived = goal && goal.end && p.verseId >= goal.start && p.verseId <= goal.end;
    const key = `${p.verseId}-${p.offset}-${arrived ? goal.n : ''}`;
    const here = !lines && ends(p) ? noted.get(p.verseId) : undefined;
    const words = (
      <span
        key={key}
        className={`b-v${arrived ? ' b-arrive' : ''}`}
        data-v={p.verseId}
        data-at={p.offset}
        data-on={on.has(p.verseId) ? '' : undefined}
        data-told={told.has(p.verseId) ? '' : undefined}
        data-color={color?.key}
        style={color ? ({ '--mark': inkBehind(color) } as CSSProperties) : undefined}
      >
        {p.showNumber && (verse || color) ? (
          <span className="b-num">
            {verse || ''}
            {color ? glyphOf(color) : ''}
          </span>
        ) : null}
        {held?.verse === p.verseId ? <Held p={p} spans={held.spans} /> : p.text}
      </span>
    );
    if (!here) return words;
    // outside the verse's own color, and never at the start of a line without its verse's last word
    return (
      <Fragment key={key}>
        {words}
        {'\u00a0'}
        <NoteMark notes={here} verse={p.verseId} open={!!unfolded.get(p.verseId)} act={() => unfold(p.verseId)} />
      </Fragment>
    );
  };
  return (
    <>
      {blocks.map((b, i) => {
        if (b.kind === 'heading') return <h2 key={b.key}>{b.text}</h2>;
        if (b.kind === 'doubted')
          return (
            <p key={b.key} className="b-doubted">
              {b.text}
            </p>
          );
        const before = blocks[i - 1];
        // room before a stanza, and between a poem and what's around it
        const gap = before?.kind === 'para' && (b.stanza || isLine(b) !== isLine(before));
        const end = b.pieces.at(-1);
        const theirs = end && ends(end) ? noted.get(end.verseId) : undefined;
        const open = end && unfolded.get(end.verseId);
        const words = end && ends(end) ? under?.get(end.verseId) : undefined;
        return (
          <Fragment key={b.key}>
            <p data-style={b.style} data-gap={gap ? '' : undefined}>
              {b.pieces.map((p, k) => [k ? ' ' : null, piece(p)])}
            </p>
            {words?.length ? <WordsHere verse={end!.verseId} of={words} english={english} /> : null}
            {theirs && lines ? <NoteLine notes={theirs} verse={end!.verseId} open={!!open} act={() => unfold(end!.verseId)} /> : null}
            {theirs && open !== undefined ? <NotesHere notes={theirs} verse={end!.verseId} open={open} close={() => unfold(end!.verseId)} gone={() => folded(end!.verseId)} /> : null}
          </Fragment>
        );
      })}
    </>
  );
});
/** The English of the word that's open, turned inside out. */
function Held({ p, spans }: { p: Piece; spans: ReadonlyArray<{ start: number; end: number }> }) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const s of spans) {
    const [a, z] = [Math.max(at, s.start - p.offset), Math.min(p.text.length, s.end - p.offset)];
    if (z <= a) continue;
    out.push(
      p.text.slice(at, a),
      <span key={a} className="b-held">
        {p.text.slice(a, z)}
      </span>,
    );
    at = z;
  }
  return [...out, p.text.slice(at)];
}
/** At the end of a chapter, what there is to look into about it. */
function AroundFoot({ name }: { name: string }) {
  const open = useRoom((s) => s.side === 'around' && !s.around.length && !s.picked.length);
  if (open) return null;
  return (
    <div className="b b-more-here">
      <div className="b-rows">
        <button type="button" className="b-row" onClick={() => showSide('around')}>
          <Icon name="around" size={20} />
          <span>
            <h3>Around {name}</h3>
            <span className="b-note b-soft">Maps, times, people and notes</span>
          </span>
          <Icon name="right" size={16} />
        </button>
      </div>
    </div>
  );
}
function Turns() {
  const spot = useRoom((s) => s.spot);
  const [before, after] = [chapterBeside(spot, -1), chapterBeside(spot, 1)];
  return (
    <nav className="b b-turn" aria-label="Chapters">
      {before ? (
        <Btn icon="left" onClick={() => turn(-1)}>
          {chapterName(before.book, before.chapter)}
        </Btn>
      ) : (
        <span />
      )}
      {after ? (
        <Btn onClick={() => turn(1)}>
          {chapterName(after.book, after.chapter)}
          <Icon name="right" size={17} />
        </Btn>
      ) : null}
    </nav>
  );
}

/** When the page gets wider, narrower or bigger, the words you were on stay where they were. */
function useSteady(box: RefObject<HTMLDivElement | null>, picked: number[], asked: number | undefined, came: number | undefined) {
  const on = useRef<{ v: string; at: string; y: number } | null>(null);
  // the verse whose words are open beside the page
  const about = useRef('');
  about.current = String(asked ?? '');
  // and the one you came for, until you've moved on from it
  const goal = useRef('');
  goal.current = String(came ?? '');
  const mark = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    const seen = (x: HTMLElement) => {
      const r = x.getBoundingClientRect();
      return r.bottom > top + 8 && r.top < top + el.clientHeight;
    };
    const all = [...el.querySelectorAll<HTMLElement>('[data-v]')];
    const x = all.find((v) => v.dataset.on !== undefined && seen(v)) ?? [about.current, goal.current].map((id) => all.find((v) => v.dataset.v === id && seen(v))).find(Boolean) ?? all.find(seen);
    on.current = x ? { v: x.dataset.v!, at: x.dataset.at!, y: x.getBoundingClientRect().top - top } : null;
  }, [box]);
  useLayoutEffect(() => {
    // it was picked a moment ago, and what opened beside the page has moved it already
    if (on.current && on.current.v === about.current) return;
    mark();
  }, [mark, picked, asked]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let rest: ReturnType<typeof setTimeout>;
    const scrolled = () => {
      clearTimeout(rest);
      rest = setTimeout(mark, 80);
    };
    const size = new ResizeObserver(() => {
      const was = on.current;
      const x = was && el.querySelector<HTMLElement>(`[data-v="${was.v}"][data-at="${was.at}"]`);
      if (x) el.scrollTop += x.getBoundingClientRect().top - el.getBoundingClientRect().top - Math.min(was.y, el.clientHeight * 0.6);
    });
    el.addEventListener('scroll', scrolled, { passive: true });
    size.observe(el);
    if (el.firstElementChild) size.observe(el.firstElementChild);
    return () => {
      clearTimeout(rest);
      el.removeEventListener('scroll', scrolled);
      size.disconnect();
    };
  }, [box, mark]);
  return mark;
}

// ------------------------------------------------------- what counts as reading

/** The page can be there with nobody seeing it: behind the welcome, behind a talk that has the whole window, or on a phone behind what's around it. */
const isSeen = (el: HTMLElement | null): boolean => !!el && document.visibilityState === 'visible' && el.checkVisibility({ visibilityProperty: true }) && !el.closest('[inert]');
/** Keeps your place, and counts a chapter once you've stayed with it, the way the phone does. */
function useReading(book: number, chapter: number, translation: TranslationId, box: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    let verse = useRoom.getState().verse;
    const save = () => void desk.keepPlace({ book, chapter, verse, translation }).catch(() => undefined);
    const el = box.current;
    let moved = false;
    const moves = () => void (moved = true);
    const signs = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const;
    for (const s of signs) window.addEventListener(s, moves, { passive: true, capture: true });
    // your place after half a second of seeing it, and a chapter read after four
    let halves = 0;
    const looking = setInterval(() => {
      if (!isSeen(el)) return;
      // The page a window opens with is where you were, not somewhere you've gone: said again now, it would outdo what you've read since on another device
      if (++halves === 1 && !asOpened()) save();
      if (halves < 8) return;
      clearInterval(looking);
      void desk.read(book, chapter, translation).catch(() => undefined);
    }, 500);
    let rest: ReturnType<typeof setTimeout>;
    const scrolled = () => {
      clearTimeout(rest);
      rest = setTimeout(() => {
        const top = el!.getBoundingClientRect().top + 24;
        // the page moving by itself, to the verse you came for, isn't you reading on
        if (!moved) return;
        const at = [...el!.querySelectorAll<HTMLElement>('[data-v]')].find((x) => x.getBoundingClientRect().bottom > top);
        const now = at ? Math.max(1, Number(at.dataset.v) % 1000) : 1;
        if (now === verse) return;
        verse = now;
        useRoom.setState({ verse });
        save();
      }, 500);
    };
    el?.addEventListener('scroll', scrolled, { passive: true });
    return () => {
      clearInterval(looking);
      clearTimeout(rest);
      el?.removeEventListener('scroll', scrolled);
      for (const s of signs) window.removeEventListener(s, moves, { capture: true });
    };
  }, [book, chapter, translation, box]);

  // minutes with the page open and somebody there: it stops two minutes after the last sign of you
  useEffect(() => {
    let last = Date.now();
    const here = () => void (last = Date.now());
    const signs = ['pointermove', 'keydown', 'wheel', 'pointerdown'] as const;
    for (const s of signs) window.addEventListener(s, here, { passive: true, capture: true });
    const t = setInterval(() => {
      if (document.hasFocus() && isSeen(box.current) && Date.now() - last < 120_000) void desk.spent([{ day: dayOf(), book, read_s: 15, heard_s: 0 }]).catch(() => undefined);
    }, 15_000);
    return () => {
      clearInterval(t);
      for (const s of signs) window.removeEventListener(s, here, { capture: true });
    };
  }, [book, box]);
}

// ------------------------------------------- where you've read to somewhere else

/** You've read on since, on another device. It's there until you go, say no, or turn to another chapter. */
function GoOn() {
  const { now: there } = useDesk(() => desk.placeElsewhere(), [], ['places', 'account']);
  const spot = useRoom((s) => s.spot);
  const verse = useRoom((s) => s.verse);
  const [offer, setOffer] = useState<{ book: number; chapter: number; verse: number; on: Spot } | null>(null);
  useEffect(() => {
    if (!there) return;
    // about where you are already
    if (there.book === spot.book && there.chapter === spot.chapter && Math.abs(there.verse - verse) < 4) return void desk.seePlace().catch(() => undefined);
    setOffer({ ...there, on: spot });
  }, [there]);
  if (!offer || offer.on !== spot) return null;
  const close = () => {
    setOffer(null);
    void desk.seePlace().catch(() => undefined);
  };
  return (
    <div className="b b-night b-goon" role="status">
      <button type="button" onClick={() => (close(), openAt(idOf(offer.book, offer.chapter, offer.verse)))}>
        Pick up at {chapterName(offer.book, offer.chapter)}:{offer.verse}
      </button>
      <IconBtn icon="close" says="Stay here" size={15} onClick={close} />
    </div>
  );
}

// ------------------------------------------------------- the verses you picked

/** How long to wait for a second click, in milliseconds. */
const TWICE = 350;
function PickedBar({ colors }: { colors: Map<number, Kind> }) {
  const picked = useRoom((s) => s.picked);
  const translation = useRoom((s) => s.translation);
  /** the version they were picked in, whose words are copied */
  const from = useRoom((s) => (s.inSecond && secondTo(s.translation, s.look)) || s.translation);
  const ask = useAsk();
  const name = pickedName(picked);
  const same = picked.every((v) => colors.get(v)?.key === colors.get(picked[0]!)?.key) ? colors.get(picked[0]!)?.key : undefined;
  const mark = (color: HighlightKey | null) => void desk.highlight(picked, color).then(() => pickAll([]));
  const [first, last] = [picked[0]!, picked.at(-1)!];
  const bar = useRef<HTMLDivElement>(null);
  // The second click of two is still for the word under the pointer. Until it's
  // had time to come, the bar lets clicks through and the page stays still.
  const [still, setStill] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setStill(false), TWICE);
    return () => clearTimeout(t);
  }, []);
  // the bar doesn't sit on the verse it's about: the page moves up from under it
  const makeRoom = (above?: number) => {
    const top = bar.current?.offsetParent?.getBoundingClientRect().top;
    // on a phone it isn't there while the side is open
    if (top === undefined) return;
    // where the bar comes to rest: it's still rising
    const rest = above ?? top + bar.current!.offsetTop;
    // of two versions next to each other either will do, and of two on top of each other it's the lower one
    for (const page of bar.current!.parentElement!.querySelectorAll<HTMLElement>('[data-reader]')) {
      const { bottom } = page.getBoundingClientRect();
      const end = [...page.querySelectorAll(`[data-v="${last}"]`)].at(-1)?.getBoundingClientRect();
      const over = end && bottom > rest ? end.bottom + 14 - rest : 0;
      if (over <= 0 || end!.top >= bottom) continue;
      page.scrollBy({ top: over, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      return;
    }
  };
  useEffect(() => {
    const t = setTimeout(() => makeRoom(), TWICE);
    return () => clearTimeout(t);
  }, [last]);
  const [poster, setPoster] = useState(false);
  const words = async () => `${(await Promise.all(spans(picked).map((s) => desk.quote(from, s.start, s.end)))).join(' … ')}\n${name} (${from})`;
  // it opens the app for whoever has it, and the website for whoever doesn't
  const link = passageLink(from, picked);
  const copy = async () => {
    await navigator.clipboard.writeText(await words());
    tell(`Copied ${name}`);
    pickAll([]);
  };
  return (
    <>
      <div ref={bar} className="b b-night b-bar" role="toolbar" aria-label={`${name}, picked`} style={still ? { pointerEvents: 'none' } : undefined} onMouseDown={(e) => e.preventDefault()}>
        <span className="b-ref" aria-live="polite">
          {name}
        </span>
        <Colors on={same} onPick={mark} room={makeRoom} />
        <hr />
        <Btn kind="gold" small icon="message" onClick={() => void ask()} aria-label={`Ask an agent about ${name}`} title={withKeys(`Ask an agent about ${name}`, 'J')}>
          <span className="b-wide">Ask</span>
        </Btn>
        <IconBtn icon="pen" says="Write a note" onClick={() => lay({ note: { start: first, end: last } })} />
        <IconBtn icon="questions" says="Keep a question" onClick={() => lay({ question: { verses: picked } })} />
        <IconBtn icon="copy" says="Copy" keys={keys('C')} data-copy="" onClick={() => void copy()} />
        <Menu
          icon="share"
          says="Share"
          items={[
            canSend() ? { label: 'Share these words', icon: 'send', act: () => void words().then((w) => sendWhat({ text: `${w}\n${link}` })).catch((e) => tell(says(e))) } : null,
            { label: 'Copy a link', icon: 'copy', act: () => void navigator.clipboard.writeText(link).then(() => tell(`Copied a link to ${name}`), (e) => tell(says(e))) },
            { label: 'Make a poster', icon: 'picture', act: () => setPoster(true) },
          ]}
        />
        <IconBtn icon="around" says="What’s around it" onClick={() => showSide('around')} />
        <IconBtn icon="original" says="The Greek or Hebrew" onClick={() => useRoom.setState({ side: 'words', word: { verse: first }, lexicon: null })} />
        <hr />
        <IconBtn icon="close" says="Done" keys="Esc" onClick={() => pickAll([])} />
      </div>
      {poster ? (
        <PosterOver verses={picked} translation={from} close={() => setPoster(false)} />
      ) : null}
    </>
  );
}
