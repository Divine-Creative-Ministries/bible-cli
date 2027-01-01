/** Your name and picture, on two devices with a real database each. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncRecord } from '@bible-cli/api-schema';
import { MAX_SYNC_BOX } from '@bible-cli/api-schema';
import { calledBy, initialsOf } from '../src/loginWords.ts';

type Study = typeof import('../src/index.ts');
/** A device of its own: the package keeps one database for each time it's loaded. */
async function device(): Promise<Study> {
  vi.resetModules();
  const s = await import('../src/index.ts');
  const { nodeHost } = await import('../src/node.ts');
  s.setHost(nodeHost(':memory:'));
  await s.userDb();
  return s;
}

let phone: Study;
let laptop: Study;
let key: string;
const later = (s = 1) => vi.setSystemTime(Date.now() + s * 1000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2027, 0, 4, 9) });
  phone = await device();
  laptop = await device();
  key = phone.newKey();
});
afterEach(() => void vi.useRealTimers());

async function send(from: Study, to: Study): Promise<SyncRecord[]> {
  const all = await from.collectSync(key);
  await to.applySync(key, all);
  await from.applySync(key, all);
  return all;
}
const NOBODY = { name: null, photo: null };
const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const other = 'data:image/png;base64,iVBORw0KGgo=';

