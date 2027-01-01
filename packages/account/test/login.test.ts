import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LoginAsk, LoginProof } from '@bible-cli/api-schema';
import { bringAlong, deleteAllLocalData, forgetSync, handOver, keyId, kvGet, kvSet, listNotes, lockWithCode, newKey, newRecoveryCode, putAwayHere, saveNote, setHost } from '@bible-cli/study';
import { nodeHost } from '@bible-cli/study/node';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Account, AccountFile, emailCode, inBrowser, loginWays, withCode, type Kept, type Outcome } from '../src/index.ts';

beforeAll(() => setHost(nodeHost(':memory:')));

/** What's said to one route: a status and a body, or nothing at all, as when the connection drops. */
type Answer = [status: number, body: unknown] | null;
type Ask = { route: string; body: Record<string, unknown> | null; auth: string | null; query: string };
let folder: string;
let server: Server;
let url: string;
let heard: Ask[];
let on: Record<string, Answer | ((a: Ask) => Answer | Promise<Answer>)>;
/** what the account this computer ends up on says about itself */
let status: Record<string, unknown>;

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'login-'));
  heard = [];
  status = { user_display: 'Private account ·AAAA', owner: true, other_phones: 0, logins: 1, sync: false, study_key: null, consent: false, recovery_at: null };
  on = {
    'GET status': () => [200, status],
    'GET feed': [200, { activity: [], seq: 0, changes: [], rev: 0, pending: 0, sync: 0 }],
    'GET agents': [200, { agents: [] }],
    'POST sync': [200, { records: [], rev: 1, more: false, now: Date.now(), epoch: 'e1' }],
    'POST study': [200, {}],
    'POST unlink': [200, { ok: true }],
    'DELETE account': [200, { ok: true }],
    'POST login/start': [201, { try: 'try_1', expires_in: 600, ask: 'code' }],
  };
  server = createServer((req, res) => {
    let text = '';
    req.on('data', (d) => (text += d));
    req.on('end', async () => {
      const ask: Ask = { query: req.url!.split('?')[1] ?? '', route: `${req.method} ${req.url!.split('?')[0]!.replace('/app/v1/', '')}`, body: text ? JSON.parse(text) : null, auth: req.headers.authorization?.replace('Bearer ', '') ?? null };
      heard.push(ask);
      const said = on[ask.route] === undefined ? ([404, { error: 'not_found' }] as const) : on[ask.route];
      const a = typeof said === 'function' ? await said(ask) : said;
      if (!a) return void req.socket.destroy();
      res.writeHead(a[0], { 'Content-Type': 'application/json' }).end(JSON.stringify(a[1]));
    });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await forgetSync();
  await kvSet('syncOn', false);
  await kvSet('savingOff', null);
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
  rmSync(folder, { recursive: true });
});

const file = () => new AccountFile(join(folder, 'account.json'));
const account = (kept: Partial<Kept> = {}) => {
  if (Object.keys(kept).length) file().write({ device_id: 'dev_1', gateway: url, ...kept });
  return new Account('terminal', { file: file(), url });
};
const routes = () => heard.map((h) => h.route);
const finishes = () => heard.filter((h) => h.route === 'POST login/finish');
const cameIn = (made = false): Answer => [200, { status: 'in', made, device_token: 'new', device_id: 'dev_1', user_display: 'naomi@example.org' }];
const byEmail = async (a: Account) => withCode(a, await emailCode(a, 'naomi@example.org'), '123456');
const yes = (o: Outcome) => ('yes' in o ? o.yes() : Promise.reject(new Error(`it was ${o.is}`)));

describe('which ways there are', () => {
  it('leaves out the ones only a phone has', async () => {
    on['GET login'] = [200, { ways: ['passkey', 'email', 'google'] }];
    expect(await loginWays(account())).toEqual(['google', 'email']);
  });
  it('is none on a gateway from before there were logins', async () => {
    expect(await loginWays(account())).toEqual([]);
  });
});

describe('logging in on a computer that’s on no account', () => {
  it('opens the account that login has, and asks before making one', async () => {
    on['POST login/finish'] = (a) => (a.body!.go === 'make' ? cameIn(true) : [200, { status: 'unknown', name: 'naomi@example.org' }]);
    const a = account();
    const asked = await byEmail(a);
    expect(asked).toMatchObject({ is: 'unknown', name: 'naomi@example.org' });
    expect(a.signedIn).toBe(false);
    expect(await yes(asked)).toEqual({ is: 'in', made: true });
    expect(finishes()[1]!.body).toMatchObject({ try: 'try_1', secret: '123456', go: 'make', device: { kind: 'terminal' } });
    expect(file().read()).toMatchObject({ token: 'new', study_key: expect.any(String) });
    // nothing was saved there, so what's here starts it
    expect(await a.syncOn()).toBe(true);
    expect(heard.find((h) => h.route === 'POST sync')!.body).toMatchObject({ start: true });
  });
  it('leaves a study it has no key to alone', async () => {
    status = { ...status, sync: true, study_key: 'another_key' };
    on['POST login/finish'] = cameIn();
    const a = account();
    expect(await byEmail(a)).toEqual({ is: 'in', made: false });
    expect(a.locked).toBe(true);
    await a.step();
    expect(file().read().study_key).toBeUndefined();
    expect(routes()).not.toContain('POST sync');
  });
});

