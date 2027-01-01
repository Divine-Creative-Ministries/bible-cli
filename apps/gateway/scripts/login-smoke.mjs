/**
 * Logging in, end to end, against a running `wrangler dev` whose LOGIN_HOST is
 * scripts/login-stand-in.mjs. smoke.sh starts it. Prints PASS/FAIL per check.
 *   node scripts/login-smoke.mjs <gateway> <stand-in> <reviewer address> <reviewer password>
 */
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

const [BASE, THEM, REVIEWER, PASSWORD] = process.argv.slice(2);
const show = (x) => (typeof x === 'string' ? x : (JSON.stringify(x) ?? 'undefined')).slice(0, 500);
const check = (what, ok, detail = '') => console.log(`${ok === true ? 'PASS' : 'FAIL'}  login: ${what}${ok === true ? '' : `  -- ${show(detail)}`}`);
const rand = (n = 8) => randomBytes(n).toString('hex');
const sha = (s) => createHash('sha256').update(s).digest('base64url');

/** Each request comes from an address of its own, unless a check is about one that asks too often. Out there Cloudflare says whose it is. */
let from = null;
const address = () => ({ 'cf-connecting-ip': from ?? `10.${[1, 2, 3].map(() => randomBytes(1)[0]).join('.')}` });

/** The app's API. */
const api = async (method, path, body, token) => {
  const res = await fetch(`${BASE}/app/v1/${path}`, { method, headers: { ...address(), ...(token && { authorization: `Bearer ${token}` }), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
  return { ...(await res.json().catch(() => ({}))), http: res.status };
};
const them = async (method, path, body) => (await fetch(THEM + path, { method, body: body && JSON.stringify(body) })).json();
const be = (sub, email = `${sub}@example.org`) => them('POST', '/be', { sub, email });
const lastMail = async (to) => (await them('GET', '/seen')).mail.filter((m) => m.to === to).at(-1);
const codeIn = (m) => m?.subject.slice(0, 6);
const device = (label = 'iPhone') => ({ device_id: `login-${rand()}`, device_label: label });
const account = async (label) => (await api('POST', 'account', device(label))).device_token;
const status = (token) => api('GET', 'status', undefined, token);
const plain = (s) => s?.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));

/** A browser: it keeps cookies the way one does, and says where it was sent. */
function browser() {
  const jar = new Map();
  const go = async (at, { form, crossSite } = {}) => {
    const u = new URL(at, BASE);
    // SameSite=Lax: a form posted here by another site comes without them
    const cookies = u.origin === new URL(BASE).origin && !(crossSite && form) ? [...jar.values()].filter((c) => u.pathname.startsWith(c.path)).map((c) => `${c.name}=${c.value}`).join('; ') : '';
    const res = await fetch(u, { method: form ? 'POST' : 'GET', redirect: 'manual', headers: { ...address(), ...(cookies && { cookie: cookies }) }, body: form && new URLSearchParams(form) });
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...rest] = c.split('; ');
      const name = pair.slice(0, pair.indexOf('='));
      const path = rest.find((r) => r.startsWith('Path='))?.slice(5) ?? '/';
      if (rest.includes('Max-Age=0')) jar.delete(name + path);
      else jar.set(name + path, { name, value: pair.slice(name.length + 1), path });
    }
    const text = await res.text();
    return { status: res.status, to: res.headers.get('location'), text, headers: res.headers, field: (n) => plain(text.match(new RegExp(`name="${n}" value="([^"]*)"`))?.[1]) };
  };
  return { go };
}

/** Through Apple's or Google's page and back to ours: gives our answer to it. */
async function through(b, at, { no = false } = {}) {
  const page = await b.go(`${at}&${no ? 'no' : 'yes'}`);
  if (page.to) return b.go(page.to);
  const fields = Object.fromEntries([...page.text.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], plain(m[2])]));
  return b.go(plain(page.text.match(/action="([^"]+)"/)[1]), { form: fields, crossSite: true });
}
/** An app logging in with a browser: what it gets back. */
async function withBrowser(way, { no } = {}) {
  const b = browser();
  const verifier = randomBytes(32).toString('base64url');
  const s = await api('POST', 'login/start', { way, browser: { return_to: 'biblecli://signed-in', challenge: sha(verifier) } });
  const out = await b.go(s.url);
  let r = await through(b, out.to, { no });
  if (r.to?.startsWith('/login/done')) r = await b.go(r.to);
  const q = r.to?.startsWith('biblecli://') ? Object.fromEntries(new URL(r.to).searchParams) : null;
  return { out, r, q, proof: q && { try: q.try, browser: { ticket: q.ticket, verifier } } };
}
const withEmail = async (email, token) => {
  const s = await api('POST', 'login/start', { way: 'email', email }, token);
  return { s, proof: { try: s.try, secret: codeIn(await lastMail(email.toLowerCase())) } };
};
const withApple = async (token) => {
  const s = await api('POST', 'login/start', { way: 'apple' }, token);
  return { s, proof: { try: s.try, apple: await them('POST', '/native', { nonce: s.nonce }) } };
};
const run = rand(4);
const who = (name) => `${name}-${run}`;

