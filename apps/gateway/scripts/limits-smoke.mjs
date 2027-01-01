/**
 * The limits for a day (src/limits.ts), against a running `wrangler dev` that
 * has them at a hundredth, with scripts/login-stand-in.mjs as its LOGIN_HOST:
 *   npx wrangler dev --port 8794 --host localhost:8794 --var DAY_LIMITS:0.01
 *   node scripts/limits-smoke.mjs http://localhost:8794
 * Prints PASS/FAIL per check; exits 1 on any FAIL.
 */
import { randomBytes } from 'node:crypto';

const [BASE] = process.argv.slice(2);
let failed = false;
const check = (what, ok, detail) => {
  failed ||= ok !== true;
  console.log(`${ok === true ? 'PASS' : 'FAIL'}  limits: ${what}${ok === true ? '' : `  -- ${JSON.stringify(detail)?.slice(0, 400)}`}`);
};
const rand = () => randomBytes(8).toString('hex');
// two connections nobody has used yet
const [one, other] = [1, 2].map(() => `10.${[...randomBytes(3)].join('.')}`);
const post = async (path, body, from, token) => {
  const res = await fetch(BASE + path, { method: 'POST', headers: { 'cf-connecting-ip': from, 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const account = (from) => post('/app/v1/account', { device_id: `limits-${rand()}`, device_label: 'Limits' }, from);
const code = (from) => post('/app/v1/login/start', { way: 'email', email: `limits-${rand()}@example.org` }, from);
const app = (from) => post('/register', { redirect_uris: ['http://127.0.0.1:8976/callback'], client_name: 'Limits', token_endpoint_auth_method: 'none' }, from);
const times = async (n, ask) => {
  const all = [];
  for (let i = 0; i < n; i++) all.push(await ask());
  return all;
};
const said = (all) => all.map((r) => r.status).join();

const accounts = await times(3, () => account(one));
check('two accounts from one connection, and not a third', said(accounts) === '201,201,429', accounts);
check('the refusal says when to try again', /tomorrow/.test(accounts[2].body?.message ?? '') && accounts[2].body.error === 'rate_limited', accounts[2]);
const next = await account(other);
check('the next connection isn’t held up', next.status === 201, next);

const codes = await times(3, () => code(one));
check('two codes emailed for one connection, and not a third', said(codes) === '201,201,429' && codes[2].body.error === 'too_many_codes', codes);
check('the next one still gets its code', (await code(other)).status === 201);

const apps = await times(51, () => app(one));
check('fifty AI apps may register from one connection', said(apps) === `${'201,'.repeat(50)}429`, said(apps));

// 50 MB, in the 2 MB pieces devices send
const token = accounts[0].body.device_token;
const key = 'limitskey1234567';
const push = (n, size) => post('/app/v1/sync', { key_id: key, after: 0, start: true, records: [{ k: `note/limits${n}`, at: Date.now() - 1000, box: 'A'.repeat(size) }] }, one, token);
let kept = 0;
let last;
for (let i = 0; i < 400 && (last = await push(i, 190_000)).status === 200; i++) kept++;
check('a study may fill fifty megabytes from one connection, and then it waits', kept > 255 && kept < 270 && last.status === 429, [kept, last]);
const small = await push(999, 200);
check('what’s small still goes through', small.status === 200, small);
const pull = await post('/app/v1/sync', { key_id: key, after: 0, records: [] }, one, token);
check('and so does reading', pull.status === 200, pull.status);
process.exit(failed ? 1 : 0);