describe('a locked study', () => {
  let key: string;
  beforeEach(() => void (key = newKey()));
  const lockedOut = async (kept: Partial<Kept> = {}) => {
    status = { ...status, sync: true, study_key: keyId(key) };
    const a = account({ token: 'good', name: 'Private account ·AAAA', ...kept });
    await a.refresh();
    expect(a.locked).toBe(true);
    return a;
  };
  it('opens with the recovery code, and with no other', async () => {
    const code = newRecoveryCode();
    on['GET recovery'] = [200, { key_id: keyId(key), box: lockWithCode(key, code) }];
    const a = await lockedOut();
    expect(await a.openWithRecovery(newRecoveryCode())).toBe(false);
    expect(await a.openWithRecovery('K7QF')).toBe(false);
    expect(a.locked).toBe(true);
    expect(await a.openWithRecovery(code.toLowerCase().replaceAll('-', ' '))).toBe(true);
    expect(a.locked).toBe(false);
    expect(await a.syncOn()).toBe(true);
    expect(JSON.stringify(heard)).not.toContain(key);
  });
  it('opens from another device, and stays on the account it’s on', async () => {
    let theirs = '';
    on['POST link/start'] = (a) => ((theirs = a.body!.public_key as string), [201, { code: 'K7QF-2M9X', poll_token: 'p', verification_url: url, expires_in: 60, interval: 0 }]);
    on['POST link/poll'] = () => [200, { status: 'approved', device_token: 'again', device_id: 'dev_1', user_display: 'Private account ·AAAA', sealed_key: handOver(key, theirs) }];
    on['POST unlink'] = [401, { error: 'invalid_token' }]; // that token has already stopped working
    on['DELETE agents/agt_1'] = [401, { error: 'invalid_token' }];
    const a = await lockedOut({ agents: { id: 'agt_1', token: 'pat' } });
    expect(await (await a.ask()).answer).toBe('in');
    await a.refresh();
    expect(a.locked).toBe(false);
    expect(file().read()).toEqual({ device_id: 'dev_1', gateway: url, token: 'again', name: 'Private account ·AAAA', study_key: key, agents: { id: 'agt_1', token: 'pat' } });
  });
  it('isn’t taken for signed out when being let in ends the token it had', async () => {
    let theirs = '';
    let gone = false;
    let refused: () => void;
    const said = new Promise<void>((ok) => (refused = ok));
    on['POST link/start'] = (a) => ((theirs = a.body!.public_key as string), [201, { code: 'K7QF-2M9X', poll_token: 'p', verification_url: url, expires_in: 60, interval: 0 }]);
    // the old token stops here, and the new one is slow to arrive
    on['POST link/poll'] = async () => ((gone = true), await said, [200, { status: 'approved', device_token: 'again', device_id: 'dev_1', user_display: 'Private account ·AAAA', sealed_key: handOver(key, theirs) }]);
    const a = await lockedOut({ agents: { id: 'agt_1', token: 'pat' } });
    on['GET status'] = (r) => (gone && r.auth === 'good' ? [401, { error: 'invalid_token' }] : [200, status]);
    const { answer } = await a.ask();
    await vi.waitFor(() => expect(gone).toBe(true));
    await expect(a.refresh()).rejects.toMatchObject({ code: 'being_let_in' });
    expect(a.signedIn).toBe(true);
    refused!();
    expect(await answer).toBe('in');
    await a.refresh();
    expect(a.locked).toBe(false);
    expect(file().read()).toMatchObject({ token: 'again', study_key: key, agents: { id: 'agt_1', token: 'pat' } });
  });
  it('is still found to be signed out once the code is put away', async () => {
    on['POST link/start'] = [201, { code: 'K7QF-2M9X', poll_token: 'p', verification_url: url, expires_in: 60, interval: 30 }];
    const a = await lockedOut();
    const stop = new AbortController();
    const { answer } = await a.ask(stop.signal);
    on['GET status'] = [401, { error: 'invalid_token' }];
    await expect(a.refresh()).rejects.toMatchObject({ code: 'being_let_in' });
    stop.abort(new Error('put away'));
    await expect(answer).rejects.toThrow('put away');
    await expect(a.refresh()).rejects.toMatchObject({ code: 'signed_out' });
    expect(a.signedIn).toBe(false);
  });
  it('can be started again with what’s here', async () => {
    on['DELETE sync'] = () => ((status = { ...status, sync: false, study_key: null }), [200, { ok: true }]);
    const a = await lockedOut();
    expect(await a.startAgain()).toBe(true);
    // the account isn't to take that for turning saving off
    expect(heard.find((h) => h.route === 'DELETE sync')!.query).toBe('again=1');
    const mine = file().read().study_key!;
    expect(mine).not.toBe(key);
    expect(heard.find((h) => h.route === 'POST sync')!.body).toMatchObject({ start: true, key_id: keyId(mine) });
  });
  it('doesn’t say it’s started again when it’s only been erased, or when it hasn’t', async () => {
    const a = await lockedOut();
    on['DELETE sync'] = [503, { error: 'down' }];
    await expect(a.startAgain()).rejects.toThrow();
    expect(a.locked).toBe(true);
    on['DELETE sync'] = () => ((status = { ...status, sync: false, study_key: null }), [200, { ok: true }]);
    on['POST sync'] = null;
    expect(await a.startAgain()).toBe(false);
    expect(a.locked).toBe(false);
    expect(await a.syncOn()).toBe(false);
    expect(await a.saidNo()).toBe(false);
  });
  it('is found out when it was started again on another device', async () => {
    const a = account({ token: 'good', name: 'Private account ·AAAA', study_key: newKey() });
    await kvSet('syncOn', true);
    status = { ...status, sync: true, study_key: keyId(key) };
    on['POST sync'] = [409, { error: 'other_key' }];
    await expect(a.step()).rejects.toMatchObject({ code: 'other_key' });
    expect(a.locked).toBe(true);
    await a.step(); // what agents save still comes
    expect(routes().filter((r) => r === 'POST sync')).toHaveLength(1);
  });
});

