import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { REPORT_BLOCK_TYPES, type PassageText, type Report, type ReportBlock } from '@bible-cli/api-schema';
import { markdown, reportHtml } from '../src/html.ts';
// @ts-expect-error a plain script, with no types of its own
import { file, page } from '../scripts/build.mjs';

const at = { ref: 'John 15:4–5', start: 43015004, end: 43015005 };
const psalm = { ref: 'Psalms 80:8', start: 19080008, end: 19080008 };
const words: PassageText = { ref: at.ref, translation: 'BSB', verses: [{ id: 43015004, text: 'Remain in Me, and I will remain in you.' }, { id: 43015005, text: 'I am the vine; those remaining bear fruit.' }] };
const passages = { '43015004-43015005-BSB': words, '43015004-43015005-KJV': { ...words, translation: 'KJV' } };
const books = new Array<number>(66).fill(0);
books[42] = 40;
books[61] = 24;
const evil = '<img src=x onerror="alert(1)">';

const every: ReportBlock[] = [
  { type: 'text', heading: evil, label: 'inference', text: `${evil}\n\n- **bold** ${evil}` },
  { type: 'idea', text: evil, at: { ...at, ref: evil } },
  { type: 'scripture', heading: evil, at, translation: 'BSB', mark: ['remain', evil], note: evil },
  { type: 'compare', heading: evil, at, translations: ['BSB', 'KJV'], note: evil },
  { type: 'word', heading: evil, word: { strongs: 'G3306', lemma: evil, translit: evil, gloss: evil, total: 64, books }, note: evil },
  { type: 'outline', heading: evil, items: [{ at, text: evil }, { at: psalm, text: evil }] },
  { type: 'thread', heading: evil, items: [{ at, text: evil }, { at: psalm, text: evil }] },
  { type: 'table', heading: evil, columns: [evil, evil], rows: [[evil, evil]] },
  { type: 'questions', heading: evil, items: [{ at, text: evil }] },
];
const report = (blocks: ReportBlock[], more: Partial<Report> = {}): Report => ({ title: 'To abide', summary: null, anchors: [at], refs: [at.ref], tags: [], sources: [], blocks, ...more });

describe('living inside somebody else’s page', () => {
  it('has no style that a chat can set off by naming its own look on the page', async () => {
    // ChatGPT writes <html class="… desktopSkybridge dark">, and a round button here was once called "dark" too
    const css = /<style>(.*?)<\/style>/s.exec(await page())![1]!;
    const taken = ['dark', 'light', 'system', 'desktop', 'mobile', 'web', 'ios', 'android', 'macos', 'inline', 'fullscreen', 'theme', 'root', 'chatgpt', 'claude'];
    expect(taken.filter((name) => new RegExp(`\\.${name}(?![\\w-])`).test(css))).toEqual([]);
  });
  it('sets its font below the body, where a chat sets one that wins', async () => {
    expect(await page()).toContain('body>*{font-family:var(--body)}');
  });
});

describe('a report as HTML', () => {
  it('has something to draw for every kind of part', () => {
    expect(every.map((b) => b.type).sort()).toEqual([...REPORT_BLOCK_TYPES].sort());
    for (const b of every) expect(reportHtml(report([b]), passages)).toContain('<section');
  });

  it('never lets an agent’s words become markup', () => {
    const html = reportHtml(report(every, { title: evil, summary: evil, refs: [evil], sources: [evil] }), passages, { canAsk: true });
    expect(html).not.toMatch(/<img/i);
    // and an attribute can't be broken out of either
    expect(html.match(/data-ask="[^"]*"/)![0]).toContain('&#60;img');
    expect(html).not.toMatch(/ onerror="/);
  });

  it('underlines whole words only, in any case', () => {
    const html = reportHtml(report([every[2]!]), passages);
    expect(html.match(/<mark>[^<]*<\/mark>/g)).toEqual(['<mark>Remain</mark>', '<mark>remain</mark>']);
  });

  it('puts Greek and Hebrew in their own faces, and leaves quotes and accents alone', () => {
    expect(markdown('The word חֶסֶד isn’t “μένω”, café – ok')).toBe('<p>The word <span lang="he" dir="rtl">חֶסֶד</span> isn’t “<span lang="grc">μένω</span>”, café – ok</p>');
  });

  it('keeps the little Markdown agents use, and drops link addresses', () => {
    expect(markdown('- **kosmos (*world*) — all of it.** Then **5 and** **six**')).toBe('<ul><li><strong>kosmos (<em>world</em>) — all of it.</strong> Then <strong>5 and</strong> <strong>six</strong></li></ul>');
    expect(markdown('***both*** and **open')).toBe('<p><strong><em>both</em></strong> and **open</p>');
    expect(markdown('## Notes\n- one\n- *two*\n\n1. first\n\n[Read](javascript:alert(1)) **on**')).toBe('<h3>Notes</h3><ul><li>one</li><li><em>two</em></li></ul><ol><li>first</li></ol><p>Read <strong>on</strong></p>');
  });

  it('says where a word falls, for someone who can’t see the fan', () => {
    const word: ReportBlock = { type: 'word', word: { strongs: 'G3306', lemma: 'μένω', translit: 'menō', gloss: 'to stay', total: 64, books } };
    const html = reportHtml(report([word]), {});
    expect(html).toContain('aria-label="μένω is used 64 times in 2 books. Most in John, 40; 1 John, 24."');
    expect(html.match(/data-book="/g)).toHaveLength(2);
  });

  it('draws one thread for each passage after the first', () => {
    expect(reportHtml(report([every[6]!]), {}).match(/class="thread"/g)).toHaveLength(1);
  });

  it('names a passage whose words aren’t here, and waits for one on its way', () => {
    expect(reportHtml(report([every[2]!]), {})).toContain('Open this passage in Bible CLI to read it.');
    expect(reportHtml(report([every[2]!]), {}, { waiting: true })).toContain('<i class="cursor">');
  });

  it('offers to talk only where the chat can', () => {
    expect(reportHtml(report([every[8]!]), {})).not.toContain('Talk about this');
    expect(reportHtml(report([every[8]!]), {}, { canAsk: true })).toContain('Talk about this');
  });
});

it('the page the gateway serves is built from what’s in src', async () => {
  expect(await readFile(new URL('../src/view.generated.ts', import.meta.url), 'utf8')).toBe(await file());
});
