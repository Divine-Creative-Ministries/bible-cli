/**
 * What answers at app.biblecli.org for every page. The files themselves never
 * come through here (wrangler.jsonc). The rules in public/_headers come with both.
 */
interface Env {
  ASSETS: { fetch(request: Request | URL): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname, protocol, href } = new URL(request.url);
    // a browser keeps a study, and opens a locked one, only on a secure page
    if (protocol === 'http:') return new Response(null, { status: 301, headers: { Location: href.replace(/^http:/, 'https:') } });
    // a file of an older version. Sending the page instead would be kept as that file for a year
    if (pathname.startsWith('/assets/')) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    // a passage or a room: the page reads its own address
    const page = await env.ASSETS.fetch(new Request(new URL('/', request.url), request));
    const out = new Response(page.body, page);
    // a search engine should find the front page, not every chapter of it
    if (pathname !== '/') out.headers.set('X-Robots-Tag', 'noindex');
    return out;
  },
};
