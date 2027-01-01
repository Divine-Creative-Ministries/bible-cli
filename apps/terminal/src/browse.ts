import { spawn } from 'node:child_process';

/** Opens a web page in the person's browser. */
export function browse(url: string): void {
  // only ever a page: anything else could be told to run
  if (!/^https?:\/\//.test(url)) return;
  const [cmd, ...args] = process.platform === 'darwin' ? ['open', url] : process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', url] : ['xdg-open', url];
  spawn(cmd!, args, { stdio: 'ignore', detached: true }).on('error', () => undefined).unref();
}
