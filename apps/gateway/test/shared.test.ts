/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { SHARED_LIMITS } from '@bible-cli/api-schema';
import { SHARED_SCHEMA, SharedList, validateSharedPush } from '../src/shared-list.ts';
import { InputError } from '../src/study.ts';

let list: SharedList;
beforeEach(() => {
  const db = new DatabaseSync(':memory:');
  db.exec(SHARED_SCHEMA);
  list = new SharedList({
    exec(sql: string, ...args: never[]) {
      const rows = db.prepare(sql).all(...args);
      return { toArray: () => rows, one: () => rows[0] };
    },
  } as unknown as SqlStorage);
});

describe('what a device sends to share something', () => {
  it('is a box, and what the device calls it', () => {
    expect(validateSharedPush({ box: 'abc_-9', label: 'xyz' })).toEqual({ box: 'abc_-9', label: 'xyz' });
    expect(validateSharedPush({ box: 'abc' })).toEqual({ box: 'abc', label: null });
  });
  it('is never anything that could be read', () => {
    for (const bad of [undefined, null, 'abc', {}, { box: '' }, { box: 7 }, { box: '{"kind":"note"}' }, { box: '<b>' }, { box: 'abc', label: 'My note' }, { box: 'abc', label: 5 }]) expect(() => validateSharedPush(bad)).toThrow(InputError);
  });
  it('has to fit', () => {
    expect(validateSharedPush({ box: 'a'.repeat(SHARED_LIMITS.box) }).box).toHaveLength(SHARED_LIMITS.box);
    expect(() => validateSharedPush({ box: 'a'.repeat(SHARED_LIMITS.box + 1) })).toThrow('too long');
    expect(() => validateSharedPush({ box: 'a', label: 'a'.repeat(SHARED_LIMITS.label + 1) })).toThrow(InputError);
  });
});

describe('the list of what’s been shared', () => {
  it('has the latest first, and forgets what’s stopped', () => {
    expect(list.add('one', 10, 'l1', 100)).toBeNull();
    expect(list.add('two', 10, null, 200)).toBeNull();
    expect(list.renew('one', 20, null, 300)).toBeNull();
    expect(list.all().map((l) => ({ ...l }))).toEqual([
      { id: 'one', label: 'l1', created_at: 100, updated_at: 300 },
      { id: 'two', label: null, created_at: 200, updated_at: 200 },
    ]);
    list.drop('one');
    expect(list.has('one')).toBe(false);
    expect(list.renew('one', 20, null)).toBe('missing');
  });
  it('holds so many links', () => {
    for (let i = 0; i < SHARED_LIMITS.links; i++) expect(list.add(`l${i}`, 1, null)).toBeNull();
    expect(list.add('more', 1, null)).toBe('full');
    // one that's already up can still be brought up to date
    expect(list.renew('l0', 2, null)).toBeNull();
  });
  it('holds so much, and counts a new copy once', () => {
    const most = SHARED_LIMITS.box;
    const fits = SHARED_LIMITS.size / most;
    for (let i = 0; i < fits; i++) expect(list.add(`l${i}`, most, null)).toBeNull();
    expect(list.add('more', 1, null)).toBe('full');
    expect(list.renew('l0', most, null)).toBeNull();
    expect(list.renew('l0', 1, null)).toBeNull();
    expect(list.add('more', most - 1, null)).toBeNull();
    expect(list.renew('l0', 2, null)).toBe('full');
  });
});
