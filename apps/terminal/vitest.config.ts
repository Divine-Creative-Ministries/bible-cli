import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

// never the real study: every run gets a folder of its own
export default defineConfig({ test: { env: { BIBLE_CLI_HOME: join(tmpdir(), `bible-cli-test-${process.pid}`), BIBLE_CLI_GATEWAY_URL: 'http://127.0.0.1:9', BIBLE_CLI_RTL: 'ours', NO_COLOR: '' }, testTimeout: 30_000 } });
