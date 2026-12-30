/**
 * Syntax stage: MACULA lowfat treebanks -> bible-syntax.db (clauses + roles).
 *
 * Sources (pinned commits, fetched by a sparse git checkout into
 * .cache/raw/macula/{hebrew-git,greek-git}):
 *   - macula-hebrew WLC/lowfat  (CC BY 4.0, Biblica; base text WLC)
 *   - macula-greek SBLGNT/lowfat (CC BY 4.0, Biblica; base text SBLGNT, CC BY 4.0)
 *
 * Deliberately NOT ingested (licensing: "used with permission" only upstream):
 * SDBH semantic domains (@sdbh/@lexdomain/@coredomain/@contextualdomain) and
 * MARBLE senses (@ln/@domain). We ship role structure, lemmas, Strong's.
 *
 * Versification: MACULA refs are native-tradition (WLC follows MT numbering;
 * SBLGNT follows modern critical numbering). They are mapped onto the English
 * spine using the TAHOT/TAGNT alternate-reference columns (.cache/raw/stepbible),
 * the same source the words stage uses.
 *
 * Negation is tree-derived, not from a hardcoded lemma list: Hebrew/Aramaic
 * negators carry type="negative"; Greek negators carry the Robinson negative
 * suffix (-N: PRT-N, ADV-N, CONJ-N, A-xxx-N). Scope is approximated from the
 * tree: a particle/adverb/conjunction negator marks its innermost clause
 * negated only from a predicate-level slot (adv/aux/v/vc/p or no slot), so
 * constituent negation inside a subject/object phrase ("not only I", Rom 16:4)
 * does not flag the verb; a nominal negative (οὐδείς/μηδείς, class adj) marks
 * the clause negated from any slot ("no one has seen", John 1:18). Negated
 * clauses get negated=1 on their own (non-embedded) v/vc role rows.
 *
 * Speaker attribution: the lowfat trees at the pinned commits carry no
 * who-said data (zero who= attributes), so clauses.speaker stays NULL.
 *
 * Who a word is about: Hebrew and Greek verbs carry their subject in their
 * ending, and MACULA links each such verb to the word that names it (@subjref),
 * and each pronoun to what it stands for (@participantref in Hebrew, @referent
 * in Greek). Those links become the referents table.
 *
 * The Septuagint's word: @greek and @greekstrong on a Hebrew word are the Greek
 * one that translates it. Two things are put right on the way in. Upstream has
 * the letters xi and chi the wrong way round in every word (ἐχαπέστειλεν for
 * ἐξαπέστειλεν), and it numbers some inflected forms by themselves (ἔσται is 2071,
 * where the words table has εἰμί, 1510).
 */
import { XMLParser } from 'fast-xml-parser';
import type { Database } from 'better-sqlite3';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { lookupBook, makeVerseId } from '../../src/canon.js';
import { RAW, log, normalizeGreek, normalizeHebrew, parseStepRef, splitStrongs, stepRows } from '../lib.js';

export const KNOWN_ROLES = new Set(['s', 'v', 'vc', 'o', 'io', 'o2', 'p', 'pp', 'adv', 'aux']);

export interface MaculaRef {
  bookNum: number;
  chapter: number;
  verse: number;
  wordPos: number;
}

/** Parse a MACULA word ref like 'GEN 1:1!5' or 'JHN 3:16!2'. */
export function parseMaculaRef(ref: string): MaculaRef | undefined {
  const m = ref.match(/^([1-9A-Z]{3}) (\d+):(\d+)!(\d+)$/);
  if (!m) return undefined;
  const book = lookupBook(m[1]!);
  if (!book) return undefined;
  return { bookNum: book.bookNum, chapter: parseInt(m[2]!, 10), verse: parseInt(m[3]!, 10), wordPos: parseInt(m[4]!, 10) };
}

/**
 * Parse a MACULA Strong's attribute into the repo's normalized form.
 * Hebrew @strongnumberx: '7225', '0871a'; rare multi-word values '1886a|0725'
 * keep only the first component. Greek @strong: '1722'; rare crasis compounds
 * '1537+4053' keep only the first component.
 */
export function parseMaculaStrongs(
  raw: string | undefined,
  lang: 'H' | 'G',
): { strongs: string; num: number; compound: boolean } | undefined {
  if (!raw) return undefined;
  const first = raw.split(/[|+]/)[0]!.trim();
  const st = splitStrongs(`${lang}${first}`);
  if (!st) return undefined;
  return { strongs: st.strongs, num: st.num, compound: raw !== first };
}

/** Role attribute -> canonical role code; undefined = no/invalid role. */
export function normalizeRole(role: string | undefined): string | undefined {
  if (!role) return undefined;
  return KNOWN_ROLES.has(role) ? role : undefined;
}

// ---- lowfat XML walking ----

interface XNode {
  tag: string;
  attrs: Record<string, string>;
  kids: XNode[];
  text: string;
}

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '',
  ignoreDeclaration: true,
  ignorePiTags: true,
  trimValues: false,
  maxNestedTags: 4096, // deeply nested clause trees exceed the default of 100
});

/** Convert fast-xml-parser preserveOrder output into a plain tree. */
function toTree(nodes: unknown[]): XNode[] {
  const out: XNode[] = [];
  for (const n of nodes as Array<Record<string, unknown>>) {
    const tag = Object.keys(n).find((k) => k !== ':@');
    if (!tag) continue;
    if (tag === '#text') continue;
    const attrs = (n[':@'] ?? {}) as Record<string, string>;
    const rawKids = (n[tag] ?? []) as unknown[];
    let text = '';
    for (const k of rawKids as Array<Record<string, unknown>>) {
      if (typeof k['#text'] === 'string' || typeof k['#text'] === 'number') text += String(k['#text']);
    }
    out.push({ tag, attrs, kids: toTree(rawKids), text });
  }
  return out;
}

