/**
 * Reading along: while this chapter is read aloud, the gold line glides down
 * beside the verse you're hearing and the page keeps up with it.
 */
import React, { useCallback, useEffect, useRef, type RefObject } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useStore } from '@/lib/store';
import { listening } from '@/listen/player';
import { useTheme } from '@/theme/ThemeProvider';
import { motion } from '@/theme/tokens';
import type { PageBlock, Piece } from '@bible-cli/scripture/layout';
import { selection } from './selection';

export type Line = { text: string; y: number; height: number };
/** After you move the page yourself it stays where you put it for a while. */
const PATIENCE = 6000;

/** The line a character falls on. */
export function lineAt(lines: Line[], char: number): Line {
  let end = 0;
  for (const l of lines) {
    end += l.text.length;
    if (end > char) return l;
  }
  return lines[lines.length - 1]!;
}

interface Page {
  book: number;
  chapter: number;
  /** a pane that isn't the main page never follows */
  off?: boolean;
  blocks: PageBlock[];
  pieceLength: (p: Piece) => number;
  topPad: number;
  height: number;
  /** how far down the page is now */
  at: RefObject<number>;
  /** when it was last moved by hand */
  touched: RefObject<number>;
  scrollTo: (y: number, animated: boolean) => void;
}

/** `on` while this page is the one being read. Paragraphs then report where they are through `spot`. */
export function useFollow({ book, chapter, off, blocks, pieceLength, topPad, height, at, touched, scrollTo }: Page) {
  const still = useReducedMotion();
  const verse = useStore(listening, (l) => (!off && l && l.book === book && l.chapter === chapter && l.status !== 'failed' && !l.resting ? l.verse : -1));
  const on = verse >= 0;
  const spots = useRef(new Map<string, { top?: number; lines?: Line[] }>());
  const top = useSharedValue(0);
  const tall = useSharedValue(0);
  const shown = useSharedValue(0);

  const place = () => {
    const hide = () => {
      shown.value = withTiming(0, { duration: motion.quick });
    };
    if (verse <= 0) return hide();
    let from: number | undefined;
    let to: number | undefined;
    for (const b of blocks) {
      if (b.kind !== 'para') continue;
      let chars = 0;
      let first = -1;
      let last = 0;
      for (const p of b.pieces) {
        const n = pieceLength(p);
        if (p.verseId % 1000 === verse) {
          if (first < 0) first = chars;
          last = chars + n - 2;
        }
        chars += n;
      }
      if (first < 0) continue;
      const spot = spots.current.get(b.key);
      if (spot?.top === undefined || !spot.lines?.length) return; // it will tell us
      const a = lineAt(spot.lines, first);
      const z = lineAt(spot.lines, last);
      from ??= spot.top + a.y;
      to = spot.top + z.y + z.height;
    }
    if (from === undefined || to === undefined) return hide();
    const glide = { duration: still || !shown.value ? 0 : motion.base * 1.6, easing: Easing.bezier(...motion.curve) };
    top.value = withTiming(from + 3, glide);
    tall.value = withTiming(to - from - 6, glide);
    shown.value = withTiming(1, { duration: motion.quick });
    if (Date.now() - touched.current < PATIENCE || selection.get().verses.length) return;
    const above = from < at.current + topPad;
    const below = Math.min(to, from + height * 0.3) > at.current + height * 0.62;
    if (above || below) scrollTo(from - topPad - height * 0.1, !still);
  };
  // always the latest, for paragraphs that report in after the verse has changed
  const latest = useRef(place);
  useEffect(() => {
    latest.current = place;
    place();
  });
  const spot = useCallback((key: string, found: { top?: number; lines?: Line[] }) => {
    spots.current.set(key, { ...spots.current.get(key), ...found });
    latest.current();
  }, []);

  const style = useAnimatedStyle(() => ({ top: top.value, height: Math.max(0, tall.value), opacity: shown.value }));
  return { on, spot, style };
}

export function FollowLine({ left, style }: { left: number; style: ReturnType<typeof useFollow>['style'] }) {
  const { c } = useTheme();
  return <Animated.View pointerEvents="none" style={[styles.line, { left, backgroundColor: c.cursor }, style]} />;
}

const styles = StyleSheet.create({ line: { position: 'absolute', width: 4, borderRadius: 1 } });
