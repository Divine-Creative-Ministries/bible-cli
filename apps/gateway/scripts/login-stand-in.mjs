/**
 * Stands in for Apple, Google and the post, so logging in can be tested on this
 * computer without any of them. The gateway talks to it when LOGIN_HOST is set
 * and it's running on localhost (src/providers.ts, standIn).
 *   node scripts/login-stand-in.mjs 8798
 *
 * It signs people in as whoever was named last: POST /be {sub, email}. In a
 * browser it asks first, with a link to go on and one to turn back.
 */
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createServer } from 'node:http';

const PORT = Number(process.argv[2] ?? 8798);
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const KEYS = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'here', alg: 'RS256', use: 'sig' }] };
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
const token = (claims) => {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'RS256', kid: 'here' })}.${b64({ iat: now, exp: now + 300, ...claims })}`;
  return `${body}.${sign('sha256', Buffer.from(body), privateKey).toString('base64url')}`;
};
const APPLE = 'https://appleid.apple.com';

let person = { sub: 'person-1', email: 'ruth@example.org' };
let appleIsDown = false;
/** Google's own computers hang up on us */
let googleIsGone = false;
const codes = new Map();
const mail = [];
const ended = [];
const secrets = [];
const e = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const issue = (o) => {
  const code = randomBytes(12).toString('hex');
  codes.set(code, o);
  return code;
};
const spend = (code) => {
  const o = codes.get(code);
  codes.delete(code);
  return o;
};

createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d)).on('end', () => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const q = url.searchParams;
    const form = new URLSearchParams(body);
    const send = (status, x, headers = {}) =>
      res.writeHead(status, { 'content-type': typeof x === 'string' ? 'text/html; charset=utf-8' : 'application/json', ...headers }).end(typeof x === 'string' ? x : JSON.stringify(x));
    /** Asks, as Apple and Google do. `yes` and `no` answer without asking, for the smoke test. */
    const asks = (name, go, stop) => {
      if (q.has('yes')) return go();
      if (q.has('no')) return stop();
      send(200, `<!doctype html><meta name="viewport" content="width=device-width"><body style="font:18px system-ui;padding:40px"><h1>Pretend ${name}</h1><p>${e(person.email)}</p><p><a href="${e(req.url)}&yes">Continue</a></p><p><a href="${e(req.url)}&no">Cancel</a></p>`);
    };

    switch (`${req.method} ${url.pathname}`) {
      case 'POST /be':
        person = JSON.parse(body);
        return send(200, person);
      case 'POST /down':
        appleIsDown = JSON.parse(body).down;
        return send(200, {});
      case 'POST /gone':
        googleIsGone = JSON.parse(body).gone;
        return send(200, {});
      case 'GET /seen':
        return send(200, { mail, ended, secrets });
      case 'POST /native': {
        // what the iPhone's own sheet gives the app
        const { nonce, aud = 'org.biblecli.app' } = JSON.parse(body);
        return send(200, { id_token: token({ iss: APPLE, aud, sub: person.sub, email: person.email, nonce }), code: issue({ client: aud, ...person }) });
      }
      case 'POST /post':
        mail.push({ ...JSON.parse(body), at: Date.now() });
        console.log(`mail: ${mail.at(-1).subject}`);
        return send(200, {});

      case 'GET /apple/auth/keys':
      case 'GET /google/certs':
        return send(200, KEYS);

      case 'GET /apple/auth/authorize': {
        // Apple answers with a form that posts itself
        const back = (fields) =>
          send(200, `<!doctype html><body onload="document.forms[0].submit()"><form method="post" action="${e(q.get('redirect_uri'))}">${Object.entries({ state: q.get('state'), ...fields }).map(([k, v]) => `<input type="hidden" name="${k}" value="${e(v)}">`).join('')}<noscript><button>Continue</button></noscript></form>`);
        const client = q.get('client_id');
        return asks(
          'Apple',
          () => back({ code: issue({ client, ...person }), id_token: token({ iss: APPLE, aud: client, sub: person.sub, email: person.email, nonce: q.get('nonce') }) }),
          () => back({ error: 'user_cancelled_authorize' }),
        );
      }
      case 'POST /apple/auth/token': {
        const o = spend(form.get('code'));
        const [head, claims] = form.get('client_secret').split('.').slice(0, 2).map((x) => JSON.parse(Buffer.from(x, 'base64url')));
        secrets.push({ alg: head.alg, kid: head.kid, iss: claims.iss, sub: claims.sub, aud: claims.aud, redirect: form.get('redirect_uri') });
        if (!o || o.client !== form.get('client_id') || claims.sub !== form.get('client_id')) return send(400, { error: 'invalid_grant' });
        return send(200, { id_token: token({ iss: APPLE, aud: o.client, sub: o.sub }), refresh_token: `r.${createHash('sha256').update(o.sub + o.client).digest('hex').slice(0, 12)}` });
      }
      case 'POST /apple/auth/revoke':
        if (appleIsDown) return send(503, {});
        ended.push({ token: form.get('token'), client: form.get('client_id') });
        return send(200, {});

      case 'GET /google/auth': {
        const back = (o) => send(302, '', { location: `${q.get('redirect_uri')}?${new URLSearchParams({ state: q.get('state'), ...o })}` });
        return asks('Google', () => back({ code: issue({ google: true, nonce: q.get('nonce'), ...person }) }), () => back({ error: 'access_denied' }));
      }
      case 'POST /google/token': {
        if (googleIsGone) return void req.socket.destroy();
        const o = spend(form.get('code'));
        if (!o?.google) return send(400, { error: 'invalid_grant' });
        return send(200, { id_token: token({ iss: 'https://accounts.google.com', aud: form.get('client_id'), sub: o.sub, email: o.email, nonce: o.nonce }) });
      }
    }
    send(404, { error: 'not_here', path: url.pathname });
  });
}).listen(PORT, '127.0.0.1', () => console.log(`standing in for Apple, Google and the post on ${PORT}`));
