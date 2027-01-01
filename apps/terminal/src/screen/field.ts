/** A place to type, one line or several. */
import type { Style } from '../look/color.ts';
import { letters, lines, width } from '../look/width.ts';
import type { Canvas } from './canvas.ts';
import type { Key } from './keys.ts';

export class Field {
  value: string;
  at: number;
  constructor(
    value = '',
    /** whether Enter with Shift, Alt or Ctrl+J starts a new line */
    readonly many = false,
  ) {
    this.value = value;
    this.at = value.length;
  }
  set(value: string): void {
    this.value = value;
    this.at = value.length;
  }
  private put(text: string): void {
    this.value = this.value.slice(0, this.at) + text + this.value.slice(this.at);
    this.at += text.length;
  }
  private cut(from: number, to: number): void {
    this.value = this.value.slice(0, from) + this.value.slice(to);
    this.at = from;
  }
  private before = () => this.at - (letters(this.value.slice(0, this.at)).at(-1)?.length ?? 0);
  private after = () => this.at + (letters(this.value.slice(this.at))[0]?.length ?? 0);
  private word(back: boolean): number {
    if (back) return this.at - this.value.slice(0, this.at).match(/\S*\s*$/)![0].length;
    return this.at + this.value.slice(this.at).match(/^\s*\S*/)![0].length;
  }
  private lineStart = () => this.value.lastIndexOf('\n', this.at - 1) + 1;
  private lineEnd = () => {
    const i = this.value.indexOf('\n', this.at);
    return i < 0 ? this.value.length : i;
  };

  /** True when the key was for typing. Enter and Esc never are: they're for whoever is asking. */
  key(k: Key): boolean {
    switch (k.name) {
      case 'left':
        this.at = this.before();
        return true;
      case 'right':
        this.at = this.after();
        return true;
      case 'alt+left':
      case 'ctrl+left':
        this.at = this.word(true);
        return true;
      case 'alt+right':
      case 'ctrl+right':
        this.at = this.word(false);
        return true;
      case 'home':
      case 'ctrl+a':
        this.at = this.lineStart();
        return true;
      case 'end':
      case 'ctrl+e':
        this.at = this.lineEnd();
        return true;
      case 'backspace':
        this.cut(this.before(), this.at);
        return true;
      case 'delete':
        this.cut(this.at, this.after());
        return true;
      case 'ctrl+w':
      case 'alt+backspace':
        this.cut(this.word(true), this.at);
        return true;
      case 'ctrl+u':
        this.cut(this.lineStart(), this.at);
        return true;
      case 'ctrl+k':
        this.cut(this.at, this.lineEnd());
        return true;
      case 'alt+enter':
      case 'shift+enter':
      case 'ctrl+j':
        if (this.many) this.put('\n');
        return this.many;
      case 'paste':
        this.put(this.many ? k.text! : k.text!.replace(/\s*\n\s*/g, ' '));
        return true;
    }
    if (k.text === undefined) return false;
    this.put(k.text);
    return true;
  }

  height(room: number, most: number): number {
    return Math.max(1, Math.min(most, lines(`${this.value} `, room).length));
  }

  draw(c: Canvas, x: number, y: number, room: number, most: number, style: Style, hint?: { text: string; style: Style }): void {
    if (!this.value && hint) c.put(x, y, hint.text, hint.style, room);
    // a space at the end gives the cursor somewhere to stand
    const all = lines(`${this.value} `, room);
    const on = Math.max(0, all.findLastIndex((l) => l.start <= this.at));
    const from = Math.max(0, Math.min(on - most + 1, all.length - most));
    all.slice(from, from + most).forEach((l, i) => c.put(x, y + i, this.value.slice(l.start, l.end), style, room));
    c.cursor = { x: Math.min(x + room - 1, x + width(this.value.slice(all[on]!.start, this.at))), y: y + on - from };
  }
}
