/**
 * A family as a tree, seen from where one of them stands: parents up to three
 * generations over them, and under them everyone they had children with, each
 * beside the children they had together. Every line is a tie from people.json
 * with the verse that says it. This says where each name stands for a width in
 * points, and whoever draws it gives it its look.
 */
import type { Kin, Person, Tie } from './kinds.ts';
import { nameWide } from './letters.ts';

const PARENT: readonly Kin[] = ['father', 'mother', 'stepfather'];
const CHILD: readonly Kin[] = ['son', 'daughter', 'child', 'stepson'];
const PARTNER: readonly Kin[] = ['wife', 'husband'];
const TWIN: readonly Kin[] = ['brother', 'sister'];

/** Ties a verse says that the data has no line for. */
const ALSO: ReadonlyArray<readonly [child: string, father: string, verse: number]> = [
  ['Jacob@Mat.1.15', 'Matthan@Mat.1.15', 40001015],
  // 1 Chronicles has Pedaiah as his father, which is in the data. Ezra, Haggai and Matthew have Pedaiah's brother
  ['Zerubbabel@1Ch.3.19', 'Shealtiel@1Ch.3.17', 40001012],
];

/** As much of somebody as drawing them needs, so a tree can be sent somewhere that hasn't everybody else. */
export type Drawn = Pick<Person, 'id' | 'name' | 'sex' | 'verses'>;
/** One of the family, and the verse that ties them to who they're drawn beside. */
export interface Member<P extends Drawn = Person> {
  p: P;
  verse: number;
  /** what they are to the one in the middle */
  kin: Kin | null;
  /** the scholars weren't sure */
  maybe: boolean;
}
export interface Tree<P extends Drawn = Person> {
  me: P;
  /** the closest first. `beside` is the other parent */
  up: Array<{ main: Member<P>; beside: Member<P> | null }>;
  /** a partner, or null for children no verse gives another parent */
  homes: Array<{ partner: Member<P> | null; kids: Member<P>[] }>;
  /** who had the same father or mother */
  siblings: Member<P>[];
}

const extra = (all: readonly Person[]) => {
  const at = new Map(all.map((p, i) => [p.id, i]));
  return ALSO.flatMap(([child, father, verse]): Array<[number, Tie]> => {
    const [c, f] = [at.get(child), at.get(father)];
    return c === undefined || f === undefined ? [] : [[c, { who: f, kin: 'father', verse, maybe: false }], [f, { who: c, kin: 'son', verse, maybe: false }]];
  });
};
let ties: { of: readonly Person[]; more: Array<[number, Tie]>; at: Map<Person, number> } | null = null;
/** Everybody a verse ties them to, the sure ones first. A tree has room for one father, and this has both of Zerubbabel's. */
export function tiesOf(p: Person, all: readonly Person[]): Tie[] {
  if (ties?.of !== all) ties = { of: all, more: extra(all), at: new Map(all.map((one, i) => [one, i])) };
  const mine = ties.at.get(p);
  const every = [...p.family, ...ties.more.filter(([who]) => who === mine).map(([, t]) => t)];
  return [...every.filter((t) => !t.maybe), ...every.filter((t) => t.maybe)];
}

/** How far off a tie's verse can leave one of the two names: "She also bore him Koz" stands a verse after Helah. */
const NEAR = 4;
/** Where a tie can be read with both names in it: its own verse, and the ones up to a name it leaves out. */
export function toldIn(a: Person, b: Person, verse: number): { start: number; end: number } {
  const at = [verse];
  for (const p of [a, b]) {
    if (p.verses.includes(verse)) continue;
    const near = p.verses.filter((v) => Math.floor(v / 1000) === Math.floor(verse / 1000) && Math.abs(v - verse) <= NEAR);
    if (near.length) at.push(near.reduce((x, y) => (Math.abs(y - verse) < Math.abs(x - verse) ? y : x)));
  }
  return { start: Math.min(...at), end: Math.max(...at) };
}

