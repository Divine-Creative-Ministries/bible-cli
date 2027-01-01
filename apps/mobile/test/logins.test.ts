/// <reference types="node" />
/** Logging in from the phone's side, against a small stand-in for the gateway that keeps to its contract. */
import { createHash, randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Change, KeyCopy, LoginAsk, LoginProof, LoginResult, RecoveryBox, StudyKeyPush, SyncPush, SyncRecord } from '@bible-cli/api-schema';
import { keyId } from '@bible-cli/study';

vi.stubGlobal('__DEV__', true);
const secure = new Map<string, string>();
/** iCloud Keychain, or Google's backup: it outlives the phone. */
const cloud = new Map<string, string>();
const phone = { cloudWorks: true, browser: null as null | ((url: string) => string | null) };

vi.mock('react-native', () => ({ Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } }));
vi.mock('expo-device', () => ({ modelName: 'iPhone 17' }));
vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 0,
  getItemAsync: async (k: string) => secure.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void secure.set(k, v),
  deleteItemAsync: async (k: string) => void secure.delete(k),
}));
vi.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => crypto.getRandomValues(new Uint8Array(n)),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { BASE64: 'base64' },
  digestStringAsync: async (_: string, s: string) => createHash('sha256').update(s).digest('base64'),
}));
vi.mock('expo-apple-authentication', () => ({ AppleAuthenticationScope: { EMAIL: 1 }, signInAsync: async ({ nonce }: { nonce: string }) => ({ identityToken: `apple:${nonce}`, authorizationCode: 'c' }) }));
vi.mock('expo-web-browser', () => ({
  openAuthSessionAsync: async (url: string) => {
    const back = phone.browser?.(url) ?? null;
    return back ? { type: 'success', url: back } : { type: 'cancel' };
  },
}));
vi.mock('../modules/key-backup', () => ({
  default: { keep: async (n: string, k: string) => (phone.cloudWorks ? (cloud.set(n, k), true) : false), find: async (n: string) => cloud.get(n) ?? null, forget: async (n: string) => void cloud.delete(n) },
}));
vi.mock('../modules/passkey', () => ({ default: null, CANCELED: 'a', HAVE_ONE: 'b' }));