interface ClauseRec {
  id: number;
  parent: number | null;
  lang: string | null;
  kind: string | null;
  rule: string | null;
  negated: boolean;
  vs: number; // min spine verse id
  ve: number; // max spine verse id
}

interface RoleRow {
  clauseId: number;
  role: string;
  verseId: number;
  wordPos: number;
  surface: string;
  lemma: string | null;
  lemmaNorm: string | null;
  strongs: string | null;
  strongsNum: number | null;
  embedded: number; // 1 = word belongs to an embedded clause that fills this role slot
}

/** A verb or a pronoun that points at the word it's about. */
interface Pointer {
  clauseId: number;
  role: string | null; // the slot of its clause that the link fills, when it fills one by itself
  via: 'verb' | 'pronoun';
  id: string;
  to: string[]; // ids of the words it points at
}

/** A word of the trees, which is also what a pointer can land on. */
interface TreeWord {
  verseId: number;
  wordPos: number;
  partNum: number;
  surface: string;
  lemma: string | null;
  lemmaNorm: string | null;
  strongs: string | null;
  strongsNum: number | null;
  english: string | null;
  names: boolean; // a noun, verb, adjective or number: something that can say who
  to: string[]; // where a pronoun points in its turn
}

interface GreekWord {
  id: string; // of the Hebrew word
  greek: string;
  greekNum: number | null;
}

/** One phrase in one slot of a clause. A slot that's only a pronoun ("him", "to them") is who the pronoun is. */
interface Slot {
  role: string;
  pronouns: Pointer[];
  more: boolean; // it has a word that says something itself, or a clause
}

/** Words that come along with a pronoun and don't make it a phrase of its own. */
const LIGHT = new Set(['prep', 'om', 'art', 'det', 'cj', 'conj', 'ptcl']);

/** Everything about the words, over all the files: a link can point into another chapter. */
interface Words {
  byId: Map<string, TreeWord>;
  pointers: Pointer[];
  greek: GreekWord[];
}

const XI_AND_CHI: Record<string, string> = { ξ: 'χ', χ: 'ξ', Ξ: 'Χ', Χ: 'Ξ' };

/**
 * A Greek word as upstream has it, made into the word. The letters xi and chi
 * are the wrong way round in all of them, and about one in forty still has marks
 * from the alignment it came from: {...οὕτως} is οὕτως, standing somewhere else in
 * the verse. Marks with no word in them (’’, ^^^, {δ}) say there isn't one.
 */
