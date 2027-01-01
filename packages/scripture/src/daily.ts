/**
 * Light for today: one short passage a day, the same everywhere that day (the
 * notification, the widget and the app). The list is chosen by hand for verses
 * that still say what they mean when they stand alone.
 */
import type { TranslationId } from './packs.ts';
import { quote } from './quote.ts';

/** book chapter:verse or book chapter:verse-verse, in the order they come round */
const LIST = `
1 1:1|43 1:5|19 23:1-3|45 8:38-39|23 40:31|40 11:28-29|19 27:1|50 4:6-7|20 3:5-6|43 15:5
25 3:22-23|60 5:6-7|19 46:1|49 2:8-9|33 6:8|62 4:19|6 1:9|19 119:105|58 11:1|43 14:27
23 41:10|45 5:8|19 34:8|47 12:9|24 29:11-12|40 5:14-16|36 3:17|51 3:16|19 121:1-2|58 4:16
48 5:22-23|43 8:12|19 139:23-24|45 12:2|23 43:2|59 1:5|40 6:33-34|19 51:10|46 13:4-7|2 14:14
66 21:4|19 90:12|42 1:37|45 15:13|5 31:8|43 11:25-26|19 16:11|49 3:20-21|23 55:8-9|58 12:1
40 5:8-9|19 103:11-12|52 5:16-18|62 1:9|20 16:3|43 13:34-35|19 91:1-2|47 5:17|28 6:3|45 8:28
35 3:17-18|40 28:19-20|19 19:14|51 3:12-13|4 6:24-26|43 10:11|19 37:4-5|56 3:5|23 26:3|60 2:9
45 12:12|19 100:4-5|43 3:16-17|58 13:8|20 4:18|45 8:18|19 62:1-2|48 2:20|9 16:7|59 1:17
19 118:24|43 20:29|49 4:32|23 53:5|50 4:19|19 42:11|52 5:11|26 36:26|40 7:7-8|62 3:1
19 143:8|46 15:57-58|29 2:13|43 16:33|58 10:23-24|19 30:5|19 4:8|20 18:10|49 6:10-11|41 10:45
19 84:11|45 1:16|23 9:2|61 3:9|43 6:35|19 145:18|50 3:13-14|38 4:6|66 3:20|19 126:5
`;

export interface Passage {
  start: number;
  end: number;
}

const passage = (s: string): Passage => {
  const m = s.match(/^(\d+) (\d+):(\d+)(?:-(\d+))?$/)!;
  const chapter = Number(m[1]) * 1_000_000 + Number(m[2]) * 1000;
  return { start: chapter + Number(m[3]), end: chapter + Number(m[4] ?? m[3]) };
};
export const DAILY: readonly Passage[] = LIST.trim().split(/[|\n]/).map(passage);

/** Western Easter, by the anonymous Gregorian rule. */
export function easter(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return { month: Math.floor(n / 31), day: (n % 31) + 1 };
}

/** whole days since the epoch for a day on the phone's own calendar */
const dayNumber = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);

/** The passage for a day on the phone's own calendar. */
export function passageFor(day: Date): Passage {
  const month = day.getMonth() + 1;
  const date = day.getDate();
  if (month === 12 && date === 24) return passage('42 2:10-11');
  if (month === 12 && date === 25) return passage('43 1:14');
  const e = easter(day.getFullYear());
  const sunday = Math.floor(Date.UTC(day.getFullYear(), e.month - 1, e.day) / 86_400_000);
  if (dayNumber(day) === sunday - 2) return passage('60 2:24');
  if (dayNumber(day) === sunday) return passage('40 28:6');
  return DAILY[dayNumber(day) % DAILY.length]!;
}

export interface DailyVerse extends Passage {
  text: string;
}

export async function dailyVerse(translation: TranslationId, day = new Date()): Promise<DailyVerse> {
  const p = passageFor(day);
  return { ...p, text: await quote(translation, p.start, p.end) };
}
