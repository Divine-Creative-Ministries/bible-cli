/**
 * The drawings on a card: a line through time, a family and echoes. They need
 * to know how wide they are, so they go in once the page is up, and again when
 * that changes. Moving the line, or going to another echo, draws only what's
 * different, so the page stays where it is and a finger keeps its hold.
 */
import type { AppPage } from '@bible-cli/api-schema';
import { handleWords, lineAt, nextChange, pictureOf, startFor, yearAt } from '@bible-cli/facts/time';
import { arcsDrawing, echoAt, heardHtml } from './echoes.ts';
import { treeDrawing } from './family.ts';
import { stopHtml, stopOn } from './journey.ts';
import type { Look } from './parts.ts';
import { aloud, stepsHtml, thereHtml, timeDrawing, TOP, type TimeView } from './time.ts';

const put = (root: ParentNode, where: string, html: string) => {
  const el = root.querySelector<HTMLElement>(where);
  if (el && el.innerHTML !== html) el.innerHTML = html;
};

/** Draws whatever picture the page has, for the width it has there. */
export function drawPicture(root: ParentNode, page: AppPage, o: Look): void {
  const box = root.querySelector<HTMLElement>('.dw');
  const wide = box?.clientWidth;
  if (!box || !wide) return;
  if (page.kind === 'time' && o.time) {
    const { chart } = page.years;
    box.innerHTML = timeDrawing(page, o.time, wide);
    const hold = root.querySelector<HTMLElement>('.hold');
    if (!hold || chart === 'exodus') return;
    hold.style.top = `${box.offsetTop + TOP + lineAt(chart, o.time.start, o.time.year) - 26}px`;
    hold.style.setProperty('--wide', `${pictureOf(page.years, wide, o.time.start).left + 6}px`);
    hold.firstElementChild!.textContent = handleWords(chart, o.time.year);
    hold.setAttribute('aria-valuenow', String(o.time.year));
    hold.setAttribute('aria-valuetext', aloud(chart, o.time.year));
  } else if (page.kind === 'named' && o.family) {
    const drawn = treeDrawing(o.family, wide, o.kin || o.full || o.all, o);
    box.style.height = `${drawn.high}px`;
    box.innerHTML = drawn.html;
    put(root, '.ft .un', drawn.under);
  } else if (page.kind === 'echoes') box.innerHTML = arcsDrawing(page, o.lit ?? page.lit, wide);
}

/** The line is somewhere else: the picture, and who's there under it. */
export function drawYear(root: HTMLElement, page: AppPage, o: Look): void {
  if (page.kind !== 'time' || !o.time) return;
  const pressed = root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.do : undefined;
  drawPicture(root, page, o);
  put(root, '.steps-by', stepsHtml(page, o.time));
  put(root, '.there', thereHtml(page, o.time, o));
  if (!pressed) return;
  // the last step there is turns its button off, and "back" goes once it's pressed
  const same = root.querySelector<HTMLButtonElement>(`[data-do="${CSS.escape(pressed)}"]`);
  (same && !same.disabled ? same : root.querySelector<HTMLElement>('.steps-by button:enabled,.hold'))?.focus({ preventScroll: true });
}
/** Another echo is lit. `still`: a finger is on its way over them, so only the arcs change until it stops. */
export function drawEcho(root: HTMLElement, page: AppPage, o: Look, still = false): void {
  if (page.kind !== 'echoes') return;
  const on = o.lit ?? page.lit;
  drawPicture(root, page, o);
  if (still) return;
  put(root, '.nth', String(on + 1));
  put(root, '.heard', heardHtml(page, on, o));
}

/** They've gone on to another stop. The map is drawn by whoever moved it. */
export function drawStop(root: HTMLElement, page: AppPage, o: Look): void {
  if (page.kind !== 'journey') return;
  const pressed = root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.do : undefined;
  put(root, '.at-stop', stopHtml(page, o));
  root.querySelectorAll('.every button').forEach((b, i) => (i === stopOn(page, o) ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
  if (!pressed?.startsWith('way:')) return;
  // the last stop turns its button off, and then the one back is next
  const same = root.querySelector<HTMLButtonElement>(`[data-do="${CSS.escape(pressed)}"]`);
  (same?.disabled ? root.querySelector<HTMLElement>('.stepper button:enabled') : same)?.focus({ preventScroll: true });
}

/** What somebody does with a picture. */
export interface Hands {
  page(): AppPage | null;
  time(): TimeView | null;
  year(to: TimeView): void;
  echo(to: number, still: boolean): void;
}
/** Answers a finger or the keys on whichever picture is up. It's asked for once, and works for every page after. */
export function touchPictures(root: HTMLElement, h: Hands): void {
  let held: { from: number; at: number } | null = null;
  let sliding: number | null = null;
  const within = (ev: MouseEvent, box: Element) => {
    const { left, top } = box.getBoundingClientRect();
    return [ev.clientX - left, ev.clientY - top] as const;
  };
  const timed = () => {
    const [page, at] = [h.page(), h.time()];
    return page?.kind === 'time' && at && page.years.chart !== 'exodus' ? { page, at, chart: page.years.chart } : null;
  };
  const echoed = (ev: MouseEvent, still: boolean) => {
    const [page, box] = [h.page(), root.querySelector<HTMLElement>('.ar .dw')];
    if (page?.kind !== 'echoes' || !box) return;
    const n = echoAt(page, box.clientWidth, ...within(ev, box));
    if (n !== null && (n !== sliding || !still)) h.echo((sliding = n), still);
  };
  root.addEventListener('pointerdown', (ev) => {
    const to = ev.target as Element;
    const hold = to.closest<HTMLElement>('.hold');
    const t = hold && timed();
    if (t) {
      hold.setPointerCapture(ev.pointerId);
      held = { from: ev.clientY, at: lineAt(t.chart, t.at.start, t.at.year) };
    } else if (to.closest('.ar .dw')) sliding = -1;
  });
  root.addEventListener('pointermove', (ev) => {
    const t = held && timed();
    if (t) {
      const year = yearAt(t.chart, t.at.start, held!.at + ev.clientY - held!.from);
      if (year !== t.at.year) h.year({ ...t.at, year });
    } else if (sliding !== null) echoed(ev, true);
  });
  for (const end of ['pointerup', 'pointercancel'] as const)
    root.addEventListener(end, () => {
      if (sliding !== null && sliding >= 0) h.echo(sliding, false);
      held = null;
      sliding = null;
    });
  root.addEventListener('click', (ev) => {
    const box = (ev.target as Element).closest('.tl .dw,.ar .dw');
    if (!box) return;
    if (box.closest('.ar')) {
      echoed(ev, false);
      sliding = null;
      return;
    }
    const t = timed();
    if (t) h.year({ ...t.at, year: yearAt(t.chart, t.at.start, within(ev, box)[1] - TOP) });
  });
  root.addEventListener('keydown', (ev) => {
    const by = ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowUp' || ev.key === 'ArrowLeft' ? -1 : 0;
    const t = by && (ev.target as Element).closest('.hold') && timed();
    if (!t) return;
    ev.preventDefault();
    // on to whoever comes next, and the picture goes along
    const year = nextChange(t.chart, t.at.year, by);
    const { from, to } = pictureOf(t.page.years, 300, t.at.start);
    h.year({ year, start: year < from || year > to ? startFor(t.chart, year) : t.at.start });
  });
}
