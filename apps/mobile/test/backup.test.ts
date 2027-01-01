import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackupError, countsOf, describeCounts, readBackup, restoreBackup } from '@/data/backup';
import { DEFAULT_SETTINGS, settings, updateSettings } from '@/data/settings';
import * as user from '@/data/user';

vi.mock('@/data/packs', () => ({ TRANSLATIONS: ['BSB', 'KJV', 'WEB', 'ASV'], isInstalled: (t: string) => t === 'BSB' }));

const JOHN = 43_001_000;
const NOTHING = { highlights: 0, notes: 0, questions: 0, research: 0, plans: 0, widgets: 0, recordings: 0, marks: 0, answers: 0, reading: 0 };
const note = (body_md: string, more: Partial<Parameters<typeof user.saveNote>[0]> = {}) => user.saveNote({ body_md, type: 'journal', anchors: [{ start: JOHN + 1, end: JOHN + 3 }], agent_visible: true, ...more });
const exported = async () => JSON.stringify(await user.exportAll());
const colors = async () => (await user.allHighlights()).map((h) => [h.verse_start - JOHN, h.verse_end - JOHN, h.color_key]);
/** A backup file with one kind of row in it. */
const file = (part: Record<string, unknown>) => JSON.stringify({ format: 'bible-cli-export', version: 1, exported_at: '2026-12-01T12:00:00Z', ...part });
const ID = '01HZZZZZZZZZZZZZZZZZZZZZZZ';

beforeEach(async () => {
  await user.deleteAllLocalData();
  settings.set({ ...DEFAULT_SETTINGS });
});

