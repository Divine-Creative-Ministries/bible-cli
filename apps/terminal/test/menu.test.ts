/** Picking from a list: what the keys do, and what it looks like. */
import { describe, expect, it } from 'vitest';
import { Picker } from '../src/commands/menu.ts';
import { setDepth } from '../src/look/color.ts';
import { hearing } from '../src/screen/keys.ts';

setDepth('none');
const agents = [{ name: 'Claude Code', more: 'has it' }, { name: 'Codex' }, { name: 'Grok' }];
const press = (p: Picker, ...keys: string[]) => keys.map((k) => p.key(k)).at(-1);

describe('a list to pick from', () => {
  it('picks the one you’re on, and goes round at the ends', () => {
    const p = new Picker(agents);
    expect(press(p, 'down', 'down', 'down', 'enter')).toBe('picked');
    expect(p.picked).toEqual([0]);
    press(p, 'up');
    expect(p.picked).toEqual([2]);
    // space is for ticking, and there's nothing to tick here
    expect(press(p, 'space')).toBeNull();
    expect(press(p, 'esc')).toBe('skipped');
  });
  it('ticks several, in the order they’re listed', () => {
    const p = new Picker(agents, [1, 2]);
    press(p, 'down', 'space', 'up', 'space');
    expect(p.picked).toEqual([0, 2]);
    expect(p.lines(60)).toEqual(['› ■ Claude Code   has it', '  □ Codex', '  ■ Grok', '', '↑↓ move · space ticks · Enter goes on · Esc skips']);
  });
  it('keeps to one row each, however narrow the window', () => {
    for (const room of [60, 30, 18, 12]) for (const l of new Picker(agents, [0]).lines(room)) expect(l.length, `${room}: ${l}`).toBeLessThanOrEqual(room);
  });
  it('keeps the one you’re on in sight in a short window, and counts what isn’t', () => {
    const five = ['Claude Code', 'Codex', 'OpenCode', 'Gemini', 'Grok'].map((name) => ({ name }));
    for (const tall of [1, 2, 3, 5, 6, 7, 8]) {
      const p = new Picker(five, [0, 1]);
      for (let i = 0; i < 12; i++) {
        const now = p.lines(40, tall);
        expect(now.length, `${tall} rows`).toBeLessThanOrEqual(tall);
        expect(now.filter((l) => l.startsWith('› ')), `${tall} rows, at ${p.at}`).toEqual([`› ${p.ticked!.has(p.at) ? '■' : '□'} ${five[p.at]!.name}`]);
        // either every one is there, or the last row says how many are, and how many are ticked
        if (tall > 1 && now.length < 6) expect(now.at(-1)).toMatch(new RegExp(`^${p.at + 1} of 5, 2 ticked`));
        press(p, i < 6 ? 'down' : 'up');
      }
    }
    // with room for all of them it looks as it always has
    expect(new Picker(five, [0]).lines(60, 7)).toEqual(new Picker(five, [0]).lines(60));
  });
});
describe('the keyboard', () => {
  it('puts a key together from pieces, and knows Esc on its own', async () => {
    const got: string[] = [];
    const hear = hearing((k) => void got.push(k.name));
    hear(Buffer.from('\x1b['));
    hear(Buffer.from('B\r'));
    hear(Buffer.from('\x1b'));
    await new Promise((r) => setTimeout(r, 60));
    expect(got).toEqual(['down', 'enter', 'esc']);
  });
});
