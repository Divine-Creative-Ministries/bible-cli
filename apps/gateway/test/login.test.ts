import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { addCode, codesUntil, guess, NO_CODES, sixDigits, tidyDigits, tidyEmail, TRY_TTL_MS, type Codes } from '../src/email-codes.ts';
import { network, type Env } from '../src/env.ts';
import { challengeOf, returnsTo, waysIn } from '../src/login.ts';
import { askForPasskey, askToMakePasskey, checkNewPasskey, checkPasskey, passkeyId } from '../src/passkeys.ts';
import { codeEmail } from '../src/post.ts';
import { askAt, checkToken, NotProven, standIn } from '../src/providers.ts';
import { base64url } from '../src/util.ts';

const HOUR = 3_600_000;
const T = 1_800_000_000_000;

describe('the emailed code', () => {
  const send = (c: Codes, id: string, hash: string, at: number) => addCode(c, id, hash, 'home', at)!;

  it('is six digits, evenly spread, zeros and all', () => {
    expect(sixDigits(() => 42)).toBe('000042');
    // the last few numbers a random 32 bits can be would make low codes likelier, so they're thrown away
    const rolls = [4_294_967_295, 4_294_000_000, 1_234_567];
    expect(sixDigits(() => rolls.shift()!)).toBe('234567');
    expect(sixDigits()).toMatch(/^\d{6}$/);
  });
  it('is read the way people type it', () => {
    expect(tidyDigits(' 123 456')).toBe('123456');
    expect(tidyDigits('123-456')).toBe('123456');
    for (const x of ['12345', '1234567', '12345a', '', 123456, null, '１２３４５６']) expect(tidyDigits(x)).toBeNull();
  });

  it('works once', () => {
    const c = send(NO_CODES, 'a', 'aa', T);
    const right = guess(c, 'a', 'aa', 'home', T + 1000);
    expect(right.guess).toEqual({ is: 'right' });
    expect(guess(right.codes, 'a', 'aa', 'home', T + 2000).guess).toEqual({ is: 'expired' });
  });
  it('stops working after ten minutes', () => {
    const c = send(NO_CODES, 'a', 'aa', T);
    expect(guess(c, 'a', 'aa', 'home', T + TRY_TTL_MS - 1).guess.is).toBe('right');
    expect(guess(c, 'a', 'aa', 'home', T + TRY_TTL_MS).guess.is).toBe('expired');
  });
  it('only answers the try that asked for it', () => {
    const c = send(NO_CODES, 'a', 'aa', T);
    expect(guess(c, 'b', 'aa', 'home', T).guess.is).toBe('expired');
  });
  it('is worth five guesses', () => {
    let c = send(NO_CODES, 'a', 'aa', T);
    const said = [];
    for (let i = 0; i < 5; i++) {
      const r = guess(c, 'a', 'zz', 'home', T + i);
      c = r.codes;
      said.push(r.guess);
    }
    expect(said).toEqual([{ is: 'wrong', left: 4 }, { is: 'wrong', left: 3 }, { is: 'wrong', left: 2 }, { is: 'wrong', left: 1 }, { is: 'expired' }]);
    expect(guess(c, 'a', 'aa', 'home', T + 9).guess.is).toBe('expired');
  });
  /** A whole day of starting over as often as they're let, from each of these connections in turn. */
  function attack(from: readonly string[]) {
    let c = NO_CODES;
    let wrong = 0;
    let sent = 0;
    for (let at = T, n = 0; at < T + 24 * HOUR; at += 60_000, n++) {
      const by = from[n % from.length]!;
      const next = addCode(c, `t${at}`, 'aa', by, at);
      if (!next) continue;
      c = next;
      sent++;
      for (let i = 0; i < 6; i++) {
        const r = guess(c, `t${at}`, 'zz', by, at + i);
        c = r.codes;
        if (r.guess.is === 'wrong' || (r.guess.is === 'expired' && i === 4)) wrong++;
      }
    }
    return { c, wrong, sent };
  }
  it('can’t be guessed by asking for more of them', () => {
    const { c, wrong } = attack(['there']);
    expect(wrong).toBe(10);
    // and once they've used up the day, even the right one is refused until tomorrow
    expect(addCode(c, 'x', 'aa', 'there', T + 23 * HOUR)).toBeNull();
    expect(addCode(c, 'x', 'aa', 'there', T + 49 * HOUR)).not.toBeNull();
  });
  it('can’t be guessed from everywhere at once either', () => {
    const { c, wrong, sent } = attack(Array.from({ length: 500 }, (_, i) => `there ${i}`));
    expect(wrong).toBe(40);
    expect(sent).toBeLessThanOrEqual(30);
    expect(addCode(c, 'x', 'aa', 'home', T + 23 * HOUR)).toBeNull();
  });
  it('still lets the person it belongs to in while somebody else is at it', () => {
    let { c } = attack(['there']);
    const at = T + 24 * HOUR - 1;
    expect(addCode(c, 'x', 'aa', 'there', at)).toBeNull();
    c = addCode(c, 'mine', 'bb', 'home', at)!;
    expect(guess(c, 'mine', 'bb', 'home', at).guess).toEqual({ is: 'right' });
  });
  it('refuses even the right code once a day’s wrong guesses are used up', () => {
    const open = { a: { hash: 'aa', until: T + 1000, left: 5 } };
    const from = (by: string, n: number) => Array.from({ length: n }, () => ({ at: T, by }));
    expect(guess({ open, sent: [], wrong: from('home', 10) }, 'a', 'aa', 'home', T).guess).toEqual({ is: 'too_many' });
    expect(guess({ open, sent: [], wrong: from('there', 10) }, 'a', 'aa', 'home', T).guess).toEqual({ is: 'right' });
    expect(guess({ open, sent: [], wrong: from('there', 40) }, 'a', 'aa', 'home', T).guess).toEqual({ is: 'too_many' });
  });
  it('doesn’t hold earlier slips against someone who gets in', () => {
    let c = send(NO_CODES, 'a', 'aa', T);
    c = guess(c, 'a', 'zz', 'home', T).codes;
    expect(c.wrong).toHaveLength(1);
    expect(guess(c, 'a', 'aa', 'home', T).codes.wrong).toEqual([]);
  });
  it('is sent to one connection five times an hour and ten a day at most', () => {
    let c = NO_CODES;
    let sent = 0;
    for (let at = T; at < T + 24 * HOUR; at += 5 * 60_000) {
      const next = addCode(c, `t${at}`, 'aa', 'home', at);
      if (!next) continue;
      c = next;
      sent++;
      expect(c.sent.filter((s) => s.at > at - HOUR).length).toBeLessThanOrEqual(5);
    }
    expect(sent).toBe(10);
  });
  it('is forgotten a day later', () => {
    const c = guess(send(NO_CODES, 'a', 'aa', T), 'a', 'zz', 'home', T + 5000).codes;
    expect(codesUntil(c)).toBe(T + 5000 + 24 * HOUR);
    expect(codesUntil(NO_CODES)).toBe(0);
  });

  it('says what it is in the subject, and nothing about the person', () => {
    const m = codeEmail('012345');
    expect(m.subject).toBe('012345 is your Bible CLI code');
    for (const part of [m.text, m.html]) expect(part).toContain('012345');
    expect(m.html).not.toMatch(/<img|https?:\/\//);
  });
});

describe('an address', () => {
  it('is the same one however it’s typed', () => {
    expect(tidyEmail('  Ruth@Example.ORG ')).toBe('ruth@example.org');
    expect(tidyEmail('ruth+bible@mail.example.co.uk')).toBe('ruth+bible@mail.example.co.uk');
  });
  it('isn’t anything that could be more than an address', () => {
    for (const x of ['', 'ruth', 'ruth@', '@example.org', 'ruth@example', 'a@b@example.org', 'ruth@example.org\r\nBcc: x@example.org', '<ruth@example.org>', 'ruth@exa mple.org', 'r..uth@example.org', 'ruth,x@example.org', `${'a'.repeat(65)}@example.org`, 5, null]) {
      expect(tidyEmail(x), String(x)).toBeNull();
    }
  });
});

describe('what Apple and Google sign', () => {
  let keys: ReturnType<typeof createLocalJWKSet>;
  let theirs: CryptoKey;
  let others: CryptoKey;
  beforeAll(async () => {
    const pair = await generateKeyPair('RS256');
    theirs = pair.privateKey;
    others = (await generateKeyPair('RS256')).privateKey;
    keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' }] });
  });
  const want = () => ({ keys, issuer: ['https://appleid.apple.com'], audience: 'org.biblecli.app', nonce: 'n1' });
  const token = (o: { key?: CryptoKey; iss?: string; aud?: string; nonce?: string | null; exp?: string | number; sub?: string | null; email?: unknown; alg?: string } = {}) => {
    const t = new SignJWT({ ...(o.nonce === null ? {} : { nonce: o.nonce ?? 'n1' }), email: o.email ?? 'Ruth@example.org' }).setProtectedHeader({ alg: o.alg ?? 'RS256', kid: 'k1' }).setIssuedAt().setIssuer(o.iss ?? 'https://appleid.apple.com').setAudience(o.aud ?? 'org.biblecli.app').setExpirationTime(o.exp ?? '5m');
    if (o.sub !== null) t.setSubject(o.sub ?? 'person-1');
    return t.sign(o.key ?? theirs);
  };
  it('says who it is', async () => {
    expect(await checkToken(await token(), want())).toEqual({ sub: 'person-1', email: 'ruth@example.org' });
    expect((await checkToken(await token({ email: 5 }), want())).email).toBeNull();
  });
  it('is refused when it’s from someone else, for someone else, or for another try', async () => {
    const bad = {
      'signed by someone else': await token({ key: others }),
      'another issuer': await token({ iss: 'https://accounts.google.com' }),
      'made for another app': await token({ aud: 'org.other.app' }),
      'the nonce of another try': await token({ nonce: 'n2' }),
      'no nonce': await token({ nonce: null }),
      'nobody named': await token({ sub: null }),
      expired: await token({ exp: Math.floor(Date.now() / 1000) - 120 }),
      'not a token': 'abc',
      'unsigned': `${base64url(new TextEncoder().encode('{"alg":"none"}'))}.${base64url(new TextEncoder().encode(JSON.stringify({ sub: 'person-1', nonce: 'n1', iss: 'https://appleid.apple.com', aud: 'org.biblecli.app', iat: 1, exp: 9_999_999_999 })))}.`,
    };
    for (const [why, t] of Object.entries(bad)) await expect(checkToken(t, want()), why).rejects.toBeInstanceOf(NotProven);
  });

  const env = (o: Partial<Env> = {}) => ({ PUBLIC_ORIGIN: 'https://my.biblecli.org', GOOGLE_CLIENT_ID: 'g1', ...o }) as Env;
  it('are asked for an address and nothing more', () => {
    const g = new URL(askAt(env(), 'google', 's', 'n'));
    expect(g.origin + g.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(g.searchParams.get('scope')).toBe('openid email');
    const a = new URL(askAt(env(), 'apple', 's', 'n'));
    expect(a.origin + a.pathname).toBe('https://appleid.apple.com/auth/authorize');
    expect(a.searchParams.get('scope')).toBe('email');
    expect(a.searchParams.get('response_mode')).toBe('form_post');
    expect(a.search).toContain('response_type=code%20id_token');
  });
  it('can only be stood in for on this computer', () => {
    expect(standIn(env({ LOGIN_HOST: 'http://localhost:9' }))).toBeNull();
    expect(standIn(env({ LOGIN_HOST: 'http://localhost:9', PUBLIC_ORIGIN: 'https://localhost.example.org' }))).toBeNull();
    expect(standIn(env({ LOGIN_HOST: 'http://localhost:9', PUBLIC_ORIGIN: 'http://localhost:8787' }))).toBe('http://localhost:9');
  });
  it('are offered only once they’re set up', () => {
    expect(waysIn(env({ GOOGLE_CLIENT_ID: undefined }))).toEqual({ ways: [] });
    expect(waysIn(env({ EMAIL: { send: async () => null }, EMAIL_ON: '0' })).ways).toEqual([]);
    expect(waysIn(env({ GOOGLE_CLIENT_SECRET: 's', EMAIL: { send: async () => null }, EMAIL_ON: '1', APPLE_LOGIN_KEY: 'k', APPLE_LOGIN_KEY_ID: 'i', APPLE_TEAM_ID: 't', PASSKEY_SITE: 'biblecli.org' })).ways).toEqual(['apple', 'google', 'email', 'passkey']);
  });
});

describe('where a browser may be sent back to', () => {
  it('is the app, or a program on this computer', () => {
    for (const x of ['biblecli://signed-in', 'http://127.0.0.1:49152/signed-in']) expect(returnsTo(x)).toBe(x);
    for (const x of ['https://evil.example/signed-in', 'http://127.0.0.1:80/signed-in', 'http://127.0.0.1:49152@evil.example/signed-in', 'http://127.0.0.1:49152/signed-in?x=1', 'http://localhost:49152/signed-in', 'biblecli://signed-in/../x', 'biblecli://account', undefined, 5]) expect(returnsTo(x), String(x)).toBeNull();
  });
  it('is the web app too, at its own address and nowhere else', () => {
    const web = 'https://app.biblecli.org';
    expect(returnsTo(`${web}/signed-in`, web)).toBe(`${web}/signed-in`);
    expect(returnsTo(`${web}/signed-in`)).toBeNull();
    for (const x of [`${web}/signed-in?x=1`, `${web}/signed-in/`, `${web}/`, `${web}.evil.example/signed-in`, `${web}@evil.example/signed-in`, 'http://app.biblecli.org/signed-in', 'https://biblecli.org/signed-in', 'undefined/signed-in']) {
      expect(returnsTo(x, web), x).toBeNull();
      expect(returnsTo(x, ''), x).toBeNull();
      expect(returnsTo(x), x).toBeNull();
    }
  });
  it('checks the secret the way PKCE does', async () => {
    // RFC 7636, appendix B
    expect(await challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });
});

/** A phone that makes and uses passkeys, done by hand from the WebAuthn spec, so the library's checked against something that isn't itself. */
function phone(site = 'biblecli.org') {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const id = Buffer.from('a-passkey-id-of-32-bytes-exactly');
  const jwk = publicKey.export({ format: 'jwk' });
  // COSE: {1: 2, 3: -7, -1: 1, -2: x, -3: y}
  const cose = Buffer.concat([Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20]), Buffer.from(jwk.x!, 'base64url'), Buffer.from([0x22, 0x58, 0x20]), Buffer.from(jwk.y!, 'base64url')]);
  const said = (type: string, challenge: unknown, origin = `https://${site}`) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  const head = (flags: number, count: number) => {
    const n = Buffer.alloc(4);
    n.writeUInt32BE(count);
    return Buffer.concat([createHash('sha256').update(site).digest(), Buffer.from([flags]), n]);
  };
  return {
    id: id.toString('base64url'),
    make(options: Record<string, unknown>, flags = 0x45, origin?: string) {
      const auth = Buffer.concat([head(flags, 0), Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]);
      // {"fmt": "none", "attStmt": {}, "authData": bytes}
      const attestation = Buffer.concat([Buffer.from([0xa3, 0x63]), Buffer.from('fmt'), Buffer.from([0x64]), Buffer.from('none'), Buffer.from([0x67]), Buffer.from('attStmt'), Buffer.from([0xa0, 0x68]), Buffer.from('authData'), Buffer.from([0x58, auth.length]), auth]);
      return { id: id.toString('base64url'), rawId: id.toString('base64url'), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: said('webauthn.create', options.challenge, origin).toString('base64url'), attestationObject: attestation.toString('base64url') } };
    },
    use(options: Record<string, unknown>, o: { count?: number; flags?: number; key?: KeyObject; origin?: string } = {}) {
      const auth = head(o.flags ?? 0x05, o.count ?? 0);
      const client = said('webauthn.get', options.challenge, o.origin);
      const signature = sign('sha256', Buffer.concat([auth, createHash('sha256').update(client).digest()]), o.key ?? privateKey);
      return { id: id.toString('base64url'), rawId: id.toString('base64url'), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: client.toString('base64url'), authenticatorData: auth.toString('base64url'), signature: signature.toString('base64url') } };
    },
  };
}

