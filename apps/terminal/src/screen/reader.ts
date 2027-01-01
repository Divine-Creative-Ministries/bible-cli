/**
 * A quiet reader for the terminal. The text has the page to itself; the Greek or
 * Hebrew of the word you're on is beside it, and everything you do is one key.
 */
import { kindOf, type ColorLegendEntry, type Highlight, type Note } from '@bible-cli/api-schema';
import {
  asReference, bsbRenderings, chapterIndex, chapterName, CHAPTERS, chapterWords, crossRefs, distribution, isInstalled, lexiconEntries, loadChapter, occurrences, PACKS, passageName, quote, search, TRANSLATIONS, verseAlignment,
  type AlignedWord, type ChapterData, type OrigWord, type PackId, type TranslationId, type VerseAlignment,
} from '@bible-cli/scripture';
import { find } from '@bible-cli/scripture/find';
import { fetchPack } from '@bible-cli/scripture/node';
import { makeVerseId } from '@divine-creative-ministries/bible-core';
import { addKind, colorLegend, createQuestion, highlightsInRange, historyPaused, keepNote, notesInRange, notesStartVisible, openQuestionsForRange, recordRead, setHighlight, spokenSeconds } from '@bible-cli/study';
import { trouble } from '@bible-cli/account';
import { VOICES } from '@bible-cli/scripture/voices';
import { keepPlace, onChange, PACKS_FOLDER, PACKS_URL, placeElsewhere, type Place } from '../home.ts';
import { findPlayer, Speaker } from '../sound/speaker.ts';
import { behind, inkOf, type Style } from '../look/color.ts';
import { fit } from '../look/width.ts';
import { count, madeBy, plain, recording } from '../words.ts';
import { suspend, type Screen, type View } from './app.ts';
import { Colors } from './colors.ts';
import { Field } from './field.ts';
import { bar, column, keyRow, keys, type Piece } from './frame.ts';
import type { Key } from './keys.ts';
import { Listen } from './listen.ts';
import { follow, MARGIN, pageLines, stops, type Line, type Stop } from './page.ts';
import { Places } from './places.ts';

/** What a question from the reader is about. */
export interface About {
  start: number;
  end: number;
  translation: TranslationId;
  text: string;
}
export interface ReaderHooks {
  /** opens a talk with an agent. Missing when nothing here can answer. */
  ask?: (question: string, about: About) => View;
  /** the study changed here, so your other devices can be told */
  changed?: () => void;
  /** you've only read on, which can wait half a minute */
  soon?: () => void;
  /** a day of a reading plan. `done` marks it read, and says what to tell you. `next` is where today goes on to from a chapter, when that's somewhere else in the Bible */
  plan?: { name: string; done: () => Promise<string>; next?: (book: number, chapter: number) => { label: string; start: number } | null };
}

interface WordInfo {
  gloss: string;
  total: number;
  says: string;
}
type Prompt =
  | { kind: 'go' | 'find' | 'ask' | 'note'; field: Field; problem?: string; note?: Note }
  | { kind: 'color'; colors: Colors }
  | { kind: 'version' }
  | { kind: 'pack'; id: PackId };

const SETTLE_MS = 4000;
const WIDEST = 78;

export class Reader implements View {
  private data: ChapterData | null = null;
  private verse = 0;
  /** the other end when several verses are chosen */
  private from: number | null = null;
  private stop = -1;
  private top = 0;
  private side: 'word' | null = null;
  private under = false;
  private places: Places | null = null;
  private inPlaces = false;
  private prompt: Prompt | null = null;
  private said: { text: string; bad?: boolean } | null = null;
  private saidAt: ReturnType<typeof setTimeout> | null = null;
  private legend: ColorLegendEntry[] = [];
  private marks: Highlight[] = [];
  private notes: Note[] = [];
  private asked = 0;
  /** seconds said in each note that has a recording */
  private spoken: ReadonlyMap<string, number> = new Map();
  private aligned = new Map<number, VerseAlignment | null>();
  private info = new Map<string, WordInfo | null>();
  private originals = new Map<number, OrigWord[]>();
  private getting: { id: PackId; done: number } | null = null;
  private back: Place[] = [];
  /** where you've read to since on another device */
  private there: Place | null = null;
  private seen: ReturnType<typeof setTimeout> | null = null;
  private lines: Line[] = [];
  private s!: Screen;
  private off?: () => void;
  private place: Place;
  private hooks: ReaderHooks;

