/**
 * Listening in a terminal: the chapter in the lines it's spoken in, each word
 * coming up gold as it's heard. The recordings are the ones on the phone, and
 * where you stop goes along to your other devices.
 */
import { chapterIndex, chapterName, CHAPTERS, loadChapter } from '@bible-cli/scripture';
import { spokenLines, wordStarts, type Phrase, type Said } from '@bible-cli/scripture/spoken';
import { VOICES, type Voice, type VoiceId } from '@bible-cli/scripture/voices';
import { addTime, dayOf, historyPaused, keepHeard, recordRead } from '@bible-cli/study';
import { trouble } from '@bible-cli/account';
import { wordTimes } from '../home.ts';
import type { Style } from '../look/color.ts';
import { width } from '../look/width.ts';
import { measure } from '../sound/mp3.ts';
import { recording, type Speaker } from '../sound/speaker.ts';
import { suspend, type Screen, type View } from './app.ts';
import { bar, keys } from './frame.ts';
import type { Key } from './keys.ts';

export interface Moment {
  book: number;
  chapter: number;
  voice: VoiceId;
  /** start at this verse, */
  verse?: number;
  /** or this many seconds in */
  time?: number;
}
export interface ListenHooks {
  /** where you are changed, so your other devices can be told */
  changed?: () => void;
}
type Row = { verse: number; line: Phrase; first: boolean } | null;

