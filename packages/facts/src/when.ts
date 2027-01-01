/**
 * When each chapter happened. Written like reigns.ts, and each line has where its
 * years were read: a study note that has them, the king whose days they were, the
 * first page of the book, an article, or the verses that count them. A chapter
 * nobody can date isn't here.
 */
import { FATHERS, REIGNS, type Says } from './reigns.ts';

/** The five pictures of time, each with years of its own. */
export type Chart = 'kings' | 'church' | 'fathers' | 'first' | 'exodus';
/** Where a chapter's years were read. A verse is where they can be counted. */
export type Seen = { note: number } | { verse: number } | { page: Says[0] };

export interface When {
  chart: Chart;
  /** on `fathers` and `first` they're years from Abraham's birth and from Adam */
  from: number;
  to: number;
  /** the first is the one to lead somebody to */
  seen: readonly Seen[];
  /** these are the years it was written in, not what it tells of */
  written?: true;
  /** it was some time in these years, and nobody can say it was all of them */
  loose?: true;
  /** the other year scholars give */
  or?: number;
  /** where the line stands when it opens, when the middle of its years isn't the one to show */
  at?: number;
  /** what else there is to know about its years */
  more?: string;
  /** which stretch of `exodus` it's in */
  stage?: number;
  /** a picture by itself (eraWhen in time.ts), with nobody's years on it but its own */
  era?: true;
}

/** The same without where they were read, which is all a picture needs. */
export type Years = Omit<When, 'seen'>;

type Row = readonly [first: number, last: number, from: number, to: number, seen: Seen | readonly Seen[], more?: Partial<When>];
const note = (n: number): Seen => ({ note: n });
const verse = (n: number): Seen => ({ verse: n });
const book = (n: number): Seen => ({ page: `book ${n}` });
const article = (id: string): Seen => ({ page: `article ${id}` });

/** The days of a king, or from one king's first to another's last. */
function days(first: number, last: number, of: string, until = of, more?: Partial<When>): Row {
  const [a, b] = [of, until].map((id) => REIGNS.find((s) => s.id === id)!);
  return [first, last, a!.from, b!.to, [...a!.says, ...b!.says].map(([at]) => seenAt(at)), more];
}
const seenAt = (at: Says[0]): Seen => (typeof at === 'number' ? note(at) : { page: at });

/** Both years scholars give for the cross. Where the picture needs one, it's the first. */
const CROSS: Partial<When> = { or: 33 };
export const MINISTRY: Partial<When> = { more: 'The cross was in AD 30 or in AD 33. This picture has it in 30.' };
/** The verses give no year for when John began, and Luke 3:1 can be counted two ways. */
const JOHN_AT = note(42003001);
const FALL: Partial<When> = { more: 'Many scholars have Jerusalem falling in 587 BC, a year earlier.' };
const DANIEL: Partial<When> = { more: 'These are the years the book tells of. Many scholars think it was written about 164 BC.' };
const AT_CROSS = note(27009026);

