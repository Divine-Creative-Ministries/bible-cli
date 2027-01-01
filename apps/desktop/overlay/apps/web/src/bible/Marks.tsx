/**
 * Marking what an agent wrote, a sentence at a time: in your own colors, or with
 * a note about it. The phone makes the same marks. What's Scripture on these
 * pages can't be picked: a verse is marked in the Bible, where the mark stays
 * with the verse.
 */
import { kindOf, type ColorLegendEntry, type HighlightKey, type Note } from '@bible-cli/api-schema';
import { asRead, LABELLED, plainWords, sentences } from '@bible-cli/study/reportWords';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CLICK } from '~/bible/place';
import { Btn, glyphOf, IconBtn, inkBehind, many } from './art';
import { Colors, useLegend } from './Colors';
import { desk, says, useDesk } from './desk';
import { NoteCard } from './Journal';
import { lay, tell } from './state';
import './say.css';

export interface Marks {
  id: string;
  notes: readonly Note[];
  colors: ReadonlyMap<string, HighlightKey>;
  legend: readonly ColorLegendEntry[];
  /** in the order they're read */
  picked: readonly string[];
  pick: (quote: string) => void;
  clear: () => void;
}
const NO_COLORS: Marks['colors'] = new Map();
const NO_NOTES: Marks['notes'] = [];

/** `text` is all of it, to keep what's picked in order. */
export function useMarks(id: string, text: string): Marks {
  const { now: colors = NO_COLORS } = useDesk(async () => new Map((await desk.marksOn(id)).map((m) => [m.quote, m.color_key])), [id], ['research']);
  const { now: notes = NO_NOTES } = useDesk(() => desk.notesForReport(id), [id], ['notes']);
  const legend = useLegend();
  const [picked, setPicked] = useState<readonly string[]>([]);
  const pick = useCallback((quote: string) => setPicked((was) => (was.includes(quote) ? was.filter((q) => q !== quote) : asRead([...was, quote], text))), [text]);
  const clear = useCallback(() => setPicked([]), []);
  return { id, notes, colors, legend, picked, pick, clear };
}

// ------------------------------------------------------- sentences on a page

/** The text of each line in `el`. A line break is where the agent began another. */
function linesOf(el: Element): Text[][] {
  const lines: Text[][] = [[]];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  while (walk.nextNode()) {
    if (walk.currentNode instanceof Text) lines.at(-1)!.push(walk.currentNode);
    else if (walk.currentNode.nodeName === 'BR') lines.push([]);
  }
  return lines;
}
/**
 * Cuts what's in `where` into sentences that can be picked. A sentence with bold
 * in it is several pieces, which are found by their number and look like one.
 */
export function bySentence(root: ParentNode, where: string): void {
  let n = 0;
  for (const el of root.querySelectorAll(where))
    linesOf(el).forEach((nodes, l) => {
      const line = nodes.map((t) => t.data).join('');
      const skip = l ? 0 : line.length - (LABELLED.exec(line)?.[2] ?? line).length;
      let from = skip;
      const cuts = sentences(line.slice(skip)).map((s) => ({ quote: plainWords(s), from, to: (from += s.length) - (s.length - s.trimEnd().length) }));
      const runs: Array<{ node: Text; at: number }> = [];
      let at = 0;
      for (const node of nodes) {
        runs.push({ node, at });
        at += node.length;
      }
      for (const { quote, from: start, to: end } of cuts) {
        if (!quote) continue;
        const id = String(n++);
        const pieces: HTMLElement[] = [];
        for (const r of runs) {
          const [a, b] = [Math.max(start - r.at, 0), Math.min(end - r.at, r.node.length)];
          if (a >= b) continue;
          const mine = a ? r.node.splitText(a) : r.node;
          if (b - a < mine.length) {
            // the rest of this run belongs to the next sentence
            const rest = mine.splitText(b - a);
            r.at += b;
            r.node = rest;
          } else r.at = Infinity;
          const span = document.createElement('span');
          Object.assign(span.dataset, { say: id, quote });
          mine.replaceWith(span);
          span.append(mine);
          pieces.push(span);
        }
        pieces[0]?.setAttribute('data-first', '');
        pieces.at(-1)?.setAttribute('data-last', '');
      }
    });
}
const sayings = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('[data-say]')];

/** Shows what's been done to each sentence. */
function show(root: ParentNode, m: Marks): void {
  const noted = new Set(m.notes.flatMap((n) => n.quote?.split('\n') ?? []));
  const flag = (el: HTMLElement, name: string, on: boolean) => el.toggleAttribute(`data-${name}`, on);
  for (const el of sayings(root)) {
    const quote = el.dataset.quote!;
    const color = m.colors.get(quote);
    if (color) {
      const kind = kindOf(m.legend, color);
      el.dataset.color = color;
      // each color has a notch as well, because color alone isn't enough
      el.dataset.notch = glyphOf(kind);
      el.style.setProperty('--say', inkBehind(kind));
    } else delete el.dataset.color;
    flag(el, 'on', m.picked.includes(quote));
    flag(el, 'noted', noted.has(quote));
  }
}

