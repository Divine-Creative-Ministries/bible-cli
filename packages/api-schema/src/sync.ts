/**
 * App ⇄ gateway: one account on all of a person's devices.
 *
 * Adding a device (device-code style; there's no password anywhere). A login is
 * the other way in (login.ts):
 *   POST /app/v1/link/start  LinkAsk                             → LinkStart
 *   (it shows the code; a device that's already in enters it)
 *   GET  /app/v1/link?code=                                      → LinkRequest   what's asking
 *   POST /app/v1/link/approve {code, sealed_key?}                → {ok, device_label}
 *   POST /app/v1/link/poll   {code, poll_token}                  → LinkPoll
 *   GET  /app/v1/devices                                         → {devices: OwnDevice[]}
 *   DELETE /app/v1/devices/:id                                   → {ok}   signs it out
 * Then every call carries `Authorization: Bearer bcli_dev_…` (one token per
 * user+device; revocable; never shared with agents).
 *
 * Live reading context (what the user is reading right now):
 *   PUT    /app/v1/reading-context   ReadingContextUpdate        → ReadingContextAck
 *   DELETE /app/v1/reading-context   {seq?} (sharing off: clear)  → {ok}
 *          seq: the device's newest seq, so a delayed older PUT can't re-enable sharing
 *   GET    /app/v1/status                                        → DeviceStatus
 *   PUT    /app/v1/consent          ConsentUpdate               → {ok}  (onboarding consent, GDPR Art. 9)
 *   POST   /app/v1/unlink                                        → {ok}
 *
 * Minimal exposure: references only — never verse text, notes or highlights.
 *
 * Study on every device (SyncPush → SyncPage):
 *   POST   /app/v1/sync
 *   DELETE /app/v1/sync                                          → {ok}   erases the gateway's copy, for all devices
 * Each record is locked on the device before it leaves. The gateway keeps the
 * boxes and never opens them: it sees which record changed and when. A new device
 * gets the key from the one that lets it in, locked to that new device, or from
 * the gateway once somebody has logged in on it (login.ts, `KeyCopy`). This is separate from what agents
 * may read, which goes up in the clear, only with consent (app.ts, StudyPush).
 */
import type { KeyCopy } from './login.ts';
import type { Anchor } from './records.ts';

export const DEVICE_TOKEN_PREFIX = 'bcli_dev_';
export const READING_TRANSLATIONS = ['BSB', 'KJV', 'WEB', 'ASV'] as const;
export type ReadingTranslation = (typeof READING_TRANSLATIONS)[number];

/** Max verses a selection may carry (keeps payloads tiny and intent clear). */
export const MAX_SELECTED_VERSES = 50;
/** Agents see `stale: true` when the app hasn't checked in for this long. */
export const READING_STALE_AFTER_S = 10 * 60;
/** Foreground heartbeat interval: keeps last_seen_at fresh while the user stays on a page. */
export const READING_HEARTBEAT_S = 120;

export const DEVICE_KINDS = ['phone', 'terminal', 'desktop'] as const;
export type DeviceKind = (typeof DEVICE_KINDS)[number];

export interface LinkAsk {
  device_id: string;
  device_label: string;
  kind?: DeviceKind;
  /** where the study key can be sent, locked so only this device can open it */
  public_key?: string;
}

/** A device waiting to be let in, for the one that decides. */
export interface LinkRequest {
  device_label: string;
  kind: DeviceKind;
  public_key: string | null;
}

export interface OwnDevice {
  device_id: string;
  label: string;
  kind: DeviceKind;
  last_seen_at: number | null;
  this_one: boolean;
}

export interface LinkStart {
  code: string; // user-facing, e.g. "K7QF-2M9X"
  poll_token: string; // secret, app-only
  verification_url: string; // <origin>/link?code=…
  expires_in: number; // seconds
  interval: number; // poll interval, seconds
}

export type LinkPoll =
  | { status: 'pending' }
  /** `sealed_key`: the study key, when the device that said yes sent it */
  | { status: 'approved'; device_token: string; device_id: string; user_display: string; sealed_key?: string }
  | { status: 'denied' | 'expired' };

