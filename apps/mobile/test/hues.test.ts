import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LEGEND, HIGHLIGHT_COLOR_KEYS } from '@bible-cli/api-schema';
import { colorOn, FIVE, FIVE_KEYS, freeSpot, hueName, LEANS, leanOf, PAGE_OF, rayGlyph, shadeAt } from '@bible-cli/open-light/hues';
import { glyphOf, inkBehind, inkOf, notchOf, palettes, type Kind } from '@/theme/tokens';

/** The letters a font has, from its own table of them. */
function letters(file: string): Set<number> {
  const b = readFileSync(new URL(`../assets/fonts/${file}`, import.meta.url));
  const tables = Array.from({ length: b.readUInt16BE(4) }, (_, i) => ({ tag: b.toString('latin1', 12 + i * 16, 16 + i * 16), at: b.readUInt32BE(20 + i * 16) }));
  const cmap = tables.find((t) => t.tag === 'cmap')!.at;
  const out = new Set<number>();
  for (let i = 0; i < b.readUInt16BE(cmap + 2); i++) {
    const at = cmap + b.readUInt32BE(cmap + 8 + i * 8);
    if (b.readUInt16BE(at) !== 4) continue;
    const n = b.readUInt16BE(at + 6) / 2;
    for (let s = 0; s < n; s++) {
      const [end, start] = [b.readUInt16BE(at + 14 + s * 2), b.readUInt16BE(at + 16 + (n + s) * 2)];
      for (let c = start; c <= end && c < 0xffff; c++) out.add(c);
    }
  }
  return out;
}

describe('the colors on the fan', () => {
  it('are the app’s own five where those stand', () => {
    for (const name of ['light', 'sepia', 'dark'] as const) FIVE_KEYS.forEach((k, i) => expect(palettes[name].highlight[k]).toBe(FIVE[name][i]));
    FIVE_KEYS.forEach((k, i) => expect(palettes.light.swatch[k]).toBe(FIVE.swatch[i]));
    expect([...FIVE_KEYS].sort()).toEqual([...HIGHLIGHT_COLOR_KEYS].sort());
    for (const l of DEFAULT_LEGEND) expect(l.page).toBe(PAGE_OF[l.key]);
  });

  it('look the same as ever for the five, and come from the fan for any other', () => {
    for (const p of Object.values(palettes)) for (const l of DEFAULT_LEGEND) expect([inkBehind(p, l), inkOf(p, l)]).toEqual([p.highlight[l.key], p.swatch[l.key]]);
    const own: Kind = { key: 'sky.abcd1234', page: 48, shade: 2 };
    const recolored: Kind = { key: 'sky', page: 48, shade: 2 };
    for (const k of [own, recolored]) {
      expect(inkBehind(palettes.dark, k)).toBe(colorOn('dark', k));
      expect(inkBehind(palettes.sepia, k)).toBe(colorOn('sepia', k));
      expect(inkOf(palettes.light, k)).toBe(colorOn('swatch', k));
    }
  });

  it('wear a notch that leans the way their color does on the fan', () => {
    const all = Array.from({ length: 66 }, (_, i): Kind => ({ key: 'sky.abcd1234', page: i + 1, shade: 1 }));
    expect([...new Set(all.map(glyphOf))]).toEqual(Array.from({ length: LEANS }, (_, i) => rayGlyph(i)));
    expect(new Set(all.map(notchOf)).size).toBe(LEANS);
    // the five the app starts with lean five ways, so they're told apart without their colors
    expect(new Set(DEFAULT_LEGEND.map(glyphOf)).size).toBe(5);
    expect(new Set(DEFAULT_LEGEND.map(notchOf)).size).toBe(5);
    // the same color is the same notch, whichever kind has it
    for (const l of DEFAULT_LEGEND) expect(glyphOf(l)).toBe(glyphOf({ key: 'sky.abcd1234', page: l.page, shade: l.shade }));
  });

  it('have their marks in the font', () => {
    const has = letters('PlotMono-Regular.ttf');
    for (let i = 0; i < LEANS; i++) expect(has).toContain(rayGlyph(i).charCodeAt(0));
    expect([...has].filter((code) => code >= 0xe000 && code < 0xf900)).toHaveLength(LEANS);
  });

  it('are called something, from one end to the other', () => {
    for (let page = 1; page <= 66; page++) expect(hueName({ page, shade: 1 })).toMatch(/^[a-z ]+$/);
    expect(hueName({ page: 41, shade: 1 })).toBe('blue');
    expect([0, 2, 3].map((shade) => hueName({ page: 58, shade }))).toEqual(['light green', 'deep green', 'dark green']);
  });

  it('start a new one where there’s the most room', () => {
    expect(freeSpot(DEFAULT_LEGEND)).toEqual({ page: 49, shade: 1 });
    const { page } = freeSpot([...DEFAULT_LEGEND, { page: 49 }]);
    expect(Math.min(...[...DEFAULT_LEGEND.map((l) => l.page), 49].map((p) => Math.abs(p - page)))).toBeGreaterThan(5);
    expect(freeSpot([]).page).toBeGreaterThan(0);
  });

  it('are lighter toward the rim', () => {
    expect([1.2, 1, 0.9, 0.7, 0.4, 0.1, 0, -0.5].map(shadeAt)).toEqual([0, 0, 0, 1, 2, 3, 3, 3]);
  });
});
