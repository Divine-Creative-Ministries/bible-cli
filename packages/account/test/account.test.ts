import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LinkAsk } from '@bible-cli/api-schema';
import { handOver, kvGet, kvSet, newKey, setHost } from '@bible-cli/study';
import { nodeHost } from '@bible-cli/study/node';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Account, AccountFile, GatewayError, OFFLINE, Trial, trouble } from '../src/index.ts';

beforeAll(() => setHost(nodeHost(':memory:')));

type Answer = [status: number, body: unknown];
let folder: string;
let server: Server;
let url: string;
let heard: Array<{ route: string; body: Record<string, unknown> | null; auth: string | undefined }>;
let answer: (route: string, body: Record<string, unknown> | null) => Answer;
beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'account-'));
  heard = [];
  answer = () => [500, { error: 'unexpected' }];
  server = createServer((req, res) => {
    let text = '';
    req.on('data', (d) => (text += d));
    req.on('end', () => {
      const route = `${req.method} ${req.url!.split('?')[0]!.replace('/app/v1/', '')}`;
      const body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
      heard.push({ route, body, auth: req.headers.authorization });
      const [status, out] = answer(route, body);
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(out));
    });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => {
  server.close();
  rmSync(folder, { recursive: true });
});
const file = () => new AccountFile(join(folder, 'deep', 'account.json'));
const account = () => new Account('terminal', { file: file(), url });

describe('the account file', () => {
  it.skipIf(process.platform === 'win32')('is only for this user', () => {
    file().write({ token: 'secret' });
    expect(statSync(file().path).mode & 0o777).toBe(0o600);
  });
  it('starts again when it can’t be read', () => {
    file().write({ token: 'secret' });
    writeFileSync(file().path, '{"token": "sec');
    expect(file().read()).toEqual({});
    expect(account().signedIn).toBe(false);
  });
  it('is no use at another gateway, but it’s still the same computer', () => {
    file().write({ device_id: 'dev_1', gateway: 'https://elsewhere.example', token: 'secret' });
    expect(account().signedIn).toBe(false);
  });
});

describe('joining from a code', () => {
  it('ends up in, holding the study key only this computer could open', async () => {
    const key = newKey();
    let ask: LinkAsk;
    let polls = 0;
    answer = (route, body) => {
      if (route === 'POST link/start') {
        ask = body as unknown as LinkAsk;
        return [201, { code: 'K7QF-2M9X', poll_token: 'p', verification_url: `${url}/link?code=K7QF-2M9X`, expires_in: 60, interval: 0 }];
      }
      if (route === 'POST link/poll')
        return ++polls < 3 ? [200, { status: 'pending' }] : [200, { status: 'approved', device_token: 'bcli_dev_x', device_id: ask.device_id, user_display: 'Private account ·7F3K', sealed_key: handOver(key, ask.public_key!) }];
      return [500, {}];
    };
    const a = account();
    const asking = await a.ask();
    expect(asking.code).toBe('K7QF-2M9X');
    expect(await asking.answer).toBe('in');
    expect(ask!.kind).toBe('terminal');
    expect(file().read()).toMatchObject({ token: 'bcli_dev_x', name: 'Private account ·7F3K', study_key: key });
    expect(await a.syncOn()).toBe(true);
    // what opens the account was never sent back out, and the key never was in the open
    expect(JSON.stringify(heard)).not.toContain(key);
  });
  it('keeps the links it shares when it’s the same account, let in again for the key, and never another account’s', async () => {
    const lent = { n1: { id: 'shr_1', key: 'only here' } };
    const letIn = async (name: string) => {
      answer = (route, body) => (route === 'POST link/start' ? [201, { code: 'A', poll_token: 'p', verification_url: url, expires_in: 60, interval: 0 }] : route === 'POST link/poll' ? [200, { status: 'approved', device_token: 'bcli_dev_x', user_display: name, sealed_key: handOver(newKey(), key) }] : [404, { error: 'not_found' }]);
      let key = '';
      const was = answer;
      answer = (route, body) => ((key = (body as { public_key?: string } | null)?.public_key ?? key), was(route, body));
      expect(await (await account().ask()).answer).toBe('in');
    };
    file().write({ device_id: 'dev_1', gateway: url, token: 'old', name: 'Private account ·7F3K' });
    await kvSet('sharedLinks', lent);
    await letIn('Private account ·7F3K');
    expect(await kvGet('sharedLinks')).toEqual(lent);
    await letIn('Private account ·BBBB');
    expect(await kvGet('sharedLinks')).toEqual({});
  });
  it('stops asking when told to', async () => {
    answer = (route) => (route === 'POST link/start' ? [201, { code: 'A', poll_token: 'p', verification_url: url, expires_in: 60, interval: 30 }] : [200, { status: 'pending' }]);
    const stop = new AbortController();
    const asking = await account().ask(stop.signal);
    stop.abort(new Error('never mind'));
    await expect(asking.answer).rejects.toThrow('never mind');
    expect(account().signedIn).toBe(false);
  });
});

