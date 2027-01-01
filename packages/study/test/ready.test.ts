import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { READY_PLANS } from '@bible-cli/api-schema';
import { BOOKS, chapterUnits, parseScope, resolveScope } from '@divine-creative-ministries/bible-core';
import { handPicked, onTo, planHere, planParts, planWords, portionName, startsWith, unitsOn } from '../src/plans.ts';
import { readyAbout, readyDays, readyPlan, readyPlans } from '../src/ready.ts';

const chapterOf = (id: number) => Math.floor(id / 1000);
const every = chapterUnits(resolveScope('bible'));
const isIn = (from: number, to: number) => (u: { start: number }) => u.start >= from * 1e6 && u.start < (to + 1) * 1e6;

/** How often each chapter is read. A divided chapter counts once, when its parts follow on and nothing is left between them. */
function times(units: ReadonlyArray<{ start: number; end: number }>): Map<number, number> {
  const seen = new Map<number, number>();
  const parts = new Map<number, Array<[number, number]>>();
  for (const u of units) {
    for (const c of every.filter((x) => chapterOf(x.start) >= chapterOf(u.start) && chapterOf(x.start) <= chapterOf(u.end))) {
      const key = chapterOf(c.start);
      const from = key === chapterOf(u.start) ? u.start % 1000 : 0;
      const to = key === chapterOf(u.end) ? u.end % 1000 : 999;
      if (from <= 1 && to === 999) seen.set(key, (seen.get(key) ?? 0) + 1);
      else parts.set(key, [...(parts.get(key) ?? []), [from, to]]);
    }
  }
  for (const [key, all] of parts) {
    // read in the plan's order: each part starts where the one before it stopped, and the next time round starts at 1 again
    let next = 1;
    for (const [i, [from, to]] of all.entries()) {
      expect([1, next], `${key} part ${i}`).toContain(Math.max(1, from));
      if (Math.max(1, from) === 1) seen.set(key, (seen.get(key) ?? 0) + 1);
      next = to + 1;
    }
  }
  return seen;
}

describe('plans that are ready', () => {
  it('have a name, a line, and readings for every day', () => {
    expect(readyPlans.map((p) => p.id)).toEqual([...READY_PLANS]);
    expect(Object.fromEntries(readyPlans.map((p) => [p.id, [readyDays(p), planWords(p)]]))).toEqual({
      john: [21, 'John · 1 chapter/day'],
      psalms_in_a_month: [30, 'Two readings a day'],
      gospels_in_a_month: [30, 'Matthew-John · 3 chapters/day'],
      proverbs: [31, 'Proverbs · 1 chapter/day'],
      nt_in_three_months: [87, 'New Testament · 3 chapters/day'],
      bible_in_a_year: [365, 'One reading a day'],
      mcheyne: [365, 'Four readings a day'],
    });
    const days = readyPlans.map(readyDays);
    expect(days).toEqual([...days].sort((a, b) => a - b));
    for (const p of readyPlans) for (const u of p.units()) expect(u.label, p.id).not.toMatch(/title|999|book\d|undefined/);
  });
  it('are never taken for a stretch of the Bible when they aren’t one', () => {
    for (const p of readyPlans) {
      const same = JSON.stringify(p.units()) === JSON.stringify(handPicked(p) ? null : chapterUnits(resolveScope(p.scope)));
      expect(handPicked(p), p.id).toBe(!same);
    }
    // so one about a plan of your own is never said of one of these
    expect(readyPlans.filter((p) => readyAbout(p)).every(handPicked)).toBe(true);
    expect(readyAbout({ scope: 'John' })).toBeNull();
    expect(readyAbout(readyPlan('mcheyne'))).toMatch(/Dundee/);
  });
});

describe('the Bible in a year', () => {
  const units = readyPlan('bible_in_a_year').units();
  it('reads every chapter once, in order, and never two books in a day', () => {
    expect(units).toHaveLength(365);
    let next = 0;
    for (const u of units) {
      expect(u.start).toBe(every[next]!.start);
      while (every[next]!.end !== u.end) next++;
      next++;
      expect(Math.floor(u.start / 1e6)).toBe(Math.floor(u.end / 1e6));
    }
    expect(next).toBe(1189);
  });
  it('goes by its books at a glance', () => {
    expect(planParts({ pace: 1, units })[0]).toMatchObject({ name: 'Genesis', from: 1 });
    expect([1, 2, 365].map((d) => portionName(unitsOn({ pace: 1, units }, d)))).toEqual(['Genesis 1–3', 'Genesis 4–7', 'Revelation 20–22']);
  });
});

describe('the Psalms in a month', () => {
  const p = readyPlan('psalms_in_a_month');
  it('reads each psalm once, morning and evening', () => {
    expect(p.units()).toHaveLength(60);
    const seen = times(p.units());
    expect(seen.size).toBe(150);
    expect([...seen.values()].every((n) => n === 1)).toBe(true);
    const on = (day: number) => unitsOn({ pace: 2, units: p.units() }, day).map((u) => u.label);
    // as the Prayer Book's Psalter has them
    expect(on(1)).toEqual(['Psalms 1–5', 'Psalms 6–8']);
    expect(on(15)).toEqual(['Psalms 75–77', 'Psalms 78']);
    expect(on(24)).toEqual(['Psalms 116–118', 'Psalms 119:1–32']);
    expect(on(30)).toEqual(['Psalms 144–146', 'Psalms 147–150']);
    expect(portionName(unitsOn({ pace: 2, units: p.units() }, 24))).toBe('Psalms 116–118, Psalm 119:1–32');
  });
});

