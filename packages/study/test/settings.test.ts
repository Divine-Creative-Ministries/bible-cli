/** What's kept by name: settings, and where things are up to. */
import { expect, it } from 'vitest';
import { kvGet, kvSet, setHost } from '../src/index.ts';
import { nodeHost } from '../src/node.ts';

it('keeps the last of two values set at once, though the database takes longer over the first', async () => {
  const host = nodeHost(':memory:');
  let slow = 30;
  setHost({
    ...host,
    open: async () => {
      const db = await host.open();
      return {
        ...db,
        runAsync: async (sql, ...args) => {
          const wait = slow;
          slow = Math.max(0, slow - 15);
          await new Promise((r) => setTimeout(r, wait));
          return db.runAsync(sql, ...args);
        },
      };
    },
  });
  await Promise.all([kvSet('keepCopy', false), kvSet('keepCopy', null), kvSet('keepCopy', true)]);
  expect(await kvGet('keepCopy')).toBe(true);
});
