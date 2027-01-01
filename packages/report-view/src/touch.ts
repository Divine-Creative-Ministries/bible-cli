/** What a report's drawings say when something is over them, and a widget under a finger. */
import type { WidgetLook, WidgetSize } from '@bible-cli/api-schema';
import { bookAt } from '@bible-cli/open-light/fan';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { many } from './html.ts';

/** What's been pressed on a widget: the parts turned over, and which card each part is on. */
interface Pressed {
  open: ReadonlySet<string | undefined>;
  cards: ReadonlyMap<string | undefined, number>;
}
const pressedOn = (root: ParentNode): Pressed => ({
  open: new Set([...root.querySelectorAll<HTMLElement>('[data-cover][aria-expanded=true]')].filter((b) => !b.closest('[data-card][hidden]')).map((b) => b.dataset.cover)),
  cards: new Map([...root.querySelectorAll<HTMLElement>('[data-card]:not([hidden])')].map((c) => [c.dataset.card, [...root.querySelectorAll(`[data-card="${c.dataset.card}"]`)].indexOf(c)])),
});
/** A verse you're learning shows its first letters until it's pressed, and a card its front. */
function uncoverable(root: ParentNode, was: Pressed): void {
  const show = (b: HTMLElement, on: boolean) => {
    const over = b.closest('[data-card]') ?? b.closest('.wp')!;
    b.setAttribute('aria-expanded', String(on));
    b.setAttribute('aria-label', (on ? b.dataset.open : b.dataset.shut)!);
    for (const [name, shown] of [['.hid', !on], ['.all', on]] as const) over.querySelector<HTMLElement>(name)!.hidden = !shown;
    for (const [name, shown] of [['.shut', !on], ['.open', on]] as const) b.querySelector<HTMLElement>(name)!.hidden = !shown;
  };
  root.querySelectorAll<HTMLElement>('[data-next]').forEach((b) => {
    const cards = [...root.querySelectorAll<HTMLElement>(`[data-card="${b.dataset.next}"]`)];
    const at = cards.indexOf(b.closest<HTMLElement>('[data-card]')!);
    b.addEventListener('click', () => {
      const next = cards[(at + 1) % cards.length]!;
      show(next.querySelector('[data-cover]')!, false);
      cards.forEach((c) => (c.hidden = c !== next));
      next.querySelector<HTMLElement>('[data-next]')!.focus({ preventScroll: true });
    });
    const on = was.cards.get(b.dataset.next);
    if (on !== undefined) cards.forEach((c, i) => (c.hidden = i !== on % cards.length));
  });
  root.querySelectorAll<HTMLElement>('[data-cover]').forEach((b) => {
    if (was.open.has(b.dataset.cover) && !b.closest('[data-card][hidden]')) show(b, true);
    b.addEventListener('click', () => show(b, b.getAttribute('aria-expanded') !== 'true'));
  });
  // the words can be pressed too, as they can on a phone
  root.querySelectorAll<HTMLElement>('.wc').forEach((c) => c.addEventListener('click', () => (c.closest('[data-card]') ?? c.closest('.wp')!).querySelector<HTMLElement>('[data-cover]')!.click()));
}

/** The ways to try a widget, by what's pressed. */
const TRY = '[data-size],[data-look],[data-night]';
/** Draws a widget over the last one. What's been uncovered stays that way, and a finger or a keyboard keeps its place. */
export function drawOver(root: HTMLElement | ShadowRoot, html: string, on: { size(to: WidgetSize): void; look(to: WidgetLook): void; night(): void }): void {
  const was = pressedOn(root);
  const at = [...root.querySelectorAll<HTMLElement>(TRY)].indexOf((root.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement);
  root.innerHTML = html;
  uncoverable(root, was);
  root.querySelectorAll<HTMLElement>('[data-says]').forEach((b) => b.addEventListener('click', () => (root.querySelector('[role=status]')!.textContent = b.dataset.says!)));
  const ways = root.querySelectorAll<HTMLElement>(TRY);
  ways[at]?.focus();
  ways.forEach((b) => b.addEventListener('click', () => (b.dataset.size ? on.size(b.dataset.size as WidgetSize) : b.dataset.look ? on.look(b.dataset.look as WidgetLook) : on.night())));
}

export function touchable(root: ParentNode): void {
  root.querySelectorAll<SVGSVGElement>('[data-fan]').forEach((fan) => {
    const says = fan.parentElement!.querySelector<HTMLElement>('[data-count]')!;
    const pick = (book: number | null) => {
      fan.classList.toggle('picking', book !== null);
      fan.querySelectorAll('.on').forEach((p) => p.classList.remove('on'));
      const page = book === null ? null : fan.querySelector<SVGPathElement>(`[data-book="${book}"]`);
      page?.classList.add('on');
      says.textContent = book === null ? says.dataset.rest! : `${many(Number(page?.dataset.n ?? 0), says.dataset.one!)} in ${byBookNum.get(book)?.name}`;
    };
    fan.addEventListener('pointermove', (ev) => {
      const box = fan.getBoundingClientRect();
      pick(bookAt(((ev.clientX - box.left) / box.width) * 300, ((ev.clientY - box.top) / box.height) * 150));
    });
    fan.addEventListener('pointerleave', () => pick(null));
  });
  root.querySelectorAll<HTMLElement>('.through').forEach((panel) => {
    const pick = (stop: string | undefined) => {
      const thread = stop && panel.querySelector(`.thread[data-stop="${stop}"]`);
      panel.classList.toggle('picking', !!thread);
      panel.querySelectorAll('.on').forEach((p) => p.classList.remove('on'));
      if (thread) thread.classList.add('on');
    };
    panel.querySelectorAll<HTMLElement>('li').forEach((li) => {
      li.addEventListener('pointerenter', () => pick(li.dataset.stop));
      li.addEventListener('pointerleave', () => pick(undefined));
    });
  });
}