const KINGS: Record<number, readonly Row[]> = {
  9: [[9, 10, -1050, -1050, book(7)], days(11, 30, 'Saul@1Sa.9.2'), [31, 31, -1011, -1011, book(9)]],
  // seven and a half years at Hebron, and then Jerusalem
  10: [[1, 1, -1011, -1011, book(10)], [2, 4, -1011, -1004, verse(10005005), { more: 'David was king of Judah only. For two of those years Saul’s son Ish-bosheth was king of the rest (2 Samuel 2:10).' }], [5, 24, -1004, -971, verse(10005005)]],
  11: [
    [1, 2, -973, -968, [book(11), verse(11002039)]], [3, 5, -971, -967, [note(11006001), note(11011041)]], [6, 6, -967, -960, [note(11006001), note(11006038)]], [7, 11, -967, -931, [note(11011041), note(11006001)]], [12, 13, -931, -931, note(11012001)],
    days(14, 14, 'Jeroboam@1Ki.11.26'), days(15, 15, 'Abijah@1Ki.14.31', 'Asa@1Ki.15.8'), days(16, 16, 'Baasha@1Ki.15.16', 'Omri@1Ki.16.16'), days(17, 21, 'Ahab@1Ki.16.28'), [22, 22, -853, -853, note(11022001), { more: 'Verses 41–50 tell of all of Jehoshaphat’s reign (872–848 BC).' }],
  ],
  12: [
    [1, 1, -853, -852, note(12001017)], days(2, 7, 'Joram@2Ki.1.17'), [8, 8, -848, -841, [note(12008016), note(12008025)]], [9, 9, -841, -841, note(12008025)], days(10, 10, 'Jehu@1Ki.19.16'), days(11, 11, 'Athaliah@2Ki.8.26'), days(12, 12, 'Joash@2Ki.11.2'),
    days(13, 13, 'Jehoahaz@2Ki.10.35', 'Joash@2Ki.13.9'), days(14, 14, 'Amaziah@2Ki.12.21', 'Jeroboam@2Ki.13.13'), [15, 15, -767, -732, [note(14026003), note(12015029)]], days(16, 16, 'Ahaz@2Ki.15.38'), days(17, 17, 'Hoshea@2Ki.15.30', 'Hoshea@2Ki.15.30', { more: 'From verse 24 on it tells of the years after.' }),
    [18, 18, -728, -701, [note(12018001), note(12018007)], { at: -701 }], [19, 19, -701, -701, [note(12018007), note(12019037)], { more: 'Verse 37 is twenty years later, in 681 BC.' }], [20, 20, -704, -701, note(23039001)], days(21, 21, 'Manasseh@2Ki.20.21', 'Amon@2Ki.21.18'), [22, 22, -622, -622, note(14035020)], [23, 23, -622, -609, note(14035020)],
    [24, 24, -605, -597, note(12024001)], [25, 25, -588, -561, [note(25001019), note(12025027)], { at: -586, ...FALL }],
  ],
  13: [[10, 10, -1011, -1011, book(9)], days(11, 29, 'David@Rut.4.17')],
  14: [
    [1, 1, -971, -971, note(14009030)], [2, 5, -967, -960, [note(11006001), note(11006038)]], [6, 9, -960, -931, [note(14009030), note(11006038)]], [10, 11, -931, -928, [note(14010001), verse(14011017)]], days(12, 12, 'Rehoboam@1Ki.11.43'), days(13, 13, 'Abijah@1Ki.14.31'), days(14, 16, 'Asa@1Ki.15.8'),
    days(17, 17, 'Jehoshaphat@1Ki.15.24'), [18, 18, -853, -853, note(11022001)], [19, 20, -853, -848, [note(14017001), note(11022001)]], days(21, 21, 'Jehoram@1Ki.22.50'), [22, 22, -841, -835, [note(14022002), note(14022010)]], [23, 23, -835, -835, note(14022010)],
    days(24, 24, 'Joash@2Ki.11.2'), days(25, 25, 'Amaziah@2Ki.12.21'), days(26, 26, 'Uzziah@2Ki.14.21'), days(27, 27, 'Jotham@2Ki.15.5'), days(28, 28, 'Ahaz@2Ki.15.38'), [29, 31, -715, -715, note(14029001)], [32, 32, -701, -686, [note(12018007), note(12018001)], { at: -701 }],
    days(33, 33, 'Manasseh@2Ki.20.21', 'Amon@2Ki.21.18'), [34, 34, -640, -622, [note(14034001), note(14035020)]], [35, 35, -622, -609, note(14035020)], [36, 36, -609, -538, [note(14036002), book(14)]],
  ],
  15: [[1, 2, -538, -538, note(15006002)], [3, 3, -538, -536, [note(15003008), note(15006002)]], [4, 4, -536, -520, [note(15004005), note(15003008), note(15004021)], { more: 'Verses 6–23 jump ahead, to between 486 and 445 BC.' }], [5, 5, -520, -520, note(15005001)], [6, 6, -520, -515, note(15004024)], [7, 8, -458, -458, note(15007009)], [9, 10, -458, -457, book(15)]],
  16: [[1, 11, -445, -445, note(15004021)], [12, 12, -445, -445, note(15004021), { more: 'Verses 1–26 are lists of priests and Levites, from 538 BC to about 400 BC or later.' }], [13, 13, -433, -430, [note(16013006), book(16)]]],
  // Xerxes' third, seventh and twelfth years, counted from the first that the book's own page has
  17: [[1, 1, -483, -483, book(17)], [2, 2, -479, -479, verse(17002016)], [3, 10, -474, -473, verse(17003007)]],
  23: [
    [1, 5, -740, -701, book(23)], [6, 6, -740, -740, note(14026003)], [7, 7, -734, -734, note(23007014)], [8, 9, -734, -732, note(23009001)], [10, 19, -740, -701, book(23)], [20, 20, -713, -711, [note(23020001), article('Sargon')]], [21, 21, -740, -701, book(23)],
    [22, 22, -701, -701, note(23022001)], [23, 30, -740, -701, book(23)], [31, 31, -705, -701, note(23031001)], [32, 35, -740, -701, book(23)], [36, 36, -701, -701, note(23036001)], [37, 37, -701, -701, [note(23036001), note(12019037)], { more: 'Verse 38 is twenty years later, in 681 BC.' }], [38, 39, -704, -701, note(23039001)],
    [40, 55, -586, -538, book(23), { more: 'These chapters speak to the people in exile. Isaiah himself was a prophet about 740–685 BC, and scholars don’t agree on whether he wrote them.' }],
    [56, 66, -538, -538, book(23), { more: 'These chapters speak to the people who came home, that year and after. Isaiah himself was a prophet about 740–685 BC, and scholars don’t agree on whether he wrote them.' }],
  ],
  24: [
    [1, 1, -627, -627, note(24025003)], [2, 6, -627, -605, book(24)], [7, 20, -609, -597, [note(24022013), note(24013018)]], [21, 21, -588, -588, note(24021002)], [22, 22, -609, -597, [note(24022013), note(24022024)]], [23, 23, -605, -593, book(24)], [24, 24, -597, -597, note(24024001)],
    [25, 25, -605, -605, note(24036001)], [26, 26, -608, -605, note(24011018)], [27, 28, -594, -593, note(24027001)], [29, 29, -597, -594, [note(24029002), note(24027001)]], [30, 31, -596, -588, book(24)], [32, 33, -587, -587, note(24033001)], [34, 34, -588, -588, note(12014019)],
    [35, 35, -605, -605, note(24035001), { more: 'Perhaps it was later in Jehoiakim’s reign, about 598 BC.' }], [36, 36, -605, -604, [note(24036001), note(24036008)]], [37, 38, -588, -586, [note(24037005), note(24037006)]], [39, 41, -586, -586, note(24052029), FALL], [42, 44, -586, -580, book(24)], [45, 45, -605, -605, note(24045001)], [46, 46, -605, -605, note(24046002)],
    [47, 51, -605, -593, book(24)], [52, 52, -588, -561, [note(25001019), note(24052031)], { at: -586, ...FALL }],
  ],
  25: [[1, 5, -586, -586, book(25)]],
  // Ezekiel counts from the year he was taken, 597
  26: [
    [1, 7, -593, -593, note(26001002)], [8, 19, -592, -591, verse(26008001)], [20, 23, -591, -588, [verse(26020001), verse(26024001)]], [24, 24, -588, -588, verse(26024001)], [25, 25, -586, -585, [verse(26025003), note(26026001)]], [26, 28, -585, -585, note(26026001)], [29, 29, -587, -587, verse(26029001), { more: 'Verses 17–21 are from 571 BC.' }],
    [30, 31, -587, -587, verse(26030020)], [32, 33, -585, -585, verse(26032001)], [34, 39, -585, -573, verse(26033021)], [40, 48, -573, -573, verse(26040001)],
  ],
  27: [
    [1, 1, -605, -605, [note(27001001), book(27)], { more: `${DANIEL.more} Verse 21 looks ahead to 539 BC.` }], [2, 2, -603, -603, [verse(27002001), book(27)], DANIEL], days(3, 4, 'Nebuchadnezzar@2Ki.24.1', 'Nebuchadnezzar@2Ki.24.1', DANIEL), [5, 6, -539, -539, [note(27005001), book(27)], DANIEL], [7, 7, -553, -553, [note(27005001), book(27)], DANIEL], [8, 8, -551, -551, [note(27008001), book(27)], DANIEL],
    [9, 9, -539, -539, [note(27009001), book(27)], DANIEL], [10, 12, -536, -536, [note(27010001), book(27)], DANIEL],
  ],
  28: [[1, 14, -760, -722, book(28)]],
  30: [[1, 9, -755, -755, book(30)]],
  31: [[1, 1, -586, -586, book(31)]],
  32: [[1, 4, -793, -753, book(32), { loose: true, more: 'These are the prophet’s years. Many scholars think the book was written later, after the exile.' }]],
  33: [[1, 7, -735, -686, book(33)]],
  34: [[1, 3, -663, -612, book(34), { loose: true }]],
  35: [[1, 3, -645, -605, book(35), { loose: true }]],
  36: [[1, 3, -635, -622, book(36), { loose: true }]],
  37: [[1, 2, -520, -520, book(37)]],
  38: [[1, 6, -520, -519, [verse(38001001), verse(38001007)]], [7, 8, -518, -518, verse(38007001)], [9, 14, -520, -470, book(38), { loose: true }]],
  39: [[1, 4, -499, -400, book(39), { loose: true }]],
};

