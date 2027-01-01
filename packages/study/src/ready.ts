/**
 * Reading plans that are ready to start, for anyone who'd rather not think one
 * up. Some are only a book and a pace. Two are old and free for anyone to use:
 * the Psalms as the Book of Common Prayer divides them, and the calendar Robert
 * Murray M'Cheyne made in 1842.
 */
import { READY_PLANS, type Plan, type ReadyPlanId } from '@bible-cli/api-schema';
import { BOOKS, chapterUnits, formatRange, parseScope, planDays, resolveScope } from '@divine-creative-ministries/bible-core';

type Unit = Plan['units'][number];

export interface ReadyPlan {
  id: ReadyPlanId;
  name: string;
  /** what it's like, in a line */
  line: string;
  /** where it's from, when that's worth knowing */
  about?: string;
  /** kept with the plan. When the readings were chosen one by one it isn't a stretch of the Bible, and says what they are */
  scope: string;
  /** how many of `units` a day has */
  pace: number;
  units: () => Unit[];
}

/** A reading as a plan keeps it. A chapter is called what it is in every other plan. */
function reading(ref: string): Unit {
  const at = parseScope(ref)[0]!;
  const whole = at.start % 1000 === 0 && at.end % 1000 === 999;
  return whole && Math.floor(at.start / 1000) === Math.floor(at.end / 1000) ? chapterUnits([at])[0]! : { label: formatRange(at.start, at.end), start: at.start, end: at.end };
}

/** Morning and evening for thirty days, as in the Psalter of the Book of Common Prayer (1662). */
const PSALTER =
  '1-5 6-8 9-11 12-14 15-17 18 19-21 22-23 24-26 27-29 30-31 32-34 35-36 37 38-40 41-43 44-46 47-49 50-52 53-55 56-58 59-61 62-64 65-67 68 69-70 71-72 73-74 75-77 78 ' +
  '79-81 82-85 86-88 89 90-92 93-94 95-97 98-101 102-103 104 105 106 107 108-109 110-113 114-115 116-118 119:1-32 119:33-72 119:73-104 119:105-144 119:145-176 ' +
  '120-125 126-131 132-135 136-138 139-141 142-143 144-146 147-150';

/**
 * How many chapters each day of a year has, from Genesis to Revelation, in base
 * 16. The days are as even as whole chapters allow, about two thousand words,
 * and none goes from one book into the next.
 */
const YEAR =
  '3445342232323223333333333323332422322332223223323333324223333434133432334323322333242433222333434422223223212222222322223223224233443335244333323224333322334355567455a98758896757874a1f7955' +
  '454444448433464444333445443233334233223333322233443232233332223222223377354144333326444433223322223222223222222332223222223233322333223234243443324543333445364316435535111354433';

function year(): Unit[] {
  const chapters = chapterUnits(resolveScope('bible'));
  let from = 0;
  return [...YEAR].map((n) => {
    const day = chapters.slice(from, (from += parseInt(n, 16)));
    return day.length === 1 ? day[0]! : { label: formatRange(day[0]!.start, day.at(-1)!.end), start: day[0]!.start, end: day.at(-1)!.end };
  });
}

/**
 * M'Cheyne's four readings a day, from "Daily Bread" in Bonar's Memoir and
 * Remains (1878, pp. 564-569). Each goes through its books a chapter a day, but
 * for the chapters he joined or divided. One thing is ours: he put Jeremiah 45
 * with chapter 36, which it belongs to, and a reading here is one stretch, so 45
 * comes after 44.
 */
