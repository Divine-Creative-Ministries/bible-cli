import { describe, expect, it } from 'vitest';
import { DEFAULT_LEGEND, type ColorLegendEntry } from '@bible-cli/api-schema';
import { setHost } from '@bible-cli/study';
import { nodeHost } from '@bible-cli/study/node';
import { Canvas } from '../src/screen/canvas.ts';
import { Colors } from '../src/screen/colors.ts';
import { keys } from '../src/screen/frame.ts';
import { Field } from '../src/screen/field.ts';
import { readKeys } from '../src/screen/keys.ts';
import { Reader } from '../src/screen/reader.ts';
import type { Screen } from '../src/screen/app.ts';
import { markdown, table, type RichLine } from '../src/look/rich.ts';
import { PAGES } from '../src/look/color.ts';
import { safe } from '../src/look/print.ts';
import { fit, forScreen, lines, terminalTurnsHebrew, width, wrap } from '../src/look/width.ts';
import { readAnswer } from '../src/screen/chat.ts';

const flat = (ls: RichLine[]) => ls.map((l) => l.map((r) => r.text).join(''));

describe('how much room text takes', () => {
  it('counts what is seen, not what is stored', () => {
    expect(width('abide')).toBe(5);
    expect(width('μένω')).toBe(4);
    expect(width('μένω'.normalize('NFD'))).toBe(4);
    // six letters, and the points that sit on them
    expect(width('בְּרֵאשִׁית')).toBe(6);
    expect(width('圣经')).toBe(4);
  });
  it('shortens to fit', () => {
    expect(fit('In the beginning', 8)).toBe('In the…');
    expect(fit('short', 8)).toBe('short');
    expect(width(fit('圣经圣经圣经', 7))).toBeLessThanOrEqual(7);
  });
  it('breaks lines at spaces, and loses nothing', () => {
    const text = 'Remain in Me, and I will remain in you. Just as no branch can bear fruit by itself';
    const all = lines(text, 20);
    for (const l of all) expect(width(text.slice(l.start, l.end).trimEnd())).toBeLessThanOrEqual(20);
    expect(wrap(text, 20).join(' ')).toBe(text);
  });
  it('breaks inside a word only when it is longer than a line', () => {
    expect(wrap('Mahershalalhashbaz', 8)).toEqual(['Mahersha', 'lalhashb', 'az']);
  });
  it('turns Hebrew round for a terminal that would draw it backwards, points and all', () => {
    terminalTurnsHebrew(false);
    expect(forScreen('אבג')).toBe('גבא');
    expect(forScreen('John אבג דה end')).toBe('John הד גבא end');
    // a point stays on its own letter
    expect(forScreen('בְּא')).toBe('אבְּ');
    terminalTurnsHebrew(true);
    expect(forScreen('אבג')).toBe('אבג');
    terminalTurnsHebrew(false);
  });
});

describe('choosing a highlight', () => {
  const covenant: ColorLegendEntry = { key: 'lilac.abcd1234', label: 'Covenant', page: 24, shade: 1, hidden: false };
  const legend = [...DEFAULT_LEGEND, covenant];
  const foot = (colors: Colors, wide: number) => {
    const c = new Canvas();
    c.resize(wide, 1);
    c.clear({ bg: PAGES.dark.bg, fg: PAGES.dark.ink });
    colors.draw(c, PAGES.dark, 2, 0);
    return c.text()[0]!;
  };
  const type = (colors: Colors, text: string) => [...text].map((ch) => colors.key({ name: ch, text: ch })).at(-1);

  it('has the five in front on a number each, and none', () => {
    expect(new Colors(legend).key({ name: '2', text: '2' })).toEqual({ key: 'rose' });
    expect(new Colors(legend).key({ name: '0', text: '0' })).toEqual({ key: null });
    // the sixth isn't in front, so its number is nothing
    expect(new Colors(legend).key({ name: '6', text: '6' })).toBeUndefined();
    expect(foot(new Colors(legend), 100)).toContain('1  Promise   2  Command   3  Insight   4  Question   5  Prayer   0 none');
    // one put away gives its place up
    expect(new Colors(legend.map((l) => ({ ...l, hidden: l.key === 'amber' }))).key({ name: '5', text: '5' })).toEqual({ key: covenant.key });
  });
  it('finds any other by its name', () => {
    const colors = new Colors(legend);
    expect(type(colors, 'cov')).toBeUndefined();
    expect(colors.trying).toMatchObject({ page: 24 });
    expect(colors.key({ name: 'enter' })).toEqual({ key: covenant.key });
  });
  it('makes one from a name you don’t have, in the color it’s turned to', () => {
    const colors = new Colors(legend);
    type(colors, 'Psalm 1 ');
    const { page } = colors.trying!;
    colors.key({ name: 'right' });
    colors.key({ name: 'down' });
    expect(colors.trying).toEqual({ page: page + 3, shade: 2 });
    expect(colors.key({ name: 'enter' })).toEqual({ make: { label: 'Psalm 1', page: page + 3, shade: 2 } });
    // goes round, and comes back to where it was
    for (let i = 0; i < 22; i++) colors.key({ name: 'left' });
    expect(colors.trying).toEqual({ page: page + 3, shade: 2 });
  });
  it('doesn’t make a second one with the same name', () => {
    const colors = new Colors(legend);
    type(colors, 'covenant');
    expect(foot(colors, 80)).not.toContain('+');
    colors.key({ name: 'tab' });
    expect(colors.key({ name: 'enter' })).toEqual({ key: covenant.key });
  });
  it('does nothing on Enter until something is typed, and takes back a letter at a time', () => {
    const colors = new Colors(legend);
    expect(colors.key({ name: 'enter' })).toBeUndefined();
    type(colors, 'x');
    expect(colors.key({ name: 'backspace' })).toBeUndefined();
    // nothing's typed now, so it's the key for none again
    expect(colors.key({ name: 'backspace' })).toEqual({ key: null });
  });
  it('keeps all five on a narrow window, whatever they’re called', () => {
    const long = legend.map((l) => ({ ...l, label: `${l.label} and a good deal more` }));
    const line = foot(new Colors(long), 80);
    for (const n of ['1 ', '2 ', '3 ', '4 ', '5 ', '0 none']) expect(line).toContain(n);
  });
});

