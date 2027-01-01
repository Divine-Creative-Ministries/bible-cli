/** What a login is called, what's typed on the way in, and who has the key to the study. */
import type { KeyCopy, Login, LoginWay } from '@bible-cli/api-schema';
import { since } from './agentWords.ts';

export const WAY: Record<LoginWay, string> = { apple: 'Apple', google: 'Google', email: 'Emailed code', passkey: 'Passkey' };

/** Under a login's name: whose it is, and when it last let someone in. */
export function loginLine(l: Login): string {
  const whose = l.way === 'passkey' && l.name ? `Made on ${l.name}` : l.name;
  return [whose, l.used_at > l.added_at ? `used ${since(l.used_at)}` : `added ${since(l.added_at)}`].filter(Boolean).join(' · ');
}

/** What to call somebody: the name they gave, or the address they log in with. Null when there's neither, or it's one of Apple's made-up ones. */
export const calledBy = (name: string | null | undefined, account: string | null | undefined): string | null => name || (account?.includes('@') && !/@privaterelay\.appleid\.com$/i.test(account) ? account : null);
/** One letter for an address, and up to two for a name. */
export function initialsOf(called: string | null): string {
  if (!called) return '';
  const first = (s: string | undefined) => [...(s ?? '')].find((c) => /[\p{L}\p{N}]/u.test(c))?.toLocaleUpperCase() ?? '';
  const words = called.includes('@') ? [called] : called.split(' ').filter((w) => first(w));
  return first(words[0]) + (words.length > 1 ? first(words.at(-1)) : '');
}

/** Six digits, however they were typed or pasted. */
export const digitsOf = (typed: string): string => typed.replace(/\D/g, '').slice(0, 6);

/** Looks enough like an address to send to. The gateway has the last word. */
export const isAddress = (typed: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(typed.trim());

/** A recovery code as it's being typed: capitals, in fives. */
export function codeAsTyped(typed: string): string {
  const s = typed.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
  return s.match(/.{1,5}/g)?.join('-') ?? '';
}

/** Why an account can't be erased yet: a recovery code or another device may still open the study in it. */
export const STILL_LOCKED = 'The study saved in this account is still locked here, so it can’t come down until you open it.';

// ------------------------------------------------------ who has the key to it

/** Is logging in all it takes to open the study? With `send`, it will be once a device that has the key has sent it. */
export const opensByLogin = (k: KeyCopy | null | undefined): boolean => k === 'here' || k === 'login' || k === 'send';
/** The key is with us now, so a login opens the study even when every device is gone. */
export const keyIsKept = (k: KeyCopy | null | undefined): boolean => k === 'here' || k === 'login';

/**
 * Under every way to log in. A first login counts as a yes to our keeping the
 * key because this was on the page, so whatever sends `keep_key` shows this
 * (api-schema login.ts).
 */
export const weAsk = (change = 'in Settings'): string => `We only ask for an email address. ${weKeep(change)}`;
/** The part of it that matters most, said again where an address is typed: that page can be reached without having seen all of the one before. */
export const weKeep = (change = 'in Settings'): string => `We keep the key to your study, so logging in is all it takes to open it. You can change that ${change}.`;

/** How long until there can be another code. */
export const nextCode = (wait: number): string => `Nothing there? Look in your junk mail. You can ask for a new one in ${wait} ${wait === 1 ? 'second' : 'seconds'}.`;
/** The connection went while a code was being looked at. Nobody has used it, so it's as good as it was. */
export const CODE_STILL_GOOD = 'Can’t reach Bible CLI right now. Check your connection and try again. The code still works for ten minutes from when we sent it.';

/** The switch for it. */
export const KEY_SWITCH = { title: 'Logging in opens my study', on: 'We keep a protected copy of the key', off: 'Only your devices have the key' } as const;
export const KEY_OFF = {
  title: 'Keep the key only on your devices?',
  says: 'We erase our copy. After that, it takes a recovery code or one of your other devices to open your study on a new one.',
  yes: 'Erase our copy',
} as const;

/** Said once to whoever had a login when that opened only the account: they were told we couldn't open their study. Both answers weigh the same. */
export const NOW_OPENS = {
  title: 'Logging in can open your study',
  says: [
    'Until now, a login opened your account, and your study stayed locked until you found its key. We can keep a copy of the key, so that logging in is all it takes on any phone or computer.',
    'Your study is still locked before it leaves your devices. But with the key we could open it, and until now we couldn’t. We won’t read it, and we’d only hand it over if the law made us.',
  ],
  yes: 'Open it when I log in',
  no: 'Keep the key on my devices',
  foot: 'You can change this in Settings.',
} as const;

export const whoCanOpen = (k: KeyCopy | null | undefined): string =>
  opensByLogin(k)
    ? 'Each change is locked on the device you make it on. We keep a copy of the key, so that logging in opens your study. That means we could open it too, and we don’t.'
    : 'Each change is locked on the device you make it on, and only your devices have the key, so we can’t read it.';

/** Logged in, and the study is still locked: why, and what opens it. `here` is this phone, computer or browser. */
export function whyLocked(k: KeyCopy | null | undefined, here: string): string {
  const Here = here[0]!.toUpperCase() + here.slice(1);
  if (k === 'here') return `${Here} is getting the key.`;
  if (k === 'login') return `${Here} was let in without the key. Log in here, and your study opens.`;
  if (k === 'send') return `The key is still on one of your other devices. Open the newest Bible CLI there, and your study opens here by itself.`;
  if (k === 'ask') return `The key is only on your devices so far. Open the newest Bible CLI on one that has your study, and it asks whether logging in may open it.`;
  return `It’s locked with a key that only your devices have, so nobody else can read it, us included. ${Here} needs that key.`;
}