const WIDEST = 46;
/** letters to a line, where there's room for them */
const MOST = 40;
const TELL_MS = 60_000;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Listen implements View {
  private s!: Screen;
  private page: Parameters<typeof spokenLines>[0] = [];
  private verses: Said[] = [];
  /** the room their lines were made for */
  private laid = 0;
  private words = 0;
  private starts: number[] = [];
  private sound: Uint8Array | null = null;
  private long = 0;
  /** where it is while it's still */
  private at = 0;
  private waiting = true;
  private wrong: string | null = null;
  private beat: ReturnType<typeof setInterval> | null = null;
  private told = 0;
  private stop = new AbortController();
  private heard = 0;
  private looked = 0;
  private counted = false;
  private now: Moment;
  private readonly speaker: Speaker;
  private readonly hooks: ListenHooks;

  constructor(from: Moment, speaker: Speaker, hooks: ListenHooks = {}) {
    this.now = from;
    this.speaker = speaker;
    this.hooks = hooks;
  }
  private get voice(): Voice {
    return VOICES.find((v) => v.id === this.now.voice)!;
  }

  async start(s: Screen): Promise<void> {
    this.s = s;
    this.beat = setInterval(() => this.tick(), 80);
    await this.open(this.now, true);
  }
  ended(): void {
    if (this.beat) clearInterval(this.beat);
    this.stop.abort();
    this.pause(false);
    this.speaker.end();
  }
  /** Where you stopped is written down: `bible listen` waits for this before it's over. */
  saved: Promise<unknown> = Promise.resolve();

  // ------------------------------------------------------------------ the recording

  private async open(to: Moment, play: boolean): Promise<void> {
    this.stop.abort();
    const stop = (this.stop = new AbortController());
    this.speaker.stop();
    this.now = { ...to };
    this.sound = null;
    this.verses = [];
    this.starts = [];
    this.at = to.time ?? 0;
    this.long = 0;
    this.waiting = true;
    this.wrong = null;
    this.heard = this.looked = this.told = 0;
    this.counted = false;
    this.s.draw();
    try {
      const { voice } = this;
      const page = await loadChapter(voice.translation, to.book, to.chapter);
      if (stop.signal.aborted) return;
      this.page = page.verses;
      this.lay();
      const last = this.verses.at(-1)?.lines.at(-1);
      this.words = last ? last.from + last.ends.length : 0;
      const starts = wordStarts(wordTimes(voice.id), chapterIndex(to.book, to.chapter));
      // times that belong to other words are worse than none
      this.starts = starts.length === this.words ? starts : [];
      if (to.verse && to.verse > 1) this.at = this.startOf(to.verse);
      this.s.draw();
      const sound = await recording(voice.id, to.book, to.chapter, stop.signal);
      if (stop.signal.aborted) return;
      this.sound = sound;
      this.long = measure(sound).seconds;
      // it was at its end
      if (this.at > this.long - 1) this.at = 0;
      this.waiting = false;
      if (play) this.play();
      this.s.draw();
    } catch (e) {
      if (stop.signal.aborted) return;
      this.waiting = false;
      this.wrong = trouble(e);
      this.s.draw();
    }
  }
  private play(): void {
    if (!this.sound) return;
    this.wrong = null;
    this.looked = Date.now();
    this.speaker.play(
      this.sound,
      this.at,
      () => {
        const next = this.beside(1);
        if (next) return void this.open(next, true);
        this.at = 0;
        this.s.draw();
      },
      () => {
        this.wrong = 'This computer couldn’t play it. Press space to try again.';
        this.s.draw();
      },
    );
    this.tell();
  }
  /** `draw` is false when the window is on its way out. */
  private pause(draw = true): void {
    const time = this.speaker.time;
    if (time === null) return;
    this.at = Math.min(time, this.long);
    this.speaker.stop();
    this.tell();
    this.spend();
    if (draw) this.s.draw();
  }
  private seek(to: number): void {
    // until it's here nobody knows how long it is, and where you stopped is still the place to begin
    if (!this.sound) return;
    const on = this.speaker.on;
    this.speaker.stop();
    this.at = Math.max(0, Math.min(to, this.long - 1));
    if (on) this.play();
    else this.tell();
    this.s.draw();
  }
  private get time(): number {
    return Math.min(this.speaker.time ?? this.at, this.long || Infinity);
  }
  private beside(by: 1 | -1): Moment | null {
    const to = CHAPTERS[chapterIndex(this.now.book, this.now.chapter) + by];
    return to ? { book: to.book, chapter: to.chapter, voice: this.now.voice } : null;
  }

  // ------------------------------------------------------------------ where you are

  /** The last word that has begun. -1 while the chapter is announced. */
  private word(time = this.time): number {
    let [a, b] = [0, this.starts.length];
    while (a < b) {
      const m = (a + b) >> 1;
      if (this.starts[m]! <= time) a = m + 1;
      else b = m;
    }
    return a - 1;
  }
  private startOf(verse: number): number {
    const line = this.verses.find((v) => v.verse >= verse)?.lines[0];
    return (line && this.starts[line.from]) ?? 0;
  }
  private verseNow(): number {
    const w = this.word();
    return Math.max(1, this.verses.findLast((v) => v.lines.length && v.lines[0]!.from <= w)?.verse ?? 1);
  }
  private tell(): void {
    this.told = Date.now();
    const { book, chapter, voice } = this.now;
    const it = { book, chapter, voice, verse: this.verseNow(), translation: this.voice.translation, time: this.time };
    this.saved = this.saved.then(async () => !(await historyPaused()) && keepHeard(it)).then(
      (news) => void (news && this.hooks.changed?.()),
      () => undefined,
    );
  }
  /** What you've heard counts the way it does on the phone. */
  private spend(): void {
    const { book, chapter } = this.now;
    const s = Math.round(this.heard);
    this.heard = 0;
    if (!s) return;
    const { translation } = this.voice;
    const first = !this.counted && s >= 8;
    if (first) this.counted = true;
    this.saved = this.saved.then(async () => {
      if (await historyPaused()) return;
      await addTime([{ day: dayOf(Date.now()), book, read_s: 0, heard_s: s }]);
      if (first) await recordRead(book, chapter, translation);
    }).then(
      () => undefined,
      () => undefined,
    );
  }
  private tick(): void {
    if (!this.speaker.on) return;
    const t = Date.now();
    this.heard += Math.min(2, (t - this.looked) / 1000);
    this.looked = t;
    if (this.heard >= 15) this.spend();
    if (t - this.told > TELL_MS) this.tell();
    this.s.draw();
  }

  // ------------------------------------------------------------------ keys

  async key(k: Key, s: Screen): Promise<void> {
    switch (k.name) {
      case 'space':
      case 'enter':
        if (this.waiting) return;
        if (!this.sound) return this.open({ ...this.now, time: this.at }, true);
        if (this.speaker.on) this.pause();
        else this.play();
        break;
      case 'down':
      case 'j': {
        const next = this.verses.find((v) => v.verse > this.verseNow());
        if (next) this.seek(this.startOf(next.verse));
        break;
      }
      case 'up':
      case 'k': {
        // the start of this one first, and then the one before
        const verse = this.verseNow();
        const into = this.time - this.startOf(verse);
        this.seek(into > 2 || verse <= 1 ? this.startOf(verse) : this.startOf(this.verses.findLast((v) => v.verse < verse)?.verse ?? 1));
        break;
      }
      case 'right':
      case 'l':
      case 'left': {
        const to = this.beside(k.name === 'left' ? -1 : 1);
        if (to) await this.open(to, this.speaker.on || this.waiting);
        break;
      }
      case 'ctrl+z':
        this.pause();
        return suspend(s);
      case 'ctrl+l':
        s.canvas.forget();
        break;
      case 'q':
      case 'esc':
      case 'ctrl+c':
        this.pause(false);
        return s.close();
      default:
        return;
    }
    s.draw();
  }

  // ------------------------------------------------------------------ drawing

  private get room(): number {
    return Math.min(WIDEST, this.s.canvas.width - 8);
  }
  /** In lines that fit the window as it is. The words are the same ones, so the times still go with them. */
  private lay(): void {
    const room = (this.laid = this.room);
    for (let most = Math.min(MOST, room); most >= 8; most--) {
      this.verses = spokenLines(this.page, most);
      if (this.verses.every((v) => v.lines.every((l) => width(l.text) <= room))) return;
    }
  }
  render(s: Screen): void {
    const { canvas: c, page: p } = s;
    if (this.room !== this.laid) this.lay();
    c.clear({ bg: p.bg, fg: p.ink });
    const { book, chapter } = this.now;
    const time = this.time;
    bar(c, p, chapterName(book, chapter), [this.voice.credit, this.voice.translation], this.long ? `${clock(time)} of ${clock(this.long)}` : '');
    const rows: Row[] = this.verses.flatMap((v, i) => [...(i ? [null] : []), ...v.lines.map((line, n) => ({ verse: v.verse, line, first: n === 0 }))]);
    const { room } = this;
    const x = Math.max(6, Math.floor((c.width - room) / 2));
    const [top, bottom] = [2, c.height - 4];
    const word = this.word(time);
    const known = !!this.starts.length;
    const on = known ? Math.max(0, rows.findLastIndex((r) => r && r.line.from <= Math.max(0, word))) : 0;
    // what's being said stays a third of the way down
    const first = Math.max(0, Math.min(on - Math.floor((bottom - top) / 3), rows.length - (bottom - top)));
    rows.slice(first, first + bottom - top).forEach((r, i) => {
      if (!r) return;
      const y = top + i;
      const here = known && first + i === on;
      if (r.first && r.verse) c.put(x - 5, y, String(r.verse).padStart(3), { bg: p.bg, fg: here ? p.ref : p.soft });
      let at = 0;
      r.line.ends.forEach((end, n) => {
        const lit = here && r.line.from + n <= word;
        const style: Style = { bg: p.bg, fg: lit ? p.ref : here || !known ? p.ink : p.soft, bold: lit };
        c.put(x + at, y, r.line.text.slice(at, end), style, x + room - (x + at));
        at = end;
      });
    });
    keys(c, p, [
      ['space', this.speaker.on ? 'pause' : 'play'],
      ['↑↓', 'verse'],
      ['←→', 'chapter'],
      ['q', 'close'],
    ]);
    // the line over the keys fills up as the chapter goes by
    if (this.long) c.put(0, c.height - 2, '━'.repeat(Math.round((time / this.long) * c.width)), { bg: p.bg, fg: p.ref });
    const says = this.wrong ?? (this.waiting ? 'Getting the recording' : null);
    if (says) c.put(2, c.height - 3, says, { bg: p.bg, fg: this.wrong ? p.bad : p.soft }, c.width - 4);
  }
}
