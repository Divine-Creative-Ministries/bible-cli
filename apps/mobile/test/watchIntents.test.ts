/**
 * What Apple reads in the watch app's intents before it takes a build. A title
 * or a description that names Siri is refused (error 90626), and we only hear
 * of it after the upload.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const watch = path.join(__dirname, '../watch');
const swift = readdirSync(watch, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.swift'));
const said = swift.flatMap((file) =>
  [...readFileSync(path.join(watch, file), 'utf8').matchAll(/(?:IntentDescription\(|LocalizedStringResource = )"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!));

it('no title or description of an intent names Siri', () => {
  expect(said).toContain('Say a note');
  expect(said.filter((s) => /^Writes down what you say/.test(s))).toHaveLength(1);
  expect(said.filter((s) => /siri/i.test(s))).toEqual([]);
});
