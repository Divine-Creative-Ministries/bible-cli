import { describe, expect, it } from 'vitest';
import { NOTE_TYPES } from '@bible-cli/api-schema';
import { NOTE_LABEL, noteName, saysTheSame, starred, unmarked } from '../src/noteWords.ts';

describe('a note without its marks', () => {
  it('reads like the words that were written', () => {
    expect(unmarked('## The vine\n\n**Abide** in *me*, and ~~not~~ I in you.\n\n- fruit\n- [ ] more fruit\n1. last')).toBe('The vine\n\nAbide in me, and not I in you.\n\n• fruit\n• more fruit\n1. last');
    expect(unmarked('> “I am the vine” ([John 15](https://example.org/a_b))')).toBe('“I am the vine” (John 15)');
    expect(unmarked('**bold with *italic* in it** and __more__ of _it_')).toBe('bold with italic in it and more of it');
    expect(unmarked('One\n\n---\n\nTwo')).toBe('One\n\nTwo');
  });
  it('leaves alone what isn’t a mark', () => {
    for (const same of ['2 * 3 * 4 = 24', 'the snake_case_name', '#1 thing', 'v. 5 ** see note', 'a - b', '5* hotel*', 'μένω, ἐν ἐμοὶ', 'בְּרֵאשִׁית']) expect(unmarked(same)).toBe(same);
  });
});

describe('underscores', () => {
  it('become stars, which mean the same', () => {
    expect(starred('_one_ and __two__, a _b **c** d_')).toBe('*one* and **two**, a *b **c** d*');
  });
  it('stay where they’re part of a word or a gap to fill in', () => {
    for (const same of ['snake_case_name', 'Name: ______', 'a _ b _ c', '\\_literal\\_']) expect(starred(same)).toBe(same);
  });
});

describe('the same words', () => {
  it('don’t mind how they’re laid out', () => {
    expect(saysTheSame('Abide in me. Bear fruit.', '# Abide\n\n- in me\n- **Bear** fruit')).toBe(true);
    expect(saysTheSame('1. one\n2. two', '3. one\n4. two')).toBe(true);
    expect(saysTheSame('Ἐν ἀρχῇ', '*Ἐν ἀρχῇ*')).toBe(true);
  });
  it('do mind a missing one', () => {
    expect(saysTheSame('| a | b |\n|---|---|\n| 1 | 2 |', '| a | b |')).toBe(false);
    expect(saysTheSame('AT&amp;T', 'AT&T')).toBe(false);
  });
});

it('has a name for every kind of note', () => {
  for (const t of NOTE_TYPES) expect(NOTE_LABEL[t]).toBeTruthy();
});

describe('a note’s name', () => {
  it('is its title, or how it begins', () => {
    expect(noteName({ title: ' The vine ', body_md: 'Abide' })).toBe('The vine');
    expect(noteName({ title: null, body_md: '## Sunday\n\nAbide' })).toBe('Sunday');
    expect(noteName({ title: '', body_md: '- **stay** in his words\n- bear fruit' })).toBe('stay in his words');
  });
  it('stops at a whole word when it’s long', () => {
    expect(noteName({ title: null, body_md: 'Sunday on the vine abide means stay three things stay in his words' })).toBe('Sunday on the vine abide means stay three things stay in his…');
  });
});
