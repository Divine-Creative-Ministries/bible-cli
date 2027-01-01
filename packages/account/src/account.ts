/**
 * Being signed in on a computer, or in a browser. The phone's version of this is
 * apps/mobile/src/sync (gateway, devices, study, agents), and the rules are the
 * same: a device that's already in lets a new one in, or a login does (login.ts),
 * the study passes between devices locked, and agents read only what was agreed to.
 *
 * Everything works without it. Signing in is for having the same study on your
 * phone, and for letting agents read and save.
 */
import type {
  AccountCreated, AccountSettings, ActivityEvent, AgentMade, AgentPatch, ConnectDecision, ConnectedAgent, ConnectRequest, ConsentUpdate, DeviceKind, DeviceStatus, Feed, ItemAction, KeyCopy, LinkAsk, LinkPoll, LinkRequest, LinkStart, Login, OpenAnswer, OpenAnswered, OwnDevice, PendingItem, RecoveryBox, StudyKey, StudyKeyPush, StudyRecord, SyncPage, SyncPush,
} from '@bible-cli/api-schema';
import {
  backAgain, batches, collectStudy, collectTakedowns, CONSENT_TEXT_VERSION, everythingSent, feedPlace, forgetSync, handOver, keyId, kvGet, kvSet, leftStudy, lockWithCode, newKey, newPair, newRecoveryCode, openWithCode, prayersStartHidden, sentUpTo, settleStudy, STILL_LOCKED, studyLeft, syncNow, takeChanges, takeOver, type Arrival, type Whose,
} from '@bible-cli/study';
import { call, GATEWAY_URL, GatewayError } from './gateway.ts';
import type { Keeps, Kept } from './kept.ts';

export interface Step {
  /** records that came from other devices */
  got: number;
  sent: number;
  /** what agents saved since last time */
  arrived: Arrival[];
}

export interface Asking {
  code: string;
  /** opens the app on a phone that scans it */
  url: string;
  /** settles when someone lets this computer in, or the code runs out */
  answer: Promise<'in' | 'denied' | 'expired'>;
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((ok, no) => {
    const stop = () => (clearTimeout(t), no(signal!.reason));
    const t = setTimeout(() => (signal?.removeEventListener('abort', stop), ok()), ms);
    if (signal?.aborted) stop();
    signal?.addEventListener('abort', stop, { once: true });
  });

export class Account {
  /** the gateway's last word on this device */
  status: DeviceStatus | null = null;
  readonly file: Keeps;
  readonly url: string;
  /** what the owner's other devices call this one */
  private readonly label: () => string;
  /** what this is, to the person using it */
  private readonly here: 'computer' | 'browser';
  /** how many codes are out for another device to let this one in with */
  private asking = 0;
  /** it's on its way from one account to another */
  private moving = false;

  constructor(
    readonly kind: Exclude<DeviceKind, 'phone'>,
    { file, url = GATEWAY_URL, label, here = 'computer' }: { file: Keeps; url?: string | undefined; label: () => string; here?: 'computer' | 'browser' },
  ) {
    this.file = file;
    this.url = url;
    this.label = label;
    this.here = here;
  }

  /** What was kept for this gateway. A sign-in to another one is no use here. */
  private get kept(): Partial<Kept> {
    const k = this.file.read();
    return k.gateway === this.url ? k : k.device_id ? { device_id: k.device_id } : {};
  }
  get signedIn(): boolean {
    return !!this.kept.token;
  }
  /** "Private account ·7F3K", or the address of a login */
  get name(): string | null {
    return this.kept.name ?? null;
  }
  get hasStudyKey(): boolean {
    return !!this.kept.study_key;
  }
  /** The key to the study on the account. Null when this computer hasn't got it. Goes by the last `refresh`. */
  get studyKey(): string | null {
    return this.locked ? null : (this.kept.study_key ?? null);
  }
  /** This computer is on the account, and hasn't got the key to the study saved there. Goes by the last `refresh`. */
  get locked(): boolean {
    const there = this.status?.study_key;
    const { study_key } = this.kept;
    return this.signedIn && !!there && (!study_key || keyId(study_key) !== there);
  }
  /** Whether logging in is all it takes to open the study, on an account with a login. Null when there's no telling, or the gateway keeps no keys. Goes by the last `refresh`. */
  get keyCopy(): KeyCopy | null {
    return this.status?.key_copy ?? null;
  }
  /** Nobody could open this account again without this computer. With another device or a login on it, somebody still can. Goes by the last `refresh`. */
  get onlyWayIn(): boolean {
    const s = this.status;
    return this.signedIn && !!s?.owner && !s.other_phones && !s.logins;
  }