/** The family around one person. Null when no verse ties them to anybody. */
export function treeOf(me: Person, all: readonly Person[]): Tree | null {
  const as = (t: Tie): Member => ({ p: all[t.who]!, verse: t.verse, kin: t.kin, maybe: t.maybe });
  const mine = tiesOf(me, all);
  if (!mine.length || me.sex === 'people') return null;

  const up: Tree['up'] = [];
  const met = new Set<Person>([me]);
  for (let at = me; up.length < 3; ) {
    const over = tiesOf(at, all).filter((t) => PARENT.includes(t.kin) && !met.has(all[t.who]!)).map(as);
    // two of them are called somebody's father now and then, and Matthew follows one
    const main = over.find((m) => m.kin !== 'mother' && lineToJesus(all).has(m.p) && lineToJesus(all).has(at)) ?? over.find((m) => m.kin !== 'mother') ?? over[0];
    if (!main) break;
    const beside = over.find((m) => m !== main && m.kin === 'mother') ?? null;
    up.push({ main, beside });
    met.add(main.p);
    at = main.p;
  }

  const partners = mine.filter((t) => PARTNER.includes(t.kin)).map(as);
  const homes = new Map<Person | null, Tree['homes'][number]>(partners.map((m) => [m.p, { partner: m, kids: [] }]));
  const kids = new Set<Person>();
  for (const t of mine.filter((one) => CHILD.includes(one.kin))) {
    const kid = as(t);
    if (kids.has(kid.p)) continue;
    kids.add(kid.p);
    const other = tiesOf(kid.p, all).find((o) => PARENT.includes(o.kin) && all[o.who] !== me && (homes.has(all[o.who]!) || (o.kin === 'mother') !== (me.sex === 'f')));
    const who = other ? all[other.who]! : null;
    if (!homes.has(who)) homes.set(who, { partner: other ? { ...as(other), kin: null } : null, kids: [] });
    homes.get(who)!.kids.push(kid);
  }

  const siblings = new Map<Person, Member>();
  for (const parent of mine.filter((t) => PARENT.includes(t.kin))) for (const t of tiesOf(all[parent.who]!, all)) if (CHILD.includes(t.kin) && all[t.who] !== me && !siblings.has(all[t.who]!)) siblings.set(all[t.who]!, { ...as(t), kin: all[t.who]!.sex === 'f' ? 'sister' : 'brother' });
  for (const t of mine) if (TWIN.includes(t.kin) && !siblings.has(all[t.who]!)) siblings.set(all[t.who]!, as(t));

  const last = homes.get(null);
  homes.delete(null);
  return { me, up, homes: [...homes.values(), ...(last ? [last] : [])], siblings: [...siblings.values()] };
}
/** Everybody a tree has, for telling how much of a chapter it covers. */
export const membersOf = <P extends Drawn>(t: Tree<P>): P[] => [t.me, ...t.up.flatMap((u) => [u.main.p, ...(u.beside ? [u.beside.p] : [])]), ...t.homes.flatMap((h) => [...(h.partner ? [h.partner.p] : []), ...h.kids.map((k) => k.p)]), ...t.siblings.map((s) => s.p)];

// ---------------------------------------------------------------- the line to Jesus

/** Matthew 1 from Abraham on, and Luke 3 back to Adam. */
const LISTS = [[40001002, 40001016], [42003023, 42003038]] as const;
/** In Matthew's list, and not in the line itself. */
const NOT = new Set(['Zerah@Gen.38.30', 'Uriah@2Sa.11.3']);
/** Matthew goes from Joram to Uzziah and from Josiah to Jeconiah, past four kings, and has Solomon's mother without her name. */
const PASSED = ['Ahaziah@2Ki.8.24', 'Joash@2Ki.11.2', 'Amaziah@2Ki.12.21', 'Jehoiakim@2Ki.23.34', 'Bathsheba@2Sa.11.3'];
let line: { of: readonly Person[]; has: Set<Person> } | null = null;
/** Everyone in the line that Matthew and Luke follow to Jesus. */
export function lineToJesus(all: readonly Person[]): ReadonlySet<Person> {
  if (line?.of !== all) line = { of: all, has: new Set(all.filter((p) => PASSED.includes(p.id) || (!NOT.has(p.id) && LISTS.some(([a, b]) => p.verses.some((v) => v >= a && v <= b))))) };
  return line!.has;
}