/** the sentence that was picked last */
let latest: HTMLElement | null = null;
/** What you can do with a sentence comes up at the bottom of the page. A sentence that's down there moves up from under it. `top` is how high that reaches. */
function makeRoom(el: HTMLElement, top?: number): void {
  const root = el.getRootNode();
  const page = (root instanceof ShadowRoot ? root.host : el).closest('.b-scroll');
  const over = page ? el.getBoundingClientRect().bottom - (top === undefined ? page.getBoundingClientRect().bottom - 84 : top - 14) : 0;
  if (over > 0) page?.scrollBy({ top: over, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/**
 * Lets the sentences in `root` be picked, with a click or from the keyboard, and
 * shows what's been done to them. `drawn` is what's in it, for when that changes.
 */
export function useSentences(root: () => ParentNode | null | undefined, drawn: unknown, marks: Marks | undefined): void {
  const now = useRef(marks);
  now.current = marks;
  const find = useRef(root);
  find.current = root;
  const markable = !!marks;
  useEffect(() => {
    const page = find.current() as (ParentNode & EventTarget) | null | undefined;
    if (!markable || !page) return;
    const off = new AbortController();
    const on = <K extends keyof HTMLElementEventMap>(kind: K, f: (e: HTMLElementEventMap[K]) => void) => page.addEventListener(kind, f as EventListener, { signal: off.signal });
    const under = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>('[data-say]') : null);
    const pieces = (el: HTMLElement | null) => (el ? [...page.querySelectorAll<HTMLElement>(`[data-say="${el.dataset.say}"]`)] : []);
    const firsts = () => [...page.querySelectorAll<HTMLElement>('[data-say][data-first]')];
    // Tab comes to one of them, and the arrows go on from there
    const stop = (el: HTMLElement | undefined) => {
      for (const x of page.querySelectorAll('[data-say][tabindex="0"]')) x.setAttribute('tabindex', '-1');
      el?.setAttribute('tabindex', '0');
    };
    for (const x of firsts()) x.tabIndex = -1;
    stop(firsts()[0]);

    let down = { x: 0, y: 0 };
    on('pointerdown', (e) => void (down = { x: e.clientX, y: e.clientY }));
    on('click', (e) => {
      const el = under(e);
      // dragging over words selects them, the way it does anywhere
      if (!el || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      stop(pieces(el)[0]);
      now.current?.pick(el.dataset.quote!);
      latest = el;
      requestAnimationFrame(() => makeRoom(el));
    });
    on('keydown', (e) => {
      const el = under(e);
      if (!el || e.metaKey || e.ctrlKey || e.altKey) return;
      const by = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
      if (by) {
        const all = firsts();
        const to = all[all.indexOf(el) + by];
        if (!to) return;
        stop(to);
        to.focus();
      } else if (e.key === 'Enter' || e.key === ' ') now.current?.pick(el.dataset.quote!);
      else return;
      e.preventDefault();
    });
    let over: HTMLElement[] = [];
    const light = (some: HTMLElement[]) => {
      for (const x of over) x.removeAttribute('data-over');
      over = some;
      for (const x of over) x.setAttribute('data-over', '');
    };
    on('pointerover', (e) => light(pieces(under(e))));
    on('pointerout', () => light([]));
    return () => off.abort();
  }, [drawn, markable]);
  useEffect(() => {
    const page = find.current();
    if (page && marks) show(page, marks);
  });
}

// ---------------------------------------------------- what to do with what's picked

/** Belongs over the page it's about, in a box of its own. */
export function MarkBar({ marks: m }: { marks: Marks }) {
  const { clear } = m;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.b-over')) return;
      e.preventDefault();
      clear();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [clear]);
  const has = new Set(m.picked.map((q) => m.colors.get(q) ?? null));
  const same = has.size === 1 ? [...has][0] : null;
  const name = many(m.picked.length, 'sentence');
  const mark = (color: HighlightKey | null) => void desk.markReport(m.id, m.picked, color).then(clear, (e) => tell(says(e)));
  const copy = () =>
    void navigator.clipboard.writeText(m.picked.join(' ')).then(
      () => (tell(`Copied ${name}`), clear()),
      (e) => tell(says(e)),
    );
  return (
    <div className="b b-night b-bar" role="toolbar" aria-label={`${name}, picked`} onMouseDown={(e) => e.preventDefault()}>
      <span className="b-ref" aria-live="polite">
        {name}
      </span>
      <Colors on={same} onPick={mark} room={(top) => latest?.isConnected && makeRoom(latest, top)} />
      {has.size > 1 ? (
        <Btn small onClick={() => mark(null)}>
          Remove
        </Btn>
      ) : null}
      <hr />
      <IconBtn
        icon="pen"
        says="Write a note about it"
        onClick={() => {
          lay({ note: { report: m.id, quote: m.picked.join('\n') } });
          clear();
        }}
      />
      <IconBtn icon="copy" says="Copy" onClick={copy} />
      <hr />
      <IconBtn icon="close" says="Done" keys="Esc" onClick={clear} />
    </div>
  );
}

/** What you've written and said about it, under it. */
export function YourNotes({ marks: m }: { marks: Marks }) {
  return (
    <section style={{ paddingTop: 14 }}>
      <h3 className="b-section">Your notes on this</h3>
      <div className="b-stack">
        {m.notes.map((n) => (
          <NoteCard key={n.id} note={n} />
        ))}
        {m.colors.size || m.notes.some((n) => n.quote) ? null : <p className="b-soft">{CLICK} any sentence to mark it, or to say something about it.</p>}
        <Btn small icon="pen" style={{ alignSelf: 'flex-start' }} onClick={() => lay({ note: { report: m.id } })}>
          Write a note
        </Btn>
      </div>
    </section>
  );
}