describe('a backup made and restored', () => {
  it('brings everything back to an empty phone', async () => {
    await user.setHighlight([JOHN + 1, JOHN + 2, JOHN + 9], 'sage');
    await user.changeKind('sage', { label: 'Hope' });
    await note('In the beginning', { title: 'Light' });
    await note('Lord, help', { type: 'prayer', agent_visible: false });
    await user.createPlan({ name: 'Mark', scope: 'Mark', pace: 2, start_date: '2026-12-01' });
    await user.recordRead(43, 1, 'BSB');
    updateSettings({ theme: 'sepia', fontSizeIndex: 5, position: { book: 19, chapter: 119 } });
    const before = JSON.parse(await exported());

    await user.deleteAllLocalData();
    settings.set({ ...DEFAULT_SETTINGS });
    const added = await restoreBackup(readBackup(JSON.stringify(before)));

    expect(added).toEqual({ ...NOTHING, highlights: 2, notes: 2, plans: 1, reading: 1 });
    const after = JSON.parse(await exported());
    for (const part of ['highlights', 'notes', 'plans', 'reading_history', 'color_legend']) expect(after[part]).toEqual(before[part]);
    expect(settings.get()).toMatchObject({ theme: 'sepia', fontSizeIndex: 5, position: { book: 19, chapter: 119 } });
  });

  it('brings back your name and picture, unless you’ve changed them since', async () => {
    const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    await user.keepProfile({ name: 'Ruth', photo });
    const b = readBackup(await exported());
    await user.deleteAllLocalData();
    // they aren't something to count
    expect(await restoreBackup(b)).toEqual(NOTHING);
    expect(await user.profile()).toEqual({ name: 'Ruth', photo });
    await user.keepProfile({ name: 'Naomi' }, Date.now() + 1000);
    await restoreBackup(b);
    expect(await user.profile()).toEqual({ name: 'Naomi', photo });
    // a picture from somewhere else isn't one
    const at = Date.now() + 5000;
    await restoreBackup(readBackup(file({ profile: [{ id: user.PROFILE_ID, name: 'Orpah', photo: 'https://example.org/x.jpg', created_at: 5, updated_at: at }] }), at));
    expect(await user.profile()).toEqual({ name: 'Orpah', photo: null });
  });

  it('brings notes back in their folders', async () => {
    const [sermons] = [await user.addFolder('Sermons'), await user.addFolder('Empty')];
    const id = await note('On the vine', { folder: sermons });
    const b = readBackup(await exported());
    await user.deleteFolder(sermons);
    await restoreBackup(b);
    expect((await user.getNote(id))!.folder).toEqual({ id: sermons, name: 'Sermons' });
    // on another phone, which has made a folder by that name since
    await user.deleteAllLocalData();
    vi.setSystemTime(Date.now() + 1000);
    await note('Mine', { folder: await user.addFolder('sermons') });
    vi.useRealTimers();
    expect(await restoreBackup(b)).toEqual({ ...NOTHING, notes: 1 });
    expect((await user.listFolders()).map((f) => [f.name, f.notes])).toEqual([['Empty', 0], ['Sermons', 2]]);
  });

  it('brings a prayer back with the days you prayed it, and how it was answered', async () => {
    const id = await note('For Rosa', { type: 'prayer' });
    for (const day of ['2026-12-03', '2026-12-05']) await user.setPrayed(id, day, true);
    await user.setAnswered(id, { on: '2026-12-09', how: 'It came.' });
    const text = await exported();
    await user.deleteAllLocalData();
    expect(await restoreBackup(readBackup(text))).toEqual({ ...NOTHING, notes: 1 });
    expect(await user.getNote(id)).toMatchObject({ prayed: ['2026-12-03', '2026-12-05'], answered_on: '2026-12-09', answer: 'It came.' });
    // a day marked twice in the file is still one, and one for a note that isn't there is nothing
    const day = (n: number, note_id: string) => ({ id: `01HZZZZZZZZZZZZZZZZZZZZZZ${n}`, note_id, day: '2026-12-05', created_at: 5, updated_at: 5 });
    await restoreBackup(readBackup(file({ days_prayed: [day(1, id), day(2, id), day(3, ID)] })));
    expect((await user.getNote(id))!.prayed).toEqual(['2026-12-03', '2026-12-05']);
    expect((JSON.parse(await exported()) as { days_prayed: unknown[] }).days_prayed).toHaveLength(2);
  });

  it('brings a plan back with what an agent put around it, and what you wrote for it', async () => {
    const id = await user.createPlan({ name: 'Mark', scope: 'Mark', pace: 2, start_date: '2026-12-01' });
    const guide = { about: 'It moves fast.', after: [{ type: 'question', text: 'What surprised you?' }], days: [{ day: 2, title: 'By the lake' }] };
    await user.applyChanges([{ rev: 1, type: 'guide', id, gone: false, guide: { id, guide, source: { kind: 'agent', agent_id: 'agt_1', display_name: 'Claude' }, created_at: 5, at: 5 } } as never]);
    const ask = { type: 'question', text: 'What surprised you?' } as const;
    await user.writeForPlan((await user.getPlan(id))!, ask, { id: null, day: 1, text: 'How sudden it all is', visible: false });
    const b = readBackup(await exported());

    await user.deleteAllLocalData();
    expect(await restoreBackup(b)).toEqual({ ...NOTHING, notes: 1, plans: 1 });
    expect(await user.getGuide(id)).toEqual({ guide, by: 'Claude' });
    expect(user.writtenFor(await user.notesForPlan(id), ask, 1)).toMatchObject({ body_md: 'How sudden it all is', agent_visible: false });
    // and once you've taken it out, an old backup is the only thing that brings it back
    await user.removeGuide(id);
    expect(await user.getGuide(id)).toBeNull();
    expect(await restoreBackup(b)).toEqual(NOTHING);
    expect(await user.getGuide(id)).toEqual({ guide, by: 'Claude' });
  });

  it('brings back a highlight that starts on a psalm’s title', async () => {
    await user.setHighlight([19_003_000, 19_003_001, 19_003_002], 'lilac');
    const b = readBackup(await exported());
    await user.deleteAllLocalData();
    await restoreBackup(b);
    expect((await user.allHighlights()).map((h) => [h.verse_start, h.verse_end])).toEqual([[19_003_000, 19_003_002]]);
  });

  it('adds nothing the second time', async () => {
    await user.setHighlight([JOHN + 1], 'amber');
    await note('Once');
    const b = readBackup(await exported());
    expect(await restoreBackup(b)).toEqual(NOTHING);
    expect(await user.listNotes()).toHaveLength(1);
  });

  it('brings back what was deleted since, as a new edit', async () => {
    const id = await note('Keep me');
    await user.setHighlight([JOHN + 4], 'rose');
    const b = readBackup(await exported());
    await user.deleteNote(id);
    await user.setHighlight([JOHN + 4], null);
    const later = Date.now() + 1000;
    expect(await restoreBackup(b, later)).toEqual({ ...NOTHING, highlights: 1, notes: 1 });
    expect((await user.getNote(id))?.updated_at).toBe(later);
    expect(await colors()).toEqual([[4, 4, 'rose']]);
  });
});