  private deviceId(): string {
    const { device_id } = this.file.read();
    if (device_id) return device_id;
    const id = `dev_${crypto.randomUUID().replaceAll('-', '')}`;
    this.file.write({ device_id: id });
    return id;
  }
  /** This computer, as an account knows it. */
  thisOne = (): LinkAsk => ({ device_id: this.deviceId(), device_label: this.label(), kind: this.kind });

  async api<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const { token } = this.kept;
    if (!token) throw new GatewayError(`This ${this.here} isn’t signed in.`, 401, 'signed_out');
    try {
      return await call<T>(this.url, method, path, { body, token, signal });
    } catch (e) {
      // only when it's still the one that was refused: another window may have just signed in again
      if (e instanceof GatewayError && e.status === 401 && this.kept.token === token) {
        // Being let in ends the token it had, and the new one may still be on its way. If this is something else, the next request finds out
        if (this.asking) throw new GatewayError(`This ${this.here} is being let in. Try again in a moment.`, 401, 'being_let_in');
        await studyLeft(this.whose);
        await this.forget();
        throw new GatewayError(`This ${this.here} was signed out from another device. Your study is still on it.`, 401, 'signed_out');
      }
      throw e;
    }
  }

  private async keep(a: AccountCreated): Promise<void> {
    // let in again for the key to the study, its agents here are still its agents. agentKey looks before it trusts them
    const same = this.name === a.user_display;
    const agents = same ? this.kept.agents : undefined;
    this.file.write({ gateway: this.url, token: a.device_token, name: a.user_display, study_key: undefined, agents });
    await this.fresh(same);
  }
  /** The account this computer is on, for telling later whose study is on it. */
  private get whose(): Whose {
    const { name = null, study_key } = this.kept;
    return { name, key_id: study_key ? keyId(study_key) : null };
  }
  /**
   * In on the account a login opens. The one this computer was on is told, and
   * `erase` ends it, which is for one nobody else could open.
   */
  async comeIn(a: AccountCreated, before: 'erase' | 'leave' = 'leave'): Promise<void> {
    const { token, agents, leaving = [] } = this.kept;
    this.moving = true;
    try {
      await this.changeHands(a.user_display, before === 'erase' || this.onlyWayIn);
      // let in again on the same account, that token has already stopped working, and telling it changes nothing
      if (token) this.file.write({ leaving: [...leaving, { token, before, ...(agents ? { agent: agents.id } : {}) }] });
      await this.keep(a);
    } finally {
      this.moving = false;
    }
    await this.finishLeaving();
  }
  /** Somebody else may be logging in than whoever used this computer before, so what was in another account doesn't come along to this one (packages/study, aside.ts). `alone`: nobody else could open the one it leaves, so nobody else's study is here. */
  private async changeHands(name: string, alone: boolean): Promise<void> {
    const { token, left_key } = this.kept;
    if (token && !alone) await studyLeft(this.whose);
    // it left before whose study it was got written down
    else if (left_key && !(await leftStudy())) await studyLeft({ name: null, key_id: keyId(left_key) });
    await settleStudy({ name, key_id: null });
  }
  /** Somebody logged out here, and this account was made on this computer since. What they left is theirs, so it's put away before anything here goes up, or an agent may read it. */
  private async leaveOutWhatWasLeft(): Promise<void> {
    if (await leftStudy()) await settleStudy(this.whose);
  }
  /** Tells the accounts this computer has moved on from. Whatever can't be told now is told the next time it's in touch. */
  private async finishLeaving(): Promise<void> {
    for (const { token, before, agent } of this.kept.leaving ?? []) {
      // a no is an answer too: that account is gone, or this computer already is from it
      const told = (method: string, path: string) =>
        call(this.url, method, path, { token }).then(
          () => true,
          (e: unknown) => e instanceof GatewayError && e.status !== null && e.status < 500 && e.status !== 429,
        );
      if (before === 'leave' && agent && !(await told('DELETE', `/app/v1/agents/${agent}`))) continue;
      if (!(await (before === 'erase' ? told('DELETE', '/app/v1/account') : told('POST', '/app/v1/unlink')))) continue;
      const rest = (this.kept.leaving ?? []).filter((l) => l.token !== token);
      this.file.write({ leaving: rest.length ? rest : undefined });
    }
  }
  /** Nothing remembered here is about the account this computer is on now. On the `same` one, the links it shares are still its links. */
  private async fresh(same = false): Promise<void> {
    this.status = null;
    await forgetSync();
    if (!same) await kvSet('sharedLinks', {});
    for (const [k, v] of [['syncOn', false], ['feedAt', 0], ['studySince', null], ['takedownsSince', null], ['agreedTo', null]] as const) await kvSet(k, v);
  }
  private async forget(): Promise<void> {
    this.file.write({ token: undefined, name: undefined, study_key: undefined, agents: undefined, left_key: undefined });
    await this.fresh();
  }

