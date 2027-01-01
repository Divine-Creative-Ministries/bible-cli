import { describe, expect, it } from 'vitest';
import { fineSize, paceOf, sizeOf, timeLeft } from '../src/lib/coming';

describe('something large, on its way', () => {
  it('knows how fast it comes once it has watched for a few seconds', () => {
    const look = paceOf();
    const seen = Array.from({ length: 41 }, (_, i) => look(i * 250, i * 500_000)); // 2 MB a second
    expect(seen[0]).toEqual({ pace: null, moving: false });
    expect(seen[10]!.pace).toBeNull();
    expect(seen[10]!.moving).toBe(true);
    expect(seen[40]!.pace).toBeCloseTo(2, 5);
  });

  it('stops saying it moves when nothing comes, and starts over after', () => {
    const look = paceOf();
    for (let i = 0; i <= 40; i++) look(i * 250, i * 500_000);
    const all = 20_000_000;
    for (let i = 41; i <= 60; i++) look(i * 250, all);
    expect(look(15_250, all)).toEqual({ pace: null, moving: false });
    // a minute later it goes on at half the pace, and the minute isn't counted
    const later = Array.from({ length: 41 }, (_, i) => look(80_000 + i * 250, all + i * 250_000));
    expect(later[40]!.pace).toBeCloseTo(1, 5);
  });

  it('says how long in steps', () => {
    expect([10, 400, 2000, 4100, 40_000].map((mb) => timeLeft(mb, 1))).toEqual(['About a minute left', 'About 7 min left', 'About 35 min left', 'About 1 h left', 'About 11 h left']);
    expect(timeLeft(5400, 1)).toBe('About 1½ h left');
  });

  it('says how large', () => {
    expect([0, 58.4, 949, 4085].map(sizeOf)).toEqual(['1 MB', '58 MB', '949 MB', '4.1 GB']);
    expect([0, 148.9, 1240].map(fineSize)).toEqual(['0 MB', '148 MB', '1.24 GB']);
  });
});
