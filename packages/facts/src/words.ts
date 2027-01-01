/** What there is to say about someone or a place, in plain words, and only as far as the data goes. */
import { tiesOf } from './family.ts';
import type { At, Kin, Person, Place, Spot, Tie } from './kinds.ts';

const TRIBES = ['Reuben', 'Simeon', 'Levi', 'Judah', 'Dan', 'Naphtali', 'Gad', 'Asher', 'Issachar', 'Zebulun', 'Joseph', 'Benjamin', 'Ephraim', 'Manasseh'];
/** What you are to somebody who is this to you. */
const BACK: Record<Kin, [he: string, she: string]> = {
  father: ['son', 'daughter'], mother: ['son', 'daughter'], son: ['father', 'mother'], daughter: ['father', 'mother'], child: ['father', 'mother'],
  husband: ['husband', 'wife'], wife: ['husband', 'wife'], brother: ['brother', 'sister'], sister: ['brother', 'sister'], stepfather: ['stepson', 'stepdaughter'], stepson: ['stepfather', 'stepmother'],
};

/** Told by somebody else of their family than the one `closest` would pick. */
const TOLD_BY: Record<string, string> = {
  'Zerubbabel@1Ch.3.19': 'Shealtiel@1Ch.3.17', // only 1 Chronicles 3:19 has Pedaiah, and eleven verses have his brother
  'Baasha@1Ki.15.16': 'Elah@1Ki.16.6', // his father isn't the prophet Ahijah, who is named two verses later
  'Hosea@Hos.1.1': 'Beeri@Hos.1.1',
  'Adam@Gen.2.19': 'Seth@Gen.4.25',
  // in the lists of Jesus' family, and each has the same father or son as the one everybody knows
  'Jacob@Mat.1.15': 'Matthan@Mat.1.15',
  'Zerubbabel@Luk.3.27': 'Rhesa@Luk.3.27',
};
const rules = (p: Person) => /^(?:King|Queen)/.test(p.role ?? '');
/** The tie that says best who somebody is: of a king to the king before him, and of others to the one of their family who's named most. */
export function closest(p: Person, all: readonly Person[]): Tie | null {
  const sure = tiesOf(p, all).filter((t) => !t.maybe);
  const told = sure.find((t) => all[t.who]!.id === TOLD_BY[p.id]) ?? (rules(p) ? sure.find((t) => t.kin === 'father' && rules(all[t.who]!)) : undefined);
  if (told) return told;
  // most of the verses with Judah or Joseph in them mean the tribe
  const named = ({ who }: Tie) => (forefather(all[who]!) ? all[who]!.verses.filter((v) => v < 2_000_000) : all[who]!.verses).length;
  return sure.reduce<Tie | null>((a, b) => (a && named(a) >= named(b) ? a : b), null);
}

/** "Apostle, brother of John", "mother of Jesus", or null when no verse says more than the name. */
export function personLine(p: Person, all: readonly Person[]): string | null {
  if (p.sex === 'people') return 'A people';
  const tie = closest(p, all);
  const kin = tie && `${BACK[tie.kin][p.sex === 'f' ? 1 : 0]} of ${all[tie.who]!.name}`;
  // a prophet who was a king's cousin is known as a prophet, but two apostles were called James
  return [p.role, kin].filter(Boolean).join(', ') || (p.tribe ? `Of the tribe of ${p.tribe}` : null);
}

/** A son or grandson of Jacob whose name is the name of a tribe. */
export const forefather = (p: Person): boolean => p.verses[0]! < 2_000_000 && TRIBES.includes(p.name);

/** Why most of the verses aren't about the man himself. */
export function alsoAPeople(p: Person): string | null {
  if (p.sex === 'people') return null;
  if (p.name === 'Jacob' && p.also.includes('Israel')) return 'After Genesis, Israel is the name of the nation that came from him, so those verses aren’t counted here.';
  if (forefather(p)) return `The tribe that came from him has his name too, and many of these verses mean the tribe${p.name === 'Judah' ? ' or its kingdom' : p.name === 'Ephraim' ? ', or the northern kingdom' : ''}.`;
  return null;
}

