/** Sharing by link, against an account that keeps only what a real one gets: locked boxes and locked labels. */
import type { SharedPush } from '@bible-cli/api-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Study = typeof import('../src/index.ts');
type Links = ReturnType<Study['ownLinks']>;

/** What the account holds, for all of somebody's devices. */
class Account {
  held = new Map<string, { box: string; label?: string | null; at: number }>();
  down = false;
  private n = 0;
  api = async <T,>(method: string, path: string, body?: unknown): Promise<T> => {
    if (this.down) throw Object.assign(new Error('Can’t reach Bible CLI.'), { status: null });
    const id = path.split('/shared-links')[1]!.slice(1);
    if (method === 'GET') return { links: [...this.held].map(([x, l]) => ({ id: x, label: l.label, created_at: l.at, updated_at: l.at })) } as T;
    if (method === 'POST') {
      const made = `lnk_${++this.n}`;
      this.held.set(made, { ...(body as SharedPush), at: this.n });
      return { id: made } as T;
    }
    if (!this.held.has(id)) throw Object.assign(new Error('Not found'), { status: 404 });
    if (method === 'DELETE') this.held.delete(id);
    else this.held.set(id, { ...(body as SharedPush), at: ++this.n });
    return { id } as T;
  };
}

let account: Account;
let key: string;
/** One of somebody's devices, with a study of its own. */
async function device(lent: Partial<import('../src/index.ts').LinksLent> = {}) {
  vi.resetModules();
  const study = await import('../src/index.ts');
  const { nodeHost } = await import('../src/node.ts');
  study.setHost(nodeHost(':memory:'));
  key ||= study.newKey();
  const changed = vi.fn();
  const links: Links = study.ownLinks({ api: account.api, on: () => true, ensure: async () => undefined, studyKey: () => key, refuse: (says, code) => Object.assign(new Error(says), { code }), changed, ...lent });
  const note = (title: string, body_md = 'Remaining comes before fruit.') => study.saveNote({ title, body_md, type: 'journal', anchors: [], agent_visible: true });
  /** what somebody who has the link would read */
  const open = (url: string) => {
    const [address, k] = url.split('#') as [string, string];
    const box = account.held.get(address.split('/').at(-1)!)?.box;
    return box ? study.openShared(k, box) : null;
  };
  return { study, links, note, open, changed };
}
beforeEach(() => {
  account = new Account();
  key = '';
});

