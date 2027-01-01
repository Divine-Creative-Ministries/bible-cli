import { createServer, type Server } from 'node:http';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadChapter, PACKS, search, searchByBook, setPacks } from '../src/index.ts';
import { fetchPack, nodePacks } from '../src/node.ts';

const HERE = join(import.meta.dirname, '../../../apps/mobile/assets/packs');
const BSB = join(HERE, PACKS.BSB.file);

let folder: string;
let server: Server;
let send: Buffer | null;
const from = () => `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'packs-'));
  send = null;
  server = createServer((_, res) => (send ? res.writeHead(200, { 'Content-Encoding': 'gzip' }).end(send) : res.writeHead(404).end()));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
});
afterEach(() => {
  server.close();
  rmSync(folder, { recursive: true });
});

describe('fetching a pack', () => {
  it('leaves nothing behind when it is not the right file', async () => {
    send = gzipSync(Buffer.from('SQLite format 3 but not really'));
    await expect(fetchPack('KJV', folder, from())).rejects.toThrow('one piece');
    expect(readdirSync(folder)).toEqual([]);
  });
  it('says so when it is not there', async () => {
    await expect(fetchPack('KJV', folder, from())).rejects.toThrow('HTTP 404');
    expect(readdirSync(folder)).toEqual([]);
  });
  it.skipIf(!existsSync(BSB))('keeps the right one, and says how far along it is', async () => {
    send = gzipSync(readFileSync(BSB));
    const seen: number[] = [];
    await fetchPack('BSB', folder, from(), (p) => seen.push(p));
    expect(readdirSync(folder)).toEqual([PACKS.BSB.file]);
    expect(seen.at(-1)).toBe(1);
    expect(nodePacks([folder]).installed('BSB')).toBe(true);
  });
});

describe('packs in folders', () => {
  it('does not take a file that was cut short', async () => {
    writeFileSync(join(folder, PACKS.KJV.file), 'SQLite format 3');
    const packs = nodePacks([folder]);
    expect(packs.installed('KJV')).toBe(false);
    await expect(packs.open('KJV')).rejects.toThrow('not downloaded');
  });
  it.skipIf(!existsSync(BSB))('reads a chapter and finds a word', async () => {
    setPacks(nodePacks([folder, HERE]));
    const john = await loadChapter('BSB', 43, 1);
    expect(john.verses).toHaveLength(51);
    expect(john.verses[0]!.text).toBe('In the beginning was the Word, and the Word was with God, and the Word was God.');
    const whole = await search('BSB', 'light', { whole: true, limit: 500 });
    const start = await search('BSB', 'light', { limit: 500 });
    expect(start.total).toBeGreaterThan(whole.total); // lights, lightning
    expect(whole.hits).toHaveLength(whole.total);
    for (const h of whole.hits) expect(h.text).toMatch(/\blight\b/i);
    expect((await searchByBook('BSB', 'light', true)).reduce((a, n) => a + n)).toBe(whole.total);
  });
});
