/**
 * Saying a Greek or Hebrew word with the voices a phone or computer already has.
 *
 * Hebrew is read by a Hebrew voice, as Israelis say it. A Greek voice says the Bible's Greek
 * the modern way (agapi, thelo with a "dh"), and puts an n in front of a hard g, so instead the
 * word is spelled the way Strong's says it (ag-ah'-pay) for a voice whose own letters make those
 * sounds: Italian, or Spanish for a word with a "th" or an "h" in it, which Italian hasn't got.
 */
export interface Spoken {
  text: string;
  /** the voices to try, best first */
  languages: string[];
}

const ACUTE = '́';
const STRESS = /[̀́͂]/;
const ROUGH = '̔';
const APART = '̈';
const PAIRS: Record<string, string> = { αι: 'ai', ει: 'ai', οι: 'oi', υι: 'ui', ου: 'u', αυ: 'au', ευ: 'iu', ηυ: 'iu' };
const VOWELS: Record<string, string> = { α: 'a', ε: 'e', η: 'ei', ι: 'i', ο: 'o', υ: 'u', ω: 'o' };
const BOTH: Record<string, string> = { β: 'b', δ: 'd', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'ks', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', φ: 'f', ψ: 'ps' };

export function spokenGreek(word: string): Spoken {
  const letters = [...word.normalize('NFD').toLowerCase().matchAll(/(\p{L})(\p{M}*)/gu)].map((m) => ({ l: m[1]!, marks: m[2]! }));
  const rough = letters.slice(0, 2).some((x) => x.marks.includes(ROUGH) && x.l !== 'ρ');
  const spanish = rough || letters.some((x) => x.l === 'θ');
  let out = rough ? 'j' : '';
  for (let i = 0; i < letters.length; i++) {
    const { l, marks } = letters[i]!;
    const next = letters[i + 1];
    if (VOWELS[l]) {
      const pair = next && !next.marks.includes(APART) && !STRESS.test(marks) ? PAIRS[l + next.l] : undefined;
      const said = pair ?? VOWELS[l]!;
      // the stress goes on the vowel that carries the sound: "éi", but "iú"
      const on = /^[iu][ui]$/.test(said) ? 1 : 0;
      out += STRESS.test(marks + (pair ? next!.marks : '')) ? said.slice(0, on + 1) + ACUTE + said.slice(on + 1) : said;
      if (pair) i++;
      continue;
    }
    const soft = !!next && /[ειη]/.test(next.l); // Italian and Spanish both need telling that a g or k is hard here
    if (l === 'γ') out += next && /[γκξχ]/.test(next.l) ? 'n' : spanish ? (soft ? 'gu' : 'g') : soft ? 'gh' : 'g';
    else if (l === 'ζ') out += spanish ? 'ds' : 'z';
    else if (l === 'θ') out += 'z';
    else if (l === 'χ') out += spanish && next && VOWELS[next.l] ? 'j' : 'k';
    // Spanish reads ll as a y. Saying a letter once is near enough for the rest
    else if (next?.l === l && l !== 'ρ') continue;
    else out += BOTH[l] ?? '';
  }
  return { text: spanish ? out.normalize('NFC') : out.replaceAll(ACUTE, '̀').normalize('NFC'), languages: spanish ? ['es-ES', 'es-MX', 'es-US'] : ['it-IT'] };
}

/** Its dictionary form, ready for a voice. */
export function spoken(lemma: string, strongs: string): Spoken {
  if (strongs.startsWith('G')) {
    const words = lemma.split(/\s+/).filter(Boolean).map(spokenGreek);
    const spanish = words.find((w) => w.languages[0] === 'es-ES');
    return { text: words.map((w) => w.text).join(' '), languages: (spanish ?? words[0])?.languages ?? [] };
  }
  // vowel points say how it sounds; the marks for chanting it only get in the way
  return { text: lemma.normalize('NFC').replace(/[֑-ֽ֯]/g, '').replace(/[־/]/g, ' '), languages: ['he-IL', 'iw-IL'] };
}