  // ------------------------------------------------------------------ getting in

  /** Makes a new private account, with this computer as its first device. Gives what it answers to, or null when there's one already. */
  async start(): Promise<string | null> {
    if (this.signedIn) return null;
    const made = await call<AccountCreated>(this.url, 'POST', '/app/v1/account', { body: this.thisOne() });
    await this.keep(made);
    return made.device_token;
  }
  /** Is this computer still on the account `start` made? */
  isOn(made: string): boolean {
    return this.kept.token === made;
  }
  /**
   * Erases an account `start` made, and only ever that one. By the time nothing
   * came of it, this computer may have joined another, here or in a terminal.
   */
  async takeBack(made: string): Promise<void> {
    if (!this.isOn(made)) return;
    await call(this.url, 'DELETE', '/app/v1/account', { token: made });
    if (this.isOn(made)) await this.forget();
  }

  /**
   * Something that needs an account, when it can be what starts one. If it comes
   * to nothing (null, or an error) an account made only for it goes away again,
   * so a mistyped code doesn't leave this computer on an account of its own.
   */
  async trying<T>(work: () => Promise<T | null>): Promise<T | null> {
    const made = await this.start();
    let got: T | null = null;
    try {
      return (got = await work());
    } finally {
      if (made && got === null) await this.takeBack(made).catch(() => undefined);
    }
  }

  /**
   * Asks to be let in by another device: show the code, then wait for the
   * answer. It's how to join the account there, and how a computer that logged
   * in gets the key to its study. It stays on the account it's on meanwhile.
   */
  async ask(signal?: AbortSignal): Promise<Asking> {
    const pair = newPair();
    const ask: LinkAsk = { ...this.thisOne(), public_key: pair.public };
    const at = await call<LinkStart>(this.url, 'POST', '/app/v1/link/start', { body: ask, signal });
    const until = Date.now() + at.expires_in * 1000;
    const answer = (async () => {
      while (Date.now() < until) {
        await wait(at.interval * 1000, signal);
        const r = await call<LinkPoll>(this.url, 'POST', '/app/v1/link/poll', { body: { code: at.code, poll_token: at.poll_token }, signal }).catch((e: unknown) => {
          if (signal?.aborted) throw e;
          return { status: 'pending' } as const; // the network blinked
        });
        if (r.status === 'denied' || r.status === 'expired') return r.status;
        if (r.status !== 'approved') continue;
        await this.comeIn(r);
        if (r.sealed_key) {
          try {
            const study_key = takeOver(r.sealed_key, pair.secret);
            await backAgain({ name: r.user_display, key_id: keyId(study_key) });
            this.file.write({ study_key });
            await kvSet('syncOn', true);
            await this.saySaving(true);
          } catch {
            // not a key this computer can open: it's in, without the study
          }
        }
        return 'in' as const;
      }
      return 'expired' as const;
    })();
    this.asking++;
    // also when it's stopped before anyone asked for it
    void answer.catch(() => undefined).then(() => this.asking--);
    return { code: at.code, url: at.verification_url, answer };
  }

