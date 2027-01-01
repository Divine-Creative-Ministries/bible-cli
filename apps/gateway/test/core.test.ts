import { describe, expect, it } from 'vitest';
import { hashPat, isPatShaped, mintPat } from '../src/pat.ts';
import { localDay, ulid } from '../src/util.ts';
import { negotiateProtocol, userToolDefinitions } from '../src/mcp.ts';

describe('personal access tokens', () => {
  it('mints bcli_pat_ tokens and stores only hash + last4', async () => {
    const pat = await mintPat();
    expect(pat.token).toMatch(/^bcli_pat_[A-Za-z0-9_-]{43}$/);
    expect(isPatShaped(pat.token)).toBe(true);
    expect(pat.last4).toBe(pat.token.slice(-4));
    expect(pat.hash).toBe(await hashPat(pat.token));
    expect(pat.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(isPatShaped('bcli_pat_short')).toBe(false);
  });
});

describe('localDay', () => {
  it('uses the user time zone for the daily-limit day', () => {
    const t = Date.UTC(2026, 10, 4, 3, 30); // 03:30 UTC = previous evening in Chicago
    expect(localDay(t, 'UTC')).toBe('2026-11-04');
    expect(localDay(t, 'America/Chicago')).toBe('2026-11-03');
    expect(localDay(t, 'Not/AZone')).toBe('2026-11-04');
  });
});

describe('ulid', () => {
  it('is 26 Crockford chars and time-sortable', () => {
    const a = ulid(1_000), b = ulid(2_000);
    expect(a).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(a < b).toBe(true);
  });
});

describe('mcp', () => {
  it('negotiates protocol versions', () => {
    expect(negotiateProtocol('2025-06-18')).toBe('2025-06-18');
    expect(negotiateProtocol('2099-01-01')).toBe('2025-11-25');
    expect(negotiateProtocol(undefined)).toBe('2025-11-25');
  });

  it('hides write tools from read_only agents; every tool has a title + annotations', () => {
    const full = userToolDefinitions('full');
    const ro = userToolDefinitions('read_only');
    expect(full.map((t) => t.name)).toContain('save_research');
    expect(ro.some((t) => t.name.startsWith('save_'))).toBe(false);
    for (const n of ['create_question', 'move_question', 'answer_question']) {
      expect(full.map((t) => t.name)).toContain(n);
      expect(ro.map((t) => t.name)).not.toContain(n);
    }
    // a report or a widget can still be shown, just not kept
    expect(ro.map((t) => t.name)).toEqual(expect.arrayContaining(['list_questions', 'get_question', 'show_report', 'open_report', 'show_widget']));
    expect(full.map((t) => t.name).filter((n) => !ro.some((t) => t.name === n)).sort()).toEqual(
      ['add_to_plan', 'answer_question', 'create_question', 'delete_items', 'edit_folder', 'edit_note', 'edit_question', 'format_note', 'highlight', 'mark_report', 'move_question', 'name_color', 'open_in_app', 'save_note', 'save_plan', 'save_report', 'save_research', 'save_widget', 'undo_change', 'update_plan'].sort(),
    );
    expect(full.find((t) => t.name === 'move_question')?.annotations).toMatchObject({ readOnlyHint: false, idempotentHint: true });
    for (const t of full) {
      expect(t.title).toBeTruthy();
      expect(typeof t.annotations?.readOnlyHint).toBe('boolean');
    }
  });
});
