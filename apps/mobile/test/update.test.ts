import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readUpdate } from '../src/lib/update';

const file = { build: 12, version: '1.2.0', news: ['One', ' Two ', 'Three', 'Four'], get: 'https://apps.apple.com/app/id6851777419', oldest: 9 };

it('reads what the site says about this kind of phone', () => {
  expect(readUpdate({ ios: file }, 'ios')).toEqual({ build: 12, version: '1.2.0', news: ['One', 'Two', 'Three'], get: file.get, oldest: 9 });
  expect(readUpdate({ ios: file }, 'android')).toBeNull();
  expect(readUpdate({ ios: { ...file, news: undefined, oldest: undefined } }, 'ios')).toMatchObject({ news: [], oldest: 0 });
});

it('takes nothing from a file that is broken or not ours', () => {
  for (const bad of [null, 'x', [], {}, { ios: null }, { ios: [] }]) expect(readUpdate(bad, 'ios')).toBeNull();
  for (const part of [{ build: '12' }, { build: 0 }, { build: 1.5 }, { version: '' }, { version: 3 }, { get: undefined }]) expect(readUpdate({ ios: { ...file, ...part } }, 'ios')).toBeNull();
  // a link that goes anywhere but to a store is never opened
  for (const get of ['https://example.com/app', 'https://apps.apple.com.example.com/app', 'javascript:alert(1)', 'biblecli://note', 'http://apps.apple.com/app', ' x https://apps.apple.com/app']) expect(readUpdate({ ios: { ...file, get } }, 'ios')).toBeNull();
  // and nobody is locked out waiting for a version that isn't there
  expect(readUpdate({ ios: { ...file, oldest: 13 } }, 'ios')!.oldest).toBe(0);
});

// the website isn't in the public repo. It checks its own file there, with `pnpm apps`
const websites = new URL('../../website/public/latest.json', import.meta.url);
it.skipIf(!existsSync(websites))('can read the file the website has now', () => {
  const now = readUpdate(JSON.parse(readFileSync(websites, 'utf8')), 'ios');
  expect(now).toMatchObject({ version: expect.any(String), get: expect.stringMatching(/^(itms-beta|https):/) });
  expect(now!.news).toHaveLength(3);
});