  // ------------------------------------------------------------------ devices

  async refresh(signal?: AbortSignal): Promise<DeviceStatus> {
    const { token } = this.kept;
    const status = await this.api<DeviceStatus>('GET', '/app/v1/status', undefined, signal);
    // it's about an account this computer has moved on from
    if (this.kept.token !== token) return this.refresh(signal);
    this.status = status;
    // with a login, an account goes by its address
    if (this.status.user_display && this.status.user_display !== this.name) this.file.write({ name: this.status.user_display });
    await backAgain({ name: this.name, key_id: this.status.study_key ?? null });
    await kvSet('agreedTo', this.status.consent ? (this.status.consent_text ?? 'earlier') : null);
    const { left_key } = this.kept;
    if (left_key && this.status.study_key) {
      this.file.write({ left_key: undefined });
      if (this.locked && keyId(left_key) === this.status.study_key) await this.takeKey(left_key);
    }
    await this.passKey(signal);
    if (this.kept.token !== token) return this.refresh(signal);
    // It's one switch for all of them: turned on again elsewhere, it's on here too.
    if (this.status.sync && this.hasStudyKey && !this.locked && !(await this.syncOn())) await kvSet('syncOn', true);
    await this.finishLeaving();
    return this.status;
  }
  /**
   * What makes logging in all it takes. Logged in and locked here, this computer
   * asks for the key, and with the key here and a yes to the gateway keeping it,
   * it sends it. Whatever can't be done now is done the next time.
   */
  private async passKey(signal?: AbortSignal): Promise<void> {
    const { token } = this.kept;
    const s = this.status;
    if (!s?.study_key || !s.logins) return;
    try {
      if (this.locked && s.key_copy === 'here') {
        const { key } = await this.api<StudyKey>('GET', '/app/v1/study-key', undefined, signal);
        // this computer may be on another account by now, or the study started again with a new key
        if (this.kept.token === token && this.locked && keyId(key) === s.study_key) await this.takeKey(key);
      } else if (s.key_copy === 'send' && this.studyKey) {
        await this.api('PUT', '/app/v1/study-key', { key: this.studyKey, by_itself: true } satisfies StudyKeyPush, signal);
        if (this.status === s) this.status = { ...s, key_copy: 'login' };
      }
    } catch (e) {
      if (!(e instanceof GatewayError) || e.code === 'signed_out') throw e;
    }
  }
  /** Your answer to whether logging in opens your study. With a no, the gateway erases its copy of the key, and only your devices have it. */
  async openByLogin(on: boolean): Promise<void> {
    if (on) {
      const key = this.studyKey;
      if (!key || !this.status?.study_key) throw new GatewayError(`The key to your study isn’t on this ${this.here}.`, 409, 'sync_off');
      await this.api('PUT', '/app/v1/study-key', { key } satisfies StudyKeyPush);
    } else await this.api('DELETE', '/app/v1/study-key');
    if (this.status) this.status = { ...this.status, key_copy: on ? 'login' : 'mine' };
    // it's done, whether or not the account can be asked about it now
    await this.refresh().catch(() => undefined);
  }
  devices = async (): Promise<OwnDevice[]> => (await this.api<{ devices: OwnDevice[] }>('GET', '/app/v1/devices')).devices;
  signOutDevice = (id: string) => this.api('DELETE', `/app/v1/devices/${id}`);

