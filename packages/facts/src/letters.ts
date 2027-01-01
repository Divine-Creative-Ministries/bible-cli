/**
 * How wide words are in Compass Sans Medium and in Plot Mono, so a drawing knows
 * what fits before anything is on a screen. From the fonts themselves, in
 * hundredths of the size.
 */
const WIDE: Record<string, number> = {
  ' ': 25, '-': 32, '’': 18, '–': 51, '.': 21, ',': 21, '+': 58, 0: 57, 1: 39, 2: 51, 3: 50, 4: 58, 5: 52, 6: 53, 7: 49, 8: 52, 9: 53,
  A: 68, B: 58, C: 69, D: 68, E: 52, F: 50, G: 78, H: 66, I: 22, J: 50, K: 64, L: 48, M: 82, N: 70, O: 78, P: 55, Q: 78, R: 59, S: 56, T: 56, U: 65, V: 66, W: 102, X: 60, Y: 62, Z: 58,
  a: 61, b: 61, c: 50, d: 61, e: 58, f: 30, g: 61, h: 57, i: 22, j: 24, k: 56, l: 22, m: 83, n: 57, o: 58, p: 61, q: 61, r: 43, s: 44, t: 26, u: 56, v: 48, w: 80, x: 45, y: 48, z: 45,
};
/** A name in Compass Sans. */
export const nameWide = (words: string, size: number): number => ([...words].reduce((n, l) => n + (WIDE[l] ?? 60), 0) / 100) * size;
/** A year in Plot Mono, where every letter is as wide as the next. */
export const plotWide = (words: string, size: number): number => words.length * 0.602 * size;
