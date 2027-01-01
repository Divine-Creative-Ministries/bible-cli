import { describe, expect, it } from 'vitest';
import { tidyPassage } from '../src/tidy.ts';

describe('verses read one after the other', () => {
  it('keep what stands between them, and are tidied where they start and end', () => {
    expect(tidyPassage(['to put it in writing as follows:', '“This is what Cyrus king of Persia says: ‘The LORD has given me all the kingdoms of the earth.'])).toEqual(['to put it in writing as follows:', '“This is what Cyrus king of Persia says: ‘The LORD has given me all the kingdoms of the earth.”']);
    expect(tidyPassage(['He said, “Go', 'and wash.”', 'So he went;'])).toEqual(['He said, “Go', 'and wash.”', 'So he went']);
  });
  it('leave no mark that opened before them or closes after', () => {
    expect(tidyPassage(['Go in peace;', 'your faith has saved you.”'])).toEqual(['Go in peace;', 'your faith has saved you.']);
    expect(tidyPassage([])).toEqual(['']);
  });
});