interface Account {
  devices: Map<string, string>; // token → device id
  logins: Array<{ id: string; way: 'apple' | 'google' | 'email'; name: string }>;
  key: string | null;
  recovery: RecoveryBox | null;
  records: SyncRecord[];
  /** what an agent saved, for the phone to take */
  saves: Change[];
  /** saving was turned off */
  no: boolean;
  /** what the owner said to our keeping the key, the key once it's here, and the devices somebody logged in on */
  mayKeep: boolean | null;
  kept: string | null;
  byLogin: Set<string>;
}
/** Which gateway gave out each token, for telling an app that an earlier test left running. */
const given = new Map<string, Gateway>();
/** Just enough of the gateway: accounts, logins, one saved study each and its recovery box. */
class Gateway {
  accounts = new Set<Account>();
  person = 'ruth@example.org';
  down = false;
  /** it keeps the key, for whoever logs in. Off, it's one from before that */
  keepsKeys = false;
  tries = new Map<string, { ask: LoginAsk; name: string }>();
  /** a code on a phone's screen, and what another device does about it */
  asking: { public_key: string; device_id: string; answer?: { into: Account; seal?: (public_key: string) => string } } | null = null;
  make(): Account {
    const a: Account = { devices: new Map(), logins: [], key: null, recovery: null, records: [], saves: [], no: false, mayKeep: null, kept: null, byLogin: new Set() };
    this.accounts.add(a);
    return a;
  }
  letIn(a: Account, device: string): string {
    for (const [t, d] of a.devices) if (d === device) a.devices.delete(t);
    const token = `bcli_dev_${randomUUID()}`;
    a.devices.set(token, device);
    given.set(token, this);
    return token;
  }
  /** as apps/gateway/src/user-store.ts says it */
  keyCopy(a: Account, device: string): KeyCopy {
    if (a.mayKeep === false) return 'mine';
    if (a.kept && keyId(a.kept) === a.key) return a.byLogin.has(device) ? 'here' : 'login';
    return a.mayKeep ? 'send' : 'ask';
  }
  /** as the real one has it: by its first login, and without one by something no other account goes by */
  display = (a: Account) => a.logins[0]?.name ?? `Private account ·${[...this.accounts].indexOf(a) + 1}`;
  owner = (name: string) => [...this.accounts].find((a) => a.logins.some((l) => l.name === name));
  handle(method: string, path: string, body: unknown, token: string | null, query = new URLSearchParams()): [number, unknown] {
    const a = [...this.accounts].find((x) => token && x.devices.has(token));
    if (path === '/app/v1/account' && method === 'POST') {
      const made = this.make();
      return [200, { device_token: this.letIn(made, (body as { device_id: string }).device_id), user_display: this.display(made) }];
    }
    if (path === '/app/v1/login') return [200, { ways: ['apple', 'google', 'email', 'passkey'] }];
    if (path === '/app/v1/login/start') {
      const id = randomUUID();
      this.tries.set(id, { ask: body as LoginAsk, name: this.person });
      return [200, { try: id, expires_in: 600, nonce: 'n', url: `https://gateway/login/go?try=${id}`, ask: 'code' }];
    }
    if (path === '/app/v1/login/finish') return this.finish(body as LoginProof, token, a);
    if (path === '/app/v1/link/start') {
      this.asking = body as { public_key: string; device_id: string };
      return [201, { code: 'K7QF-2M9X', poll_token: 'p', verification_url: 'https://gateway/link', expires_in: 60, interval: 0 }];
    }
    if (path === '/app/v1/link/poll') {
      const { answer, public_key, device_id } = this.asking!;
      if (!answer) return [200, { status: 'pending' }];
      return [200, { status: 'approved', device_token: this.letIn(answer.into, device_id), device_id, user_display: this.display(answer.into), ...(answer.seal ? { sealed_key: answer.seal(public_key) } : {}) }];
    }
    if (!a) return [401, { error: 'unauthorized' }];
    switch (`${method} ${path}`) {
      case 'GET /app/v1/status':
        return [200, { user_display: this.display(a), device_id: a.devices.get(token!), sharing: true, last_received_at: null, owner: true, consent: false, consent_text: null, live: false, other_phones: a.devices.size - 1, sync: !!a.key, study_key: a.key, logins: a.logins.length, recovery_at: a.recovery?.made_at ?? null, keep_reports: false, ...(this.keepsKeys ? { key_copy: this.keyCopy(a, a.devices.get(token!)!) } : {}) }];
      case 'DELETE /app/v1/account':
        this.accounts.delete(a);
        return [200, { ok: true }];
      case 'POST /app/v1/unlink':
        a.devices.delete(token!);
        return [200, { ok: true }];
      case 'GET /app/v1/logins':
        return [200, { logins: a.logins.map((l) => ({ ...l, added_at: 1, used_at: 1 })) }];
      case 'POST /app/v1/sync': {
        const p = body as SyncPush;
        if (!a.key && (!p.start || (p.by_itself && a.no))) return [403, { error: 'sync_off', message: 'off' }];
        if (a.key && a.key !== p.key_id) return [403, { error: 'other_key', message: 'other key' }];
        a.key = p.key_id;
        a.no = false;
        const rev = a.records.length;
        a.records.push(...p.records);
        return [200, { epoch: 'e', rev: a.records.length, records: a.records.slice(p.after, rev), more: false, now: Date.now() }];
      }
      case 'GET /app/v1/feed':
        return [200, { activity: [], seq: 0, changes: a.saves, rev: a.saves.length, pending: 0, waiting: [], sync: 0 }];
      case 'GET /app/v1/agents':
        return [200, { agents: [] }];
      case 'DELETE /app/v1/sync':
        Object.assign(a, { key: null, recovery: null, records: [], kept: null, no: a.no || query.get('again') !== '1' });
        return [200, { ok: true }];
      case 'GET /app/v1/study-key': {
        const how = this.keyCopy(a, a.devices.get(token!)!);
        return how === 'here' ? [200, { key: a.kept }] : how === 'login' ? [403, { error: 'log_in' }] : [404, { error: 'not_found' }];
      }
      case 'PUT /app/v1/study-key': {
        const p = body as StudyKeyPush;
        if (keyId(p.key) !== a.key) return [403, { error: 'other_key' }];
        if (!a.logins.length) return [403, { error: 'no_login' }];
        if (p.by_itself && !a.mayKeep) return [403, { error: 'not_asked' }];
        Object.assign(a, { kept: p.key, mayKeep: true });
        return [200, { ok: true }];
      }
      case 'DELETE /app/v1/study-key':
        Object.assign(a, { kept: null, mayKeep: false });
        return [200, { ok: true }];
      case 'PUT /app/v1/recovery':
        a.recovery = { ...(body as RecoveryBox), made_at: 5 };
        return [200, { ok: true, made_at: 5 }];
      case 'GET /app/v1/recovery':
        return a.recovery ? [200, a.recovery] : [404, { error: 'not_found' }];
    }
    throw new Error(`${method} ${path}`);
  }
  finish(p: LoginProof, token: string | null, on: Account | undefined): [number, LoginResult | object] {
    if (token && !on) return [401, { error: 'unauthorized' }];
    const t = this.tries.get(p.try);
    if (!t) return [410, { error: 'expired', message: 'That took too long.' }];
    if (t.ask.way === 'email' && p.secret !== '123456' && !p.go) return [403, { error: 'wrong_code', message: 'That isn’t the code we sent.' }];
    if (t.ask.way === 'google') {
      const challenge = createHash('sha256').update(p.browser!.verifier).digest('base64url');
      if (challenge !== (t.ask as { browser: { challenge: string } }).browser.challenge || p.browser!.ticket !== `ticket-${p.try}`) return [403, { error: 'not_yours' }];
    }
    const theirs = this.owner(t.name);
    const login = { id: `login-${t.name}`, way: t.ask.way as 'email', name: t.name };
    if (on) {
      if (theirs && theirs !== on) return [200, { status: 'elsewhere', name: t.name }];
      if (p.keep_key && !on.logins.length) on.mayKeep ??= true;
      if (!theirs) on.logins.push(login);
      on.byLogin.add(on.devices.get(token!)!);
      return [200, { status: 'added', login: { ...login, added_at: 1, used_at: 1 } }];
    }
    if (!theirs && p.go !== 'make') return [200, { status: 'unknown', name: t.name }];
    const into = theirs ?? this.make();
    if (!theirs) {
      into.logins.push(login);
      if (p.keep_key) into.mayKeep = true;
    }
    into.byLogin.add(p.device!.device_id);
    this.tries.delete(p.try);
    return [200, { status: 'in', made: !theirs, device_token: this.letIn(into, p.device!.device_id), device_id: p.device!.device_id, user_display: t.name }];
  }
}
let gateway: Gateway;
/** Answers that take their time, by route. `sent`: the gateway has already made up its mind, and only the answer is on its way. */
let slow: Map<string, { sent: boolean; until: Promise<void> }>;
function hold(route: string, { sent = true } = {}): () => void {
  let go!: () => void;
  slow.set(route, { sent, until: new Promise((ok) => (go = ok)) });
  return go;
}