  constructor(place: Place, hooks: ReaderHooks = {}) {
    this.place = { ...place };
    this.hooks = hooks;
    this.side = isInstalled('originals') ? 'word' : null;
  }

  async start(s: Screen): Promise<void> {
    this.s = s;
    // an agent, another window or another device can change what's marked on this page
    this.off = onChange((t) => {
      if (['highlights', 'notes', 'questions', 'legend'].includes(t)) void this.study();
      if (t === 'places') void this.elsewhere();
    });
    await this.open(this.place);
  }
  ended(): void {
    this.off?.();
    if (this.seen) clearTimeout(this.seen);
    if (this.saidAt) clearTimeout(this.saidAt);
  }

  // ------------------------------------------------------------------ where you are

  private range = (): [number, number] => {
    const a = this.data!.verses[Math.min(this.verse, this.from ?? this.verse)]!.verse_id;
    const b = this.data!.verses[Math.max(this.verse, this.from ?? this.verse)]!;
    return [a, b.bridge_end ?? b.verse_id];
  };
  /** The note of yours on just these verses. The newest, when there are several. */
  private ownNote(): Note | undefined {
    const [a, b] = this.range();
    return this.notes.find((n) => n.source.kind === 'user' && n.anchors.some((x) => x.start === a && x.end === b));
  }
  private chosen(): number[] {
    const [a, b] = this.range();
    return this.data!.verses.filter((v) => v.verse_id >= a && v.verse_id <= b).map((v) => v.verse_id);
  }

  private async open(to: Place, end?: number): Promise<void> {
    const data = await loadChapter(to.translation, to.book, to.chapter);
    const same = this.data && this.place.book === to.book && this.place.chapter === to.chapter;
    this.data = data;
    this.place = { ...to };
    const find = (n: number) => Math.max(0, data.verses.findLastIndex((v) => v.verse <= n));
    this.verse = find(to.verse);
    this.from = end !== undefined && end > to.verse ? find(end) : null;
    if (this.from !== null) [this.verse, this.from] = [this.from, this.verse];
    this.stop = -1;
    if (!same) this.top = 0;
    this.aligned.clear();
    this.originals.clear();
    await Promise.all([this.study(), this.align(), this.under ? this.loadUnder() : null]);
    if (this.seen) clearTimeout(this.seen);
    this.seen = setTimeout(() => void this.read(to), SETTLE_MS);
    void this.keep();
    this.s.draw();
  }
  private async read({ book, chapter, translation }: Place): Promise<void> {
    if (await historyPaused()) return;
    await recordRead(book, chapter, translation);
    this.hooks.changed?.();
  }
  private async keep(): Promise<void> {
    if (await keepPlace({ ...this.place, verse: this.data?.verses[this.verse]?.verse ?? 1 })) this.hooks.soon?.();
  }
  /** It's only offered: the page stays where you have it. */
  private async elsewhere(): Promise<void> {
    const it = await placeElsewhere();
    const verse = this.data?.verses[this.verse]?.verse ?? 1;
    if (!it || (it.book === this.place.book && it.chapter === this.place.chapter && Math.abs(it.verse - verse) < 4)) return;
    this.there = it;
    this.s.draw();
  }

  private async study(): Promise<void> {
    const { book, chapter } = this.place;
    const [lo, hi] = [makeVerseId(book, chapter, 0), makeVerseId(book, chapter, 999)];
    [this.marks, this.notes, this.legend, this.asked, this.spoken] = await Promise.all([highlightsInRange(lo, hi), notesInRange(lo, hi), colorLegend(), openQuestionsForRange(lo, hi), spokenSeconds()]);
    this.s.draw();
  }

  private turn(by: number, atEnd = false): Promise<void> | void {
    const to = CHAPTERS[chapterIndex(this.place.book, this.place.chapter) + by];
    // turning the page is an answer
    this.there = null;
    if (to) return this.open({ ...this.place, ...to, verse: atEnd ? 999 : 1 });
  }
  private move(by: number): Promise<void> | void {
    const next = this.verse + by;
    if (next < 0) return this.turn(-1, true);
    if (next >= this.data!.verses.length) return this.turn(1);
    this.verse = next;
    this.stop = -1;
    return this.align();
  }
  private async jump(start: number, end = start): Promise<void> {
    this.back.push({ ...this.place, verse: this.data!.verses[this.verse]!.verse });
    await this.open({ ...this.place, book: Math.floor(start / 1e6), chapter: Math.floor(start / 1000) % 1000, verse: start % 1000 }, Math.floor(end / 1000) === Math.floor(start / 1000) ? end % 1000 : undefined);
  }

