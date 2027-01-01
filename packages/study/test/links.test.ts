import { randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { BOOKS, chapterUnits, resolveScope } from '@divine-creative-ministries/bible-core';
import { lookLink, type Shared } from '@bible-cli/api-schema';
import { bookSlug, listenLink, lockLabel, lockShared, openLabel, openShared, passageLink, passagePath, readLink, runs, sharedLink } from '../src/links.ts';
import { lock, newKey, setHost } from '../src/index.ts';

beforeAll(() => setHost({ open: () => Promise.reject(new Error('no database here')), randomBytes: (n) => new Uint8Array(randomBytes(n)) }));

describe('a link to a passage', () => {
  it('says where it leads, and comes back the same', () => {
    expect(passageLink('BSB', [43015005, 43015004, 43015007])).toBe('https://biblecli.org/read/bsb/john/15/4-5,7');
    expect(passageLink('KJV', [19023001])).toBe('https://biblecli.org/read/kjv/psalms/23/1');
    expect(readLink('https://biblecli.org/read/bsb/john/15/4-5,7')).toEqual({ to: 'passage', translation: 'BSB', book: 43, chapter: 15, verses: [43015004, 43015005, 43015007] });
    expect(readLink('https://biblecli.org/read/web/song-of-solomon/2')).toEqual({ to: 'passage', translation: 'WEB', book: 22, chapter: 2, verses: [] });
  });

  it('works for every book, and no two share a name', () => {
    expect(new Set(BOOKS.map((b) => bookSlug(b.bookNum))).size).toBe(66);
    for (const b of BOOKS) expect(readLink(`https://biblecli.org${passagePath('ASV', b.bookNum, b.chapters)}`)).toMatchObject({ book: b.bookNum, chapter: b.chapters, translation: 'ASV' });
  });

  it('stays in one chapter, whatever was picked', () => {
    expect(passageLink('BSB', [43015027, 43016001])).toBe('https://biblecli.org/read/bsb/john/15/27');
    expect(runs([5, 4, 4, 9])).toEqual([[4, 5], [9, 9]]);
  });

  it('always leads somewhere, however many separate verses were picked', () => {
    for (const n of [1, 31, 32, 88]) expect(readLink(passageLink('BSB', Array.from({ length: n }, (_, i) => 19119001 + i * 2))), `${n}`).toMatchObject({ book: 19, chapter: 119, verses: expect.objectContaining({ length: n > 31 ? 0 : n }) });
  });

  it('takes the ways an address gets changed on its way', () => {
    const same = readLink('https://biblecli.org/read/bsb/john/15/5');
    for (const url of ['https://biblecli.org/read/bsb/john/15/5/', 'https://www.biblecli.org/read/BSB/John/15/5?utm_source=x', ' https://biblecli.org/read/bsb/jn/15/5#v5 ', 'https://biblecli.org/read/bsb/john/15/5%2C5']) expect(readLink(url)).toEqual(same);
  });

  it('can say what to have open over the passage', () => {
    const verse = passageLink('BSB', [43015004]);
    const at = readLink(verse);
    expect(lookLink(verse, 'interlinear', 'G3306')).toBe('https://biblecli.org/read/bsb/john/15/4?look=interlinear&word=G3306');
    expect(readLink(lookLink(verse, 'interlinear', 'G3306'))).toEqual({ ...at, look: 'interlinear', word: 'G3306' });
    expect(readLink(lookLink(verse, 'cross_references'))).toEqual({ ...at, look: 'cross_references' });
    expect(readLink(`${verse}/?utm_source=x&look=compare#v4`)).toEqual({ ...at, look: 'compare' });
    // a way to look, or a word, that this version doesn't know still leads to the verse
    for (const extra of ['look=hologram', 'outlook=compare', 'look=', 'word=G3306', 'look=%ZZ']) expect(readLink(`${verse}?${extra}`), extra).toEqual(at);
    for (const extra of ['look=interlinear&word=javascript:x', 'look=interlinear&word=G333306']) expect(readLink(`${verse}?${extra}`), extra).toEqual({ ...at, look: 'interlinear' });
    // and there's no verse to look closer at in a whole chapter
    expect(readLink('https://biblecli.org/read/bsb/john/15?look=compare')).toEqual(readLink('https://biblecli.org/read/bsb/john/15'));
  });

  it('can ask to have it read aloud, from a verse or from the top', () => {
    const verse = passageLink('BSB', [43015004]);
    expect(listenLink(verse)).toBe('https://biblecli.org/read/bsb/john/15/4?listen=1');
    expect(readLink(listenLink(verse))).toEqual({ ...readLink(verse), listen: true });
    expect(readLink('https://biblecli.org/read/bsb/john/15?listen=1')).toEqual({ ...readLink('https://biblecli.org/read/bsb/john/15'), listen: true });
    for (const extra of ['listen=0', 'listen', 'glisten=1', 'listen=true']) expect(readLink(`${verse}?${extra}`), extra).toEqual(readLink(verse));
  });

  it('is nothing when there’s no such place', () => {
    for (const path of ['read/bsb/john/22', 'read/bsb/john/0', 'read/niv/john/3', 'read/bsb/hezekiah/3', 'read/bsb/john', 'read/bsb/john/3/x', 'read/bsb/john/3/16/more', 'read/bsb/john/3/%ZZ', '', 'docs'])
      expect(readLink(`https://biblecli.org/${path}`), path).toBeNull();
    for (const url of ['https://biblecli.org.evil.com/read/bsb/john/3', 'https://evil.com/https://biblecli.org/read/bsb/john/3', 'http://biblecli.org/read/bsb/john/3', 'biblecli://signed-in']) expect(readLink(url), url).toBeNull();
  });
});

const note: Shared = { kind: 'note', at: 1_798_000_000_000, by: null, translation: 'BSB', title: 'Abide', body_md: 'Remaining comes *before* fruit. חֶסֶד', type: 'journal', anchors: [{ start: 43015004, end: 43015005 }], quote: null };

describe('a link to something of yours', () => {
  const id = 'AbCdEfGhIjKlMnOpQrStUv';

  it('carries its key after the #, and knows when that was lost', () => {
    const key = newKey();
    const url = sharedLink('note', id, key);
    expect(url).toBe(`https://biblecli.org/shared/note/${id}#${key}`);
    expect(readLink(url)).toEqual({ to: 'shared', kind: 'note', id, key });
    expect(readLink(url.split('#')[0]!)).toEqual({ to: 'shared', kind: 'note', id, key: null });
    expect(readLink(url.slice(0, -3))).toEqual({ to: 'shared', kind: 'note', id, key: null });
    expect(readLink(`https://biblecli.org/shared/diary/${id}#${key}`)).toBeNull();
    expect(readLink(`https://biblecli.org/shared/note/short#${key}`)).toBeNull();
  });

  it('is on your list by name, for your devices only', () => {
    const study = newKey();
    const label = { kind: 'note' as const, of: '01KDAY', key: newKey(), title: 'Abide' };
    const locked = lockLabel(study, label);
    expect(locked.length).toBeLessThan(4000);
    expect(openLabel(study, locked)).toEqual(label);
    expect(openLabel(newKey(), locked)).toBeNull();
    expect(openLabel(study, lock(study, 'shared link label', 0, { ...label, key: 'short' }))).toBeNull();
    // the copy itself is locked as something else
    expect(openLabel(study, lockShared(study, note))).toBeNull();
  });

  it('opens with its own key and no other', () => {
    const key = newKey();
    const box = lockShared(key, note);
    expect(openShared(key, box)).toEqual(note);
    expect(openShared(newKey(), box)).toBeNull();
    expect(openShared(key, `${box.slice(0, -2)}AA`)).toBeNull();
    expect(openShared(key, 'not a box')).toBeNull();
    for (const word of ['Abide', 'Remaining', 'note']) expect(Buffer.from(box, 'base64url').toString('latin1')).not.toContain(word);
  });

  it('won’t take a box that was locked as something else', () => {
    const key = newKey();
    expect(openShared(key, lock(key, 'note/01J', 5, note))).toBeNull();
  });
});

describe('reading what somebody else’s device sent', () => {
  const key = () => newKey();
  const through = (x: unknown) => {
    const k = key();
    return openShared(k, lock(k, 'shared link', 0, x));
  };

  it('keeps what it knows and drops the rest', () => {
    expect(through({ ...note, conversation_url: 'https://evil.com', type: 'nonsense', translation: 'XYZ', anchors: [{ start: 43015004, end: 43015005, extra: 1 }, { start: 5, end: 1 }, 'x', { start: 43015009, end: 43015001 }] })).toEqual({ ...note, type: 'journal' });
  });

  it('is nothing without its main part, or of a kind from a newer version', () => {
    for (const x of [null, 5, 'note', [], {}, { ...note, body_md: ' ', title: null }, { ...note, kind: 'widget' }, { kind: 'report', title: 'No body' }, { kind: 'plan', name: 'P', scope: 'John', units: [] }, { kind: 'question', text: '' }]) expect(through(x)).toBeNull();
  });

  it('calls every passage by its own name', () => {
    const at = { ref: 'John 3:16', start: 19023001, end: 19023003 };
    const real = { ...at, ref: 'Psalm 23:1–3' };
    expect(
      through({ kind: 'report', title: 'T', blocks: [{ type: 'scripture', at, translation: 'BSB' }, { type: 'idea', text: 'x', at }, { type: 'thread', items: [{ text: 'a', at }, { text: 'b' }] }] }),
    ).toMatchObject({ blocks: [{ at: real }, { at: real }, { items: [{ text: 'a', at: real }, { text: 'b' }] }] });
    expect(
      through({
        kind: 'plan', name: 'P', scope: 'Two readings', units: [{ label: 'John 3', start: 19063001, end: 19063008 }, { label: 'Genesis 1', start: 43001000, end: 43001999 }],
        guide: { after: [{ type: 'verse', at }], days: [{ day: 1, after: [{ type: 'quiz', questions: [{ text: 'Where?', at }] }] }] },
      }),
    ).toMatchObject({ units: [{ label: 'Psalms 63:1–8' }, { label: 'John 1' }], guide: { after: [{ at: real }], days: [{ after: [{ questions: [{ at: real }] }] }] } });
  });

  it('gives a plan’s readings the names they had', () => {
    for (const units of [chapterUnits(resolveScope('Obadiah-Jonah')), chapterUnits(resolveScope('Psalms 1-3')), chapterUnits(resolveScope('Jude'))]) expect(through({ kind: 'plan', name: 'P', scope: 'x', units })).toMatchObject({ units });
  });

  it('reads a report’s parts, a plan’s guide and an answer the way they’re read anywhere else', () => {
    expect(through({ kind: 'report', title: 'T', blocks: [{ type: 'text', text: 'Hi' }, { type: 'hologram' }] })).toMatchObject({ blocks: [{ type: 'text', text: 'Hi' }, { type: 'text', text: 'This part needs a newer version of Bible CLI.' }] });
    expect(through({ kind: 'plan', name: 'P', scope: 'John', pace: -4, units: [{ label: 'John 1', start: 43001000, end: 43001999 }], guide: { about: 'Slowly.', junk: 1 } })).toMatchObject({ pace: 1, unit: 'chapter', guide: { about: 'Slowly.' } });
    expect(through({ kind: 'question', text: 'Why?', answer: { body_md: 'Because.', refs: 'no', sources: ['a', 5], by: 'Claude' } })).toMatchObject({ answer: { body_md: 'Because.', refs: [], sources: ['a'], by: 'Claude' } });
  });
});