  /** What's showing this code. A computer can be what starts an account, so ask inside `trying`. */
  async whoIsAsking(code: string): Promise<LinkRequest> {
    return this.api<LinkRequest>('GET', `/app/v1/link?code=${encodeURIComponent(code)}`);
  }
  async letIn(code: string, who: LinkRequest, study: boolean): Promise<void> {
    let sealed_key: string | undefined;
    if (study && who.public_key) {
      await this.turnOnSync(); // the study first, so it's there when the new one asks
      sealed_key = handOver(this.kept.study_key!, who.public_key);
    }
    await this.api('POST', '/app/v1/link/approve', { code, ...(sealed_key ? { sealed_key } : {}) });
  }

  /** Everything in the account, here on this computer. Throws when some of it couldn't come, and then the account mustn't be erased. One that's locked here couldn't: a recovery code may still open it. */
  async bringHere(): Promise<void> {
    await this.refresh();
    await this.hear(0);
    const locked = new GatewayError(STILL_LOCKED, 409, 'other_key');
    if (this.locked) throw locked;
    if (!(await this.syncOn())) return;
    await this.exchange().catch((e) => {
      const code = e instanceof GatewayError ? e.code : null;
      if (code === 'other_key') throw locked;
      // it takes before it sends, so with no room up there it's all here. Turned off, there's nothing up there
      if (code !== 'full' && code !== 'sync_off') throw e;
    });
  }

  /** The ways into this account, besides its devices. */
  logins = async (): Promise<Login[]> => (await this.api<{ logins: Login[] }>('GET', '/app/v1/logins')).logins;
  async removeLogin(id: string): Promise<void> {
    await this.api('DELETE', `/app/v1/logins/${id}`);
    await this.refresh();
  }

  /** Is everything here in the account too, and could you open it again without this device? Throws when it isn't so, or can't be told, and then nothing here may be erased. */
  async savedThere(): Promise<void> {
    const key = (await this.syncOn()) ? this.studyKey : null;
    if (!key) throw new GatewayError('Your study isn’t being saved to your account.', 409, 'sync_off');
    await this.exchange();
    // another of your devices may never have been given the key, so only a login that gives it counts, or the code you wrote down
    const { recovery_at, logins } = await this.refresh();
    const byLogin = !!logins && (this.keyCopy === 'here' || this.keyCopy === 'login');
    if (!(byLogin || recovery_at) || !(await this.syncOn())) throw new GatewayError(`Without a recovery code, nothing but this ${this.here} may be able to open what’s saved in your account.`, 409, 'only_key');
    if (!(await everythingSent(key))) throw new GatewayError('Some of what’s here was too big to save to your account.', 409, 'not_all_there');
  }

  /** Takes this computer off the account. What's on it stays, and so does the key to it, for logging in again, unless another device had signed this one out. `clear` when what's here is about to be erased. */
  async leave({ clear = false }: { clear?: boolean } = {}): Promise<void> {
    // somebody may have been counting on a device or a login that has gone since
    if (!clear) await this.refresh().catch(() => undefined);
    if (!clear && this.onlyWayIn) throw new GatewayError(`Nothing else opens this account any more, so once this ${this.here} leaves it, nobody can. Delete it instead, or add a login first.`, 409, 'only_way_in');
    const left_key = (!clear && this.studyKey) || undefined;
    if (this.kept.agents) await this.api('DELETE', `/app/v1/agents/${this.kept.agents.id}`).catch(() => undefined);
    // offline, it still lets go here; another device can sign this one out
    await this.api('POST', '/app/v1/unlink', {}).catch(() => undefined);
    // it's gone when that was answered with a no, and then this was said already
    if (!clear && this.signedIn) await studyLeft(this.whose);
    await this.forget();
    if (left_key) this.file.write({ left_key });
  }
  /** Erases everything the gateway holds and signs everything out. What's on each device stays. */
  async deleteAccount(): Promise<void> {
    await this.api('DELETE', '/app/v1/account');
    await this.forget();
  }