  // ------------------------------------------------------------------ words

  /** Which English word stands for which Greek or Hebrew one, for the verse you're on. The tables are made for the BSB. */
  private async align(): Promise<void> {
    const v = this.data!.verses[this.verse]!;
    if (this.place.translation !== 'BSB' || !isInstalled('originals') || this.aligned.has(v.verse_id)) return;
    this.aligned.set(v.verse_id, await verseAlignment(v.verse_id).catch(() => null));
    this.s.draw();
  }
  private stopsHere(): Stop[] {
    const v = this.data!.verses[this.verse]!;
    return stops(v.text, this.aligned.get(v.verse_id)?.words.map((w) => w.eng) ?? null);
  }
  private word(): AlignedWord | null {
    const at = this.stopsHere()[this.stop];
    return at?.word == null ? null : (this.aligned.get(this.data!.verses[this.verse]!.verse_id)?.words[at.word] ?? null);
  }
  private async step(by: 1 | -1): Promise<void> {
    let next = this.stop + by;
    // past the end is the next verse, and the next chapter after that
    while (next < 0 || next >= this.stopsHere().length) {
      const was = [this.place.book, this.place.chapter, this.verse].join();
      await this.move(by);
      if ([this.place.book, this.place.chapter, this.verse].join() === was) return;
      await this.align();
      next = by > 0 ? 0 : this.stopsHere().length - 1;
      if (next >= 0) break;
    }
    this.stop = next;
    this.from = null;
    const w = this.word();
    if (w?.strongs) void this.learn(w);
    this.s.draw();
  }
  private async learn(w: AlignedWord): Promise<void> {
    if (this.info.has(w.strongs)) return;
    this.info.set(w.strongs, null);
    const [lex, all, says] = await Promise.all([lexiconEntries(w.strongs), distribution(w.strongs), bsbRenderings(w.strongs, 4)]);
    this.info.set(w.strongs, {
      // the old dictionary's line can run two words together: "Yahweh; be boastful; God"
      gloss: w.gloss || (lex.find((e) => e.short_gloss)?.short_gloss ?? ''),
      total: all.total,
      says: says.map((r) => `${r.rendering} ${r.count}`).join(', '),
    });
    this.s.draw();
  }
  private async loadUnder(): Promise<void> {
    if (!this.originals.size) this.originals = await chapterWords(this.place.book, this.place.chapter);
  }

  // ------------------------------------------------------------------ what's beside the text

  private async show(title: string, detail: string, spans: Array<{ start: number; end: number }>, total = spans.length): Promise<void> {
    if (!spans.length) return this.say('Nothing found.');
    const items = await Promise.all(spans.map(async ({ start, end }) => ({ start, end, text: await quote(this.place.translation, start, Math.min(end, start + 4)) })));
    this.places = new Places(title, detail, items, total);
    this.inPlaces = true;
    this.s.draw();
  }
  private async links(): Promise<void> {
    if (!isInstalled('xref')) return this.want('xref');
    const refs = await crossRefs(this.chosen());
    await this.show(`Links from ${passageName(...this.range())}`, count(refs.length, 'passage'), refs.slice(0, 60), refs.length);
  }
  private async everywhere(): Promise<void> {
    const w = this.word();
    if (!w?.strongs) return;
    const ids = await occurrences(w.strongs, { limit: 400 });
    const n = this.info.get(w.strongs)?.total ?? ids.length;
    await this.show(w.lemma, `${count(n, 'time')} ${this.testament()}, in ${count(ids.length, 'verse')}`, ids.map((id) => ({ start: id, end: id })));
  }
  private testament = () => (this.data!.book.testament === 'NT' ? 'in the NT' : 'in the OT');
  private tongue = () => (this.data!.book.testament === 'NT' ? 'Greek' : 'Hebrew');

  private say(text: string, bad = false): void {
    this.said = { text, bad };
    if (this.saidAt) clearTimeout(this.saidAt);
    this.saidAt = setTimeout(() => {
      this.said = null;
      this.s.draw();
    }, 5000);
    this.s.draw();
  }
  /** Something an agent or another device just did. */
  news(text: string): void {
    this.say(text);
  }

