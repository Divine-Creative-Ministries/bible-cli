/** The engine for this window, with the Bible tools that fit whoever's signed in. */
import { Engine, PUBLIC_TOOLS } from '@bible-cli/agents/node';
import { findPublic } from '@bible-cli/agents/public';
import { account } from '../home.ts';
import { dial } from './server.ts';

export const newEngine = (): Engine =>
  new Engine(dial, account, () => {
    const here = findPublic();
    return here ? { type: 'stdio', command: process.execPath, args: [here, 'mcp'] } : PUBLIC_TOOLS;
  });