  // ------------------------------------------------------------------ keeping in step

  syncOn = async (): Promise<boolean> => this.signedIn && this.hasStudyKey && !!(await kvGet<boolean>('syncOn'));

  /** You turned saving off yourself, so logging in doesn't turn it on again. Leaving an account stops it too, and says nothing about the next one. */
  saidNo = async (): Promise<boolean> => !!(await kvGet<boolean>('savingOff'));
  saySaving = (on: boolean): Promise<void> => kvSet('savingOff', !on);

  /** `start`: begin a copy when there's none. `byItself`: only because that's the default. */
  private async exchange({ start = false, byItself = false, signal }: { start?: boolean; byItself?: boolean; signal?: AbortSignal } = {}): Promise<{ got: number; sent: number }> {
    const { token, study_key } = this.kept;
    /** This computer may have logged in to another account meanwhile. Nothing goes from one to the other, and what the old one says isn't about this one. */
    const same = () => {
      if (this.moving || this.kept.token !== token) throw new GatewayError(`This ${this.here} is on another account now.`, null);
    };
    const send = async (push: SyncPush): Promise<SyncPage> => {
      same();
      const page = await this.api<SyncPage>('POST', '/app/v1/sync', push, signal);
      same();
      return page;
    };
    try {
      return await syncNow(study_key!, send, { start, byItself });
    } catch (e) {
      // turned off from another device, or started again there with a new key. Which key it is now says whether it's locked here
      if (this.kept.token === token && e instanceof GatewayError && (e.code === 'sync_off' || e.code === 'other_key')) {
        await kvSet('syncOn', false);
        if (e.code === 'sync_off') await this.saySaving(false);
        if (!start) await this.refresh(signal).catch(() => undefined);
      }
      throw e;
    }
  }

  /** `byItself`: nobody asked for it just now, so a no from another of your devices stands, and it throws `sync_off`. */
  async turnOnSync(byItself = false): Promise<void> {
    await this.start();
    await this.leaveOutWhatWasLeft();
    const had = this.hasStudyKey;
    if (!had) this.file.write({ study_key: newKey() });
    try {
      await this.exchange({ start: true, byItself });
    } catch (e) {
      // the copy up there is locked with a key this computer doesn't have, or there isn't to be one: a key made just now is no use
      if (!had && e instanceof GatewayError && (e.code === 'other_key' || e.code === 'sync_off')) this.file.write({ study_key: undefined });
      throw e;
    }
    await kvSet('syncOn', true);
    await this.saySaving(true);
    // there's a study to keep the key of now
    if (this.status?.study_key !== keyId(this.kept.study_key!)) await this.refresh().catch(() => undefined);
  }
  /** This computer has the key now, so what's saved comes down with the next step, and what's here goes up. */
  private async takeKey(key: string): Promise<void> {
    await forgetSync();
    this.file.write({ study_key: key });
    await kvSet('syncOn', true);
    await this.saySaving(true);
  }
  /** Opens a locked study with the code you wrote down. False when it isn't the one. */
  async openWithRecovery(typed: string): Promise<boolean> {
    const box = await this.api<RecoveryBox>('GET', '/app/v1/recovery');
    const key = openWithCode(box.box, typed);
    if (!key || keyId(key) !== box.key_id) return false;
    await this.takeKey(key);
    return true;
  }
  /** A recovery code to show, and what makes it count. Until then an earlier one still works. */
  async makeRecoveryCode(): Promise<{ code: string; keep: () => Promise<void> }> {
    const { study_key } = this.kept;
    if (!study_key || !(await this.syncOn())) throw new GatewayError('Your study has to be saved to your account first.', 409, 'sync_off');
    const code = newRecoveryCode();
    return {
      code,
      keep: async () => {
        await this.api('PUT', '/app/v1/recovery', { key_id: keyId(study_key), box: lockWithCode(study_key, code) } satisfies RecoveryBox);
        await this.refresh();
      },
    };
  }
  /** Nobody can open it any more, so it's erased, and what's on this computer starts a new one. False when that couldn't start yet. Throws, with nothing erased, when it couldn't be. */
  async startAgain(): Promise<boolean> {
    await this.api('DELETE', '/app/v1/sync?again=1');
    this.file.write({ study_key: undefined });
    await forgetSync();
    const saved = await this.turnOnSync().then(() => true, () => false);
    await this.refresh().catch(() => undefined);
    return saved;
  }

