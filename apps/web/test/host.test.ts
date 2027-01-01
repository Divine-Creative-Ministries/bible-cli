import { describe, expect, it } from 'vitest';
import host from '../src/host.ts';

const asked: string[] = [];
const env = { ASSETS: { fetch: async (r: Request | URL) => (asked.push(new URL(r instanceof URL ? r : r.url).pathname), new Response('<!doctype html>', { headers: { 'Content-Security-Policy': "default-src 'none'" } })) } };
const get = (path: string, init?: RequestInit) => host.fetch(new Request(`https://app.biblecli.org${path}`, init), env);

describe('what answers when there is no file', () => {
  it('sends the page for a passage, with its rules, and keeps it out of search engines', async () => {
    const r = await get('/john/3?v=16');
    expect(r.status).toBe(200);
    expect(asked.at(-1)).toBe('/');
    expect(r.headers.get('content-security-policy')).toContain("'none'");
    expect(r.headers.get('x-robots-tag')).toBe('noindex');
  });
  it('never sends the page in place of a file from an older version', async () => {
    const r = await get('/assets/index-old.js');
    expect(r.status).toBe(404);
    expect(r.headers.get('cache-control')).toBe('no-store');
  });
  it('leaves the front page to search engines', async () => expect((await get('/')).headers.has('x-robots-tag')).toBe(false));
  it('always moves to the secure address, and the same page of it', async () => {
    const r = await host.fetch(new Request('http://app.biblecli.org/john/3?v=16'), env);
    expect([r.status, r.headers.get('location')]).toEqual([301, 'https://app.biblecli.org/john/3?v=16']);
  });
  it('only reads', async () => expect((await get('/john/3', { method: 'POST' })).status).toBe(405));
});
