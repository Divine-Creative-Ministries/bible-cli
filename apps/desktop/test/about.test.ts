/** What goes along with a question to an agent, and when it has. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../overlay/apps/web/src/bible/desk.ts', () => ({ desk: { setting: async () => undefined, keepSetting: async () => undefined, lastPlace: async () => null } }));
const { leaveOut, useTalking, wasSent, withAbout } = await import('../overlay/apps/web/src/bible/about.ts');
const { pickAll, useRoom } = await import('../overlay/apps/web/src/bible/state.ts');

const [room, talking] = [useRoom.getState(), useTalking.getState()];
const about = (sent: string) => /<reading ref="([^"]*)"/.exec(sent)?.[1] ?? null;
const board = { key: 'q1 Romans 8:28', ref: 'Romans 8:28', translation: 'BSB', question: 'What is “good” here?', verses: [45008028] };

describe('the passage that goes along', () => {
  beforeEach(() => {
    useRoom.setState({ ...room, ready: true }, true);
    useTalking.setState(talking, true);
  });

  it('is told once, when it’s there', () => {
    pickAll([43003016]);
    expect(about(withAbout('t', 'Why?'))).toBe('John 3:16');
    // it didn't get through, so it goes along again
    expect(about(withAbout('t', 'Why?'))).toBe('John 3:16');
    wasSent('t');
    expect(withAbout('t', 'And then?')).toBe('And then?');
    pickAll([43003017]);
    expect(about(withAbout('t', 'And this?'))).toBe('John 3:17');
    // another talk hasn't been told anything
    expect(about(withAbout('u', 'Why?'))).toBe('John 3:17');
  });
  it('is the one that went, whatever’s been picked since', () => {
    pickAll([43003016]);
    withAbout('t', 'Why?');
    pickAll([43003017]);
    wasSent('t');
    expect(useTalking.getState().told.t).toBe('John 3:16 BSB');
  });
  it('starts with the question from the board, until that’s been said', () => {
    useTalking.setState({ pinned: { t: board } });
    expect(about(withAbout('t', 'Go on'))).toBe('Romans 8:28');
    expect(withAbout('t', 'Go on')).toContain('What is “good” here?');
    wasSent('t');
    expect(useTalking.getState().pinned).toEqual({});
    expect(about(withAbout('t', 'And here?'))).toBe('John 1');
  });
  it('goes back to the page when the question is left out', () => {
    useTalking.setState({ pinned: { t: board, u: board } });
    leaveOut('t', board);
    expect(about(withAbout('t', 'Hello'))).toBe('John 1');
    expect(Object.keys(useTalking.getState().pinned)).toEqual(['u']);
    leaveOut('t', { key: 'John 1 BSB', ref: 'John 1', translation: 'BSB' });
    expect(withAbout('t', 'Hello')).toBe('Hello');
    pickAll([43001001]);
    expect(about(withAbout('t', 'Hello'))).toBe('John 1:1');
  });
});
