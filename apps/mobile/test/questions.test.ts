import { beforeEach, expect, it, vi } from 'vitest';
import { answerQuestion, createQuestion } from '@/data/questions';
import { DEFAULT_SETTINGS, settings } from '@/data/settings';
import * as user from '@/data/user';

vi.mock('@/data/packs', () => ({ TRANSLATIONS: ['BSB', 'KJV', 'WEB', 'ASV'], isInstalled: () => true }));

beforeEach(() => user.deleteAllLocalData());

it('saves an answer as a note that follows “Agents can see new notes”', async () => {
  for (const visible of [true, false]) {
    settings.set({ ...DEFAULT_SETTINGS, notesVisibleDefault: visible });
    const id = await createQuestion({ text: 'Why?', anchors: [], status: 'inbox' });
    await answerQuestion(id, { body_md: `Because ${visible}`, refs: [], alsoAsNote: true });
    expect((await user.listNotes()).find((n) => n.body_md === `Because ${visible}`)?.agent_visible).toBe(visible);
  }
});