/** The app as it is the moment it's opened, with whatever the keychain already holds. */
async function openApp({ fresh = false } = {}) {
  if (fresh) secure.clear();
  vi.resetModules();
  const [link, devices, logins, { saySaving, settings, updateSettings }, user] = await Promise.all([import('@/sync/gateway'), import('@/sync/devices'), import('@/sync/logins'), import('@/data/settings'), import('@/data/user')]);
  devices.startSync();
  await link.initLink();
  return { ...link, ...devices, ...logins, saySaving, settings, updateSettings, user };
}
type App = Awaited<ReturnType<typeof openApp>>;
const until = (what: () => unknown) => vi.waitFor(() => expect(what()).toBeTruthy(), { timeout: 4000, interval: 10 });
const write = (app: App, body_md: string) => app.user.saveNote({ body_md, type: 'observation', anchors: [], agent_visible: true });
const agentNote = (body_md: string): Change => {
  const id = randomUUID();
  return { rev: 1, type: 'note', id, gone: false, note: { id, source: { kind: 'agent', agent_id: 'agt_1', display_name: 'Claude' }, created_at: 1, title: null, body_md, type: 'observation', anchors: [{ start: 43_015_004, end: 43_015_005 }] } };
};
const notes = async (app: App) => (await app.user.listNotes()).map((n) => n.body_md).sort();
/** Someone who has the app, a note in it, and their study saved. */
async function someone(body = 'In the beginning'): Promise<App> {
  const app = await openApp({ fresh: true });
  app.updateSettings({ onboarded: true, keepCopy: true });
  await write(app, body);
  await app.keepStudy();
  expect(app.studySync.get().on).toBe(true);
  return app;
}
async function byEmail(app: App) {
  return app.withCode(await app.emailCode(gateway.person), '123456');
}

beforeEach(() => {
  gateway = new Gateway();
  slow = new Map();
  cloud.clear();
  secure.clear();
  Object.assign(phone, { cloudWorks: true, browser: null });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (gateway.down) throw new TypeError('Network request failed');
    const headers = new Headers(init.headers);
    // one from an earlier test would be told it's signed out, and clear the keychain this test is using
    if ((given.get(headers.get('authorization')?.slice(7) ?? '') ?? gateway) !== gateway) throw new TypeError('Network request failed');
    const method = init.method ?? 'GET';
    const { pathname, searchParams } = new URL(url);
    const ask = () => gateway.handle(method, pathname, init.body ? JSON.parse(String(init.body)) : undefined, headers.get('authorization')?.slice(7) ?? null, searchParams);
    const wait = slow.get(`${method} ${pathname}`);
    slow.delete(`${method} ${pathname}`);
    if (wait && !wait.sent) await wait.until;
    const [status, body] = ask();
    if (wait?.sent) await wait.until;
    return Response.json(body, { status });
  });
});

describe('adding a login to the account this phone made', () => {
  it('keeps the account, and puts the key where the next phone can find it', async () => {
    const app = await someone();
    expect(cloud.size).toBe(0); // no use to anyone yet
    expect(await byEmail(app)).toMatchObject({ is: 'added' });
    await until(() => cloud.size === 1);
    expect(app.keyBackup.get()).toBe('away');
    expect(gateway.accounts.size).toBe(1);
  });

  it('says so when a code is wrong, and lets it be typed again', async () => {
    const app = await someone();
    const s = await app.emailCode(gateway.person);
    await expect(app.withCode(s, '999999')).rejects.toThrow('That isn’t the code');
    expect(await app.withCode(s, '123456')).toMatchObject({ is: 'added' });
  });

  it('leaves the key on the phone for someone who turned that off', async () => {
    const app = await someone();
    app.updateSettings({ backUpKey: false });
    await byEmail(app);
    await app.refreshStatus();
    await new Promise((r) => setTimeout(r, 30));
    expect(cloud.size).toBe(0);
  });
});

describe('a new phone', () => {
  it('opens the study by itself when the key is in the backup', async () => {
    const first = await someone('Abide in me');
    await byEmail(first);
    await until(() => cloud.size === 1);

    const next = await openApp({ fresh: true });
    expect(await byEmail(next)).toEqual({ is: 'in', made: false });
    expect(next.isLocked()).toBe(false);
    await next.syncStudy();
    await until(() => next.studySync.get().at);
    expect(await notes(next)).toEqual(['Abide in me']);
  });

  it('stays locked without the key, makes no key of its own, and opens with the recovery code', async () => {
    phone.cloudWorks = false;
    const first = await someone('Abide in me');
    await byEmail(first);
    const { code, keep } = await first.makeRecoveryCode();
    await keep();
    const locked = [...gateway.accounts][0]!.key;

    const next = await openApp({ fresh: true });
    next.updateSettings({ onboarded: true });
    await byEmail(next);
    expect(next.isLocked()).toBe(true);
    await write(next, 'Written while it was locked');
    await next.keepStudy();
    expect(next.studySync.get().on).toBe(false);
    expect(next.settings.get().keepCopy).toBe(true); // still wanted, for when it opens
    expect([...gateway.accounts][0]!.key).toBe(locked);

    expect(await next.openWithRecovery('AAAAA-AAAAA-AAAAA-AAAAA')).toBe(false);
    expect(await next.openWithRecovery(code.toLowerCase())).toBe(true);
    expect(next.isLocked()).toBe(false);
    await next.syncStudy();
    await until(async () => (await notes(next)).length === 2);
    expect(await notes(next)).toEqual(['Abide in me', 'Written while it was locked']);
  });

  it('starts again only when told to, with what’s on this phone', async () => {
    phone.cloudWorks = false;
    await byEmail(await someone('Lost with the old phone'));
    const next = await openApp({ fresh: true });
    next.updateSettings({ onboarded: true });
    await write(next, 'Mine now');
    await byEmail(next);
    const before = [...gateway.accounts][0]!.key;
    await next.startAgain();
    expect(next.isLocked()).toBe(false);
    expect([...gateway.accounts][0]!.key).not.toBe(before);
    expect([...gateway.accounts][0]!.records).toHaveLength(1);
  });

  it('asks before making an account for a login nobody has used', async () => {
    const next = await openApp({ fresh: true });
    const o = await byEmail(next);
    expect(o).toMatchObject({ is: 'unknown', name: 'ruth@example.org' });
    expect(gateway.accounts.size).toBe(0);
    expect(next.isLinked()).toBe(false);
    if (!('yes' in o)) throw new Error();
    expect(await o.yes()).toEqual({ is: 'in', made: true });
    expect(next.isLinked()).toBe(true);
  });
});

