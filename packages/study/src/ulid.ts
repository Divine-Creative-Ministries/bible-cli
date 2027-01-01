import { theHost } from './host.ts';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** The last one made here, so the next one in the same millisecond can follow it. */
let last: { at: number; bytes: Uint8Array } | null = null;
function following(now: number): Uint8Array {
  if (last?.at !== now) last = { at: now, bytes: theHost().randomBytes(10) };
  else for (let i = 9; i >= 0 && (last.bytes[i] = (last.bytes[i]! + 1) & 255) === 0; i--);
  return last.bytes;
}

/** ULID: 48-bit ms timestamp + 80 random bits, Crockford base32 (sortable, sync-friendly). Those made here in the same millisecond count up, so they sort in the order they were made. `from`: ten bytes to use in place of random ones, where two devices have to come to the same id. */
export function ulid(now = Date.now(), from?: Uint8Array): string {
  let ts = '';
  let t = now;
  for (let i = 0; i < 10; i++) {
    ts = ALPHABET[t % 32] + ts;
    t = Math.floor(t / 32);
  }
  const bytes = from ?? following(now);
  let rand = '';
  let acc = 0;
  let bits = 0;
  for (const b of bytes) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 5) {
      rand += ALPHABET[(acc >> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return ts + rand.slice(0, 16);
}
