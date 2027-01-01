import { describe, expect, it } from 'vitest';
import type { KeyCopy } from '@bible-cli/api-schema';
import { keyIsKept, nextCode, NOW_OPENS, opensByLogin, weAsk, weKeep, whoCanOpen, whyLocked } from '../src/loginWords.ts';

const ALL: Array<KeyCopy | null | undefined> = ['here', 'login', 'send', 'ask', 'mine', null, undefined];

describe('who can open the study', () => {
  it('never says we can’t when we have the key, or are about to', () => {
    for (const k of ALL) {
      const says = whoCanOpen(k);
      if (opensByLogin(k)) {
        expect(says).toMatch(/we could open it/);
        expect(says).not.toMatch(/can’t|only your devices/);
      } else expect(says).toMatch(/only your devices have the key/);
    }
  });
  it('counts the key as kept only once it’s with us', () => {
    expect(ALL.filter(keyIsKept)).toEqual(['here', 'login']);
    expect(ALL.filter(opensByLogin)).toEqual(['here', 'login', 'send']);
  });
  it('says under the ways to log in that we keep the key, since that’s what a first login says yes to', () => {
    expect(weAsk()).toMatch(/We keep the key to your study/);
    expect(weAsk('with bible sync key off')).toMatch(/You can change that with bible sync key off\.$/);
  });
  it('says the same where an address is typed', () => {
    expect(weAsk()).toContain(weKeep());
    expect(weKeep()).toMatch(/^We keep the key to your study/);
  });
  it('counts the last second as one', () => {
    expect(nextCode(2)).toMatch(/in 2 seconds\.$/);
    expect(nextCode(1)).toMatch(/in 1 second\.$/);
  });
  it('tells whoever was told otherwise what changes, before they answer', () => {
    expect(NOW_OPENS.says.join(' ')).toMatch(/with the key we could open it, and until now we couldn’t/);
  });
});

describe('why it’s still locked', () => {
  it('says what opens it, for each way it can be', () => {
    expect(whyLocked('login', 'this phone')).toMatch(/^This phone was let in without the key\. Log in here/);
    expect(whyLocked('send', 'this computer')).toMatch(/one of your other devices/);
    expect(whyLocked('ask', 'this browser')).toMatch(/only on your devices so far/);
    for (const k of ['mine', null, undefined] as const) expect(whyLocked(k, 'this browser')).toMatch(/us included\. This browser needs that key\.$/);
  });
  it('says nobody else can read it only when that’s so', () => {
    for (const k of ['here', 'login', 'send', 'ask'] as const) expect(whyLocked(k, 'this phone')).not.toMatch(/nobody else|us included/);
  });
});