const letter = (chapters: number, from: number, to: number, b: number, more: Partial<When> = {}): Row => [1, chapters, from, to, book(b), { written: true, ...more }];
const PRISON = 'Scholars don’t agree on the years. Perhaps it was earlier, about AD 53–56.';
const WHOSE = 'Scholars don’t agree on who wrote it or when. Paul may have written it earlier, about AD 53–56, or a follower of his after his death.';
const PASTORAL: Partial<When> = { more: 'Many scholars think a follower of Paul wrote it, after his death.' };
const CHURCH: Record<number, readonly Row[]> = {
  40: [[1, 2, -6, -4, note(42002002)], [3, 4, 26, 30, JOHN_AT, MINISTRY], [5, 20, 27, 30, [JOHN_AT, AT_CROSS], MINISTRY], [21, 28, 30, 30, AT_CROSS, CROSS]],
  41: [[1, 1, 26, 30, JOHN_AT, MINISTRY], [2, 10, 27, 30, [JOHN_AT, AT_CROSS], MINISTRY], [11, 16, 30, 30, AT_CROSS, CROSS]],
  42: [[1, 1, -6, -4, note(42002002)], [2, 2, -6, -4, note(42002002), { more: 'At the end of the chapter Jesus is twelve, so that part is some twelve years later.' }], [3, 4, 26, 30, JOHN_AT, MINISTRY], [5, 18, 27, 30, [JOHN_AT, AT_CROSS], MINISTRY], [19, 24, 30, 30, AT_CROSS, CROSS]],
  43: [[1, 1, 26, 30, JOHN_AT, MINISTRY], [2, 11, 27, 30, [JOHN_AT, AT_CROSS], MINISTRY], [12, 21, 30, 30, AT_CROSS, CROSS]],
  44: [
    [1, 2, 30, 30, AT_CROSS, CROSS], [3, 8, 30, 35, [article('TwoPossibleChronologies'), article('SignificantNewTestamentEventsAndDates')], MINISTRY], [9, 9, 31, 37, [article('TwoPossibleChronologies'), article('SignificantNewTestamentEventsAndDates'), verse(48001018)]], [10, 10, 35, 44, article('SignificantNewTestamentEventsAndDates')], [11, 11, 35, 47, article('TwoPossibleChronologies')], [12, 12, 44, 44, book(44)],
    [13, 14, 47, 48, article('TwoPossibleChronologies')], [15, 15, 48, 50, [article('TwoPossibleChronologies'), article('SignificantNewTestamentEventsAndDates')]], [16, 17, 49, 50, book(44)], [18, 18, 50, 53, book(44)], [19, 19, 53, 56, book(44)], [20, 23, 56, 57, book(44)], [24, 24, 57, 59, book(44)], [25, 26, 59, 59, book(44)],
    [27, 27, 59, 59, book(44)], [28, 28, 59, 62, book(44)],
  ],
  45: [letter(16, 57, 57, 45)],
  46: [letter(16, 53, 56, 46)],
  47: [letter(13, 56, 56, 47)],
  48: [letter(6, 48, 49, 48, { more: 'Perhaps it was later, about AD 53–57.' })],
  49: [letter(6, 60, 62, 49, { more: WHOSE })],
  50: [letter(4, 60, 62, 50, { more: PRISON })],
  51: [letter(4, 60, 62, 51, { more: WHOSE })],
  52: [letter(5, 50, 50, 52)],
  53: [letter(3, 51, 51, 53, { more: 'Some scholars think a follower of Paul wrote it later.' })],
  54: [letter(6, 63, 63, 54, PASTORAL)],
  55: [letter(4, 64, 64, 55, PASTORAL)],
  56: [letter(3, 63, 63, 56, PASTORAL)],
  57: [letter(1, 60, 62, 57, { more: PRISON })],
  58: [letter(13, 60, 64, 58, { more: 'Perhaps later, after AD 70.' })],
  59: [letter(5, 46, 46, 59, { more: 'Many scholars think it was written later, perhaps after AD 70.' })],
  60: [letter(5, 60, 64, 60, { more: 'Many scholars think it was written later, in Peter’s name.' })],
  61: [letter(3, 60, 64, 61, { more: 'Most scholars think it was written later, in Peter’s name.' })],
  62: [letter(5, 85, 90, 62)],
  63: [letter(1, 85, 90, 63)],
  64: [letter(1, 85, 90, 64)],
  66: [letter(22, 90, 99, 66, { more: 'Perhaps earlier, in the AD 60s.' })],
};

