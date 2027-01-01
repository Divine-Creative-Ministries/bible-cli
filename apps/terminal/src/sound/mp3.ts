/**
 * Starting a recording in the middle. The players that come with a computer
 * can only start one at its beginning, so this hands them a copy that begins
 * where you want it. An MP3 is a run of short pieces, each about a fortieth of
 * a second and whole in itself, so nothing has to be decoded for it.
 */
const RATES = [44100, 48000, 32000];
// kilobits a second. The first is MPEG 1, the second what came after it, for low sample rates
const BITS = [
  [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
];
interface Piece {
  bytes: number;
  seconds: number;
}
function pieceAt(b: Uint8Array, i: number): Piece | null {
  if (b[i] !== 0xff || (b[i + 1]! & 0xe0) !== 0xe0) return null;
  const version = (b[i + 1]! >> 3) & 3; // 3 is MPEG 1, 2 is MPEG 2, 0 is 2.5
  const layer = (b[i + 1]! >> 1) & 3; // 1 is layer three, which is what MP3 means
  const kbps = BITS[version === 3 ? 0 : 1]![b[i + 2]! >> 4];
  const rate = RATES[(b[i + 2]! >> 2) & 3];
  if (version === 1 || layer !== 1 || !kbps || !rate) return null;
  const hz = rate / (version === 3 ? 1 : version === 2 ? 2 : 4);
  const samples = version === 3 ? 1152 : 576;
  return { bytes: Math.floor((samples / 8) * ((kbps * 1000) / hz)) + ((b[i + 2]! >> 1) & 1), seconds: samples / hz };
}

/** The names and pictures in front, which can hold anything. */
function pastTags(b: Uint8Array): number {
  if (b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return 0;
  return 10 + ((b[6]! & 127) << 21) + ((b[7]! & 127) << 14) + ((b[8]! & 127) << 7) + (b[9]! & 127);
}

/** How long it is, and where in the file a moment begins. */
export function measure(b: Uint8Array, upTo = Infinity): { at: number; seconds: number } {
  let i = pastTags(b);
  let seconds = 0;
  let first = true;
  while (i < b.length - 4 && seconds < upTo) {
    const p = pieceAt(b, i);
    if (!p) {
      i++;
      continue;
    }
    // the first may only say how long the rest is, and makes no sound
    const says = first && /Xing|Info/.test(String.fromCharCode(...b.subarray(i, i + 60)));
    first = false;
    i += p.bytes;
    if (!says) seconds += p.seconds;
  }
  return { at: Math.min(i, b.length), seconds };
}

/** The recording from a moment on. */
export const from = (b: Uint8Array, seconds: number): Uint8Array => (seconds > 0 ? b.subarray(measure(b, seconds).at) : b);
