/** Notes that don't fit in what one device can send another: said so, and never sent. */
import { MAX_SYNC_BOX } from '@bible-cli/api-schema';
import { beforeEach, expect, it, vi } from 'vitest';
import { nodeHost } from '../src/node.ts';
import { staysHere, tooLongToSend } from '../src/tooLong.ts';

type Study = typeof import('../src/index.ts');
let s: Study;
beforeEach(async () => {
  vi.resetModules();
  s = await import('../src/index.ts');
  s.setHost(nodeHost(':memory:'));
});
const save = (title: string | null, body_md: string) => s.saveNote({ title, body_md, type: 'journal', anchors: [], agent_visible: true });
const sent = async () => (await s.collectSync(s.newKey())).length;

it('names the ones that stay here, and sends the rest', async () => {
  await save('Abide', 'To stay.');
  await save('All of John', 'word '.repeat(MAX_SYNC_BOX / 5));
  expect(await s.notesTooLong()).toEqual(['All of John']);
  expect(await sent()).toBe(1);
});

it.each(['a', 'λ', 'ש', '🌍'])('says nothing about the longest one that still goes, written in %s', async (letter) => {
  let [fits, not] = [0, MAX_SYNC_BOX];
  while (not - fits > 1) {
    const half = (fits + not) >> 1;
    if (tooLongToSend({ title: null, body_md: letter.repeat(half) })) not = half;
    else fits = half;
  }
  await save(null, letter.repeat(fits));
  expect(await s.notesTooLong()).toEqual([]);
  expect(await sent()).toBe(1);
});

it('doesn’t count one you’ve deleted', async () => {
  const id = await save('All of John', 'word '.repeat(MAX_SYNC_BOX / 5));
  await s.deleteNote(id);
  expect(await s.notesTooLong()).toEqual([]);
});

it('says it in words, for one and for several', () => {
  expect(staysHere(['All of John'])).toContain('“All of John” is too long');
  expect(staysHere(['One', 'Two'])).toContain('2 notes are too long');
});