describe('logging in is all it takes', () => {
  beforeEach(() => {
    gateway.keepsKeys = true;
    phone.cloudWorks = false; // so nothing else can bring the key
  });
  /** someone who logged in on their first phone, whose study is up there with its key */
  async function saved(body = 'Abide in me') {
    const first = await someone(body);
    await byEmail(first);
    const account = gateway.owner('ruth@example.org')!;
    await until(() => account.kept);
    return { first, account, key: secure.get('bible-cli.study-key')! };
  }

  it('sends the key with the first login, and the next phone opens the study by itself', async () => {
    const { first, account, key } = await saved();
    expect(account.kept).toBe(key);
    await until(() => (first.linkState.get() as { keyCopy: KeyCopy }).keyCopy === 'login');

    const next = await openApp({ fresh: true });
    expect(await byEmail(next)).toEqual({ is: 'in', made: false });
    expect(next.isLocked()).toBe(false);
    await until(() => next.studySync.get().at);
    expect(await notes(next)).toEqual(['Abide in me']);
  });
  it('puts the key nowhere else', async () => {
    phone.cloudWorks = true;
    const { first } = await saved();
    await first.refreshStatus();
    await new Promise((r) => setTimeout(r, 30));
    expect(cloud.size).toBe(0);
    // until logging in is no longer enough
    await first.openByLogin(false);
    await until(() => cloud.size === 1);
  });
  it('sends the key of a study that starts after logging in', async () => {
    const app = await openApp({ fresh: true });
    const o = await byEmail(app);
    if (o.is !== 'unknown') throw new Error(o.is);
    await write(app, 'In the beginning');
    expect(await o.yes()).toEqual({ is: 'in', made: true });
    const account = gateway.owner('ruth@example.org')!;
    await until(() => account.kept);
    expect(keyId(account.kept!)).toBe(account.key);
  });
  it('sends the new key after starting again', async () => {
    const { first, account, key } = await saved();
    expect(await first.startAgain()).toBe(true);
    await until(() => account.kept);
    expect(account.kept).not.toBe(key);
    expect(keyId(account.kept!)).toBe(account.key);
  });
  it('sends nothing for someone whose login came before this, until they say so', async () => {
    const { first, account, key } = await saved();
    Object.assign(account, { kept: null, mayKeep: null });
    await first.refreshStatus();
    await byEmail(first); // nor does logging in again
    await new Promise((r) => setTimeout(r, 30));
    expect(account.kept).toBeNull();
    expect(first.linkState.get()).toMatchObject({ keyCopy: 'ask' });

    await first.openByLogin(true);
    expect(account.kept).toBe(key);
    expect(first.linkState.get()).toMatchObject({ keyCopy: 'here' });
  });
  it('isn’t, for someone who’d rather keep the key', async () => {
    const { first, account } = await saved();
    await first.openByLogin(false);
    expect(account).toMatchObject({ kept: null, mayKeep: false });
    await first.refreshStatus();
    await first.syncStudy();
    await new Promise((r) => setTimeout(r, 30));
    expect(account.kept).toBeNull();

    const next = await openApp({ fresh: true });
    await byEmail(next);
    expect(next.isLocked()).toBe(true);
    await expect(next.openByLogin(true)).rejects.toMatchObject({ code: 'sync_off' });
  });
  it('isn’t open on a phone that was let in without the study, until somebody logs in there', async () => {
    const { account } = await saved();
    const next = await openApp({ fresh: true });
    next.updateSettings({ onboarded: true });
    void next.startLink();
    await until(() => next.linkState.get().status === 'linking');
    gateway.asking!.answer = { into: account };
    await until(() => next.isLocked());
    await next.refreshStatus();
    await new Promise((r) => setTimeout(r, 30));
    expect(next.isLocked()).toBe(true);
    expect(next.linkState.get()).toMatchObject({ keyCopy: 'login' });

    expect(await byEmail(next)).toMatchObject({ is: 'added', opened: true });
    expect(next.isLocked()).toBe(false);
    expect(account.logins).toHaveLength(1);
  });
  it('takes no key but this study’s, and none for the account it has moved on from', async () => {
    const { account, key } = await saved();
    const next = await openApp({ fresh: true });
    const handle = gateway.handle.bind(gateway);
    gateway.handle = (m, p, ...rest) => (m === 'GET' && p === '/app/v1/study-key' ? [200, { key: next.user.newKey() }] : handle(m, p, ...rest));
    await byEmail(next);
    expect(next.isLocked()).toBe(true);
    expect(secure.has('bible-cli.study-key')).toBe(false);

    gateway.handle = handle;
    const answer = hold('GET /app/v1/study-key');
    const late = next.openStudy();
    await until(() => slow.size === 0);
    const theirs = gateway.make();
    Object.assign(theirs, { key: 'another-key', logins: [{ id: 'l', way: 'email', name: 'boaz@example.org' }] });
    await next.comeIn({ status: 'in', made: false, device_token: gateway.letIn(theirs, 'dev_x'), device_id: 'dev_x', user_display: 'boaz@example.org' }, 'leave');
    answer();
    expect(await late).toBe(false);
    expect(secure.get('bible-cli.study-key')).toBeUndefined();
    expect(account.kept).toBe(key);
  });
  it('is tried again when the key couldn’t come', async () => {
    await saved();
    const next = await openApp({ fresh: true });
    const handle = gateway.handle.bind(gateway);
    gateway.handle = (m, p, ...rest) => (p === '/app/v1/study-key' ? [503, { error: 'down', message: 'Down' }] : handle(m, p, ...rest));
    expect(await byEmail(next)).toEqual({ is: 'in', made: false });
    expect(next.isLocked()).toBe(true);
    gateway.handle = handle;
    await next.refreshStatus();
    await until(() => !next.isLocked());
  });
});