const MCHEYNE: Array<{ books: Array<[number, number]>; but: string }> = [
  {
    books: [[1, 14]],
    but:
      'Genesis 9-10; Genesis 35-36; Exodus 11:1-12:21; Exodus 12:22-51; Leviticus 2-3; Leviticus 11-12; Numbers 12-13; Numbers 17-18; Deuteronomy 13-14; Deuteronomy 27:1-28:19; Deuteronomy 28:20-68; ' +
      'Deuteronomy 33-34; Joshua 5:1-6:5; Joshua 6:6-27; Joshua 12-13; Joshua 14-15; Joshua 16-17; Joshua 18-19; Joshua 20-21; Judges 10:1-11:11; Judges 11:12-40; Ruth 3-4; 1 Samuel 5-6; 1 Samuel 7-8; ' +
      '1 Samuel 21-22; 1 Samuel 29-30; 2 Samuel 4-5; 2 Samuel 8-9; 1 Kings 4-5; 2 Kings 11-12; 1 Chronicles 1-2; 1 Chronicles 3-4; 1 Chronicles 5-6; 1 Chronicles 7-8; 1 Chronicles 9-10; 1 Chronicles 11-12; ' +
      '1 Chronicles 13-14; 1 Chronicles 19-20; 1 Chronicles 24-25; 1 Chronicles 26-27; 2 Chronicles 3-4; 2 Chronicles 5:1-6:11; 2 Chronicles 6:12-42; 2 Chronicles 11-12; 2 Chronicles 14-15; ' +
      '2 Chronicles 19-20; 2 Chronicles 22-23; 2 Chronicles 27-28',
  },
  {
    books: [[40, 43], [19, 19], [44, 66]],
    but:
      'Luke 1:1-38; Luke 1:39-80; Psalm 1-2; Psalm 3-4; Psalm 5-6; Psalm 7-8; Psalm 11-12; Psalm 13-14; Psalm 15-16; Psalm 20-21; Psalm 23-24; Psalm 26-27; Psalm 28-29; Psalm 40-41; Psalm 42-43; Psalm 46-47; ' +
      'Psalm 52-54; Psalm 56-57; Psalm 58-59; Psalm 60-61; Psalm 62-63; Psalm 64-65; Psalm 66-67; Psalm 70-71; Psalm 75-76; Psalm 78:1-37; Psalm 78:38-72; Psalm 81-82; Psalm 83-84; Psalm 86-87; Psalm 92-93; ' +
      'Psalm 95-96; Psalm 97-98; Psalm 99-101; Psalm 108-109; Psalm 110-111; Psalm 112-113; Psalm 114-115; Psalm 117-118; Psalm 119:1-24; Psalm 119:25-48; Psalm 119:49-72; Psalm 119:73-96; Psalm 119:97-120; ' +
      'Psalm 119:121-144; Psalm 119:145-176; Psalm 120-122; Psalm 123-125; Psalm 126-128; Psalm 129-131; Psalm 132-134; Psalm 135-136; Psalm 137-138; Psalm 140-141; Psalm 142-143; Psalm 146-147; Psalm 149-150',
  },
  {
    books: [[15, 18], [20, 39]],
    but:
      'Esther 9-10; Job 16-17; Job 25-26; Isaiah 3-4; Isaiah 8:1-9:7; Isaiah 9:8-10:4; Isaiah 10:5-34; Isaiah 11-12; Isaiah 17-18; Isaiah 19-20; Jeremiah 30-31; Jeremiah 44-45; Hosea 3-4; Hosea 5-6; ' +
      'Zechariah 12:1-13:1; Zechariah 13:2-9',
  },
  {
    books: [[44, 66], [40, 41], [19, 19], [42, 43]],
    but:
      'Psalm 1-2; Psalm 3-4; Psalm 5-6; Psalm 7-8; Psalm 11-12; Psalm 13-14; Psalm 15-16; Psalm 20-21; Psalm 23-24; Psalm 26-27; Psalm 28-29; Psalm 40-41; Psalm 42-43; Psalm 46-47; Psalm 52-54; Psalm 56-57; ' +
      'Psalm 58-59; Psalm 60-61; Psalm 62-63; Psalm 64-65; Psalm 66-67; Psalm 70-71; Psalm 75-76; Psalm 78:1-37; Psalm 78:38-72; Psalm 81-82; Psalm 83-84; Psalm 87-88; Psalm 92-93; Psalm 95-96; Psalm 97-98; ' +
      'Psalm 99-101; Psalm 108-109; Psalm 110-111; Psalm 112-113; Psalm 114-115; Psalm 117-118; Psalm 119:1-24; Psalm 119:25-48; Psalm 119:49-72; Psalm 119:73-96; Psalm 119:97-120; Psalm 119:121-144; ' +
      'Psalm 119:145-176; Psalm 120-122; Psalm 123-125; Psalm 126-128; Psalm 129-131; Psalm 132-134; Psalm 135-136; Psalm 137-138; Psalm 140-141; Psalm 146-147; Psalm 148-150; Luke 1:1-38; Luke 1:39-80',
  },
];

