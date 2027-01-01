/**
 * Part of a recording, by the seconds: a verse or a few of them, for a card in a
 * chat. A player can only guess where a second is in these files, because some
 * parts of them take more room than others. So the frames are counted here, and
 * what's sent is that part and nothing else.
 */

/** kbps by the number in a frame's header, for MPEG 1 and for MPEG 2, layer 3 */
const RATES = [
  [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
] as const;
const HZ = [44_100, 48_000, 32_000] as const;

interface Frame {
  size: number;
  seconds: number;
  /** holds facts about the file for a player, and no sound */
  facts: boolean;
}
function frameAt(b: Uint8Array, i: number): Frame | null {
  const [h0, h1, h2, h3] = [b[i], b[i + 1], b[i + 2], b[i + 3]] as [number, number, number, number];
  // eleven bits that are always set, then layer 3
  if (h3 === undefined || h0 !== 0xff || (h1 & 0xe6) !== 0xe2) return null;
  const version = (h1 >> 3) & 3;
  const one = version === 3;
  const rate = RATES[one ? 0 : 1][h2 >> 4];
  const base = HZ[(h2 >> 2) & 3];
  if (version === 1 || !rate || !base) return null;
  const hz = one ? base : version === 2 ? base / 2 : base / 4;
  const mono = h3 >> 6 === 3;
  const at = i + 4 + (one ? (mono ? 17 : 32) : mono ? 9 : 17);
  const tag = String.fromCharCode(...b.subarray(at, at + 4));
  return { size: Math.floor(((one ? 144 : 72) * rate * 1000) / hz) + ((h2 >> 1) & 1), seconds: (one ? 1152 : 576) / hz, facts: tag === 'Xing' || tag === 'Info' };
}
/** Past the title and the cover, if the file starts with them. */
const soundFrom = (b: Uint8Array) => (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33 ? 10 + ((b[6]! << 21) | (b[7]! << 14) | (b[8]! << 7) | b[9]!) : 0);

/** A frame can lean on the ones before it, and one that can't find them is silent. So it starts this many early. */
const EARLY = 2;

/** The frames from one second to another. */
export function cut(b: Uint8Array<ArrayBuffer>, from: number, to: number): Uint8Array<ArrayBuffer> {
  const starts: number[] = [];
  let first = -1;
  let i = soundFrom(b);
  let time = 0;
  while (i < b.length && time < to) {
    const f = frameAt(b, i);
    // something else between two frames: the next one is further on
    if (!f) i++;
    else {
      if (!f.facts) {
        if (first < 0 && time + f.seconds > from) first = starts.length;
        starts.push(i);
        time += f.seconds;
      }
      i += f.size;
    }
  }
  return first < 0 ? b.subarray(0, 0) : b.subarray(starts[Math.max(0, first - EARLY)], Math.min(i, b.length));
}

/** What a player asks for, which can be any part of it. */
export function ranged(b: Uint8Array<ArrayBuffer>, range: string | null, headers: Record<string, string>): Response {
  const all = { ...headers, 'accept-ranges': 'bytes' };
  const [, a, z] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '') ?? [];
  if (!a && !z) return new Response(b, { headers: { ...all, 'content-length': String(b.length) } });
  const start = a ? Number(a) : Math.max(0, b.length - Number(z));
  const end = a && z ? Math.min(Number(z), b.length - 1) : b.length - 1;
  if (start > end) return new Response(null, { status: 416, headers: { ...all, 'content-range': `bytes */${b.length}` } });
  return new Response(b.subarray(start, end + 1), { status: 206, headers: { ...all, 'content-length': String(end - start + 1), 'content-range': `bytes ${start}-${end}/${b.length}` } });
}