export function cleanGreek(raw: string | undefined): string | undefined {
  const word = (raw ?? '')
    .normalize('NFC')
    .replace(/&#\d+;/g, '')
    .split('|')[0]!
    .replace(/\{\.\.[πδρ](?=\p{L})/u, '')
    .replace(/[^\p{Script=Greek}\p{M}’]/gu, '')
    .replace(/[ξχΞΧ]/g, (l) => XI_AND_CHI[l]!);
  return /\p{L}/u.test(word) && !/^[δτ]$/.test(word) ? word : undefined;
}

/** The ids a link names. Hebrew ones leave off the letter their words' ids start with. */
export const pointsTo = (raw: string | undefined, tradition: 'H' | 'G'): string[] =>
  (raw ?? '')
    .split(/[;\s]+/)
    .filter(Boolean)
    .map((id) => (tradition === 'H' && /^\d/.test(id) ? `o${id}` : id));

interface Stats {
  errors: Map<string, number>;
  compounds: number;
  errRoles: number;
  unmappedVerses: Set<string>;
  clausesOut: number;
  rolesOut: number;
}

function note(st: Stats, key: string): void {
  st.errors.set(key, (st.errors.get(key) ?? 0) + 1);
}

/**
 * Tree-marked negator classification: 'particle' negatives (οὐ/μή/οὐδέ/…,
 * Hebrew לא/אל/אין) scope over the predicate only from predicate-level slots;
 * 'nominal' negatives (οὐδείς/μηδείς) negate the clause from any slot.
 */
export function classifyNegator(
  attrs: Record<string, string>,
  tradition: 'H' | 'G',
): 'particle' | 'nominal' | null {
  if (tradition === 'H') return attrs['type'] === 'negative' ? 'particle' : null;
  const morph = attrs['morph'] ?? '';
  if (!morph.endsWith('-N')) return null;
  return ['adj', 'pron', 'noun', 'det'].includes(attrs['class'] ?? '') ? 'nominal' : 'particle';
}

const PREDICATE_SLOTS = new Set(['adv', 'aux', 'v', 'vc', 'p']);

/**
 * Walk one lowfat file's tree, emitting clause and role rows.
 * `tradition` selects the versification map ('H' for WLC/MT, 'G' for SBLGNT).
 */
function walkFile(
  roots: XNode[],
  tradition: 'H' | 'G',
  resolveVerse: (tradition: 'H' | 'G', bookNum: number, chapter: number, verse: number) => number | undefined,
  nextClauseId: { n: number },
  clauses: ClauseRec[],
  roles: RoleRow[],
  words: Words,
  st: Stats,
): void {
  const stack: ClauseRec[] = [];
  const withSubject = new Set<number>();
  const slots: Slot[] = [];
  const pointers: Pointer[] = [];
  const slotOf = (role: string): Slot => {
    const slot: Slot = { role, pronouns: [], more: false };
    slots.push(slot);
    return slot;
  };
  // Active embedded-role boundaries: when a clause itself fills a role slot of
  // an enclosing clause (e.g. a participial subject or an object/quote clause),
  // every word inside it is also recorded on the enclosing clause under that
  // role, flagged embedded=1 — so --subject/--object match clausal constituents.
  const flat: Array<{ clauseId: number; role: string }> = [];

  const visit = (node: XNode, inSlot: Slot | undefined): void => {
    if (node.tag === 'p' || node.tag === 'milestone') return; // plain-text rendering of the sentence
    if (node.tag === 'w') {
      const clause = stack[stack.length - 1];
      const ref = node.attrs['ref'] ? parseMaculaRef(node.attrs['ref']) : undefined;
      const surface = node.text.trim();
      if (!ref) {
        if (surface) note(st, `badref:${node.attrs['ref'] ?? '(missing)'}`);
        return;
      }
      const verseId = resolveVerse(tradition, ref.bookNum, ref.chapter, ref.verse);
      if (verseId === undefined) {
        st.unmappedVerses.add(`${tradition}:${ref.bookNum}:${ref.chapter}:${ref.verse}`);
        return;
      }
      const ownRole = node.attrs['role'];
      if (ownRole && !normalizeRole(ownRole)) {
        st.errRoles++;
        note(st, `role:${ownRole.slice(0, 40)}`);
      }
      const ownSlot = normalizeRole(ownRole);
      const slot = ownSlot ? slotOf(ownSlot) : inSlot;
      const role = slot?.role;

      // Tree-marked negation, scoped to the innermost clause (see header).
      const neg = classifyNegator(node.attrs, tradition);
      if (neg && clause && (neg === 'nominal' || role === undefined || PREDICATE_SLOTS.has(role))) {
        clause.negated = true;
      }

      for (const c of stack) {
        if (verseId < c.vs) c.vs = verseId;
        if (verseId > c.ve) c.ve = verseId;
        if (c.lang === null) c.lang = tradition === 'G' ? 'G' : (node.attrs['lang'] ?? 'H');
      }
      if (!surface) return; // elided/empty word node

      const lang = tradition === 'G' ? 'G' : ((node.attrs['lang'] ?? 'H') as 'H' | 'A');
      const strongsRaw = tradition === 'G' ? node.attrs['strong'] : node.attrs['strongnumberx'];
      const stg = parseMaculaStrongs(strongsRaw, tradition === 'G' ? 'G' : 'H');
      if (strongsRaw && !stg) note(st, `strongs:${strongsRaw.slice(0, 20)}`);
      if (stg?.compound) st.compounds++;
      const lemma = node.attrs['lemma'] ?? null;
      const base = {
        verseId,
        wordPos: ref.wordPos,
        surface,
        lemma,
        lemmaNorm: lemma ? (lang === 'G' ? normalizeGreek(lemma) : normalizeHebrew(lemma)) : null,
        strongs: stg?.strongs ?? null,
        strongsNum: stg?.num ?? null,
      };
      const kind = node.attrs['class'] ?? '';
      const id = node.attrs['xml:id'] ?? '';
      const partNum = tradition === 'H' ? Number(id.slice(-1)) || 1 : 1;
      const toPronoun = pointsTo(node.attrs['participantref'] ?? node.attrs['referent'], tradition);
      const toSubject = pointsTo(node.attrs['subjref'], tradition);
      words.byId.set(id, {
        ...base,
        partNum,
        english: node.attrs['english']?.replace(/[~*\s]+/g, ' ').trim() || null,
        names: ['noun', 'verb', 'adj', 'num'].includes(kind),
        to: kind === 'pron' ? toPronoun : [],
      });
      const greek = cleanGreek(node.attrs['greek']);
      if (tradition === 'H' && greek) {
        const n = parseInt(node.attrs['greekstrong'] ?? '', 10);
        words.greek.push({ id, greek, greekNum: n || null });
      }
      if (clause && slot?.role === 's') withSubject.add(clause.id);
      if (clause && toSubject.length > 0) {
        pointers.push({ clauseId: clause.id, role: role === 'v' || role === 'vc' ? 's' : null, via: 'verb', id, to: toSubject });
      }
      if (clause && toPronoun.length > 0) {
        const p: Pointer = { clauseId: clause.id, role: null, via: 'pronoun', id, to: toPronoun };
        pointers.push(p);
        slot?.pronouns.push(p);
      } else if (slot && !LIGHT.has(kind)) {
        slot.more = true;
      }

      if (!clause || (!role && flat.length === 0)) return;
      if (role) {
        roles.push({ clauseId: clause.id, role, embedded: 0, ...base });
        st.rolesOut++;
      }
      for (const f of flat) {
        roles.push({ clauseId: f.clauseId, role: f.role, embedded: 1, ...base });
        st.rolesOut++;
      }
      return;
    }
    if (node.tag === 'wg') {
      const isClause = node.attrs['class'] === 'cl';
      let nextSlot = inSlot;
      if (isClause) {
        const parent = stack[stack.length - 1];
        // A clause filling a role slot: propagate that role onto the parent
        // clause for all of the embedded clause's words (embedded=1 rows).
        const clauseRole = normalizeRole(node.attrs['role']) ?? inSlot?.role;
        if (inSlot) inSlot.more = true;
        if (parent && clauseRole === 's') withSubject.add(parent.id);
        if (node.attrs['role'] && !normalizeRole(node.attrs['role'])) {
          st.errRoles++;
          note(st, `role:${node.attrs['role'].slice(0, 40)}`);
        }
        const pushedFlat = parent && clauseRole ? { clauseId: parent.id, role: clauseRole } : null;
        if (pushedFlat) flat.push(pushedFlat);
        const rec: ClauseRec = {
          id: nextClauseId.n++,
          parent: parent ? parent.id : null,
          lang: null,
          kind: node.attrs['clauseType'] ?? node.attrs['clausetype'] ?? null,
          rule: node.attrs['rule'] ?? node.attrs['Rule'] ?? null,
          negated: false,
          vs: Number.MAX_SAFE_INTEGER,
          ve: 0,
        };
        clauses.push(rec);
        st.clausesOut++;
        stack.push(rec);
        // A clause fills its parent's role slot as a whole; its words belong
        // to its own roles, so the inherited slot role does not propagate in.
        for (const kid of node.kids) visit(kid, undefined);
        stack.pop();
        if (pushedFlat) flat.pop();
        return;
      }
      const wgRole = node.attrs['role'];
      if (wgRole) {
        const norm = normalizeRole(wgRole);
        if (norm) nextSlot = slotOf(norm);
        else {
          st.errRoles++;
          note(st, `role:${wgRole.slice(0, 40)}`);
        }
      }
      for (const kid of node.kids) visit(kid, nextSlot);
      return;
    }
    // book / chapter / sentence / error wrappers: descend
    for (const kid of node.kids) visit(kid, inSlot);
  };

  for (const root of roots) visit(root, undefined);

  for (const slot of slots) if (!slot.more) for (const p of slot.pronouns) p.role = slot.role;
  // a verb whose subject is written has it there, and what it points at is something else
  for (const p of pointers) if (p.via === 'verb' && withSubject.has(p.clauseId)) p.role = null;
  words.pointers.push(...pointers);
}

// ---- versification: native tradition -> spine ----

/**
 * Build (tradition, book, chapter, verse) -> spine verse id from the
 * TAHOT/TAGNT alternate-ref columns, mirroring stages/words.ts spine logic.
 */
function buildVerseResolver(core: Database): (tradition: 'H' | 'G', b: number, c: number, v: number) => number | undefined {
  const spine = new Set<number>(
    (core.prepare('SELECT verse_id FROM verses').all() as Array<{ verse_id: number }>).map((r) => r.verse_id),
  );
  const map = new Map<string, number>();

  for (const file of ['TAHOT-1.txt', 'TAHOT-2.txt', 'TAHOT-3.txt', 'TAHOT-4.txt']) {
    for (const cells of stepRows(path.join(RAW, 'stepbible', file), /^[1-9A-Za-z]+\.\d+\.\d+/)) {
      const ref = parseStepRef(cells[0]!);
      if (!ref?.native) continue;
      map.set(`H:${ref.native.bookNum}:${ref.native.chapter}:${ref.native.verse}`, ref.verseId);
    }
  }
  for (const file of ['TAGNT-1.txt', 'TAGNT-2.txt']) {
    for (const cells of stepRows(path.join(RAW, 'stepbible', file), /^[1-9A-Za-z]+\.\d+\.\d+/)) {
      const ref = parseStepRef(cells[0]!);
      if (!ref?.native) continue;
      // TAGNT main ref = modern critical (SBLGNT-style) numbering; when it is
      // off-spine, the bracketed KJV ref is where the spine keeps that verse.
      if (!spine.has(ref.verseId)) {
        const spineId = makeVerseId(ref.native.bookNum, ref.native.chapter, ref.native.verse);
        map.set(`G:${Math.floor(ref.verseId / 1_000_000)}:${Math.floor((ref.verseId % 1_000_000) / 1_000)}:${ref.verseId % 1_000}`, spineId);
      }
    }
  }

  return (tradition, b, c, v) => {
    const mapped = map.get(`${tradition}:${b}:${c}:${v}`);
    if (mapped !== undefined) return mapped;
    const direct = makeVerseId(b, c, v);
    return spine.has(direct) ? direct : undefined;
  };
}

// ---- who a word is about ----

/** Follows a pronoun that points at another pronoun until something says who. */
function landings(byId: Map<string, TreeWord>, ids: string[]): { found: Array<{ id: string; word: TreeWord }>; lost: number } {
  const found = new Map<string, TreeWord>();
  const seen = new Set<string>();
  let lost = 0;
  const follow = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    // some links name a part of the word that isn't there, so they mean the word
    const at = byId.has(id) ? id : ['1', '2', '3', '4', '5'].map((part) => id.slice(0, -1) + part).find((near) => byId.get(near)?.names);
    const word = at === undefined ? undefined : byId.get(at);
    if (!word) lost++;
    else if (word.names || word.to.length === 0) found.set(at!, word);
    else word.to.forEach(follow);
  };
  ids.forEach(follow);
  return { found: [...found].map(([id, word]) => ({ id, word })), lost };
}

// ---- the same word in the words table ----

interface Place {
  wordNum: number;
  partNum: number;
}

interface Aligned {
  form: string;
  num: number | null;
}

/** Pairs two copies of a verse word by word, in order: the pairing with the most words that are spelled or numbered alike. */
export function alignWords(a: Aligned[], b: Aligned[]): Array<number | undefined> {
  const alike = (x: Aligned, y: Aligned): number => (x.form !== '' && x.form === y.form ? 2 : 0) + (x.num !== null && x.num === y.num ? 1 : 0);
  const best = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const both = alike(a[i]!, b[j]!);
      best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, both > 0 ? both + best[i + 1]![j + 1]! : 0);
    }
  }
  const out: Array<number | undefined> = [];
  for (let i = 0, j = 0; i < a.length; i++) {
    while (j < b.length && best[i]![j] === best[i]![j + 1]) j++;
    if (j < b.length && best[i]![j]! > best[i + 1]![j]!) out.push(j++);
    else out.push(undefined);
  }
  return out;
}

