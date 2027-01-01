/** A second version beside the first one, or under it on a phone. The two stay at the same verse. */
import { layoutChapter, withDoubted } from '@bible-cli/scripture/layout';
import { chapterName } from '@bible-cli/scripture/names';
import type { TranslationId } from '@bible-cli/scripture/packs';
import { type CSSProperties, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { IconBtn, Trouble, type Kind } from './art';
import { desk, useDesk } from './desk';
import { NAMES, Text, TranslationMenu, usePicking } from './Reader';
import { idOf, LEADS, setLook, SIZES, useRoom } from './state';

const NOTHING = new Map<number, never>();
const nothing = () => undefined;

export function Second({ t, first, colors, goal }: { t: TranslationId; first: RefObject<HTMLDivElement | null>; colors: Map<number, Kind>; goal: { start: number; end: number; n: number } | null }) {
  const { book, chapter } = useRoom((s) => s.spot);
  const look = useRoom((s) => s.look);
  const picked = useRoom((s) => s.picked);
  const lo = idOf(book, chapter, 0);
  const { now, trouble } = useDesk(async () => ({ for: lo, in: t, ch: await desk.chapter(t, book, chapter) }), [lo, t]);
  const shown = now?.for === lo && now.in === t ? now.ch : undefined;
  const blocks = useMemo(() => (shown ? withDoubted(layoutChapter(shown, { versePerLine: look.lines || look.words, headings: look.headings })) : []), [shown, look.lines, look.words, look.headings]);
  const box = useRef<HTMLDivElement>(null);
  const picking = usePicking(box, useMemo(() => shown?.verses.map((v) => v.verse_id) ?? [], [shown]), null);
  useTogether(first, box, shown);
  return (
    <section className="b-leaf b-second" aria-label={`${chapterName(book, chapter)} in the ${NAMES[t]}`}>
      <div className="b-leaf-top">
        <TranslationMenu is={t} not={useRoom((s) => s.translation)} long pick={(second) => setLook({ second })} />
        <IconBtn icon="close" says="Back to one version" onClick={() => setLook({ two: false })} />
      </div>
      <div ref={box} className="b-page b-scroll" tabIndex={0} data-reader="second" {...picking} style={{ outline: 'none' }}>
        <div className="b-text" lang="en" style={{ '--size': `${SIZES[look.size]}px`, '--lead': LEADS[look.spacing] } as CSSProperties}>
          <h1>{shown ? chapterName(book, chapter) : ' '}</h1>
          <Trouble says={trouble} />
          <Text blocks={blocks} colors={colors} noted={NOTHING} lines={false} unfolded={NOTHING} unfold={nothing} folded={nothing} picked={picked} goal={goal} second />
        </div>
      </div>
    </section>
  );
}

/** How far down a page its reading line is, in pixels. */
const LINE = 40;
/** Where each verse starts, from the top of everything on the page. */
function starts(page: HTMLElement): Map<string, number> {
  const top = page.getBoundingClientRect().top - page.scrollTop;
  const out = new Map<string, number>();
  for (const v of page.querySelectorAll<HTMLElement>('[data-v]')) if (!out.has(v.dataset.v!)) out.set(v.dataset.v!, v.getBoundingClientRect().top - top);
  return out;
}
/** How far down `other` has to be to show what `lead` does. Between two verses it's as far along as the lead is. */
function level(lead: HTMLElement, other: HTMLElement): number {
  if (lead.scrollTop <= 0) return 0;
  const [a, b] = [starts(lead), starts(other)];
  const marks: Array<[number, number]> = [[0, 0]];
  // some verses are only in one of the two
  for (const [v, y] of a) if (b.has(v) && y > marks.at(-1)![0]) marks.push([y, b.get(v)!]);
  marks.push([lead.scrollHeight, other.scrollHeight]);
  const y = lead.scrollTop + LINE;
  const at = Math.max(0, marks.findLastIndex((m) => m[0] <= y));
  const [from, to] = [marks[at]!, marks[at + 1] ?? marks[at]!];
  const part = to[0] > from[0] ? (y - from[0]) / (to[0] - from[0]) : 0;
  return from[1] + part * (to[1] - from[1]) - LINE;
}

/** Keeps two pages at the same verse, whichever of them is moved. */
function useTogether(first: RefObject<HTMLDivElement | null>, second: RefObject<HTMLDivElement | null>, shown: unknown): void {
  /** where a page was put by the other one, so it doesn't answer */
  const put = useRef(new WeakMap<HTMLElement, number>());
  const bring = useCallback((other: HTMLElement | null, lead: HTMLElement | null) => {
    if (!other || !lead || !other.clientHeight || !lead.clientHeight) return;
    other.scrollTop = level(lead, other);
    put.current.set(other, other.scrollTop);
  }, []);
  useLayoutEffect(() => bring(second.current, first.current), [shown, bring, first, second]);
  useEffect(() => {
    const [a, b] = [first.current, second.current];
    if (!a || !b) return;
    const moved = (lead: HTMLElement, other: HTMLElement) => () => {
      const was = put.current.get(lead);
      put.current.delete(lead);
      if (was === undefined || Math.abs(was - lead.scrollTop) > 1.5) bring(other, lead);
    };
    const [one, two] = [moved(a, b), moved(b, a)];
    a.addEventListener('scroll', one, { passive: true });
    b.addEventListener('scroll', two, { passive: true });
    // wider, narrower or in bigger letters, the first one keeps its place and this one goes along
    const size = new ResizeObserver(() => bring(b, a));
    for (const el of [a, b, a.firstElementChild, b.firstElementChild]) if (el) size.observe(el);
    return () => {
      a.removeEventListener('scroll', one);
      b.removeEventListener('scroll', two);
      size.disconnect();
    };
  }, [bring, first, second]);
}
