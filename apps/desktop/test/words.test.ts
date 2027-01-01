import { describe, expect, it } from 'vitest';
import { inSettings } from '../overlay/apps/web/src/bible/engine.ts';
import { ourKeys } from '../overlay/apps/web/src/bible/keys.ts';
import { anchorsIn, refsIn } from '../overlay/apps/web/src/bible/refs.ts';
import { bibleStep } from '../overlay/apps/web/src/bible/steps.ts';

const found = (text: string) => refsIn(text).map((r) => [text.slice(r.at, r.end), r.start, r.stop]);

describe('references in what’s written', () => {
  it('finds them, however they’re written', () => {
    expect(found('John says it in John 1:29 and again in 1 John 2:2.')).toEqual([
      ['John 1:29', 43001029, 43001029],
      ['1 John 2:2', 62002002, 62002002],
    ]);
    expect(found('See Isa. 53:4–6 and Gen 22:8-14')).toEqual([
      ['Isa. 53:4–6', 23053004, 23053006],
      ['Gen 22:8-14', 1022008, 1022014],
    ]);
  });
  it('doesn’t take a sentence for one', () => {
    expect(found('Mark 4 boxes, then Job 3. Meet at 10:30, or see Romans.')).toEqual([]);
    expect(found('John 99:99 isn’t there')).toEqual([]);
    expect(found('Ajohn 1:29')).toEqual([]);
  });
  it('reads what a talk says it’s about', () => {
    expect(anchorsIn('John 15:5–7, 10, BSB')).toEqual([
      { start: 43015005, end: 43015007 },
      { start: 43015010, end: 43015010 },
    ]);
    // a whole chapter is everything between its verse 0 and its verse 999
    expect(anchorsIn('Psalm 23, KJV')).toEqual([{ start: 19023000, end: 19023999 }]);
    expect(anchorsIn('nothing at all')).toEqual([]);
  });
});

describe('what of the engine is shown', () => {
  it('keeps three pages of its settings', () => {
    expect(['/settings/providers', '/settings/chat', '/settings/voice'].every(inSettings)).toBe(true);
    expect(['/settings/source-control', '/settings/general', '/settings', '/settings/providers/x'].some(inSettings)).toBe(false);
  });
  it('leaves out the shortcuts for code, and gives the same list back each time', () => {
    const all = ['terminal.toggle', 'diff.toggle', 'chat.new', 'composer.focus', 'composer.branch', 'commandPalette.toggle'].map((command) => ({ command }));
    expect(ourKeys(all).map((k) => k.command)).toEqual(['chat.new', 'composer.focus']);
    expect(ourKeys(all)).toBe(ourKeys(all));
  });
  it('says what our own tools did, and leaves the rest to the engine', () => {
    expect(bibleStep({ toolName: 'mcp__bible__passage', input: { ref: 'John 1:29' } })).toBe('Read John 1:29');
    expect(bibleStep({ toolName: 'bible.passage', input: { ref: 'John 1:29', translation: 'KJV' } })).toBe('Read John 1:29 in the KJV');
    expect(bibleStep({ toolName: 'mcp__other__passage', input: { ref: 'John 1:29' } })).toBeNull();
    expect(bibleStep({ toolName: 'Bash', input: { command: 'ls' } })).toBeNull();
    expect(bibleStep({})).toBeNull();
  });
});