/**
 * Where each word of the trees is in the words table, which reads a slightly
 * different text: its Hebrew takes the margin's reading, and its Greek counts
 * the words of every edition. The trees' Greek is the SBL edition's.
 */
function placesOf(byId: Map<string, TreeWord>, study: Database): Map<string, Place> {
  const SBL = 4;
  const inTable = study.prepare(
    `SELECT word_num wordNum, part_num partNum, surface, strongs_num num, lang FROM words
     WHERE verse_id = ? AND CASE WHEN lang = 'G' THEN editions & ${SBL} ELSE is_default END ORDER BY word_num, part_num`,
  );
  const verses = new Map<number, Array<[string, TreeWord]>>();
  for (const w of byId) {
    const verse = verses.get(w[1].verseId);
    if (verse) verse.push(w);
    else verses.set(w[1].verseId, [w]);
  }
  const plain = (surface: string, greek: boolean): string => (greek ? normalizeGreek(surface) : normalizeHebrew(surface));
  const out = new Map<string, Place>();
  for (const [verseId, words] of verses) {
    // the id is the word's place in its own text, and the trees aren't always in that order
    words.sort(([a], [z]) => (a < z ? -1 : 1));
    const table = inTable.all(verseId) as Array<Place & { surface: string; num: number | null; lang: string }>;
    const greek = verseId > 40_000_000;
    alignWords(
      words.map(([, w]) => ({ form: plain(w.surface, greek), num: w.strongsNum })),
      table.map((w) => ({ form: plain(w.surface, greek), num: w.num })),
    ).forEach((j, i) => {
      if (j !== undefined) out.set(words[i]![0], { wordNum: table[j]!.wordNum, partNum: table[j]!.partNum });
    });
  }
  return out;
}