describe('what’s on the phone stays', () => {
  it('keeps a note edited after the backup', async () => {
    const id = await note('First');
    const b = readBackup(await exported());
    await new Promise((r) => setTimeout(r, 5));
    await user.saveNote({ id, body_md: 'Second', type: 'journal', anchors: [], agent_visible: true });
    expect(await restoreBackup(b)).toEqual(NOTHING);
    expect((await user.getNote(id))?.body_md).toBe('Second');
  });

  it('colors only the verses that have none', async () => {
    await user.setHighlight([1, 2, 3, 4, 5].map((v) => JOHN + v), 'sky');
    const b = readBackup(await exported());
    await user.setHighlight([JOHN + 3], 'amber');
    await user.setHighlight([1, 2, 4, 5].map((v) => JOHN + v), null);
    await restoreBackup(b);
    expect(await colors()).toEqual([[1, 2, 'sky'], [3, 3, 'amber'], [4, 5, 'sky']]);
  });

  it('keeps both highlights when a file gives two the same id', async () => {
    const row = { id: ID, color_key: 'sky', tags: '[]', created_at: 5, updated_at: 5 };
    await restoreBackup(readBackup(file({ highlights: [{ ...row, verse_start: JOHN + 1, verse_end: JOHN + 1 }, { ...row, verse_start: JOHN + 7, verse_end: JOHN + 8 }] })));
    expect(await colors()).toEqual([[1, 1, 'sky'], [7, 8, 'sky']]);
  });

  it('keeps names and settings you’ve already changed', async () => {
    await user.changeKind('rose', { label: 'Warning' });
    updateSettings({ theme: 'dark' });
    const b = readBackup(file({ color_legend: [{ key: 'rose', label: 'Love' }, { key: 'sky', label: 'Heaven' }], settings: { theme: 'light', font: 'inter', translation: 'KJV' } }));
    await restoreBackup(b);
    const legend = Object.fromEntries((await user.colorLegend()).map((l) => [l.key, l.label]));
    expect(legend).toMatchObject({ rose: 'Warning', sky: 'Heaven' });
    // the KJV isn't downloaded here, so the reader stays on one that is
    expect(settings.get()).toMatchObject({ theme: 'dark', font: 'inter', translation: 'BSB' });
  });
});