describe('being signed out from another device', () => {
  it('lets go of the keys and keeps who this computer is', async () => {
    file().write({ device_id: 'dev_1', gateway: url, token: 'old', name: 'Private account ·7F3K', study_key: 'k', agents: { id: 'agt_1', token: 'bcli_pat_x' } });
    await kvSet('syncOn', true);
    await kvSet('sharedLinks', { n1: { id: 'shr_1', key: 'only here' } });
    answer = () => [401, { error: 'invalid_token', message: 'no' }];
    const e = await account().refresh().catch((x: unknown) => x);
    expect(e).toBeInstanceOf(GatewayError);
    expect((e as GatewayError).code).toBe('signed_out');
    expect(file().read()).toEqual({ device_id: 'dev_1', gateway: url });
    expect(await kvGet('syncOn')).toBe(false);
    expect(await kvGet('sharedLinks')).toEqual({});
  });
  it('is not the same as having no connection', async () => {
    file().write({ device_id: 'dev_1', gateway: url, token: 'good' });
    server.close();
    const e = await account().refresh().catch((x: unknown) => x);
    expect((e as GatewayError).status).toBe(null);
    // "fetch failed" is the computer's word for it, and not one to show anybody
    expect((e as GatewayError).code).toBe('offline');
    expect(trouble(e)).toBe(OFFLINE);
    expect(account().signedIn).toBe(true);
  });
});

describe('what agents may read', () => {
  const linked = (consent: boolean) => (route: string): Answer => {
    if (route === 'GET status') return [200, { consent, sync: false }];
    if (route === 'GET agents') return [200, { agents: [{ id: 'agt_1' }] }];
    if (route === 'GET feed') return [200, { activity: [], seq: 0, changes: [], rev: 0, pending: 0, sync: 0 }];
    return [200, { ok: true }];
  };
  const sent = () => heard.filter((h) => h.route === 'POST study').flatMap((h) => (h.body as { records: Array<{ data: unknown }> }).records);
  it('is nothing without consent, and only what isn’t hidden with it', async () => {
    const { saveNote } = await import('@bible-cli/study');
    await saveNote({ body_md: 'An open thought', type: 'journal', anchors: [], agent_visible: true });
    await saveNote({ body_md: 'A hidden prayer', type: 'prayer', anchors: [], agent_visible: false });
    file().write({ device_id: 'dev_1', gateway: url, token: 'good' });
    answer = linked(false);
    await account().step();
    expect(sent().every((r) => r.data === null)).toBe(true);
    answer = linked(true);
    await account().step();
    expect(JSON.stringify(sent())).toContain('An open thought');
    expect(JSON.stringify(sent())).not.toContain('A hidden prayer');
  });
});

