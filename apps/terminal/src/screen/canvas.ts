/** A page of cells. Only the ones that changed since the last time are sent to the terminal. */
import { sgr, type Style } from '../look/color.ts';
import { forScreen, letters, letterWidth } from '../look/width.ts';

export class Canvas {
  width = 0;
  height = 0;
  private cells: string[] = [];
  private looks: string[] = [];
  private shown: string[] = [];
  private shownLooks: string[] = [];
  cursor: { x: number; y: number } | null = null;

  resize(w: number, h: number): void {
    this.width = w;
    this.height = h;
    this.cells = new Array<string>(w * h).fill(' ');
    this.looks = new Array<string>(w * h).fill('');
    this.forget();
  }
  /** What's on screen isn't known any more, so everything is sent next time. */
  forget(): void {
    this.shown = [];
    this.shownLooks = [];
  }
  clear(style: Style): void {
    this.fill(0, 0, this.width, this.height, style);
    this.cursor = null;
  }
  fill(x: number, y: number, w: number, h: number, style: Style, ch = ' '): void {
    const look = sgr(style);
    for (let r = Math.max(0, y); r < Math.min(this.height, y + h); r++)
      for (let c = Math.max(0, x); c < Math.min(this.width, x + w); c++) {
        this.cells[r * this.width + c] = ch;
        this.looks[r * this.width + c] = look;
      }
  }
  /** Writes text on one line, cut off at `room` cells. Returns how many it used. */
  put(x: number, y: number, text: string, style: Style, room = this.width - x): number {
    if (y < 0 || y >= this.height) return 0;
    const look = sgr(style);
    let at = x;
    const end = Math.min(this.width, x + room);
    for (const g of letters(forScreen(text).replaceAll('\n', ' '))) {
      const w = letterWidth(g);
      if (w === 0) {
        // a mark on its own sits on the letter before it
        if (at > x) this.cells[y * this.width + at - 1] += g;
        continue;
      }
      if (at + w > end) break;
      if (at >= 0) {
        this.cells[y * this.width + at] = g;
        this.looks[y * this.width + at] = look;
        if (w === 2) {
          this.cells[y * this.width + at + 1] = '';
          this.looks[y * this.width + at + 1] = look;
        }
      }
      at += w;
    }
    return at - x;
  }

  /** The codes that bring the terminal from what it shows to this. */
  flush(): string {
    let out = '';
    let look = '';
    for (let y = 0; y < this.height; y++) {
      let at = -1; // where the terminal's cursor is on this line
      for (let x = 0; x < this.width; x++) {
        const i = y * this.width + x;
        const cell = this.cells[i]!;
        if (cell === this.shown[i] && this.looks[i] === this.shownLooks[i]) continue;
        if (cell === '') continue; // the right half of a wide letter
        if (at !== x) out += `\x1b[${y + 1};${x + 1}H`;
        if (this.looks[i] !== look) out += look = this.looks[i]!;
        out += cell;
        // terminals disagree about how wide marked letters are, so don't trust where the cursor ended up
        at = cell.length === 1 ? x + 1 : -1;
      }
    }
    this.shown = [...this.cells];
    this.shownLooks = [...this.looks];
    out += this.cursor ? `\x1b[${this.cursor.y + 1};${this.cursor.x + 1}H\x1b[?25h` : '\x1b[?25l';
    return out;
  }

  /** What's on the page, as plain lines: for tests, and for looking at while building. */
  text(): string[] {
    return Array.from({ length: this.height }, (_, y) => this.cells.slice(y * this.width, (y + 1) * this.width).join('').trimEnd());
  }
}
