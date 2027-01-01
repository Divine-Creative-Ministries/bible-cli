#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { route } from './route.js';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const reader = '../app/dist/bible.mjs';
const version = process.versions.node;
const who = route(process.argv[2], { reader: existsSync(at(reader)), version });

if (who === 'reader') await import(reader);
else if (who === 'tools') {
  // they only start when they're the program that was asked for
  process.argv[1] = at('../dist/cli.js');
  await import('../dist/cli.js');
} else {
  process.stderr.write(`This part of Bible CLI needs Node 22.13 or newer, and this is ${version}. Get it from https://nodejs.org\nThe study tools work as they are: bible --help\n`);
  process.exitCode = 1;
}