// ------------------------------------------------------------ the ways in
const ways = await api('GET', 'login');
check('every way that’s set up is offered', JSON.stringify(ways.ways) === '["apple","google","email","passkey"]', ways);
check(
  'odd questions are refused',
  (await api('POST', 'login/start', { way: 'password' })).http === 400 &&
    (await api('POST', 'login/start', { way: 'email', email: 'not one' })).error === 'not_an_address' &&
    (await api('POST', 'login/start', { way: 'google' })).http === 400 &&
    (await api('POST', 'login/start', { way: 'google', browser: { return_to: 'https://evil.example/', challenge: sha('x') } })).http === 400,
);

// -------------------------------------------------------- an emailed code
const ruth = `${who('ruth')}@example.org`;
const phone = await account('Ruth’s iPhone');
const st0 = await status(phone);
check('an account starts without one', st0.logins === 0 && st0.study_key === null && st0.recovery_at === null && st0.user_display.startsWith('Private account'), st0);
const e1 = await withEmail(ruth.toUpperCase(), phone);
const m1 = await lastMail(ruth);
check('a code is emailed, and it’s first in the subject', e1.s.http === 201 && e1.s.ask === 'code' && /^\d{6} is your Bible CLI code$/.test(m1?.subject) && m1.text.includes(codeIn(m1)), [e1.s, m1]);
check('the answer doesn’t give the code away', !JSON.stringify(e1.s).includes(codeIn(m1)));
const w1 = await api('POST', 'login/finish', { try: e1.s.try, secret: codeIn(m1) === '000000' ? '000001' : '000000' }, phone);
check('a wrong code is refused, and says how many tries are left', w1.http === 403 && w1.error === 'wrong_code' && w1.message.includes('4 more'), w1);
const a1 = await api('POST', 'login/finish', e1.proof, phone);
check('the right one adds the login to the account the phone is on', a1.status === 'added' && a1.login?.way === 'email' && a1.login.name === ruth, a1);
check('a code works once', (await api('POST', 'login/finish', e1.proof, phone)).error === 'expired');
const st1 = await status(phone);
check('the account goes by that address now', st1.logins === 1 && st1.user_display === ruth, st1);

const e2 = await withEmail(ruth);
const i2 = await api('POST', 'login/finish', { ...e2.proof, device: device('New phone') });
check('a new phone gets in with it, as one of the account’s own', i2.status === 'in' && i2.made === false && i2.user_display === ruth && i2.device_token?.startsWith('bcli_dev_') && (await status(i2.device_token)).owner === true, i2);
check('and it’s the same account', (await api('GET', 'devices', undefined, phone)).devices?.length === 2);

const nobody = `${who('nobody')}@example.org`;
const e3 = await withEmail(nobody);
const u3 = await api('POST', 'login/finish', { ...e3.proof, device: device() });
const u3b = await api('POST', 'login/finish', { try: e3.s.try, device: device() });
check('an address no account has is asked about, and nothing is made', u3.status === 'unknown' && u3.name === nobody && u3b.status === 'unknown' && !u3.device_token, [u3, u3b]);
const m3 = await api('POST', 'login/finish', { try: e3.s.try, go: 'make', device: device() });
check('a yes makes the account, without another code', m3.status === 'in' && m3.made === true && m3.user_display === nobody, m3);
check('and then the try is spent', (await api('POST', 'login/finish', { try: e3.s.try, go: 'make', device: device() })).error === 'expired');

const e4 = await withEmail(ruth, m3.device_token);
const x4 = await api('POST', 'login/finish', e4.proof, m3.device_token);
check('a login that opens another account isn’t moved', x4.status === 'elsewhere' && (await status(m3.device_token)).logins === 1 && (await status(phone)).logins === 1, x4);
const j4 = await api('POST', 'login/finish', { try: e4.s.try, go: 'join', device: device('Joined') });
check('and can be followed there, without another code', j4.status === 'in' && j4.made === false && j4.user_display === ruth, j4);

const many = `${who('many')}@example.org`;
const sent = [];
from = '10.7.7.7';
for (let i = 0; i < 6; i++) sent.push((await api('POST', 'login/start', { way: 'email', email: many })).error ?? 'sent');
check('one connection gets five codes an hour for an address', sent.join() === 'sent,sent,sent,sent,sent,too_many_codes', sent);
from = '10.8.8.8';
const theirsToo = await withEmail(many);
const cameIn = await api('POST', 'login/finish', { ...theirsToo.proof, go: 'make', device: device() });
from = null;
check('and doesn’t use up anyone else’s', cameIn.status === 'in', cameIn);

