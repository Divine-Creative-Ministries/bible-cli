import { expect, it } from 'vitest';
import { goOn, later } from '../src/lib/later';

it('a link opened before the app is set up waits, and goes once', () => {
  let went = 0;
  later.set(() => (went += 1));
  expect(went).toBe(0);
  expect(goOn()).toBe(true);
  expect(went).toBe(1);
  expect(goOn()).toBe(false);
  expect(went).toBe(1);
});