function mcheyne(): Unit[] {
  const four = MCHEYNE.map(({ books, but }) => {
    const apart = but.split('; ').map(reading);
    return books.flatMap(([from, to]) =>
      BOOKS.slice(from - 1, to).flatMap((b) => {
        const chapters = chapterUnits([{ start: b.bookNum * 1e6, end: b.bookNum * 1e6 + 999_999, label: b.name }]);
        const his = apart.filter((u) => Math.floor(u.start / 1e6) === b.bookNum);
        return [...chapters.filter((u) => !his.some((x) => x.start <= u.end && x.end >= u.start)), ...his].sort((x, y) => x.start - y.start);
      }),
    );
  });
  return four[0]!.flatMap((_, day) => four.map((stream) => stream[day]!));
}

const over = (scope: string) => () => chapterUnits(resolveScope(scope));
const PLANS: Record<ReadyPlanId, Omit<ReadyPlan, 'id'>> = {
  john: { name: 'John in three weeks', line: 'A chapter a day. A good place to begin.', scope: 'John', pace: 1, units: over('John') },
  proverbs: { name: 'Proverbs in a month', line: 'A chapter a day.', scope: 'Proverbs', pace: 1, units: over('Proverbs') },
  psalms_in_a_month: {
    name: 'The Psalms in a month',
    line: 'Some for the morning, some for the evening.',
    about: 'This is how the Book of Common Prayer divides the Psalms. Each day’s first reading is for the morning and the second for the evening.',
    scope: 'The Psalms, divided as in the Book of Common Prayer',
    pace: 2,
    units: () => PSALTER.split(' ').map((p) => reading(`Psalm ${p}`)),
  },
  gospels_in_a_month: { name: 'The Gospels in a month', line: 'Three chapters a day, Matthew to John.', scope: 'Matthew-John', pace: 3, units: over('Matthew-John') },
  nt_in_three_months: { name: 'The New Testament in three months', line: 'Three chapters a day.', scope: 'nt', pace: 3, units: over('nt') },
  bible_in_a_year: { name: 'The Bible in a year', line: 'Genesis to Revelation, in days of about the same length.', scope: 'The whole Bible, a stretch for each day of a year', pace: 1, units: year },
  mcheyne: {
    name: 'M’Cheyne’s Bible in a year',
    line: 'Four places at once. The New Testament and Psalms come round twice.',
    about: 'Robert Murray M’Cheyne, a minister in Dundee, chose these readings for his church at the end of 1842. The first two readings of each day were for the family, and the other two for reading alone.',
    scope: 'M’Cheyne’s calendar of 1842',
    pace: 4,
    units: mcheyne,
  },
};

const made = new Map<ReadyPlanId, Unit[]>();
/** In the order they're offered, shortest first. Their readings are worked out once, when they're first asked for. */
export const readyPlans: ReadyPlan[] = READY_PLANS.map((id) => ({
  ...PLANS[id],
  id,
  units: () => {
    const units = made.get(id) ?? PLANS[id].units();
    made.set(id, units);
    return units;
  },
}));
export const readyPlan = (id: ReadyPlanId): ReadyPlan => readyPlans.find((p) => p.id === id)!;
export const readyDays = (p: ReadyPlan): number => planDays(p.units().length, p.pace);
/** Where a plan is from, when it's one of these and there's something to say. */
export const readyAbout = (p: Pick<Plan, 'scope'>): string | null => readyPlans.find((r) => r.about && r.scope === p.scope)?.about ?? null;
