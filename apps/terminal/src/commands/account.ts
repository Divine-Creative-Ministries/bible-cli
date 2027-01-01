/** One study on everything you use: your devices, keeping them in step, and leaving. Getting in is login.ts. */
import type { LinkRequest } from '@bible-cli/api-schema';
import { GatewayError, trouble, type Step } from '@bible-cli/account';
import { deviceWords, keyIsKept, leftStudy, notesTooLong, otherDevices } from '@bible-cli/study';
import { staysHere } from '@bible-cli/study/tooLong';
import { account } from '../home.ts';
import { stopLinks } from '../links.ts';
import { json, paint, pair, para, say } from '../look/print.ts';
import { width } from '../look/width.ts';
import { count, list, since, tidyCode } from '../words.ts';
import { pick, Problem, read } from './args.ts';
import { bringIt, recoveryCode, sayAside, studyKey, unlock } from './login.ts';
import { yes, yesAfterAll } from './prompt.ts';

export function needAccount(): void {
  if (!account.signedIn) throw new Problem('This computer isn’t on an account yet. bible login gets it on yours, and bible login --new starts one here.');
}
export async function logout(args: string[]): Promise<void> {
  const { values } = read(args, { yes: { type: 'boolean', short: 'y' }, 'delete-account': { type: 'boolean' } });
  needAccount();
  const s = await account.refresh();
  const last = account.onlyWayIn;
  const erase = last || values['delete-account'];
  if (erase && !s.owner) throw new Problem('Only a device that can let agents in can delete the account.');
  if (erase) {
    if (last) para(`Nothing else opens ${account.name}, so leaving it deletes it.`);
    else if (s.other_phones) para(`${account.name} is on ${otherDevices(s.other_phones)} too. Deleting it signs all of them out.`);
    para(`Every agent is signed out, and everything Bible CLI keeps for you is erased${s.logins ? ', logins included' : ''}. What’s on each device stays there.`);
  } else {
    para(`This computer stops getting your study and what your agents save. What’s already on it stays.${s.logins ? ' You can log back in.' : ''} If somebody else logs in here, your study is put away until you do.`);
    // no phone's backup has it, and there'd be nobody left to ask
    if (s.study_key && !account.locked && !s.other_phones && !s.recovery_at && !(s.logins && keyIsKept(s.key_copy))) para('This computer has the only key to the study saved there, and there’s no recovery code. It keeps the key for when you log in here again. To open your study anywhere else, make a code first: bible sync recovery-code');
  }
  say();
  if (!(await yes(erase ? 'Delete the account?' : 'Leave the account?', values.yes))) return say('Nothing was changed.');
  if (erase) {
    // it says what's here stays here, so what's still up there comes down first
    const problem = await account.bringHere().then(() => null, trouble);
    if (problem !== null) {
      para(`Some of it isn’t on this computer yet. ${problem} If you delete the account now, whatever hasn’t come down is gone for good.`);
      if (!(await yesAfterAll('Delete it anyway?'))) return say('Nothing was changed.');
    }
  }
  await (erase ? account.deleteAccount() : account.leave());
  say(erase ? 'Deleted.' : 'This computer has left the account.');
}

const NO_KEY = 'Your other devices already share a study, and this computer hasn’t got the key to it. Open it with bible sync unlock';
const problemOf = (e: unknown): never => {
  if (e instanceof GatewayError && e.status === 404) throw new Problem('Nothing is showing that code. Codes last ten minutes, so check it or get a new one.');
  if (e instanceof GatewayError && e.code === 'other_key') throw new Problem(NO_KEY);
  throw e;
};

/** Says what's asking and what it would get, and lets it in on a yes. */
async function letIn(who: LinkRequest, code: string, wanted: boolean, already: boolean): Promise<boolean> {
  const study = wanted && !!who.public_key;
  say(`${paint(`Let ${who.device_label} in?`, 'bold')} ${paint(`${deviceWords(who.kind, who.device_label).on}, showing ${code}`, 'dim')}`);
  para(study ? 'Your highlights, notes, questions, plans, reports and history will be on both, hidden notes and prayers too. It’s all locked before it leaves this computer.' : 'It gets your agents and what they save, and not the rest of your study.');
  para('Only do this for a device of your own that’s in front of you. It will be able to add or remove agents and devices.');
  say();
  if (!(await yes('Let it in?', already))) return false;
  await account.letIn(code, who, study).catch(problemOf);
  return true;
}

