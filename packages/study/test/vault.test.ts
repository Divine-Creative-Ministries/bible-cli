import { randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { handOver, keyId, lock, lockWithCode, newKey, newPair, newRecoveryCode, openWithCode, setHost, takeOver, theHost, tidyRecoveryCode, toBytes, toText, unlock } from '../src/index.ts';
import { nodeHost } from '../src/node.ts';

beforeAll(() => setHost(nodeHost(':memory:')));

/** The same box with one bit of byte `i` turned over. */
const nudged = (box: string, i: number) => {
  const b = toBytes(box);
  const at = i < 0 ? b.length + i : i;
  b[at] = b[at]! ^ 1;
  return toText(b);
};

describe('writing bytes as text', () => {
  it('is base64url, at every length', () => {
    for (let n = 0; n < 70; n++) {
      const b = randomBytes(n);
      expect(toText(b)).toBe(b.toString('base64url'));
      expect([...toBytes(b.toString('base64url'))]).toEqual([...b]);
    }
    expect(() => toBytes('not base64!')).toThrow();
  });
});

describe('a locked record', () => {
  const said = { body_md: 'חֶסֶד, and ἀγάπη too', anchors: [{ start: 43003016, end: 43003016 }] };

  it('opens with the key it was locked with, and says nothing without it', () => {
    const key = newKey();
    const box = lock(key, 'note/1', 5, said);
    expect(unlock(key, 'note/1', 5, box)).toEqual(said);
    expect(Buffer.from(box, 'base64url').includes('body_md')).toBe(false);
    expect(() => unlock(newKey(), 'note/1', 5, box)).toThrow();
    expect(lock(key, 'note/1', 5, said)).not.toBe(box);
  });

  it('can’t be changed, or passed off as another record or another time', () => {
    const key = newKey();
    const box = lock(key, 'note/1', 5, said);
    for (const i of [0, 24, -1]) expect(() => unlock(key, 'note/1', 5, nudged(box, i))).toThrow();
    expect(() => unlock(key, 'note/2', 5, box)).toThrow();
    expect(() => unlock(key, 'note/1', 6, box)).toThrow();
  });
});

describe('handing over the key', () => {
  it('reaches the device it was meant for and no other', () => {
    const key = newKey();
    const mine = newPair();
    const sealed = handOver(key, mine.public);
    expect(takeOver(sealed, mine.secret)).toBe(key);
    expect(() => takeOver(sealed, newPair().secret)).toThrow();
    for (const i of [0, 32, -1]) expect(() => takeOver(nudged(sealed, i), mine.secret)).toThrow();
    expect(Buffer.from(sealed, 'base64url').includes(Buffer.from(key, 'base64url'))).toBe(false);
  });

  it('won’t go to a public key that would give the same answer to anyone', () => {
    expect(() => handOver(newKey(), toText(new Uint8Array(32)))).toThrow();
  });

  it('names a key without giving any of it away', () => {
    const key = newKey();
    expect(keyId(key)).toBe(keyId(key));
    expect(keyId(key)).not.toBe(keyId(newKey()));
    expect(key).not.toContain(keyId(key));
  });
});

describe('a recovery code', () => {
  it('opens the key it locked, however it’s typed', () => {
    const key = newKey();
    const code = newRecoveryCode();
    const box = lockWithCode(key, code);
    expect(code).toMatch(/^([A-HJKMNP-Z2-9]{5}-){3}[A-HJKMNP-Z2-9]{5}$/);
    for (const typed of [code, code.toLowerCase(), code.replace(/-/g, ''), ` ${code.replace(/-/g, ' ')}\n`]) expect(openWithCode(box, typed)).toBe(key);
  });

  it('is no use with one letter wrong, or on a box that’s been changed', () => {
    const code = newRecoveryCode();
    const box = lockWithCode(newKey(), code);
    expect(openWithCode(box, `${code.slice(0, -1)}${code.endsWith('A') ? 'B' : 'A'}`)).toBeNull();
    expect(openWithCode(box, newRecoveryCode())).toBeNull();
    for (const i of [0, 24, -1]) expect(openWithCode(nudged(box, i), code)).toBeNull();
    for (const x of ['', 'K7QF', code.slice(1), `${code}A`, 'O0I1L-O0I1L-O0I1L-O0I1L']) {
      expect(tidyRecoveryCode(x)).toBeNull();
      expect(openWithCode(box, x)).toBeNull();
    }
    expect(openWithCode('not a box!', code)).toBeNull();
  });

  it('gives nothing away in the box it makes, and is never the same twice', () => {
    const key = newKey();
    const code = newRecoveryCode();
    expect(lockWithCode(key, code)).not.toBe(lockWithCode(key, code));
    expect(Buffer.from(lockWithCode(key, code), 'base64url').includes(Buffer.from(key, 'base64url'))).toBe(false);
    expect(new Set(Array.from({ length: 50 }, newRecoveryCode)).size).toBe(50);
  });

  it('uses every letter as often as the next', () => {
    const was = theHost();
    // every byte there is, once: 31 letters fit into 256 eight times, and the 8 left over are thrown away
    let at = 0;
    setHost({ ...was, randomBytes: (n) => Uint8Array.from({ length: n }, () => at++ & 255) });
    const letters = Array.from({ length: 62 }, newRecoveryCode).join('').replace(/-/g, '');
    setHost(was);
    const counts = new Map<string, number>();
    for (const c of letters) counts.set(c, (counts.get(c) ?? 0) + 1);
    expect(counts.size).toBe(31);
    expect(Math.max(...counts.values()) - Math.min(...counts.values())).toBeLessThanOrEqual(1 + 5);
  });
});