  private want(id: PackId): void {
    this.prompt = { kind: 'pack', id };
    this.s.draw();
  }
  private async get(id: PackId): Promise<void> {
    this.getting = { id, done: 0 };
    this.s.draw();
    try {
      await fetchPack(id, PACKS_FOLDER, PACKS_URL, (done) => {
        this.getting = { id, done };
        this.s.draw();
      });
      this.getting = null;
      if (id === 'originals') {
        this.side = 'word';
        await this.align();
      }
      this.say(`${PACKS[id].title}: ready.`);
    } catch (e) {
      this.getting = null;
      this.say(trouble(e), true);
    }
  }

  // ------------------------------------------------------------------ keys

  async key(k: Key, s: Screen): Promise<void> {
    const was = this.verse;
    await this.pressed(k, s);
    // however you got there, this is where you are now
    if (this.verse !== was) void this.keep();
  }
  private async pressed(k: Key, s: Screen): Promise<void> {
    if (k.name === 'ctrl+z') return suspend(s);
    if (k.name === 'ctrl+l') {
      s.canvas.forget();
      return s.draw();
    }
    if (!this.data) return k.name === 'ctrl+c' || k.name === 'q' ? this.quit() : undefined;
    if (this.prompt) return this.answer(k, this.prompt);
    if (k.name === 'ctrl+c' || k.name === 'q') return this.quit();
    if (this.places && this.inPlaces && (await this.inList(k))) return s.draw();
    const page = Math.max(1, Math.floor((s.canvas.height - 6) / 2));
    switch (k.name) {
      case 'tab':
        return this.step(1);
      case 'shift+tab':
        return this.step(-1);
      case 'down':
      case 'j':
        this.from = null;
        await this.move(1);
        break;
      case 'up':
      case 'k':
        this.from = null;
        await this.move(-1);
        break;
      case 'shift+down':
      case 'J':
        this.from ??= this.verse;
        this.verse = Math.min(this.data.verses.length - 1, this.verse + 1);
        this.stop = -1;
        break;
      case 'shift+up':
      case 'K':
        this.from ??= this.verse;
        this.verse = Math.max(0, this.verse - 1);
        this.stop = -1;
        break;
      case 'right':
      case 'l':
        await this.turn(1);
        break;
      case 'left':
        await this.turn(-1);
        break;
      case 'space':
      case 'pagedown':
      case 'ctrl+d':
        await this.leap(page);
        break;
      case 'pageup':
      case 'b':
      case 'ctrl+u':
        await this.leap(-page);
        break;
      case 'home':
        this.verse = 0;
        await this.align();
        break;
      case 'end':
      case 'G':
        this.verse = this.data.verses.length - 1;
        await this.align();
        break;
      case 'enter':
        if (this.word()) await this.everywhere();
        break;
      case 'g':
        if (!isInstalled('originals')) return this.want('originals');
        this.side = this.side ? null : 'word';
        break;
      case 'i':
        if (!isInstalled('originals')) return this.want('originals');
        this.under = !this.under;
        if (this.under) await this.loadUnder();
        break;
      case 'd': {
        const { plan } = this.hooks;
        if (!plan) return;
        this.hooks.plan = undefined;
        this.say(await plan.done());
        this.hooks.changed?.();
        break;
      }
      case 'p': {
        const next = this.goesOn();
        if (!next) return;
        this.places = null;
        return this.jump(next.start);
      }
      case 'r': {
        const to = this.there;
        if (!to) return;
        this.there = null;
        this.places = null;
        return this.jump(makeVerseId(to.book, to.chapter, to.verse));
      }
      case 'a': {
        const player = findPlayer();
        if (!player) return this.say('There’s nothing here that plays a recording. With mpv, ffmpeg or mpg123 there will be.', true);
        // each voice reads one translation, and the words on its page are the ones it says
        const voice = VOICES.find((v) => v.translation === this.place.translation) ?? VOICES[0]!;
        if (!isInstalled(voice.translation)) return this.want(voice.translation);
        return s.open(new Listen({ book: this.place.book, chapter: this.place.chapter, voice: voice.id, verse: this.data.verses[this.verse]!.verse }, new Speaker(player), { changed: this.hooks.changed }));
      }
      case 'x':
        return this.links();
      case 'h':
        this.prompt = { kind: 'color', colors: new Colors(this.legend) };
        break;
      case 't':
        this.prompt = { kind: 'version' };
        break;
      case 'n':
      case 'N': {
        const mine = k.name === 'n' ? this.ownNote() : undefined;
        this.prompt = { kind: 'note', field: new Field(mine?.body_md ?? '', true), note: mine };
        break;
      }
      case '?':
        this.prompt = { kind: 'ask', field: new Field('', true) };
        break;
      case '/':
        this.prompt = { kind: 'find', field: new Field() };
        break;
      case 'o':
      case ':':
        this.prompt = { kind: 'go', field: new Field() };
        break;
      case 'backspace': {
        const was = this.back.pop();
        if (was) await this.open({ ...was, translation: this.place.translation });
        break;
      }
      case 'esc':
        if (this.places) this.places = null;
        else if (this.stop >= 0) this.stop = -1;
        else if (this.from !== null) this.from = null;
        else return this.quit();
        break;
      default:
        return;
    }
    s.draw();
  }
  private quit = () => this.s.close();