export async function devices(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { yes: { type: 'boolean', short: 'y' }, study: { type: 'boolean', default: true } });
  const [what, which] = positionals;
  if (what === 'add') {
    const code = tidyCode(positionals.slice(1).join(''));
    if (code.length !== 9) {
      say('Get a code on the new device, then type it here: bible devices add K7QF-2M9X');
      say();
      say('On a phone, a computer or in a browser: choose Log in, then “Use another device instead”.');
      return say('In a terminal: type “bible login device”.');
    }
    const who = await account.trying(async () => {
      const it: LinkRequest = await account.whoIsAsking(code).catch(problemOf);
      return (await letIn(it, code, !!values.study, !!values.yes)) ? it : null;
    });
    return say(who ? `${who.device_label} is in.` : 'Nothing was changed.');
  }
  if (what && what !== 'remove') throw new Problem(`bible devices doesn’t know “${what}”. It has add and remove.`);
  needAccount();
  const [all] = await Promise.all([account.devices(), account.refresh()]);
  if (what === 'remove') {
    const d = pick(all, which, 'device');
    if (d.this_one) throw new Problem('That’s this computer. Take it off the account with bible logout');
    say(`${paint(`Sign out “${d.label}”?`, 'bold')} It stops getting your study and what your agents save. What’s already on it stays there.`);
    say();
    if (!(await yes('Sign it out?', values.yes))) return say('Nothing was changed.');
    await account.signOutDevice(d.device_id);
    return say('Signed out.');
  }
  const on = await account.syncOn();
  if (values.json) return json({ account: account.name, in_step: on, devices: all.map(({ device_id: _, ...d }) => d) });
  say();
  say(paint(account.name ?? 'Your account', 'bold'));
  say();
  const col = Math.max(...all.map((d) => width(d.label))) + 3;
  all.forEach((d, i) => say(`${paint(String(i + 1).padEnd(3), 'ref')}${d.label}${' '.repeat(col - width(d.label))}${paint([deviceWords(d.kind, d.label).is, d.this_one ? 'this one' : d.last_seen_at ? `seen ${since(d.last_seen_at)}` : ''].filter(Boolean).join(' · '), 'dim')}`));
  say();
  say(on ? 'Your study is in step on this computer.' : account.locked ? LOCKED : 'Your study isn’t being kept in step on this computer. Turn that on with bible sync on');
  say();
  pair('Let another one in', 'bible devices add CODE');
  if (all.length > 1) pair('Sign one out', `bible devices remove ${all.findIndex((d) => !d.this_one) + 1}`);
}

const LOCKED = 'Your study is still locked on this computer. Open it with bible sync unlock';
export async function sync(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { yes: { type: 'boolean', short: 'y' } });
  const [what] = positionals;
  if (what === 'on') {
    const left = !!(await leftStudy());
    await account.turnOnSync().catch(problemOf);
    say('On. Every device on your account that has your study’s key keeps in step from now on.');
    if (left) await sayAside();
    return;
  }
  if (what === 'bring-along') return bringIt(positionals[1], !!values.yes);
  needAccount();
  if (what === 'off') {
    if (!(await account.syncOn())) return say('It’s already off here.');
    para('This stops on all of your devices, and the locked copy Bible CLI passes between them is erased. Each one keeps what it has.');
    say();
    if (!(await yes('Stop keeping them in step?', values.yes))) return say('Nothing was changed.');
    await account.turnOffSync();
    return say('Off.');
  }
  await account.refresh();
  if (what === 'unlock') return unlock();
  if (what === 'recovery-code') return recoveryCode(!!values.yes);
  if (what === 'key') return studyKey(positionals[1], !!values.yes);
  if (what) throw new Problem(`bible sync doesn’t know “${what}”. It has on, off, unlock, key, recovery-code and bring-along.`);
  // another device may have turned it off, or started again, since the last time. This is where it's found out, and it's no failure
  const s: Step = await account.step().catch(async (e) => ((await account.syncOn()) ? problemOf(e) : account.step().catch(problemOf)));
  const [on, long, open] = [await account.syncOn(), await notesTooLong(), await stopLinks(6000)];
  if (values.json) return json({ in_step: on, locked: account.locked, got: s.got, sent: s.sent, from_agents: s.arrived.length, too_long: on ? long : [] });
  if (account.locked) return say(LOCKED);
  if (!on) return say('Your study isn’t being kept in step on this computer. Turn that on with bible sync on');
  const parts = [s.got ? `${count(s.got, 'change')} came in` : '', s.sent ? `${count(s.sent, 'change')} went out` : '', s.arrived.length ? `${count(s.arrived.length, 'thing')} from your agents` : ''].filter(Boolean);
  say(`${long.length ? 'Everything else is in step.' : 'In step.'} ${parts.length ? `${list(parts)}.` : 'Nothing new.'}`);
  if (long.length) para(staysHere(long));
  if (open) para(open);
}
