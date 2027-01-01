import { PixelRatio } from 'react-native';

/** Literata's no-break space, in ems. Two of them are wider than any mark that hangs (Ὓ, 0.376). */
const SPACE = 0.2;

/**
 * Literata hangs the marks of a Greek capital out to its left (Ἐν, Ἰησοῦς), and a text box cuts off
 * whatever sticks out of it. So a word that starts a line gets two spaces of room and is pulled back
 * by the same amount: the marks show, and the word doesn't move.
 */
export function hang(word: string, size: number): { word: string; room: { marginLeft: number } | null } {
  const first = word.charAt(0);
  if (!/[Ͱ-Ͽἀ-῿]/.test(first) || first === first.toLowerCase()) return { word, room: null };
  return { word: `  ${word}`, room: { marginLeft: -2 * SPACE * size * PixelRatio.getFontScale() } };
}
