import { describe, expect, it } from 'vitest';
import { MAX_SELECTED_VERSES, READING_STALE_AFTER_S } from '@bible-cli/api-schema';
import {
  DeviceInputError,
  displayLinkCode,
  hashDeviceToken,
  LINK_CODE_ALPHABET,
  mintDeviceToken,
  newLinkCode,
  normalizeLinkCode,
  parseDeviceToken,
  validateLinkStart,
} from '../src/device.ts';
import { buildCurrentReading, humanizeAge, validateReadingContext, type StoredReading } from '../src/reading.ts';

describe('device tokens', () => {
  const SECRET = 's'.repeat(40);
  const OTHER = 'o'.repeat(40);

  it('mints bcli_dev_<hint>_<mac>_<43> and parses the authenticated hint back', async () => {
    for (const userId of ['usr_demo', 'usr_two', 'a', 'x_-_y', 'U'.repeat(64)]) {
      const { token, hash } = await mintDeviceToken(userId, SECRET);
      expect(token).toMatch(/^bcli_dev_[A-Za-z0-9_-]+_[A-Za-z0-9_-]{22}_[A-Za-z0-9_-]{43}$/);
      expect(await parseDeviceToken(token, SECRET)).toEqual({ userId });
      expect(hash).toBe(await hashDeviceToken(token));
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('rejects a forged routing hint (MAC checked before any store is touched)', async () => {
    const { token } = await mintDeviceToken('usr_demo', SECRET);
    // swap the hint for another user, keep mac + random
    const otherHint = btoa('usr_victim').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const parts = /^bcli_dev_(.+)_([A-Za-z0-9_-]{22})_([A-Za-z0-9_-]{43})$/.exec(token)!;
    expect(await parseDeviceToken(`bcli_dev_${otherHint}_${parts[2]}_${parts[3]}`, SECRET)).toBeNull();
    // a different server secret doesn't verify either
    expect(await parseDeviceToken(token, OTHER)).toBeNull();
    expect(await parseDeviceToken(token, '')).toBeNull();
  });

  it('rejects malformed tokens and other credential types', async () => {
    const { token } = await mintDeviceToken('usr_demo', SECRET);
    expect(await parseDeviceToken(token.slice(0, -1), SECRET)).toBeNull(); // random part too short
    expect(await parseDeviceToken('bcli_pat_' + 'a'.repeat(43), SECRET)).toBeNull();
    expect(await parseDeviceToken('bcli_dev_' + 'a'.repeat(43), SECRET)).toBeNull(); // no hint / mac
    expect(await parseDeviceToken('not-a-token', SECRET)).toBeNull();
    // the old (unsigned) format no longer parses
    expect(await parseDeviceToken(`bcli_dev_dXNyX2RlbW8_${'a'.repeat(43)}`, SECRET)).toBeNull();
    await expect(mintDeviceToken('bad id', SECRET)).rejects.toThrow();
    await expect(mintDeviceToken('usr_demo', 'short')).rejects.toThrow();
  });
});

describe('link codes', () => {
  it('are 8 unambiguous characters, shown as XXXX-XXXX', () => {
    for (let i = 0; i < 200; i++) {
      const c = newLinkCode();
      expect(c).toHaveLength(8);
      for (const ch of c) expect(LINK_CODE_ALPHABET).toContain(ch);
    }
    expect(LINK_CODE_ALPHABET).not.toMatch(/[01OIL]/);
    expect(displayLinkCode('K7QF2M9X')).toBe('K7QF-2M9X');
  });

  it('normalize forgiving input and reject anything we could not have issued', () => {
    expect(normalizeLinkCode('k7qf-2m9x')).toBe('K7QF2M9X');
    expect(normalizeLinkCode(' K7QF 2M9X ')).toBe('K7QF2M9X');
    expect(normalizeLinkCode('K7QF-2M9')).toBeNull();
    expect(normalizeLinkCode('K7QF-2M90')).toBeNull(); // 0 isn't in the alphabet
    expect(normalizeLinkCode(12345678)).toBeNull();
    expect(normalizeLinkCode('x'.repeat(100))).toBeNull();
  });

  it('validates link/start bodies', () => {
    expect(validateLinkStart({ device_id: 'ios-abc_123', device_label: '  Ruth’s iPhone \n' })).toEqual({
      deviceId: 'ios-abc_123',
      deviceLabel: 'Ruth’s iPhone',
      kind: 'phone',
      publicKey: null,
    });
    expect(validateLinkStart({ device_id: 'ok', device_label: 'MacBook', kind: 'terminal', public_key: 'k'.repeat(43) })).toMatchObject({ kind: 'terminal', publicKey: 'k'.repeat(43) });
    expect(() => validateLinkStart({ device_id: 'ok', device_label: 'x', kind: 'toaster' })).toThrow(/kind/);
    expect(() => validateLinkStart({ device_id: 'ok', device_label: 'x', public_key: 'short' })).toThrow(/public_key/);
    expect(() => validateLinkStart({ device_id: 'has space', device_label: 'x' })).toThrow(DeviceInputError);
    expect(() => validateLinkStart({ device_id: 'a'.repeat(65), device_label: 'x' })).toThrow(/1-64/);
    expect(() => validateLinkStart({ device_id: 'ok', device_label: '   ' })).toThrow(/empty/);
    expect(() => validateLinkStart({ device_id: 'ok', device_label: 'x'.repeat(41) })).toThrow(/limit is 40/);
    expect(() => validateLinkStart(null)).toThrow(/object/);
  });
});

const NOW = Date.UTC(2026, 10, 5, 12, 0, 0);
const base = () => ({
  device_id: 'dev1',
  device_label: 'iPhone',
  book: 43,
  chapter: 15,
  translation: 'BSB',
  selected: [{ start: 43015004, end: 43015005 }],
  app_state: 'foreground',
  opened_at: NOW - 60_000,
  seen_at: NOW - 1_000,
  seq: 1,
});

describe('validateReadingContext', () => {
  it('accepts a well-formed update', () => {
    const v = validateReadingContext(base(), NOW);
    expect(v).toMatchObject({ deviceId: 'dev1', book: 43, chapter: 15, translation: 'BSB', appState: 'foreground', seq: 1 });
    expect(v.selected).toEqual([{ start: 43015004, end: 43015005 }]);
  });

  it('ignores unknown fields (forward compatible) but never keeps them', () => {
    const v = validateReadingContext({ ...base(), verse_text: 'I am the vine', notes: ['x'] }, NOW);
    expect(JSON.stringify(v)).not.toContain('vine');
  });

  it('checks book and chapter against the canon', () => {
    expect(() => validateReadingContext({ ...base(), book: 0 }, NOW)).toThrow(/1-66/);
    expect(() => validateReadingContext({ ...base(), book: 67 }, NOW)).toThrow(/1-66/);
    expect(() => validateReadingContext({ ...base(), book: 43.5 }, NOW)).toThrow(/1-66/);
    expect(() => validateReadingContext({ ...base(), chapter: 22, selected: [] }, NOW)).toThrow(/1-21 for John/);
    expect(() => validateReadingContext({ ...base(), chapter: 0, selected: [] }, NOW)).toThrow(/chapter/);
    expect(validateReadingContext({ ...base(), book: 19, chapter: 150, selected: [{ start: 19150000, end: 19150006 }] }, NOW).chapter).toBe(150);
  });

  it('checks translation and app_state enums', () => {
    expect(() => validateReadingContext({ ...base(), translation: 'NIV' }, NOW)).toThrow(/BSB, KJV, WEB, ASV/);
    expect(() => validateReadingContext({ ...base(), app_state: 'asleep' }, NOW)).toThrow(/foreground or background/);
  });

  it('keeps selections inside the chapter, ordered, and at most 50 verses', () => {
    expect(() => validateReadingContext({ ...base(), selected: [{ start: 43016001, end: 43016002 }] }, NOW)).toThrow(/outside John 15/);
    expect(() => validateReadingContext({ ...base(), selected: [{ start: 43015010, end: 43016001 }] }, NOW)).toThrow(/outside John 15/);
    expect(() => validateReadingContext({ ...base(), selected: [{ start: 43015005, end: 43015004 }] }, NOW)).toThrow(/start must be <= end/);
    expect(() => validateReadingContext({ ...base(), selected: [{ start: '43015001', end: 43015002 }] }, NOW)).toThrow(/integer verse ids/);
    expect(() => validateReadingContext({ ...base(), selected: 'John 15:4' }, NOW)).toThrow(/array/);
    const fifty = [{ start: 19119001, end: 19119050 }];
    expect(validateReadingContext({ ...base(), book: 19, chapter: 119, selected: fifty }, NOW).selected).toEqual(fifty);
    expect(() =>
      validateReadingContext({ ...base(), book: 19, chapter: 119, selected: [{ start: 19119001, end: 19119051 }] }, NOW),
    ).toThrow(`limit is ${MAX_SELECTED_VERSES}`);
    const many = Array.from({ length: 51 }, (_, i) => ({ start: 19119001 + i, end: 19119001 + i }));
    expect(() => validateReadingContext({ ...base(), book: 19, chapter: 119, selected: many }, NOW)).toThrow(/at most 50/);
    const v = validateReadingContext({ ...base(), selected: [{ start: 43015007, end: 43015007 }, { start: 43015001, end: 43015002 }] }, NOW);
    expect(v.selected.map((a) => a.start)).toEqual([43015001, 43015007]);
  });

  it('checks timestamps: ms epoch, seen_at >= opened_at; a fast clock is clamped, only > 1 day ahead rejected', () => {
    // fast device clock: accepted, clamped to server time (never fresher than now)
    expect(validateReadingContext({ ...base(), seen_at: NOW + 4 * 60_000 }, NOW).seenAt).toBe(NOW);
    const fast = validateReadingContext({ ...base(), opened_at: NOW + 10 * 60_000, seen_at: NOW + 10 * 60_000 }, NOW);
    expect(fast.seenAt).toBe(NOW);
    expect(fast.openedAt).toBe(NOW);
    expect(() => validateReadingContext({ ...base(), seen_at: NOW + 2 * 86_400_000 }, NOW)).toThrow(/a day ahead/);
    expect(() => validateReadingContext({ ...base(), seen_at: base().opened_at - 1 }, NOW)).toThrow(/earlier than 'opened_at'/);
    expect(() => validateReadingContext({ ...base(), opened_at: Math.floor(NOW / 1000), seen_at: Math.floor(NOW / 1000) }, NOW)).toThrow(/milliseconds/);
    expect(() => validateReadingContext({ ...base(), seen_at: 'now' }, NOW)).toThrow(/must be a number/);
  });

  it('requires a positive integer seq and a valid device', () => {
    for (const seq of [0, -1, 1.5, '2', undefined]) {
      expect(() => validateReadingContext({ ...base(), seq }, NOW)).toThrow(/seq/);
    }
    expect(() => validateReadingContext({ ...base(), device_id: '' }, NOW)).toThrow(/device_id/);
    expect(() => validateReadingContext({ ...base(), device_label: 'x'.repeat(41) }, NOW)).toThrow(/device_label/);
    expect(() => validateReadingContext([], NOW)).toThrow(/object/);
  });
});

describe('buildCurrentReading', () => {
  const stored = (over: Partial<StoredReading> = {}): StoredReading => ({
    deviceLabel: 'iPhone',
    book: 43,
    chapter: 15,
    translation: 'BSB',
    selected: [{ start: 43015004, end: 43015005 }],
    appState: 'foreground',
    openedAt: NOW - 120_000,
    seenAt: NOW - 30_000,
    receivedAt: NOW - 30_000,
    ...over,
  });

  it('live: refs, selection and the agent note; no device id or text', () => {
    const c = buildCurrentReading(stored(), false, NOW);
    expect(c).toMatchObject({
      status: 'live', ref: 'John 15', book: 43, book_name: 'John', chapter: 15, translation: 'BSB',
      selected: ['John 15:4–5'], app_state: 'foreground', age_seconds: 30, stale: false, device_label: 'iPhone',
    });
    expect(c.note).toBe('User is reading John 15 (BSB) right now and selected John 15:4–5.');
    expect(c.last_seen_at).toBe(new Date(NOW - 30_000).toISOString());
    expect(Object.keys(c)).not.toContain('device_id');
  });

  it('stale after READING_STALE_AFTER_S, with a confirm-first note', () => {
    const c = buildCurrentReading(stored({ seenAt: NOW - 42 * 60_000, receivedAt: NOW - 42 * 60_000, selected: [] }), false, NOW);
    expect(c.status).toBe('stale');
    expect(c.stale).toBe(true);
    expect(c.note).toContain('Last seen 42 minutes ago — confirm with the user');
    const edge = buildCurrentReading(stored({ seenAt: NOW - READING_STALE_AFTER_S * 1000, receivedAt: NOW }), false, NOW);
    expect(edge.status).toBe('live');
  });

  it("uses the server's received_at when the client clock runs ahead", () => {
    const c = buildCurrentReading(stored({ seenAt: NOW + 4 * 60_000, openedAt: NOW + 3 * 60_000, receivedAt: NOW - 11 * 60_000 }), false, NOW);
    expect(c.status).toBe('stale');
    expect(c.age_seconds).toBe(660);
    expect(c.last_seen_at).toBe(new Date(NOW - 11 * 60_000).toISOString());
    expect(c.opened_at).toBe(c.last_seen_at);
  });

  it('off vs none', () => {
    expect(buildCurrentReading(null, true, NOW)).toMatchObject({ status: 'off', note: expect.stringContaining('turned off sharing what they read') });
    expect(buildCurrentReading(null, false, NOW).status).toBe('none');
  });

  it('formats multi-range selections and background state', () => {
    const c = buildCurrentReading(
      stored({ appState: 'background', selected: [{ start: 43015001, end: 43015001 }, { start: 43015004, end: 43015005 }, { start: 43015007, end: 43015007 }] }),
      false,
      NOW,
    );
    expect(c.selected).toEqual(['John 15:1', 'John 15:4–5', 'John 15:7']);
    expect(c.note).toContain('selected John 15:1, John 15:4–5 and John 15:7.');
    expect(c.note).toContain('background');
  });

  it('humanizes ages', () => {
    expect(humanizeAge(1)).toBe('1 second');
    expect(humanizeAge(61)).toBe('1 minute');
    expect(humanizeAge(7200)).toBe('2 hours');
    expect(humanizeAge(86_400 * 3)).toBe('3 days');
  });
});