  /** The next of today's readings, from this one. */
  private goesOn(): { label: string; start: number } | null {
    return this.hooks.plan?.next?.(this.place.book, this.place.chapter) ?? null;
  }

  private async leap(rows: number): Promise<void> {
    // the verse a page away, by lines rather than by count
    const at = this.lines.findIndex((l) => 'verse' in l && l.verse === this.verse);
    const to = Math.max(0, Math.min(this.lines.length - 1, at + rows));
    let i = to;
    while (i > 0 && i < this.lines.length - 1 && !('verse' in this.lines[i]!)) i += Math.sign(rows);
    const line = this.lines[i];
    const verse = line && 'verse' in line ? line.verse : this.verse;
    if (verse === this.verse) await this.turn(Math.sign(rows), rows < 0);
    else {
      this.verse = verse;
      this.from = null;
      this.stop = -1;
      await this.align();
    }
  }

  /** Keys for the list at the side. False when it isn't one of its own. */
  private async inList(k: Key): Promise<boolean> {
    const list = this.places!;
    switch (k.name) {
      case 'down':
      case 'j':
        list.move(1);
        return true;
      case 'up':
      case 'k':
        list.move(-1);
        return true;
      case 'pagedown':
      case 'space':
        list.move(5);
        return true;
      case 'pageup':
        list.move(-5);
        return true;
      case 'enter':
        if (list.current) await this.jump(list.current.start, list.current.end);
        return true;
      case 'tab':
        this.inPlaces = false;
        return true;
      case 'esc':
        this.places = null;
        return true;
    }
    return false;
  }

  private async answer(k: Key, p: Prompt): Promise<void> {
    const { s } = this;
    if (k.name === 'esc' || k.name === 'ctrl+c') {
      this.prompt = null;
      return s.draw();
    }
    if (p.kind === 'color') {
      const what = p.colors.key(k);
      if (!what) return s.draw();
      this.prompt = null;
      await setHighlight(this.chosen(), 'make' in what ? await addKind(what.make) : what.key);
      this.from = null;
      this.hooks.changed?.();
      return s.draw();
    }
    if (p.kind === 'version') {
      const t = TRANSLATIONS[Number(k.name) - 1];
      if (!t) return;
      this.prompt = null;
      if (!isInstalled(t)) return this.want(t);
      return this.open({ ...this.place, translation: t, verse: this.data!.verses[this.verse]!.verse });
    }
    if (p.kind === 'pack') {
      if (k.name !== 'enter') return;
      this.prompt = null;
      return this.get(p.id);
    }
    const typed = p.field.value.trim();
    if (k.name === 'ctrl+s' && p.kind === 'ask' && typed) {
      const [start, end] = this.range();
      await createQuestion({ text: typed, anchors: [{ start, end }] });
      this.prompt = null;
      this.hooks.changed?.();
      return this.say('Kept with your questions.');
    }
    if (k.name !== 'enter') {
      if (p.field.key(k)) p.problem = undefined;
      return s.draw();
    }
    switch (p.kind) {
      case 'go': {
        const to = asReference(typed);
        if (!to || to.wrong) {
          p.problem = to?.wrong ?? (typed ? `No place called “${typed}”.` : 'A book, a chapter or a verse, like John 3:16.');
          return s.draw();
        }
        this.prompt = null;
        this.places = null;
        return this.jump(makeVerseId(to.book, to.chapter, to.verse ?? 1));
      }
      case 'find': {
        if (!typed) return;
        const r = await search(this.place.translation, typed, { limit: 200 });
        if (!r.total) {
          // not word for word, so by what it means
          const near = isInstalled('search') ? await find(this.place.translation, typed) : [];
          if (near.length) {
            this.prompt = null;
            return this.show(typed, 'Closest matches', near.map((m) => ({ start: m.verse_id, end: m.verse_id })), near.length);
          }
          p.problem = `“${typed}” isn’t in the ${this.place.translation}${isInstalled('search') ? '.' : ' word for word. To search by what you remember: bible packs get search'}`;
          return s.draw();
        }
        this.prompt = null;
        const detail = r.phrase && r.phrase < r.total ? `${count(r.total, 'verse')}, ${r.phrase.toLocaleString('en-US')} with the words together` : count(r.total, 'verse');
        return this.show(typed, detail, r.hits.map((h) => ({ start: h.verse_id, end: h.verse_id })), r.total);
      }
      case 'note': {
        const [start, end] = this.range();
        this.prompt = null;
        if (!typed) return s.draw();
        const from = p.note;
        const { other } = await keepNote({ id: from?.id, title: from?.title ?? null, body_md: typed, type: from?.type ?? 'journal', anchors: from?.anchors ?? [{ start, end }], agent_visible: from?.agent_visible ?? (await notesStartVisible()), from: from && { ...from, folder: from.folder?.id ?? null } });
        this.hooks.changed?.();
        return this.say(other ? `Saved. It had been changed somewhere else, so that’s kept too, as “${other}”.` : 'Note saved.');
      }
      case 'ask': {
        if (!typed) return;
        const [start, end] = this.range();
        this.prompt = null;
        if (!this.hooks.ask) return s.draw();
        return s.open(this.hooks.ask(typed, { start, end, translation: this.place.translation, text: await quote(this.place.translation, start, end) }));
      }
    }
  }

