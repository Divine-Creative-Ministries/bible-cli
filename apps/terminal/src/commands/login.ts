/**
 * Getting this computer in: by a login, or by a code on another device. And what
 * opens the study once it's in, where that takes more than a login.
 */
import type { LoginStart } from '@bible-cli/api-schema';
import { COMPUTER_WAYS, emailCode, GatewayError, inBrowser, loginWays, trouble, withCode, type ComputerWay, type Outcome } from '@bible-cli/account';
import { allHighlights, bringAlong, CODE_STILL_GOOD, isAddress, KEY_OFF, KEY_SWITCH, listNotes, listPlans, listQuestions, listResearch, loginLine, NOW_OPENS, opensByLogin, putAwayHere, since, WAY, weAsk, whoCanOpen, whyLocked } from '@bible-cli/study';
import { browse } from '../browse.ts';
import { account } from '../home.ts';
import { flush, flushForYou, paint, pair, para, room, say } from '../look/print.ts';
import { qr } from '../look/qr.ts';
import { count, list } from '../words.ts';
import { pick, Problem, read } from './args.ts';
import { given } from './connect.ts';
import { menu } from './menu.ts';
import { tell } from '../step.ts';
import { choose, here, NEEDS_YOU, type, typed, yes } from './prompt.ts';

async function whatsHere(): Promise<string> {
  const [h, n, q, p, r] = await Promise.all([allHighlights(), listNotes(), listQuestions(), listPlans(), listResearch()]);
  const parts = [
    [h.length, 'highlight'], [n.length, 'note'], [q.inbox.length + q.researching.length + q.answered.length, 'question'], [p.length, 'plan'], [r.length, 'report'],
  ] as const;
  return list(parts.filter(([n]) => n).map(([n, what]) => count(n, what)));
}
async function bringStudy(): Promise<void> {
  flush();
  await account.step();
  const now = await whatsHere();
  para(now ? `Your study is here: ${now}. What changes on one device shows up on the others.` : 'It’s in step with your other devices now.');
}

export async function login(args: string[]): Promise<void> {
  const before = account.signedIn;
  await getIn(args);
  if (before || !account.signedIn || !Object.keys(await given()).length) return;
  say();
  pair('Your agents here can have your study too', 'bible agents connect');
}
/** The same, without a word about what's next. */
export async function getIn(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { new: { type: 'boolean' }, yes: { type: 'boolean', short: 'y' } });
  const [how, which] = positionals;
  const way = COMPUTER_WAYS.find((w) => w === how);
  if (how && !way && how !== 'device' && how !== 'remove') throw new Problem(`bible login doesn’t know “${how}”. It has email, google, apple, device and remove.`);
  if (account.signedIn) {
    // it may have been signed out from another device since
    try {
      await account.refresh();
    } catch (e) {
      if (!(e instanceof GatewayError) || e.code !== 'signed_out') throw e;
    }
  }
  if (how === 'remove') return remove(which, !!values.yes);
  if (way) return logIn(way, which, !!values.yes);
  if (account.signedIn) return already();
  if (values.new) {
    await account.start();
    await account.turnOnSync();
    say(`Done. This computer is on a new account, ${paint(account.name!, 'bold')}.`);
    await sayAside();
    say();
    para(`A device that’s in lets the next one in: get a code on your phone (Log in, then “${OTHER}”), then type it here. A login gets you back in if you lose this computer.`);
    say();
    pair('Let your phone in', 'bible devices add CODE');
    return pair('Add a login', 'bible login email');
  }
  // nobody to ask in a script, and a code can be read from its output
  const ways = how || !process.stdin.isTTY || !process.stdout.isTTY ? [] : await loginWays(account);
  if (!ways.length) return byCode();
  say();
  say(paint('Log in', 'bold'));
  para('Your study comes with you, on every device you log in on.');
  say();
  const picked = await menu([...ways.map((w) => ({ name: WAY[w] })), { name: OTHER }]);
  if (picked === null) return say('Nothing was changed.');
  const to = ways[picked];
  if (!to) return byCode();
  say();
  await logIn(to, undefined, !!values.yes);
}
/** What the other apps call it too. */
export const OTHER = 'Use another device instead';

