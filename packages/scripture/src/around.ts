/**
 * What's around a passage: who and where it names, and what the study notes and
 * its own translators say about it. Only what the passage has is here, so a page can leave out the rest.
 */
import type { Footnote } from '@bible-cli/footnotes';
import type { Essay, Passage, VerseNote } from '@bible-cli/study-notes';
import { helpsInstalled, theFootnotes, theNotes } from './helps.ts';
import { hereIn, within, type HereIn } from './here.ts';
import type { TranslationId } from './packs.ts';

export type { Here } from './here.ts';
/** What's written about it. */
export interface NotesOn {
  notes: VerseNote[];
  /** what the translators of the version that's open put under their page */
  footnotes: Footnote[];
  themes: Essay[];
  /** essays on people and peoples, "Samaritans" */
  profiles: Essay[];
}
export interface AroundIt extends HereIn, NotesOn {}

/** `asked` is a whole passage, or the verses that were picked, which can have others between them. They're all in one book. */
export async function notesOn(asked: Passage | readonly number[], version: TranslationId): Promise<NotesOn> {
  const picked = 'start' in asked ? null : asked;
  const [said, theirs] = await Promise.all([
    // who and where still stand by themselves without the notes
    helpsInstalled() ? theNotes().around(within(asked), !!picked).catch(() => null) : null,
    helpsInstalled() ? theFootnotes().on(version, asked).catch(() => []) : [],
  ]);
  const on = (p: Passage) => !picked || picked.some((v) => v >= p.start && v <= p.end);
  return { notes: said?.notes.filter(on) ?? [], footnotes: theirs, themes: said?.themes.filter(on) ?? [], profiles: said?.people.filter(on) ?? [] };
}

export async function aroundIt(asked: Passage | readonly number[], version: TranslationId): Promise<AroundIt> {
  const [here, said] = await Promise.all([hereIn(asked), notesOn(asked, version)]);
  return { ...here, ...said };
}
