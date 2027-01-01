import { describe, expect, it } from 'vitest';
import { newRecoveryCode, tidyRecoveryCode } from '@bible-cli/study';
import { redirectSystemPath } from '@/app/+native-intent';
import { codeAsTyped, digitsOf, isAddress, keyLine, loginLine } from '@/lib/loginWords';
import '@/data/user';

describe('what people type', () => {
  it('takes six digits however they come', () => {
    expect(digitsOf('123 456')).toBe('123456');
    expect(digitsOf('Your code is 123456.')).toBe('123456');
    expect(digitsOf('1234567')).toBe('123456');
  });
  it('knows an address from half of one', () => {
    expect(isAddress(' ruth@example.org ')).toBe(true);
    for (const x of ['ruth', 'ruth@', 'ruth@example', 'ruth @example.org', '']) expect(isAddress(x)).toBe(false);
  });
  it('puts a recovery code in fives as it’s typed, and ends with the same code', () => {
    const code = newRecoveryCode();
    let typed = '';
    for (const x of code.replace(/-/g, '').toLowerCase()) typed = codeAsTyped(typed + x);
    expect(typed).toBe(code);
    expect(tidyRecoveryCode(typed)).toBe(code);
    expect(codeAsTyped(`${code}EXTRA`)).toBe(code);
    expect(codeAsTyped('K7QFM-')).toBe('K7QFM'); // so the dash can be deleted
  });
});

describe('what a login says', () => {
  const now = Date.now(); // read once: a tick between two readings would make it a login that's been used
  const login = { id: '1', way: 'email' as const, name: 'ruth@example.org', added_at: now, used_at: now };
  it('says whose it is and when it was used', () => {
    expect(loginLine(login)).toMatch(/^ruth@example\.org · added /);
    expect(loginLine({ ...login, used_at: now + 1 })).toMatch(/· used /);
    expect(loginLine({ ...login, way: 'passkey', name: 'iPhone 17' })).toMatch(/^Made on iPhone 17 · /);
    expect(loginLine({ ...login, way: 'apple', name: null })).toMatch(/^added /);
  });
  it('never says the key is somewhere it isn’t', () => {
    expect(keyLine(true, 'away', false)).toContain('iCloud Keychain');
    expect(keyLine(false, 'away', false)).toContain('Google');
    for (const b of ['here', 'failed', null] as const) for (const code of [true, false]) expect(keyLine(true, b, code)).not.toMatch(/iCloud|Google/);
    expect(keyLine(true, null, false)).toContain('Make a recovery code');
    // only what's true: not every phone that couldn't is missing a screen lock
    expect(keyLine(false, 'here', false)).toContain('screen lock');
    expect(keyLine(false, 'failed', false)).not.toContain('screen lock');
    expect(keyLine(false, 'failed', false)).toContain('Make a recovery code');
  });
});

describe('a login coming back from the browser', () => {
  it('is no page of its own', () => {
    expect(redirectSystemPath({ path: 'biblecli://signed-in?try=a&ticket=b', initial: false })).toBeNull();
    expect(redirectSystemPath({ path: 'biblecli://signed-in?try=a&ticket=b', initial: true })).toBe('/sign-in?late=1');
  });
  it('leaves every other link alone', () => {
    for (const path of ['biblecli://approve?code=1', '/read/43001001', 'biblecli://signed-in-other', '']) expect(redirectSystemPath({ path, initial: false })).toBe(path);
  });
});
