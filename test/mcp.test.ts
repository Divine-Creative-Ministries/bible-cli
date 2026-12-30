import { describe, expect, it } from 'vitest';
import { buildServer, compact, INSTRUCTIONS } from '../src/mcp/server.js';

const toolNames = (server: unknown): string[] =>
  Object.keys((server as { _registeredTools?: Record<string, unknown> })._registeredTools ?? {});

const STUDY_TOOLS = ['study_start', 'study_next', 'study_prev', 'study_goto', 'study_note', 'study_notes', 'study_coverage', 'study_review'];

describe('MCP tool gating', () => {
  it('never exposes study tools on the default (HTTP) server — sessions are local files', () => {
    const names = toolNames(buildServer());
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((n) => n.startsWith('study_'))).toEqual([]);
  });

  it('registers the study tools for stdio (includeLocalState)', () => {
    const names = toolNames(buildServer({ includeLocalState: true }));
    for (const t of STUDY_TOOLS) expect(names).toContain(t);
  });
});

describe('what an assistant is handed', () => {
  it('is the same JSON without the spacing, and anything else as it came', () => {
    expect(compact('{\n  "text": "In the  beginning",\n  "n": [\n    1\n  ]\n}\n')).toBe('{"text":"In the  beginning","n":[1]}');
    expect(compact('# Notes\n\n- one\n')).toBe('# Notes\n\n- one\n');
  });
});

describe('what an assistant is told first', () => {
  const [first] = INSTRUCTIONS.split('\n\n');
  it('has the whole method in the 512 characters every app reads', () => {
    expect(first!.length).toBeLessThanOrEqual(512);
    for (const step of ['whole chapter', 'what you see', 'other places', 'prove you wrong', 'quote no verse']) expect(first).toContain(step);
  });
  it('has all of it in the 2,048 that Claude Code keeps', () => {
    expect(INSTRUCTIONS.length).toBeLessThanOrEqual(2048);
  });
  it('leaves room above the first heading for what the gateway adds', () => {
    expect(INSTRUCTIONS.split('\n\n## ')[0]!.length).toBeLessThanOrEqual(1400);
  });
  it('names only tools the hosted server has', () => {
    const names = new Set(toolNames(buildServer()));
    for (const name of INSTRUCTIONS.match(/\b[a-z]+_[a-z_]+\b/g) ?? []) expect(names).toContain(name);
  });
});