// ---- the Septuagint's words, under the numbers the words table has ----

/**
 * Upstream's number for a Greek word is Strong's, which has numbers for some
 * inflected forms (2071 for ἔσται). The words table puts those under the word
 * itself, so one the New Testament's text doesn't use is looked up by its form
 * there. So is one with no number, and a form that isn't there keeps none.
 */
export interface GreekNumbers {
  of: (greek: string, num: number | null) => number | null;
  /** every number a form has in the New Testament */
  formHas: (greek: string) => Set<number> | undefined;
  /** "and", "the", "to", "him": words with no meaning of their own to translate a noun or a verb with */
  small: (num: number | null) => boolean;
}

export function greekNumbers(study: Database): GreekNumbers {
  const lemmas = new Map<number, string>();
  const forms = new Map<string, Map<number, number>>();
  for (const r of study
    .prepare(`SELECT surface, lemma, strongs_num num, COUNT(*) n FROM words WHERE lang = 'G' AND is_default = 1 AND strongs_num IS NOT NULL GROUP BY 1, 2, 3`)
    .iterate() as Iterable<{ surface: string; lemma: string | null; num: number; n: number }>) {
    lemmas.set(r.num, normalizeGreek(r.lemma ?? ''));
    const form = normalizeGreek(r.surface);
    const nums = forms.get(form) ?? new Map<number, number>();
    nums.set(r.num, (nums.get(r.num) ?? 0) + r.n);
    forms.set(form, nums);
  }
  const small = new Set(
    (
      study
        .prepare(`SELECT strongs_num num, SUM(pos IN ('conjunction','article','preposition','pronoun','particle','conditional')) small, COUNT(*) n
                  FROM words WHERE lang = 'G' AND is_default = 1 AND strongs_num IS NOT NULL GROUP BY 1`)
        .all() as Array<{ num: number; small: number; n: number }>
    )
      .filter((r) => r.small > r.n / 2)
      .map((r) => r.num),
  );
  return {
    small: (num) => num !== null && small.has(num),
    formHas: (greek) => {
      const nums = forms.get(normalizeGreek(greek));
      return nums && new Set(nums.keys());
    },
    of: (greek, num) => {
      const form = normalizeGreek(greek);
      const here = [...(forms.get(form) ?? [])].sort((a, z) => z[1] - a[1]).map(([n]) => n);
      if (here.length === 0 || (num !== null && here.includes(num))) return num;
      // a form that is a dictionary's own word is that word: Jerusalem has two names and upstream one number
      const itself = here.find((n) => lemmas.get(n) === form);
      if (num === null || !lemmas.has(num)) return itself ?? here[0]!;
      // the words table splits some words that have more than one stem (ἐρῶ and ἐρρέθη) over several numbers
      return itself ?? here.find((n) => lemmas.get(n) === lemmas.get(num)) ?? num;
    },
  };
}

/**
 * Upstream lines the Greek words up with the parts of a Hebrew one from left to
 * right, so "and he counted it" (וַיַּחְשְׁבֶהָ, καὶ ἐλογίσθη) has "and" for the verb
 * and "counted" for the "it". Where the noun or verb of a Hebrew word has a small
 * word or none, and one small part of it has the real one, they change places.
 */
export function straighten(parts: Array<{ says: boolean; greek?: { word: string; num: number | null } }>, small: GreekNumbers['small']): boolean {
  const real = (g?: { num: number | null }): boolean => g !== undefined && !small(g.num);
  const lacking = parts.filter((p) => p.says && !real(p.greek));
  const holding = parts.filter((p) => !p.says && real(p.greek));
  if (lacking.length !== 1 || holding.length !== 1) return false;
  [lacking[0]!.greek, holding[0]!.greek] = [holding[0]!.greek, lacking[0]!.greek];
  return true;
}

// ---- stage ----