describe('words that try to drive the terminal', () => {
  const bad = 'rm -rf ~\x1b[2K\x1b[1Gls\x9b2J\r\u202eevil';
  it('are shown as they are, not obeyed', () => {
    expect(forScreen(bad)).toBe('rm -rf ~␛[2K␛[1Gls\ufffd2J␍evil');
    const c = new Canvas();
    c.resize(60, 1);
    c.clear({ bg: [0, 0, 0], fg: [0, 0, 0] });
    c.put(0, 0, `${bad}\nmore`, { bg: [0, 0, 0], fg: [255, 255, 255] });
    // eslint-disable-next-line no-control-regex
    expect(c.text()[0]).not.toMatch(/[\x00-\x1f\x7f-\x9f\u202e]/);
    expect(c.text()[0]).toContain('rm -rf ~');
  });
  it('can’t get out in what’s printed either, and colors still can', () => {
    expect(safe('\x1b[38;2;1;2;3mgold\x1b[0m')).toBe('\x1b[38;2;1;2;3mgold\x1b[0m');
    // eslint-disable-next-line no-control-regex
    expect(safe(`a\x1b]0;title\x07b\x1b[2Jc\rd`)).not.toMatch(/\x07|\r|\x1b/);
  });
  it('leaves ordinary text alone, line endings from Windows included', () => {
    expect(forScreen('one\r\ntwo\tthree')).toBe('one\ntwo three');
    expect(forScreen('μένω, “remain”')).toBe('μένω, “remain”');
  });
});

describe('keys', () => {
  const names = (s: string) => readKeys(s).keys.map((k) => k.name);
  it('knows letters, arrows and the keys held with them', () => {
    expect(names('a?')).toEqual(['a', '?']);
    expect(names('\x1b[A\x1b[B\x1bOC')).toEqual(['up', 'down', 'right']);
    expect(names('\x1b[1;2B')).toEqual(['shift+down']);
    expect(names('\x0f\x13\x03')).toEqual(['ctrl+o', 'ctrl+s', 'ctrl+c']);
    expect(names('\x1b\r')).toEqual(['alt+enter']);
  });
  it('keeps the start of a key until the rest of it comes', () => {
    expect(readKeys('\x1b[1;')).toEqual({ keys: [], rest: '\x1b[1;' });
    expect(readKeys('\x1b[200~half a pas')).toEqual({ keys: [], rest: '\x1b[200~half a pas' });
  });
  it('takes a paste as one thing, line breaks and all', () => {
    expect(readKeys('\x1b[200~one\r\ntwo\x1b[201~x').keys).toEqual([{ name: 'paste', text: 'one\ntwo' }, { name: 'x', text: 'x' }]);
  });
  it('ignores answers the terminal gives about itself', () => {
    expect(names('\x1b]11;rgb:1717/1818/1f1f\x07q')).toEqual(['q']);
  });
});

describe('a place to type', () => {
  const typed = (f: Field, ...ks: string[]) => ks.forEach((name) => f.key(name.length === 1 ? { name, text: name } : { name }));
  it('moves and deletes by whole letters', () => {
    const f = new Field('μένω'.normalize('NFD'));
    typed(f, 'left', 'left', 'backspace');
    expect(f.value.normalize('NFC')).toBe('μνω');
  });
  it('deletes a word, or back to the start', () => {
    const f = new Field('what does abide');
    typed(f, 'ctrl+w');
    expect(f.value).toBe('what does ');
    typed(f, 'ctrl+u');
    expect(f.value).toBe('');
  });
  it('leaves Enter and Esc to whoever is asking', () => {
    const f = new Field('x', true);
    expect(f.key({ name: 'enter' })).toBe(false);
    expect(f.key({ name: 'esc' })).toBe(false);
    expect(f.key({ name: 'alt+enter' })).toBe(true);
    expect(f.value).toBe('x\n');
  });
});