describe('your own kinds of highlights', () => {
  it('come back with their colors, their order and what was marked with them', async () => {
    const names = await user.addKind({ label: 'Names of God', page: 48, shade: 0 });
    const old = await user.addKind({ label: 'Covenant', page: 20, shade: 2 });
    await user.moveKind(names, 0);
    await user.changeKind('sky', { page: 60, shade: 3 });
    await user.setHighlight([JOHN + 1, JOHN + 2], names);
    await user.setHighlight([JOHN + 5], old);
    await user.changeKind(old, { hidden: true });
    const before = JSON.parse(await exported());
    const legend = await user.colorLegend();

    await user.deleteAllLocalData();
    await restoreBackup(readBackup(JSON.stringify(before)));
    expect(await user.colorLegend()).toEqual(legend);
    expect(legend.map((l) => l.key)).toEqual([names, 'amber', 'rose', 'sage', 'sky', 'lilac', old]);
    expect(await colors()).toEqual([[1, 2, names], [5, 5, old]]);
    expect(JSON.parse(await exported()).highlights).toEqual(before.highlights);
  });

  it('go after the ones on this phone, which stay as they are', async () => {
    const mine = await user.addKind({ label: 'Kingdom', page: 34, shade: 1 });
    await restoreBackup(readBackup(file({ color_legend: [{ key: 'lilac.abcd1234', label: 'Names', page: 30, shade: 2 }, { key: 'amber', label: 'Promise' }, { key: 'rose', label: 'Love' }, { key: mine, label: 'Something else', page: 1, shade: 1 }] })));
    expect((await user.colorLegend()).map((l) => [l.key, l.label])).toEqual([['amber', 'Promise'], ['rose', 'Love'], ['sage', 'Insight'], ['sky', 'Question'], ['lilac', 'Prayer'], [mine, 'Kingdom'], ['lilac.abcd1234', 'Names']]);
  });

  it('aren’t taken from a file when they make no sense', () => {
    const b = readBackup(file({ color_legend: [{ key: 'neon', label: 'x', page: 1, shade: 1 }, { key: 'sky.abcd1234', label: 'No color' }, { key: 'sky.abcd1235', label: 'x', page: 67, shade: 1 }, { key: 'sky.abcd1236', label: ' ', page: 3, shade: 1 }, 7, { key: 'sky.abcd1237', label: 'Good', page: 3, shade: 1 }] }));
    expect(b.legend).toEqual([{ key: 'sky.abcd1237', label: 'Good', page: 3, shade: 1, hidden: false }]);
  });
});

describe('a file can’t open anything up to agents', () => {
  it('never carries consent, sharing or the linked device', async () => {
    updateSettings({ deviceId: 'this-phone', linkedAs: 'Someone' });
    const out = JSON.parse(await exported());
    expect(out.settings).not.toHaveProperty('deviceId');
    expect(out.settings).not.toHaveProperty('linkedAs');

    settings.set({ ...DEFAULT_SETTINGS, shareReading: false });
    await restoreBackup(readBackup(file({ settings: { consent: { granted: true, at: 1, textVersion: 'v1' }, shareReading: true, deviceId: 'x', linkedAs: 'y', onboarded: true } })));
    expect(settings.get()).toMatchObject({ consent: null, shareReading: false, deviceId: null, linkedAs: null, onboarded: false });
  });

  it('only makes privacy settings stricter', async () => {
    settings.set({ ...DEFAULT_SETTINGS, pauseHistory: true, notesVisibleDefault: false });
    await restoreBackup(readBackup(file({ settings: { pauseHistory: false, notesVisibleDefault: true } })));
    expect(settings.get()).toMatchObject({ pauseHistory: true, notesVisibleDefault: false });
    settings.set({ ...DEFAULT_SETTINGS });
    await restoreBackup(readBackup(file({ settings: { pauseHistory: true, notesVisibleDefault: false } })));
    expect(settings.get()).toMatchObject({ pauseHistory: true, notesVisibleDefault: false });
  });

  it('keeps a hidden note hidden, and hides one that doesn’t say', async () => {
    const id = await note('Mine');
    const b = readBackup(await exported());
    await user.setNoteVisible(id, false);
    b.notes[0]!.updated_at = Date.now() + 60_000;
    await restoreBackup(b);
    expect((await user.getNote(id))?.agent_visible).toBe(false);

    await restoreBackup(readBackup(file({ notes: [{ id: ID, body_md: 'No word on it', type: 'journal', anchors: '[]', source: '{"kind":"user"}' }] })));
    expect((await user.getNote(ID))?.agent_visible).toBe(false);
  });
});

