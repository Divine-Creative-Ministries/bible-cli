import { beforeAll, describe, expect, it, vi } from 'vitest';

// the pages expect a window with the Bible behind it. None of this asks it anything
vi.stubGlobal('window', { bible: { ask: async () => ({ ok: null }), news: () => () => undefined }, addEventListener: () => undefined });
vi.stubGlobal('matchMedia', () => ({ matches: false }));
vi.stubGlobal('innerWidth', 1280);
let address: typeof import('../src/frame/address.ts');
let state: typeof import('../../desktop/overlay/apps/web/src/bible/state.ts');
beforeAll(async () => {
  address = await import('../src/frame/address.ts');
  state = await import('~/bible/state' as string);
});
const now = () => address.addressOf(state.useRoom.getState());

describe('the address of what’s open', () => {
  it.each(['/journal', '/journal/notes', '/journal/prayers', '/journal/research', '/journal/deleted', '/journal/notes/fold_1', '/questions', '/questions/q_12', '/plans', '/plans/p-7', '/report/r_9', '/agents', '/settings', '/browse', '/browse/time', '/browse/people', '/browse/places', '/browse/finds', '/browse/finds/pilate-stone', '/browse/journeys/paul-2', '/browse/journeys/paul-2/5', '/browse/who/David@Rut.4.17', '/browse/who/a27b472', '/browse/called/John', '/browse/articles/David', '/browse/essays/x_1', '/browse/books/45'])('%s goes there and is what it’s called there', (path) => {
    expect(address.openAddress(path)).toBe(true);
    expect(now()).toBe(path);
  });
  it.each(['/read/bsb/john/3', '/read/kjv/psalms/119', '/read/web/1-thessalonians/5', '/read/asv/obadiah/1'])('%s is a chapter in its translation', (path) => {
    expect(address.openAddress(path)).toBe(true);
    expect(now()).toBe(path);
  });
  it('knows a passage in a chapter', () => {
    expect(address.openAddress('/read/bsb/john/3/16-18')).toBe(true);
    const { spot, translation } = state.useRoom.getState();
    expect([spot.book, spot.chapter, translation]).toEqual([43, 3, 'BSB']);
    expect(now()).toBe('/read/bsb/john/3/16-18');
  });
  it('does nothing with what isn’t an address', () => {
    address.openAddress('/journal');
    for (const no of ['/', '/nowhere', '/report', '/report/../../x', '/read/bsb/hezekiah/3', '/browse/nothing', '/browse/who', '/browse/who/%', '/browse/books/67', '/browse/books/x']) expect(address.openAddress(no), no).toBe(false);
    expect(now()).toBe('/journal');
  });
});

/** The browser's list of pages. Going back in it takes a moment, as it does there. */
class Pages {
  list: Array<{ state: unknown; url: string }> = [{ state: null, url: '/read/bsb/john/4' }];
  at = 0;
  /** steps asked for and not taken yet */
  going = 0;
  told: () => void = () => undefined;
  get state() {
    return this.list[this.at]!.state;
  }
  get url() {
    return this.list[this.at]!.url;
  }
  pushState(state: unknown, _: string, url: string) {
    this.list = [...this.list.slice(0, this.at + 1), { state, url }];
    this.at++;
  }
  replaceState(state: unknown, _: string, url: string) {
    this.list[this.at] = { state, url };
  }
  go(by: number) {
    this.going++;
    setTimeout(() => {
      this.going--;
      if (this.at + by < 0) throw new Error('left the app');
      if (this.at + by >= this.list.length) return;
      this.at += by;
      this.told();
    });
  }
}