/** On an account already: which one, and the ways into it. */
async function already(): Promise<void> {
  say(`This computer is already on ${account.name}.`);
  const all = account.status?.logins ? await account.logins() : [];
  if (all.length) {
    say();
    say(paint('Logins that open it', 'bold'));
    all.forEach((l, i) => say(`${paint(String(i + 1).padEnd(3), 'ref')}${WAY[l.way]}  ${paint(loginLine(l), 'dim')}`));
  }
  say();
  if (account.locked) pair('Open your study', 'bible sync unlock');
  pair(all.length ? 'Add another login' : 'Add a login', 'bible login email, google or apple');
  if (all.length) pair('Take one off', 'bible login remove 1');
  pair('See your devices', 'bible devices');
  pair('Leave this account', 'bible logout');
}

async function remove(which: string | undefined, already: boolean): Promise<void> {
  if (!account.signedIn) throw new Problem('This computer isn’t on an account, so there’s no login to take off.');
  const all = await account.logins();
  const l = pick(all, which, 'login');
  say(paint(`Remove ${l.way === 'email' ? l.name : WAY[l.way]}?`, 'bold'));
  para(`It stops opening your account.${all.length === 1 && !account.status?.other_phones ? ' It’s your only login, so if you lose this computer, there’s no way back in.' : ''}`);
  say();
  if (!(await yes('Remove it?', already))) return say('Nothing was changed.');
  await account.removeLogin(l.id);
  say('Removed.');
}

// ------------------------------------------------------------ with a login

async function logIn(way: ComputerWay, address: string | undefined, already: boolean): Promise<void> {
  const ways = await loginWays(account);
  if (!ways.includes(way)) throw new Problem(ways.length ? `Logging in with ${way === 'email' ? 'an emailed code' : WAY[way]} isn’t ready yet. There’s ${list(ways.map((w) => `bible login ${w}`))}.` : 'Logging in isn’t ready yet. Your devices can still let each other in, with bible login.');
  const locked = account.locked;
  para(weAsk('with bible sync key'));
  say();
  let o = way === 'email' ? await byEmail(address) : await byBrowser(way);
  while (o && 'yes' in o) {
    say();
    const whose = o.name ?? 'That login';
    if (o.is === 'unknown') {
      say(paint('There’s no account with that.', 'bold'));
      para(`Nobody has logged in with ${o.name ?? 'that login'} before. If you used another one last time, try that.`);
    } else {
      say(paint('That one has its own account.', 'bold'));
      para(`${whose} already opens a different Bible CLI account. ${account.onlyWayIn ? 'If you use it on this computer, what you’ve written here goes along.' : 'If you use it, your study from this account is put away on this computer until you log in to this one again.'} Agents connected to the account you leave need connecting again.`);
    }
    say();
    if (!(await yes(o.is === 'unknown' ? 'Start a new account with it?' : 'Use that account?', already))) return say('Nothing was changed.');
    flush();
    o = await o.yes();
  }
  say();
  if (!o) return say('Nothing was changed.');
  if (o.is === 'added') {
    if (locked && !account.locked) {
      say('Your study is open.');
      return bringStudy();
    }
    say(`Added. ${paint(o.login.name ?? WAY[o.login.way], 'bold')} opens this account from now on, on any phone or computer.`);
    return nowWhat();
  }
  if (o.made) {
    say(`You’re logged in. This computer is on a new account, ${paint(account.name!, 'bold')}.`);
    await sayAside();
    return nowWhat();
  }
  say(`Welcome back. This computer is in, on ${paint(account.name!, 'bold')}.`);
  await sayAside();
  if (account.locked) return unlock();
  if (!(await account.syncOn())) return notSaved();
  await bringStudy();
  await askOnce(already);
}
/** What was here before somebody else logged in. */
export async function sayAside(): Promise<void> {
  const [a, ...more] = await putAwayHere();
  if (!a) return;
  say();
  para(`${a.name ? `The study of ${a.name}` : 'The study that was here before'} is put away on this computer until ${a.name ? 'that account logs in' : 'its account logs in'} again.${more.length ? ` So ${more.length === 1 ? 'is' : 'are'} ${count(more.length, 'other')}.` : ''}`);
  pair('If it’s yours too', 'bible sync bring-along');
}
/** `bible sync bring-along`: a study that was put away here joins the one that's open. */
export async function bringIt(which: string | undefined, already: boolean): Promise<void> {
  const all = await putAwayHere();
  if (!all.length) return say('No other study is put away on this computer.');
  if (all.length > 1 && !which) {
    all.forEach((a, i) => say(`${paint(String(i + 1).padEnd(3), 'ref')}${a.name ?? 'From before'}  ${paint(`${count(a.notes, 'note')}, ${count(a.highlights, 'highlight')}`, 'dim')}`));
    return pair('Bring one along', 'bible sync bring-along 1');
  }
  const a = pick(all, which ?? '1', 'study');
  say(paint(`Bring ${a.name ? `the study of ${a.name}` : 'it'} along?`, 'bold'));
  para(`Only if it’s yours. ${list([count(a.notes, 'note'), count(a.highlights, 'highlight'), 'everything else in it'])} join the study that’s open here, and go to your account and your other devices.`);
  say();
  if (!(await yes('Bring it along?', already))) return say('Nothing was changed.');
  await bringAlong(a.id);
  say('It’s with the rest of your study now.');
  await tell();
}
function notSaved(): void {
  say();
  para('Your study isn’t being saved to your account, so a login has nothing to bring back yet.');
  say();
  pair('Turn that on', 'bible sync on');
}
/** What a login is good for from here on. Where we don't keep the key, and with only computers on the account, no phone has it in its backup: a recovery code is what's left when they're gone. */
async function nowWhat(): Promise<void> {
  if (!account.locked && !(await account.syncOn())) return notSaved();
  if (!account.locked && opensByLogin(account.keyCopy)) return para('Your study is saved to your account. Log in on a phone, a computer or in a browser, and it’s all there.');
  if (account.status?.recovery_at || !account.hasStudyKey || account.locked) return;
  say();
  para('Your study is locked with a key that’s only on your devices. Make a recovery code, so you can still open it if they’re gone.');
  say();
  pair('Make one', 'bible sync recovery-code');
}

