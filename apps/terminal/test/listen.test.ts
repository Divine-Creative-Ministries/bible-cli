/** Listening, with a speaker that only says what it was asked to play. */
import { existsSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const bytes = (list: number[]) => new Uint8Array(list);
/** One piece of an MP3, 128 kilobits and 44.1 kHz: 417 bytes, and 418 with the padding on. */
function piece(says = '', padded = false): number[] {
  const p = new Array<number>(padded ? 418 : 417).fill(0);
  p.splice(0, 4, 0xff, 0xfb, padded ? 0x92 : 0x90, 0xc0);
  [...says].forEach((ch, i) => (p[21 + i] = ch.charCodeAt(0)));
  return p;
}
const EACH = 1152 / 44100;
const NAMES = [0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 1, 2, ...new Array<number>(130).fill(0xff)];
const LONG = 390;
const SOUND = bytes(Array.from({ length: Math.round(LONG / EACH) }, () => piece()).flat());
/** for a test that wants to wait for one */
const coming: Array<Promise<Uint8Array>> = [];

vi.mock('../src/sound/speaker.ts', async (real) => ({ ...(await real<typeof import('../src/sound/speaker.ts')>()), recording: async () => coming.shift() ?? SOUND }));
const { from, measure } = await import('../src/sound/mp3.ts');
const { Listen } = await import('../src/screen/listen.ts');
const { Canvas } = await import('../src/screen/canvas.ts');
const { PAGES } = await import('../src/look/color.ts');
const { setHost } = await import('@bible-cli/study');
const { nodeHost } = await import('@bible-cli/study/node');
const { keepHeard, lastHeard } = await import('@bible-cli/study');
const { wordTimes } = await import('../src/home.ts');

import type { Speaker } from '../src/sound/speaker.ts';
import type { Moment } from '../src/screen/listen.ts';
import type { Screen } from '../src/screen/app.ts';

describe('starting a recording in the middle', () => {
  const sound = bytes([...NAMES, ...piece('Info'), ...piece(), ...piece('', true), ...piece(), ...piece()]);
  it('knows how long it is, without the names in front and the piece that only counts the others', () => {
    expect(measure(sound).seconds).toBeCloseTo(4 * EACH, 6);
  });
  it('cuts where a piece begins', () => {
    const rest = from(sound, 1.5 * EACH);
    // two and a half are asked for, and they come whole
    expect(rest).toHaveLength(2 * 417);
    expect([rest[0], rest[1]]).toEqual([0xff, 0xfb]);
    expect(from(sound, 0)).toBe(sound);
    expect(from(sound, 999)).toHaveLength(0);
  });
  it('finds its way past what isn’t sound, and stops at an end that’s cut off', () => {
    expect(measure(bytes([...piece(), 1, 2, 3, 0xff, 4, ...piece(), 0xff, 0xfb])).seconds).toBeCloseTo(2 * EACH, 6);
    expect(measure(bytes([])).seconds).toBe(0);
  });
});

function set(to: Moment) {
  const played: number[] = [];
  const speaker = {
    now: null as null | { at: number; since: number; over: () => void; failed: () => void },
    get on() {
      return !!this.now;
    },
    get time(): number | null {
      return this.now && this.now.at + (Date.now() - this.now.since) / 1000;
    },
    play(_: Uint8Array, at: number, over: () => void, failed: () => void) {
      played.push(at);
      this.now = { at, since: Date.now(), over, failed };
    },
    stop() {
      this.now = null;
    },
    end: vi.fn(),
  };
  const canvas = new Canvas();
  canvas.resize(80, 24);
  const changed = vi.fn();
  const view = new Listen(to, speaker as unknown as Speaker, { changed });
  let closed = false;
  const s: Screen = { canvas, page: PAGES.dark, draw: () => view.render(s), open: () => undefined, close: () => (view.ended(), void (closed = true)), lend: async (work) => work() };
  return {
    s, view, speaker, played, changed,
    closed: () => closed,
    page: () => (view.render(s), canvas.text().join('\n')),
    press: async (...ks: string[]) => { for (const k of ks) await view.key({ name: k }, s); },
  };
}
const JOHN5: Moment = { book: 43, chapter: 5, voice: 'hays' };

describe('listening', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'], now: Date.now() });
    setHost(nodeHost(':memory:'));
  });
  afterEach(() => void vi.useRealTimers());

  it('goes on from the moment you stopped, and writes down where you stop', async () => {
    const t = set({ ...JOHN5, time: 100 });
    await t.view.start(t.s);
    expect(t.played).toEqual([100]);
    expect(t.page()).toContain('1:40 of 6:30');
    vi.advanceTimersByTime(20_000);
    expect(t.page()).toContain('2:00 of 6:30');
    await t.press('space');
    expect(t.page()).toContain('space play');
    await t.view.saved;
    const at = (await lastHeard())!;
    expect(at).toMatchObject({ book: 43, chapter: 5, voice: 'hays', translation: 'BSB' });
    expect(at.time).toBeCloseTo(120, 1);
    expect(t.changed).toHaveBeenCalled();
    // and on from there, not from where it began
    await t.press('space');
    expect(t.played.at(-1)).toBeCloseTo(120, 1);
    await t.press('q');
    expect([t.closed(), t.speaker.on]).toEqual([true, false]);
  });
  it('starts at a verse, and goes from one to the next', async () => {
    const t = set({ ...JOHN5, verse: 9 });
    await t.view.start(t.s);
    const nine = t.played[0]!;
    expect(nine).toBeGreaterThan(10);
    await t.press('down');
    expect(t.played.at(-1)).toBeGreaterThan(nine);
    // back to the start of the one before, as nothing of this one was heard
    await t.press('up');
    expect(t.played.at(-1)).toBe(nine);
    // further in, it's the start of the same one first
    vi.advanceTimersByTime(3000);
    await t.press('up');
    expect(t.played.at(-1)).toBe(nine);
    t.s.close();
  });
  it('begins where you stopped, whatever you press while it’s on its way', async () => {
    let come = (_: Uint8Array) => undefined as void;
    coming.push(new Promise((r) => (come = r)));
    const t = set({ ...JOHN5, time: 100 });
    const started = t.view.start(t.s);
    await vi.waitFor(() => expect(t.page()).toContain('Getting the recording'));
    await t.press('down', 'up', 'space');
    come(SOUND);
    await started;
    expect(t.played).toEqual([100]);
    t.s.close();
  });
  it('goes on to the next chapter by itself, and to another with the arrows', async () => {
    const t = set({ ...JOHN5, time: 385 });
    await t.view.start(t.s);
    t.speaker.now!.over();
    await vi.waitFor(() => expect(t.played).toHaveLength(2));
    expect(t.page()).toContain('John 6');
    expect(t.played[1]).toBe(0);
    await t.press('left', 'left');
    expect(t.page()).toContain('John 4');
    t.s.close();
    await t.view.saved;
    expect(await lastHeard()).toMatchObject({ chapter: 4 });
  });
  it('says so when it can’t be played, and doesn’t try over and over', async () => {
    const t = set(JOHN5);
    await t.view.start(t.s);
    t.speaker.now!.failed();
    t.speaker.stop();
    expect(t.page()).toContain('This computer couldn’t play it.');
    vi.advanceTimersByTime(5000);
    expect(t.played).toHaveLength(1);
    t.s.close();
  });
  it('shows every word in a narrow window, and goes on with the same one when its size changes', async () => {
    const t = set({ book: 43, chapter: 1, voice: 'hays', verse: 5 });
    const words = (s: string) => s.replace(/[^A-Za-z]+/g, ' ').trim();
    await t.view.start(t.s);
    for (const [w, h] of [[33, 600], [20, 900], [88, 400], [24, 800]] as const) {
      t.s.canvas.resize(w, h);
      const page = words(t.page());
      // verse 7 has the longest lines, and verse 42 has names
      expect(page, `${w} wide`).toContain('He came as a witness to testify about the Light so that through him everyone might believe');
      expect(page, `${w} wide`).toContain('You will be called Cephas');
    }
    expect(t.played).toHaveLength(1);
    t.s.canvas.resize(33, 10);
    expect(words(t.page())).toContain('The Light shines in the darkness and the darkness');
    t.s.close();
  });
  it('has the words’ times with it', () => {
    for (const voice of ['hays', 'david'] as const) expect(wordTimes(voice).length).toBeGreaterThan(500_000);
    expect(existsSync(new URL('../times', import.meta.url)) || existsSync(new URL('../../mobile/watch/App/Times', import.meta.url))).toBe(true);
  });
  it('doesn’t tell the others what they said themselves', async () => {
    await keepHeard({ book: 43, chapter: 5, voice: 'hays', verse: 1, translation: 'BSB', time: 0 });
    const t = set({ ...JOHN5, time: 0 });
    await t.view.start(t.s);
    await t.view.saved;
    expect(t.changed).not.toHaveBeenCalled();
    t.s.close();
  });
});
