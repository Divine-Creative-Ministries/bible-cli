/**
 * The ways people went in the Bible, stop by stop. Written like reigns.ts: a
 * stop is a place the text says they came to, with the verse that says so, in the
 * order they came to it. A region they went through isn't one, and neither is a
 * town a later verse only takes for granted. The few that Acts has them sail right
 * past are there too, because it names them for the way, and `more` says so.
 *
 * The lines between the stops are in data/routes.json, which tools/routes.ts makes
 * from the ones Leen Ritmeyer drew for the United Bible Societies.
 */
import type { At } from './kinds.ts';

export interface JourneyStop {
  /** the slug of the place */
  place: string;
  /** the verse to read there */
  verse: number;
  /** the verse that names it, when that's another one */
  named?: number;
  /** the chapters that tell of the way there, as 44027, when it isn't only the one the verse is in */
  told?: readonly number[];
  /** another place to stand on the map in, because this one is a whole land */
  on?: string;
  /** the spot on the line, when no suggestion for the place is on it */
  spot?: At;
}
export interface Journey {
  id: string;
  /** "Paul’s second journey" */
  name: string;
  /** whose it was, by their ids */
  who: readonly string[];
  /** where it's told */
  start: number;
  end: number;
  /** when.ts has where they were read. Null when there are two dates, which is only so for the Exodus */
  years: readonly [from: number, to: number] | null;
  /** nobody can say this was the way, so its line is broken */
  loose?: true;
  stops: readonly JourneyStop[];
  /** a chapter elsewhere that lists its stops, the first and the last of them */
  retold?: ReadonlyArray<readonly [chapter: number, from: number, to: number]>;
  /** what else there is to know */
  more?: string;
  /** the place a scholar's doubt is about, which has a page with every suggestion */
  doubt?: { place: string; title: string };
}

const PAUL = 'Paul@Act.7.58';
const TIMOTHY = 'Timothy@Act.16.1';
const ARISTARCHUS = 'Aristarchus@Act.19.29';
const stop = (place: string, verse: number, more: Partial<JourneyStop> = {}): JourneyStop => ({ place, verse, ...more });

export const JOURNEYS: readonly Journey[] = [
  {
    id: 'exodus', name: 'From Egypt to the Jordan', who: ['Moses@Exo.2.10', 'Aaron@Exo.4.14', 'Miriam@Exo.15.20', 'Joshua@Exo.17.9', 'Caleb@Num.13.6'], start: 2012037, end: 6004019, years: null, loose: true,
    stops: [
      stop('rameses', 2012037), stop('succoth-2', 2012037),
      // they were told to turn back from it (Exodus 14:2), and that's where the line does
      stop('etham', 2013020, { spot: [32.312, 30.659] }),
      stop('pi-hahiroth', 2014009), stop('red-sea-1', 2014022, { named: 2015004, spot: [32.359, 30.821] }), stop('marah', 2015023), stop('elim', 2015027), stop('sin', 2016001), stop('rephidim', 2017001), stop('mount-sinai', 2019002),
      stop('kibroth-hattaavah', 4011034, { told: [4010, 4011] }), stop('hazeroth', 4011035), stop('kadesh-barnea', 4013026, { told: [4012, 4013] }), stop('kadesh-barnea', 4020001), stop('mount-hor-1', 4020022),
      stop('punon', 4033042, { told: [4021] }),
      // the likeliest suggestion is back across the valley from Punon, and this line goes on from there
      stop('oboth', 4021010, { spot: [35.621, 30.729] }), stop('iye-abarim', 4021011),
      // where the line crosses it
      stop('valley-of-zered', 4021012, { spot: [35.74, 31.01] }),
      stop('dibon-1', 4033045, { told: [4021] }), stop('abarim', 4033047, { told: [4021] }), stop('moab-2', 4022001),
      stop('gilgal-1', 6004019, { told: [6003, 6004] }),
    ],
    retold: [[4033, 0, 21]],
    more: 'Nobody can draw this way for certain. Most of its stops can’t be found again, and where they were depends on where Mount Sinai was. This line has it in the south, where tradition puts it. The years in the wilderness between the two stays at Kadesh aren’t drawn, and neither are all the places Numbers names. Numbers 21:4 has them go around Edom, and this line goes straight to Punon. Miriam, Aaron and Moses died before the Jordan was crossed.',
    doubt: { place: 'mount-sinai', title: 'Where Mount Sinai may have been' },
  },
  {
    id: 'paul-1', name: 'Paul’s first journey', who: [PAUL, 'Barnabas@Act.4.36'], start: 44013004, end: 44014028, years: [47, 48],
    stops: [
      stop('antioch-1', 44013001), stop('seleucia', 44013004), stop('salamis', 44013005), stop('paphos', 44013006), stop('perga', 44013013), stop('antioch-2', 44013014), stop('iconium', 44013051), stop('lystra', 44014006), stop('derbe', 44014020),
      stop('lystra', 44014021), stop('iconium', 44014021), stop('antioch-2', 44014021), stop('perga', 44014025), stop('attalia', 44014025), stop('antioch-1', 44014026),
    ],
    more: 'John Mark went with them as far as Perga (Acts 13:13).',
  },
  {
    id: 'paul-2', name: 'Paul’s second journey', who: [PAUL, 'Silas@Act.15.22', TIMOTHY], start: 44015036, end: 44018022, years: [49, 52],
    stops: [
      stop('antioch-1', 44015036, { named: 44015035 }), stop('derbe', 44016001, { told: [44015, 44016] }), stop('lystra', 44016001), stop('troas', 44016008), stop('samothrace', 44016011), stop('neapolis', 44016011), stop('philippi', 44016012),
      stop('amphipolis', 44017001), stop('apollonia', 44017001), stop('thessalonica', 44017001), stop('berea', 44017010), stop('athens', 44017015), stop('corinth', 44018001), stop('cenchreae', 44018018), stop('ephesus', 44018019),
      stop('caesarea', 44018022), stop('jerusalem', 44018022), stop('antioch-1', 44018022),
    ],
    more: 'Timothy joined them in Lystra. He and Silas met Paul again in Corinth (18:5), and Acts doesn’t say that they went on from there. Priscilla and Aquila sailed with him to Ephesus. From Troas to Philippi Acts says “we”, so its writer, by tradition Luke, seems to have been there too. In 18:22 the Greek has only “the church”, which most take to be the one in Jerusalem.',
  },
  {
    id: 'paul-3', name: 'Paul’s third journey', who: [PAUL, TIMOTHY, ARISTARCHUS], start: 44018023, end: 44021017, years: [53, 57],
    stops: [
      stop('antioch-1', 44018023), stop('ephesus', 44019001, { told: [44018, 44019] }),
      // Corinth, says the study note on the verse
      stop('greece', 44020002, { on: 'corinth' }),
      stop('philippi', 44020006), stop('troas', 44020006), stop('assos', 44020014), stop('mitylene', 44020014), stop('chios', 44020015), stop('samos', 44020015), stop('miletus', 44020015),
      stop('cos', 44021001), stop('rhodes-1', 44021001), stop('patara', 44021001), stop('tyre', 44021003), stop('ptolemais', 44021007), stop('caesarea', 44021008), stop('jerusalem', 44021017),
    ],
    more: 'Timothy is first named at Ephesus (19:22). Acts 20:4 names seven who were with Paul on the way back, and from Philippi on it says “we”, so its writer, by tradition Luke, seems to have been there too. From Troas to Assos Paul went on foot and the others sailed. They may only have sailed past Chios.',
  },
  {
    id: 'paul-rome', name: 'Paul’s voyage to Rome', who: [PAUL, ARISTARCHUS], start: 44027001, end: 44028016, years: [59, 60],
    stops: [
      stop('caesarea', 44027001, { named: 44025004 }), stop('sidon', 44027003), stop('myra', 44027005), stop('cnidus', 44027007), stop('salmone', 44027007), stop('fair-havens', 44027008), stop('cauda', 44027016),
      // the storm between them is chapter 27's
      stop('malta', 44028001, { told: [44027] }),
      stop('syracuse', 44028012), stop('rhegium', 44028013), stop('puteoli', 44028013), stop('forum-of-appius', 44028015), stop('three-taverns', 44028015), stop('rome', 44028016),
    ],
    more: 'Acts says “we” all the way, so its writer, by tradition Luke, seems to have been there too. Aristarchus is only named when they set out. They only sailed past Cnidus, Salmone and Cauda.',
  },
];

