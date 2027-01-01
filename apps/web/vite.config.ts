/**
 * The pages come from the desktop app (../desktop/overlay), with this folder's
 * own version of the few parts that differ. tsconfig.json has the same list.
 */
import react from '@vitejs/plugin-react';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { AcceptedPlugin, Rule } from 'postcss';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const here = (path: string) => join(import.meta.dirname, path);
const { version } = JSON.parse(readFileSync(here('package.json'), 'utf8')) as { version: string };
const ours = { ask: 'ask.tsx', Room: 'Room.tsx', Nav: 'Nav.tsx', Extras: 'Extras.tsx', place: 'place.ts' };

/** What the live one is sent with, so a rule that would stop something there stops it here too. */
const itsHeaders = (): Record<string, string> => {
  const [, everywhere] = /^\/\*\n((?: {2}.+\n)+)/m.exec(readFileSync(here('public/_headers'), 'utf8'))!;
  const gateway = process.env.VITE_GATEWAY_URL ?? 'https://my.biblecli.org';
  return Object.fromEntries(everywhere!.trim().split('\n').map((line) => /^\s*([\w-]+): (.+)$/.exec(line)!.slice(1) as [string, string]).map(([key, value]) => [key, value.replace('https://my.biblecli.org', gateway)]));
};

/** The desktop's styles load its fonts from the phone app. Here they're the website's, which are much smaller (frame/fonts.css). */
const itsFonts: Plugin = {
  name: 'bible-cli:fonts',
  enforce: 'pre',
  transform: (code, id) => (/\/bible\/look\.css/.test(id) ? { code: code.replace(/^@font-face .*$\n/gm, ''), map: null } : null),
};

/** A finger leaves whatever it touched last looking pointed at, so only a mouse gets those styles. */
const forMice: AcceptedPlugin = {
  postcssPlugin: 'bible-cli:for-mice',
  Once(root, { atRule }) {
    const pointed: Rule[] = [];
    root.walkRules(/:hover/, (r) => void pointed.push(r));
    for (const r of pointed) {
      const rest = r.selectors.filter((s) => !s.includes(':hover'));
      const mice = atRule({ name: 'media', params: '(hover: hover)' });
      mice.append(r.clone({ selectors: r.selectors.filter((s) => s.includes(':hover')) }));
      r.after(mice);
      if (rest.length) r.selectors = rest;
      else r.remove();
    }
  },
};

/** The Bibles and tools from this computer, while you're working on it. */
const files = [here('../mobile/assets/packs'), here('../mobile/packs')];
function lend(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const name = /^\/packs\/(bible-mobile-\w+\.db)$/.exec(req.url ?? '')?.[1];
  const path = name && files.map((dir) => join(dir, name)).find(existsSync);
  if (!path) return next();
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Length', statSync(path).size);
  createReadStream(path).pipe(res);
}
const itsPacks: Plugin = {
  name: 'bible-cli:packs',
  configureServer: (s) => void s.middlewares.use(lend),
  configurePreviewServer: (s) => void s.middlewares.use(lend),
};

/** Which packages end up in the page, for tools/licenses.mjs. */
const used = new Set<string>();
const whatsUsed = (): Plugin => ({
  name: 'bible-cli:used',
  generateBundle(_, bundle) {
    for (const f of Object.values(bundle)) {
      if (f.type !== 'chunk') continue;
      for (const [id, m] of Object.entries(f.modules)) {
        const name = /.*\/node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(id)?.[1];
        if (name && m.renderedLength) used.add(name);
      }
    }
  },
  closeBundle() {
    // the tests and the practice server end here too, and neither has built anything
    if (!used.size) return;
    mkdirSync(here('node_modules'), { recursive: true });
    writeFileSync(here('node_modules/.packages.json'), JSON.stringify([...used].sort()));
  },
});

/** What opens it without a connection: every file of this version, kept by the browser (src/keep.js). */
const itsWorker: Plugin = {
  name: 'bible-cli:keep',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    // the times of the words are only any use with a connection, and the big photos of the finds are half of everything. Each has a small one that is kept
    const big = (f: string) => {
      const file = bundle[f]!;
      return file.type === 'asset' && file.originalFileNames.some((n) => n.includes('finds/photos/'));
    };
    const all = Object.keys(bundle).filter((f) => !/\.(map|words|html)$|^sw\.js$/.test(f) && !big(f));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync(here('src/keep.js'), 'utf8').replace('[/* files */]', JSON.stringify(['/', '/light.js', '/icon-192.png', '/favicon.ico', '/manifest.webmanifest', ...all.map((f) => `/${f}`)])) });
  },
};

export default defineConfig(({ command, isPreview }) => {
  if (command === 'serve' && !isPreview) {
    process.env.VITE_PACKS_URL ??= '/packs';
    // never real accounts while trying things out. README.md says how to run one here
    process.env.VITE_GATEWAY_URL ??= 'http://localhost:8797';
  }
  return {
    plugins: [itsFonts, react(), itsPacks, whatsUsed(), itsWorker],
    worker: { format: 'es', plugins: () => [whatsUsed()] },
    css: { postcss: { plugins: [forMice] } },
    define: { __VERSION__: JSON.stringify(version) },
    resolve: {
      alias: [
        ...Object.entries(ours).map(([name, file]) => ({ find: new RegExp(`^~/bible/${name}$`), replacement: here(`src/frame/${file}`) })),
        { find: /^~\/bible\//, replacement: `${here('../desktop/overlay/apps/web/src/bible')}/` },
        { find: /^~\/hooks\/useTheme$/, replacement: here('src/frame/useTheme.ts') },
        // the desktop reaches into these two by path as well
        { find: /^@bible-cli\/(report-view|study)\//, replacement: `${here('../../packages')}/$1/src/` },
        { find: /^@bible-cli\/times\//, replacement: `${here('../mobile/watch/App/Times')}/` },
        { find: /^@bible-cli\/desk$/, replacement: here('src/behind/desk.ts') },
      ],
      dedupe: ['react', 'react-dom', 'zustand', '@tiptap/react', '@tiptap/pm', '@tiptap/starter-kit'],
    },
    assetsInclude: ['**/*.words'],
    // it finds its own file beside itself
    optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
    server: { port: 4377, strictPort: true, fs: { allow: [here('../..')] } },
    preview: { port: 4378, strictPort: true, headers: itsHeaders() },
    build: { target: 'es2022', chunkSizeWarningLimit: 1600 },
    test: { include: ['test/**/*.test.ts'] },
  };
});