  /** Erases the gateway's copy, and stops on every device. What's on each of them stays. */
  async turnOffSync(): Promise<void> {
    await this.api('DELETE', '/app/v1/sync');
    await kvSet('syncOn', false);
    await this.saySaving(false);
    await forgetSync();
  }

  /**
   * Takes what your other devices changed and what your agents saved, and sends
   * what changed here. Does nothing when this computer isn't signed in. Throws
   * when the gateway can't be reached; trying again later is safe.
   */
  async step(signal?: AbortSignal): Promise<Step> {
    if (!this.signedIn) return { got: 0, sent: 0, arrived: [] };
    const arrived = (await this.hear(0, signal)).arrived;
    const moved = (await this.syncOn()) ? await this.exchange({ signal }) : { got: 0, sent: 0 };
    await this.tellAgents({ signal });
    return { ...moved, arrived };
  }

  /**
   * One round of the feed. The gateway holds it for up to `seconds` when there's
   * no news. With `open` this device can also be asked to open something: it's the
   * id of what it has heard of, and empty when that's nothing.
   */
  async hear(seconds: number, signal?: AbortSignal, open?: string): Promise<{ arrived: Arrival[]; synced: boolean; feed: Feed }> {
    const arrived: Arrival[] = [];
    let after = await feedPlace();
    for (;;) {
      const synced = (await this.syncOn()) ? ((await kvGet<{ rev: number } | null>('syncAt'))?.rev ?? 0) : null;
      const feed = await this.api<Feed>('GET', `/app/v1/feed?after=${Number.MAX_SAFE_INTEGER}&changes_after=${after}${synced === null ? '' : `&sync_after=${synced}`}${open === undefined ? '' : `&open=${open}`}&wait=${seconds}`, undefined, signal);
      const more = synced !== null && feed.sync > synced;
      arrived.push(...(await takeChanges(feed.changes, more ? () => this.exchange({ signal }) : null)));
      after = feed.rev;
      await kvSet('feedAt', after);
      if (feed.changes.length >= 100) {
        seconds = 0;
        continue;
      }
      if (more && seconds) await this.exchange({ signal });
      return { arrived, synced: more, feed };
    }
  }

  /**
   * Keeps the copy agents read from up to date with changes made here. Nothing
   * you wrote goes up without your consent and an agent to read it, and what
   * you've hidden or deleted is always taken down.
   */
  async tellAgents({ first = false, signal }: { first?: boolean; signal?: AbortSignal } = {}): Promise<void> {
    const { consent } = this.status ?? (await this.refresh(signal));
    const all = consent && (first || (await this.agents(signal)).length > 0);
    const mark = all ? 'studySince' : 'takedownsSince';
    const now = Date.now();
    const last = (await kvGet<number | null>(mark)) ?? null;
    // a clock that was set back would otherwise hide every edit until it caught up
    const since = last !== null && last > now ? 0 : last;
    const records = await (all ? collectStudy(since, now) : collectTakedowns(since ?? 0));
    for (const b of batches(records)) await this.sendStudy(b, signal);
    await sentUpTo(mark, last, now);
  }
  private async sendStudy(records: StudyRecord[], signal?: AbortSignal): Promise<void> {
    try {
      await this.api('POST', '/app/v1/study', { records }, signal);
    } catch (e) {
      if (!(e instanceof GatewayError) || e.status !== 400) throw e;
      if (records.length === 1) return; // one record it won't take mustn't hold up the rest
      for (const r of records) await this.sendStudy([r], signal);
    }
  }

