import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('window', { bible: { ask: async () => ({ ok: null }), news: () => () => undefined }, addEventListener: () => undefined });
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
vi.stubGlobal('Audio', class { addEventListener() {} });
let message: typeof import('../src/frame/ask.tsx').message;
let wordAt: typeof import('~/bible/Listening').wordAt;
beforeAll(async () => {
  ({ message } = await import('../src/frame/ask.tsx'));
  ({ wordAt } = await import('~/bible/Listening'));
});

describe('what’s sent to an AI', () => {
  const john = { ref: 'John 3:16', translation: 'BSB', question: '', passage: 'For God so loved the world', connected: false, kept: false };
  it('gives it the words, when it can’t look them up', () => {
    expect(message(john)).toBe('Let’s study John 3:16 (BSB).\n\nFor God so loved the world');
    expect(message({ ...john, question: ' Who is “the world”? ' })).toBe('Let’s study John 3:16 (BSB).\nMy question: Who is “the world”?\n\nFor God so loved the world');
  });
  it('sends one that’s connected to Bible CLI for them', () => {
    const said = message({ ...john, connected: true });
    expect(said).toContain('Use Bible CLI to look it up.');
    expect(said).not.toContain('so loved');
  });
  it('asks before it saves an answer to one of your questions', () => {
    expect(message({ ...john, question: 'Why at night?', kept: true, connected: true })).toMatch(/^A question from my Bible CLI Questions board \(on John 3:16, BSB\).*ask before saving.*\nMy question: Why at night\?/);
  });
  it('is only your question when there’s nothing it’s about', () => {
    expect(message({ ref: '', translation: 'BSB', question: 'What is a cubit?', passage: '', connected: false, kept: false })).toBe('What is a cubit?');
  });
});

describe('the word being said', () => {
  const starts = [0.4, 0.9, 0.9, 1.5];
  it.each([[0, -1], [0.4, 0], [0.89, 0], [0.9, 2], [1.4, 2], [99, 3]])('at %s seconds it’s word %s', (at, word) => expect(wordAt(starts, at)).toBe(word));
  it('is none when there are no times', () => expect(wordAt([], 5)).toBe(-1));
});
