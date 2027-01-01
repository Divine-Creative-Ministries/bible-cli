import { createRequire } from 'node:module';

/** This package's version, from the one place it's written. */
export const VERSION = (createRequire(import.meta.url)('../package.json') as { version: string }).version;