describe('M’Cheyne’s calendar', () => {
  const units = readyPlan('mcheyne').units();
  const printed = readFileSync(new URL('./mcheyne-1842.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(' | '));
  const span = (ref: string) => {
    // he prints "Jude 1" for the chapter, which the parser takes for its first verse
    const [, short] = /^(Obadiah|Philemon|2 John|3 John|Jude) 1$/.exec(ref) ?? [];
    const at = parseScope(short ? `${short} 1:1-end` : ref)[0]!;
    if (short) return [at.start - 1, at.end];
    return [at.start, at.end];
  };
  it('is the one he printed, but for one chapter', () => {
    expect(printed).toHaveLength(365);
    expect(units).toHaveLength(365 * 4);
    const other: string[] = [];
    printed.forEach(([day, ...four], i) => {
      expect(four, day).toHaveLength(4);
      four.forEach((ref, j) => {
        const u = units[i * 4 + j]!;
        const his = ref.includes(' and ') ? null : span(ref);
        if (his?.[0] !== u.start || his[1] !== u.end) other.push(`${day}: ${ref} is ${u.label}`);
      });
    });
    expect(other).toEqual(['Aug 8: Jeremiah 36 and 45 is Jeremiah 36', 'Aug 16: Jeremiah 44 is Jeremiah 44–45']);
  });
  it('never reads the same thing twice in a day', () => {
    for (let i = 0; i < units.length; i += 4) expect(new Set(units.slice(i, i + 4).map((u) => u.start)).size, `day ${i / 4 + 1}`).toBe(4);
  });
  it('reads the New Testament and the Psalms twice, and the rest once', () => {
    const seen = times(units);
    for (const c of every) {
      const twice = isIn(40, 66)(c) || isIn(19, 19)(c);
      expect(seen.get(chapterOf(c.start)), c.label).toBe(twice ? 2 : 1);
    }
    expect(BOOKS).toHaveLength(66);
  });
  it('goes by its days at a glance, since every day is in four books', () => {
    const parts = planParts({ pace: 4, units });
    expect(parts[0]).toEqual({ name: 'Days 1–30', from: 1, to: 30 });
    expect(parts.at(-1)!.to).toBe(365);
  });
  it('leads from one reading to the next, and leaves the last to end the day', () => {
    const p = { pace: 4, units };
    expect(onTo(p, 1, 1001)).toMatchObject({ next: { label: 'Matthew 1' }, at: 1, of: 4 });
    expect(onTo(p, 1, 15001)).toMatchObject({ next: { label: 'Acts 1' }, at: 3, of: 4 });
    expect(onTo(p, 1, 44001)).toBeNull();
    expect(onTo(p, 1, 45001)).toBeNull();
    expect(startsWith(unitsOn(p, 2))).toBe('Genesis 2');
    // a joined reading goes on from its last chapter
    expect(onTo(p, 9, 1009)).toBeNull();
    expect(onTo(p, 9, 1010)).toMatchObject({ next: { label: 'Matthew 9' } });
  });
});

describe('going on to the next reading', () => {
  it('says nothing when it’s only the next chapter', () => {
    const p = { pace: 3, units: chapterUnits(resolveScope('Matthew-John')) };
    expect(onTo(p, 1, 40001)).toBeNull();
    // Matthew 28, Mark 1, Mark 2
    expect(portionName(unitsOn(p, 10))).toBe('Matthew 28, Mark 1–2');
    expect(onTo(p, 10, 40028)).toBeNull();
    expect(startsWith(unitsOn(p, 2))).toBe('Matthew 4–6');
    const psalms = readyPlan('psalms_in_a_month');
    expect(onTo({ pace: 2, units: psalms.units() }, 1, 19005)).toBeNull();
  });

  it('stays with the plan they’re reading by when two have the chapter', () => {
    const four = { plan: { id: 'four', pace: 4, units: readyPlan('mcheyne').units() }, day: 1 };
    const nt = { plan: { id: 'nt', pace: 1, units: chapterUnits(resolveScope('nt')) }, day: 1 };
    const matthew = (by: string | null, going = [four, nt]) => {
      const here = planHere(going, 40001, by);
      return here && [here.its.plan.id, here.to?.next.label ?? 'done'];
    };
    expect(matthew('four')).toEqual(['four', 'Ezra 1']);
    expect(matthew('nt')).toEqual(['nt', 'done']);
    // when nobody has said, the one whose day is done here, and a plan that isn't here counts for nothing
    expect(matthew(null)).toEqual(['nt', 'done']);
    expect(matthew('another')).toEqual(['nt', 'done']);
    expect(matthew('nt', [four])).toEqual(['four', 'Ezra 1']);
    expect(planHere([four, nt], 40002, 'four')).toBeNull();
    // a day that comes back to a chapter is done the first time, and doesn't go round in a circle
    const u = (label: string, start: number, end: number) => ({ label, start, end });
    const round = { plan: { id: 'r', pace: 3, units: [u('Psalm 1:1–3', 19001001, 19001003), u('Mark 1', 41001000, 41001999), u('Psalm 1:4–6', 19001004, 19001006)] }, day: 1 };
    expect(planHere([round], 19001, null)).toEqual({ its: round, to: null });
  });
});