describe('an account made only for one thing', () => {
  const made = { device_token: 'bcli_dev_1', user_display: 'Private account ·AAAA' };
  it('goes away again when the code is wrong, or it isn’t wanted', async () => {
    answer = (route) => (route === 'POST account' ? [201, made] : route === 'DELETE account' ? [200, {}] : [404, { error: 'not_found' }]);
    const a = account();
    await expect(a.trying(() => a.whoIsAsking('AAAA-AAAA'))).rejects.toThrow(GatewayError);
    expect(a.signedIn).toBe(false);
    expect(await a.trying(async () => null)).toBeNull();
    expect(a.signedIn).toBe(false);
    expect(heard.map((h) => h.route)).toEqual(['POST account', 'GET link', 'DELETE account', 'POST account', 'DELETE account']);
  });
  it('stays when something came of it, and one that was here already is never touched', async () => {
    answer = (route) => (route === 'POST account' ? [201, made] : [404, { error: 'not_found' }]);
    const a = account();
    expect(await a.trying(async () => true)).toBe(true);
    await expect(a.trying(() => a.whoIsAsking('AAAA-AAAA'))).rejects.toThrow(GatewayError);
    expect(a.signedIn).toBe(true);
    expect(heard.map((h) => h.route)).toEqual(['POST account', 'GET link']);
  });
});

describe('an account on trial, while a code is looked up', () => {
  /** each account made answers to something of its own */
  const gateway = (yes: string[] = []) => {
    let n = 0;
    answer = (route) => (route === 'POST account' ? [201, { device_token: `made_${++n}`, user_display: 'Private account ·AAAA' }] : route === 'DELETE account' || yes.includes(route) ? [200, {}] : [404, { error: 'not_found' }]);
  };
  const erased = () => heard.filter((h) => h.route === 'DELETE account').map((h) => h.auth);

  it('goes away when nothing answers to the code, or it’s put away', async () => {
    gateway(['GET link']);
    const a = account();
    const trial = new Trial(a);
    await trial.during(() => a.whoIsAsking('AAAA-AAAA'));
    expect(trial.on).toBe(true);
    await trial.end();
    expect(a.signedIn).toBe(false);
    gateway();
    await expect(trial.during(() => a.whoIsAsking('AAAA-AAAA'))).rejects.toThrow(GatewayError);
    expect(a.signedIn).toBe(false);
  });
  it('never takes one that was joined since with it', async () => {
    gateway(['GET link']);
    const a = account();
    const trial = new Trial(a);
    await trial.during(() => a.whoIsAsking('AAAA-AAAA'));
    // joined in a terminal, or here, with the dialog gone but never put away
    file().write({ token: 'the_real_one', name: 'Private account ·7F3K', study_key: 'k' });
    expect(trial.on).toBe(false);
    await trial.end();
    await trial.during(() => a.whoIsAsking('BBBB-BBBB'));
    await trial.end();
    expect(erased()).toEqual([]);
    expect(file().read()).toMatchObject({ token: 'the_real_one', study_key: 'k' });
  });
  it('is over once it’s been left', async () => {
    gateway(['GET link', 'POST unlink']);
    const a = account();
    const trial = new Trial(a);
    await trial.during(() => a.whoIsAsking('AAAA-AAAA'));
    await a.leave();
    await a.start(); // one of their own, on purpose
    await trial.end();
    expect(a.signedIn).toBe(true);
    expect(erased()).toEqual([]);
  });
  it('stays when something was let in, even with the dialog closed before the answer', async () => {
    gateway(['GET link', 'POST link/approve']);
    const a = account();
    const trial = new Trial(a);
    const who = await trial.during(() => a.whoIsAsking('AAAA-AAAA'));
    const letIn = trial.keeping(() => a.letIn('AAAA-AAAA', who, false));
    await trial.end();
    expect(await letIn).toBe(true);
    expect(a.signedIn).toBe(true);
    expect(await trial.keeping(() => a.letIn('BBBB-BBBB', who, false))).toBe(false);
    expect(erased()).toEqual([]);
  });
  it('goes away when the dialog was closed before the look came back', async () => {
    gateway(['GET link']);
    const a = account();
    const trial = new Trial(a);
    const look = trial.during(() => a.whoIsAsking('AAAA-AAAA'));
    await trial.end();
    await look;
    expect(a.signedIn).toBe(false);
    expect(erased()).toEqual(['Bearer made_1']);
  });
});
