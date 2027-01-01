/** Where you stopped listening: what the browser and the desktop app write down, in which order, and what they hold out. */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** The study behind the window: the moment it has, and everything it was told. */
const study = {
  heard: null as null | { book: number; chapter: number; verse: number; time: number; voice: string; shut: boolean; elsewhere: boolean; at: number },
  told: [] as string[],
  /** how long the chapter's words take to come */
  slow: null as null | Promise<void>,
  fails: false,
  last: null as null | { book: number; chapter: number; verse: number; translation: string; at: number },
  /** what another device has read since */
  elsewhere: false,
};
const answers: Record<string, (...args: any[]) => unknown> = {
  chapter: async () => {
    await study.slow;
    if (study.fails) throw new Error('offline');
    return { verses: Array.from({ length: 5 }, (_, i) => ({ verse: i + 1, text: `Word${i + 1}.`, para: false, heading: null })) };
  },
  keepHeard: (h) => {
    study.told.push(`${h.chapter} at ${h.time}`);
    study.heard = { ...h, shut: false, elsewhere: false, at: Date.now() };
  },
  shutHeard: () => {
    study.told.push('put away');
    if (study.heard) study.heard.shut = true;
  },
  lastHeard: () => study.heard && { ...study.heard },
  leaving: () => void study.told.push('sent'),
  setting: () => undefined,
  lastPlace: () => study.last,
  takePlace: () => ((study.elsewhere = false), study.last),
};
const ask = async (name: string, args: unknown[]) => {
  try {
    return { ok: (await answers[name]?.(...args)) ?? null };
  } catch (e) {
    return { no: (e as Error).message, code: null };
  }
};
class Sound {
  static it: Sound;
  hears = new Map<string, () => void>();
  currentTime = 0;
  duration = 400;
  paused = true;
  ended = false;
  src = '';
  constructor() {
    Sound.it = this;
  }
  addEventListener(what: string, f: () => void) {
    this.hears.set(what, f);
  }
  getAttribute() {
    return this.src || null;
  }
  removeAttribute() {
    this.src = '';
  }
  load() {
    this.currentTime = 0;
  }
  async play() {
    this.paused = false;
    this.hears.get('playing')!();
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    // a browser says so a moment later
    queueMicrotask(() => this.hears.get('pause')!());
  }
}
vi.stubGlobal('window', { bible: { ask, news: () => () => undefined }, addEventListener: () => undefined });
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
vi.stubGlobal('Audio', Sound);
vi.stubGlobal('MediaMetadata', class {});

let player: typeof import('~/bible/player');
let state: typeof import('~/bible/state');
let address: typeof import('../src/frame/address.ts');
beforeAll(async () => {
  [player, state, address] = await Promise.all([import('~/bible/player'), import('~/bible/state'), import('../src/frame/address.ts')]);
});
const settle = () => new Promise((r) => setTimeout(r, 5));
const JOHN5 = { book: 43, chapter: 5 };
const shown = () => player.usePlayer.getState();

beforeEach(async () => {
  player.stop();
  await settle();
  Object.assign(study, { heard: null, slow: null, fails: false, last: null, elsewhere: false });
  await player.pickUp();
  study.told.length = 0;
});

describe('stopping', () => {
  it('writes down the moment first, so that chapter goes on from there', async () => {
    player.play(JOHN5);
    await settle();
    Sound.it.currentTime = 55;
    player.stop();
    await settle();
    expect(study.told).toEqual(['5 at 0', '5 at 55', 'put away']);
    expect(shown().at).toBeNull();
    state.openChapter(43, 5);
    player.listen();
    expect(Sound.it.currentTime).toBe(55);
  });
  it('isn’t undone by looking at what’s written down', async () => {
    player.play(JOHN5);
    await settle();
    player.stop();
    // the page with the words closes, and what came meanwhile is looked at
    await player.pickUp();
    expect(shown().at).toBeNull();
    expect(study.heard!.shut).toBe(true);
  });
  it('comes after a moment that was still being worked out', async () => {
    let come = () => undefined as void;
    study.slow = new Promise((r) => (come = r));
    player.play({ book: 1, chapter: 7 });
    await settle();
    player.stop();
    await settle();
    expect(study.told).toEqual([]);
    come();
    await settle();
    expect(study.told.at(-1)).toBe('put away');
    expect(study.heard!.shut).toBe(true);
  });
});

describe('while it’s paused', () => {
  it('another moment is written down once, when you let go of it', async () => {
    player.play(JOHN5);
    await settle();
    player.toggle();
    await settle();
    study.told.length = 0;
    for (const to of [100, 200, 300]) player.seek(to);
    await settle();
    expect(study.told).toEqual([]);
    await vi.waitFor(() => expect(study.told).toEqual(['5 at 300']));
  });
  it('and at once when you leave, before it’s sent', async () => {
    player.play(JOHN5);
    await settle();
    player.toggle();
    await settle();
    study.told.length = 0;
    player.seek(120);
    player.leaving();
    await settle();
    expect(study.told).toEqual(['5 at 120', 'sent']);
  });
});

it('asks for a chapter’s words again after they didn’t come', async () => {
  study.fails = true;
  player.play({ book: 2, chapter: 3 });
  await settle();
  expect(study.heard).toMatchObject({ verse: 1 });
  study.fails = false;
  const asked = vi.spyOn(answers, 'chapter');
  player.keep();
  await settle();
  expect(asked).toHaveBeenCalled();
});

describe('a window that’s opened again', () => {
  const john = { book: 43, chapter: 3, verse: 16, translation: 'BSB', at: 1 };
  const at = () => {
    const { spot, verse, translation } = state.useRoom.getState();
    return [spot.book, spot.chapter, verse, translation];
  };
  beforeEach(() => void vi.resetModules());
  /** every window starts from nothing */
  async function open(path: string) {
    [state, address] = await Promise.all([import('~/bible/state'), import('../src/frame/address.ts')]);
    await address.openFirst(path);
  }

  it('is where you stopped in the chapter its address is of', async () => {
    study.last = john;
    await open('/read/kjv/john/3');
    expect(at()).toEqual([43, 3, 16, 'KJV']);
    expect(state.asOpened()).toBe(true);
  });
  it('on another chapter doesn’t say you’ve gone there, and still offers where you’ve read to', async () => {
    Object.assign(study, { last: { ...john, book: 45, chapter: 8, verse: 12 }, elsewhere: true });
    await open('/read/bsb/john/3');
    expect(at()).toEqual([43, 3, 1, 'BSB']);
    expect(state.asOpened()).toBe(true);
    expect(study.elsewhere).toBe(true);
  });
  it('with no passage in its address opens where you’ve read to', async () => {
    Object.assign(study, { last: { ...john, book: 45, chapter: 8, verse: 12 }, elsewhere: true });
    await open('/');
    expect(at()).toEqual([45, 8, 12, 'BSB']);
    expect(study.elsewhere).toBe(false);
  });
  it('is somewhere you’ve gone once you come back to it', async () => {
    study.last = john;
    await open('/');
    expect(state.asOpened()).toBe(true);
    state.openAt(45008028);
    state.back();
    expect(at().slice(0, 2)).toEqual([43, 3]);
    expect(state.asOpened()).toBe(false);
  });
});