from = '10.9.9.9';
const greedy = [];
for (let i = 0; i < 40; i++) greedy.push((await api('POST', 'login/start', { way: 'email', email: `${who(`greedy${i}`)}@example.org` })).http);
from = null;
check('one connection can’t have mail sent to everyone', greedy[0] === 201 && greedy.at(-1) === 429, greedy);

const twice = await withEmail(`${who('twice')}@example.org`);
const both = await Promise.all([1, 2].map(() => api('POST', 'login/finish', { ...twice.proof, go: 'make', device: device() })));
check('two answers at once let in one phone', both.filter((r) => r.status === 'in').length === 1, both);

// ------------------------------------------------- the reviewers' password
const r1 = await api('POST', 'login/start', { way: 'email', email: REVIEWER });
check('the reviewers’ address asks for its password, and no mail is sent', r1.ask === 'password' && !(await lastMail(REVIEWER)), r1);
check('a wrong password is refused', (await api('POST', 'login/finish', { try: r1.try, secret: 'guess', go: 'make', device: device() })).error === 'wrong_password');
const r2 = await api('POST', 'login/finish', { try: r1.try, secret: PASSWORD, go: 'make', device: device('Reviewer') });
check('the right one gets in', r2.status === 'in' && r2.user_display === REVIEWER, r2);
check('no other address takes a password', (await api('POST', 'login/finish', { try: (await withEmail(`${who('pw')}@example.org`)).s.try, secret: PASSWORD, device: device() })).error === 'wrong_code');
await api('DELETE', 'account', undefined, r2.device_token);

// ------------------------------------------------------------------ Apple
await be(who('apple'));
const ap = await withApple(phone);
check('Apple’s own sheet gets a nonce to sign', ap.s.nonce?.length === 43 && !ap.s.url, ap.s);
const apA = await api('POST', 'login/finish', ap.proof, phone);
const sec = (await them('GET', '/seen')).secrets.at(-1);
const st2 = await status(phone);
check('a second login goes on the same account', apA.status === 'added' && st2.logins === 2 && st2.user_display === ruth, [apA, st2]);
check('Apple is asked for the token that can end it, as the app', sec?.alg === 'ES256' && sec.sub === 'org.biblecli.app' && sec.aud === 'https://appleid.apple.com' && sec.redirect === null, sec);
const other = await api('POST', 'login/start', { way: 'apple' });
check('an answer signed for another try is refused', (await api('POST', 'login/finish', { try: other.try, apple: ap.proof.apple, device: device() })).error === 'not_proven');
const forWeb = await them('POST', '/native', { nonce: other.nonce, aud: 'org.biblecli.signin' });
check('and so is one made for our website', (await api('POST', 'login/finish', { try: other.try, apple: forWeb, device: device() })).error === 'not_proven');
const apIn = await api('POST', 'login/finish', { ...(await withApple()).proof, device: device() });
check('it opens the account from a new phone', apIn.status === 'in' && apIn.user_display === ruth, apIn);

// ------------------------------------------------- Google, through a browser
await be(who('google'));
const g1 = await withBrowser('google');
check('Google’s page is asked for an address and nothing more', g1.out.status === 303 && new URL(g1.out.to).searchParams.get('scope') === 'openid email', g1.out.to);
check('the app gets a ticket back, and nothing about who it was', !!g1.q?.ticket && Object.keys(g1.q).sort().join() === 'ticket,try', g1.r.to ?? g1.r.text);
check('the ticket’s no use without the app’s own secret', (await api('POST', 'login/finish', { try: g1.q.try, browser: { ticket: g1.q.ticket, verifier: 'x'.repeat(43) }, device: device() })).error === 'not_yours');
check('nor is the try without the ticket', (await api('POST', 'login/finish', { try: g1.q.try, go: 'make', device: device() })).error === 'not_yours');
const g2 = await api('POST', 'login/finish', g1.proof, phone);
check('both together add it', g2.status === 'added' && g2.login.way === 'google' && g2.login.name === `${who('google')}@example.org`, g2);
const cancelled = await withBrowser('google', { no: true });
check('turning back at Google goes back to the app', cancelled.q?.cancelled === '1' && !cancelled.q.ticket, cancelled.r.to);
const cancelledApple = await withBrowser('apple', { no: true });
check('and so does turning back at Apple', cancelledApple.q?.cancelled === '1' && !cancelledApple.q.ticket, cancelledApple.r.to);
{
  await them('POST', '/gone', { gone: true });
  const lost = await withBrowser('google');
  const b = browser();
  const { to } = await b.go('/login/start', { form: { to: 'account', q: '', way: 'google' } });
  const page = await through(b, to);
  await them('POST', '/gone', { gone: false });
  check('when Google can’t be reached, the app hears it didn’t work', lost.q?.failed === '1' && !lost.q.ticket, lost.r.to ?? lost.r.status);
  check('and the page says so, with the ways in still on it', page.status === 502 && page.text.includes('Google couldn’t be reached') && page.text.includes('Continue with Apple'), page.status);
}
await be(who('apple'));
const aw = await withBrowser('apple');
const awIn = await api('POST', 'login/finish', { ...aw.proof, device: device('Android') });
check('Apple in a browser is the same login as Apple on the phone', awIn.status === 'in' && awIn.user_display === ruth, [aw.r.to, awIn]);