describe('a login that opens another account', () => {
  it('changes nothing until you say so, then takes this phone’s study along and erases the account nobody else can open', async () => {
    await byEmail(await someone('On the old phone'));
    await until(() => cloud.size === 1);

    const app = await someone('On this phone');
    expect(gateway.accounts.size).toBe(2);
    const o = await byEmail(app);
    expect(o).toMatchObject({ is: 'elsewhere', name: 'ruth@example.org' });
    expect(gateway.accounts.size).toBe(2);
    if (!('yes' in o)) throw new Error();
    expect(await o.yes()).toEqual({ is: 'in', made: false });
    await until(() => gateway.accounts.size === 1);
    await app.syncStudy();
    await until(async () => (await notes(app)).length === 2);
    expect(await notes(app)).toEqual(['On the old phone', 'On this phone']);
    expect(gateway.owner('ruth@example.org')!.records).toHaveLength(2);
  });

  it('brings down what’s only up there before it erases the account, and erases nothing when that can’t come', async () => {
    await byEmail(await someone('Ruth’s'));
    await until(() => cloud.size === 1);
    await someone('Only in the account');
    const mine = [...gateway.accounts].find((a) => !a.logins.length)!;
    const handle = gateway.handle.bind(gateway);
    const without = (path: string) => (gateway.handle = (m, p, ...rest) => (p === path ? [503, { error: 'down', message: 'Down' }] : handle(m, p, ...rest)));

    // removed and put back: the keychain kept its login, and nothing has come down yet
    without('/app/v1/sync');
    const app = await openApp();
    app.updateSettings({ onboarded: true });
    expect(await notes(app)).toEqual([]);
    const o = await byEmail(app);
    if (!('yes' in o)) throw new Error();
    await expect(o.yes()).rejects.toThrow();
    expect(gateway.accounts).toContain(mine);
    // nor what an agent saved
    mine.saves.push(agentNote('Kept by an agent'));
    without('/app/v1/feed');
    await expect(o.yes()).rejects.toThrow();
    expect(gateway.accounts).toContain(mine);

    gateway.handle = handle;
    expect(await o.yes()).toEqual({ is: 'in', made: false });
    await until(() => !gateway.accounts.has(mine));
    await app.syncStudy();
    await until(async () => (await notes(app)).length === 3);
    expect(await notes(app)).toEqual(['Kept by an agent', 'Only in the account', 'Ruth’s']);
  });

  it('doesn’t erase a study that’s locked here: a recovery code may still open it', async () => {
    phone.cloudWorks = false;
    const first = await someone('Still up there');
    await byEmail(first);
    const { code, keep } = await first.makeRecoveryCode();
    await keep();
    const locked = gateway.owner('ruth@example.org')!;
    const app = await openApp({ fresh: true });
    app.updateSettings({ onboarded: true });
    await byEmail(app);
    expect(app.isLocked()).toBe(true);
    // this phone becomes the only way in
    locked.logins = [];
    for (const [t, d] of locked.devices) if (d !== [...locked.devices.values()].at(-1)) locked.devices.delete(t);
    gateway.person = 'naomi@example.org';
    const hers = gateway.make();
    hers.logins.push({ id: 'login-naomi', way: 'email', name: gateway.person });

    const o = await byEmail(app);
    if (!('yes' in o)) throw new Error();
    await expect(o.yes()).rejects.toThrow('still locked');
    expect(gateway.accounts).toContain(locked);
    expect(app.isLinked()).toBe(true);

    expect(await app.openWithRecovery(code)).toBe(true);
    expect(await o.yes()).toEqual({ is: 'in', made: false });
    await until(() => !gateway.accounts.has(locked));
    expect(await notes(app)).toEqual(['Still up there']);
  });

  it('only leaves an account that has a login of its own', async () => {
    await byEmail(await someone('Ruth’s'));
    gateway.person = 'naomi@example.org';
    const app = await someone('Naomi’s');
    await byEmail(app);
    gateway.person = 'ruth@example.org';
    const o = await byEmail(app);
    if (!('yes' in o)) throw new Error();
    await o.yes();
    await until(() => gateway.owner('naomi@example.org')!.devices.size === 0);
    expect(gateway.accounts.size).toBe(2);
    // and the key to it is still in the backup, for coming back
    expect(cloud.has(gateway.owner('naomi@example.org')!.key!)).toBe(true);
  });

  it('erases the old account later when it can’t be reached now', async () => {
    await byEmail(await someone('Old phone'));
    const app = await someone('This phone');
    const o = await byEmail(app);
    if (!('yes' in o)) throw new Error();
    const handle = gateway.handle.bind(gateway);
    gateway.handle = (m, p, ...rest) => (m === 'DELETE' && p === '/app/v1/account' ? [503, { error: 'down' }] : handle(m, p, ...rest));
    await o.yes();
    expect(gateway.accounts.size).toBe(2);
    gateway.handle = handle;
    await openApp();
    await until(() => gateway.accounts.size === 1);
    expect(gateway.owner('ruth@example.org')).toBeTruthy();
    expect([...secure.keys()].some((k) => k.includes('leaving'))).toBe(false);
  });
});