  // ------------------------------------------------------------------ agents

  agents = async (signal?: AbortSignal): Promise<ConnectedAgent[]> => (await this.api<{ agents: ConnectedAgent[] }>('GET', '/app/v1/agents', undefined, signal)).agents;
  patchAgent = async (id: string, p: AgentPatch): Promise<ConnectedAgent> => (await this.api<{ agent: ConnectedAgent }>('PATCH', `/app/v1/agents/${id}`, p)).agent;
  disconnectAgent = (id: string) => this.api('DELETE', `/app/v1/agents/${id}`);
  /** What this device does with what an agent asked to have open. */
  answerOpening = (id: string, how: OpenAnswer['how']): Promise<OpenAnswered> => this.api<OpenAnswered>('POST', '/app/v1/opening', { id, how } satisfies OpenAnswer);
  request = (code: string): Promise<ConnectRequest> => this.api<ConnectRequest>('GET', `/app/v1/connect?code=${encodeURIComponent(code)}`);
  decide = (d: ConnectDecision) => this.api('POST', '/app/v1/connect', d);
  /** What agents did lately, newest first. Commands only: never what was asked or answered. */
  activity = async (): Promise<ActivityEvent[]> => (await this.api<Feed>('GET', `/app/v1/feed?after=0&changes_after=${Number.MAX_SAFE_INTEGER}&wait=0`)).activity;
  pending = async (): Promise<PendingItem[]> => (await this.api<{ items: PendingItem[] }>('GET', '/app/v1/pending')).items;
  act = (id: string, action: ItemAction) => this.api('POST', `/app/v1/items/${id}`, { action });

  /** Yes or no to agents reading what you've written, for the whole account. */
  async consent(granted: boolean): Promise<void> {
    if (granted) await this.leaveOutWhatWasLeft();
    await this.api('PUT', '/app/v1/consent', { granted, text_version: granted ? CONSENT_TEXT_VERSION : 'withdrawn', at: Date.now() } satisfies ConsentUpdate);
    const agreedTo = granted ? CONSENT_TEXT_VERSION : null;
    if (this.status) this.status = { ...this.status, consent: granted, consent_text: agreedTo };
    await kvSet('agreedTo', agreedTo);
    // given again, it starts with nothing up there
    await kvSet('studySince', null);
  }

  /** Whether a report an agent shows is kept by itself, for the whole account. */
  async keepReports(on: boolean): Promise<void> {
    await this.api('PUT', '/app/v1/settings', { keep_reports: on } satisfies AccountSettings);
    if (this.status) this.status = { ...this.status, keep_reports: on };
  }

  /** What was agreed to said prayers start hidden, so here they do too. */
  prayersHidden = async (): Promise<boolean> => prayersStartHidden(await kvGet<string | null>('agreedTo'));

  /** The key for the agents this computer runs. Made once; they show up on your phone as one agent, with the same switches as any other. */
  async agentKey(): Promise<string> {
    const { agents } = this.kept;
    if (agents && (await this.agents()).some((a) => a.id === agents.id)) return agents.token;
    const made = await this.api<AgentMade>('POST', '/app/v1/agents', { name: `Agents on this ${this.label()}` });
    this.file.write({ agents: { id: made.agent.id, token: made.token } });
    return made.token;
  }
  /** Which of the account's agents are the ones this computer runs, once they've been let in. */
  get ownAgents(): string | null {
    return this.kept.agents?.id ?? null;
  }
  /** The address agents connect to. */
  get mcpUrl(): string {
    return `${this.url}/mcp`;
  }
}
