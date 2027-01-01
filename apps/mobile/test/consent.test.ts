/** Taking back consent when the gateway can't be reached: a no here at once, honest that agents still have a copy, told as soon as it can be. */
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
const front = vi.hoisted(() => [] as Array<(s: string) => void>);
vi.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
  AppState: { currentState: 'active', addEventListener: (_: string, f: (s: string) => void) => front.push(f) },
}));

import { settings } from '@/data/settings';
import { deleteAllLocalData } from '@/data/user';
import { giveConsent, initLink, linkState, refreshStatus, withdrawConsent, withdrawing } from '@/sync/gateway';

/** What the gateway has on record, and whether it can be reached. */
let record: { consent: boolean };
let up: boolean;
const consentHere = () => {
  const s = linkState.get();
  return s.status === 'linked' ? s.consent : 'not linked';
};

beforeEach(async () => {
  await deleteAllLocalData();
  record = { consent: false };
  up = true;
  kept.set('bible-cli.device-token', 'bcli_dev_x');
  vi.stubGlobal('fetch', async (url: string, init: { method: string; body?: string }) => {
    if (!up) throw new TypeError('Network request failed');
    if (url.endsWith('/app/v1/consent') && init.method === 'PUT') {
      record.consent = (JSON.parse(init.body!) as { granted: boolean }).granted;
      return Response.json({ ok: true });
    }
    if (url.endsWith('/app/v1/status')) return Response.json({ user_display: 'Private account', owner: true, consent: record.consent, other_phones: 0, live: false, sync: false });
    return Response.json({ error: 'not_found' }, { status: 404 });
  });
  await initLink();
  await giveConsent();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('taking back consent', () => {
  it('is told at once when it can be, with nothing left to say', async () => {
    expect(record.consent).toBe(true);
    await withdrawConsent();
    expect(record.consent).toBe(false);
    expect(consentHere()).toBe(false);
    expect(withdrawing.get()).toBe(false);
  });

  it('is a no here right away when the gateway can’t be reached, and says agents still have a copy', async () => {
    up = false;
    await withdrawConsent();
    expect(settings.get().consent).toBeNull();
    expect(consentHere()).toBe(false);
    expect(withdrawing.get()).toBe(true);
    expect(record.consent).toBe(true);
  });

  it('is told when the app comes back to the front', async () => {
    up = false;
    await withdrawConsent();
    up = true;
    front.forEach((f) => f('active'));
    await vi.waitFor(() => expect(record.consent).toBe(false));
    await vi.waitFor(() => expect(withdrawing.get()).toBe(false));
  });

  it('is told by itself while the app stays open', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    up = false;
    await withdrawConsent();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(withdrawing.get()).toBe(true);
    up = true;
    await vi.advanceTimersByTimeAsync(15_000);
    vi.useRealTimers();
    await vi.waitFor(() => expect(record.consent).toBe(false));
    await vi.waitFor(() => expect(withdrawing.get()).toBe(false));
  });

  it('isn’t undone by reading the old yes on record', async () => {
    up = false;
    await withdrawConsent();
    // the no can't be told, but the status can be read
    const real = fetch;
    up = true;
    vi.stubGlobal('fetch', async (url: string, init: { method: string }) => (init.method === 'PUT' ? Promise.reject(new TypeError('Network request failed')) : real(url, init)));
    await refreshStatus();
    expect(record.consent).toBe(true);
    expect(consentHere()).toBe(false);
    expect(withdrawing.get()).toBe(true);
  });

  it('is dropped when consent is given again', async () => {
    up = false;
    await withdrawConsent();
    up = true;
    await giveConsent();
    expect(record.consent).toBe(true);
    expect(withdrawing.get()).toBe(false);
  });
});