describe('sharing by link', () => {
  it('puts up a copy only the link opens, and keeps the link when it’s shared again', async () => {
    const { study, links, note, open } = await device();
    const id = await note('Abide');
    const url = await links.share('note', id, 'KJV');
    expect(url).toMatch(/^https:\/\/biblecli\.org\/shared\/note\/lnk_1#[\w-]{43}$/);
    expect(open(url)).toMatchObject({ kind: 'note', title: 'Abide', translation: 'KJV' });
    expect(JSON.stringify([...account.held])).not.toMatch(/Abide|Remaining/);

    await study.saveNote({ id, title: 'Abide', body_md: 'And joy.', type: 'journal', anchors: [], agent_visible: true });
    expect(open(url)).toMatchObject({ body_md: 'Remaining comes before fruit.' });
    expect(await links.share('note', id, 'KJV')).toBe(url);
    expect(open(url)).toMatchObject({ body_md: 'And joy.' });
    expect(account.held.size).toBe(1);
  });

  it('makes an account first when there’s none, and doesn’t when there’s nothing to share', async () => {
    const ensure = vi.fn(async () => undefined);
    const { links, note } = await device({ ensure });
    await expect(links.share('note', await note('', ''), 'BSB')).rejects.toMatchObject({ code: 'empty' });
    expect(ensure).not.toHaveBeenCalled();
    await links.share('note', await note('Abide'), 'BSB');
    expect(ensure).toHaveBeenCalledOnce();
  });

  it('gives a new link once another device has stopped the old one', async () => {
    const { links, note, open } = await device();
    const id = await note('Abide');
    const old = await links.share('note', id, 'BSB');
    account.held.clear();
    const url = await links.share('note', id, 'BSB');
    expect(url).not.toBe(old);
    expect(url.split('#')[1]).not.toBe(old.split('#')[1]);
    expect(open(url)).toMatchObject({ title: 'Abide' });
    expect(Object.keys(links.owns())).toEqual(['lnk_2']);
  });

  it('can’t be shared when it’s too long, and nothing goes up', async () => {
    const { links, note } = await device();
    // words that can’t be made shorter
    const long = Array.from({ length: 120_000 }, () => Math.random().toString(36).slice(2)).join(' ');
    await expect(links.share('note', await note('Long', long), 'BSB')).rejects.toMatchObject({ code: 'too_long' });
    expect(account.held.size).toBe(0);
  });
});

describe('the list on your devices', () => {
  it('says on another device what each one is, with the link itself', async () => {
    const mine = await device();
    const url = await mine.links.share('note', await mine.note('Abide'), 'BSB');
    const other = await device();
    await other.links.load();
    expect(other.study.listOf(other.links.owns(), other.links.listed()!)).toEqual([{ id: 'lnk_1', at: 1, own: expect.objectContaining({ kind: 'note', title: 'Abide' }), url }]);
  });

  it('still lists one it can’t read the name of, so it can be stopped', async () => {
    const mine = await device();
    await mine.links.share('note', await mine.note('Abide'), 'BSB');
    const locked = await device({ studyKey: () => null });
    await locked.links.load();
    expect(locked.study.listOf(locked.links.owns(), locked.links.listed()!)).toEqual([{ id: 'lnk_1', at: 1, own: null, url: null }]);
    await locked.links.stop('lnk_1');
    expect(account.held.size).toBe(0);
    expect(locked.links.listed()).toEqual([]);
  });

  it('drops the ones stopped elsewhere, and is newest first', async () => {
    const { links, note } = await device();
    const [a] = [await links.share('note', await note('One'), 'BSB'), await links.share('note', await note('Two'), 'BSB'), await links.share('note', await note('Three'), 'BSB')];
    account.held.delete(a!.split('#')[0]!.split('/').at(-1)!);
    await links.load();
    expect(links.listed()!.map((l) => links.owns()[l.id]!.title)).toEqual(['Three', 'Two']);
    expect(Object.keys(links.owns())).toHaveLength(2);
  });

  it('is empty, and asks nobody, without an account', async () => {
    const { links } = await device({ on: () => false });
    account.down = true;
    await links.load();
    expect(links.listed()).toEqual([]);
  });

  it('only says something changed when it did', async () => {
    const { links, note, changed } = await device();
    await links.read();
    expect(changed).not.toHaveBeenCalled();
    await links.share('note', await note('Abide'), 'BSB');
    changed.mockClear();
    await links.read();
    await links.read();
    expect(changed).not.toHaveBeenCalled();
  });
});

describe('an answer that comes late', () => {
  /** the account answers, and it's a while before that gets here */
  const slowly = () => {
    let arrive = () => {};
    const api: Account['api'] = async (method, path, body) => {
      const said = await account.api<never>(method, path, body);
      if (method === 'GET') await new Promise<void>((ok) => (arrive = ok));
      return said;
    };
    return { api, arrive: async (then: Promise<unknown>) => (arrive(), then) };
  };
  it('doesn’t bring back a link you stopped meanwhile', async () => {
    const { api, arrive } = slowly();
    const { links, note } = await device({ api });
    await links.share('note', await note('Abide'), 'BSB');
    const asked = links.load();
    await vi.waitFor(() => expect(Object.keys(links.owns())).toEqual(['lnk_1']));
    await new Promise((r) => setTimeout(r, 20));
    await links.stop('lnk_1');
    await arrive(asked);
    expect(links.owns()).toEqual({});
    expect(links.listed()).toEqual([]);
  });
  it('isn’t taken for the account this device has gone to since', async () => {
    const { api, arrive } = slowly();
    const { links, note } = await device({ api });
    await links.share('note', await note('Abide'), 'BSB');
    const asked = links.load();
    await new Promise((r) => setTimeout(r, 20));
    await links.forget();
    account = Object.assign(account, { held: new Map() });
    const done = arrive(asked);
    await new Promise((r) => setTimeout(r, 20));
    await arrive(done);
    expect(links.owns()).toEqual({});
    expect(links.listed()).toEqual([]);
  });
});

describe('what you delete', () => {
  it('is known to be shared from another device before anybody opens the list', async () => {
    const phone = await device();
    const id = await phone.note('Abide');
    await phone.links.share('note', id, 'BSB');
    const desk = await device();
    expect(desk.links.owns()).toEqual({});
    await desk.links.tend();
    expect(desk.links.owns()).toMatchObject({ lnk_1: { kind: 'note', of: id, title: 'Abide' } });
    // and it isn't stopped for not having reached this one yet
    expect(account.held.size).toBe(1);
  });
  it('isn’t shared any more', async () => {
    const { study, links, note } = await device();
    const [gone, stays] = [await note('One'), await note('Two')];
    await links.share('note', gone, 'BSB');
    await links.share('note', stays, 'BSB');
    await links.tend();
    expect(account.held.size).toBe(2);
    await study.deleteNote(gone);
    await links.tend();
    expect([...account.held.keys()]).toEqual(['lnk_2']);
  });

  it('is stopped later when it can’t be told now', async () => {
    const { study, links, note } = await device();
    const id = await note('One');
    await links.share('note', id, 'BSB');
    await study.deleteNote(id);
    account.down = true;
    await links.tend();
    expect(Object.keys(links.owns())).toEqual(['lnk_1']);
    account.down = false;
    await links.tend();
    expect(account.held.size).toBe(0);
  });

  it('isn’t taken for deleted on a device it hasn’t reached yet', async () => {
    const mine = await device();
    await mine.links.share('note', await mine.note('Abide'), 'BSB');
    const other = await device();
    await other.links.load();
    await other.links.tend();
    expect(account.held.size).toBe(1);
  });
});

describe('another account', () => {
  it('doesn’t get the last one’s links, and those stay up', async () => {
    const { links, note } = await device();
    await links.share('note', await note('Abide'), 'BSB');
    await links.load();
    await links.forget();
    expect(links.owns()).toEqual({});
    expect(links.listed()).toBeNull();
    expect(account.held.size).toBe(1);
  });

  it('is noticed when another program on this computer wrote it down', async () => {
    const { study, links, note } = await device();
    const id = await note('Abide');
    await links.share('note', id, 'BSB');
    await study.kvSet('sharedLinks', {});
    await links.moved();
    expect(links.owns()).toEqual({});
    expect(links.listed()).toBeNull();
  });
});

describe('a link to something deleted', () => {
  it('says it still opens when the account couldn’t be told, and stops when it can', async () => {
    const { study, links, note } = await device();
    const [id, kept] = [await note('Abide'), await note('Joy')];
    await links.share('note', id, 'BSB');
    await links.share('note', kept, 'BSB');
    expect(await links.stillUp()).toEqual([]);
    await study.deleteNote(id);
    account.down = true;
    await links.tend();
    expect(await links.stillUp()).toMatchObject([{ of: id, title: 'Abide' }]);
    account.down = false;
    await links.tend();
    expect(await links.stillUp()).toEqual([]);
    expect([...account.held.keys()]).toEqual(['lnk_2']);
  });

  it.each([
    ['deleted', async (study: Study, id: string) => study.deleteNote(id)],
    ['erased for good', async (study: Study, id: string) => (await study.deleteNote(id), study.deleteForGood([{ kind: 'note', id }]))],
  ])('stops too when another device shared it, and it was %s here before this one had heard of the link', async (_, gone) => {
    const mine = await device();
    const id = await mine.note('Abide');
    await mine.links.share('note', id, 'BSB');
    const sent = await mine.study.collectSync(key);
    const other = await device();
    await other.study.applySync(key, sent);
    await gone(other.study, id);
    await other.links.tend();
    expect(account.held.size).toBe(0);
  });

  it('leaves one alone that’s to something this device hasn’t been sent yet', async () => {
    const mine = await device();
    await mine.links.share('note', await mine.note('Abide'), 'BSB');
    const other = await device();
    await other.links.tend();
    expect(await other.links.stillUp()).toEqual([]);
    expect(account.held.size).toBe(1);
  });
});