export const journeyById = (id: string): Journey | null => JOURNEYS.find((j) => j.id === id) ?? null;

/** A journey a passage is on. Stops are counted from 0, and a leg goes by the stop it leads to. */
export interface OnWay {
  journey: Journey;
  stops: number[];
  legs: number[];
}
const chapterOf = (verse: number) => Math.floor(verse / 1000);
/** The journeys a passage tells of, and how much of each. A chapter goes from its first verse to its 999th. */
export function journeysIn(start: number, end: number): OnWay[] {
  const whole = (chapter: number) => chapter * 1000 + 1 >= start && chapter * 1000 + 999 <= end;
  return JOURNEYS.flatMap((journey) => {
    const again = journey.retold?.find(([chapter]) => whole(chapter));
    const all = journey.stops.map((_, i) => i);
    const listed = (i: number) => !!again && i >= again[1] && i <= again[2];
    const reached = (i: number) => journey.stops[i]!.verse >= start && journey.stops[i]!.verse <= end;
    const told = (i: number) => (journey.stops[i]!.told ?? [chapterOf(journey.stops[i]!.verse)]).some(whole);
    const stops = all.filter((i) => listed(i) || reached(i) || told(i));
    // a leg that's told with both its ends in this passage, or in the chapter that tells the way
    const legs = all.filter((i) => i && ((listed(i) && listed(i - 1)) || told(i) || (reached(i) && !whole(chapterOf(journey.stops[i]!.verse)))));
    return stops.length ? [{ journey, stops, legs }] : [];
  });
}
/** Its stops, and where they set out from for the first of them, which a map of it needs too. */
export const onItsMap = ({ stops, legs }: OnWay): number[] => [...new Set([...stops, ...legs.flatMap((i) => [i - 1, i])])].sort((a, b) => a - b);
/** All of it, for a map of the whole way. */
export const wholeWay = (journey: Journey): OnWay => ({ journey, stops: journey.stops.map((_, i) => i), legs: journey.stops.map((_, i) => i).slice(1) });
/** "Stops 4 to 7 of 18" */
export function stopsLine({ journey, stops }: OnWay): string {
  const [first, last, of] = [stops[0]! + 1, stops.at(-1)! + 1, journey.stops.length];
  return first === last ? `Stop ${first} of ${of}` : `Stops ${first} ${last === first + 1 ? 'and' : 'to'} ${last} of ${of}`;
}
/** The journeys somebody was on. */
export const journeysOf = (person: string): Journey[] => JOURNEYS.filter((j) => j.who.includes(person));
/** The journeys that stop at a place, and where on them. */
export const stopsAt = (slug: string): Array<{ journey: Journey; stop: number }> =>
  JOURNEYS.flatMap((journey) => {
    const stop = journey.stops.findIndex((s) => s.place === slug || s.on === slug);
    return stop < 0 ? [] : [{ journey, stop }];
  });