describe('a passkey', () => {
  const env = { PASSKEY_SITE: 'biblecli.org' } as Env;
  const NONCE = 'q7Yk0mU1n3dXw2sVb8cTf5hJz6gLr9pAe4iOoN1uKxM';
  const who = { id: 'u'.repeat(43), name: 'ruth@example.org', have: [] };

  it('is made, and then opens the door', async () => {
    const p = phone();
    const making = await askToMakePasskey(env, NONCE, who);
    expect(making).toMatchObject({ rp: { id: 'biblecli.org' }, authenticatorSelection: { residentKey: 'required', userVerification: 'required' } });
    const kept = await checkNewPasskey(env, p.make(making), NONCE);
    expect(kept.id).toBe(p.id);
    const asked = await askForPasskey(env, 'another-nonce-for-another-try');
    expect(asked.rpId).toBe('biblecli.org');
    // it isn't told which passkeys there are: the phone knows, and we don't say
    expect(asked.allowCredentials ?? []).toEqual([]);
    expect(await checkPasskey(env, p.use(asked), 'another-nonce-for-another-try', kept)).toBe(0);
  });
  it('is refused without a face, from another site, by another key, or for another try', async () => {
    const p = phone();
    const kept = await checkNewPasskey(env, p.make(await askToMakePasskey(env, NONCE, who)), NONCE);
    const asked = await askForPasskey(env, NONCE);
    const no = (r: unknown, nonce = NONCE) => expect(checkPasskey(env, r, nonce, kept)).rejects.toBeInstanceOf(NotProven);
    await no(p.use(asked, { flags: 0x01 }));
    await no(p.use(asked, { origin: 'https://biblecli.example' }));
    await no(p.use(asked, { key: generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey }));
    await no(p.use(asked), 'the-nonce-of-some-other-try');
    await no({ nothing: 'here' });
    await expect(checkNewPasskey(env, p.make(await askToMakePasskey(env, NONCE, who), 0x41), NONCE)).rejects.toBeInstanceOf(NotProven);
    await expect(checkNewPasskey(env, phone('evil.example').make({ challenge: (await askForPasskey(env, NONCE)).challenge }), NONCE)).rejects.toBeInstanceOf(NotProven);
  });
  it('isn’t made twice on one phone', async () => {
    expect((await askToMakePasskey(env, NONCE, { ...who, have: ['abcdefghijklmnop'] })).excludeCredentials).toMatchObject([{ id: 'abcdefghijklmnop' }]);
  });
  it('is looked up only by something shaped like one', () => {
    expect(passkeyId({ id: 'abcdefghijklmnop' })).toBe('abcdefghijklmnop');
    for (const x of [null, {}, { id: 5 }, { id: 'short' }, { id: 'has spaces in the name' }]) expect(passkeyId(x)).toBeNull();
  });
});

describe('whose connection it is', () => {
  it('counts one home’s IPv6 addresses as one', () => {
    expect(network('203.0.113.9')).toBe('203.0.113.9');
    expect(network('2001:DB8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2');
    expect(network('2001:db8:1:2::1')).toBe('2001:db8:1:2');
    expect(network('2001:0db8:1::1')).toBe('2001:db8:1:0');
    expect(network('::1')).toBe('0:0:0:0');
    expect(network('local')).toBe('local');
  });
});
