import { expect, it } from 'vitest';
import { passageName } from '@/lib/names';

it('says Psalm for one and Psalms for several', () => {
  expect(passageName(19_119_105)).toBe('Psalm 119:105');
  expect(passageName(19_023_001, 19_023_006)).toMatch(/^Psalm 23/);
  expect(passageName(19_023_000, 19_023_999)).toBe('Psalm 23');
  expect(passageName(19_001_000, 19_003_999)).toBe('Psalms 1–3');
  expect(passageName(43_003_016, 43_003_017)).toBe('John 3:16–17');
});