/** An address worth sending to, or null when they'd rather not. */
async function anAddress(): Promise<string | null> {
  for (;;) {
    const to = await typed(`Your email address ${paint('(Enter skips)', 'dim')}: `);
    if (!to) return null;
    if (isAddress(to)) return to;
    para(notWhole(to), { how: 'bad' });
  }
}
const notWhole = (to: string) => `“${to}” isn’t a whole email address. It looks like name@example.com.`;

/** Null when they'd rather not after all. An address with a typo in it, or a code that never came, can be put right from here. */
export async function byEmail(address: string | undefined): Promise<Outcome | null> {
  if (address && !isAddress(address)) throw new Problem(notWhole(address.trim()));
  // nobody would be there to type the code it sends
  if (!here()) throw new Problem(NEEDS_YOU);
  let to = address?.trim() || (await anAddress());
  while (to) {
    let s: LoginStart;
    try {
      s = await emailCode(account, to);
    } catch (e) {
      // it may be the address it can't send to
      if (!(e instanceof GatewayError) || e.code !== 'not_sent') throw e;
      para(trouble(e), { how: 'bad' });
      to = await anAddress();
      continue;
    }
    const got = await theCode(s, to);
    if (got !== 'another') return got;
    to = await anAddress();
  }
  return null;
}
async function theCode(s: LoginStart, to: string): Promise<Outcome | 'another' | null> {
  const password = s.ask === 'password';
  const sent = () => {
    say(password ? 'Type the password for this address.' : `We sent six digits to ${paint(to, 'bold')}.`);
    if (!password) para('They work for ten minutes. Nothing there? Look in your junk mail.');
    say(paint(`Wrong address${password ? '' : ', or no code'}? Press Enter by itself.`, 'dim'));
  };
  sent();
  // once it ran out there's only a new one, and after too many wrong ones not even that
  let over: 'expired' | 'too_many_guesses' | null = null;
  for (;;) {
    const secret = over ? '' : await typed(password ? 'Password: ' : 'The six digits: ', password);
    if (!secret || (!password && !/\d/.test(secret))) {
      const next = [
        ...(over ? [] : [{ name: password ? 'Type the password' : 'Type the code', go: 'type' }]),
        ...(password || over === 'too_many_guesses' ? [] : [{ name: 'Email me a new code', go: 'new' }]),
        { name: 'Use a different address', go: 'another' },
        { name: 'Not now', go: 'no' },
      ] as const;
      const i = await menu(next);
      const go = i === null ? 'no' : next[i]!.go;
      if (go === 'no') return null;
      if (go === 'another') return 'another';
      if (go === 'new') {
        try {
          s = await emailCode(account, to);
          over = null;
          sent();
        } catch (e) {
          para(trouble(e), { how: 'bad' });
        }
      }
      continue;
    }
    try {
      return await withCode(account, s, secret);
    } catch (e) {
      // one that's only wrong can be typed again, and so can one nobody could look at
      const code = e instanceof GatewayError ? (e.code ?? '') : '';
      const unread = code === 'offline';
      over = code === 'expired' || code === 'too_many_guesses' ? code : null;
      if (!unread && !over && !['wrong_code', 'wrong_password'].includes(code)) throw e;
      para(unread && !password ? CODE_STILL_GOOD : trouble(e), { how: 'bad' });
    }
  }
}
async function byBrowser(way: 'apple' | 'google'): Promise<Outcome | null> {
  if (!process.stdout.isTTY) throw new Problem(NEEDS_YOU);
  return inBrowser(account, way, (url) => {
    say(`${WAY[way]} is opening in your browser. If it doesn’t, go to:`);
    say(paint(url, 'ref'));
    say();
    say(paint('Waiting for it. Ctrl+C stops.', 'dim'));
    flushForYou();
    browse(url);
  });
}