describe('logging in is all it takes', () => {
  let key: string;
  /** what the gateway has, and whether somebody logged in on this computer */
  let kept: string | null;
  let copy: string;
  beforeEach(() => {
    key = newKey();
    kept = null;
    copy = 'here';
    on['GET status'] = () => [200, { ...status, key_copy: copy }];
    on['GET study-key'] = () => (copy === 'here' && kept ? [200, { key: kept }] : [copy === 'login' ? 403 : 404, { error: 'no' }]);
    on['PUT study-key'] = (a) => ((kept = a.body!.key as string), (copy = 'here'), [200, { ok: true }]);
    on['DELETE study-key'] = () => ((kept = null), (copy = 'mine'), [200, { ok: true }]);
    on['POST login/finish'] = cameIn();
  });
  const there = (more: Record<string, unknown> = {}) => void (status = { ...status, sync: true, study_key: keyId(key), ...more });

  it('opens the study that’s there, and what’s here joins it', async () => {
    there();
    kept = key;
    const a = account();
    expect(await byEmail(a)).toEqual({ is: 'in', made: false });
    expect(finishes()[0]!.body).toMatchObject({ keep_key: true });
    expect(a.locked).toBe(false);
    expect(file().read().study_key).toBe(key);
    expect(await a.syncOn()).toBe(true);
    await a.step();
    expect(heard.find((h) => h.route === 'POST sync')!.body).toMatchObject({ key_id: keyId(key) });
  });
  it('sends the key of a study that starts here', async () => {
    copy = 'send';
    on['POST login/finish'] = cameIn(true);
    on['POST sync'] = (a) => (there({ study_key: a.body!.key_id }), [200, { records: [], rev: 1, more: false, now: Date.now(), epoch: 'e1' }]);
    const a = account();
    await byEmail(a);
    const sent = heard.filter((h) => h.route === 'PUT study-key');
    expect(sent.map((h) => h.body)).toEqual([{ key: file().read().study_key, by_itself: true }]);
    expect(sent[0]!.auth).toBe('new');
    expect(a.keyCopy).toBe('login');
  });
  it('doesn’t take a key that isn’t this study’s', async () => {
    there();
    kept = newKey();
    const a = account();
    await byEmail(a);
    expect(a.locked).toBe(true);
    expect(file().read().study_key).toBeUndefined();
  });
  it('doesn’t ask where nobody logged in, or where the owner said no', async () => {
    there();
    kept = key;
    for (copy of ['login', 'mine', 'ask', 'send']) {
      const a = account({ token: 'good', study_key: undefined });
      await a.refresh();
      expect(a.locked).toBe(true);
    }
    expect(routes()).not.toContain('GET study-key');
    // and there's nothing to send from a computer that hasn't got it
    expect(routes()).not.toContain('PUT study-key');
  });
  it('sends nothing before somebody has said so, or without a login', async () => {
    there();
    const a = account({ token: 'good', study_key: key });
    for (copy of ['ask', 'mine', 'here', 'login']) await a.refresh();
    copy = 'send';
    status.logins = 0;
    await a.refresh();
    status = { ...status, logins: 1, study_key: null };
    await a.refresh();
    expect(JSON.stringify(heard)).not.toContain(key);
  });
  it('sends nothing to a gateway that keeps no keys', async () => {
    there();
    on['GET status'] = () => [200, status];
    const a = account({ token: 'good', study_key: key });
    await a.refresh();
    expect(a.keyCopy).toBeNull();
    expect(JSON.stringify(heard)).not.toContain(key);
  });
  it('waits for the next time when it couldn’t be done now', async () => {
    there();
    kept = key;
    const works = on['GET study-key']!;
    on['GET study-key'] = null;
    const a = account();
    expect(await byEmail(a)).toEqual({ is: 'in', made: false });
    expect(a.locked).toBe(true);
    on['GET study-key'] = works;
    await a.refresh();
    expect(a.locked).toBe(false);
  });
  it('isn’t given to the account this computer has moved to meanwhile', async () => {
    there();
    kept = key;
    const a = account({ token: 'old' });
    let go!: () => void;
    const until = new Promise<void>((ok) => (go = ok));
    on['GET study-key'] = async () => (await until, [200, { key }]);
    const late = a.refresh();
    await vi.waitFor(() => expect(routes()).toContain('GET study-key'));
    copy = 'mine';
    status = { ...status, study_key: null };
    await a.comeIn({ device_token: 'new', device_id: 'dev_1', user_display: 'boaz@example.org' });
    go();
    await late;
    expect(file().read().token).toBe('new');
    expect(file().read().study_key).toBeUndefined();
  });
  it('is up to its owner', async () => {
    there();
    copy = 'ask';
    const a = account({ token: 'good', study_key: key });
    await kvSet('syncOn', true);
    await a.refresh();
    await a.openByLogin(true);
    expect(heard.find((h) => h.route === 'PUT study-key')!.body).toEqual({ key });
    expect(a.keyCopy).toBe('here');
    // so this computer may be cleared: a login brings it all back
    await a.savedThere();
    await a.openByLogin(false);
    expect(a.keyCopy).toBe('mine');
    expect(kept).toBeNull();
    await expect(a.savedThere()).rejects.toMatchObject({ code: 'only_key' });
  });
  it('can’t be turned on where the study is locked', async () => {
    there();
    copy = 'mine';
    const a = account({ token: 'good' });
    await a.refresh();
    await expect(a.openByLogin(true)).rejects.toMatchObject({ code: 'sync_off' });
    expect(routes()).not.toContain('PUT study-key');
  });
});

