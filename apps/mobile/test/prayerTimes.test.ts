import { describe, expect, it } from 'vitest';
import { ALL, daysSaid, dueFor, reminderBody, WEEK, type Reminders } from '@/lib/prayerTimes';

const every = (time: string) => ({ time, days: WEEK });

describe('when a reminder to pray comes', () => {
  it('takes one place in the schedule for every day, and one a day for some days', () => {
    expect(dueFor({ [ALL]: every('07:00') }, [])).toEqual([{ weekday: null, time: '07:00', prayers: [] }]);
    expect(dueFor({ a: { time: '07:00', days: [1, 4] } }, ['a'])).toEqual([
      { weekday: 1, time: '07:00', prayers: ['a'] },
      { weekday: 4, time: '07:00', prayers: ['a'] },
    ]);
  });

  it('brings prayers for the same time together, in the order of the list', () => {
    const r: Reminders = { b: every('07:00'), a: every('07:00'), c: every('21:30') };
    expect(dueFor(r, ['a', 'b', 'c'])).toEqual([
      { weekday: null, time: '07:00', prayers: ['a', 'b'] },
      { weekday: null, time: '21:30', prayers: ['c'] },
    ]);
    // one of them only on Sundays: that day is different, so each day has its own
    const due = dueFor({ ...r, b: { time: '07:00', days: [0] } }, ['a', 'b']);
    expect(due).toHaveLength(7);
    expect(due[0]).toEqual({ weekday: 0, time: '07:00', prayers: ['a', 'b'] });
    expect(due.slice(1).every((d) => d.prayers.join() === 'a')).toBe(true);
  });

  it('never rings twice at one moment, for one prayer and for praying at all', () => {
    expect(dueFor({ [ALL]: every('07:00'), a: every('07:00') }, ['a'])).toEqual([{ weekday: null, time: '07:00', prayers: ['a'] }]);
  });

  it('stops for a prayer that isn’t being prayed any more', () => {
    expect(dueFor({ a: every('07:00'), b: every('07:00') }, ['b'])).toEqual([{ weekday: null, time: '07:00', prayers: ['b'] }]);
    expect(dueFor({ a: every('07:00') }, [])).toEqual([]);
  });

  it('never takes more room when one is answered', () => {
    // every mix of three prayers on these days, at one time
    const some = [WEEK, [0], [1, 2, 3, 4, 5], [0, 6], [2, 4]];
    for (const a of some)
      for (const b of some)
        for (const c of some) {
          const r: Reminders = { a: { time: '07:00', days: a }, b: { time: '07:00', days: b }, c: { time: '07:00', days: c } };
          for (const left of [[], ['a'], ['b'], ['c'], ['a', 'b'], ['a', 'c'], ['b', 'c'], ['a', 'b', 'c']]) expect(dueFor(r, left).length).toBeLessThanOrEqual(dueFor(r, ['a', 'b', 'c']).length);
        }
  });
});

describe('what it says', () => {
  it('names the prayers, and nothing when it’s for praying at all', () => {
    expect(reminderBody(['Mom'])).toBe('Mom');
    expect(reminderBody(['Mom', 'A new job'])).toBe('Mom and A new job');
    expect(reminderBody(['Mom', 'A new job', 'Rain'])).toBe('Mom, A new job and Rain');
    expect(reminderBody(['Mom', 'A new job', 'Rain', 'Peace'])).toBe('Mom, A new job and 2 more');
    expect(reminderBody([])).toBe('Your list is here when you’re ready.');
  });

  it('says the days the way you would', () => {
    expect(daysSaid(WEEK)).toBe('Every day');
    expect(daysSaid([5, 4, 3, 2, 1])).toBe('Weekdays');
    expect(daysSaid([6, 0])).toBe('Weekends');
    expect(daysSaid([1])).toBe('Mondays');
    expect(daysSaid([4, 1])).toBe('Mondays and Thursdays');
    expect(daysSaid([5, 1, 3])).toBe('Mon, Wed and Fri');
    expect(daysSaid([1, 2, 3, 4, 5, 6])).toBe('Every day but Sunday');
    expect(daysSaid([0, 1, 2, 3, 6])).toBe('Every day but Thu and Fri');
  });
});