  // ------------------------------------------------------------------ drawing

  render(s: Screen): void {
    const { canvas: c, page: p } = s;
    const base: Style = { bg: p.bg, fg: p.ink };
    c.clear(base);
    if (!this.data) return;
    const { book, chapter, translation } = this.place;
    const on = this.from !== null || this.verse > 0 ? passageName(...this.range()) : '';
    bar(c, p, chapterName(book, chapter), [translation, on === chapterName(book, chapter) ? '' : on, this.hooks.plan?.name ?? ''], this.side && translation === 'BSB' ? `${this.tongue()} on` : '');

    const bottom = c.height - 2 - this.asks();
    const beside = c.width >= 76;
    const panel = (this.side && translation === 'BSB') || this.places;
    const sideRoom = Math.max(26, Math.min(this.places ? 46 : 32, Math.floor(c.width * 0.34)));
    const drawer = panel && !beside ? (this.places ? Math.min(14, Math.floor(bottom / 2)) : 6) : 0;
    const textRoom = Math.min(WIDEST, c.width - 4 - (panel && beside ? sideRoom + 3 : 0));
    // text and panel sit together in the middle of a very wide window
    const left = Math.max(2, Math.floor((c.width - textRoom - (panel && beside ? sideRoom + 5 : 0)) / 2));
    this.text(c, left, 2, textRoom, bottom - drawer - (drawer ? 1 : 0));

    if (panel && beside) {
      const x = left + textRoom + 2;
      for (let y = 1; y < bottom; y++) c.put(x, y, '│', { bg: p.bg, fg: p.line });
      this.beside(x + 2, 2, sideRoom, bottom);
    } else if (panel) {
      c.fill(0, bottom - drawer - 1, c.width, 1, { bg: p.bg, fg: p.line }, '─');
      this.beside(2, bottom - drawer, c.width - 4, bottom, true);
    }
    this.foot();
  }