/** Genesis, by how old they were. Every one of these is counted from the ages it gives. */
const FATHERS_AT: readonly Row[] = [
  [12, 12, 75, 75, verse(1012004)], [13, 15, 75, 85, verse(1012004)], [16, 16, 85, 86, verse(1016016)], [17, 19, 99, 99, verse(1017001)], [20, 20, 99, 100, verse(1017001)], [21, 21, 100, 137, verse(1021005), { at: 100 }], [22, 22, 100, 137, verse(1021005)],
  [23, 23, 137, 137, verse(1023001)], [24, 24, 140, 140, verse(1025020)], [25, 25, 140, 223, verse(1025007), { at: 175 }], [26, 26, 175, 200, verse(1026034)], [27, 28, 237, 237, verse(1047009)], [29, 30, 237, 257, verse(1031041)], [31, 33, 257, 257, verse(1031041)],
  [35, 35, 257, 280, verse(1035028)], [37, 37, 268, 268, verse(1037002)], [39, 40, 268, 279, verse(1041046)], [41, 41, 281, 288, verse(1041046)], [42, 45, 289, 290, verse(1045006)], [46, 46, 290, 290, verse(1047009)], [47, 47, 290, 307, verse(1047028)], [48, 49, 307, 307, verse(1047028)], [50, 50, 307, 361, verse(1050026)],
];
const FIRST_AT: readonly Row[] = [
  // the year Adam died, when nine of them were alive together
  [5, 5, 0, 1656, verse(1005003), { at: 930 }], [6, 6, 1556, 1656, verse(1005032)], [7, 8, 1656, 1657, verse(1007006), { at: 1656 }], [9, 9, 1657, 2006, verse(1009029), { at: 1657 }],
];