describe('logging out', () => {
  let key: string;
  beforeEach(async () => {
    key = newKey();
    status = { ...status, user_display: 'naomi@example.org', sync: true, study_key: keyId(key) };
    on['POST login/finish'] = cameIn();
    await kvSet('syncOn', true);
  });
  const saving = (more: Partial<Kept> = {}) => account({ token: 'old', name: 'naomi@example.org', study_key: key, ...more });

  it('and in again opens the study by itself, since what’s in it never left', async () => {
    const a = saving();
    await a.leave();
    expect(file().read()).toEqual({ device_id: 'dev_1', gateway: url, left_key: key });
    expect(a.hasStudyKey).toBe(false);
    expect(await byEmail(a)).toEqual({ is: 'in', made: false });
    await a.refresh();
    expect(a.locked).toBe(false);
    expect(await a.syncOn()).toBe(true);
    expect(file().read()).toMatchObject({ token: 'new', study_key: key });
    expect(file().read().left_key).toBeUndefined();
    expect(JSON.stringify(heard)).not.toContain(key);
  });
  it('and into another account doesn’t open that one with it', async () => {
    const a = saving();
    await a.leave();
    status = { ...status, study_key: keyId(newKey()) };
    await byEmail(a);
    await a.refresh();
    expect(a.locked).toBe(true);
    expect(a.hasStudyKey).toBe(false);
    expect(file().read().left_key).toBeUndefined();
  });
  it('keeps no key when what’s here is about to go, or when another device signed this one out', async () => {
    const a = saving();
    await a.leave({ clear: true });
    expect(file().read()).toEqual({ device_id: 'dev_1', gateway: url });
    on['GET status'] = [401, { error: 'unauthorized' }];
    const b = saving();
    await b.refresh().catch(() => undefined);
    expect(b.signedIn).toBe(false);
    expect(file().read()).toEqual({ device_id: 'dev_1', gateway: url });
  });
  it('doesn’t leave an account nothing else opens any more, even when it thought something did', async () => {
    const a = saving();
    status = { ...status, other_phones: 1 };
    await a.refresh();
    expect(a.onlyWayIn).toBe(false);
    // the other device left, and its login went, since this one last asked
    status = { ...status, other_phones: 0, logins: 0 };
    heard = [];
    await expect(a.leave()).rejects.toMatchObject({ code: 'only_way_in' });
    expect(a.signedIn).toBe(true);
    expect(file().read()).toMatchObject({ token: 'old', study_key: key });
    expect(routes()).not.toContain('POST unlink');
  });
  it('still leaves when the account can’t be asked', async () => {
    const a = saving();
    status = { ...status, other_phones: 1 };
    await a.refresh();
    on['GET status'] = null;
    on['POST unlink'] = null;
    await a.leave();
    expect(a.signedIn).toBe(false);
  });
  it('may only take the study along when all of it is in the account, and there’s a way to open it', async () => {
    const a = saving();
    await expect(a.savedThere()).rejects.toMatchObject({ code: 'only_key' });
    // another device may never have been given the key
    status = { ...status, other_phones: 2 };
    await expect(a.savedThere()).rejects.toMatchObject({ code: 'only_key' });
    status = { ...status, recovery_at: 5 };
    await a.savedThere();
    // turned off meanwhile, or never on
    await kvSet('syncOn', false);
    await expect(a.savedThere()).rejects.toMatchObject({ code: 'sync_off' });
    await kvSet('syncOn', true);
    on['POST sync'] = null;
    await expect(a.savedThere()).rejects.toThrow();
    expect(a.signedIn).toBe(true);
    expect(file().read().study_key).toBe(key);
  });
});