// ------------------------------------------------------- with another device

/** Shows a code, and waits for a device that's in to enter it. */
async function askADevice(title: string, after?: () => void): Promise<void> {
  const { code, url, answer } = await account.ask();
  say();
  const square = qr(url);
  const text = [
    paint(title, 'bold'),
    '',
    paint(code, 'ref'),
    '',
    ...['On your phone, or in the desktop app:', 'Settings, Your devices, Add a device.', 'Then enter this code.', '', 'Or point its camera at the square.'],
    '',
    paint('From another computer:', 'dim'),
    `bible devices add ${code}`,
  ];
  if (square && room() >= square.width + 42 && square.lines.length < (process.stdout.rows ?? 24) - 6) {
    const above = Math.max(0, Math.floor((square.lines.length - text.length) / 2));
    square.lines.forEach((l, i) => say(`${l}   ${text[i - above] ?? ''}`));
  } else text.filter((t) => !t.startsWith('Or point')).forEach((t) => say(t));
  say();
  after?.();
  // also beside what a program reads, or nobody would see the code
  flushForYou();
  if (process.stdout.isTTY) process.stdout.write('Waiting for it. The code lasts ten minutes.');
  const how = await answer;
  if (process.stdout.isTTY) process.stdout.write('\r\x1b[2K');
  if (how === 'expired') throw new Problem('That code ran out. Do that again for a new one.');
  if (how === 'denied') throw new Problem('The other device said no, so nothing was changed.');
}

async function byCode(): Promise<void> {
  const ways = await loginWays(account).catch(() => []);
  await askADevice('Let this computer in', () => {
    say(paint(ways.length ? 'No other device with you? Press Ctrl+C, then:' : 'Bible CLI on no other device? Press Ctrl+C, then:', 'dim'));
    if (ways.length) pair('Log in', 'bible login');
    pair('Start a new account', 'bible login --new');
    say();
  });
  say(`This computer is in, on ${paint(account.name!, 'bold')}.`);
  await sayAside();
  if (!account.hasStudyKey) return para('Your study wasn’t shared with it. It has your agents, and what they save shows up here.');
  await bringStudy();
}

// ---------------------------------------------------------- a locked study

const WHERE = ['From another device that has it', 'With my recovery code', 'Later'] as const;
/** `bible sync unlock`, and what logging in goes on to when the study is locked. */
export async function unlock(): Promise<void> {
  if (!account.locked) return say(account.status?.study_key ? 'Your study is already open here.' : 'There’s no locked study in this account.');
  say();
  say(paint('Your study is still locked.', 'bold'));
  para(whyLocked(account.keyCopy, 'this computer'));
  say();
  if (account.keyCopy === 'login') {
    pair('Log in', 'bible login email, google or apple');
    say();
  }
  const can = WHERE.filter((w) => (w === WHERE[0] ? account.status?.other_phones : w === WHERE[1] ? account.status?.recovery_at : true));
  if (can.length === 1) {
    para('There’s no recovery code for it, and no other device to ask. If a phone or tablet of yours has it, log in there and it can let this computer in.');
    say();
    return pair('Then, here', 'bible sync unlock');
  }
  const how = can[(await menu(can.map((name) => ({ name })))) ?? can.length - 1];
  if (how === 'Later') {
    say('What you write here is kept on this computer, and joins the rest once your study is open.');
    return pair('Open it', 'bible sync unlock');
  }
  if (how === WHERE[0]) {
    await askADevice('Get the key from another device');
    await account.refresh();
    if (account.locked) throw new Problem('That device let this computer in without your study. Do it again, with “Put my study on it” turned on.');
  } else {
    say('Twenty letters and numbers, in fives. It has no 0, 1, O, I or L.');
    while (!(await account.openWithRecovery(await type('Your recovery code: ')))) say(paint('That isn’t your recovery code. Check it letter by letter. If you made a newer one, only that one works.', 'bad'));
  }
  say('Your study is open.');
  await bringStudy();
}

