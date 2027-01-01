/** Which site's pages may call /app/v1. */
import { describe, expect, it, vi } from 'vitest';
import { json } from '../src/util.ts';
import { forTheWeb } from '../src/web.ts';

const WEB = 'https://app.biblecli.org';
const answer = vi.fn(async () => json({ error: 'not_signed_in' }, { status: 401 }));
const ask = (init: RequestInit, env = { WEB_ORIGIN: WEB }) => forTheWeb(new Request('https://my.biblecli.org/app/v1/sync', init), env, answer);
const preflight = (origin: string, env?: { WEB_ORIGIN: string }) => ask({ method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'authorization, content-type' } }, env);

describe('the web app calling /app/v1', () => {
  it('may, with a token in its header and a body', async () => {
    const res = await preflight(WEB);
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(WEB);
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('PUT');
    expect(res.headers.get('Access-Control-Allow-Headers')).toBe('Authorization, Content-Type');
    // nothing here goes by a cookie, and no page can send one
    expect(res.headers.get('Access-Control-Allow-Credentials')).toBeNull();
  });
  it('hears a no as well as a yes', async () => {
    const res = await ask({ headers: { Origin: WEB } });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'not_signed_in' });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(WEB);
    expect(res.headers.get('Vary')).toBe('Origin');
  });
  it('is the only site that may', async () => {
    for (const site of ['https://evil.example', 'https://app.biblecli.org.evil.example', 'http://app.biblecli.org', 'https://biblecli.org', 'null']) {
      const res = await preflight(site);
      expect(res.headers.get('Access-Control-Allow-Origin'), site).toBeNull();
      expect(res.headers.get('Access-Control-Allow-Methods'), site).toBeNull();
    }
  });
  it('is nobody until its address is set', async () => {
    for (const site of ['', 'undefined', WEB]) expect((await preflight(site || 'null', { WEB_ORIGIN: '' })).headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
  it('asking whether it may does nothing else', async () => {
    answer.mockClear();
    await preflight(WEB);
    expect(answer).not.toHaveBeenCalled();
  });
  it('changes nothing for the phone, which isn’t a page', async () => {
    const res = await ask({});
    expect(res.status).toBe(401);
    expect(res.headers.get('Vary')).toBeNull();
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