export interface ReadingContextUpdate {
  device_id: string; // stable per install
  device_label: string; // user-visible, e.g. "iPhone"
  book: number; // 1..66
  chapter: number; // 1..book.chapters
  translation: ReadingTranslation;
  /** selected verses, within this chapter (empty = nothing selected) */
  selected: Anchor[];
  app_state: 'foreground' | 'background';
  /** when the user arrived on this page (ms epoch, client clock) */
  opened_at: number;
  /** when the app last confirmed the user is still here (ms epoch, client clock) */
  seen_at: number;
  /** strictly increasing per device; older updates are ignored */
  seq: number;
}

export interface ReadingContextAck {
  ok: true;
  /** false when it wasn't kept: the server already had a newer one (out-of-order retry), or you haven't agreed that agents may read your study */
  accepted: boolean;
  received_at: number;
}

export interface DeviceStatus {
  user_display: string;
  device_id: string;
  device_label: string;
  sharing: boolean;
  last_received_at: number | null;
  /** this phone opened the account, or was let in by the one that did: it can approve agents and give consent */
  owner: boolean;
  /** agents may read study data */
  consent: boolean;
  /** which wording was agreed to, like "v5-2026-12"; "earlier" when it wasn't written down, null without consent */
  consent_text: string | null;
  /** this gateway can put a live card on an iPhone's lock screen */
  live: boolean;
  /** other devices that can approve agents, so this one can leave without ending the account */
  other_phones: number;
  /** the gateway keeps a locked copy of the study for the other devices */
  sync: boolean;
  /** AccountSettings: every report an agent shows is kept */
  keep_reports: boolean;
  /** which key that copy is locked with, so a device can tell whether it has it. Null when there's no copy */
  study_key: string | null;
  /** how many logins open this account */
  logins: number;
  /** when the recovery code for that key was made; null when there isn't one */
  recovery_at: number | null;
  /** whether logging in is all it takes to open the study. Left out by a gateway that keeps no keys */
  key_copy?: KeyCopy;
}

export interface SyncRecord {
  /** which record: "note/01J…" */
  k: string;
  /** when it last changed. The later change to a record wins. */
  at: number;
  /** what it says, locked */
  box: string;
}
export interface SyncPush {
  /** tells two keys apart without saying anything about either */
  key_id: string;
  /** `rev` from last time, or 0 */
  after: number;
  records: SyncRecord[];
  /** include what this device sent itself: it hasn't had everything yet, so it may have been wiped */
  mine?: boolean;
  /** begin keeping a copy: refused as `sync_off` without it when there is none */
  start?: boolean;
  /** with `start`: it's only because saving is the default, so it's refused too once somebody has turned saving off */
  by_itself?: boolean;
}
export interface SyncPage {
  /** what other devices changed since `after` */
  records: SyncRecord[];
  rev: number;
  more: boolean;
  /** the gateway's clock, for a device whose own is ahead */
  now: number;
  /** a new one means the copy up there was started again, so send everything */
  epoch: string;
  /** there's no more room for recordings. Everything else still goes */
  voice_full?: true;
}
export const MAX_SYNC_BATCH = 100;
export const MAX_SYNC_BOX = 600_000;
/** A box that only says a record was deleted is never longer than this. */
export const MAX_GONE_BOX = 200;

/** What agents receive from get_current_reading / get_reading_context.current. */
export interface CurrentReading {
  status: 'live' | 'stale' | 'off' | 'none';
  ref?: string; // "John 15"
  book?: number;
  book_name?: string;
  chapter?: number;
  translation?: ReadingTranslation;
  selected?: string[]; // ["John 15:4–5"]
  app_state?: 'foreground' | 'background';
  opened_at?: string; // ISO
  last_seen_at?: string; // ISO
  age_seconds?: number; // since last_seen_at
  stale?: boolean;
  device_label?: string;
  note?: string; // human-readable hint for the agent
}

/** The onboarding consent recorded in the app, synced so agents' personal-data reads respect it. */
export interface ConsentUpdate {
  granted: boolean;
  text_version: string;
  at: number; // ms epoch when the user chose
}
