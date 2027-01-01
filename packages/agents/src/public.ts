/** Finds the public `bible` command, whose study tools (word studies, cross-references, SQL and the rest) stay its own. */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NAME = '@divine-creative-ministries/bible-cli';
/**
 * The study tools in this folder, when it's the public command's. Since 0.6 that
 * package opens with the reader, so it says itself where the tools start: going
 * by its `bible` would have the reader hand over to itself.
 */
function program(folder: string): string | null {
  try {
    const { name, bin, studyTools } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { name?: string; bin?: string | Record<string, string>; studyTools?: string };
    const file = studyTools ?? (typeof bin === 'string' ? bin : bin?.bible);
    return name === NAME && file ? join(folder, file) : null;
  } catch {
    return null;
  }
}
function above(file: string): string | null {
  for (let d = dirname(file); d !== dirname(d); d = dirname(d)) {
    const it = program(d);
    if (it) return it;
  }
  return null;
}

export function findPublic(env = process.env): string | null {
  if (env.BIBLE_CLI_PUBLIC) return env.BIBLE_CLI_PUBLIC;
  try {
    // the package this came in
    const around = above(fileURLToPath(import.meta.url));
    if (around) return around;
    const beside = program(dirname(createRequire(import.meta.url).resolve(`${NAME}/package.json`)));
    if (beside) return beside;
  } catch {
    // not installed beside this one
  }
  // npm links its commands into a folder on the PATH, or on Windows writes a script next to node_modules
  for (const dir of (env.PATH ?? '').split(delimiter).filter(Boolean)) {
    const linked = join(dir, 'bible');
    const it = program(join(dir, 'node_modules', NAME)) ?? (existsSync(linked) ? above(realpathSync(linked)) : null);
    if (it) return it;
  }
  return null;
}
