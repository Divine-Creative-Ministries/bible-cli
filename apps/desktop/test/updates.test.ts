/** Newer versions of the app: when one comes, when nothing is said, and what somebody who asks is told. */
import { describe, expect, it, vi } from 'vitest';
import { makeUpdates, newer, type Needs, type Updater } from '../main/updates.ts';

const FEED = 'https://biblecli.org/desktop/mac-arm64.json';
function setup(newest: unknown, more: Partial<Needs> = {}) {
  const heard = new Map<string, (e: Error) => void>();
  const updater = { setFeedURL: vi.fn(), checkForUpdates: vi.fn(), on: (event: string, f: (e: Error) => void) => void heard.set(event, f) };
  const said: string[] = [];
  const told = vi.fn((says?: string) => void (says && said.push(says)));
  const fetch = vi.fn(async () => ({ ok: true, json: async () => newest }));
  const updates = makeUpdates({ version: '0.2.0', feed: FEED, updater: updater as Updater, off: async () => false, fetch, told, ...more });
  return { updates, updater, said, told, fetch, happens: (event: string) => heard.get(event)!(new Error('no')) };
}

describe('a newer version', () => {
  it('is counted by its numbers, and only a version is one', () => {
    expect(newer('0.10.0', '0.9.9')).toBe(true);
    expect(newer('1.0.0', '0.9.9')).toBe(true);
    for (const not of ['0.2.0', '0.1.9', '', 'latest', '0.3', '0.3.0-beta', '0.3.0 ']) expect(newer(not, '0.2.0'), not).toBe(false);
  });
  it('comes by itself, and then waits for a restart', async () => {
    const { updates, updater, said, happens } = setup({ version: '0.2.1', url: 'https://example.org/a.zip' });
    await updates.look();
    expect(updater.setFeedURL).toHaveBeenCalledWith({ url: FEED });
    expect(updates.now()).toEqual({ is: 'coming', version: '0.2.1' });
    await updates.look();
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
    happens('update-downloaded');
    expect(updates.now()).toEqual({ is: 'ready', version: '0.2.1' });
    await updates.look();
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
    expect(said).toEqual([]); // nobody asked
  });
  it('can be had from our site when it can’t be put in place here', async () => {
    const mac = setup({ version: '0.2.1' });
    await mac.updates.look();
    mac.happens('error');
    expect(mac.updates.now()).toEqual({ is: 'out', version: '0.2.1' });
    const other = setup({ version: '0.2.1' }, { updater: null });
    await other.updates.look();
    expect(other.updates.now()).toEqual({ is: 'out', version: '0.2.1' });
  });
  it('isn’t looked for when that’s turned off, until somebody asks', async () => {
    const { updates, fetch } = setup({ version: '0.2.1' }, { off: async () => true });
    await updates.look();
    expect(fetch).not.toHaveBeenCalled();
    await updates.look(true);
    expect(updates.now().is).toBe('coming');
  });
  it('says nothing by itself when there isn’t one, or it can’t be known, and answers who asks', async () => {
    const same = setup({ version: '0.2.0' });
    const broken = setup('<html>');
    const gone = setup(null, { fetch: async () => ({ ok: false, json: async () => null }) });
    const offline = setup(null, { fetch: () => Promise.reject(new Error('offline')) });
    for (const s of [same, broken, gone, offline]) {
      await s.updates.look();
      expect(s.told).not.toHaveBeenCalled();
      await s.updates.look(true);
      expect(s.updates.now()).toEqual({ is: 'current', version: null });
      expect(s.updater.checkForUpdates).not.toHaveBeenCalled();
    }
    expect(same.said).toEqual(['You have the newest version, 0.2.0.']);
    for (const s of [broken, gone, offline]) expect(s.said[0]).toMatch(/couldn’t be checked/);
  });
});
