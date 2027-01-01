/**
 * The study tools (word studies, cross-references, SQL and the rest) are the
 * public `bible` command's, and stay there. This hands over to it.
 */
import { spawn } from 'node:child_process';

export function handOver(to: string, args: string[]): Promise<number> {
  return new Promise((ok, no) => {
    const child = spawn(process.execPath, [to, ...args], { stdio: 'inherit' });
    // the keys that stop it go to it, and it decides
    const wait = () => undefined;
    process.on('SIGINT', wait);
    child.once('error', no);
    child.once('close', (code, signal) => {
      process.off('SIGINT', wait);
      ok(code ?? (signal ? 130 : 1));
    });
  });
}