{
  // someone starts a login on their own computer and gets another person to finish it
  const verifier = randomBytes(32).toString('base64url');
  const s = await api('POST', 'login/start', { way: 'google', browser: { return_to: 'http://127.0.0.1:49152/signed-in', challenge: sha(verifier) } });
  const theirs = browser();
  const ruths = browser();
  const at = (await theirs.go(s.url)).to;
  await be(who('google'));
  const landed = await through(ruths, at);
  const hers = await ruths.go(landed.to);
  check('a login finished in someone else’s browser goes nowhere', hers.status === 410 && !hers.to, hers.to ?? hers.status);
  check(
    'and whoever started it can’t pick it up',
    (await theirs.go(`/login/done?try=${s.try}&ticket=${rand(32)}`)).status === 410 &&
      (await theirs.go(`/login/done?try=${s.try}`)).status === 410 &&
      (await api('POST', 'login/finish', { try: s.try, browser: { ticket: '', verifier }, device: device() })).error === 'not_yours',
  );
  check('nor can another browser open the link a second time', (await ruths.go(s.url)).status === 410);
}

// --------------------------------------------------------------- a passkey
{
  const site = 'biblecli.org';
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const id = randomBytes(32);
  const jwk = publicKey.export({ format: 'jwk' });
  const cose = Buffer.concat([Buffer.from([0xa5, 1, 2, 3, 0x26, 0x20, 1, 0x21, 0x58, 0x20]), Buffer.from(jwk.x, 'base64url'), Buffer.from([0x22, 0x58, 0x20]), Buffer.from(jwk.y, 'base64url')]);
  const head = (flags) => Buffer.concat([createHash('sha256').update(site).digest(), Buffer.from([flags, 0, 0, 0, 0])]);
  const said = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin: `https://${site}`, crossOrigin: false }));
  const answer = (response) => ({ id: id.toString('base64url'), rawId: id.toString('base64url'), type: 'public-key', clientExtensionResults: {}, response });
  const use = (o) => {
    const client = said('webauthn.get', o.challenge);
    const signature = sign('sha256', Buffer.concat([head(5), createHash('sha256').update(client).digest()]), privateKey);
    return answer({ clientDataJSON: client.toString('base64url'), authenticatorData: head(5).toString('base64url'), signature: signature.toString('base64url') });
  };
  check('a passkey is only made from a phone that’s in', (await api('POST', 'login/start', { way: 'passkey', make: true })).http === 400);
  const mk = await api('POST', 'login/start', { way: 'passkey', make: true }, phone);
  check('making one is for this site, and named for the account', mk.passkey?.rp?.id === site && mk.passkey.user.name === ruth && !JSON.stringify(mk.passkey).includes('usr_'), mk);
  const auth = Buffer.concat([head(0x45), Buffer.alloc(16), Buffer.from([0, 32]), id, cose]);
  const attestation = Buffer.concat([Buffer.from([0xa3, 0x63]), Buffer.from('fmt'), Buffer.from([0x64]), Buffer.from('none'), Buffer.from([0x67]), Buffer.from('attStmt'), Buffer.from([0xa0, 0x68]), Buffer.from('authData'), Buffer.from([0x58, auth.length]), auth]);
  const made = answer({ clientDataJSON: said('webauthn.create', mk.passkey.challenge).toString('base64url'), attestationObject: attestation.toString('base64url') });
  check('nobody else can finish making it', (await api('POST', 'login/finish', { try: mk.try, passkey: made }, m3.device_token)).http === 400);
  const pk = await api('POST', 'login/finish', { try: mk.try, passkey: made }, phone);
  check('it goes on the account, under the phone it was made on', pk.status === 'added' && pk.login.way === 'passkey' && pk.login.name === 'Ruth’s iPhone', pk);
  const again = await api('POST', 'login/start', { way: 'passkey', make: true }, phone);
  check('the phone is told it has one already', again.passkey?.excludeCredentials?.[0]?.id === id.toString('base64url'), again);
  const us = await api('POST', 'login/start', { way: 'passkey' });
  const uIn = await api('POST', 'login/finish', { try: us.try, passkey: use(us.passkey), device: device() });
  check('it opens the account by itself', uIn.status === 'in' && uIn.user_display === ruth, uIn);
  const us2 = await api('POST', 'login/start', { way: 'passkey' });
  check('an old answer doesn’t', (await api('POST', 'login/finish', { try: us2.try, passkey: use(us.passkey), device: device() })).error === 'not_proven');
  await api('DELETE', `logins/${pk.login.id}`, undefined, phone);
  const us3 = await api('POST', 'login/start', { way: 'passkey' });
  check('once it’s removed it opens nothing', (await api('POST', 'login/finish', { try: us3.try, passkey: use(us3.passkey), device: device() })).error === 'no_such_passkey');
}

