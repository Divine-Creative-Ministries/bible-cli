import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { keyId } from '@bible-cli/study';
import { InputError } from '../src/study.ts';
import { keyIdOf, unwrapKey, validateStudyKey, wrapKey, wrapsWith } from '../src/study-key.ts';

const env = { STUDY_KEY_SECRET: 'a secret that is long enough, for a test' };
const other = { STUDY_KEY_SECRET: 'another secret that is long enough to use' };
const fresh = () => randomBytes(32).toString('base64url');

describe('the copy of the study key', () => {
  it('goes by the name the devices give it', async () => {
    for (let i = 0; i < 20; i++) {
      const key = fresh();
      expect(await keyIdOf(key)).toBe(keyId(key));
    }
  });

  it('opens again, for that account', async () => {
    const key = fresh();
    const kept = (await wrapKey(env, 'usr_ruth', key))!;
    expect(await unwrapKey(env, 'usr_ruth', kept)).toBe(key);
    expect(kept.key_id).toBe(keyId(key));
    expect(kept.by).toBe(await wrapsWith(env));
  });

  it('doesn’t show the key or the secret', async () => {
    const key = fresh();
    const kept = JSON.stringify(await wrapKey(env, 'usr_ruth', key));
    expect(kept).not.toContain(key);
    expect(kept).not.toContain(key.slice(0, 12));
    expect(kept).not.toContain(env.STUDY_KEY_SECRET);
  });

  it('is never the same box twice', async () => {
    const key = fresh();
    const [a, b] = [(await wrapKey(env, 'usr_ruth', key))!, (await wrapKey(env, 'usr_ruth', key))!];
    expect(a.box).not.toBe(b.box);
    expect(a.iv).not.toBe(b.iv);
  });

  it('is no use to another account, under another name, with another secret, or changed', async () => {
    const kept = (await wrapKey(env, 'usr_ruth', fresh()))!;
    expect(await unwrapKey(env, 'usr_boaz', kept)).toBeNull();
    expect(await unwrapKey(env, 'usr_ruth', { ...kept, key_id: 'abcdefghijklmnop' })).toBeNull();
    expect(await unwrapKey(other, 'usr_ruth', kept)).toBeNull();
    const first = kept.box[0] === 'A' ? 'B' : 'A';
    expect(await unwrapKey(env, 'usr_ruth', { ...kept, box: first + kept.box.slice(1) })).toBeNull();
    expect(await unwrapKey(env, 'usr_ruth', { ...kept, box: '!' })).toBeNull();
  });

  it('isn’t kept without a secret that’s long enough', async () => {
    for (const none of [{}, { STUDY_KEY_SECRET: '' }, { STUDY_KEY_SECRET: 'x'.repeat(31) }]) {
      expect(await wrapsWith(none)).toBeNull();
      expect(await wrapKey(none, 'usr_ruth', fresh())).toBeNull();
    }
    expect(await wrapsWith(env)).not.toBe(await wrapsWith(other));
  });

  it('has to be a key', () => {
    const key = fresh();
    expect(validateStudyKey({ key })).toEqual({ key, by_itself: false });
    expect(validateStudyKey({ key, by_itself: true })).toEqual({ key, by_itself: true });
    // whatever isn't clearly somebody asking for it isn't taken for that
    expect(validateStudyKey({ key, by_itself: 'false' }).by_itself).toBe(true);
    expect(validateStudyKey({ key, by_itself: false }).by_itself).toBe(false);
    for (const no of [null, undefined, 'key', [], {}, { key: 5 }, { key: '' }, { key: key.slice(1) }, { key: `${key}A` }, { key: `${key}=` }, { key: `${key.slice(0, 42)}B` }]) expect(() => validateStudyKey(no)).toThrow(InputError);
  });
});