describe('someone who turned saving off', () => {
  beforeEach(() => {
    on['DELETE sync'] = [200, { ok: true }];
    on['POST login/finish'] = cameIn(true);
  });
  it('logs in without it starting again, until they turn it on', async () => {
    const a = account({ token: 'old', study_key: newKey() });
    await kvSet('syncOn', true);
    await a.turnOffSync();
    await a.leave();
    heard = [];
    expect(await byEmail(a)).toEqual({ is: 'in', made: true });
    expect(routes()).not.toContain('POST sync');
    expect(a.hasStudyKey).toBe(false);
    await a.turnOnSync();
    expect(await a.saidNo()).toBe(false);
    expect(heard.find((h) => h.route === 'POST sync')!.body).not.toHaveProperty('by_itself');
  });
  it('isn’t overruled by the next computer that logs in', async () => {
    on['POST sync'] = (a) => (a.body!.by_itself ? [403, { error: 'sync_off' }] : [200, { records: [], rev: 1, more: false, now: Date.now(), epoch: 'e1' }]);
    const a = account();
    expect(await byEmail(a)).toEqual({ is: 'in', made: true });
    expect(await a.syncOn()).toBe(false);
    expect(await a.saidNo()).toBe(true);
    // a key to nothing would be offered a recovery code
    expect(a.hasStudyKey).toBe(false);
    await a.turnOnSync();
    expect(await a.syncOn()).toBe(true);
  });
});

describe('an answer that comes after this computer has moved to another account', () => {
  /** On an account, with one answer on its way until `let go`. */
  const slowly = (route: string, answer: Answer) => {
    let go!: () => void;
    const until = new Promise<void>((ok) => (go = ok));
    const usual = on[route]!;
    on[route] = async (a) => (a.auth === 'old' ? (await until, answer) : typeof usual === 'function' ? usual(a) : usual);
    return go;
  };
  const arrives = (route: string) => vi.waitFor(() => expect(routes()).toContain(route));
  beforeEach(() => void (on['POST login/finish'] = cameIn()));

  it('isn’t taken for how things stand on the new one', async () => {
    const a = account({ token: 'old', study_key: newKey() });
    const go = slowly('GET status', [200, { ...status, sync: true, study_key: 'the_old_one' }]);
    const late = a.refresh();
    await arrives('GET status');
    await a.comeIn({ device_token: 'new', device_id: 'dev_1', user_display: 'naomi@example.org' });
    go();
    expect(await late).toMatchObject({ study_key: null });
    expect(a.status).toMatchObject({ study_key: null });
  });
  it('doesn’t stop the study there, or go on into it', async () => {
    const a = account({ token: 'old', study_key: newKey() });
    await kvSet('syncOn', true);
    const go = slowly('POST sync', [403, { error: 'sync_off' }]);
    const late = a.step();
    await arrives('POST sync');
    await a.comeIn({ device_token: 'new', device_id: 'dev_1', user_display: 'naomi@example.org' });
    await a.turnOnSync();
    go();
    await expect(late).rejects.toThrow();
    expect(await a.syncOn()).toBe(true);
    expect(await a.saidNo()).toBe(false);
  });
  it('has nothing more sent after it', async () => {
    const a = account({ token: 'old', study_key: newKey() });
    await kvSet('syncOn', true);
    const go = slowly('POST sync', [200, { records: [], rev: 1, more: true, now: Date.now(), epoch: 'e0' }]);
    const late = a.step();
    await arrives('POST sync');
    await a.comeIn({ device_token: 'new', device_id: 'dev_1', user_display: 'naomi@example.org' });
    heard = [];
    go();
    await expect(late).rejects.toThrow('another account');
    expect(routes()).not.toContain('POST sync');
  });
});