/** The ones of a tree that are in it, by their ids. */
export const lineIn = (t: Tree, all: readonly Person[]): string[] => membersOf(t).filter((p) => lineToJesus(all).has(p)).map((p) => p.id);
/** A tree with no more than it takes to draw it, to send to a chat. */
export function slim(t: Tree): Tree<Drawn> {
  const as = ({ p, ...tie }: Member): Member<Drawn> => ({ ...tie, p: drawn(p) });
  const drawn = ({ id, name, sex, verses }: Person): Drawn => ({ id, name, sex, verses: verses.slice(0, 1) });
  return { me: drawn(t.me), up: t.up.map((u) => ({ main: as(u.main), beside: u.beside && as(u.beside) })), homes: t.homes.map((h) => ({ partner: h.partner && as(h.partner), kids: h.kids.map(as) })), siblings: t.siblings.map(as) };
}

// ---------------------------------------------------------------- where each stands

export interface Node {
  /** who, by their id */
  id: string;
  name: string;
  size: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** the one in the middle, one of their blood, or someone married in */
  look: 'me' | 'blood' | 'married';
  verse: number;
  kin: Kin | null;
  /** whose father or mother they are, when it isn't the one in the middle */
  of: string | null;
  maybe: boolean;
}
/** Lines are up and down, or across. */
export interface Tying {
  d: string;
  maybe: boolean;
  /** it's a step of the line to Jesus */
  line: boolean;
}
export interface FamilyPicture {
  wide: number;
  high: number;
  nodes: Node[];
  lines: Tying[];
  /** how many are left out when it's kept short */
  more: number;
}

const HIGH = 38;
const DOWN = 58;
const NEXT = 48;
/** names in a tree that's kept short */
export const FEW = 16;

