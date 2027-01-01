import { readdirSync, readFileSync } from 'node:fs';
import { FINDS } from '@bible-cli/finds';
import { describe, expect, it } from 'vitest';

const at = (path: string) => new URL(`../../../packages/finds/${path}`, import.meta.url);

describe('the photos in the window', () => {
  // read as words: what a photo is imported as is up to the bundler
  const file = readFileSync(new URL('../../desktop/overlay/apps/web/src/bible/around/photos.ts', import.meta.url), 'utf8');
  const comes = new Map([...file.matchAll(/^import (\w+) from '@bible-cli\/finds\/(.+)';$/gm)].map(([, name, path]) => [name, path]));

  it('are both there for every find, and there are no others', () => {
    const rows = [...file.matchAll(/^ {2}'(.+)': \{ photo: (\w+), small: (\w+) \},$/gm)].map(([, id, photo, small]) => [id, comes.get(photo!), comes.get(small!)]);
    expect(rows).toEqual(FINDS.map((f) => [f.id, `photos/${f.id}.webp`, `small/${f.id}.webp`]));
    expect(comes.size).toBe(FINDS.length * 2);
  });
  it.each(['photos', 'small'])('are files that exist: %s', (dir) => {
    expect(readdirSync(at(dir)).sort()).toEqual(FINDS.map((f) => `${f.id}.webp`).sort());
  });
});