  private text(c: Screen['canvas'], x: number, y: number, room: number, bottom: number): void {
    const { page: p } = this.s;
    this.lines = pageLines(this.data!, room, this.under ? this.originals : undefined);
    const height = bottom - y;
    const at = this.lines.findIndex((l) => l.kind === 'verse' && l.verse === this.verse);
    const last = this.lines.findLastIndex((l) => 'verse' in l && l.verse === this.verse);
    // a verse taller than the page is followed by the line the word is on
    const stop = this.stop >= 0 ? this.stopsHere()[this.stop] : undefined;
    const line = stop ? this.lines.findIndex((l) => l.kind === 'verse' && l.verse === this.verse && l.end > stop.start) : at;
    this.top = follow(this.top, height, this.lines.length, last - at < height ? at : line, last - at < height ? last : line);
    const [lo, hi] = [Math.min(this.verse, this.from ?? this.verse), Math.max(this.verse, this.from ?? this.verse)];

    this.lines.slice(this.top, this.top + height).forEach((l, i) => {
      const row = y + i;
      if (l.kind === 'gap') return;
      if (l.kind === 'head') return void c.put(x, row, l.text, { bg: p.bg, fg: p.soft, bold: true }, room);
      const v = this.data!.verses[l.verse]!;
      if (l.kind === 'original') return void c.put(x + MARGIN, row, l.text, { bg: p.bg, fg: p.ref }, room - MARGIN);
      const here = l.verse >= lo && l.verse <= hi;
      if (l.first) {
        c.put(x, row, String(v.verse).padStart(3), { bg: p.bg, fg: here ? p.ref : p.soft, bold: here });
        if (this.notes.some((n) => n.anchors.some((a) => a.start <= v.verse_id && a.end >= v.verse_id))) c.put(x + 3, row, '·', { bg: p.bg, fg: p.ref, bold: true });
      }
      if (here) c.put(x - 1, row, '▎', { bg: p.bg, fg: p.ref });
      const mark = this.marks.findLast((m) => m.verse_start <= v.verse_id && m.verse_end >= v.verse_id);
      const color = (here && this.prompt?.kind === 'color' && this.prompt.colors.trying) || (mark && kindOf(this.legend, mark.color_key));
      const bg = color ? behind(p, color) : p.bg;
      const style: Style = { bg, fg: p.ink, underline: this.from !== null && here };
      c.put(x + MARGIN, row, v.text.slice(l.start, l.end), style, room - MARGIN);
      if (stop && l.verse === this.verse && stop.start < l.end && stop.end > l.start) {
        const from = Math.max(stop.start, l.start);
        c.put(x + MARGIN + (from - l.start), row, v.text.slice(from, Math.min(stop.end, l.end)), { bg: p.held.bg, fg: p.held.ink, swap: false, bold: true });
      }
    });
  }

  private beside(x: number, y: number, room: number, bottom: number, tight = false): void {
    const { canvas: c, page: p } = this.s;
    const base = { bg: p.bg, fg: p.ink };
    const soft = { fg: p.soft };
    if (this.places) return this.places.draw(c, p, x, y, room, bottom);
    const w = this.word();
    const pieces: Piece[] = [];
    if (w) {
      const i = this.info.get(w.strongs);
      pieces.push(
        { text: w.surface || '(not written)', style: { fg: p.ref, bold: true } },
        { text: `${w.lemma}, ${w.strongs}`, above: 1 },
        { text: w.translit, style: soft },
        { text: i?.gloss ?? w.gloss, style: soft, above: 1 },
        { text: w.parsing, style: soft, above: 1 },
        { text: i ? `${count(i.total, 'time')} ${this.testament()}` : '', above: 1 },
        { text: i?.says ? `BSB: ${i.says}` : '', style: soft },
      );
    } else if (this.stop >= 0) pieces.push({ text: 'The BSB adds this word to make the English read well.', style: soft });
    else {
      const mine = this.notes.filter((n) => n.anchors.some((a) => a.start <= this.range()[1] && a.end >= this.range()[0]));
      const mark = this.marks.findLast((m) => m.verse_start <= this.range()[1] && m.verse_end >= this.range()[0]);
      const kind = mark && kindOf(this.legend, mark.color_key);
      if (kind) pieces.push({ text: kind.label, style: { fg: inkOf(kind), bold: true } });
      for (const n of mine) pieces.push({ text: n.title ?? '', style: { bold: true }, above: 1 }, { text: plain(n.body_md), above: n.title ? 0 : 1 }, { text: this.spoken.has(n.id) ? `(${recording(this.spoken.get(n.id))})` : '', style: soft }, { text: [madeBy(n.source) ? `Saved by ${madeBy(n.source)}` : '', n.folder ? `in ${n.folder.name}` : ''].filter(Boolean).join(', '), style: soft });
      if (!pieces.length) pieces.push({ text: `Press Tab to step through the ${this.tongue()}, a word at a time.`, style: soft });
      if (this.asked) pieces.push({ text: `${count(this.asked, 'question')} open on this chapter`, style: soft, above: 1 });
    }
    column(c, x, y, room, bottom, base, tight ? pieces.map((q) => ({ ...q, above: 0 })) : pieces);
  }

