/** Who answers a command, now that the package opens with the reader. */
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { readerRuns, route, TOOLS } from '../bin/route.js';
import { program } from '../src/cli.js';

const now = { reader: true, version: '24.1.0' };

describe('the package’s front door', () => {
  it('knows every study tool there is, and nothing that isn’t one', () => {
    const all = program.commands.flatMap((c) => [c.name(), ...c.aliases()]);
    expect([...TOOLS].sort()).toEqual(all.sort());
  });
  it('gives a study tool straight to the study tools', () => {
    for (const name of TOOLS) expect(route(name, now)).toBe('tools');
  });
  it('gives the reader everything else, also what neither knows', () => {
    for (const first of [undefined, 'John 3:16', 'notes', 'ask', '--json', '--version', 'help', 'nonsense']) expect(route(first, now)).toBe('reader');
  });
  it('keeps the study tools working on an older Node, and says what the rest needs', () => {
    const then = { reader: true, version: '20.19.0' };
    expect(route('passage', then)).toBe('tools');
    expect(route('--version', then)).toBe('tools');
    expect(route(undefined, then)).toBe('old');
    expect(route('notes', then)).toBe('old');
    expect(['20.19.0', '22.12.0', '22.13.0', '23.0.0', '26.1.0'].map(readerRuns)).toEqual([false, false, true, true, true]);
  });
  it('is the study tools alone where the reader wasn’t packed', () => {
    for (const first of [undefined, 'notes', 'passage']) expect(route(first, { ...now, reader: false })).toBe('tools');
  });
  it('can be read by every Node the package runs on', () => {
    for (const file of ['bible.js', 'route.js']) execFileSync(process.execPath, ['--check', new URL(`../bin/${file}`, import.meta.url).pathname]);
  });
});
