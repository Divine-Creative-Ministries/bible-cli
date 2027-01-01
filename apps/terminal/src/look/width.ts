/** How much room text takes up in a terminal, and how it breaks into lines. */
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });
const ZERO = /^[\p{Mn}\p{Me}\p{Cf}​]+$/u;
const EMOJI = /\p{Emoji_Presentation}|️/u;
const PLAIN = /^[\x20-\x7e¡-˿Ͱ-῿‐-‧‰-⁞]*$/;
/** no marks that sit on another letter: one letter, one cell */
const SIMPLE = /^[\x20-\x7e¡-¬®-˿Ά-Ͽἀ-῿‐-‧‰-⁞]*$/;

const wide = (cp: number) =>
  (cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe6f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0x20000 && cp <= 0x3fffd);

export const letters = (text: string): string[] => (SIMPLE.test(text) ? [...text] : [...graphemes.segment(text)].map((s) => s.segment));
export function letterWidth(g: string): number {
  if (PLAIN.test(g) && g.length === 1) return ZERO.test(g) ? 0 : 1;
  if (ZERO.test(g)) return 0;
  return EMOJI.test(g) || wide(g.codePointAt(0)!) ? 2 : 1;
}
export const width = (text: string): number => (SIMPLE.test(text) ? text.length : letters(text).reduce((n, g) => n + letterWidth(g), 0));

/** Shortened to fit, with "…" where it was cut. */
export function fit(text: string, room: number): string {
  if (width(text) <= room) return text;
  if (room <= 0) return '';
  let out = '';
  let w = 0;
  for (const g of letters(text)) {
    if (w + letterWidth(g) > room - 1) break;
    out += g;
    w += letterWidth(g);
  }
  return `${out.trimEnd()}…`;
}
export const pad = (text: string, room: number): string => text + ' '.repeat(Math.max(0, room - width(text)));
export const padStart = (text: string, room: number): string => ' '.repeat(Math.max(0, room - width(text))) + text;

export interface Span {
  start: number;
  end: number;
}
/** Where each line of `text` begins and ends when it's `room` wide. Breaks at spaces and after dashes, and inside a word only when the word is longer than a line. */
export function lines(text: string, room: number, first = room): Span[] {
  const out: Span[] = [];
  let at = 0;
  for (const part of text.split('\n')) {
    let start = at;
    let limit = out.length ? room : first;
    let w = 0;
    let brk = -1; // where this line may end
    let next = -1; // and where the following one would start
    let i = start;
    for (const g of letters(part)) {
      const gw = letterWidth(g);
      if (g === ' ') {
        brk = i;
        next = i + 1;
      } else if (w + gw > limit && i > start) {
        const cut = brk > start ? brk : i;
        out.push({ start, end: cut });
        start = brk > start ? next : i;
        limit = room;
        w = width(text.slice(start, i));
        brk = -1;
      }
      w += gw;
      i += g.length;
      if (/[—–-]$/.test(g) && w <= limit) {
        brk = i;
        next = i;
      }
    }
    out.push({ start, end: at + part.length });
    at += part.length + 1;
  }
  return out;
}
export const wrap = (text: string, room: number): string[] => lines(text, room).map((l) => text.slice(l.start, l.end).trimEnd());

// -------------------------------------------------------------- right to left

const RTL = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;
/**
 * Most terminals draw letters left to right in the order they're sent, which
 * turns Hebrew backwards. A few put it right themselves. In a file, or on its
 * way to another program, it has to stay as it was written.
 */
let turnsItself = process.env.BIBLE_CLI_RTL ? process.env.BIBLE_CLI_RTL === 'terminal' : !process.stdout.isTTY || ['Apple_Terminal', 'mintty'].includes(process.env.TERM_PROGRAM ?? '') || !!process.env.VTE_VERSION || !!process.env.KONSOLE_VERSION;
export const terminalTurnsHebrew = (yes: boolean) => void (turnsItself = yes);

const TURNS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x09\x0b-\x1f\x7f-\x9f]/g;
/**
 * Words from an agent, a page or another device are only ever words. Codes that
 * would move the cursor, wipe a line or turn text round are shown, not obeyed:
 * otherwise a command waiting for your yes could dress up as another one.
 */
const inert = (text: string): string =>
  text
    .replace(TURNS, '')
    .replace(/\r(?=\n|$)/g, '')
    .replace(CONTROL, (c) => (c === '\t' ? ' ' : c < ' ' ? String.fromCharCode(0x2400 + c.charCodeAt(0)) : '\ufffd'));

/** Text as this terminal needs to be sent it, so it reads right on screen. */
export function forScreen(raw: string): string {
  const text = inert(raw);
  if (turnsItself || !RTL.test(text)) return text;
  const gs = letters(text);
  const rtl = gs.map((g) => RTL.test(g));
  let out = '';
  for (let i = 0; i < gs.length; ) {
    if (!rtl[i]) {
      out += gs[i++];
      continue;
    }
    // a run of Hebrew reaches over the spaces and points between its words
    let end = i;
    for (let j = i; j < gs.length && (rtl[j] || /^[\s\p{P}]$/u.test(gs[j]!)); j++) if (rtl[j]) end = j;
    out += gs.slice(i, end + 1).reverse().join('');
    i = end + 1;
  }
  return out;
}