describe('a recovery code', () => {
  it('counts only once it’s been kept', async () => {
    const key = newKey();
    on['PUT recovery'] = [200, { ok: true, made_at: 1 }];
    const a = account({ token: 'good', study_key: key });
    await expect(a.makeRecoveryCode()).rejects.toMatchObject({ code: 'sync_off' });
    await kvSet('syncOn', true);
    const { code, keep } = await a.makeRecoveryCode();
    expect(routes()).not.toContain('PUT recovery');
    await keep();
    const sent = heard.find((h) => h.route === 'PUT recovery')!;
    expect(sent.body!.key_id).toBe(keyId(key));
    expect(JSON.stringify(heard)).not.toContain(code);
    expect(JSON.stringify(heard)).not.toContain(key);
  });
});

describe('logging in on a computer that’s on an account', () => {
  it('adds the login to that account, which goes by its address from then on', async () => {
    const login = { id: 'l1', way: 'email', name: 'naomi@example.org', added_at: 1, used_at: 1 };
    on['POST login/finish'] = () => ((status = { ...status, user_display: 'naomi@example.org' }), [200, { status: 'added', login }]);
    const a = account({ token: 'old', name: 'Private account ·AAAA', study_key: 'k' });
    expect(await byEmail(a)).toEqual({ is: 'added', login });
    expect(finishes()[0]!.auth).toBe('old');
    expect(a.name).toBe('naomi@example.org');
    expect(file().read()).toMatchObject({ token: 'old', study_key: 'k' });
  });

  const elsewhere = () => {
    on['POST login/finish'] = (a) => (a.body!.go === 'join' ? cameIn() : [200, { status: 'elsewhere', name: 'naomi@example.org' }]);
    return account({ token: 'old', name: 'Private account ·AAAA', study_key: newKey() });
  };
  const toldOld = () => heard.filter((h) => h.auth === 'old').map((h) => h.route);

  it('moves to the account the login has only on a yes, and erases the one nobody else could open', async () => {
    status = { ...status, logins: 0, sync: true };
    const a = elsewhere();
    status.study_key = keyId(file().read().study_key!);
    const asked = await byEmail(a);
    expect(asked.is).toBe('elsewhere');
    expect(file().read().token).toBe('old');
    expect(await yes(asked)).toEqual({ is: 'in', made: false });
    expect(finishes()[1]!.auth).toBeNull();
    expect(toldOld()).toContain('DELETE account');
    // everything in it was brought here before it went, and before the login was used up
    const order = heard.map((h) => `${h.route}${h.body?.go ? ` ${h.body.go}` : ''}`);
    expect(order.indexOf('GET feed')).toBeLessThan(order.indexOf('POST login/finish join'));
    expect(order.indexOf('POST sync')).toBeLessThan(order.indexOf('POST login/finish join'));
    expect(order.indexOf('POST login/finish join')).toBeLessThan(order.indexOf('DELETE account'));
    expect(file().read().leaving).toBeUndefined();
  });
  it.each(['GET feed', 'POST sync'])('changes nothing when what’s in it couldn’t come here first (%s)', async (route) => {
    status = { ...status, logins: 0, sync: true };
    const a = elsewhere();
    status.study_key = keyId(file().read().study_key!);
    const asked = await byEmail(a);
    on[route] = null;
    await expect(yes(asked)).rejects.toThrow();
    expect(file().read().token).toBe('old');
    expect(finishes()).toHaveLength(1);
    expect(routes()).not.toContain('DELETE account');
  });
  it.each([
    ['another device', { other_phones: 1, logins: 0 }],
    ['a login', { other_phones: 0, logins: 1 }],
  ])('only leaves an account %s can still open', async (_, more) => {
    status = { ...status, ...more };
    await yes(await byEmail(elsewhere()));
    expect(toldOld()).toContain('POST unlink');
    expect(routes()).not.toContain('DELETE account');
  });
  it('tells the old account later when it can’t be told now, and takes its agents off it', async () => {
    on['DELETE agents/agt_1'] = [200, {}];
    on['POST unlink'] = null;
    const a = elsewhere();
    file().write({ agents: { id: 'agt_1', token: 'pat' } });
    await yes(await byEmail(a));
    expect(a.signedIn).toBe(true);
    expect(file().read()).toMatchObject({ token: 'new', leaving: [{ token: 'old', before: 'leave', agent: 'agt_1' }] });
    expect(file().read().agents).toBeUndefined();
    on['DELETE agents/agt_1'] = [404, {}];
    on['POST unlink'] = [200, { ok: true }];
    await account().refresh();
    expect(toldOld().at(-1)).toBe('POST unlink');
    expect(file().read().leaving).toBeUndefined();
  });
});