const GROUPS: Array<[title: string, one: string, kin: readonly Kin[]]> = [
  ['Parents', 'Parent', ['father', 'mother', 'stepfather']],
  ['Wives', 'Wife', ['wife']],
  ['Husbands', 'Husband', ['husband']],
  ['Children', 'Child', ['son', 'daughter', 'child', 'stepson']],
  ['Brothers and sisters', 'Brother or sister', ['brother', 'sister']],
];
/** Their family, sorted the way people ask for it, in the order the Bible names them. */
export function familyOf(p: Person): Array<{ title: string; ties: Tie[] }> {
  return GROUPS.flatMap(([many, one, kin]) => {
    const ties = p.family.filter((t) => kin.includes(t.kin));
    if (!ties.length) return [];
    const kinds = new Set(ties.map((t) => t.kin));
    const [only] = kinds;
    const title = kinds.size > 1 ? many : ties.length === 1 ? (only === 'child' ? one : only!) : only === 'son' ? 'Sons' : only === 'daughter' ? 'Daughters' : only === 'brother' ? 'Brothers' : only === 'sister' ? 'Sisters' : many;
    return [{ title: title[0]!.toUpperCase() + title.slice(1), ties }];
  });
}

// ---------------------------------------------------------------- places

/** 3 it's known, 2 it's likely, 1 nobody is sure, 0 nobody knows. */
export type Sure = 0 | 1 | 2 | 3;
/** How sure anybody is of a place. What rests on a reading is never more than likely. */
export const sureOfPlace = (p: Place): Sure => (p.says ? 2 : sureOf(p.spots[0]));
export const sureOf = (s: Spot | undefined): Sure => (!s || s.sure < 200 ? 0 : s.sure < 600 ? 1 : s.sure < 900 ? 2 : 3);
export const SURE = ['Not known', 'Not sure', 'Likely', 'Known'] as const;

/** a suggestion this seldom made has no pin */
const WORTH = 50;
export const PINS = 6;
/** The spots a map has pins for. The first is always one of them. */
export const pinned = (place: Place) => (sureOf(place.spots[0]) === 3 ? place.spots.slice(0, 1) : place.spots.filter((s, i) => !i || s.sure >= WORTH).slice(0, PINS));

