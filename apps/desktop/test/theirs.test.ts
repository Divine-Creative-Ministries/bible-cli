/** What we do to T3 Code's files. Whether each edit still finds its place is checked by make.mjs itself, every time. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript, run by make.mjs
import { edits } from '../edits.mjs';
// @ts-expect-error plain JavaScript, run by make.mjs
import { rename } from '../rename.mjs';

describe('their name for ours', () => {
  it('changes what’s said, and what the system knows it by', () => {
    expect(rename('Restart T3 Code to finish.', 'apps/web/src/x.tsx')).toBe('Restart Bible CLI to finish.');
    expect(rename('id: "com.t3tools.t3code"', 'apps/desktop/src/x.ts')).toBe('id: "org.biblecli.desktop"');
    expect(rename('t3code-dev://app t3code://app', 'packages/shared/src/x.ts')).toBe('biblecli-dev://app biblecli://app');
  });
  it('keeps their name where we say what it’s built from', () => {
    expect(rename("applicationName: 'T3 Code', credits: 'Built on {{T3 Code}}'", 'apps/desktop/src/x.ts')).toBe("applicationName: 'Bible CLI', credits: 'Built on {{T3 Code}}'");
  });
  it('leaves their address, and folders we don’t build from, as they are', () => {
    expect(rename('https://github.com/pingdotgg/t3code', 'apps/web/src/x.tsx')).toBe('https://github.com/pingdotgg/t3code');
    expect(rename('T3 Code', 'apps/mobile/x.ts')).toBe('T3 Code');
  });
  it('stops when a file it counts on has changed', () => {
    expect(() => rename('nothing here', 'apps/desktop/src/compileCache.ts')).toThrow('doesn’t say');
  });
});

describe('the edits', () => {
  it('each say why, and change something', () => {
    for (const e of edits as Array<{ file: string; why: string; find: string | RegExp; put: string }>) {
      expect(e.why, e.file).toMatch(/\S.*[.?]$/);
      expect(e.put, e.why).not.toBe(e.find);
    }
  });
});

describe('our own files', () => {
  const all = readdirSync(join(import.meta.dirname, '../overlay'), { recursive: true, encoding: 'utf8' }).filter((p) => /\.tsx?$/.test(p));
  it('only ask for files that the build can find', () => {
    // the types take any picture's name for one that's there, so checking them doesn't notice
    const paths = (edits as Array<{ file: string; put: string }>).find((e) => e.file === 'apps/web/tsconfig.json')!.put;
    const known = [...paths.matchAll(/"([^"]+)\/\*": \["\{\{repo\}\}\/([^"]+)\/\*"\]/g)].map(([, from, to]) => ({ from: `${from}/`, to: to! })).sort((a, b) => b.from.length - a.from.length);
    let asked = 0;
    for (const p of all)
      for (const [, name] of readFileSync(join(import.meta.dirname, '../overlay', p), 'utf8').matchAll(/from ["'](@bible-cli\/[^"'?]+\.\w+)(?:\?\w+)?["']/g)) {
        const at = known.find((k) => name!.startsWith(k.from));
        expect(at && existsSync(join(import.meta.dirname, '../../..', at.to, name!.slice(at.from.length))), `${name} in ${p}`).toBe(true);
        asked++;
      }
    expect(asked).toBeGreaterThan(10);
  });
  it('say T3 Code only on purpose', () => {
    // {{T3 Code}} stays the real name; a bare one is a slip that nobody would see until it's on screen
    for (const p of all) expect(readFileSync(join(import.meta.dirname, '../overlay', p), 'utf8').replaceAll('{{T3 Code}}', ''), p).not.toMatch(/T3 Code|t3\.codes/);
  });
});
