import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { useSettings } from '@/data/settings';
import { fontSizes, lineHeights, palettes, scriptureFonts, type Palette, type PaletteName } from './tokens';

export interface Theme {
  c: Palette;
  reader: {
    size: number;
    lineHeight: number;
    family: string;
    italic: string;
    bold: string;
  };
}

const Ctx = createContext<Theme | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const scheme = useColorScheme();
  const themeSetting = useSettings((s) => s.theme);
  const sizeIdx = useSettings((s) => s.fontSizeIndex);
  const font = useSettings((s) => s.font);
  const spacing = useSettings((s) => s.lineSpacing);
  const value = useMemo<Theme>(() => {
    const name = themeSetting === 'system' ? (scheme === 'dark' ? 'dark' : 'light') : themeSetting;
    const size = fontSizes[sizeIdx] ?? 21;
    const f = scriptureFonts[font];
    return {
      c: palettes[name],
      reader: { size, lineHeight: Math.round(size * lineHeights[spacing]), family: f.regular, italic: f.italic, bold: f.bold },
    };
  }, [scheme, themeSetting, sizeIdx, font, spacing]);
  // so the keyboard, and anything else that's the iPhone's own, is as light or dark as the page
  useEffect(() => {
    if (Platform.OS === 'ios') Appearance.setColorScheme(themeSetting === 'system' ? 'unspecified' : themeSetting === 'dark' ? 'dark' : 'light');
  }, [themeSetting]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The palette the reader chose, from inside a field or picture that has its own. */
export function useThemePalette(): Palette {
  const scheme = useColorScheme();
  const theme = useSettings((s) => s.theme);
  return palettes[theme === 'system' ? (scheme === 'dark' ? 'dark' : 'light') : theme];
}

export function useTheme(): Theme {
  const t = useContext(Ctx);
  if (!t) throw new Error('useTheme outside ThemeProvider');
  return t;
}

/** Which palette a field uses on top of the current theme. A night reader never gets a gold screen. */
export function fieldPalette(current: PaletteName, field: 'gold' | 'night'): Palette {
  const isDark = current === 'dark' || current === 'lifted';
  if (field === 'gold') return isDark ? palettes[current] : palettes.gold;
  return isDark ? palettes.lifted : palettes.dark;
}

/** Everything inside reads its colors from a gold or night field, whatever the theme. */
export function Field({ field, always, children }: { field: 'gold' | 'night'; always?: boolean; children: React.ReactNode }) {
  const theme = useTheme();
  const value = useMemo(() => ({ ...theme, c: always ? palettes[field === 'gold' ? 'gold' : 'dark'] : fieldPalette(theme.c.name, field) }), [theme, field, always]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Everything inside reads its colors from one palette, whatever the theme: for words over a picture. */
export function Paint({ palette, children }: { palette: PaletteName; children: React.ReactNode }) {
  const theme = useTheme();
  const value = useMemo(() => ({ ...theme, c: palettes[palette] }), [theme, palette]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
