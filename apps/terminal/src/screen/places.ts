/** A list of passages down the side: links from a verse, everywhere a word is, what a search found. */
import { passageName } from '@bible-cli/scripture';
import type { Page } from '../look/color.ts';
import { fit, wrap } from '../look/width.ts';
import type { Canvas } from './canvas.ts';
import { column } from './frame.ts';

export interface PlaceItem {
  start: number;
  end: number;
  text: string;
}
export class Places {
  at = 0;
  private top = 0;
  constructor(
    readonly title: string,
    readonly detail: string,
    readonly items: PlaceItem[],
    readonly total = items.length,
  ) {}
  get current(): PlaceItem | undefined {
    return this.items[this.at];
  }
  move(by: number): void {
    this.at = Math.max(0, Math.min(this.items.length - 1, this.at + by));
  }

  draw(c: Canvas, p: Page, x: number, y: number, room: number, bottom: number): void {
    const base = { bg: p.bg, fg: p.ink };
    y = column(c, x, y, room, bottom, base, [{ text: this.title, style: { bold: true } }, { text: this.detail, style: { fg: p.soft } }]) + 1;
    if (this.at < this.top) this.top = this.at;
    const tall = (i: number) => Math.min(3, wrap(this.items[i]!.text, room - 2).length) + 2;
    // move down until the one you're on fits whole
    for (let used = 0, i = this.at; i >= this.top; i--) {
      used += tall(i);
      if (used - 1 > bottom - y) {
        this.top = Math.min(this.at, i + 1);
        break;
      }
    }
    for (let i = this.top; i < this.items.length && y < bottom; i++) {
      const it = this.items[i]!;
      const on = i === this.at;
      const bg = on ? p.raised : p.bg;
      const h = Math.min(tall(i) - 1, bottom - y);
      c.fill(x - 1, y, room + 2, h, { bg });
      c.put(x, y, `${on ? '▸ ' : '  '}${passageName(it.start, it.end)}`, { bg, fg: p.ref, bold: on }, room);
      const rows = wrap(it.text, room - 2);
      rows.slice(0, 3).forEach((t, n) => y + 1 + n < bottom && c.put(x + 2, y + 1 + n, n === 2 && rows.length > 3 ? fit(`${t}…`, room - 2) : t, { bg, fg: on ? p.ink : p.soft }, room - 2));
      y += tall(i);
    }
  }
}
