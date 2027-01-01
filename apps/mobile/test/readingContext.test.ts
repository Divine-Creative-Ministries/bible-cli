/** When the page you're on leaves the phone: never before you've agreed that agents may read your study, and not a moment after you take that back. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const kept = vi.hoisted(() => {
  process.env.EXPO_PUBLIC_GATEWAY_URL = 'https://gateway.test';
  return new Map<string, string>();
});
vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 0,
  getItemAsync: async (k: string) => kept.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void kept.set(k, v),
  deleteItemAsync: async (k: string) => void kept.delete(k),
}));
vi.mock('expo-device', () => ({ modelName: 'iPhone' }));
// the Bible itself isn't needed: only which page is open
vi.mock('@/data/bible', () => ({ verseTexts: async () => [] }));
const front = vi.hoisted(() => [] as Array<(s: string) => void>);
vi.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
  AppState: { currentState: 'active', addEventListener: (_: string, f: (s: string) => void) => front.push(f) },
}));

type Page = { book: number; chapter: number };
/** What the gateway has: your yes, and every page it was told. */
let record: { consent: boolean };
let told: Page[];
/** whether the gateway had heard a yes when each page came */
let early: number;
let up: boolean;
let app: typeof import('@/sync/readingContext') & typeof import('@/sync/gateway') & typeof import('@/data/settings');

const settle = () => vi.advanceTimersByTimeAsync(3000);
const turnTo = async (chapter: number) => {
  app.updateSettings({ position: { ...app.settings.get().position, book: 43, chapter } });
  await settle();
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  front.length = 0;
  record = { consent: false };
  told = [];
  early = 0;
  up = true;
  kept.set('bible-cli.device-token', 'bcli_dev_x');
  vi.stubGlobal('fetch', async (url: string, init: { method: string; body?: string }) => {
    if (!up) throw new TypeError('Network request failed');
    const body = init.body ? JSON.parse(init.body) : null;
    if (url.endsWith('/app/v1/reading-context') && init.method === 'PUT') {
      if (!record.consent) early++;
      told.push({ book: body.book, chapter: body.chapter });
      return Response.json({ ok: true, accepted: record.consent, received_at: Date.now() });
    }
    if (url.endsWith('/app/v1/reading-context')) return Response.json({ ok: true });
    if (url.endsWith('/app/v1/consent')) {
      record.consent = body.granted;
      return Response.json({ ok: true });
    }
    if (url.endsWith('/app/v1/status')) return Response.json({ user_display: 'Private account', owner: true, consent: record.consent, other_phones: 0, live: false, sync: false });
    return Response.json({ error: 'not_found' }, { status: 404 });
  });
  app = { ...(await import('@/sync/gateway')), ...(await import('@/data/settings')), ...(await import('@/sync/readingContext')) };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The app opening, on an account that may already have your yes. */
async function open(yes = false) {
  record.consent = yes;
  await app.initLink();
  await app.startReadingContext();
  await settle();
}

describe('the page you’re on', () => {
  it('goes nowhere until you agree, however much you read', async () => {
    await open();
    await turnTo(15);
    await turnTo(16);
    front.forEach((f) => f('background'));
    front.forEach((f) => f('active'));
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(told).toEqual([]);
    expect(app.shareStatus.get().state).toBe('waiting');
  });

  it('is sent as soon as you agree, and not before the gateway knows', async () => {
    await open();
    await turnTo(15);
    await app.giveConsent();
    await settle();
    expect(told.at(-1)).toEqual({ book: 43, chapter: 15 });
    expect(early).toBe(0);
    expect(app.shareStatus.get().state).toBe('synced');
    await turnTo(16);
    expect(told.at(-1)).toEqual({ book: 43, chapter: 16 });
  });

  it('stops when you take it back, even if the gateway can’t be told yet', async () => {
    await open(true);
    await turnTo(15);
    const before = told.length;
    expect(before).toBeGreaterThan(0);
    up = false;
    await app.withdrawConsent();
    await turnTo(16);
    up = true;
    record.consent = true; // it hasn't heard
    await turnTo(17);
    expect(told).toHaveLength(before);
    expect(app.shareStatus.get().state).toBe('waiting');
  });

  it('starts when you agreed on another of your devices', async () => {
    await open();
    await turnTo(15);
    record.consent = true;
    await app.refreshStatus();
    await settle();
    expect(told).toEqual([{ book: 43, chapter: 15 }]);
  });

  it('stops when it was taken back on another of your devices', async () => {
    await open(true);
    record.consent = false;
    await app.refreshStatus();
    const before = told.length;
    await turnTo(20);
    expect(told).toHaveLength(before);
  });

  it('still isn’t sent once you’ve agreed if you turned sharing off, until you turn it on', async () => {
    await open(true);
    await app.setSharing(false);
    const before = told.length;
    await turnTo(15);
    expect(told).toHaveLength(before);
    expect(app.shareStatus.get().state).toBe('off');
    await app.setSharing(true);
    await settle();
    expect(told.at(-1)).toEqual({ book: 43, chapter: 15 });
  });

  it('says nothing is shared if your yes is taken back while a page is on its way', async () => {
    await open(true);
    const reply = globalThis.fetch;
    let arrive!: () => void;
    const slow = new Promise<void>((r) => (arrive = r));
    vi.stubGlobal('fetch', async (url: string, init: { method: string }) => {
      if (url.endsWith('/app/v1/reading-context') && init.method === 'PUT') await slow;
      return reply(url, init as RequestInit);
    });
    await turnTo(15);
    expect(app.shareStatus.get().state).toBe('sending');
    await app.withdrawConsent();
    arrive();
    await settle();
    expect(app.shareStatus.get().state).toBe('waiting');
  });
});
