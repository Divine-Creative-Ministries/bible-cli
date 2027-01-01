import { afterEach, describe, expect, it, vi } from 'vitest';
import { PACKS } from '@bible-cli/scripture/packs';
import { answer } from '../src/index.ts';

const env = { STORE: 'https://store.test' };
const ctx = { waitUntil: () => undefined };
const ask = (url: string, method = 'GET', headers = {}) => answer(new Request(url, { method, headers }), env, ctx);
const leads = async (url: string) => (await ask(url)).headers.get('location');

describe('files', () => {
  it('sends a chapter and every pack to the store', async () => {
    expect(await leads('https://audio.biblecli.org/hays/BSB_43_Jhn_015_H.mp3')).toBe('https://store.test/audio/hays/BSB_43_Jhn_015_H.mp3');
    expect(await leads('https://audio.biblecli.org/david/KJV_09_1Sa_017.mp3')).toBe('https://store.test/audio/david/KJV_09_1Sa_017.mp3');
    for (const { file } of Object.values(PACKS)) {
      const res = await ask(`https://packs.biblecli.org/1/${file}`, 'HEAD');
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe(`https://store.test/packs/1/${file}`);
      // a page may read it
      expect(res.headers.get('access-control-allow-origin')).toBe('*');
    }
  });

  it('sends a mended chapter to its mended copy, once they are turned on', async () => {
    const at = async (path: string, MENDED?: string) => (await answer(new Request(`https://audio.biblecli.org${path}`), { ...env, MENDED }, ctx)).headers.get('location');
    expect(await at('/hays/BSB_54_1Ti_005_H.mp3')).toBe('https://store.test/audio/hays/BSB_54_1Ti_005_H.mp3');
    expect(await at('/hays/BSB_54_1Ti_005_H.mp3', '')).toBe('https://store.test/audio/hays/BSB_54_1Ti_005_H.mp3');
    expect(await at('/hays/BSB_54_1Ti_005_H.mp3', 'hays-mended')).toBe('https://store.test/audio/hays-mended/BSB_54_1Ti_005_H.mp3');
    // whole chapters and the other reader are left alone
    expect(await at('/hays/BSB_54_1Ti_004_H.mp3', 'hays-mended')).toBe('https://store.test/audio/hays/BSB_54_1Ti_004_H.mp3');
    expect(await at('/david/KJV_54_1Ti_005.mp3', 'hays-mended')).toBe('https://store.test/audio/david/KJV_54_1Ti_005.mp3');
  });

  it('sends every chapter to its louder copy, once they are turned on', async () => {
    const at = async (path: string, LOUD?: string) => (await answer(new Request(`https://audio.biblecli.org${path}`), { ...env, MENDED: 'hays-mended', LOUD }, ctx)).headers.get('location');
    expect(await at('/hays/BSB_43_Jhn_015_H.mp3', 'loud')).toBe('https://store.test/audio/loud/hays/BSB_43_Jhn_015_H.mp3');
    expect(await at('/david/KJV_43_Jhn_015.mp3', 'loud')).toBe('https://store.test/audio/loud/david/KJV_43_Jhn_015.mp3');
    // the louder ones were made from the mended ones, so there's one place for all of them
    expect(await at('/hays/BSB_54_1Ti_005_H.mp3', 'loud')).toBe('https://store.test/audio/loud/hays/BSB_54_1Ti_005_H.mp3');
    // and turned off, it's as it was
    expect(await at('/hays/BSB_54_1Ti_005_H.mp3', '')).toBe('https://store.test/audio/hays-mended/BSB_54_1Ti_005_H.mp3');
    expect(await at('/hays/BSB_43_Jhn_015_H.mp3', '')).toBe('https://store.test/audio/hays/BSB_43_Jhn_015_H.mp3');
    // only the recordings have one
    expect(await at('/hays/LICENSE.txt', 'loud')).toBe('https://store.test/audio/hays/LICENSE.txt');
    expect((await answer(new Request('https://packs.biblecli.org/1/bible-mobile-KJV.db'), { ...env, LOUD: 'loud' }, ctx)).headers.get('location')).toBe('https://store.test/packs/1/bible-mobile-KJV.db');
  });

  it('answers to nothing else', async () => {
    for (const url of ['https://audio.biblecli.org/', 'https://audio.biblecli.org/hays/', 'https://audio.biblecli.org/david/BSB_43_Jhn_015_H.mp3', 'https://audio.biblecli.org/1/bible-mobile-KJV.db', 'https://packs.biblecli.org/hays/BSB_43_Jhn_015_H.mp3', 'https://packs.biblecli.org/1/../secret.db', 'https://packs.biblecli.org//evil.test/x.db', 'https://elsewhere.test/1/bible-mobile-KJV.db'])
      expect((await ask(url)).status, url).toBe(404);
    expect((await ask('https://packs.biblecli.org/1/bible-mobile-KJV.db', 'POST')).status).toBe(405);
  });
});