// ---------------------------------------------------- what's on the account
const ls = await api('GET', 'logins', undefined, phone);
check('the phone sees its logins', ls.logins?.map((l) => l.way).join() === 'email,apple,google' && ls.logins.every((l) => !l.who), ls);
const gl = ls.logins.find((l) => l.way === 'google');
await be(who('google'));
check(
  'removing one ends it',
  (await api('DELETE', `logins/${gl.id}`, undefined, phone)).ok === true &&
    (await api('DELETE', `logins/${gl.id}`, undefined, phone)).http === 404 &&
    (await api('POST', 'login/finish', { ...(await withBrowser('google')).proof, device: device() })).status === 'unknown',
);
check('someone else’s can’t be removed', (await api('DELETE', `logins/${ls.logins[0].id}`, undefined, m3.device_token)).http === 404);
check('a token that’s stopped working is refused, not ignored', (await api('POST', 'login/start', { way: 'apple' }, `${phone.slice(0, -1)}${phone.endsWith('A') ? 'B' : 'A'}`)).http === 401);
{
  // a phone let in only by a code on a web page isn't one of the account's own
  const dv = await fetch(`${BASE}/dev/devices`, { method: 'POST', headers: { authorization: `Bearer ${process.env.DEV_ADMIN_SECRET}` }, body: JSON.stringify({ device_id: `guest-${rand()}`, device_label: 'Guest' }) }).then((r) => r.json());
  check('a device that isn’t the owner’s can’t add or see any', (await api('POST', 'login/start', { way: 'apple' }, dv.device_token)).http === 403 && (await api('GET', 'logins', undefined, dv.device_token)).http === 403 && (await api('GET', 'recovery', undefined, dv.device_token)).http === 403, dv);
}