describe('whose study is on this phone when somebody else logs in', () => {
  /** Ruth is logged in here, with a note, and somebody called Naomi has an account of their own. */
  async function ruths() {
    const app = await someone('Ruth’s own');
    await byEmail(app);
    await until(() => cloud.size === 1);
    app.updateSettings({ consent: { granted: true, at: 1, textVersion: 'v5' }, heard: { book: 8, chapter: 1, time: 4 } });
    const naomi = gateway.make();
    naomi.logins.push({ id: 'login-naomi', way: 'email', name: 'naomi@example.org' });
    return { app, ruth: gateway.owner('ruth@example.org')!, naomi };
  }
  it('is put away after logging out, and none of it goes to the other account', async () => {
    const { app, ruth, naomi } = await ruths();
    await app.logOut();
    expect(await notes(app)).toEqual(['Ruth’s own']);
    gateway.person = 'naomi@example.org';
    expect(await byEmail(app)).toEqual({ is: 'in', made: false });
    expect(await notes(app)).toEqual([]);
    await app.keepStudy();
    await write(app, 'Naomi’s own');
    await app.syncStudy();
    await until(() => naomi.records.length === 1);
    expect(ruth.records).toHaveLength(1);
    // what one of them agreed to says nothing about the other, nor does where they stopped listening
    expect(app.settings.get()).toMatchObject({ consent: null, heard: null });
    expect(await app.user.putAwayHere()).toMatchObject([{ name: 'ruth@example.org', notes: 1 }]);

    await app.logOut();
    gateway.person = 'ruth@example.org';
    await byEmail(app);
    await until(async () => (await notes(app)).length === 1);
    expect(await notes(app)).toEqual(['Ruth’s own']);
    await app.syncStudy();
    expect(ruth.records).toHaveLength(1);
    expect(naomi.records).toHaveLength(1);
  });
  it('is put away when this phone goes straight to another account, by a login or from another device', async () => {
    const { app, naomi } = await ruths();
    gateway.person = 'naomi@example.org';
    const o = await byEmail(app);
    if (!('yes' in o)) throw new Error();
    await o.yes();
    expect(await notes(app)).toEqual([]);

    await app.logOut();
    gateway.person = 'ruth@example.org';
    await byEmail(app);
    await until(async () => (await notes(app)).length === 1);
    await app.unlink();
    void app.startLink();
    await until(() => app.linkState.get().status === 'linking');
    gateway.asking!.answer = { into: naomi };
    await until(() => app.isLinked());
    expect(await notes(app)).toEqual([]);
  });
  it('is put away when another device signed this phone out, and for one that logged out before this was written down', async () => {
    const { app, ruth } = await ruths();
    ruth.devices.clear();
    await app.refreshStatus().catch(() => undefined);
    expect(app.isLinked()).toBe(false);
    gateway.person = 'naomi@example.org';
    await byEmail(app);
    expect(await notes(app)).toEqual([]);

    await app.logOut();
    gateway.person = 'ruth@example.org';
    await byEmail(app);
    await until(async () => (await notes(app)).length === 1);
    await app.logOut();
    await app.user.kvSet('studyOf', null);
    gateway.person = 'naomi@example.org';
    await byEmail(app);
    expect(await notes(app)).toEqual([]);
  });
  it('is put away when an account is made here for somebody else, before anything goes up or an agent may read it', async () => {
    const { app, ruth } = await ruths();
    for (const first of [() => app.setKeepCopy(true), () => app.giveConsent()]) {
      await app.logOut();
      // only because it's the default, nothing is made or put away
      app.updateSettings({ keepCopy: true });
      await app.keepStudy();
      expect([app.isLinked(), await notes(app)]).toEqual([false, ['Ruth’s own']]);
      // sharing one thing by link, or looking up a code, leaves what's here where it is, and takes no yes of Ruth's along
      const had = gateway.accounts.size;
      await app.ensureAccount();
      expect(gateway.accounts.size).toBe(had + 1);
      const made = [...gateway.accounts].at(-1)!;
      expect([await notes(app), app.settings.get().consent, await app.user.kvGet('consentGrantPending')]).toEqual([['Ruth’s own'], null, false]);
      await first();
      expect(await notes(app)).toEqual([]);
      expect((await app.user.putAwayHere()).map((x) => x.name)).toContain('ruth@example.org');
      await app.syncStudy();
      expect([made.records.length, ruth.records.length]).toEqual([0, 1]);
      // and she has it back when she logs in
      gateway.person = 'ruth@example.org';
      const o = await byEmail(app);
      if ('yes' in o) await o.yes();
      await until(async () => (await notes(app)).length === 1);
      expect(await notes(app)).toEqual(['Ruth’s own']);
      app.updateSettings({ consent: { granted: true, at: 1, textVersion: 'v5' } });
    }
  });
  it('keeps what’s written while the study is locked, when the key comes from another device', async () => {
    phone.cloudWorks = false;
    const first = await someone('Abide in me');
    await byEmail(first);
    const key = secure.get('bible-cli.study-key')!;
    const account = gateway.owner('ruth@example.org')!;
    const next = await openApp({ fresh: true });
    next.updateSettings({ onboarded: true });
    await byEmail(next);
    await write(next, 'Written while it was locked');
    const asking = next.askForKey();
    await asking.code;
    gateway.asking!.answer = { into: account, seal: (pub) => first.user.handOver(key, pub) };
    expect(await asking.answer).toEqual({ is: 'in', study: true });
    await until(async () => (await notes(next)).length === 2);
    expect(await next.user.putAwayHere()).toEqual([]);
  });
});

describe('an answer that comes after this phone has moved to another account', () => {
  /** On an account with a login of its own, and saying yes to Ruth's, which has a study in it. */
  async function movingOver() {
    await byEmail(await someone('Ruth’s'));
    await until(() => cloud.size === 1);
    gateway.person = 'naomi@example.org';
    const app = await someone('Naomi’s');
    await byEmail(app);
    await until(() => cloud.size === 2);
    gateway.person = 'ruth@example.org';
    const o = await byEmail(app);
    if (!('yes' in o)) throw new Error();
    return { app, go: o.yes, ruth: gateway.owner('ruth@example.org')!, naomi: gateway.owner('naomi@example.org')! };
  }
  const here = (app: App) => {
    const l = app.linkState.get();
    return l.status === 'linked' ? l.userDisplay : l.status;
  };

  it('doesn’t sign it out of the new one', async () => {
    const { app, go, ruth, naomi } = await movingOver();
    const release = hold('GET /app/v1/agents', { sent: false });
    const late = app.api('GET', '/app/v1/agents');
    late.catch(() => undefined);
    await go();
    await until(() => naomi.devices.size === 0);
    release();
    await expect(late).rejects.toMatchObject({ status: 401 });
    expect(app.isLinked()).toBe(true);
    expect(ruth.devices.size).toBe(2);
    expect(here(app)).not.toBe('unlinked');
  });
  it('isn’t taken for how things stand on the new one', async () => {
    const { app, go, ruth } = await movingOver();
    const release = hold('GET /app/v1/status');
    const late = app.refreshStatus();
    await until(() => !slow.size);
    await go();
    release();
    await late;
    expect(app.linkState.get()).toMatchObject({ studyKey: ruth.key });
    expect(app.isLocked()).toBe(false);
  });
  it('doesn’t turn saving off there, or put what was going to the old one in it', async () => {
    const { app, go, ruth, naomi } = await movingOver();
    await write(app, 'Written just before');
    // turned off from another device, and word of that is still on its way
    Object.assign(naomi, { key: null, records: [] });
    const release = hold('POST /app/v1/sync');
    const late = app.syncStudy();
    await until(() => !slow.size);
    const moving = go();
    await until(() => ruth.devices.size === 2);
    release();
    await Promise.all([late, moving]);
    expect(app.settings.get()).toMatchObject({ keepCopy: true, savingOff: false });
    await app.syncStudy();
    await until(async () => (await notes(app)).length === 3 && ruth.records.length === 3);
    expect(naomi.records).toEqual([]);
  });
});