describe('part of a recording', () => {
  // MPEG 1 layer 3, 44.1 kHz, one channel, 128 kbps: 417 bytes and 26 ms each. Every one is filled with its own number
  const frame = (n: number, says = '') => {
    const f = new Uint8Array(417).fill(n);
    f.set([0xff, 0xfb, 0x90, 0xc0]);
    f.set(new TextEncoder().encode(says), 21);
    return f;
  };
  const title = new Uint8Array(30);
  title.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 20]);
  const recording = new Uint8Array([title, frame(0, 'Info'), ...Array.from({ length: 200 }, (_, i) => frame(i + 1))].flatMap((f) => [...f]));
  const at = 'https://audio.biblecli.org/hays/BSB_43_Jhn_015_H.mp3';
  let asked: Array<{ url: string; range: string | null }> = [];
  const store = (body: Uint8Array | null = recording) => {
    asked = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const range = new Headers(init?.headers).get('range');
      asked.push({ url, range });
      return body ? new Response(body as BodyInit, { status: range ? 206 : 200, headers: { 'content-type': 'audio/mpeg', 'content-length': String(body.length), 'x-amz-id-2': 'theirs' } }) : new Response('', { status: 403 });
    });
  };
  afterEach(() => vi.unstubAllGlobals());
  /** which frames came, by the number each is filled with */
  const frames = async (res: Response) => {
    const b = new Uint8Array(await res.arrayBuffer());
    expect(b.length % 417).toBe(0);
    return Array.from({ length: b.length / 417 }, (_, i) => b[i * 417 + 416]!);
  };

  it('is the frames between two seconds, and the two before them that they can lean on', async () => {
    store();
    const res = await ask(`${at}?from=1&to=1.5`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    // 1 s is in the 39th frame, and 1.5 s in the 58th
    const got = await frames(res);
    expect([got[0], got.at(-1)]).toEqual([37, 58]);
    expect(asked).toEqual([{ url: 'https://store.test/audio/hays/BSB_43_Jhn_015_H.mp3', range: null }]);
  });

  it('starts with the sound, and goes on to the end when no end is given', async () => {
    store();
    expect((await frames(await ask(`${at}?from=0&to=0.1`)))).toEqual([1, 2, 3, 4]);
    const rest = await frames(await ask(`${at}?from=5`));
    expect([rest[0], rest.at(-1)]).toEqual([190, 200]);
  });

  it('gives a player any part of it', async () => {
    store();
    const get = (range: string) => ask(`${at}?from=0&to=0.1`, 'GET', { range });
    const some = await get('bytes=0-1');
    expect([some.status, some.headers.get('content-range'), (await some.arrayBuffer()).byteLength]).toEqual([206, 'bytes 0-1/1668', 2]);
    expect((await get('bytes=1000-')).headers.get('content-range')).toBe('bytes 1000-1667/1668');
    expect((await get('bytes=-10')).headers.get('content-range')).toBe('bytes 1658-1667/1668');
    expect((await get('bytes=5000-')).status).toBe(416);
  });

  it('passes a whole chapter on as it comes, without what’s the store’s own', async () => {
    store();
    const res = await ask(`${at}?from=0`, 'GET', { range: 'bytes=0-' });
    expect([res.status, res.headers.get('accept-ranges'), res.headers.get('x-amz-id-2')]).toEqual([206, 'bytes', null]);
    expect(asked[0]!.range).toBe('bytes=0-');
    expect((await res.arrayBuffer()).byteLength).toBe(recording.length);
  });

  it('keeps a mended chapter apart from the original, so either can be sent again within the hour', async () => {
    store();
    const kept = new Map<string, Response>();
    vi.stubGlobal('caches', { default: { match: async (k: string) => kept.get(k)?.clone(), put: async (k: string, r: Response) => void kept.set(k, r) } });
    const mended = 'https://audio.biblecli.org/hays/BSB_54_1Ti_005_H.mp3?from=1&to=2';
    const get = async (MENDED: string) => answer(new Request(mended), { ...env, MENDED }, ctx);
    expect((await get('hays-mended')).headers.get('cache-control')).toBe('public, max-age=3600');
    await get('');
    // each is had from the store once
    await get('hays-mended');
    await get('');
    expect(asked.map((a) => a.url)).toEqual(['https://store.test/audio/hays-mended/BSB_54_1Ti_005_H.mp3', 'https://store.test/audio/hays/BSB_54_1Ti_005_H.mp3']);
    expect([...kept.values()].map((r) => r.headers.get('cache-control'))).toEqual(Array(2).fill('public, max-age=31536000, immutable'));
    expect((await answer(new Request(`${at}?from=0`), env, ctx)).headers.get('cache-control')).toBe('public, max-age=3600');
  });

  it('plays part of a louder chapter from the louder copy', async () => {
    store();
    const kept: string[] = [];
    vi.stubGlobal('caches', { default: { match: async () => undefined, put: async (k: string) => void kept.push(k) } });
    expect((await answer(new Request(`${at}?from=1&to=2`), { ...env, LOUD: 'loud' }, ctx)).status).toBe(200);
    expect(asked[0]!.url).toBe('https://store.test/audio/loud/hays/BSB_43_Jhn_015_H.mp3');
    // kept apart from the quiet one
    expect(kept).toEqual(['https://audio.biblecli.org/loud/hays/BSB_43_Jhn_015_H.mp3?from=1&to=2']);
  });

  it('says no to what isn’t a part of one', async () => {
    store();
    for (const q of ['from=', 'from=x', 'from=-1', 'from=1.23', 'from=5&to=5', 'from=5&to=1', 'from=1&to=x', 'from=99999']) expect((await ask(`${at}?${q}`)).status, q).toBe(400);
    expect((await ask(`${at}?from=60&to=70`)).status).toBe(404);
    expect(asked).toHaveLength(1);
    store(null);
    expect((await ask(`${at}?from=1&to=2`)).status).toBe(502);
    // a pack isn't a recording, and neither is a licence
    expect((await ask('https://packs.biblecli.org/1/bible-mobile-KJV.db?from=1')).status).toBe(302);
    expect((await ask('https://audio.biblecli.org/hays/LICENSE.txt?from=1')).status).toBe(302);
  });
});