const JERUSALEM: At = [35.2342, 31.7767];
const rad = Math.PI / 180;
export function kmBetween([x1, y1]: At, [x2, y2]: At): number {
  const h = Math.sin(((y2 - y1) * rad) / 2) ** 2 + Math.cos(y1 * rad) * Math.cos(y2 * rad) * Math.sin(((x2 - x1) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
const round = (n: number) => (n < 10 ? Math.max(1, Math.round(n)) : n < 100 ? Math.round(n) : Math.round(n / 10) * 10);
export const distance = (km: number) => {
  const miles = round(km / 1.609);
  return `${miles.toLocaleString('en-US')} ${miles === 1 ? 'mile' : 'miles'} (${round(km).toLocaleString('en-US')} km)`;
};
const WAYS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

/** "6 miles (9 km) south of Jerusalem". Not for a region, or when nobody is sure. */
export function wayOf(p: Place): string | null {
  const [s] = p.spots;
  if (!s || p.says || sureOf(s) < 2 || s.rough || s.how === '>' || p.shape) return null;
  const km = kmBetween(JERUSALEM, s.at);
  if (km < 2) return ['Jerusalem', 'Zion'].includes(p.name) ? null : 'In or beside Jerusalem';
  const east = (s.at[0] - JERUSALEM[0]) * Math.cos(((s.at[1] + JERUSALEM[1]) / 2) * rad);
  const turn = Math.atan2(east, s.at[1] - JERUSALEM[1]) / rad;
  return `${distance(km)} ${WAYS[Math.round(((turn + 360) % 360) / 45) % 8]} of Jerusalem`;
}

const and = (names: readonly string[]) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const the = (name: string) => (/^(?:Valley|Holy|House|Tower) /.test(name) ? `the ${name}` : name);
const inside = (country: string) => (country ? `, in ${country}` : '');

/** What's there now: "Tell Balatah, in the West Bank". Not when nobody is sure, which would sound as if somebody were. */
export function todayOf(p: Place): string | null {
  if (p.now.length) return p.now.length === 1 ? `In ${p.now[0]}` : `Parts of ${and(p.now.slice(0, 3))}`;
  const [s] = p.spots;
  if (!s || p.says || sureOf(s) < 2) return null;
  // a point in the middle of something bigger isn't what it's called today
  if (s.how || p.shape) return s.country ? `In ${s.country}` : null;
  // "Jordan River" says nothing more about the Jordan
  return s.name && s.name !== `${p.name} River` ? `${s.name}${inside(s.country)}` : null;
}

/** What a suggestion is, in a list of them: "Jebel Musa, in Egypt", "near Hebron". */
export function spotLine(s: Spot): string {
  const by = s.by && s.how && s.how !== '>' ? `${s.how === 'near' ? 'Near' : s.how === 'along' ? 'Along' : s.how === 'on' ? 'On' : 'In'} ${the(s.by)}` : s.name || s.by || 'A spot without a name';
  return by === s.country ? by : by.startsWith('In ') && s.country ? `${by}, now in ${s.country}` : `${by}${inside(s.country)}`;
}

/** The place it was another name for: Luz was Bethel. */
export function sameAs(p: Place, all: readonly Place[]): Place | null {
  const [s] = p.spots;
  const other = s && s.same !== null && sureOf(s) >= 2 ? all[s.same]! : null;
  return other && other.name !== p.name && !p.also.includes(other.name) ? other : null;
}

/** How sure anybody is of where it was, and what that rests on. */
export function howSure(p: Place): string {
  if (p.says) return p.says;
  const [s] = p.spots;
  const sure = sureOf(s);
  const others = p.many - 1;
  const pins = pinned(p).length;
  // so nobody looks for the ones that aren't there
  const mapped = pins > 1 && pins < p.many ? ` The map has the ${pins} suggested most.` : '';
  const suggested = others > 0 ? ` ${others === 1 ? 'One other place has' : `${others} other places have`} been suggested${pins === 1 ? ', but not often' : ''}.${mapped}` : '';
  const each = p.many < 2 ? 'One place has been suggested.' : pins === 1 ? `${p.many} places have been suggested. The map has the one suggested most.` : `${p.many} places have been suggested${pins < p.many ? `, and the map has the ${pins} suggested most` : ''}.`;
  if (!s) return 'Nobody knows where it was.';
  if (!sure) return `Nobody knows where it was. ${each}`;
  if (s.same !== null && s.by === null && sure === 3) return 'We know where it was.';
  if (s.how && s.how !== '>' && s.by) {
    const where = s.how === 'near' ? (s.km ? `within ${distance(s.km)} of ${the(s.by)}` : `near ${the(s.by)}`) : s.how === 'along' ? `along the ${s.by}` : s.how === 'on' ? `on ${the(s.by)}` : `in ${the(s.by)}`;
    return `${sure === 3 ? 'It was' : sure === 2 ? 'It was most likely' : 'It may have been'} ${where}.${sure === 3 && s.how === '<' ? '' : ' The spot itself isn’t known.'}${sure < 3 ? suggested : ''}`;
  }
  // an island and a sea have edges of their own
  if ((p.shape && p.kind === 'Region') || s.how === '>') return sure === 3 ? 'We know where it was. Its edges moved over time, so the map only shows about how far it reached.' : sure === 2 ? `This is most likely where it was.${suggested}` : `Nobody is sure where it was. ${each}`;
  return sure === 3 ? 'We know where it was.' : sure === 2 ? `This is most likely where it was.${suggested}` : `Nobody is sure where it was. ${each}`;
}

/** "City or town in Judah" */
export const placeLine = (p: Place): string => (p.says ? 'A name in the New Testament' : p.which ? (p.which.startsWith('Roman') ? p.which : `${p.kind} ${p.which}`) : p.kind);

export const SOURCES = {
  person: 'Names and families: Tyndale House, Cambridge (STEPBible, CC BY), with a verse for every tie.',
  place: 'Places: OpenBible.info (CC BY), which compares what atlases and Bible dictionaries say.',
  map: 'Map: Natural Earth. Coasts and rivers are as they are today.',
  route: 'The way they went: “Bible Routes” by Leen Ritmeyer, © United Bible Societies 2023 (CC BY-SA), made simpler and joined at the stops.',
} as const;
