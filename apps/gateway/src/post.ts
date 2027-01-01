/** The one email we send: six digits to log in with. */
import type { Env } from './env.ts';
import { standIn } from './providers.ts';

export const FROM = { email: 'login@biblecli.org', name: 'Bible CLI' };
export const postReady = (env: Env): boolean => !!standIn(env) || (!!env.EMAIL && env.EMAIL_ON === '1');

export const codeEmail = (code: string) => ({
  // first, so it's there in the notification
  subject: `${code} is your Bible CLI code`,
  text: `${code}\n\nType this into Bible CLI to log in. It works for ten minutes.\n\nIf you didn’t ask for it, you can ignore this. Nobody gets in without the code, so don’t share it. Bible CLI will never ask you for it.\n`,
  html: `<!doctype html><html lang="en"><body style="margin:0;padding:32px 20px;background:#f3ecdd;color:#12131c;font:16px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif"><div style="max-width:440px;margin:0 auto;background:#fbf7ec;border-radius:28px;padding:32px"><p style="margin:0 0 8px;font-weight:600">Bible CLI</p><p style="margin:0 0 18px;font:600 38px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.14em">${code}</p><p style="margin:0 0 12px">Type this into Bible CLI to log in. It works for ten minutes.</p><p style="margin:0;color:#5b5a60;font-size:14px">If you didn’t ask for it, you can ignore this. Nobody gets in without the code, so don’t share it. Bible CLI will never ask you for it.</p></div></body></html>`,
});

/** False when it couldn't be sent. Neither the address nor the code is ever logged. */
export async function sendCode(env: Env, to: string, code: string): Promise<boolean> {
  const mail = codeEmail(code);
  try {
    const local = standIn(env);
    if (local) return (await fetch(`${local}/post`, { method: 'POST', body: JSON.stringify({ to, ...mail }) })).ok;
    await env.EMAIL!.send({ from: FROM, to, ...mail });
    return true;
  } catch (e) {
    console.error('login code not sent', (e as { code?: string }).code ?? 'unknown');
    return false;
  }
}
