/**
 * Is everything there that the published app needs from somewhere else? Run it
 * before publishing: `npm run live -w @bible-cli/web`. It only asks for the
 * headers, the way a browser on the app's own address would.
 */
import { PACKS } from '@bible-cli/scripture/packs';

const APP = 'https://app.biblecli.org';
const wrong = [];
const ask = (url, init = {}) => fetch(url, { ...init, headers: { Origin: APP, ...init.headers }, signal: AbortSignal.timeout(20_000) });
const lets = (r, who = APP) => ['*', who].includes(r.headers.get('access-control-allow-origin'));

await Promise.all([
  ...Object.values(PACKS).map(async ({ file }) => {
    const url = `https://packs.biblecli.org/2/${file}`;
    const sent = await ask(url, { method: 'HEAD', redirect: 'manual' });
    if (!lets(sent)) wrong.push(`${url}: packs.biblecli.org doesn’t let a page read it (${sent.status})`);
    // after it's sent on to another address, a browser says "null" for who's asking
    const at = sent.headers.get('location') ?? url;
    const r = await ask(at, { method: 'HEAD', headers: { Origin: 'null' } });
    if (!r.ok) wrong.push(`${url}: ${r.status}`);
    else if (!lets(r, 'null')) wrong.push(`${at}: doesn’t let a page read it`);
  }),
  (async () => {
    const r = await ask('https://my.biblecli.org/app/v1/login', { method: 'OPTIONS', headers: { 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' } });
    if (!r.ok || !lets(r)) wrong.push(`my.biblecli.org doesn’t answer ${APP} (${r.status})`);
  })(),
]);
console.log(wrong.length ? `Not ready:\n${wrong.sort().join('\n')}` : 'Everything it needs is there.');
process.exit(wrong.length ? 1 : 0);