// ---------------------------------------------------- who has the key to it

const LATER = 'Ask me another time';
/** For whoever had a login when that opened only the account. Nothing of theirs changes until they answer. In a script there's nobody to ask. */
async function askOnce(already: boolean): Promise<void> {
  if (already || !process.stdin.isTTY || !process.stdout.isTTY || !account.status?.logins || account.keyCopy !== 'ask') return;
  say();
  say(paint(NOW_OPENS.title, 'bold'));
  NOW_OPENS.says.forEach((p) => para(p));
  say();
  const answers = [NOW_OPENS.yes, NOW_OPENS.no, LATER];
  const a = answers[await choose(answers)];
  if (a !== LATER) await account.openByLogin(a === NOW_OPENS.yes);
  say(a === LATER ? 'Nothing was changed.' : 'Done.');
  pair('Change it', 'bible sync key');
}

/** `bible sync key`: whether logging in is all it takes to open your study. */
export async function studyKey(to: string | undefined, already: boolean): Promise<void> {
  if (to && to !== 'on' && to !== 'off') throw new Problem(`bible sync key doesn’t know “${to}”. It has on and off.`);
  if (!account.status?.logins) {
    say('There’s no login on this account yet, so only your devices have the key to your study.');
    return pair('Add one', 'bible login email');
  }
  if (!account.keyCopy) return say('Only your devices have the key to your study.');
  const on = opensByLogin(account.keyCopy);
  if (!to) {
    say(`${paint(KEY_SWITCH.title, 'bold')}: ${on ? 'on' : 'off'}`);
    para(whoCanOpen(account.keyCopy));
    say();
    return pair(on ? 'Keep it only on your devices' : 'Have a login open it', `bible sync key ${on ? 'off' : 'on'}`);
  }
  if (on === (to === 'on')) return say(`It’s already ${to}.`);
  if (to === 'on' && account.locked) throw new Problem('Your study is locked here, so this computer hasn’t got the key either. Open it first with bible sync unlock');
  para(to === 'on' ? NOW_OPENS.says[1] : KEY_OFF.says);
  say();
  if (!(await yes(to === 'on' ? 'Let us keep a copy of the key?' : `${KEY_OFF.yes}?`, already))) return say('Nothing was changed.');
  await account.openByLogin(to === 'on');
  say(to === 'on' ? 'On. Logging in opens your study from now on.' : 'Off. Our copy is erased.');
  if (to === 'off' && !account.status?.recovery_at) pair('Make a recovery code', 'bible sync recovery-code');
}

/** `bible sync recovery-code`: it counts once they say they've kept it, so stopping here changes nothing. */
export async function recoveryCode(already: boolean): Promise<void> {
  if (account.locked) throw new Problem('Your study is locked here, so this computer can’t make a code for it. Open it first with bible sync unlock');
  const had = account.status?.recovery_at;
  const { code, keep } = await account.makeRecoveryCode();
  say();
  say(paint(code, 'ref'));
  say();
  para(`If you lose your devices, log in on a new one and type this. It opens your study. Write it down, or keep it in a password manager. We don’t have it, so we can’t show it again.${had ? ` It takes the place of the one from ${since(had)}.` : ''}`);
  if (!account.status?.logins) para('It only works together with a login, and this account has none yet: bible login email');
  say();
  if (!(await yes('Have you kept it?', already))) return say(had ? 'Nothing was changed. The one you had still works.' : 'Then it doesn’t count. Nothing was changed.');
  await keep();
  say('Done. That code opens your study from now on.');
}
