/** Someone the Bible names, or a people when `sex` says so. */
export interface Person {
  what: 'person';
  /** "Mary@Mat.1.16": the name, and the first verse that has them */
  id: string;
  name: string;
  /** what else a verse calls them */
  also: string[];
  /** other spellings, only for finding them by */
  finds: string[];
  sex: 'm' | 'f' | 'people';
  /** "King of Judah", "Prophet". Only when a verse says it, or that the word of the LORD came to them */
  role: string | null;
  /** "Judah" */
  tribe: string | null;
  /** every verse that names them */
  verses: number[];
  /** the numbers of the Greek and Hebrew words that are them. One James is G2385G, and another is G2385H */
  words: string[];
  family: Tie[];
}
export type Kin = 'father' | 'mother' | 'husband' | 'wife' | 'son' | 'daughter' | 'child' | 'brother' | 'sister' | 'stepfather' | 'stepson';
/** What someone is to them, and the verse that says so. */
export interface Tie {
  who: number;
  kin: Kin;
  verse: number;
  /** the scholars weren't sure */
  maybe: boolean;
}

export interface Place {
  what: 'place';
  /** OpenBible.info's own, "a112427" */
  id: string;
  slug: string;
  /** as the BSB has it */
  name: string;
  /** as our other Bibles do, or other verses */
  also: string[];
  /** "City or town", "Region" */
  kind: string;
  /** "in Judah", to tell it from others of the name */
  which: string | null;
  verses: number[];
  /** when what it stands for is a reading of the text: what there is to say in place of where it was */
  says: string | null;
  /** where it may have been, the likeliest first */
  spots: Spot[];
  /** how many spots were ever suggested */
  many: number;
  /** its outline, for a region */
  shape: string | null;
  /** the countries a region is in today, the one with most of it first */
  now: string[];
}
export type At = [lon: number, lat: number];
export interface Spot {
  at: At;
  /** 0 to 1000 */
  sure: number;
  /** what's there today: "Tell Balatah" */
  name: string;
  /** "the West Bank". Empty where that's argued over, or on the sea */
  country: string;
  /** "<" in it, ">" around it, near it, along it, on it. Null when it's the spot itself */
  how: '<' | '>' | 'near' | 'along' | 'on' | null;
  /** how near */
  km: number | null;
  /** another place of the Bible that was the same one */
  same: number | null;
  /** the place of the Bible it goes by: "in Jerusalem" */
  by: string | null;
  near: number | null;
  /** somewhere in the middle of it, for what's too big to be one spot */
  rough: boolean;
}

/** `soft` are three edges, the widest first; `ring` is one rough edge; `line` is a road or a river. */
export type Outline = { soft: At[][] } | { ring: At[][] } | { line: At[][] };

/** Lines and rings as steps from point to point, in parts of a degree. */
export interface Layer {
  unit: number;
  box: [number, number, number, number];
  land: number[][];
  lakes: number[][];
  rivers: Array<[name: string, steps: number[]]>;
  /** 0 is a line that's argued over */
  borders: Array<[sure: 0 | 1, steps: number[]]>;
}
export interface Grid {
  box: [number, number, number, number];
  step: number;
  across: number;
  up: number;
  names: string[];
  runs: number[];
}
export interface Base {
  fine: Layer;
  wide: Layer;
  near: Grid;
  far: Grid;
  cities: Array<[name: string, lon: number, lat: number, people: number, capital: 0 | 1]>;
}