describe('reading a file', () => {
  it('turns away anything that isn’t a backup', () => {
    for (const bad of ['', 'hello', '[]', '{}', '{"format":"other","version":1}']) expect(() => readBackup(bad)).toThrow(BackupError);
    expect(() => readBackup(JSON.stringify({ format: 'bible-cli-export', version: 2 }))).toThrow(/newer version/);
  });

  it('leaves out rows that make no sense', () => {
    const base = { id: ID, created_at: 1, updated_at: 1 };
    const b = readBackup(
      file({
        highlights: [
          { ...base, verse_start: JOHN + 1, verse_end: JOHN + 2, color_key: 'neon', tags: '[]' },
          { ...base, verse_start: JOHN + 9, verse_end: JOHN + 2, color_key: 'sky', tags: '[]' },
          { ...base, verse_start: 99_001_001, verse_end: 99_001_001, color_key: 'sky', tags: '[]' },
          { ...base, id: "x'; DROP TABLE notes", verse_start: JOHN + 1, verse_end: JOHN + 1, color_key: 'sky', tags: '[]' },
          null,
          'text',
        ],
        notes: [{ ...base, body_md: '   ', type: 'journal' }, { ...base, body_md: 'ok', type: 'spell' }],
        reading_history: [{ ...base, book: 43, chapter: 22, translation: 'BSB', read_at: 1 }],
        plans: [{ ...base, name: 'P', scope: 'Mark', units: 'not json', pace: 1, start_date: '2026-12-01', cursor: 0 }],
        questions: [{ ...base, text: 'Why?', status: 'lost' }],
        settings: { theme: 'neon', fontSizeIndex: 99, font: 'constructor', position: { book: 43, chapter: 99 } },
      }),
    );
    expect(countsOf(b)).toEqual(NOTHING);
    expect(b.settings).toEqual({});
  });

  it('doesn’t let a date in the future win every edit after it', () => {
    const now = Date.now();
    const b = readBackup(file({ notes: [{ id: ID, created_at: 1, updated_at: now * 2, body_md: 'x', type: 'journal', anchors: '[]' }] }), now);
    expect(b.notes[0]!.updated_at).toBe(now);
  });

  it('keeps a question whose answer is broken, back in the inbox', () => {
    const b = readBackup(file({ questions: [{ id: ID, text: 'Who is the Word?', status: 'answered', anchors: '[]', answer: '{"body_md":7}', source: '{"kind":"user"}' }] }));
    expect(b.questions[0]).toMatchObject({ status: 'inbox', answer: null });
  });
});