/** The stretches of `exodus`, in order: Egypt, the wilderness, Joshua and the judges. */
const STAGES: Record<number, ReadonlyArray<readonly [first: number, last: number, stage: number]>> = { 2: [[1, 14, 0], [15, 40, 1]], 3: [[1, 27, 1]], 4: [[1, 36, 1]], 5: [[1, 34, 1]], 6: [[1, 24, 2]], 7: [[1, 21, 3]], 8: [[1, 4, 3]] };

const find = <T extends readonly [number, number, ...unknown[]]>(rows: readonly T[] | undefined, chapter: number) => rows?.find(([a, b]) => chapter >= a && chapter <= b);

/** When a chapter happened, or a letter was written. Null when nobody knows, or when it isn't the kind that happens. */
export function whenOf(bookNum: number, chapter: number): When | null {
  const stage = find(STAGES[bookNum], chapter)?.[2];
  if (stage !== undefined) return { chart: 'exodus', from: 0, to: 0, seen: [note(11006001)], stage };
  const [chart, rows] = bookNum === 1 ? (chapter < 11 ? (['first', FIRST_AT] as const) : (['fathers', FATHERS_AT] as const)) : bookNum < 40 ? (['kings', KINGS[bookNum]] as const) : (['church', CHURCH[bookNum]] as const);
  const row = find(rows, chapter);
  return row ? { chart, from: row[2], to: row[3], seen: [row[4]].flat() as Seen[], ...row[5] } : null;
}

