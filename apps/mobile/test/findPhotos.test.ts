import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FINDS } from '@bible-cli/finds';

describe('the photos in the app', () => {
  it('are both there for every find, and there are no others', () => {
    // read as words: outside Metro nothing can be required from a photo
    const file = readFileSync(new URL('../src/data/findPhotos.ts', import.meta.url), 'utf8');
    const row = (id: string) => `  '${id}': { photo: require('@bible-cli/finds/photos/${id}.webp'), small: require('@bible-cli/finds/small/${id}.webp') },`;
    expect(file.split('\n').filter((l) => l.includes('require('))).toEqual(FINDS.map((f) => row(f.id)));
  });
});