describe('recordings, and what you did with reports and quizzes', () => {
  /** Sound that's all different, so a piece in the wrong place shows. */
  const sound = (length: number, seed: number) => Uint8Array.from({ length }, (_, i) => (i * 31 + seed * 7 + (i >> 8)) & 255);
  const say = (note_id: string, bytes: Uint8Array) => user.saveVoice({ note_id, seconds: 65.5, shape: '0123', bytes: bytes.length }, (from, length) => bytes.slice(from, from + length));
  const heard = async (id: string) => {
    const v = (await user.getVoice(id))!;
    const all: number[] = [];
    for (let n = 0; n < v.parts; n++) all.push(...((await user.voicePiece(id, n)) ?? []));
    return Uint8Array.from(all);
  };
  /** The backup as the file it would be, and opened from there a piece at a time. */
  const written = async () => {
    let text = '';
    for await (const some of user.backupText()) text += some;
    return text;
  };
  const opened = async (text: string) => {
    const bytes = new TextEncoder().encode(text);
    const parts = await user.openBackup({ size: bytes.length, read: (from, length) => bytes.slice(from, from + length) }, 1e7);
    return parts ? readBackup(parts.text, Date.now(), parts.sound) : null;
  };

  it('all come back, the sound to the byte', async () => {
    const said = await note('', { spoken: true, body_md: 'חֶסֶד, ἀγάπη – “so”' });
    const [long, short] = [sound(user.VOICE_PIECE * 13 + 5, 1), sound(40, 2)];
    const [a, b] = [await say(said, long), await say(said, short)];
    const plan = await user.createPlan({ name: 'Mark', scope: 'Mark', pace: 2, start_date: '2026-12-01' });
    await user.saveAnswer(plan, 1, { text: 'Who said it?', options: ['Peter', 'John'], right: 'Peter' }, 'Peter', true);
    await user.markReport(ID, ['He came to serve.'], 'sage');
    const text = await written();
    // one JSON file, whatever reads it
    expect(JSON.parse(text)).toMatchObject({ format: 'bible-cli-export', voices: [{ parts: 14 }, { parts: 1 }] });
    expect(JSON.parse(text).voice_parts).toHaveLength(15);
    const notes = JSON.parse(await exported()).notes;

    await user.deleteAllLocalData();
    const file = (await opened(text))!;
    expect(countsOf(file)).toEqual({ ...NOTHING, notes: 1, plans: 1, recordings: 2, marks: 1, answers: 1 });
    expect(await restoreBackup(file)).toEqual({ ...NOTHING, notes: 1, plans: 1, recordings: 2, marks: 1, answers: 1 });
    expect(await heard(a)).toEqual(long);
    expect(await heard(b)).toEqual(short);
    expect(JSON.parse(await exported()).notes).toEqual(notes);
    expect((await user.marksOn(ID)).map((m) => [m.quote, m.color_key])).toEqual([['He came to serve.', 'sage']]);
    expect(await user.answersFor(plan)).toHaveLength(1);
    // and nothing twice
    expect(await restoreBackup((await opened(text))!)).toEqual(NOTHING);
  });

  it('bring back one you deleted, and say its note has one again', async () => {
    const said = await note('Its words');
    const id = await say(said, sound(100, 3));
    const text = await written();
    await user.deleteVoice(id);
    expect((await user.getNote(said))!.spoken).toBeFalsy();
    expect(await restoreBackup((await opened(text))!)).toEqual({ ...NOTHING, recordings: 1 });
    expect(await heard(id)).toEqual(sound(100, 3));
    expect((await user.getNote(said))!.spoken).toBeTruthy();
  });

  it('lose only what’s damaged in the file', async () => {
    const said = await note('Words');
    const id = await say(said, sound(user.VOICE_PIECE * 2, 4));
    const text = (await written()).split('\n');
    const at = text.findIndex((l) => l === '"voice_parts":[');
    text[at + 1] = text[at + 1]!.slice(0, 500);
    await user.deleteAllLocalData();
    await restoreBackup((await opened(text.join('\n')))!);
    expect(await user.getVoice(id)).toMatchObject({ parts: 2, here: 1 });
    // cut off half way through, what's before the cut is all there
    await user.deleteAllLocalData();
    await restoreBackup((await opened(text.slice(0, at + 1).join('\n') + '\n'))!);
    expect((await user.getNote(said))!.body_md).toBe('Words');
  });

  it('are read whole from a file something else has laid out anew', async () => {
    const id = await say(await note('Words'), sound(300, 5));
    const text = JSON.stringify(JSON.parse(await written()));
    await user.deleteAllLocalData();
    expect(await opened(text)).toBeNull();
    await restoreBackup(readBackup(text));
    expect(await heard(id)).toEqual(sound(300, 5));
  });

  it('are written as they always were when there are none', async () => {
    await note('Only words');
    const text = await written();
    expect(JSON.parse(text).notes).toHaveLength(1);
    expect(text).not.toContain('voice_parts');
    expect(await opened(text)).toBeNull();
  });
});

it('says what’s in it in words', () => {
  expect(describeCounts({ ...NOTHING, highlights: 12, notes: 1, reading: 3 })).toBe('12 highlights, 1 note and 3 history entries');
  expect(describeCounts({ ...NOTHING, plans: 1 })).toBe('1 plan');
  expect(describeCounts({ ...NOTHING, notes: 2, recordings: 1, marks: 4 })).toBe('2 notes, 1 recording and 4 marks in reports');
  expect(describeCounts(NOTHING)).toBe('');
});
