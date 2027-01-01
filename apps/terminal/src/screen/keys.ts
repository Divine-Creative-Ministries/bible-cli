import { StringDecoder } from 'node:string_decoder';

/** What the keyboard sent, as names: "a", "?", "up", "shift+tab", "ctrl+c", or a paste. */
export type Key = { name: string; text?: string };

const NAMED: Record<string, string> = {
  '\r': 'enter', '\n': 'ctrl+j', '\t': 'tab', '\x7f': 'backspace', '\b': 'backspace', '\x1b': 'esc', ' ': 'space',
  '\x1b[Z': 'shift+tab', '\x1b\r': 'alt+enter', '\x1b\n': 'alt+enter', '\x1b\x7f': 'alt+backspace', '\x1bb': 'alt+left', '\x1bf': 'alt+right',
  '\x1bOM': 'enter', '\x1b[13;2u': 'shift+enter', '\x1b[27;2;13~': 'shift+enter',
};
const LETTERS: Record<string, string> = { A: 'up', B: 'down', C: 'right', D: 'left', H: 'home', F: 'end' };
const NUMBERS: Record<string, string> = { 1: 'home', 3: 'delete', 4: 'end', 5: 'pageup', 6: 'pagedown', 7: 'home', 8: 'end' };
const MODS = ['', 'shift+', 'alt+', 'shift+alt+', 'ctrl+', 'ctrl+shift+', 'ctrl+alt+', 'ctrl+shift+alt+'];

const PASTE = /^\x1b\[200~([\s\S]*?)\x1b\[201~/;
/** Reads one key off the front. Null when what's there is only the start of one. */
function take(s: string): [Key | null, number] | null {
  if (s.startsWith('\x1b[200~')) {
    const m = s.match(PASTE);
    return m ? [{ name: 'paste', text: m[1]!.replace(/\r\n?/g, '\n') }, m[0].length] : null;
  }
  const csi = s.match(/^\x1b(?:\[|O)([\d;?<]*)([A-Za-z~])/);
  if (csi) {
    const [all, args, kind] = csi as unknown as [string, string, string];
    if (NAMED[all]) return [{ name: NAMED[all] }, all.length];
    const [first, mod] = args.split(';');
    const name = kind === '~' ? NUMBERS[first!] : LETTERS[kind];
    return [name ? { name: (MODS[Number(mod ?? 1) - 1] ?? '') + name } : null, all.length];
  }
  // an answer from the terminal about its colors, or anything else addressed to a program
  const osc = s.match(/^\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/);
  if (osc) return [null, osc[0].length];
  if (/^\x1b(?:\[[\d;?<]*|O|\][^\x07\x1b]*)?$/.test(s) && s.length > 1) return null;
  if (s[0] === '\x1b' && s.length > 1) {
    const two = s.slice(0, 2);
    if (NAMED[two]) return [{ name: NAMED[two] }, 2];
    if (s[1] === '\x1b') return [{ name: 'esc' }, 1];
    return [{ name: `alt+${s[1]}` }, 2];
  }
  if (NAMED[s[0]!]) return [{ name: NAMED[s[0]!]!, ...(s[0] === ' ' ? { text: ' ' } : {}) }, 1];
  const code = s.charCodeAt(0);
  if (code < 32) return [{ name: `ctrl+${String.fromCharCode(code + 96)}` }, 1];
  const ch = String.fromCodePoint(s.codePointAt(0)!);
  return [{ name: ch, text: ch }, ch.length];
}

/** Splits what arrived into keys. What's left over is the start of one that hasn't all come yet. */
export function readKeys(s: string): { keys: Key[]; rest: string } {
  const keys: Key[] = [];
  while (s) {
    const got = take(s);
    if (!got) break;
    if (got[0]) keys.push(got[0]);
    s = s.slice(got[1]);
  }
  return { keys, rest: s };
}

/** Hears the keyboard as it arrives, in pieces, and passes on whole keys. */
export function hearing(send: (k: Key) => void): (chunk: Buffer) => void {
  const text = new StringDecoder('utf8');
  let rest = '';
  let waiting: ReturnType<typeof setTimeout> | null = null;
  return (chunk) => {
    if (waiting) clearTimeout(waiting);
    const got = readKeys(rest + text.write(chunk));
    rest = got.rest;
    got.keys.forEach(send);
    // Esc on its own looks like the start of another key until nothing follows it
    if (rest)
      waiting = setTimeout(() => {
        const was = rest;
        rest = '';
        if (was === '\x1b' || !was.startsWith('\x1b[200~')) send({ name: 'esc' });
      }, 40);
  };
}
