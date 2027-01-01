/** Bundles what a chat loads into one file, as a string the gateway serves. Run it after changing anything in src/. */
import { realpathSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = (p) => fileURLToPath(new URL(`../src/${p}`, import.meta.url));

export async function page() {
  const js = await build({ entryPoints: [here('main.ts')], bundle: true, minify: true, format: 'iife', target: 'es2022', charset: 'utf8', legalComments: 'none', write: false });
  const css = await build({ stdin: { contents: (await Promise.all(['style.css', 'pages.css'].map((f) => readFile(here(f), 'utf8')))).join('\n'), loader: 'css' }, minify: true, charset: 'utf8', write: false });
  // a closing tag inside the script would end it early
  const script = js.outputFiles[0].text.trim().replaceAll('</script', '<\\/script');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bible CLI</title><style>${css.outputFiles[0].text.trim()}</style></head><body><main id="report" aria-live="polite"></main><script>${script}</script></body></html>`;
}
export const file = async () => `// Written by scripts/build.mjs. Don't edit.\nexport const REPORT_VIEW_HTML: string = ${JSON.stringify(await page())};\n`;

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = await file();
  await writeFile(here('view.generated.ts'), text);
  console.log(`view.generated.ts, ${(text.length / 1024).toFixed(0)} KB`);
}