// --------------------------------------------------- the key, for whoever logs in
{
  const idOf = (key) => createHash('sha256').update('bible-cli study key id v1').update(Buffer.from(key, 'base64url')).digest('base64url').slice(0, 16);
  const key = randomBytes(32).toString('base64url');
  const key2 = randomBytes(32).toString('base64url');
  const start = (k, t) => api('POST', 'sync', { key_id: idOf(k), after: 0, records: [], start: true }, t);
  const copy = async (t) => (await status(t)).key_copy;
  const mail = `${who('one')}@example.org`;
  const p = await account('One');
  await start(key, p);
  check('no key is kept for an account without a login', (await api('PUT', 'study-key', { key }, p)).error === 'no_login' && (await copy(p)) === 'ask');
  // the page said so, and it's the account's first
  const add = await api('POST', 'login/finish', { ...(await withEmail(mail, p)).proof, keep_key: true }, p);
  check('the first login settles that it’s kept', add.status === 'added' && (await copy(p)) === 'send', add);
  check('what isn’t a key is refused, and one for another study', (await api('PUT', 'study-key', { key: 'x' }, p)).http === 400 && (await api('PUT', 'study-key', {}, p)).http === 400 && (await api('PUT', 'study-key', { key: key2 }, p)).error === 'other_key');
  check('there’s none to give before it’s sent', (await api('GET', 'study-key', undefined, p)).http === 404);
  const put = await api('PUT', 'study-key', { key, by_itself: true }, p);
  check('a device that has it sends it by itself', put.ok === true && (await copy(p)) === 'login', put);
  const n = await api('POST', 'login/finish', { ...(await withEmail(mail)).proof, keep_key: true, device: device('New phone') });
  const got = await api('GET', 'study-key', undefined, n.device_token);
  check('logging in on a new phone gives it the key', (await copy(n.device_token)) === 'here' && got.key === key && Object.keys(got).sort().join() === 'http,key', got);
  const shut = await api('GET', 'study-key', undefined, p);
  check('a device nobody logged in on isn’t given it', shut.http === 403 && shut.error === 'log_in' && !shut.key, shut);
  check('until somebody does', (await api('POST', 'login/finish', (await withEmail(mail, p)).proof, p)).status === 'added' && (await copy(p)) === 'here' && (await api('GET', 'study-key', undefined, p)).key === key);
  {
    const dv = await fetch(`${BASE}/dev/devices`, { method: 'POST', headers: { authorization: `Bearer ${process.env.DEV_ADMIN_SECRET}` }, body: JSON.stringify({ device_id: `guest-${rand()}`, device_label: 'Guest' }) }).then((r) => r.json());
    const all = await Promise.all([api('GET', 'study-key', undefined, dv.device_token), api('PUT', 'study-key', { key }, dv.device_token), api('DELETE', 'study-key', undefined, dv.device_token), api('GET', 'study-key', undefined, m3.device_token)]);
    check('a guest can’t touch it, and another account hasn’t got it', all.map((r) => r.http).join() === '403,403,403,404' && !JSON.stringify(all).includes(key), all);
  }
  check('nobody gets it without a token', (await api('GET', 'study-key')).http === 401);
  {
    // one let in without the study could otherwise add a login of its own, and be given the key for that
    const letIn = async (by, sealed_key) => {
      const l = await api('POST', 'link/start', { ...device('Shared computer'), kind: 'desktop' });
      await api('POST', 'link/approve', { code: l.code, sealed_key }, by);
      return (await api('POST', 'link/poll', { code: l.code, poll_token: l.poll_token })).device_token;
    };
    const box = 'A'.repeat(100);
    const addOwn = async (t) => api('POST', 'login/finish', { ...(await withEmail(`${who('own')}@example.org`, t)).proof, keep_key: true }, t);
    const out = await letIn(p);
    const r = await addOwn(out);
    check('a device let in without the study can’t add a login that opens it', r.http === 403 && r.error === 'left_out' && (await api('GET', 'logins', undefined, p)).logins.length === 1, r);
    const friend = await addOwn(await letIn(out, box));
    check('nor can one that it lets in itself', friend.error === 'left_out', friend);
    check('one that has the study can', (await addOwn(await letIn(p, box))).status === 'added');
    const own = await api('POST', 'login/finish', (await withEmail(mail, out)).proof, out);
    check('and so can that first one, once somebody has logged in on it', own.status === 'added' && (await api('GET', 'study-key', undefined, out)).key === key && (await addOwn(out)).status === 'added', own);
    for (const l of (await api('GET', 'logins', undefined, p)).logins.filter((x) => x.name !== mail)) await api('DELETE', `logins/${l.id}`, undefined, p);
  }

  // no
  check('a no erases it', (await api('DELETE', 'study-key', undefined, p)).ok === true && (await copy(p)) === 'mine' && (await copy(n.device_token)) === 'mine' && (await api('GET', 'study-key', undefined, n.device_token)).http === 404);
  check('no device turns that around by itself', (await api('PUT', 'study-key', { key, by_itself: true }, n.device_token)).error === 'not_asked' && (await copy(p)) === 'mine');
  const again = await api('POST', 'login/finish', { ...(await withEmail(mail)).proof, keep_key: true, device: device('Newer phone') });
  check('and logging in again doesn’t either', (await copy(again.device_token)) === 'mine' && (await api('GET', 'study-key', undefined, again.device_token)).http === 404);
  check('its owner can', (await api('PUT', 'study-key', { key }, p)).ok === true && (await api('GET', 'study-key', undefined, again.device_token)).key === key);

  // a study that's started again has a new key
  await api('DELETE', 'sync?again=1', undefined, p);
  await start(key2, p);
  check('starting again throws the old key away', (await copy(p)) === 'send' && (await api('GET', 'study-key', undefined, n.device_token)).http === 404);
  check('and the new one goes up by itself', (await api('PUT', 'study-key', { key: key2, by_itself: true }, p)).ok === true && (await api('GET', 'study-key', undefined, n.device_token)).key === key2);
  await api('DELETE', 'sync', undefined, p);
  check('turning saving off throws it away', (await api('GET', 'study-key', undefined, n.device_token)).http === 404 && (await api('PUT', 'study-key', { key: key2 }, p)).error === 'sync_off');
  await start(key, p);
  await api('PUT', 'study-key', { key }, p);
  const [only] = (await api('GET', 'logins', undefined, p)).logins;
  await api('DELETE', `logins/${only.id}`, undefined, p);
  check('so does taking off the last login', (await copy(n.device_token)) === 'send' && (await api('GET', 'study-key', undefined, n.device_token)).http === 404);

  // someone from before, who was told we can't open it
  const p2 = await account('From before');
  const mail2 = `${who('before')}@example.org`;
  await start(key2, p2);
  await api('POST', 'login/finish', (await withEmail(mail2, p2)).proof, p2);
  const n2 = await api('POST', 'login/finish', { ...(await withEmail(mail2)).proof, keep_key: true, device: device() });
  check('someone who had a login before is asked, and nothing goes up until then', (await copy(p2)) === 'ask' && (await copy(n2.device_token)) === 'ask' && (await api('PUT', 'study-key', { key: key2, by_itself: true }, p2)).error === 'not_asked');
  check('a yes is all it needs', (await api('PUT', 'study-key', { key: key2 }, p2)).ok === true && (await api('GET', 'study-key', undefined, n2.device_token)).key === key2);
  for (const t of [p, p2]) await api('DELETE', 'account', undefined, t);
}

