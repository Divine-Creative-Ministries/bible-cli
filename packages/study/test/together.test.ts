/** One study, opened in several windows at the same moment. */
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { expect, it } from 'vitest';

it('opens a brand-new study in four places at once', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'study-together-'));
  const made = await build({
    stdin: {
      contents: `import { setHost } from './host.ts'; import { nodeHost } from './node.ts'; import { kvGet, kvSet } from './shelf.ts';
        const [, , file, at, who] = process.argv;
        setHost(nodeHost(file));
        while (Date.now() < Number(at));
        await kvSet(who, true);
        console.log(await kvGet(who) === true ? 'ok' : 'gone');`,
      resolveDir: join(import.meta.dirname, '../src'),
      loader: 'ts',
    },
    bundle: true, platform: 'node', format: 'esm', write: false,
  });
  const script = join(dir, 'open.mjs');
  writeFileSync(script, made.outputFiles[0]!.text);
  const open = (file: string, at: number, who: string) =>
    new Promise<string>((done) => {
      let said = '';
      const one = spawn(process.execPath, ['--no-warnings', script, file, String(at), who]);
      one.stdout.on('data', (b) => (said += b));
      one.stderr.on('data', (b) => (said += b));
      one.on('close', () => done(said.trim()));
    });
  for (const round of ['a', 'b', 'c']) {
    const at = Date.now() + 700;
    const said = await Promise.all(['one', 'two', 'three', 'four'].map((who) => open(join(dir, `${round}.db`), at, who)));
    expect(said).toEqual(['ok', 'ok', 'ok', 'ok']);
  }
}, 30_000);