/** Paul has no years to reign. What can be dated is where he went, and what he wrote on the way. */
const PAUL = 'Paul@Act.7.58';
const JESUS = 'Jesus@Isa.7.14';
/** When somebody lived, reigned or spoke, for the picture on their own page. */
export function whenWas(id: string): When | null {
  if (id === PAUL) return { chart: 'church', from: 47, to: 62, at: 55, seen: [article('TwoPossibleChronologies'), book(44)], more: 'From his first journey to the end of Acts, with the letters he wrote on the way.' };
  const reign = REIGNS.find((s) => s.id === id);
  // somebody's last year can be told to the season. The Gospels are about the last years of Jesus' life, so that's where his line stands
  if (reign) return { chart: chartOf(reign.from), from: Math.floor(reign.from), to: Math.floor(reign.to), ...(id === JESUS && { at: 28 }), seen: reign.says.map(([at]) => seenAt(at)), ...(reign.loose && { loose: true as const }), ...(reign.more && { more: reign.more }) };
  const life = FATHERS.find((l) => l.id === id);
  return life ? { chart: 'fathers', from: life.born, to: life.born + life.lived, seen: [verse(life.verses.at(-1)!)] } : null;
}
/** The kings of the Old Testament and the days of the New have a picture each. */
export const chartOf = (year: number): Chart => (year < -100 ? 'kings' : 'church');

/** Every chapter that has a date, for the tests and for whoever reads the list over. */
export const DATED: ReadonlyArray<readonly [book: number, first: number, last: number, When]> = [
  ...[...Object.entries(KINGS), ...Object.entries(CHURCH)].flatMap(([b, rows]) => rows.map((r) => [Number(b), r[0], r[1], whenOf(Number(b), r[0])!] as const)),
  ...[...FATHERS_AT, ...FIRST_AT].map((r) => [1, r[0], r[1], whenOf(1, r[0])!] as const),
  ...Object.entries(STAGES).flatMap(([b, rows]) => rows.map((r) => [Number(b), r[0], r[1], whenOf(Number(b), r[0])!] as const)),
];