describe('the browser’s own way back', () => {
  const pages = new Pages();
  /** until there's no step left to take, however busy the computer is */
  const rest = async () => {
    do await new Promise((r) => setTimeout(r));
    while (pages.going);
  };
  const s = () => state.useRoom.getState();
  const press = async (by: number) => {
    pages.go(by);
    await rest();
  };
  const beside = () => [s().side, s().around.length];
  beforeAll(() => {
    vi.stubGlobal('history', pages);
    vi.stubGlobal('location', { get pathname() { return pages.url; }, search: '' });
    vi.stubGlobal('document', { title: '' });
    vi.stubGlobal('innerWidth', 390);
    (window as unknown as { addEventListener: (what: string, f: () => void) => void }).addEventListener = (_, f) => void (pages.told = f);
    address.openAddress('/read/bsb/john/4');
    state.useRoom.setState({ past: [], side: null, over: null });
    address.keepAddress([{ away: () => (listening ? () => ((listening = false), heard()) : null), subscribe: (f) => (heard = f) }]);
  });
  let listening = false;
  let heard = () => undefined as void;

  it('puts away what’s over the page on a phone, one page at a time', async () => {
    state.showSide('around');
    await rest();
    state.goAround({ at: 'named', id: 'a27b472' });
    await rest();
    expect(pages.at).toBe(1);
    await press(-1);
    expect(beside()).toEqual(['around', 0]);
    await press(-1);
    expect(beside()).toEqual([null, 0]);
    expect([pages.at, pages.url, now()]).toEqual([0, '/read/bsb/john/4', '/read/bsb/john/4']);
  });
  it('puts away what keeps by itself whether it’s there, too', async () => {
    listening = true;
    heard();
    await rest();
    expect(pages.at).toBe(1);
    await press(-1);
    expect([pages.at, listening]).toEqual([0, false]);
  });
  it('leaves nothing behind when it’s put away by hand', async () => {
    state.showSide('around');
    await rest();
    state.showSide(null);
    await rest();
    expect(pages.at).toBe(0);
    // forward leads to where it was, and there's nothing there
    await press(1);
    expect([pages.at, s().side]).toEqual([0, null]);
  });
  it('is back at the page after reading something else from there', async () => {
    state.showSide('around');
    await rest();
    state.openAt(45008028);
    expect(s().side).toBe(null);
    await rest();
    expect([pages.at, pages.url]).toEqual([1, '/read/bsb/romans/8/28']);
    await press(-1);
    expect([pages.at, now(), s().past.length]).toEqual([0, '/read/bsb/john/4', 0]);
  });
  it('goes where the window’s own way back does', async () => {
    state.go({ room: 'browse', stop: { at: 'browse' } });
    state.go({ room: 'browse', stop: { at: 'time' } });
    await rest();
    expect([pages.at, pages.url]).toEqual([2, '/browse/time']);
    state.lay('go');
    await rest();
    expect(pages.at).toBe(3);
    state.back();
    await rest();
    expect([pages.at, pages.url, s().over]).toEqual([1, '/browse', null]);
    await press(1);
    expect([pages.at, now()]).toEqual([2, '/browse/time']);
    await press(-2);
    expect([pages.at, now()]).toEqual([0, '/read/bsb/john/4']);
  });
  it('opens the page it’s sent to, however far that is', async () => {
    state.go({ room: 'browse', stop: { at: 'browse' } });
    state.go({ room: 'browse', stop: { at: 'time' } });
    state.lay('go');
    await rest();
    await press(-3);
    expect([pages.at, now()]).toEqual([0, '/read/bsb/john/4']);
    await press(3);
    expect([pages.at, pages.url, now(), s().over]).toEqual([2, '/browse/time', '/browse/time', null]);
    await press(-2);
    expect(now()).toBe('/read/bsb/john/4');
  });
  it('doesn’t call Browse by the name of a passage', async () => {
    const { nameStop, stopName } = (await import('~/bible/around/stops' as string)) as typeof import('../../desktop/overlay/apps/web/src/bible/around/stops.ts');
    nameStop({ at: 'chapter', book: 43, chapter: 4 }, 'Around John 4');
    expect(stopName({ at: 'browse' })).toBe('Browse');
  });
  it('leaves what’s beside the page where there’s room for both', async () => {
    vi.stubGlobal('innerWidth', 1280);
    state.showSide('around');
    await rest();
    expect(pages.at).toBe(0);
    state.showSide(null);
  });
});
