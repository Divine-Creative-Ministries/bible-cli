/**
 * Choosing a highlight, on the bottom line. The five in front have a number each.
 * Any other comes up as you type its name, and a name you don't have yet makes a
 * new one, in a color you can turn with the arrows.
 */
import { IN_FRONT, kindsShown, MAX_KIND_LABEL, sameName, type ColorLegendEntry, type HighlightKey } from '@bible-cli/api-schema';
import { freeSpot, hueName, type Hue } from '@bible-cli/open-light/hues';
import { behind, type Page } from '../look/color.ts';
import { fit, letters, width } from '../look/width.ts';
import type { Canvas } from './canvas.ts';
import type { Key } from './keys.ts';

/** One of yours, one to make, or null to take the highlight off. */
export type Chosen = { key: HighlightKey | null } | { make: Hue & { label: string } };

export class Colors {
  private typed = '';
  private on = 0;
  private hue: Hue;
  private shown: ColorLegendEntry[];
  constructor(legend: readonly ColorLegendEntry[]) {
    this.shown = kindsShown(legend);
    this.hue = freeSpot(this.shown);
  }

  private get name(): string {
    return this.typed.replace(/\s+/g, ' ').trim();
  }
  /** Yours with what's typed in their names, the ones that begin with it first. Then a new one, unless you have that name. */
  private get found(): Array<ColorLegendEntry | 'new'> {
    const low = this.name.toLowerCase();
    if (!low) return [];
    const at = (l: ColorLegendEntry) => l.label.toLowerCase().indexOf(low);
    const mine = this.shown.filter((l) => at(l) >= 0).sort((a, b) => Number(at(a) > 0) - Number(at(b) > 0));
    return [...mine, ...(sameName(this.shown, low) ? [] : ['new' as const])];
  }
  /** The color to show on the words before you choose it. */
  get trying(): Hue | null {
    const it = this.found[this.on];
    return it === 'new' ? this.hue : (it ?? null);
  }

  /** What a key settled, or undefined when you're still choosing. */
  key(k: Key): Chosen | undefined {
    if (!this.typed) {
      if (k.name === '0' || k.name === 'backspace') return { key: null };
      const it = this.shown.slice(0, IN_FRONT)[Number(k.name) - 1];
      if (it) return { key: it.key };
    }
    const { found } = this;
    const it = found[this.on];
    switch (k.name) {
      case 'enter':
        return it === 'new' ? { make: { label: this.name, ...this.hue } } : it && { key: it.key };
      case 'tab':
      case 'shift+tab':
        if (found.length) this.on = (this.on + (k.name === 'tab' ? 1 : found.length - 1)) % found.length;
        return;
      case 'left':
      case 'right':
        // three pages a press, which goes all the way round in twenty-two
        if (it === 'new') this.hue = { ...this.hue, page: ((this.hue.page + (k.name === 'right' ? 2 : 62)) % 66) + 1 };
        return;
      case 'up':
      case 'down':
        if (it === 'new') this.hue = { ...this.hue, shade: Math.min(3, Math.max(0, this.hue.shade + (k.name === 'down' ? 1 : -1))) };
        return;
      case 'backspace':
        return this.type(letters(this.typed).slice(0, -1).join(''));
      case 'ctrl+u':
      case 'ctrl+w':
      case 'alt+backspace':
        return this.type(k.name === 'ctrl+u' ? '' : this.typed.replace(/\S+\s*$/, ''));
    }
    if (k.text !== undefined) this.type((this.typed + k.text.replace(/\s+/g, ' ')).trimStart().slice(0, MAX_KIND_LABEL));
  }
  private type(text: string): undefined {
    this.typed = text;
    this.on = 0;
  }

  draw(c: Canvas, p: Page, x: number, y: number): void {
    const [plain, soft, key] = [{ bg: p.bg, fg: p.ink }, { bg: p.bg, fg: p.soft }, { bg: p.bg, fg: p.ref, bold: true }];
    const swatch = (at: number, l: Hue & { label: string }, most: number, bold = false) => c.put(at, y, ` ${fit(l.label, most)} `, { bg: behind(p, l), fg: p.ink, bold });
    if (!this.typed) {
      const front = this.shown.slice(0, IN_FRONT);
      const [none, more] = ['none', 'or type a name'];
      // long names are cut short, so all five are there on any window
      const long = Math.max(3, Math.floor((c.width - 4 - none.length) / Math.max(1, front.length)) - 6);
      const wide = front.some((l) => width(l.label) > long) ? long : MAX_KIND_LABEL;
      const all = 4 + none.length + front.reduce((n, l) => n + 6 + width(fit(l.label, wide)), 0);
      const most = all > c.width ? long : wide;
      front.forEach((l, i) => {
        c.put(x, y, String(i + 1), key);
        x += 2 + swatch(x + 2, l, most) + 2;
      });
      c.put(x, y, '0', key);
      x += 2 + c.put(x + 2, y, none, soft) + 3;
      if (x + width(more) < c.width) c.put(x, y, more, soft);
      return;
    }
    x += c.put(x, y, this.typed, plain, Math.max(8, Math.floor(c.width / 3)));
    c.cursor = { x, y };
    x += 3;
    const { found, on } = this;
    const list: Array<[string, string]> = [
      ['enter', found[on] === 'new' ? 'make it' : 'choose'],
      // the color it'll have, and what turns it
      ...(found[on] === 'new' ? [['←→↑↓', hueName(this.hue)] as [string, string]] : []),
      ...(found.length > 1 ? [['tab', 'next'] as [string, string]] : []),
    ];
    const keysWide = list.reduce((n, [k, does]) => n + width(k) + width(does) + 4, 0);
    // the ones that fit, starting with the one you're on
    for (let i = on; i < found.length; i++) {
      const it = found[i]!;
      const label = it === 'new' ? `+ ${this.name}` : it.label;
      const need = Math.min(width(label), 24) + 4;
      if (i > on && x + need + keysWide > c.width) break;
      x += swatch(x, it === 'new' ? { label, ...this.hue } : it, 24, i === on) + 1;
    }
    x += 2;
    for (const [k, does] of list) {
      if (x + width(k) + 1 + width(does) > c.width) break;
      x += c.put(x, y, k, key) + 1;
      x += c.put(x, y, does, soft) + 3;
    }
  }
}