export function stageSyntax(db: Database, core: Database, study: Database): void {
  const resolveVerse = buildVerseResolver(core);
  const hebDir = path.join(RAW, 'macula', 'hebrew-git', 'WLC', 'lowfat');
  const grkDir = path.join(RAW, 'macula', 'greek-git', 'SBLGNT', 'lowfat');
  for (const d of [hebDir, grkDir]) {
    if (!fs.existsSync(d)) {
      throw new Error(`MACULA lowfat directory missing: ${d} — fetch the pinned sparse checkouts first (see pipeline/build-syntax.ts header).`);
    }
  }

  const insClause = db.prepare(
    'INSERT INTO clauses (clause_id, verse_start, verse_end, lang, kind, rule, parent_clause_id, negated, speaker) VALUES (?,?,?,?,?,?,?,?,NULL)',
  );
  const insRole = db.prepare(
    'INSERT INTO clause_roles (clause_id, role, verse_id, word_pos, surface, lemma, lemma_norm, strongs, strongs_num, embedded, negated) VALUES (?,?,?,?,?,?,?,?,?,?,0)',
  );

  const st: Stats = { errors: new Map(), compounds: 0, errRoles: 0, unmappedVerses: new Set(), clausesOut: 0, rolesOut: 0 };
  const nextClauseId = { n: 1 };
  const words: Words = { byId: new Map(), pointers: [], greek: [] };
  const everyClause = new Set<number>();

  const ingestDir = (dir: string, tradition: 'H' | 'G', filePattern: RegExp): void => {
    const files = fs.readdirSync(dir).filter((f) => filePattern.test(f)).sort();
    if (files.length === 0) throw new Error(`no lowfat XML files in ${dir}`);
    db.transaction(() => {
      for (const f of files) {
        const roots = toTree(parser.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as unknown[]);
        const clauses: ClauseRec[] = [];
        const roles: RoleRow[] = [];
        walkFile(roots, tradition, resolveVerse, nextClauseId, clauses, roles, words, st);
        for (const c of clauses) {
          if (c.vs === Number.MAX_SAFE_INTEGER) continue; // clause with no mappable words
          insClause.run(c.id, c.vs, c.ve, c.lang ?? (tradition === 'G' ? 'G' : 'H'), c.kind, c.rule, c.parent, c.negated ? 1 : 0);
        }
        const kept = new Set(clauses.filter((c) => c.vs !== Number.MAX_SAFE_INTEGER).map((c) => c.id));
        for (const id of kept) everyClause.add(id);
        for (const r of roles) {
          if (!kept.has(r.clauseId)) continue;
          insRole.run(r.clauseId, r.role, r.verseId, r.wordPos, r.surface, r.lemma, r.lemmaNorm, r.strongs, r.strongsNum, r.embedded);
        }
      }
    })();
    log(`${tradition === 'H' ? 'Hebrew (WLC)' : 'Greek (SBLGNT)'}: ${files.length} files ingested`);
  };

  ingestDir(hebDir, 'H', /^\d+-.*-lowfat\.xml$/);
  ingestDir(grkDir, 'G', /^\d+-[a-z0-9]+\.xml$/);

  // Propagate clause negation onto the clause's own (non-embedded) verb rows.
  db.exec(`UPDATE clause_roles SET negated = 1
           WHERE role IN ('v','vc') AND embedded = 0
             AND clause_id IN (SELECT clause_id FROM clauses WHERE negated = 1)`);

  const places = placesOf(words.byId, study);
  log(`words: ${places.size} of ${words.byId.size} found in the words table`);
  if (places.size < words.byId.size * 0.97) throw new Error(`syntax: only ${places.size} of ${words.byId.size} words found in the words table`);

  const insReferent = db.prepare(
    'INSERT INTO referents (clause_id, role, via, verse_id, word_num, part_num, surface, lemma, lemma_norm, strongs, strongs_num, english, at_verse_id, at_word_num) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
  );
  let lost = 0;
  let landed = 0;
  db.transaction(() => {
    for (const p of words.pointers) {
      if (!everyClause.has(p.clauseId)) continue;
      const { found, lost: gone } = landings(words.byId, p.to);
      lost += gone;
      landed += found.length;
      const here = places.get(p.id);
      for (const { id, word: w } of found) {
        insReferent.run(
          p.clauseId, p.role, p.via, words.byId.get(p.id)!.verseId, here?.wordNum ?? null, here?.partNum ?? null,
          w.surface, w.lemma, w.lemmaNorm, w.strongs, w.strongsNum, w.english, w.verseId, places.get(id)?.wordNum ?? null,
        );
      }
    }
  })();
  log(`referents: ${words.pointers.length} verbs and pronouns point at ${landed} words, ${lost} links lead nowhere`);
  if (lost > landed / 100) throw new Error(`syntax: ${lost} referent links lead nowhere — id format change upstream?`);

  const numbers = greekNumbers(study);
  const insGreek = db.prepare('INSERT INTO septuagint (verse_id, word_num, part_num, strongs_num, greek, greek_num) VALUES (?,?,?,?,?,?)');
  let renumbered = 0;
  let moved = 0;
  const greekOf = new Map(
    words.greek.map((g) => {
      const num = numbers.of(g.greek, g.greekNum);
      if (num !== g.greekNum) renumbered++;
      return [g.id, { word: g.greek, num }];
    }),
  );
  const hebrewWords = new Map<string, Array<{ id: string; says: boolean; greek?: { word: string; num: number | null } }>>();
  for (const [id, w] of words.byId) {
    if (!id.startsWith('o')) continue;
    const whole = id.slice(0, -1);
    const part = { id, says: w.names, greek: greekOf.get(id) };
    const parts = hebrewWords.get(whole);
    if (parts) parts.push(part);
    else hebrewWords.set(whole, [part]);
  }
  db.transaction(() => {
    for (const parts of hebrewWords.values()) {
      if (straighten(parts, numbers.small)) moved++;
      for (const { id, greek } of parts) {
        if (!greek) continue;
        const w = words.byId.get(id)!;
        const here = places.get(id);
        insGreek.run(w.verseId, here?.wordNum ?? null, here?.partNum ?? null, w.strongsNum, greek.word, greek.num);
      }
    }
  })();
  log(`septuagint: ${words.greek.length} Hebrew words with a Greek one, ${renumbered} put under the words table's number, ${moved} moved to the noun or verb they translate`);
  if (moved > 6_000) throw new Error(`syntax: ${moved} Greek words had to be moved — the alignment changed upstream?`);

  // ---- loud failure on data problems ----
  if (st.errors.size > 0) {
    const entries = [...st.errors.entries()].sort((a, z) => z[1] - a[1]);
    const total = entries.reduce((s, [, n]) => s + n, 0);
    log(`MACULA WARNINGS (${total} rows affected):`);
    for (const [k, n] of entries.slice(0, 20)) log(`  ${n}x ${k}`);
  }
  // The pinned macula-greek commit contains exactly 6 wg nodes whose role is an
  // upstream error string ('err__subordinated simple cl.,...'); tolerate those
  // known defects but nothing more.
  if (st.errRoles > 10) {
    throw new Error(`syntax: ${st.errRoles} unparseable role codes — inspect before shipping`);
  }
  if (st.unmappedVerses.size > 0) {
    log(`unmapped native verses (${st.unmappedVerses.size}): ${[...st.unmappedVerses].slice(0, 10).join(', ')}${st.unmappedVerses.size > 10 ? ' …' : ''}`);
  }
  if (st.unmappedVerses.size > 20) {
    throw new Error(`syntax: ${st.unmappedVerses.size} native verses could not be mapped to the spine — versification mapping is broken`);
  }
  if (st.compounds > 50) {
    throw new Error(`syntax: unexpectedly many compound Strong's values (${st.compounds}) — format change upstream?`);
  }
  log(`clauses: ${st.clausesOut}, role rows: ${st.rolesOut}, negated-clause verb rows updated`);
}