// --------------------------------------------------------- a recovery code
const KEY = 'abcdefghijklmnop';
const box = 'B'.repeat(96);
check('no code before there’s a copy to open', (await api('PUT', 'recovery', { key_id: KEY, box }, phone)).error === 'sync_off');
await api('POST', 'sync', { key_id: KEY, after: 0, records: [], start: true }, phone);
check('a new phone is told which key the study needs', (await status(i2.device_token)).study_key === KEY);
check('a box for another key is refused', (await api('PUT', 'recovery', { key_id: 'ponmlkjihgfedcba', box }, phone)).error === 'other_key' && (await api('PUT', 'recovery', { key_id: KEY, box: 'x' }, phone)).http === 400);
const rc = await api('PUT', 'recovery', { key_id: KEY, box }, phone);
const rg = await api('GET', 'recovery', undefined, i2.device_token);
check('it’s kept, locked, for the next phone', rc.ok === true && rg.box === box && rg.key_id === KEY && (await status(phone)).recovery_at === rg.made_at, [rc, rg]);
await api('DELETE', 'sync', undefined, phone);
check('it goes when the copy goes', (await api('GET', 'recovery', undefined, phone)).http === 404 && (await status(phone)).recovery_at === null);

// ------------------------------------------------------ on a page of ours
{
  const b = browser();
  const p1 = await b.go('/account');
  const p2 = await b.go(p1.to);
  check('the account page asks for a login', p1.to === '/login?to=account' && ['Continue with Apple', 'Continue with Google', 'Email me a code'].every((x) => p2.text.includes(x)), p1.to);
  const p3 = await b.go('/login/start', { form: { to: 'account', q: '', way: 'email', email: ruth } });
  const id = p3.field('try');
  check('a code sent from the page can’t be used by another browser', (await browser().go('/login/code', { form: { try: id, secret: codeIn(await lastMail(ruth)) } })).status === 410);
  const p4 = await b.go('/login/code', { form: { try: id, secret: '12' } });
  check('a mistyped code can be typed again', p4.status === 400 && p4.field('try') === id, p4.status);
  const p5 = await b.go('/login/code', { form: { try: id, secret: codeIn(await lastMail(ruth)) } });
  const p6 = await b.go('/account');
  check('the right one shows the account', p5.to === '/account' && p6.text.includes(ruth) && p6.text.includes('Delete your account'), p5.to ?? p5.text);
  check('someone else’s form can’t delete it', (await b.go('/account', { form: { do: 'delete', sure: '1', csrf: 'x' } })).status === 400 && (await status(phone)).logins === 2);
  check('nor can one without the box ticked', (await b.go('/account', { form: { do: 'delete', csrf: p6.field('csrf') } })).status === 400 && (await status(phone)).logins === 2);
  const out = await b.go('/account', { form: { do: 'sign-out', csrf: p6.field('csrf') } });
  check('logging out does', out.to === '/login?to=account' && (await b.go('/account')).to === '/login?to=account');

  const b2 = browser();
  const empty = `${who('empty')}@example.org`;
  const s2 = await b2.go('/login/start', { form: { to: 'account', q: '', way: 'email', email: empty } });
  const none = await b2.go('/login/code', { form: { try: s2.field('try'), secret: codeIn(await lastMail(empty)) } });
  check('no account is made just to look at one', none.status === 200 && none.text.includes('No account has this login yet') && !none.text.includes('/login/make'), none.status);
}