describe('whose study is here when somebody else logs in', () => {
  let key: string;
  /** what was sent, opened by nobody: how many records went up since this was last asked */
  const sent = () => heard.filter((h) => h.route === 'POST sync').flatMap((h) => (h.body!.records as unknown[] | undefined) ?? []).length;
  const notes = async () => (await listNotes()).map((n) => n.body_md).sort();
  const write = (body_md: string) => saveNote({ body_md, type: 'observation', anchors: [], agent_visible: true });
  const logsIn = (name: string, study_key: string | null = null) => {
    status = { ...status, user_display: name, sync: !!study_key, study_key };
    on['POST login/finish'] = [200, { status: 'in', made: false, device_token: `for ${name}`, device_id: 'dev_1', user_display: name }];
  };
  const ruth = () => account({ token: 'old', name: 'ruth@example.org', study_key: key });
  beforeEach(async () => {
    await deleteAllLocalData();
    key = newKey();
    status = { ...status, user_display: 'ruth@example.org', sync: true, study_key: keyId(key) };
    await kvSet('syncOn', true);
    await write('Ruth’s own');
  });
  afterEach(() => deleteAllLocalData());

  it('is put away after logging out, and nothing of it is sent', async () => {
    const a = ruth();
    await a.leave();
    expect(await notes()).toEqual(['Ruth’s own']);
    logsIn('naomi@example.org');
    const before = sent();
    expect(await byEmail(a)).toEqual({ is: 'in', made: false });
    expect(await notes()).toEqual([]);
    await a.step();
    expect(sent()).toBe(before);
    expect(await putAwayHere()).toEqual([{ id: keyId(key), name: 'ruth@example.org', notes: 1, highlights: 0 }]);
  });
  it('is put away when it goes straight from one account to the other', async () => {
    const a = ruth();
    await a.refresh();
    logsIn('naomi@example.org');
    const before = sent();
    await byEmail(a);
    await a.step();
    expect(await notes()).toEqual([]);
    expect(sent()).toBe(before);
  });
  it('is put away after another device signed this one out', async () => {
    const a = ruth();
    on['GET status'] = [401, { error: 'unauthorized' }];
    await a.refresh().catch(() => undefined);
    expect(await notes()).toEqual(['Ruth’s own']);
    on['GET status'] = () => [200, status];
    logsIn('naomi@example.org');
    await byEmail(a);
    expect(await notes()).toEqual([]);
  });
  it('is put away for a computer that logged out before this was written down', async () => {
    const a = account({ left_key: key });
    logsIn('naomi@example.org');
    await byEmail(a);
    expect(await notes()).toEqual([]);
    expect(await putAwayHere()).toEqual([{ id: keyId(key), name: null, notes: 1, highlights: 0 }]);
  });
  it('comes back with its own account, and the other one’s is put away then', async () => {
    const a = ruth();
    await a.leave();
    logsIn('naomi@example.org');
    await byEmail(a);
    await write('Naomi’s own');
    logsIn('ruth@example.org', keyId(key));
    await byEmail(a);
    expect(await notes()).toEqual(['Ruth’s own']);
    expect((await putAwayHere()).map((p) => p.name)).toEqual(['naomi@example.org']);
  });
  it('comes back to an account that goes by another address now, by its key', async () => {
    const a = ruth();
    await a.leave();
    logsIn('ruth.b@example.org', keyId(key));
    await byEmail(a);
    await a.refresh();
    expect(await notes()).toEqual(['Ruth’s own']);
    expect(await putAwayHere()).toEqual([]);
  });
  it('goes along from an account nobody else could open, and from none at all', async () => {
    status = { ...status, user_display: 'Private account ·AAAA', logins: 0 };
    const a = account({ token: 'old', name: 'Private account ·AAAA', study_key: key });
    await a.refresh();
    on['POST login/finish'] = (q) => (q.body!.go === 'join' ? cameIn() : [200, { status: 'elsewhere', name: 'naomi@example.org' }]);
    await yes(await byEmail(a));
    expect(await notes()).toEqual(['Ruth’s own']);
    await a.leave({ clear: true });

    const b = account();
    logsIn('naomi@example.org');
    await byEmail(b);
    expect(await notes()).toEqual(['Ruth’s own']);
    expect(await putAwayHere()).toEqual([]);
  });
  it('is put away when an account is made here for somebody else, before anything goes up or an agent may read it', async () => {
    for (const first of [(a: Account) => a.turnOnSync(), (a: Account) => a.consent(true)]) {
      await deleteAllLocalData();
      await write('Ruth’s own');
      const a = ruth();
      await kvSet('syncOn', true);
      status = { ...status, user_display: 'ruth@example.org', sync: true, study_key: keyId(key), consent: false };
      await a.leave();
      const before = sent();
      status = { ...status, user_display: 'Private account ·BBBB', logins: 0, sync: false, study_key: null };
      on['POST account'] = [201, { device_token: 'made', user_display: 'Private account ·BBBB' }];
      on['PUT consent'] = [200, { ok: true }];
      // looking something up is nobody's yes to anything
      expect(await a.trying(async () => true)).toBe(true);
      expect(await notes()).toEqual(['Ruth’s own']);
      await first(a);
      expect(await notes()).toEqual([]);
      expect((await putAwayHere()).map((p) => p.name)).toEqual(['ruth@example.org']);
      await a.step();
      expect(sent()).toBe(before);
      // and what's written here now is that account's
      await write('Naomi’s own');
      status = { ...status, other_phones: 1 };
      await a.refresh();
      await a.leave();
      logsIn('ruth@example.org', keyId(key));
      await byEmail(a);
      expect(await notes()).toEqual(['Ruth’s own']);
      expect((await putAwayHere()).map((p) => p.name)).toEqual(['Private account ·BBBB']);
    }
  });
  it('joins the one that’s here when it’s said to be theirs too', async () => {
    const a = ruth();
    await a.leave();
    logsIn('naomi@example.org');
    await byEmail(a);
    await write('Naomi’s own');
    await bringAlong((await putAwayHere())[0]!.id);
    expect(await notes()).toEqual(['Naomi’s own', 'Ruth’s own']);
    expect(await putAwayHere()).toEqual([]);
  });
});

