import { beforeEach, describe, expect, it, vi } from 'vitest';

const kept = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../overlay/apps/web/src/bible/desk.ts', () => ({ desk: { setting: async (k: string) => kept.get(k), lastPlace: async () => null, keepSetting: async (k: string, v: unknown) => void kept.set(k, v) } }));
const { back, chapterBeside, go, openAt, openChapter, pick, pickAll, pickedName, secondTo, setLook, setSplit, setTranslation, spans, turn, useRoom } = await import('../overlay/apps/web/src/bible/state.ts');
const now = useRoom.getState;
const first = now();

describe('where you are in the window', () => {
  beforeEach(() => useRoom.setState(first, true));

  it('goes on into the next book, and stops at both ends', () => {
    expect(chapterBeside({ book: 1, chapter: 1 }, -1)).toBeNull();
    expect(chapterBeside({ book: 1, chapter: 50 }, 1)).toEqual({ book: 2, chapter: 1 });
    expect(chapterBeside({ book: 40, chapter: 1 }, -1)).toEqual({ book: 39, chapter: 4 });
    expect(chapterBeside({ book: 66, chapter: 22 }, 1)).toBeNull();
  });
  it('comes back to the page and the verse', () => {
    openChapter(43, 3);
    useRoom.setState({ verse: 16 });
    go({ room: 'journal' });
    openAt(45008028);
    expect(now().where).toEqual({ room: 'bible' });
    back();
    expect(now().where).toEqual({ room: 'journal' });
    back();
    expect(now()).toMatchObject({ where: { room: 'bible' }, spot: { book: 43, chapter: 3 }, verse: 16, trip: { start: 43003016 } });
  });
  it('comes back to where it can be seen, with a talk over it', () => {
    go({ room: 'journal' });
    useRoom.setState({ beside: false });
    const { came } = now();
    back();
    expect(now()).toMatchObject({ where: { room: 'bible' }, beside: true, came: came + 1 });
  });
  it('doesn’t leave a step behind for the room you’re already in', () => {
    go({ room: 'plans' });
    const steps = now().past.length;
    go({ room: 'plans' });
    expect(now().past).toHaveLength(steps);
    // two agents' pages are two places
    go({ room: 'agents', id: 'a' });
    go({ room: 'agents', id: 'b' });
    expect(now().past).toHaveLength(steps + 2);
  });
  it('puts down what was picked when the page turns', () => {
    pickAll([43001001]);
    turn(1);
    expect(now()).toMatchObject({ spot: { book: 43, chapter: 2 }, picked: [], verse: 1 });
  });
  it('never shows the same version twice', () => {
    setLook({ two: true, second: 'KJV' });
    expect(secondTo(now().translation, now().look)).toBe('KJV');
    // asking for the second one makes them change places
    setTranslation('KJV');
    expect([now().translation, secondTo(now().translation, now().look)]).toEqual(['KJV', 'BSB']);
    // and a link can open the one that's already next to it
    useRoom.setState({ translation: 'BSB' });
    expect(secondTo('BSB', now().look)).toBe('KJV');
    setLook({ two: false });
    expect(secondTo('BSB', now().look)).toBeNull();
  });
  it('keeps both sides of the window wide enough', () => {
    setSplit(0.01);
    expect(now().split).toBe(0.3);
    setSplit(2);
    expect(now().split).toBe(0.74);
  });
});

describe('picking verses', () => {
  const all = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => 43015000 + v);
  beforeEach(() => useRoom.setState(first, true));

  it('adds and takes away, in order', () => {
    pick(all[6]!, false, all);
    pick(all[4]!, false, all);
    expect(now().picked).toEqual([all[4], all[6]]);
    pick(all[6]!, false, all);
    expect(now().picked).toEqual([all[4]]);
  });
  it('takes everything between with Shift, both ways', () => {
    pick(all[4]!, false, all);
    pick(all[6]!, true, all);
    expect(now().picked).toEqual(all.slice(4, 7));
    pickAll([all[6]!]);
    pick(all[4]!, true, all);
    expect(now().picked).toEqual(all.slice(4, 7));
  });
  it('takes what’s between by its number, when the first one is only in the other version', () => {
    const kjv = [35, 36, 37, 38, 39, 40].map((v) => 44008000 + v);
    const bsb = kjv.filter((v) => v !== 44008037);
    pick(44008037, false, kjv, true);
    expect(now()).toMatchObject({ picked: [44008037], inSecond: true });
    pick(44008039, true, bsb);
    expect(now()).toMatchObject({ picked: [44008037, 44008038, 44008039], inSecond: false });
  });
  it('puts down the word that was open, and only when something’s picked', () => {
    const word = { word: { verse: all[2]!, off: 4 }, held: { verse: all[2]!, spans: [{ start: 4, end: 9 }] }, side: 'words' as const };
    useRoom.setState(word);
    pickAll([]);
    expect(now()).toMatchObject(word);
    pick(all[5]!, false, all);
    expect(now()).toMatchObject({ word: null, held: null, side: 'words', picked: [all[5]] });
    useRoom.setState(word);
    pickAll([all[6]!]);
    expect(now()).toMatchObject({ word: null, held: null });
  });
  it('names them the way people do', () => {
    expect(spans([43015005, 43015006, 43015007, 43015010])).toEqual([
      { start: 43015005, end: 43015007 },
      { start: 43015010, end: 43015010 },
    ]);
    expect(pickedName([43015005, 43015006, 43015007, 43015010])).toBe('John 15:5–7, 10');
    expect(pickedName([])).toBe('');
  });
});