describe('your name and picture', () => {
  it('are on each of your devices', async () => {
    expect(await phone.profile()).toEqual(NOBODY);
    expect(await phone.keepProfile({ name: '  Ruth\n of  Moab ', photo })).toEqual({ name: 'Ruth of Moab', photo });
    await send(phone, laptop);
    expect(await laptop.profile()).toEqual({ name: 'Ruth of Moab', photo });
    // it's known there now, so it doesn't go back
    expect(await laptop.collectSync(key)).toEqual([]);
  });

  it('change by themselves, and what was changed last is what counts', async () => {
    await phone.keepProfile({ name: 'Ruth', photo });
    await send(phone, laptop);
    later();
    await laptop.keepProfile({ photo: other });
    expect(await laptop.profile()).toEqual({ name: 'Ruth', photo: other });
    later();
    await phone.keepProfile({ name: 'Ruth B.' });
    const [stale, fresh] = [await laptop.collectSync(key), await phone.collectSync(key)];
    await phone.applySync(key, stale);
    await laptop.applySync(key, fresh);
    expect(await phone.profile()).toEqual({ name: 'Ruth B.', photo });
    expect(await laptop.profile()).toEqual({ name: 'Ruth B.', photo });
  });

  it('can be taken away again, everywhere', async () => {
    await phone.keepProfile({ name: 'Ruth', photo });
    await send(phone, laptop);
    later();
    await laptop.keepProfile({ name: '   ', photo: null });
    await send(laptop, phone);
    expect(await phone.profile()).toEqual(NOBODY);
  });

  it('give way to the ones on the account you move to, and go along when it has none', async () => {
    await laptop.keepProfile({ name: 'Naomi', photo: other });
    later();
    // this one was here last, on an account of its own, and then logs in to Naomi's
    await phone.keepProfile({ name: 'Ruth', photo });
    await phone.forgetSync();
    expect(await phone.profile()).toEqual({ name: 'Ruth', photo });
    await send(phone, laptop);
    await send(laptop, phone);
    expect([await phone.profile(), await laptop.profile()]).toEqual([{ name: 'Naomi', photo: other }, { name: 'Naomi', photo: other }]);
    // a change after moving counts like any other
    later();
    await phone.keepProfile({ name: 'Naomi of Bethlehem' });
    await send(phone, laptop);
    expect((await laptop.profile()).name).toBe('Naomi of Bethlehem');
    const third = await device();
    await phone.forgetSync();
    await third.applySync(key, await phone.collectSync(key));
    expect((await third.profile()).name).toBe('Naomi of Bethlehem');
  });

  it('are only sent when there’s something new in them', async () => {
    await phone.keepProfile({ name: 'Ruth' });
    await send(phone, laptop);
    later();
    await phone.keepProfile({ name: 'Ruth ' });
    expect(await phone.collectSync(key)).toEqual([]);
  });

  it('keep nothing but a small picture', async () => {
    for (const bad of ['https://example.org/me.jpg', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html;base64,PGI+', `${photo}" onerror="x`, `data:image/jpeg;base64,${'A'.repeat(phone.MAX_PHOTO)}`]) expect(await phone.keepProfile({ photo: bad })).toEqual(NOBODY);
    // and the biggest there may be still fits in a record
    const most = `data:image/jpeg;base64,${'A'.repeat(phone.MAX_PHOTO - 23)}`;
    expect((await phone.keepProfile({ name: 'R'.repeat(200), photo: most })).photo).toBe(most);
    expect((await phone.profile()).name).toHaveLength(phone.MAX_NAME);
    const [r] = await phone.collectSync(key);
    expect(r!.box.length).toBeLessThan(MAX_SYNC_BOX);
    expect(await phone.everythingSent(key)).toBe(false);
    await send(phone, laptop);
    expect(await phone.everythingSent(key)).toBe(true);
  });

  it('are left alone when what came can’t be read, and there’s only one of them', async () => {
    const at = Date.now();
    const put = (id: string, x: object) => laptop.applySync(key, [{ k: `profile/${id}`, at, box: laptop.lock(key, `profile/${id}`, at, { ...x, created_at: at }) }]);
    await put('01HZZZZZZZZZZZZZZZZZZZZZZZ', { name: 'Someone else', photo: null });
    expect(await laptop.profile()).toEqual(NOBODY);
    await put(laptop.PROFILE_ID, { name: 7, photo: 'https://example.org/me.jpg' });
    expect(await laptop.profile()).toEqual(NOBODY);
  });

  it('are in a backup, and go with everything else', async () => {
    await phone.keepProfile({ name: 'Ruth', photo });
    expect(await phone.exportAll()).toMatchObject({ profile: [{ id: phone.PROFILE_ID, name: 'Ruth', photo }] });
    await phone.deleteAllLocalData();
    expect(await phone.profile()).toEqual(NOBODY);
  });

  it('aren’t among what agents get', async () => {
    await phone.keepProfile({ name: 'Ruth of Moab', photo });
    await phone.saveNote({ body_md: 'Gleaning', type: 'journal', anchors: [], agent_visible: true });
    // the first time an account hears from this phone, and each time after it
    for (const since of [null, 0]) {
      const sent = JSON.stringify(await phone.collectStudy(since));
      expect(sent).toMatch(/Gleaning/);
      expect(sent).not.toMatch(/Moab|jpeg/);
    }
  });
});

describe('whether all of it is out there', () => {
  const note = (body_md: string) => phone.saveNote({ body_md, type: 'journal', anchors: [], agent_visible: true });
  it('is a no while something here hasn’t gone', async () => {
    expect(await phone.everythingSent(key)).toBe(true);
    await note('In the beginning');
    expect(await phone.everythingSent(key)).toBe(false);
    await send(phone, laptop);
    expect(await phone.everythingSent(key)).toBe(true);
  });
  it('is a no when something is too long to have been sent', async () => {
    const id = await note('x'.repeat(MAX_SYNC_BOX));
    await phone.applySync(key, await phone.collectSync(key));
    expect(await phone.everythingSent(key)).toBe(false);
    later();
    await phone.deleteNote(id);
    await send(phone, laptop);
    expect(await phone.everythingSent(key)).toBe(true);
  });
});

describe('what to call you', () => {
  it('is the name you gave, or your address, and never one Apple made up', () => {
    expect(calledBy('Ruth', 'ruth@example.org')).toBe('Ruth');
    expect(calledBy(null, 'ruth@example.org')).toBe('ruth@example.org');
    expect(calledBy(null, 'k7qf2m9x@privaterelay.appleid.com')).toBeNull();
    expect(calledBy(null, 'Private account ·7F3K')).toBeNull();
    expect(calledBy(undefined, undefined)).toBeNull();
  });
  it('has initials', () => {
    expect(['Ruth', 'Ruth of Moab', 'ruth@example.org', '(Ruth) "Moab"', 'élise', 'Рут М', '路得', '…', null].map(initialsOf)).toEqual(['R', 'RM', 'R', 'RM', 'É', 'РМ', '路', '', '']);
  });
});
