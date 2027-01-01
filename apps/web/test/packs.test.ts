import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { webPacks } from '../src/behind/packs.ts';

/** the real thing, as it's served */
const bsb = new Uint8Array(readFileSync(new URL('../../mobile/assets/packs/bible-mobile-BSB.db', import.meta.url)));
function serve(bytes: Uint8Array, status = 200) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    let at = 0;
    return new Response(new ReadableStream({ pull: (c) => (at < bytes.length ? c.enqueue(bytes.slice(at, (at += 700_001))) : c.close()) }), { status });
  });
  return asked;
}
const packs = () => webPacks('https://files.test/2', async () => undefined);
afterEach(() => vi.unstubAllGlobals());

describe('a Bible coming down', () => {
  it('is fetched once, however many wait for it, and says how far along it is', async () => {
    const asked = serve(bsb);
    const p = packs();
    const parts: number[] = [];
    await Promise.all([p.get('BSB', (n) => parts.push(n)), p.get('BSB')]);
    await p.get('BSB');
    expect(asked).toEqual(['https://files.test/2/bible-mobile-BSB.db']);
    expect(p.installed('BSB')).toBe(true);
    expect(parts.at(-1)).toBe(1);
    expect(parts).toEqual([...parts].sort((a, b) => a - b));
  });
  it('isn’t taken when some of it is missing, or it isn’t the one we made', async () => {
    const other = bsb.slice();
    other[4_000_000]! ^= 1;
    for (const wrong of [bsb.slice(0, -1), other, new Uint8Array([...bsb.slice(0, 10)])]) {
      serve(wrong);
      const p = packs();
      await expect(p.get('BSB')).rejects.toThrow('didn’t arrive in one piece');
      expect(p.installed('BSB')).toBe(false);
      // and it can be tried again
      serve(bsb);
      await p.get('BSB');
      expect(p.installed('BSB')).toBe(true);
    }
  });
  it('says so when it isn’t there', async () => {
    serve(new Uint8Array(3), 404);
    await expect(packs().get('BSB')).rejects.toThrow('404');
  });
});