/** `line` are the ones in the line to Jesus (lineIn), and `most` how many names there may be under them before the rest wait behind a button. */
export function familyPicture<P extends Drawn>(tree: Tree<P>, line: ReadonlySet<string>, wide: number, most: number): FamilyPicture {
  const { me, up, homes } = tree;
  const nodes: Node[] = [];
  const lines: Tying[] = [];
  const middle = wide / 2;
  const room = 24;
  const wideOf = (name: string, most: number) => {
    const size = Math.min(15.5, (most - 16) / nameWide(name, 1));
    return { size, w: Math.min(most, Math.max(nameWide(name, size) + room, 84)) };
  };
  const put = (m: Member<P>, x: number, y: number, w: number, size: number, look: Node['look'], of: P | null = null) => {
    nodes.push({ id: m.p.id, name: m.p.name, size, x, y, w, h: look === 'me' ? 44 : HIGH, look, verse: m.verse, kin: m.kin ?? (of && (m.p.sex === 'f' ? 'mother' : 'father')), of: of?.name ?? null, maybe: m.maybe });
  };
  const draw = (d: string, maybe = false, gold = false) => lines.push({ d, maybe, line: gold });
  const together = (a: P, b: P) => line.has(a.id) && line.has(b.id);
  const f = (n: number) => String(Math.round(n * 10) / 10);
  // one no verse has as husband or wife is somebody's other parent
  const theirs = (h: Tree<P>['homes'][number]) => (h.partner?.kin ? null : h.kids[0]?.p);

  // ---------------- over them
  const half = Math.min(150, wide / 2 - 14);
  let y = 0;
  let from: { x: number; y: number } | null = null;
  const older = [...up].reverse();
  older.forEach(({ main, beside }, i) => {
    const a = wideOf(main.p.name, half);
    const b = beside && wideOf(beside.p.name, half);
    // two of them stand on either side of the middle
    const x = b ? middle - 12 - a.w : middle - a.w / 2;
    const child = older[i + 1]?.main ?? null;
    const gold = child ? together(main.p, child.p) : together(main.p, me);
    const at = x + a.w / 2;
    if (from) {
      const over = older[i - 1]!;
      const turn = y - (DOWN - HIGH) / 2;
      draw(from.x === at ? `M${f(at)} ${f(from.y)}V${f(y)}` : `M${f(from.x)} ${f(from.y)}V${f(turn)}H${f(at)}V${f(y)}`, over.main.maybe, together(over.main.p, main.p));
    }
    const mid = y + HIGH / 2;
    if (beside && b) {
      const bx = middle + 12;
      draw(`M${f(x + a.w)} ${f(mid)}H${f(bx)}`, beside.maybe);
      put(beside, bx, y, b.w, b.size, 'married', child?.p);
      // Jesus was Mary's son, so his line comes down from her
      from = main.kin === 'stepfather' ? { x: bx + b.w / 2, y: y + HIGH } : { x: middle, y: mid };
      if (main.kin === 'stepfather' && gold) draw(`M${f(x + a.w)} ${f(mid)}H${f(bx)}`, false, true);
    } else from = { x: middle, y: y + HIGH };
    put(main, x, y, a.w, a.size, 'blood', child?.p);
    y += DOWN;
  });

  // ---------------- them, with the only one they had children with beside them
  const alone = homes.length === 1 && homes[0]!.partner ? homes[0]! : null;
  const big = 17.5;
  // with somebody beside them they have half of the page
  const mine = Math.min(big, (alone ? middle - 48 : half + 20) / nameWide(me.name, 1));
  const own = Math.max(nameWide(me.name, mine) + 36, 108);
  const by = alone && wideOf(alone.partner!.p.name, half);
  const x = by ? middle - 12 - own : middle - own / 2;
  const centre = x + own / 2;
  if (from) {
    const parent = up[0]!;
    const start = from as { x: number; y: number };
    const turn = y - (DOWN - HIGH) / 2;
    draw(start.x === centre ? `M${f(centre)} ${f(start.y)}V${f(y)}` : `M${f(start.x)} ${f(start.y)}V${f(turn)}H${f(centre)}V${f(y)}`, parent.main.maybe, together(parent.main.p, me));
  }
  const level = y + 22;
  if (alone && by) {
    draw(`M${f(x + own)} ${f(level)}H${f(middle + 12)}`, alone.partner!.maybe);
    put(alone.partner!, middle + 12, y + 3, by.w, by.size, 'married', theirs(alone));
  }
  put({ p: me, verse: me.verses[0]!, kin: null, maybe: false }, x, y, own, mine, 'me');
  y += 44;

  // ---------------- under them
  // from under them, or from between the two of them
  const out = alone ? { x: middle, y: level } : { x: centre, y };
  const only = homes.length === 1 && (alone || !homes[0]!.partner) ? homes[0]!.kids : null;
  const across = only && only.length <= 3 ? only.map((k) => wideOf(k.p.name, (wide - 8 * (only.length - 1)) / only.length)) : null;
  let more = 0;
  if (only && across && only.length) {
    // a few of one mother stand in a row
    const long = across.reduce((n, k) => n + k.w, 8 * (only.length - 1));
    const bus = y + 14;
    y += 28;
    let kx = Math.min(Math.max(out.x - long / 2, 0), wide - long);
    only.forEach((k, i) => {
      const { w, size } = across[i]!;
      const at = only.length === 1 ? out.x : kx + w / 2;
      draw(`M${f(out.x)} ${f(out.y)}V${f(bus)}H${f(at)}V${f(y)}`, k.maybe, together(k.p, me));
      put(k, at - w / 2, y, w, size, 'blood');
      kx += w + 8;
    });
    y += HIGH;
  } else if (homes.length) {
    const rail = 11;
    const top = y + 14;
    y += 28;
    const size = (h: Tree<P>['homes'][number]) => h.kids.length + (h.partner && h !== alone ? 1 : 0);
    const leads = (h: Tree<P>['homes'][number]) => h.kids.some((k) => together(k.p, me));
    // a button for one or two would take the room they need
    let left = homes.reduce((n, h) => n + size(h), 0) <= most + 2 ? Infinity : most;
    // the one the gold line goes on through is always there, and the rest as they come. A mother has all of hers, or she waits with them
    const here = new Set<Tree<P>['homes'][number]>();
    for (const h of [...homes.filter(leads), ...homes]) {
      if (left <= 0 || here.has(h)) continue;
      here.add(h);
      left -= size(h);
    }
    let end = top;
    let gold = 0;
    for (const h of homes) {
      if (!here.has(h)) {
        more += size(h);
        continue;
      }
      const row = y + HIGH / 2;
      const beside = h === alone ? null : h.partner;
      const golden = leads(h);
      let kx = rail + 15;
      let trunk = rail;
      if (beside) {
        const p = wideOf(beside.p.name, Math.min(150, wide * 0.36));
        const w = Math.max(p.w, Math.min(104, wide * 0.3));
        draw(`M${rail} ${f(row)}H${kx}`, beside.maybe, golden);
        put(beside, kx, y, w, p.size, 'married', theirs(h));
        if (h.kids.length) draw(`M${f(kx + w)} ${f(row)}H${f(kx + w + 13)}`, false, golden);
        trunk = kx + w + 13;
        kx = trunk + 13;
        if (golden) gold = row;
        end = row;
      }
      // as many side by side as their names leave room for
      const longest = Math.max(84, ...h.kids.map((k) => nameWide(k.p.name, 14.5) + 20));
      const columns = Math.max(1, Math.min(beside ? 2 : 3, Math.floor((wide - kx + 8) / (longest + 8))));
      const w = Math.min((wide - kx - 8 * (columns - 1)) / columns, 128);
      const start = beside ? row : top;
      h.kids.forEach((k, i) => {
        const [col, ky] = [i % columns, y + Math.floor(i / columns) * NEXT];
        const mid = ky + HIGH / 2;
        const nx = kx + col * (w + 8);
        const mine = together(k.p, me);
        // the first of a row is tied to the line down, and the others to the one before them
        draw(col ? `M${f(nx - 8)} ${f(mid)}H${f(nx)}` : `M${f(trunk)} ${f(start)}V${f(mid)}H${f(nx)}`, k.maybe);
        if (mine) {
          // and the gold one goes over those before it
          const lane = col ? ky - 5 : mid;
          draw(`M${f(trunk)} ${f(start)}V${f(lane)}H${f(col ? nx + w / 2 : nx)}${col ? `V${f(ky)}` : ''}`, k.maybe, true);
          if (!beside) gold = lane;
        }
        put(k, nx, ky, w, Math.min(15.5, (w - 14) / nameWide(k.p.name, 1)), 'blood');
        if (!beside) end = mid;
      });
      y += Math.max(1, Math.ceil(h.kids.length / columns)) * NEXT;
    }
    draw(`M${f(out.x)} ${f(out.y)}V${f(top)}H${rail}V${f(end)}`);
    if (gold) draw(`M${f(out.x)} ${f(out.y)}V${f(top)}H${rail}V${f(gold)}`, false, true);
    y -= NEXT - HIGH;
  }
  // each kind is one path, so lines that meet aren't darker where they do. The gold goes over the rest
  const kinds = ([[false, false], [true, false], [false, true], [true, true]] as const).map(([maybe, gold]) => ({ maybe, line: gold, d: lines.filter((one) => one.maybe === maybe && one.line === gold).map((one) => one.d).join('') }));
  return { wide, high: y, nodes, lines: kinds.filter((one) => one.d), more };
}
