import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // the window's own name for its files
  resolve: { alias: { '~/bible': join(import.meta.dirname, 'overlay/apps/web/src/bible') } },
  // never the real study: every run gets a folder of its own
  test: { env: { BIBLE_CLI_HOME: join(tmpdir(), `bible-cli-desktop-test-${process.pid}`), BIBLE_CLI_GATEWAY_URL: 'http://127.0.0.1:9' } },
});
