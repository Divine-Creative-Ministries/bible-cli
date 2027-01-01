import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Data and logic only: the native modules underneath are replaced in test/native.ts.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['test/**/*.test.ts'], setupFiles: ['test/native.ts'] },
});
