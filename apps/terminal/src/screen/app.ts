/** Runs a full-screen view: takes over the window, hands it keys, and puts everything back however it ends. */
import { Problem } from '../commands/args.ts';
import { PAGES, type Page } from '../look/color.ts';
import { Canvas } from './canvas.ts';
import { hearing, type Key } from './keys.ts';

export interface Screen {
  canvas: Canvas;
  page: Page;
  /** something changed; it's drawn once, however often this is called */
  draw(): void;
  /** opens another view over this one */
  open(view: View): void;
  /** closes the view in front, and gives the window back after the last one */
  close(): void;
  /** lends the window to another program, such as an editor */
  lend(work: () => Promise<void> | void): Promise<void>;
}
export interface View {
  render(s: Screen): void;
  key(k: Key, s: Screen): void | Promise<void>;
  /** it just opened */
  start?(s: Screen): void | Promise<void>;
  /** it was closed, or the window was */
  ended?(): void;
}

// its own page, no line wrapping, pasted text marked as pasted, and a title for the tab
const OPEN = '\x1b[?1049h\x1b[?7l\x1b[?2004h\x1b[2J';
const CLOSE = '\x1b[0m\x1b[?2004l\x1b[?7h\x1b[?25h\x1b[?1049l';

export async function run(view: View, light: boolean): Promise<void> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY || !stdout.isTTY) throw new Problem('This opens full screen, so it needs a terminal window.');
  const canvas = new Canvas();
  let done!: () => void;
  let failed!: (e: unknown) => void;
  const ended = new Promise<void>((ok, no) => ((done = ok), (failed = no)));
  const views: View[] = [];
  let queued = false;
  let open = false;

  const paint = () => {
    queued = false;
    if (!open) return;
    try {
      views.at(-1)?.render(screen);
      // both marks: draw it all at once, or not at all if the terminal doesn't know them
      stdout.write(`\x1b[?2026h${canvas.flush()}\x1b[?2026l`);
    } catch (e) {
      failed(e);
    }
  };
  const screen: Screen = {
    canvas,
    page: PAGES[light ? 'light' : 'dark'],
    draw() {
      if (queued) return;
      queued = true;
      setImmediate(paint);
    },
    open(v) {
      views.push(v);
      screen.draw();
      attempt(() => v.start?.(screen));
    },
    close() {
      views.pop()?.ended?.();
      if (views.length) return screen.draw();
      done();
    },
    async lend(work) {
      leave();
      try {
        await work();
      } finally {
        enter();
        canvas.forget();
        screen.draw();
      }
    },
  };

  const attempt = (work: () => void | Promise<void>) => {
    try {
      const r = work();
      if (r) r.catch(failed);
    } catch (e) {
      failed(e);
    }
  };
  const send = (k: Key) => attempt(() => views.at(-1)?.key(k, screen));
  const heard = hearing(send);
  const sized = () => {
    canvas.resize(stdout.columns || 80, stdout.rows || 24);
    stdout.write('\x1b[0m\x1b[2J');
    screen.draw();
  };
  const enter = () => {
    open = true;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', heard);
    stdout.on('resize', sized);
    stdout.write(OPEN);
  };
  const leave = () => {
    if (!open) return;
    open = false;
    stdin.off('data', heard);
    stdout.off('resize', sized);
    stdin.setRawMode(false);
    stdin.pause();
    stdout.write(CLOSE);
  };
  // a closed window, a kill, a crash: the terminal is never left in this state
  const quit = () => {
    leave();
    process.exit(130);
  };
  const signals = ['SIGTERM', 'SIGHUP', 'SIGINT'] as const;
  signals.forEach((s) => process.on(s, quit));
  process.once('exit', leave);
  try {
    canvas.resize(stdout.columns || 80, stdout.rows || 24);
    enter();
    screen.open(view);
    await ended;
  } finally {
    views.forEach((v) => v.ended?.());
    leave();
    signals.forEach((s) => process.off(s, quit));
    process.off('exit', leave);
  }
}

/** Ctrl+Z: gives the terminal back until `fg`. */
export function suspend(s: Screen): Promise<void> {
  if (process.platform === 'win32') return Promise.resolve();
  return s.lend(
    () =>
      new Promise<void>((ok) => {
        process.once('SIGCONT', () => ok());
        process.kill(process.pid, 'SIGTSTP');
      }),
  );
}

/** Whether the terminal's own page is pale. Asks it, and takes dark for an answer when it doesn't say. */
export async function pageIsLight(): Promise<boolean> {
  const said = process.env.BIBLE_CLI_THEME;
  if (said === 'light' || said === 'dark') return said === 'light';
  const { stdin, stdout } = process;
  const known = process.env.COLORFGBG?.split(';').at(-1);
  if (known && /^\d+$/.test(known)) return Number(known) === 7 || Number(known) >= 9;
  if (!stdin.isTTY || !stdout.isTTY || process.env.TERM === 'dumb') return false;
  return new Promise((ok) => {
    let got = '';
    const end = (light: boolean) => {
      clearTimeout(t);
      stdin.off('data', hear);
      stdin.setRawMode(false);
      stdin.pause();
      ok(light);
    };
    const hear = (d: Buffer) => {
      got += d.toString('latin1');
      const m = got.match(/rgb:([\da-f]{2})[\da-f]*\/([\da-f]{2})[\da-f]*\/([\da-f]{2})/i);
      if (m) return end((0.299 * parseInt(m[1]!, 16) + 0.587 * parseInt(m[2]!, 16) + 0.114 * parseInt(m[3]!, 16)) / 255 > 0.5);
      // every terminal answers the second question, so an answer to that alone means there's none coming to the first
      if (/\x1b\[\?[\d;]*c/.test(got)) end(false);
    };
    const t = setTimeout(() => end(false), 200);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', hear);
    stdout.write('\x1b]11;?\x1b\\\x1b[c');
  });
}
