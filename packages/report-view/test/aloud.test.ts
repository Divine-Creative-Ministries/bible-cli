import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardPassage, ChapterSound } from '@bible-cli/api-schema';
import { passageSound, player, stretch, verseAt, type Stretch } from '../src/aloud.ts';

const sound: ChapterSound = { url: 'https://audio.example/15.mp3', by: 'Barry Hays', at: [[1, 5.2], [2, 11], [4, 25.4], [5, 40.7]], end: 60 };
const passage = (sounds: Array<ChapterSound | undefined>): CardPassage => ({ ref: 'John 14:31–15:5', start: 43014031, end: 43015005, translation: 'BSB', url: '', chapters: sounds.map((s, i) => ({ book: 43, chapter: 14 + i, parts: [], highlights: [], notes: [], ...(s ? { sound: s } : {}) })) });

describe('what’s played', () => {
  it('is the whole chapter, with its name read out first', () => {
    const all = stretch(sound);
    expect(all).toEqual({ src: 'https://audio.example/15.mp3?from=0', at: sound.at, length: 60 });
    expect([0, 5, 5.1, 12, 24, 59].map((s) => verseAt(all, s))).toEqual([0, 0, 1, 2, 2, 5]);
  });

  it('is some of its verses, up to just before the next one', () => {
    const some = stretch(sound, [2, 3, 4]);
    expect(some.src).toBe('https://audio.example/15.mp3?from=11.0&to=40.6');
    expect(some.at.map(([v]) => v)).toEqual([2, 4]);
    expect(some.length).toBeCloseTo(29.6);
    expect([0, 14.3, 29].map((s) => verseAt(some, s))).toEqual([2, 4, 4]);
    expect(stretch(sound, [5]).src).toBe('https://audio.example/15.mp3?from=40.7&to=60.0');
  });

  it('is one chapter after the other for a passage that runs on, and nothing when one of them has no recording', () => {
    const other = { ...sound, url: 'https://audio.example/14.mp3', at: [[31, 200]] as ChapterSound['at'], end: 212 };
    expect(passageSound(passage([other, sound]))).toMatchObject({ name: 'John 14:31–15:5', by: 'Barry Hays', parts: [{ src: 'https://audio.example/14.mp3?from=200.0&to=212.0' }, { src: 'https://audio.example/15.mp3?from=5.2&to=60.0' }] });
    expect(passageSound(passage([other, undefined]))).toBeNull();
    expect(passageSound(passage([undefined]))).toBeNull();
  });
});

/** Only what the player asks of a real one. */
class Recording extends EventTarget {
  src = '';
  currentTime = 0;
  ended = false;
  tries: string[] = [];
  /** what play() comes to */
  answer: () => Promise<void> = async () => undefined;
  play() {
    this.tries.push(this.src);
    return this.answer();
  }
  pause() {
    this.says('pause');
  }
  says(what: string) {
    this.dispatchEvent(new Event(what));
  }
}
const parts: Stretch[] = [{ src: 'a', at: [[1, 0], [2, 4]], length: 10 }, { src: 'b', at: [[1, 0]], length: 30 }];

describe('the player', () => {
  let recording: Recording;
  let failed: boolean[];
  let changes: Array<string | undefined>;
  let p: ReturnType<typeof player>;
  beforeEach(() => {
    vi.useFakeTimers();
    recording = new Recording();
    failed = [];
    changes = [];
    p = player({ changed: () => void changes.push(p.now()?.how), moved: () => undefined, failed: (never) => void failed.push(never) }, () => recording as unknown as HTMLAudioElement);
  });
  afterEach(() => vi.useRealTimers());

  it('plays right in the tap, holds, and goes on', () => {
    p.press(0, parts);
    expect(recording.tries).toEqual(['a']);
    expect(p.now()).toMatchObject({ which: 0, how: 'wait' });
    recording.says('playing');
    recording.currentTime = 5;
    vi.advanceTimersByTime(100);
    expect(p.now()).toMatchObject({ how: 'on', part: 0, verse: 2, done: 0.125 });
    p.press(0, parts);
    expect(p.now()!.how).toBe('held');
    p.press(0, parts);
    recording.says('playing');
    expect(recording.tries).toEqual(['a', 'a']);
    expect(changes).toEqual(['wait', 'on', 'held', 'wait', 'on']);
  });

  it('goes on into the next chapter, and then it’s over', () => {
    p.press(0, parts);
    recording.says('playing');
    const end = () => {
      recording.ended = true;
      recording.says('pause');
      recording.says('ended');
      recording.ended = false;
    };
    end();
    expect(recording.tries).toEqual(['a', 'b']);
    recording.currentTime = 15;
    recording.says('playing');
    expect(p.now()).toMatchObject({ part: 1, verse: 1, done: 0.625 });
    end();
    expect(p.now()).toBeNull();
    expect(failed).toEqual([]);
  });

  it('plays one thing at a time', () => {
    p.press(0, parts);
    recording.says('playing');
    p.press(1, [parts[1]!]);
    expect(p.now()).toMatchObject({ which: 1, how: 'wait', part: 0 });
    expect(recording.src).toBe('b');
    p.stop();
    expect(p.now()).toBeNull();
    // what the recording still says after that changes nothing
    recording.says('playing');
    expect(p.now()).toBeNull();
  });

  it('can be tried again when it didn’t play, and gives up on a chat where it won’t', async () => {
    p.press(0, parts);
    recording.says('error');
    expect([p.now(), failed]).toEqual([null, [false]]);
    p.press(0, parts);
    recording.says('playing');
    p.stop();
    // it played in between, so this is a first time again. This one never answers
    p.press(0, parts);
    vi.advanceTimersByTime(14_000);
    expect(failed).toHaveLength(1);
    vi.advanceTimersByTime(2000);
    expect(failed).toEqual([false, false]);
    p.press(0, parts);
    recording.says('error');
    expect(failed).toEqual([false, false, true]);
  });

  it('knows at once when it isn’t allowed to, and that holding it isn’t that', async () => {
    recording.answer = () => Promise.reject(Object.assign(new Error(), { name: 'AbortError' }));
    p.press(0, parts);
    p.press(0, parts);
    await vi.advanceTimersByTimeAsync(20_000);
    expect([p.now()!.how, failed]).toEqual(['held', []]);
    recording.answer = () => Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' }));
    p.press(0, parts);
    await vi.advanceTimersByTimeAsync(0);
    expect(failed).toEqual([true]);
  });
});
