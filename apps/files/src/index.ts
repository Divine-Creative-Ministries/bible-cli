/**
 * Our own addresses for the big files. The recordings and the Bible packs are
 * in a Cloudflare bucket; this points each request at the file there, so they
 * can move without anyone updating an app.
 *
 * A recording asked for from a second on (?from=4.6&to=9.4) is answered from
 * here, and only that part of it (piece.ts). That's for a card in a chat, where
 * a page may only load from the addresses it named beforehand, and the store's
 * isn't one of them.
 */
import { MENDED } from './mended.ts';
import { cut, ranged } from './piece.ts';

export interface Env {
  STORE: string;
  /** the folder that has every chapter again, louder, mended ones included; empty goes back to the ones before (tools/louder) */
  LOUD?: string;
  /** the folder the mended chapters are in; empty sends everyone the originals */
  MENDED?: string;
}

/** What each address holds: a folder in the store, and the only names it answers to. */
const PLACES: Record<string, { folder: string; names: RegExp }> = {
  'audio.biblecli.org': { folder: 'audio', names: /^\/(hays\/BSB_\d{2}_[A-Za-z0-9]{3}_\d{3}_H\.mp3|david\/KJV_\d{2}_[A-Za-z0-9]{3}_\d{3}\.mp3|(hays|david)\/LICENSE\.txt)$/ },
  'packs.biblecli.org': { folder: 'packs', names: /^\/\d+\/bible-mobile-[A-Za-z]+\.db$/ },
};

/** What a phone or a browser may hold on to. A chapter can be mended, or its mend taken back, and everyone should have that within the hour. */
const HOUR = 'public, max-age=3600';
/** What we hold on to ourselves goes by where in the store it's from, so another copy of a chapter is another one here. */
const YEAR = 'public, max-age=31536000, immutable';
/** A chat can hold its pages to loading only what says it may be loaded from anywhere. */
const ANYWHERE = { 'cross-origin-resource-policy': 'cross-origin' };
/** The web app reads a pack as well as playing a recording, and a browser asks whether it may. They're open to anyone. */
const READ = { 'access-control-allow-origin': '*' };
/** "4.6", and never finer than the times are, so there are only so many pieces to keep */
const SECOND = /^\d{1,4}(\.\d)?$/;

/** Part of a recording. The whole of one is passed on as it comes. */
async function piece(req: Request, url: URL, { path, stored }: { path: string; stored: string }, ctx: Pick<ExecutionContext, 'waitUntil'>): Promise<Response> {
  const [from, to] = [url.searchParams.get('from') ?? '', url.searchParams.get('to')];
  if (!SECOND.test(from) || (to !== null && (!SECOND.test(to) || Number(to) <= Number(from)))) return new Response('from and to are seconds, such as ?from=4.6&to=9.4\n', { status: 400 });
  const range = req.headers.get('range');
  const get = (headers: HeadersInit = {}) => fetch(stored, { headers, cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 2_592_000 } } });
  const gone = () => new Response('That recording can’t be had right now.\n', { status: 502 });
  if (!Number(from) && to === null) {
    const res = await get(range ? { range } : {});
    if (!res.ok) return gone();
    const kept = ['content-type', 'content-length', 'content-range', 'etag'].flatMap((h) => (res.headers.has(h) ? [[h, res.headers.get(h)!]] : []));
    return new Response(req.method === 'HEAD' ? null : res.body, { status: res.status, headers: { ...Object.fromEntries(kept), ...ANYWHERE, 'accept-ranges': 'bytes', 'cache-control': HOUR } });
  }
  const cache = typeof caches === 'undefined' ? null : caches.default;
  const key = `${url.origin}${path}?from=${Number(from)}${to === null ? '' : `&to=${Number(to)}`}`;
  const headers = { ...ANYWHERE, 'content-type': 'audio/mpeg', 'cache-control': HOUR };
  const had = await cache?.match(key);
  if (had) return ranged(new Uint8Array(await had.arrayBuffer()), range, headers);
  const res = await get();
  if (!res.ok) return gone();
  const part = cut(new Uint8Array(await res.arrayBuffer()), Number(from), to === null ? Infinity : Number(to));
  if (!part.length) return new Response('It isn’t that long.\n', { status: 404 });
  if (cache) ctx.waitUntil(cache.put(key, new Response(part, { headers: { ...headers, 'cache-control': YEAR } })));
  return ranged(part, range, headers);
}

export async function answer(req: Request, env: Env, ctx: Pick<ExecutionContext, 'waitUntil'>): Promise<Response> {
  const url = new URL(req.url);
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Only GET and HEAD.\n', { status: 405, headers: { allow: 'GET, HEAD' } });
  const place = PLACES[url.hostname];
  if (!place?.names.test(url.pathname)) return new Response('Nothing here.\n', { status: 404 });
  // another address in the store rather than a changed file: anything already kept stays as it was
  const recording = place.folder === 'audio' && url.pathname.endsWith('.mp3');
  const path = recording && env.LOUD ? `/${env.LOUD}${url.pathname}` : recording && env.MENDED && MENDED.has(url.pathname) ? url.pathname.replace('/hays/', `/${env.MENDED}/`) : url.pathname;
  const stored = `${env.STORE}/${place.folder}${path}`;
  if (url.searchParams.has('from') && recording) return piece(req, url, { path, stored }, ctx);
  return new Response(null, { status: 302, headers: { location: stored, 'cache-control': HOUR, ...(place.folder === 'packs' ? READ : null) } });
}

export default { fetch: answer } satisfies ExportedHandler<Env>;
