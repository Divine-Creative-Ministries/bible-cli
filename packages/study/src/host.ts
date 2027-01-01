/**
 * What each app lends this package: where the database is, where randomness
 * comes from, and who wants to know when something changed. The phone lends
 * expo-sqlite, a computer lends node:sqlite (node.ts).
 */
export type Value = string | number | null;

/** The part of expo-sqlite that's used here. */
export interface Db {
  getAllAsync<T>(sql: string, ...args: Value[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...args: Value[]): Promise<T | null>;
  runAsync(sql: string, ...args: Value[]): Promise<unknown>;
  execAsync(sql: string): Promise<void>;
  withTransactionAsync(work: () => Promise<void>): Promise<void>;
}

export type Topic = 'highlights' | 'legend' | 'notes' | 'questions' | 'research' | 'plans' | 'history' | 'time' | 'widgets' | 'edits' | 'places' | 'profile';

export interface Host {
  open(): Promise<Db>;
  randomBytes(n: number): Uint8Array;
  /** something under this heading changed */
  changed?(topic: Topic): void;
  /** time on the clock that hasn't been written down yet is to be forgotten */
  dropTime?(): void;
  /** whether a new note of yours may be read by agents, unless you say otherwise */
  notesVisible?(): boolean;
}

let host: Host | null = null;
export function setHost(h: Host): void {
  host = h;
}
export function theHost(): Host {
  if (!host) throw new Error('Call setHost before using @bible-cli/study.');
  return host;
}
export const bump = (topic: Topic): void => theHost().changed?.(topic);
