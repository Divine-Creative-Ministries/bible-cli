/**
 * What Android's one widget shows: a design's first part, in the phone's own
 * typeface. It never learns how large it is, so anything that may be longer than
 * the smallest one scrolls, and nothing is cut off. The app works this out,
 * because the widget can't share code with anything, and the maker's drawing has
 * to match it.
 */
import { linesOf, WIDGET_BOX, type WidgetFace } from '@bible-cli/api-schema';
import type { PlainFace } from './types';

export const PLAIN_MARGIN = 18;
/** The list's title, or the line under the words. */
const PLAIN_ROW = 26;
/** Between one thing on the list and the next. */
const PLAIN_GAP = 6;

/** A button: its name, and the room around it. */
export const PLAIN_BUTTON = 42;

/** Is there room at this size for all of it? `larger` is the phone's text size, 1 when it hasn't been changed. */
export function plainFits(p: Omit<PlainFace, 'scrolls'>, size: 'small' | 'medium', larger = 1, [wide, tall]: readonly [number, number] = WIDGET_BOX[size]): boolean {
  // text that's twice as large has half the room
  const [w, h] = [(wide - PLAIN_MARGIN * 2) / larger, (tall - PLAIN_MARGIN * 2) / larger];
  const lines = (text: string, size: number) => text.split('\n').reduce((n, line) => n + linesOf(line, Math.floor(w / (size * 0.52))), 0);
  const high = (text: string) => lines(text, p.size) * p.size * 1.3;
  if (p.urls.length) return p.urls.length * (PLAIN_BUTTON + PLAIN_GAP) <= h;
  if (p.items.length) return p.items.reduce((all, i) => all + high(i) + PLAIN_GAP, p.title ? PLAIN_ROW : 0) <= h;
  // the line under it can take two before it's cut off
  const foot = p.foot ? lines(p.foot, 13) : 0;
  return foot <= 2 && (p.title ? PLAIN_ROW : 0) + high(p.text) + (foot ? PLAIN_ROW : 0) <= h;
}

export function plainFace({ day, night, parts }: WidgetFace, larger = 1): PlainFace {
  const p = parts[0]!;
  const sized = (text: string, [large, middle, least]: readonly [number, number, number]) => (text.length <= 60 ? large : text.length <= 120 ? middle : least);
  const face = { day, night, url: 'url' in p ? p.url : 'biblecli://my-widgets', title: '', items: [] as string[], urls: [] as string[], text: '', size: 15, light: false, strong: false, foot: '' };
  if (p.kind === 'verse') {
    const text = p.cover || p.text;
    // without its words there's still where to find them
    Object.assign(face, text ? { text, size: sized(text, [18, 16, 15]), light: true, foot: p.ref } : { text: p.ref, size: 24, foot: p.label });
  } else if (p.kind === 'list') Object.assign(face, { title: p.title, items: p.items });
  else if (p.kind === 'days') Object.assign(face, { text: p.big, size: p.big === 'Today' ? 40 : 56, strong: true, foot: p.line });
  else if (p.kind === 'place') Object.assign(face, { title: p.top, text: p.big, size: 24, foot: p.line });
  else if (p.kind === 'note') Object.assign(face, { title: p.title, text: p.text, size: 15, light: true });
  else if (p.kind === 'word') Object.assign(face, { text: p.word, size: 34, light: true, foot: [p.say, p.means].filter(Boolean).join(' · ') });
  // there's no turning it over here, so it has both sides
  else if (p.kind === 'card') Object.assign(face, { text: p.sides[0]!.front, size: sized(p.sides[0]!.front, [20, 17, 15]), foot: p.sides[0]!.back });
  else if (p.kind === 'buttons') Object.assign(face, { items: p.items.map((b) => (b.line ? `${b.name}: ${b.line}` : b.name)), urls: p.items.map((b) => b.url), url: p.items[0]!.url });
  else Object.assign(face, { text: p.text, size: sized(p.text, [20, 17, 15]), foot: p.kind === 'words' ? p.by : p.line });
  // some phones make it a little narrower than the drawing
  return { ...face, scrolls: p.kind !== 'days' && !plainFits(face, 'small', larger, [145, 155]) };
}