describe('logging in with Google, in a browser', () => {
  const opened: LoginAsk[] = [];
  beforeEach(() => {
    opened.length = 0;
    on['POST login/start'] = (a) => (opened.push(a.body as unknown as LoginAsk), [201, { try: 'try_1', expires_in: 600, url: 'https://my.example/login/go' }]);
    on['POST login/finish'] = cameIn();
  });
  const back = () => (opened[0] as { browser: { return_to: string; challenge: string } }).browser;
  const visit = (query: string) => fetch(`${back().return_to}?${query}`);

  it('comes back to this computer with a ticket only it can use', async () => {
    const seen: string[] = [];
    const r = await inBrowser(account(), 'google', async (at) => {
      seen.push(at);
      expect((await visit('try=somebody_elses&ticket=t')).status).toBe(404);
      const page = await visit('try=try_1&ticket=tick_1');
      expect(page.status).toBe(200);
      expect(await page.text()).toContain('You can close this page.');
    });
    expect(r).toEqual({ is: 'in', made: false });
    expect(seen).toEqual(['https://my.example/login/go']);
    expect(back().return_to).toMatch(/^http:\/\/127\.0\.0\.1:\d{4,5}\/signed-in$/);
    const { browser } = finishes()[0]!.body as unknown as LoginProof;
    expect(browser!.ticket).toBe('tick_1');
    expect(createHash('sha256').update(browser!.verifier).digest('base64url')).toBe(back().challenge);
    // and it's gone: nothing answers there any more
    await expect(visit('try=try_1&ticket=tick_1')).rejects.toThrow();
  });
  it('is nothing when you turned back, and says so when it didn’t work', async () => {
    expect(await inBrowser(account(), 'google', () => visit('try=try_1&cancelled=1'))).toBeNull();
    opened.length = 0;
    await expect(inBrowser(account(), 'google', () => visit('try=try_1&failed=1'))).rejects.toThrow('Google couldn’t log you in');
    expect(finishes()).toEqual([]);
  });
  it('opens a page and nothing else', async () => {
    const seen: string[] = [];
    for (const bad of ['file:///Applications/Calculator.app', 'other-app://run', undefined]) {
      on['POST login/start'] = [201, { try: 'try_1', expires_in: 600, url: bad }];
      await expect(inBrowser(account(), 'google', (at) => void seen.push(at))).rejects.toThrow('couldn’t be started');
    }
    expect(seen).toEqual([]);
  });
  it('stops waiting when told to', async () => {
    const stop = new AbortController();
    await expect(inBrowser(account(), 'google', () => stop.abort(new Error('never mind')), stop.signal)).rejects.toThrow('never mind');
    await expect(visit('try=try_1&ticket=tick_1')).rejects.toThrow();
  });
});

describe('bringing everything here', () => {
  it('doesn’t call a locked study brought: a recovery code may still open it', async () => {
    status = { ...status, sync: true, study_key: 'another_key' };
    await expect(account({ token: 'good' }).bringHere()).rejects.toThrow('still locked');
    expect(routes()).not.toContain('POST sync');
    await expect(account({ token: 'good', study_key: newKey() }).bringHere()).rejects.toThrow('still locked');
    // started again on another device between the asking and the taking
    const key = newKey();
    status = { ...status, study_key: keyId(key) };
    on['POST sync'] = [409, { error: 'other_key' }];
    await expect(account({ token: 'good', study_key: key }).bringHere()).rejects.toThrow('still locked');
  });
  it('is done when there’s no more room up there: it takes before it sends', async () => {
    const key = newKey();
    status = { ...status, sync: true, study_key: keyId(key) };
    on['POST sync'] = [409, { error: 'full' }];
    await account({ token: 'good', study_key: key }).bringHere();
    expect(routes()).toContain('POST sync');
    expect(await kvGet('syncOn')).toBe(true);
  });
});
