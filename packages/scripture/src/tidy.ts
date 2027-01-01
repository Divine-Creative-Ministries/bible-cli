/** Verses made fit to stand alone. Nothing here opens a pack, so the gateway quotes the way the phone does. */
import type { TranslationId } from './packs.ts';

/**
 * The BSB runs a psalm's title into its first verse ("A Psalm of David. The
 * LORD is my shepherd"). This is how many letters each title takes up. The
 * other versions leave titles out.
 */
const PSALM_TITLES = new Map(
  `
3:53 4:66 5:68 6:90 7:91 8:61 9:78 11:31 12:63 13:39 14:31 15:18 16:19 17:19 18:184 19:39 20:39 21:39 22:77 23:18 24:18 25:10 26:10 27:10 28:10 29:18
30:60 31:39 32:20 34:92 35:10 36:64 37:10 38:35 39:53 40:39 41:39 42:52 44:52 45:94 46:73 47:51 48:38 49:51 50:18 51:110 52:134 53:63 54:140 55:67
56:122 57:111 58:73 59:137 60:217 61:58 62:62 63:58 64:39 65:47 66:38 67:65 68:47 69:56 70:53 72:12 73:18 74:19 75:80 76:74 77:62 78:19 79:18 80:84
81:53 82:18 83:26 84:73 85:51 86:19 87:38 88:123 89:32 90:34 92:37 98:9 100:25 101:18 102:96 103:10 108:26 109:39 110:18 120:19 121:19 122:29 123:19
124:29 125:19 126:19 127:31 128:19 129:19 130:19 131:29 132:19 133:29 134:19 138:10 139:39 140:39 141:18 142:54 143:18 144:10 145:29
`
    .trim()
    .split(/\s+/)
    .map((x) => x.split(':').map(Number) as [number, number]),
);

/** The verse without the title of its psalm. */
export function withoutTitle(translation: TranslationId, verseId: number, text: string): string {
  if (translation !== 'BSB' || Math.floor(verseId / 1e6) !== 19 || verseId % 1000 !== 1) return text;
  return text.slice(PSALM_TITLES.get(Math.floor(verseId / 1000) % 1000) ?? 0);
}

/**
 * Quotation marks that open or close in some other verse would be left hanging.
 * One that opens here is closed, and one that only closes here is dropped.
 */
export function tidyQuote(text: string): string {
  let t = text.replace(/\s+/g, ' ').trim();
  const count = (re: RegExp) => (t.match(re) ?? []).length;
  const over = count(/“/g) - count(/”/g);
  if (over < 0 && t.endsWith('”')) t = t.slice(0, -1);
  if (over > 0) t = t.startsWith('“') && count(/“/g) === 1 ? t.slice(1) : `${t}”`;
  return t.replace(/[,;:—–-]$/, '').trim();
}

/** Verses that are read one after the other. Only where the passage starts and ends is anything tidied: a colon between two of them belongs there. */
export const tidyPassage = (verses: readonly string[]): string[] => tidyQuote(verses.map((v) => v.trim()).join('\u0001')).split('\u0001');