describe('the page', () => {
  const on = { bg: [0, 0, 0], fg: [255, 255, 255] } as const;
  it('sends only what changed', () => {
    const c = new Canvas();
    c.resize(20, 2);
    c.clear(on);
    c.put(0, 0, 'John 15', on);
    expect(c.flush()).toContain('John 15');
    c.put(5, 0, '16', on);
    const next = c.flush();
    expect(next).toContain('6');
    expect(next).not.toContain('John');
    expect(c.text()[0]).toBe('John 16');
  });
  it('never writes past the edge, and keeps wide letters whole', () => {
    const c = new Canvas();
    c.resize(5, 1);
    c.clear(on);
    c.put(0, 0, '圣经圣', on);
    expect(c.text()[0]).toBe('圣经');
    c.put(3, 5, 'nowhere', on);
    expect(c.text()).toHaveLength(1);
  });
});

describe('the line of keys', () => {
  const said = (w: number) => {
    const c = new Canvas();
    c.resize(w, 3);
    keys(c, PAGES.dark, [['a', 'one'], ['b', 'two'], ['c', 'three'], ['q', 'close']]);
    return c.text()[2]!.trim();
  };
  it('always shows the way out, however narrow it gets', () => {
    expect(said(60)).toBe('a one   b two   c three   q close');
    expect(said(34)).toBe('a one   b two   q close');
    expect(said(14)).toBe('q close');
  });
});

describe('asking from the reader', () => {
  it.each([[31, 9], [34, 10], [90, 24]])('shows the way out at %i by %i, and cuts nothing in the middle of a word', async (w, h) => {
    setHost(nodeHost(':memory:'));
    const canvas = new Canvas();
    canvas.resize(w, h);
    const view: Reader = new Reader({ book: 19, chapter: 23, verse: 1, translation: 'BSB' }, { ask: () => view });
    const s: Screen = { canvas, page: PAGES.dark, draw: () => undefined, open: () => undefined, close: () => undefined, lend: async (work) => work() };
    await view.start(s);
    await view.key({ name: '?', text: '?' }, s);
    view.render(s);
    const page = canvas.text();
    expect(page.at(-1)!.trim()).toMatch(/^enter ask( {3}ctrl\+s keep it for later)? {3}esc never mind$/);
    expect(page.at(-3)!.trim()).toMatch(/^What does .*(\?|…)$/);
    view.ended();
  });
});

describe('what agents write', () => {
  it('sets Markdown without its marks', () => {
    const out = flat(markdown('# Title\n\nSome **bold** and *slanted* text.\n\n- one\n- two\n  goes on\n\n> a verse', 40));
    expect(out).toEqual(['Title', '', 'Some bold and slanted text.', '', '• one', '• two goes on', '', '▎ a verse']);
  });
  it('leaves stars and underscores alone when they are not marks', () => {
    expect(flat(markdown('2 * 3 * 4 and snake_case_name', 40))).toEqual(['2 * 3 * 4 and snake_case_name']);
  });
  it('puts a table side by side, or one under another when there is no room', () => {
    expect(flat(table(['Book', 'Times'], [['John', '40']], 40))[0]).toBe('Book  Times');
    expect(flat(table(['Book', 'Times'], [['John', '40']], 12))).toEqual(['Book: John', 'Times: 40']);
  });
  it('fits any width it is given', () => {
    const md = 'A long paragraph about remaining in the vine.\n\n| a | b | c |\n|---|---|---|\n| one thing | another thing entirely | a third |\n\n1. first item that goes on\n2. second';
    for (const room of [20, 33, 60]) for (const l of flat(markdown(md, room))) expect(width(l)).toBeLessThanOrEqual(room);
  });
});

describe('answering an agent that asks something', () => {
  const q = { id: 'q', question: 'Which?', options: [{ label: 'One', description: '' }, { label: 'Two', description: '', value: '2nd' }] };
  it('takes a number, or your own words', () => {
    expect(readAnswer(q, '1')).toBe('One');
    expect(readAnswer(q, ' 2 ')).toBe('2nd');
    expect(readAnswer(q, 'neither')).toBe('neither');
    expect(readAnswer({ ...q, multiSelect: true }, '1, 2')).toEqual(['One', '2nd']);
  });
  it('won’t guess', () => {
    expect(readAnswer(q, '3')).toBeNull();
    expect(readAnswer(q, '1,2')).toBeNull();
    expect(readAnswer(q, '')).toBeNull();
    expect(readAnswer({ ...q, allowCustomAnswer: false }, 'neither')).toBeNull();
  });
});
