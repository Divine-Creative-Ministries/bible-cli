/** Picking from a short list with the arrow keys, right where you are in the window. */
import { flush, paint } from '../look/print.ts';
import { fit, pad, width } from '../look/width.ts';
import { hearing, type Key } from '../screen/keys.ts';
import { Problem } from './args.ts';
import { choose, here, Left, NEEDS_YOU, yes } from './prompt.ts';

export interface Option {
  name: string;
  /** beside it, quieter */
  more?: string;
}

/** What's picked so far, and how it looks. The keyboard and the window are somebody else's. */
export class Picker {
  at = 0;
  /** Null when only one can be picked. */
  readonly ticked: Set<number> | null;
  constructor(
    readonly options: readonly Option[],
    ticked?: readonly number[],
  ) {
    this.ticked = ticked ? new Set(ticked) : null;
  }
  key(name: string): 'picked' | 'skipped' | null {
    const n = this.options.length;
    if (name === 'up' || name === 'k' || name === 'shift+tab') this.at = (this.at + n - 1) % n;
    else if (name === 'down' || name === 'j' || name === 'tab') this.at = (this.at + 1) % n;
    else if (name === 'space' && this.ticked) this.ticked.has(this.at) ? this.ticked.delete(this.at) : this.ticked.add(this.at);
    else if (name === 'enter') return 'picked';
    else if (name === 'esc') return 'skipped';
    return null;
  }
  get picked(): number[] {
    return this.ticked ? [...this.ticked].sort((a, b) => a - b) : [this.at];
  }
  /** One row for each, so it can be drawn over in place. A window that's too short for all of them shows the ones around where you are. */
  lines(room: number, tall = Infinity): string[] {
    const col = Math.max(...this.options.map((o) => width(o.name))) + 3;
    const rows = this.options.map((o, i) => {
      const on = i === this.at;
      const box = this.ticked ? (this.ticked.has(i) ? '■ ' : '□ ') : '';
      const name = fit(o.name, room - 2 - box.length);
      const left = room - 2 - box.length - col;
      const more = o.more && left > 8 ? paint(fit(o.more, left), 'dim') : '';
      return `${paint(on ? '› ' : '  ', 'mark')}${box && paint(box, this.ticked!.has(i) ? 'mark' : 'dim')}${on ? paint(name, 'bold') : name}${more && pad('', col - width(name)) + more}`;
    });
    const keys = this.ticked ? '↑↓ move · space ticks · Enter goes on · Esc skips' : '↑↓ move · Enter picks · Esc skips';
    const last = (text: string) => paint(fit(text, room), 'dim');
    if (rows.length + 2 <= tall) return [...rows, '', last(keys)];
    if (rows.length + 1 <= tall) return [...rows, last(keys)];
    const fits = Math.max(1, tall - 1);
    const from = Math.max(0, Math.min(this.at - Math.floor(fits / 2), rows.length - fits));
    const some = rows.slice(from, from + fits);
    // what's out of sight is counted, so nothing is ticked without you knowing
    return tall < 2 ? some : [...some, last(`${this.at + 1} of ${rows.length}${this.ticked ? `, ${this.ticked.size} ticked` : ''} · ${keys}`)];
  }
}

/** Runs one in the window, and leaves a line saying what was picked. */
async function ask(p: Picker): Promise<number[] | null> {
  const { stdin, stdout } = process;
  flush();
  let drawn = 0;
  const wipe = () => (drawn ? `\x1b[${drawn}A\r\x1b[J` : '');
  const draw = () => {
    const rows = p.lines(Math.min(stdout.columns || 80, 96) - 1, (stdout.rows || 24) - 1);
    stdout.write(`${wipe()}${rows.join('\n')}\n`);
    drawn = rows.length;
  };
  const show = () => void stdout.write('\x1b[?25h');
  process.once('exit', show);
  stdout.write('\x1b[?25l');
  draw();
  try {
    return await new Promise<number[] | null>((ok, no) => {
      const end = (after: () => void) => {
        stdin.off('data', heard);
        stdout.off('resize', draw);
        stdin.setRawMode(false);
        stdin.pause();
        after();
      };
      let over = false;
      const heard = hearing((k: Key) => {
        if (over) return;
        if (k.name === 'ctrl+c' || k.name === 'ctrl+d') return (over = true), end(() => no(new Left()));
        const how = p.key(k.name);
        if (how) return (over = true), end(() => ok(how === 'picked' ? p.picked : null));
        draw();
      });
      stdin.setRawMode(true);
      stdin.resume();
      stdin.on('data', heard);
      stdout.on('resize', draw);
    });
  } finally {
    stdout.write(wipe());
    show();
    process.off('exit', show);
  }
}
/** A terminal that can't be drawn over gets the same questions, one line at a time. */
const simple = () => process.env.TERM === 'dumb';
const said = (what: string) => void process.stdout.write(`${paint('› ', 'mark')}${what}\n`);

/** One of them, or null for none. The first is where it starts. */
export async function menu(options: readonly Option[]): Promise<number | null> {
  if (!here()) throw new Problem(NEEDS_YOU);
  if (simple()) return choose(options.map((o) => o.name));
  const got = await ask(new Picker(options));
  said(got ? options[got[0]!]!.name : 'Skipped');
  return got && got[0]!;
}

/** As many as you like. `on` are ticked to begin with. */
export async function tick(options: readonly Option[], on: readonly number[]): Promise<number[]> {
  if (!here()) throw new Problem(NEEDS_YOU);
  if (simple()) {
    const all: number[] = [];
    for (const [i, o] of options.entries()) if (await yes(`${o.name}?`)) all.push(i);
    return all;
  }
  const got = (await ask(new Picker(options, on))) ?? [];
  said(got.length ? got.map((i) => options[i]!.name).join(', ') : 'Skipped');
  return got;
}
