/** Where this app keeps things. Everything here has to be settled before anything else is loaded. */
import { join } from 'node:path';
import { homeFolder } from '@bible-cli/account';
import { FOLDER, isTheirs } from '@bible-cli/agents/node';

/** Being worked on: T3 Code's own tools say where its window and engine are. */
const making = !!process.env.VITE_DEV_SERVER_URL;

// started from inside a T3 Code or a Claude Code, it isn't part of either
for (const name of Object.keys(process.env)) if (isTheirs(name) && !name.startsWith('BIBLE_CLI_') && !(making && name.startsWith('T3CODE_'))) delete process.env[name];

// the engine, and every talk with an agent: the same folder the terminal uses
process.env.T3CODE_HOME = FOLDER;
process.env.T3CODE_TELEMETRY_ENABLED = 'false';
// ours come from our own site (updates.ts), and T3 Code's own must never be offered
process.env.T3CODE_DISABLE_AUTO_UPDATE = '1';
// a study kept somewhere else has a window of its own that goes with it
if (process.env.BIBLE_CLI_HOME) process.env.BIBLE_CLI_PROFILE = join(homeFolder(), 'window');