  /** How many extra lines the thing being asked needs. */
  private asks(): number {
    const p = this.prompt;
    if (!p || !('field' in p)) return 0;
    const room = Math.min(this.s.canvas.width - 6, 100);
    return p.field.height(room, p.field.many ? 6 : 1) + 1;
  }

  private foot(): void {
    const { canvas: c, page: p } = this.s;
    const q = this.prompt;
    const y = c.height - 1;
    const line = (text: string, style: Style = {}) => {
      keys(c, p, []);
      c.put(2, y, text, { bg: p.bg, fg: p.ink, ...style });
    };
    if (q && 'field' in q) {
      const room = Math.min(c.width - 6, 100);
      const h = this.asks();
      const top = y - h;
      c.fill(0, top - 1, c.width, h + 2, { bg: p.raised });
      const about = passageName(...this.range());
      const title = { go: 'Go to', find: `Search the ${this.place.translation}`, ask: `Ask about ${about}`, note: q.note ? `Your note on ${about}` : `${this.ownNote() ? 'Another' : 'A'} note on ${about}` }[q.kind];
      const hint = { go: 'John 15, Psalm 23, Romans 8:28', find: 'a word or a phrase', ask: 'What does “overcome” mean here?', note: 'What do you want to remember?' }[q.kind];
      c.put(2, top - 1, fit(title, c.width - 3), { bg: p.raised, fg: p.ref, bold: true });
      q.field.draw(c, 2, top, room, h - 1, { bg: p.raised, fg: p.ink }, { text: fit(hint, room), style: { bg: p.raised, fg: p.soft } });
      const at = c.cursor;
      if (q.problem) c.put(2, y, q.problem, { bg: p.raised, fg: p.bad });
      else {
        const list: Array<[string, string]> = { go: [['enter', 'go']], find: [['enter', 'search']], ask: [...(this.hooks.ask ? [['enter', 'ask'] as [string, string]] : []), ['ctrl+s', 'keep it for later']], note: [['enter', 'save'], ['alt+enter', 'new line']] }[q.kind] as Array<[string, string]>;
        keyRow(c, p, [...list, ['esc', 'never mind']], p.raised);
      }
      c.cursor = at;
      return;
    }
    if (q?.kind === 'color') {
      keys(c, p, []);
      return q.colors.draw(c, p, 2, y);
    }
    if (q?.kind === 'version')
      return keys(c, p, [...TRANSLATIONS.map((t, i): [string, string] => [String(i + 1), `${t}${isInstalled(t) ? '' : ` (${PACKS[t].sizeMB} MB)`}`]), ['esc', 'never mind']]);
    if (q?.kind === 'pack') return keys(c, p, [['enter', `get ${PACKS[q.id].title} (${PACKS[q.id].sizeMB} MB), once`], ['esc', 'not now']]);
    if (this.getting) return line(`Getting ${PACKS[this.getting.id].title}, ${Math.round(this.getting.done * 100)}%`);
    if (this.said) return line(this.said.text, this.said.bad ? { fg: p.bad } : {});
    if (this.places && this.inPlaces) return keys(c, p, [['↑↓', 'choose'], ['enter', 'open'], ['tab', 'back to the text'], ['esc', 'close']]);
    const next = this.goesOn();
    keys(c, p, [
      ...(this.there ? [['r', `pick up at ${passageName(makeVerseId(this.there.book, this.there.chapter, this.there.verse))}`] as [string, string]] : []),
      ...(next ? [['p', `on to ${next.label}`] as [string, string]] : []),
      ...(this.hooks.plan ? [['d', 'done for today'] as [string, string]] : []),
      ['tab', 'next word'],
      ['g', this.tongue()],
      ['h', 'highlight'],
      ['?', 'ask'],
      ...(this.word() ? [['enter', 'everywhere it is'] as [string, string]] : []),
      ['n', 'note'],
      ['a', 'listen'],
      ...(this.ownNote() ? [['N', 'another note'] as [string, string]] : []),
      ['x', 'links'],
      ['/', 'search'],
      ['o', 'go to'],
      ['t', 'version'],
      ['←→', 'chapter'],
      ['i', `${this.tongue()} under the text`],
      ['q', 'close'],
    ]);
  }
}