// ----------------------------------------------- connecting an agent with one
{
  const REDIRECT = 'http://127.0.0.1:8976/callback';
  const client = await fetch(`${BASE}/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Login Smoke', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) }).then((r) => r.json());
  const verifier = randomBytes(32).toString('base64url');
  const ask = `/authorize?${new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: REDIRECT, state: 's1', scope: 'mcp', resource: `${BASE}/mcp`, code_challenge: sha(verifier), code_challenge_method: 'S256' })}`;
  const b = browser();
  await be(who('apple'));
  const a = await b.go(ask);
  const href = plain(a.text.match(/href="(\/login\?[^"]+)"/)?.[1]);
  check('the connect page offers a login as well as the phone', !!href && a.text.includes('Log in here instead'), a.status);
  const l = await b.go(href);
  const st = await b.go('/login/start', { form: { to: l.field('to'), q: l.field('q'), way: 'apple' } });
  const back = await b.go((await through(b, st.to)).to);
  check('logging in with Apple goes back to the agent’s request', back.to?.startsWith('/authorize?') === true && new URL(back.to, BASE).searchParams.get('state') === 's1', back.to ?? back.status);
  const consent = await b.go(back.to);
  check('and asks what the agent may do, as that account', consent.text.includes(`Logged in as ${ruth}`) && consent.text.includes('Login Smoke') && consent.headers.get('content-security-policy').includes("form-action 'self' http://127.0.0.1:8976"), consent.text.slice(-900));
  const allow = await b.go('/authorize', { form: { handle: consent.field('handle'), decision: 'allow', mode: 'read_only' } });
  const code = allow.to ? new URL(allow.to).searchParams.get('code') : '';
  const tokens = await fetch(`${BASE}/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: code ?? '', client_id: client.client_id, redirect_uri: REDIRECT, code_verifier: verifier, resource: `${BASE}/mcp` }) }).then((r) => r.json());
  const agents = await api('GET', 'agents', undefined, phone);
  check('allowing it connects the agent to that account', !!tokens.access_token && agents.agents?.some((x) => x.name === 'Login Smoke' && x.mode === 'read_only') === true, [allow.to, tokens.error, agents]);
  const mine = (await api('GET', 'logins', undefined, phone)).logins;
  await api('DELETE', `logins/${mine.find((x) => x.way === 'apple').id}`, undefined, phone);
  check('removing the login ends what it’s signed in to', (await b.go(ask)).text.includes('Log in here instead'));
  const seen = await them('GET', '/seen');
  check('and ends it at Apple, as the one it was given to', seen.ended.at(-1)?.client === 'org.biblecli.app' && seen.ended.at(-1).token.startsWith('r.'), seen.ended);

  const b2 = browser();
  await be(who('fresh'));
  const s2 = await b2.go('/login/start', { form: { to: 'authorize', q: ask.split('?')[1], way: 'google' } });
  const f = await b2.go((await through(b2, s2.to)).to);
  check('someone with no account is told so before one is made', f.text.includes('No account has this login yet') && !!f.field('ticket'), f.status);
  check('and the form needs the ticket on that page', (await b2.go('/login/make', { form: { try: f.field('try'), ticket: rand(32) } })).status === 410);
  const mk = await b2.go('/login/make', { form: { try: f.field('try'), ticket: f.field('ticket') } });
  check('saying yes makes it and goes on', mk.to?.startsWith('/authorize?') === true && (await b2.go(mk.to)).text.includes(`Logged in as ${who('fresh')}@example.org`), mk.to ?? mk.status);
}

// ------------------------------------------------------ deleting an account
{
  await be(who('leaving'));
  const p = await account();
  await api('POST', 'login/finish', (await withApple(p)).proof, p);
  const mail = `${who('leaving2')}@example.org`;
  await api('POST', 'login/finish', (await withEmail(mail, p)).proof, p);
  const before = (await them('GET', '/seen')).ended.length;
  const gone = await api('DELETE', 'account', undefined, p);
  check('deleting an account ends its Apple login at Apple', gone.ok === true && (await them('GET', '/seen')).ended.length === before + 1, gone);
  check('and none of its logins open anything', (await api('POST', 'login/finish', { ...(await withApple()).proof, device: device() })).status === 'unknown' && (await api('POST', 'login/finish', { ...(await withEmail(mail)).proof, device: device() })).status === 'unknown');

  const p2 = await account();
  await be(who('down'));
  await api('POST', 'login/finish', (await withApple(p2)).proof, p2);
  await them('POST', '/down', { down: true });
  const g2 = await api('DELETE', 'account', undefined, p2);
  await them('POST', '/down', { down: false });
  check('Apple being down doesn’t keep an account from being deleted', g2.ok === true && (await status(p2)).http === 401, g2);

  const b = browser();
  const s = await b.go('/login/start', { form: { to: 'account', q: '', way: 'email', email: ruth } });
  await b.go('/login/code', { form: { try: s.field('try'), secret: codeIn(await lastMail(ruth)) } });
  const at = await b.go('/account');
  const d = await b.go('/account', { form: { do: 'delete', sure: '1', csrf: at.field('csrf') } });
  check('an account can be deleted from the page, without the app', d.text.includes('Your account is deleted') && (await status(phone)).http === 401 && (await b.go('/account')).to === '/login?to=account', d.status);
}
await api('DELETE', 'account', undefined, m3.device_token);