describe('someone who turned saving off', () => {
  it('logs in without it starting again, and can turn it on', async () => {
    const app = await someone();
    await app.setKeepCopy(false);
    await app.deleteAccount();
    const o = await byEmail(app);
    if (!('yes' in o)) throw new Error();
    expect(await o.yes()).toMatchObject({ is: 'in', made: true });
    await app.keepStudy();
    const now = gateway.owner('ruth@example.org')!;
    expect(now.key).toBeNull();
    expect(app.settings.get().keepCopy).toBe(false);
    await app.setKeepCopy(true);
    expect(now.records).toHaveLength(1);
    expect(app.settings.get().savingOff).toBe(false);
  });
  it('isn’t overruled by the next phone that logs in', async () => {
    const first = await someone();
    await byEmail(first);
    await first.setKeepCopy(false);
    const next = await openApp({ fresh: true });
    next.updateSettings({ onboarded: true });
    await write(next, 'On the new phone');
    expect(await byEmail(next)).toEqual({ is: 'in', made: false });
    await until(() => next.settings.get().keepCopy === false);
    expect(gateway.owner('ruth@example.org')!).toMatchObject({ key: null, records: [] });
    expect(next.studySync.get().on).toBe(false);
    // asked for, it starts
    await next.setKeepCopy(true);
    expect(gateway.owner('ruth@example.org')!.records).toHaveLength(1);
  });
  it('still gets the study they come back for', async () => {
    await byEmail(await someone('Up there'));
    await until(() => cloud.size === 1);
    const next = await openApp({ fresh: true });
    next.saySaving(false);
    next.updateSettings({ onboarded: true });
    await byEmail(next);
    await until(async () => (await notes(next)).length === 1);
    expect(next.settings.get()).toMatchObject({ keepCopy: true, savingOff: false });
  });
  it('doesn’t have this phone’s study sent because another phone saves', async () => {
    const quiet = await openApp({ fresh: true });
    quiet.saySaving(false);
    quiet.updateSettings({ onboarded: true });
    await write(quiet, 'Only here');
    const o = await byEmail(quiet);
    if (!('yes' in o)) throw new Error();
    await o.yes();
    const kept = new Map(secure);
    const other = await openApp({ fresh: true });
    other.updateSettings({ onboarded: true });
    await write(other, 'Saved');
    await byEmail(other);
    await until(() => cloud.size === 1);

    secure.clear();
    for (const [k, v] of kept) secure.set(k, v);
    await quiet.refreshStatus();
    await new Promise((r) => setTimeout(r, 30));
    expect(quiet.studySync.get().on).toBe(false);
    expect(gateway.owner('ruth@example.org')!.records).toHaveLength(1);
  });
});

describe('a locked study', () => {
  async function lockedOut() {
    phone.cloudWorks = false;
    const first = await someone('Still up there');
    await byEmail(first);
    const key = secure.get('bible-cli.study-key')!;
    const app = await openApp({ fresh: true });
    app.updateSettings({ onboarded: true });
    await write(app, 'Mine now');
    await byEmail(app);
    expect(app.isLocked()).toBe(true);
    return { app, key, account: gateway.owner('ruth@example.org')! };
  }
  it('is open once another device hands the key over, and it’s known to be by the time anyone is told', async () => {
    const { app, key, account } = await lockedOut();
    const asked = app.openFromDevice();
    expect(await asked.code).toBe('K7QF-2M9X');
    gateway.asking!.answer = { into: account, seal: (pub) => app.user.handOver(key, pub) };
    expect(await asked.answer).toEqual({ is: 'in', study: true });
    expect(app.linkState.get()).toMatchObject({ status: 'linked', studyKey: account.key });
    expect(app.isLocked()).toBe(false);
  });
  it('isn’t taken for signed out when being let in ends the token it had', async () => {
    const { app, key, account } = await lockedOut();
    const asked = app.openFromDevice();
    await asked.code;
    // the old token has stopped, and the new one is slow to arrive
    const release = hold('POST /app/v1/link/poll');
    gateway.asking!.answer = { into: account, seal: (pub) => app.user.handOver(key, pub) };
    await until(() => !slow.size);
    await expect(app.refreshStatus()).rejects.toMatchObject({ status: 401 });
    expect(app.isLinked()).toBe(true);
    expect(app.linkState.get().status).toBe('linked');
    release();
    expect(await asked.answer).toEqual({ is: 'in', study: true });
    expect(app.isLocked()).toBe(false);
  });
  it('is still locked when it was let in without the key, or with another one', async () => {
    const { app, account } = await lockedOut();
    const asked = app.openFromDevice();
    await asked.code;
    gateway.asking!.answer = { into: account };
    expect(await asked.answer).toEqual({ is: 'in', study: false });
    expect(app.isLocked()).toBe(true);
    const again = app.openFromDevice();
    await again.code;
    gateway.asking!.answer = { into: account, seal: (pub) => app.user.handOver(app.user.newKey(), pub) };
    await again.answer;
    expect(app.isLocked()).toBe(true);
  });
  it('is only said to be saved again once it is, and is tried again', async () => {
    const { app, account } = await lockedOut();
    const handle = gateway.handle.bind(gateway);
    gateway.handle = (m, p, ...rest) => (m === 'DELETE' ? [503, { error: 'down', message: 'Down' }] : handle(m, p, ...rest));
    await expect(app.startAgain()).rejects.toThrow('Down');
    expect(account.records).toHaveLength(1);
    expect(app.isLocked()).toBe(true);

    gateway.handle = (m, p, ...rest) => (m === 'POST' && p === '/app/v1/sync' ? [503, { error: 'down', message: 'Down' }] : handle(m, p, ...rest));
    expect(await app.startAgain()).toBe(false);
    expect(account.key).toBeNull();
    gateway.handle = handle;
    await app.keepStudy();
    expect(account.records).toHaveLength(1);
    expect(app.studySync.get().on).toBe(true);
  });
});

