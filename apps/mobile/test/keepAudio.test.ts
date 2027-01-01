/** The whole Bible coming down: what's asked for, what's counted, and going on after the app was shut. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A phone's files, and an internet that answers when it's told to. */
const phone = vi.hoisted(() => {
  const files = new Map<string, { size: number; at: number }>();
  const asked: Array<{ url: string; to: string; answer: (ok: boolean) => void }> = [];
  return { files, asked, room: 64e9, wifi: true, now: 0 };
});
vi.mock('expo-file-system', () => {
  const join = (parts: unknown[]) => parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri)).join('/');
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get name() {
      return this.uri.split('/').pop()!;
    }
    get exists() {
      return phone.files.has(this.uri);
    }
    get size() {
      return phone.files.get(this.uri)?.size ?? 0;
    }
    get modificationTime() {
      return phone.files.get(this.uri)?.at ?? null;
    }
    create() {
      phone.files.set(this.uri, { size: 0, at: phone.now });
    }
    delete() {
      phone.files.delete(this.uri);
    }
    async move(to: File) {
      phone.files.set(to.uri, phone.files.get(this.uri)!);
      phone.files.delete(this.uri);
    }
    static createDownloadTask(url: string, to: File) {
      let answer: (ok: boolean) => void = () => undefined;
      return {
        downloadAsync: () =>
          new Promise<File>((yes, no) => {
            answer = (ok) => {
              if (!ok) return no(new Error('lost'));
              phone.files.set(to.uri, { size: 3_000_000, at: phone.now });
              yes(to);
            };
            phone.asked.push({ url, to: to.uri, answer });
          }),
        cancel: () => answer(false),
      };
    }
  }
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    create() {}
    get name() {
      return this.uri.split('/').pop()!;
    }
    get exists() {
      return [...phone.files.keys()].some((f) => f.startsWith(`${this.uri}/`));
    }
    list() {
      const inside = [...phone.files.keys()].filter((f) => f.startsWith(`${this.uri}/`)).map((f) => f.slice(this.uri.length + 1).split('/'));
      const folders = new Set(inside.filter((f) => f.length > 1).map((f) => f[0]!));
      return [...inside.filter((f) => f.length === 1).map((f) => new File(this.uri, f[0]!)), ...[...folders].map((f) => new Directory(this.uri, f))];
    }
    rename(name: string) {
      const to = `${this.uri.slice(0, this.uri.lastIndexOf('/'))}/${name}`;
      for (const [f, what] of [...phone.files]) {
        if (!f.startsWith(`${this.uri}/`)) continue;
        phone.files.delete(f);
        phone.files.set(to + f.slice(this.uri.length), what);
      }
      this.uri = to;
    }
    delete() {
      for (const f of [...phone.files.keys()]) if (f.startsWith(`${this.uri}/`)) phone.files.delete(f);
    }
  }
  return {
    File,
    Directory,
    Paths: {
      document: 'file:///docs',
      cache: 'file:///cache',
      get availableDiskSpace() {
        return phone.room;
      },
    },
  };
});
vi.mock('expo', () => ({ requireOptionalNativeModule: () => ({ free: () => phone.wifi }) }));
const packs = vi.hoisted(() => ({ here: new Set<string>(['BSB']), asked: [] as string[] }));
vi.mock('@/data/packs', async () => ({
  PACKS: (await import('@bible-cli/scripture/packs')).PACKS,
  isInstalled: (id: string) => packs.here.has(id),
  downloadPack: async (id: string) => void packs.asked.push(id),
}));
vi.mock('@/data/settings', () => ({ settings: { get: () => ({ position: { book: 43, chapter: 3 } }) } }));
vi.mock('@/data/narration', async () => {
  const { VOICES } = await import('@bible-cli/scripture/voices');
  const voiceById = (id: string) => VOICES.find((v) => v.id === id)!;
  return { VOICES, voiceById, bookMinutes: () => 60, chapterUrl: (v: string, b: number, c: number) => `https://audio.test/${voiceById(v).path(b, c)}` };
});

const LATELY = Date.parse('2027-01-02T00:00:00Z');
const put = (voice: string, name: string, at = LATELY) => phone.files.set(`file:///docs/audio/${voice}/${name}.mp3`, { size: 3_000_000, at });
const settle = () => new Promise((r) => setTimeout(r, 0));
/** the app, opened afresh */
const open = async () => {
  vi.resetModules();
  return import('../src/data/keepAudio');
};