export function verifySyntax(db: Database, core: Database, study: Database): void {
  const one = <T>(sql: string, ...args: unknown[]): T => db.prepare(sql).get(...args) as T;
  const assert = (cond: boolean, msg: string): void => {
    if (!cond) throw new Error(`syntax verify failed: ${msg}`);
  };

  const roles = (db.prepare('SELECT DISTINCT role FROM clause_roles').all() as Array<{ role: string }>).map((r) => r.role);
  for (const r of roles) assert(KNOWN_ROLES.has(r), `unknown role '${r}' in clause_roles`);

  const nClauses = one<{ n: number }>('SELECT COUNT(*) n FROM clauses').n;
  const nRoles = one<{ n: number }>('SELECT COUNT(*) n FROM clause_roles').n;
  assert(nClauses > 120_000, `too few clauses (${nClauses})`);
  assert(nRoles > 400_000, `too few role rows (${nRoles})`);

  // Coverage: nearly every spine verse should be touched by at least one clause.
  const cov = (lo: number, hi: number, label: string, min: number): void => {
    const spine = (core.prepare('SELECT COUNT(*) n FROM verses WHERE verse_id BETWEEN ? AND ?').get(lo, hi) as { n: number }).n;
    const covered = one<{ n: number }>('SELECT COUNT(DISTINCT verse_id) n FROM clause_roles WHERE verse_id BETWEEN ? AND ?', lo, hi).n;
    const ratio = covered / spine;
    log(`coverage ${label}: ${covered}/${spine} verses (${(ratio * 100).toFixed(1)}%)`);
    assert(ratio >= min, `${label} clause coverage ${(ratio * 100).toFixed(1)}% < ${min * 100}%`);
  };
  cov(1_000_000, 39_999_999, 'OT', 0.95);
  cov(40_000_000, 66_999_999, 'NT', 0.95);

  // Fixtures: known clause structures must be present and queryable.
  const clauseWith = (verb: number, subj: number | null, verseLo: number, verseHi: number, negated = false): number => {
    const row = db
      .prepare(
        `SELECT c.clause_id n FROM clauses c
         WHERE c.verse_start BETWEEN ? AND ?
           AND EXISTS (SELECT 1 FROM clause_roles r WHERE r.clause_id = c.clause_id AND r.role IN ('v','vc') AND r.strongs_num = ? ${negated ? 'AND r.negated = 1' : ''})
           ${subj === null ? '' : "AND EXISTS (SELECT 1 FROM clause_roles r WHERE r.clause_id = c.clause_id AND r.role = 's' AND r.strongs_num = ?)"}
         LIMIT 1`,
      )
      .get(...(subj === null ? [verseLo, verseHi, verb] : [verseLo, verseHi, verb, subj])) as { n: number } | undefined;
    return row?.n ?? 0;
  };
  assert(clauseWith(1254, 430, 1_001_001, 1_001_001) > 0, 'Gen 1:1 "God created" clause missing');
  assert(clauseWith(2142, 430, 1_008_001, 1_008_001) > 0, 'Gen 8:1 "God remembered" clause missing');
  assert(clauseWith(2142, 430, 2_002_024, 2_002_024) > 0, 'Exod 2:24 "God remembered" clause missing');
  assert(clauseWith(4100, null, 43_003_018, 43_003_018, true) > 0, 'John 3:18 negated "believe" clause missing');
  // Robinson -N beyond PRT-N: οὐδεὶς (A-NSM-N) negates "no one has seen" (John 1:18).
  assert(clauseWith(3708, null, 43_001_018, 43_001_018, true) > 0, 'John 1:18 "no one has seen" not marked negated');
  // Constituent negation must NOT flag the verb: Rom 16:4 "not only I give thanks".
  assert(clauseWith(2168, null, 45_016_004, 45_016_004, false) > 0, 'Rom 16:4 "give thanks" clause missing');
  assert(clauseWith(2168, null, 45_016_004, 45_016_004, true) === 0, 'Rom 16:4 "give thanks" wrongly marked negated (constituent negation leaked)');
  // Clausal subjects are searchable via embedded rows: "the one believing…has
  // been judged" (John 3:18) — subject contains πιστεύω, verb κρίνω.
  const embSubj = db
    .prepare(
      `SELECT COUNT(*) n FROM clauses c
       WHERE c.verse_start BETWEEN 43003018 AND 43003018
         AND EXISTS (SELECT 1 FROM clause_roles r WHERE r.clause_id = c.clause_id AND r.role = 's' AND r.strongs_num = 4100)
         AND EXISTS (SELECT 1 FROM clause_roles r WHERE r.clause_id = c.clause_id AND r.role IN ('v','vc') AND r.strongs_num = 2919)`,
    )
    .get() as { n: number };
  assert(embSubj.n > 0, 'John 3:18 clausal subject (ὁ πιστεύων) not searchable as subject');

  // Who an unwritten subject is: "I will remember my covenant" (Gen 9:15) is God,
  // named three verses up, and "God took him" (Gen 5:24) is Enoch.
  const about = (verseId: number, via: string, role: string | null, strongsNum: number): number =>
    one<{ n: number }>('SELECT COUNT(*) n FROM referents WHERE verse_id = ? AND via = ? AND role IS ? AND strongs_num = ?', verseId, via, role, strongsNum).n;
  assert(about(1_009_015, 'verb', 's', 430) > 0, 'Gen 9:15 "I will remember" does not lead to God');
  assert(about(43_011_035, 'verb', 's', 2424) === 0, 'John 11:35 writes its subject, and a link says it again');
  assert(about(1_024_001, 'verb', 's', 3068) === 0, 'Gen 24:1 writes "the LORD blessed", and a link says it again');
  assert(about(1_005_024, 'pronoun', 'o', 2585) > 0, 'Gen 5:24 "God took him" does not lead to Enoch');
  const say = (via: string, lang: string): number =>
    one<{ n: number }>(`SELECT COUNT(DISTINCT (verse_id * 1000 + word_num) * 10 + part_num) n FROM referents WHERE via = ? AND verse_id ${lang === 'H' ? '<' : '>'} 40000000`, via).n;
  for (const [via, lang, least] of [['verb', 'H', 40_000], ['verb', 'G', 16_000], ['pronoun', 'H', 45_000], ['pronoun', 'G', 14_000]] as const) {
    assert(say(via, lang) > least, `too few ${lang} ${via} links (${say(via, lang)})`);
  }

  // The Septuagint's words. The two letters upstream swaps have to be back in
  // place, or "sent out" (ἐξαπέστειλεν) isn't a word.
  const inGreek = (hebrew: number, greek: number): number => one<{ n: number }>('SELECT COUNT(*) n FROM septuagint WHERE strongs_num = ? AND greek_num = ?', hebrew, greek).n;
  assert(inGreek(1285, 1242) > 240, `covenant is διαθήκη only ${inGreek(1285, 1242)} times`);
  assert(inGreek(1961, 1510) > 1_000, `"to be" is εἰμί only ${inGreek(1961, 1510)} times, so inflected numbers are still in`);
  assert(inGreek(5315, 5590) > 500, `soul is ψυχή only ${inGreek(5315, 5590)} times`);
  const spelled = one<{ n: number; ok: number }>(`SELECT COUNT(*) n, SUM(greek LIKE '%ψυχ%' OR greek LIKE '%Ψυχ%') ok FROM septuagint WHERE strongs_num = 5315 AND greek_num = 5590`);
  assert(spelled.ok > spelled.n * 0.95, 'xi and chi are the wrong way round again');
  // "and he counted it" (Gen 15:6): the verb has "counted" and not "and"
  assert(one<{ n: number }>('SELECT COUNT(*) n FROM septuagint WHERE verse_id = 1015006 AND strongs_num = 2803 AND greek_num = 3049').n === 1, 'Gen 15:6 "counted" is not λογίζομαι');
  // and against the New Testament's own text: a form that's in both is the same word in both
  const numbers = greekNumbers(study);
  let same = 0;
  let known = 0;
  for (const r of db.prepare('SELECT greek, greek_num num FROM septuagint WHERE greek_num IS NOT NULL').iterate() as Iterable<{ greek: string; num: number }>) {
    const there = numbers.formHas(r.greek);
    if (!there) continue;
    known++;
    if (there.has(r.num)) same++;
  }
  log(`septuagint: ${((same / known) * 100).toFixed(1)}% of ${known} forms the New Testament has too are numbered as they are there`);
  assert(same > known * 0.998, 'Septuagint numbers do not match the words table');

  const negated = one<{ n: number }>('SELECT COUNT(*) n FROM clauses WHERE negated = 1').n;
  assert(negated > 3_000, `too few negated clauses (${negated})`);

  log(`verify ok: ${nClauses} clauses, ${nRoles} role rows, ${negated} negated clauses`);
}
