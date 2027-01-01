import type { Env } from './env.ts';

/**
 * The web app (apps/web) calls the same /app/v1 as the phone, from a page, so its
 * browser asks whether it may. Only that one site is told yes, and nothing here
 * goes by a cookie: what's asked for still takes the device's own token.
 */
export async function forTheWeb(request: Request, env: Pick<Env, 'WEB_ORIGIN'>, answer: () => Promise<Response>): Promise<Response> {
  const from = request.headers.get('Origin');
  if (!from) return answer();
  const asks = request.method === 'OPTIONS';
  const res = asks ? new Response(null, { status: 204 }) : await answer();
  const out = new Response(res.body, res);
  out.headers.append('Vary', 'Origin');
  if (!env.WEB_ORIGIN || from !== env.WEB_ORIGIN) return out;
  out.headers.set('Access-Control-Allow-Origin', from);
  if (asks) {
    out.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE');
    out.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    out.headers.set('Access-Control-Max-Age', '86400');
  }
  return out;
}