describe('the whole Bible on this phone', () => {
  beforeEach(() => {
    phone.files.clear();
    phone.asked.length = 0;
    packs.asked.length = 0;
    packs.here = new Set(['BSB']);
    Object.assign(phone, { room: 64e9, wifi: true, now: LATELY });
  });

  it('starts with the book you’re in, then goes through the rest', async () => {
    const k = await open();
    const order = k.inOrder(43);
    expect(order).toHaveLength(1189);
    expect(order[0]).toMatchObject({ book: 43, chapter: 1 });
    expect(order[21]).toMatchObject({ book: 1, chapter: 1 });
    k.keepBible('hays');
    expect(phone.asked.map((a) => a.url)).toEqual([1, 2, 3].map((c) => `https://audio.test/hays/BSB_43_Jhn_00${c}_H.mp3`));
    expect(k.whole.get().hays.coming).toBe(true);
  });

  it('counts each chapter as it comes, asks for the next, and brings the words along', async () => {
    const k = await open();
    k.keepBible('hays');
    expect(packs.asked).toEqual([]);
    phone.asked[0]!.answer(true);
    await settle();
    expect(k.chaptersHere(k.whole.get().hays)).toBe(1);
    expect(k.whole.get().hays.books[42]).toBe(1);
    expect(k.whole.get().hays.here).toBe(3_000_000);
    expect(phone.asked).toHaveLength(4);
    expect(k.sourceOf('hays', 43, 1)).toBe('file:///docs/audio/hays/43-1.mp3');
    expect(k.sourceOf('hays', 43, 2)).toMatch(/^https/);
    // the translation he reads is in the app already
    expect(packs.asked).toEqual(['originals', 'xref']);
  });

  it('goes on after the app was shut, with only what’s missing', async () => {
    (await open()).keepBible('hays');
    put('hays', '43-1');
    put('hays', '43-3');
    phone.asked.length = 0;
    const k = await open();
    k.findKept();
    expect(k.whole.get().hays.coming).toBe(true);
    expect(k.chaptersHere(k.whole.get().hays)).toBe(2);
    expect(phone.asked.map((a) => /_(\d+)_H/.exec(a.url)![1])).toEqual(['002', '004', '005']);
  });

  it('asks for nothing by itself, whatever was kept before', async () => {
    put('hays', '8-1');
    const k = await open();
    k.findKept();
    expect(k.whole.get().hays).toMatchObject({ coming: false });
    expect(k.chaptersHere(k.whole.get().hays)).toBe(1);
    expect(phone.asked).toHaveLength(0);
  });

  it('gets the louder one in place of one from before, which plays until then', async () => {
    put('hays', '43-1', Date.parse('2026-12-20T00:00:00Z'));
    const k = await open();
    k.findKept();
    expect(k.chaptersHere(k.whole.get().hays)).toBe(0);
    expect(k.sourceOf('hays', 43, 1)).toMatch(/^file:/);
    k.keepBible('hays');
    expect(phone.asked[0]!.url).toContain('Jhn_001');
  });

  it('waits for Wi-Fi', async () => {
    phone.wifi = false;
    const k = await open();
    k.keepBible('hays');
    expect(phone.asked).toHaveLength(0);
    expect(k.onTheLine().waiting).toBe(true);
    k.stopBible('hays');
  });

  it('doesn’t begin when there’s no room, and says so', async () => {
    phone.room = 2e9;
    const k = await open();
    k.keepBible('hays');
    expect(k.whole.get().hays).toMatchObject({ coming: false, trouble: 'room' });
    expect(phone.asked).toHaveLength(0);
  });

  it('keeps what came when it’s stopped, and lets go of it when it’s taken off', async () => {
    const k = await open();
    k.keepBible('hays');
    phone.asked[0]!.answer(true);
    await settle();
    k.stopBible('hays');
    await settle();
    expect(k.whole.get().hays).toMatchObject({ coming: false, trouble: null });
    expect(k.chaptersHere(k.whole.get().hays)).toBe(1);
    const asked = phone.asked.length;
    const again = await open();
    again.findKept();
    expect(phone.asked).toHaveLength(asked);
    again.dropBible('hays');
    expect(again.chaptersHere(again.whole.get().hays)).toBe(0);
    expect(again.sourceOf('hays', 43, 1)).toMatch(/^https/);
    await vi.waitFor(() => expect([...phone.files.keys()].filter((f) => f.endsWith('.mp3') || f.endsWith('.wanted'))).toEqual([]));
  });

  it('clears the rest away the next time, when the app was shut in the middle of taking it off', async () => {
    for (let c = 1; c <= 50; c++) put('hays', `19-${c}`);
    put('david', '43-1');
    const k = await open();
    k.dropBible('hays');
    // some are still there, and none of them counts
    expect([...phone.files.keys()].filter((f) => f.includes('/hays')).length).toBeGreaterThan(0);
    const again = await open();
    again.findKept();
    expect(again.chaptersHere(again.whole.get().hays)).toBe(0);
    expect(again.chaptersHere(again.whole.get().david)).toBe(1);
    await vi.waitFor(() => expect([...phone.files.keys()]).toEqual(['file:///docs/audio/david/43-1.mp3']));
  });

  it('is done when all 1,189 are here', async () => {
    const k = await open();
    const all = k.inOrder(43);
    for (const { book, chapter } of all.slice(3)) put('hays', `${book}-${chapter}`);
    k.findKept();
    k.keepBible('hays');
    for (const a of [...phone.asked]) a.answer(true);
    await settle();
    expect(k.allHere(k.whole.get().hays)).toBe(true);
    expect(k.whole.get().hays.coming).toBe(false);
    expect(phone.asked).toHaveLength(3);
    expect((await open()).allHere).toBeTypeOf('function');
    expect(phone.files.has('file:///docs/hays.wanted')).toBe(false);
  });
});