describe('a passkey', () => {
  it('is known about as soon as someone is in, so nobody is asked to make a second one', async () => {
    await byEmail(await someone());
    gateway.owner('ruth@example.org')!.logins.push({ id: 'pk', way: 'passkey' as 'email', name: 'iPhone' });
    const next = await openApp({ fresh: true });
    await byEmail(next);
    expect(next.logins.get()?.map((l) => l.way)).toEqual(['email', 'passkey']);
  });
});

describe('an app that was removed and put back', () => {
  it('is still on its account, and goes on from there', async () => {
    await byEmail(await someone('Still here'));
    const app = await openApp();
    expect(app.neverLeft(app.linkState.get())).toBe(true);
    expect(await app.goOn()).toEqual({ is: 'in', made: false, still: true });
    await until(async () => (await notes(app)).length === 1);
    expect(app.settings.get().onboarded).toBe(true);
    expect(gateway.accounts.size).toBe(1);
  });
  it('isn’t taken for someone coming back when nobody else could open the account', async () => {
    await someone();
    const app = await openApp();
    expect(app.neverLeft(app.linkState.get())).toBe(false);
  });
});

describe('Google, in the browser', () => {
  it('comes back with a ticket only this app can use', async () => {
    const app = await someone();
    phone.browser = (url) => `biblecli://signed-in?try=${new URL(url).searchParams.get('try')}&ticket=ticket-${new URL(url).searchParams.get('try')}`;
    expect(await app.withGoogle()).toMatchObject({ is: 'added' });
  });
  it('is quiet when you turn back, and says so when it failed', async () => {
    const app = await someone();
    expect(await app.withGoogle()).toBeNull(); // the page was closed
    phone.browser = (url) => `biblecli://signed-in?try=${new URL(url).searchParams.get('try')}&cancelled=1`;
    expect(await app.withGoogle()).toBeNull();
    phone.browser = (url) => `biblecli://signed-in?try=${new URL(url).searchParams.get('try')}&failed=1`;
    await expect(app.withGoogle()).rejects.toThrow('Google couldn’t log you in');
    phone.browser = () => 'biblecli://signed-in?try=somebody-elses&ticket=t';
    expect(await app.withGoogle()).toBeNull();
  });
});

describe('letting go', () => {
  it('takes the key out of the backup with the account, and leaves it when only leaving', async () => {
    const app = await someone();
    await byEmail(app);
    await until(() => cloud.size === 1);
    await app.unlink();
    expect(cloud.size).toBe(1);
    expect(app.isLocked()).toBe(false);

    await byEmail(app);
    await until(() => app.studySync.get().on);
    await app.deleteAccount();
    expect(cloud.size).toBe(0);
    expect(gateway.accounts.size).toBe(0);
    expect(await notes(app)).toEqual(['In the beginning']);
  });

  it('and logging in again opens the study by itself, with no backup of the key anywhere', async () => {
    phone.cloudWorks = false;
    const app = await someone();
    await byEmail(app);
    await app.logOut();
    expect(app.linkState.get().status).toBe('unlinked');
    expect(await notes(app)).toEqual(['In the beginning']);
    await write(app, 'Written while logged out');

    expect(await byEmail(app)).toEqual({ is: 'in', made: false });
    expect(app.isLocked()).toBe(false);
    await until(() => app.studySync.get().at);
    expect(gateway.accounts.size).toBe(1);
    expect([...gateway.accounts][0]!.records.length).toBeGreaterThan(1);
    // it's where it was, and nowhere else
    expect([...secure.keys()].filter((k) => k.includes('left'))).toEqual([]);
  });

  it('doesn’t open another account with that key, and has none after another device signed this one out', async () => {
    phone.cloudWorks = false;
    const app = await someone();
    await byEmail(app);
    const [mine] = gateway.accounts;
    await app.logOut();
    // an account of somebody else's, with a study of its own
    const theirs = gateway.make();
    Object.assign(theirs, { key: 'another-key', logins: [{ id: 'l', way: 'email', name: 'boaz@example.org' }] });
    gateway.person = 'boaz@example.org';
    await byEmail(app);
    expect(app.isLocked()).toBe(true);

    theirs.devices.clear();
    await app.refreshStatus().catch(() => undefined);
    expect(app.linkState.get().status).toBe('unlinked');
    gateway.person = 'ruth@example.org';
    await byEmail(app);
    expect(mine!.devices.size).toBe(1);
    expect(app.isLocked()).toBe(true);
  });
});

describe('offering it', () => {
  it('waits for a connection, and never asks someone who has a login', async () => {
    const app = await someone();
    gateway.down = true;
    await app.offerLogin();
    expect(app.offering.get()).toBe(false);
    expect(app.settings.get().loginOffered).toBe(false);
    gateway.down = false;
    await app.offerLogin();
    expect(app.offering.get()).toBe(true);

    const other = await someone();
    await byEmail(other);
    await other.offerLogin();
    expect(other.offering.get()).toBe(false);
    expect(other.settings.get().loginOffered).toBe(true);
  });
});
