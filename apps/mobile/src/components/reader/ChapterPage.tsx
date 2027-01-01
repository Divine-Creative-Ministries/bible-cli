import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance, type TextStyle } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { router } from 'expo-router';
import { kindOf, type HighlightKey, type Note } from '@bible-cli/api-schema';
import { loadChapter, type ChapterData } from '@/data/bible';
import { chapterWords, type OrigWord } from '@/data/originals';
import { packStates, type TranslationId } from '@/data/packs';
import { useSettings } from '@/data/settings';
import { chapterInterlinear, inEnglishOrder, type Interlinear } from '@/data/words';
import { highlightsInRange, notesInRange } from '@/data/user';
import { whoAt } from '@/data/who';
import { hang } from '@/lib/greek';
import { haptic } from '@/lib/haptics';
import { chapterBook, chapterName } from '@/lib/names';
import { useRevision, useStore } from '@/lib/store';
import { cap, fonts, glyphOf, hueBehind, inkBehind, measure, motion, radius, space, type } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { trying, useLegend } from '../HighlightColors';
import { aroundChapter, AroundChapter, aroundVerses } from '../around/doors';
import { Icon } from '../Icon';
import { withScripts } from '../Passage';
import { PlanFoot } from '../plan/PlanFoot';
import { Txt } from '../Txt';
import { Press, RoundButton } from '../ui';
import { FollowLine, lineAt, useFollow, type Line } from './follow';
import { goesOn, lastOffsets, layoutChapter, notesByVerse, splitAfter, tokens, withDoubted, type PageBlock, type Piece } from '@bible-cli/scripture/layout';
import { addAnother, LINE_TALL, NoteLine, NoteMark, NotesHere, notesSaid } from './NotesHere';
import { heldWord, panelHeight, selection, toggleVerse } from './selection';
import { arrival, scrolledTo } from './travel';

interface Props {
  translation: TranslationId;
  book: number;
  chapter: number;
  width: number;
  topPad: number;
  bottomPad: number;
  /** compact = parallel pane (smaller, no word tools) */
  compact?: boolean;
  /** `byHand` is false while the page is moving itself */
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>, byHand: boolean) => void;
  /** the verse at the top of the page, each time you stop scrolling */
  onRest?: (verse: number) => void;
}

function useChapter(translation: TranslationId, book: number, chapter: number) {
  const [data, setData] = useState<ChapterData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    loadChapter(translation, book, chapter)
      .then((d) => live && setData(d))
      .catch((e) => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [translation, book, chapter]);
  return { data, error };
}

function useUserMarks(book: number, chapter: number) {
  const hlRev = useRevision('highlights');
  const noteRev = useRevision('notes');
  const [hl, setHl] = useState<Map<number, HighlightKey>>(new Map());
  const [notes, setNotes] = useState<Note[]>([]);
  const legend = useLegend();
  const lo = book * 1e6 + chapter * 1e3;
  useEffect(() => {
    let live = true;
    highlightsInRange(lo, lo + 999).then((rows) => {
      if (!live) return;
      const m = new Map<number, HighlightKey>();
      for (const h of rows) for (let v = Math.max(h.verse_start, lo); v <= Math.min(h.verse_end, lo + 999); v++) m.set(v, h.color_key);
      setHl((was) => (m.size || was.size ? m : was)); // most pages have none, and needn't redraw to say so
    });
    return () => {
      live = false;
    };
  }, [lo, hlRev]);
  useEffect(() => {
    let live = true;
    notesInRange(lo, lo + 999).then((rows) => {
      if (!live) return;
      setNotes((was) => (rows.length || was.length ? rows : was));
    });
    return () => {
      live = false;
    };
  }, [lo, noteRev]);
  return { hl, notes, legend };
}

const NONE: number[] = [];

/** Puts an open word sheet away. The page stays live behind it, so a tap anywhere on the page means "done". */
function closeWord() {
  if (router.canDismiss()) router.dismiss();
}

function ChapterPageImpl({ translation, book, chapter, width, topPad, bottomPad, compact, onScroll, onRest }: Props) {
  const { c, reader } = useTheme();
  const { height } = useWindowDimensions();
  // one at a time: turning a page saves your place, and that mustn't redraw the pages beside it
  const versePerLine = useSettings((s) => s.versePerLine);
  const showHeadings = useSettings((s) => s.headings);
  const verseNumbers = useSettings((s) => s.verseNumbers);
  const wantsInterlinear = useSettings((s) => s.interlinear);
  const inEnglish = useSettings((s) => s.wordOrder === 'english');
  const { data, error } = useChapter(translation, book, chapter);
  const { hl, notes, legend } = useUserMarks(book, chapter);
  const inText = useSettings((s) => s.notesInText);
  const key = book * 1000 + chapter;
  // only the page that holds the selection redraws when it changes
  const selected = useStore(selection, (x) => (x.verses.length && Math.floor(x.verses[0]! / 1000) === key ? x.verses : NONE));
  /** the color those verses are trying on */
  const trial = useStore(trying, (hue) => (selected.length ? hue : null));
  const held = useStore(heldWord, (h) => (!compact && h && !h.aside && Math.floor(h.verseId / 1000) === key ? h : null));
  const originals = useStore(packStates, (p) => p.originals.status === 'installed');
  const interlinear = wantsInterlinear && !compact && originals;
  const [words, setWords] = useState<Map<number, OrigWord[] | Interlinear> | null>(null);
  // the English is only in it when that's the order
  const reading = inEnglish ? translation : null;
  useEffect(() => {
    if (!interlinear) return setWords(null);
    let live = true;
    (reading ? chapterInterlinear(reading, book, chapter) : chapterWords(book, chapter)).then((w) => live && setWords(w)).catch(() => live && setWords(new Map()));
    return () => {
      live = false;
    };
  }, [interlinear, reading, book, chapter]);

  // While a word is open the sheet covers the lower part of the page, so the
  // pressed line moves up to stay in sight, and settles back when it closes,
  // unless you've scrolled on since.
  const scroller = useRef<ScrollViewInstance>(null);
  const at = useRef(0);
  const back = useRef<number | null>(null);
  const byHand = useRef(false);
  const touched = useRef(0);
  const boxes = useRef(new Map<string, { top: number; tall: number }>());
  /** how far down each block its words end, when there's a note under them */
  const wordsEnd = useRef(new Map<string, number>());
  /** where a block's words are, without what's open under them */
  const boxOf = (block: string) => {
    const box = boxes.current.get(block);
    return box && { top: box.top, tall: wordsEnd.current.get(block) ?? box.tall };
  };
  // the page also says it has come to rest when the app moved it, and that isn't you reading on
  const moving = useRef(false);
  const parked = useRef(-1);
  const scrollTo = useCallback((y: number, animated: boolean) => {
    byHand.current = false;
    moving.current = true;
    scroller.current?.scrollTo({ y: Math.max(0, y), animated });
  }, []);
  const track = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      at.current = e.nativeEvent.contentOffset.y;
      if (!compact) scrolledTo.set(key, at.current);
      onScroll?.(e, byHand.current);
    },
    [onScroll, compact, key],
  );
  useEffect(() => {
    if (compact) return;
    scrolledTo.delete(key);
    return () => void scrolledTo.delete(key);
  }, [compact, key]);
  const open = !!held;
  const pressedAt = held?.y;
  useEffect(() => {
    if (!open) {
      if (back.current !== null) scrollTo(back.current, true);
      back.current = null;
      return;
    }
    const line = height * 0.27;
    if (pressedAt === undefined || pressedAt <= line) return;
    if (back.current === null) back.current = at.current;
    const y = at.current + pressedAt - line;
    // after the extra room under the text has been laid out
    const t = setTimeout(() => scrollTo(y, true), 60);
    return () => clearTimeout(t);
  }, [open, pressedAt, height, scrollTo]);

  // Arriving at a verse: the paragraphs it's in report where their lines fall,
  // the page settles on the first of them, and the cursor stands beside it.
  const goal = useStore(arrival, (a) => (a?.chapter === key ? a : null));
  const ready = !!data && (!interlinear || !!words); // the interlinear pushes everything down when it lands
  const laidOut = useRef(false);
  const settled = useRef(0);
  const spots = useRef<{ trip: number; at: Map<string, { top?: number; lines?: Line[] }> }>({ trip: 0, at: new Map() });
  const [marks, setMarks] = useState<{ trip: number; at: Record<string, { top: number; height: number }> }>({ trip: 0, at: {} });
  useEffect(() => {
    if (goal) back.current = null; // closing the word sheet mustn't pull the page back again
  }, [goal]);
  const settle = (y: number) => {
    if (!goal || settled.current === goal.trip) return;
    settled.current = goal.trip;
    scrollTo(y, false);
  };
  // Going back is to a scroll position, so all it needs is the page. The position is
  // the main page's: the lower pane goes by the verse, or stays where it is.
  const backTo = compact && goal?.y ? undefined : goal?.y;
  const goBackTo = () => {
    if (backTo !== undefined && ready && laidOut.current) settle(backTo);
  };
  useEffect(goBackTo);
  const locate = (block: string, first: boolean, span: { from: number; to: number }, found: { top?: number; lines?: Line[] }) => {
    if (!goal) return;
    if (spots.current.trip !== goal.trip) spots.current = { trip: goal.trip, at: new Map() };
    const spot = { ...spots.current.at.get(block), ...found };
    spots.current.at.set(block, spot);
    if (spot.top === undefined || !spot.lines?.length) return;
    const a = lineAt(spot.lines, span.from);
    const z = lineAt(spot.lines, span.to);
    setMarks((m) => ({ trip: goal.trip, at: { ...(m.trip === goal.trip ? m.at : null), [block]: { top: a.y, height: z.y + z.height - a.y } } }));
    if (!first || backTo !== undefined) return;
    // a verse you'd see anyway doesn't move the page; the rest settle a quarter of the way down
    const y = spot.top + a.y;
    const view = compact ? height * 0.4 : height;
    settle(y < view * 0.5 ? 0 : y - Math.max(topPad + lh, view * 0.27));
  };

  // Notes are marked on the last verse they're about. The lower pane has none: it's the same chapter again.
  const noted = useMemo(() => (data && !compact && inText !== 'hidden' ? notesByVerse(notes, data.verses.map((v) => v.verse_id)) : new Map<number, Note[]>()), [notes, data, compact, inText]);
  /** the verses with their notes open. One that's folding away is false until it's gone, so the words don't close over it first */
  const [unfolded, setUnfolded] = useState<ReadonlyMap<number, { open: boolean; from?: number; page?: string }>>(new Map());
  const blocks = useMemo(() => {
    const whole = data ? layoutChapter(data, { versePerLine: versePerLine || interlinear, headings: showHeadings }) : [];
    const page = splitAfter(whole, new Set(inText === 'lines' ? noted.keys() : [...unfolded.keys()].filter((v) => noted.has(v))));
    // the lower pane has the same chapter again, so once is enough
    return compact ? page : withDoubted(page);
  }, [data, versePerLine, showHeadings, interlinear, inText, noted, unfolded, compact]);
  const size = compact ? Math.round(reader.size * 0.85) : reader.size;
  const lh = compact ? Math.round(reader.lineHeight * 0.85) : reader.lineHeight;
  const side = compact ? space.l : Math.max(24, (width - measure.reading) / 2);
  const sel = new Set(selected);
  // a mark goes on its verse's last line: poetry breaks a verse into several
  const lastOffset = useMemo(() => lastOffsets(blocks), [blocks]);
  const ends = (p: Piece) => p.offset === lastOffset.get(p.verseId);
  /** the notes marked after this piece */
  const marked = (p: Piece) => (inText === 'marks' && ends(p) ? noted.get(p.verseId) : undefined);
  // While a note is open, the verses it's about are underlined. One about half the chapter would only underline everything.
  const told = useMemo(() => {
    const out = new Set<number>();
    for (const [verse, { open: is }] of unfolded) if (is) for (const a of (noted.get(verse) ?? []).flatMap((n) => n.anchors)) if (a.end - a.start < 12) for (let v = a.start; v <= a.end; v++) out.add(v);
    return out;
  }, [unfolded, noted]);
  // Android can only underline in the ink of the words
  const about: TextStyle = Platform.OS === 'ios' ? { textDecorationLine: 'underline', textDecorationStyle: 'dotted', textDecorationColor: c.link === c.gold ? c.gold : c.cursor } : { backgroundColor: c.fill };
  // what the card points at is only there while the text is set the same way
  const setting = `${width}/${size}/${reader.family}`;
  const unfold = (verseId: number, from?: number) => {
    if (heldWord.get()) return closeWord();
    haptic.open();
    setUnfolded((was) => new Map(was).set(verseId, was.get(verseId)?.open ? { ...was.get(verseId)!, open: false } : { open: true, from, page: setting }));
  };
  /** where a verse's mark is now, for the card to point at. The plus beside it can take the two of them to the next line */
  const placed = (verseId: number, x: number) =>
    setUnfolded((was) => {
      const it = was.get(verseId);
      return !it?.open || it.from === undefined || Math.abs(it.from - x) < 1 ? was : new Map(was).set(verseId, { open: true, from: x, page: setting });
    });
  const another = (verseId: number) => {
    if (heldWord.get()) return closeWord();
    addAnother(noted.get(verseId)!, verseId);
  };
  const folded = (verseId: number) =>
    setUnfolded((was) => {
      if (was.get(verseId)?.open !== false) return was;
      const next = new Map(was);
      next.delete(verseId);
      return next;
    });

  const onWord = (verseId: number, start: number, end: number, e: GestureResponderEvent) => {
    haptic.open();
    const y = e.nativeEvent.pageY;
    const open = () => {
      const already = heldWord.get();
      heldWord.set({ verseId, start, end, y, aside: compact });
      // the page stays live behind the sheet: holding another word swaps what it shows
      if (already) router.setParams({ v: String(verseId), t: translation, off: String(start), wv: undefined, wn: undefined, s: undefined });
      else router.push({ pathname: '/word', params: { v: String(verseId), t: translation, off: String(start) } });
    };
    if (originals) return open();
    // who somebody was comes with the app, so a name opens without the Greek and Hebrew
    void whoAt(translation, verseId, start).then((who) => (who.length ? open() : router.push('/pack-prompt')), () => router.push('/pack-prompt'));
  };

  const select = (verseId: number) => {
    // behind an open word sheet the verse panel would be out of sight, so this closes the sheet instead
    if (heldWord.get()) return closeWord();
    arrival.set(null); // from here the selection shows where you are
    toggleVerse(verseId);
  };

  // pieceLength() below counts what this draws: keep the two in step
  const renderPiece = (p: Piece, i: number) => {
    const isSel = sel.has(p.verseId);
    const key_ = hl.get(p.verseId);
    const color = key_ && kindOf(legend, key_);
    const press = () => select(p.verseId);
    const verseNo = p.verseId % 1000;
    const mark = p.showNumber && color ? glyphOf(color) : '';
    const number = p.showNumber && verseNumbers && verseNo ? String(verseNo) : '';
    const lit = held?.verseId === p.verseId ? (held.spans ?? [held]) : null;
    const here = marked(p);
    const verse = (
      <Text
        key={`${p.verseId}-${p.offset}-${i}`}
        // words you can press are links unless they say otherwise, and a screen reader would read the
        // paragraph once for itself and again for them. Picking a verse is one of the paragraph's actions.
        accessibilityRole="none"
        onPress={press}
        style={isSel ? { backgroundColor: trial ? hueBehind(c, trial) : c.fillStrong } : color ? { backgroundColor: inkBehind(c, color) } : null}
        suppressHighlighting
      >
        {number || mark ? (
          <Text style={{ fontFamily: fonts.plot, color: isSel ? c.text : c.verseNum, fontSize: Math.round(size * 0.62) }}>
            {number}
            {mark}{' '}
          </Text>
        ) : null}
        <Text style={told.has(p.verseId) ? about : null}>
          {tokens(p.text).map((t) => {
            const from = p.offset + t.at;
            const to = from + t.t.length;
            const span = lit?.find((x) => from < x.end && to > x.start);
            const ink = span ? { backgroundColor: c.held.bg, color: c.held.ink } : null;
            return t.word ? (
              <Text key={t.at} accessibilityRole="none" onPress={press} onLongPress={(e) => onWord(p.verseId, from, to, e)} style={ink} suppressHighlighting>
                {t.t}
              </Text>
            ) : span && to < span.end && from > span.start ? (
              <Text key={t.at} style={ink}>
                {t.t}
              </Text>
            ) : (
              t.t
            );
          })}
        </Text>
        {here ? null : ' '}
      </Text>
    );
    if (!here) return verse;
    // outside the verse's own color, so it's the mark that stands out and not a hole in the highlight
    return (
      <React.Fragment key={`${p.verseId}-${p.offset}-${i}`}>
        {verse}
        {/* this space doesn't break, so a mark never starts a line without its verse's last word */}
        {'\u00a0'}
        <NoteMark notes={here} open={!!unfolded.get(p.verseId)?.open} size={size} line={lh} onPress={(e) => unfold(p.verseId, e.nativeEvent.pageX - side)} onAdd={() => another(p.verseId)} onPlace={(x) => placed(p.verseId, x - side)} />{' '}
      </React.Fragment>
    );
  };

  /** How many characters renderPiece() puts on the page, to find a verse's line inside its paragraph. */
  const pieceLength = (p: Piece) => {
    const mark = p.showNumber && hl.get(p.verseId) ? 1 : 0;
    const number = p.showNumber && verseNumbers && p.verseId % 1000 ? String(p.verseId % 1000).length : 0;
    return (number || mark ? number + mark + 1 : 0) + p.text.length + (marked(p) ? 2 : 0) + 1;
  };
  const follow = useFollow({ book, chapter, off: compact || interlinear, blocks, pieceLength, topPad, height, at, touched, scrollTo });
  const inGoal = (p: Piece) => ready && goal?.start !== undefined && p.verseId >= goal.start && p.verseId <= goal.end!;
  const goalBlocks = goal ? blocks.filter((b) => b.kind === 'para' && b.pieces.some(inGoal)).map((b) => b.key) : [];
  const firstGoal = goalBlocks[0];

  // The verse at the top of the page. How far down its paragraph the page is says
  // which verse that is, near enough: it can only be a line out.
  const rested = (y: number) => {
    if (moving.current) {
      moving.current = false;
      parked.current = y;
    }
    if (!onRest || Math.abs(y - parked.current) < 2) return;
    parked.current = -1;
    const line = y + topPad + 2;
    let place: number | undefined;
    for (const b of blocks) {
      const box = boxOf(b.key);
      if (b.kind !== 'para' || !box) continue;
      if (box.top + box.tall <= line) {
        place = b.pieces.at(-1)?.verseId; // unless something follows it
        continue;
      }
      let chars = Math.max(0, (line - box.top) / box.tall) * b.pieces.reduce((n, p) => n + pieceLength(p), 0);
      place = (b.pieces.find((p) => (chars -= pieceLength(p)) < 0) ?? b.pieces.at(-1))?.verseId;
      break;
    }
    if (place !== undefined) onRest(place);
  };

  // The panel for the verses you pick covers the lower part of the page, so one that
  // would end up behind it moves up into sight. Close enough here too: a line to spare.
  const still = useReducedMotion();
  const covered = useStore(panelHeight);
  const latest = useStore(selection, (x) => (!compact && x.latest && Math.floor(x.latest / 1000) === key ? x.latest : undefined));
  const pane = useRef(height);
  useEffect(() => {
    if (!latest) return;
    // after the extra room under the text has been laid out
    const t = setTimeout(() => {
      let top: number | undefined;
      let end = 0;
      for (const b of blocks) {
        const box = boxOf(b.key);
        if (b.kind !== 'para' || !box) continue;
        const all = b.pieces.reduce((n, p) => n + pieceLength(p), 0);
        let chars = 0;
        for (const p of b.pieces) {
          const from = chars;
          chars += pieceLength(p);
          if (p.verseId !== latest) continue;
          top ??= box.top + (box.tall * from) / all;
          end = box.top + (box.tall * chars) / all;
        }
      }
      if (top === undefined) return;
      const sight = at.current + Math.min(pane.current, height - covered);
      // a long one shows from its beginning
      const by = Math.min(end + lh * 1.5 - sight, top - lh - at.current - topPad);
      if (by > 0) scrollTo(at.current + by, !still);
    }, 60);
    return () => clearTimeout(t);
  }, [latest, covered]);

  // A note that opens under the tab bar brings its verse's last line and itself into sight, or as much of itself as there's room for.
  const showNote = (block: string, tall: number) => {
    const box = boxOf(block);
    if (!box) return;
    const end = box.top + box.tall;
    const sight = at.current + pane.current - Math.min(bottomPad, height * 0.2);
    const by = Math.min(end + tall - sight, end - lh * 2 - topPad - at.current);
    if (by > 0) scrollTo(at.current + by, !still);
  };

  // Closed from its end, a long note would take the page out from under you. Its verse comes back into sight instead.
  const closeFrom = (block: string, verseId: number) => {
    const box = boxOf(block);
    const y = box ? Math.max(0, box.top + box.tall - lh * 2 - topPad) : at.current;
    if (y < at.current) scrollTo(y, !still);
    unfold(verseId);
  };

  const renderBlock = (b: PageBlock, i: number) => {
    if (b.kind === 'doubted')
      return (
        <Press
          key={b.key}
          accessibilityRole="link"
          accessibilityHint="Shows what the translators and the study notes say"
          onPress={() => (heldWord.get() ? closeWord() : aroundVerses([b.verse]))}
          style={styles.doubted}
        >
          <Txt v="note" soft style={{ flexShrink: 1 }}>
            {b.text}
          </Txt>
          <Icon name="right" size={14} color={c.text2} />
        </Press>
      );
    if (b.kind === 'heading') {
      return (
        <Text
          key={b.key}
          accessibilityRole="header"
          style={{ fontFamily: fonts.display, color: c.text, fontSize: Math.round(size * 0.88), lineHeight: Math.round(size * 1.15), marginTop: Math.round(size * 0.75), marginBottom: Math.round(size * 0.42) }}
        >
          {/* a heading that opens with a Hebrew letter still reads left to right */}
          {'\u200e'}
          {withScripts(b.text)}
        </Text>
      );
    }
    const indent = b.style === 'q1' ? 18 : b.style === 'q2' ? 36 : 0;
    const verseId = b.pieces[0]?.verseId;
    const ws = interlinear && verseId ? words?.get(verseId) : undefined;
    // VoiceOver and TalkBack read a paragraph at a time, with one action per verse to select it
    const ids = [...new Set(b.pieces.map((p) => p.verseId))];
    const spoken = b.pieces
      .map((p) => {
        const color = hl.get(p.verseId);
        const n = p.verseId % 1000;
        const says = p.showNumber ? [n ? `Verse ${n}` : '', sel.has(p.verseId) ? 'selected' : '', color ? `highlighted ${kindOf(legend, color).label}` : '', noted.has(p.verseId) ? `has ${notesSaid(noted.get(p.verseId)!)}` : ''].filter(Boolean).join(', ') : '';
        return says ? `${says}. ${p.text}` : p.text;
      })
      .join(' ');
    let from = -1;
    let to = 0;
    let chars = 0;
    for (const p of b.pieces) {
      const n = pieceLength(p);
      if (inGoal(p)) {
        if (from < 0) from = chars;
        to = chars + n - 2;
      }
      chars += n;
    }
    const here = from >= 0 ? { from, to } : null;
    const mark = here && !follow.on && marks.trip === goal!.trip ? marks.at[b.key] : undefined;
    const gap = goesOn(b, blocks[i + 1]) ? 2 : interlinear ? 14 : lh * 0.45;
    // the notes on this block's last verse, once they're open
    const last = b.pieces[b.pieces.length - 1];
    const theirs = last && ends(last) ? noted.get(last.verseId) : undefined;
    const card = theirs && unfolded.get(last!.verseId);
    const line = theirs && inText === 'lines' ? <NoteLine notes={theirs} open={!!card?.open} onPress={() => unfold(last!.verseId)} onAdd={() => another(last!.verseId)} /> : null;
    const opened =
      theirs && card ? (
        <NotesHere
          notes={theirs}
          verse={last!.verseId}
          translation={translation}
          open={card.open}
          from={card.page === setting && card.from !== undefined ? Math.min(Math.max(card.from, 24), width - side * 2 - 24) : undefined}
          onClose={() => closeFrom(b.key, last!.verseId)}
          onShut={() => folded(last!.verseId)}
          onRoom={(tall) => showNote(b.key, tall + (line ? LINE_TALL : 0))}
        />
      ) : null;
    // one bar down the whole passage: only its two ends stop short of the line,
    // and the pieces overlap by more than their rounded corners
    const inset = { top: b.key === firstGoal ? 3 : 0, bottom: b.key === goalBlocks[goalBlocks.length - 1] ? 3 : -gap - 2 };
    return (
      // a new key measures the paragraph afresh, even when it was already on the page
      <View
        key={`${b.key}${here ? `@${goal!.trip}` : ''}${follow.on ? '~' : ''}`}
        onLayout={(e) => {
          const { y: top, height: tall } = e.nativeEvent.layout;
          boxes.current.set(b.key, { top, tall });
          if (here) locate(b.key, b.key === firstGoal, here, { top });
          if (follow.on) follow.spot(b.key, { top });
        }}
        style={{ marginBottom: gap }}
      >
        {mark ? <Animated.View entering={FadeIn.duration(motion.base)} pointerEvents="none" style={[styles.mark, { top: mark.top + inset.top, height: mark.height - inset.top - inset.bottom, backgroundColor: c.cursor }]} /> : null}
        <Text
          onTextLayout={
            here || follow.on
              ? (e) => {
                  const { lines } = e.nativeEvent;
                  if (here) locate(b.key, b.key === firstGoal, here, { lines });
                  if (follow.on) follow.spot(b.key, { lines });
                }
              : undefined
          }
          accessible
          accessibilityLabel={spoken}
          accessibilityActions={ids.flatMap((id) => [
            { name: String(id), label: `${sel.has(id) ? 'Unselect' : 'Select'} verse ${id % 1000}` },
            ...(b.pieces.some((p) => p.verseId === id && marked(p)) ? [{ name: `note ${id}`, label: `${unfolded.get(id)?.open ? 'Close' : 'Open'} ${notesSaid(noted.get(id)!)} on verse ${id % 1000}` }, ...(unfolded.get(id)?.open ? [{ name: `add ${id}`, label: `Add another note on verse ${id % 1000}` }] : [])] : []),
          ])}
          onAccessibilityAction={(e) => {
            const [what, id] = e.nativeEvent.actionName.split(' ');
            if (!id) select(Number(what));
            else if (what === 'add') another(Number(id));
            else unfold(Number(id));
          }}
          style={{ fontFamily: reader.family, fontSize: size, lineHeight: lh, color: c.text, paddingLeft: indent }}
        >
          {b.pieces.map(renderPiece)}
        </Text>
        {ws ? <InterlinearRow verse={ws} verseId={verseId!} translation={translation} held={held?.block} /> : null}
        {line || opened ? (
          <Under onTop={(y) => (y === null ? wordsEnd.current.delete(b.key) : wordsEnd.current.set(b.key, y))}>
            {line}
            {opened}
          </Under>
        ) : null}
      </View>
    );
  };

  return (
    <ScrollView
      ref={scroller}
      style={{ width }}
      onLayout={(e) => {
        pane.current = e.nativeEvent.layout.height;
      }}
      contentContainerStyle={styles.fill}
      onScroll={track}
      onScrollBeginDrag={() => {
        back.current = null;
        byHand.current = true;
        moving.current = false;
        touched.current = Date.now();
      }}
      onScrollEndDrag={(e) => rested(e.nativeEvent.contentOffset.y)}
      onMomentumScrollEnd={(e) => rested(e.nativeEvent.contentOffset.y)}
      onContentSizeChange={() => {
        laidOut.current = ready;
        goBackTo();
      }}
      scrollEventThrottle={32}
      showsVerticalScrollIndicator={false}
    >
      {/* takes the taps that land between the words, and only while a word sheet is open */}
      <View
        onStartShouldSetResponder={() => !!heldWord.get()}
        onResponderRelease={closeWord}
        style={[
          styles.fill,
          {
            paddingTop: topPad,
            paddingBottom: open ? height * 0.66 : bottomPad,
            paddingHorizontal: side,
          },
        ]}
      >
        {error ? <Txt color={c.danger}>{error}</Txt> : null}
        {!data && !error ? <ActivityIndicator style={{ marginTop: 40 }} color={c.text2} /> : null}
        {data ? (
          <>
            {!compact ? (
              <View style={styles.title}>
                <Text accessibilityRole="header" accessibilityLabel={chapterName(book, chapter)} maxFontSizeMultiplier={cap.title} style={[type.display, { color: c.text, flex: 1 }]}>
                  {chapterBook(book)}
                  <Text style={{ color: c.text2 }}> {chapter}</Text>
                </Text>
                <RoundButton icon="around" label={`Around ${chapterName(book, chapter)}`} hint="Notes, people and places" onPress={() => aroundChapter(book, chapter)} />
              </View>
            ) : (
              <Txt v="ref" soft heading style={{ marginBottom: 10 }}>
                {chapterName(book, chapter)} · {translation}
              </Txt>
            )}
            {blocks.map(renderBlock)}
            {follow.on ? <FollowLine left={side - 13} style={follow.style} /> : null}
            {!compact ? (
              <>
                <PlanFoot key={key} book={book} chapter={chapter} />
                <AroundChapter book={book} chapter={chapter} />
                <Txt v="note" soft style={{ marginTop: 26 }}>
                  {translationFooter(translation)}
                </Txt>
              </>
            ) : null}
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

function translationFooter(t: TranslationId): string {
  switch (t) {
    case 'BSB':
      return 'Berean Standard Bible · public domain';
    case 'KJV':
      return 'King James Version · public domain';
    case 'WEB':
      return 'World English Bible · public domain';
    case 'ASV':
      return 'American Standard Version (1901) · public domain';
  }
}

/** Room on both sides for marks that hang off a capital, because text inside text can't be pulled back. */
function centered(surface: string): string {
  const { word, room } = hang(surface, 20);
  return room ? `${word}\u00a0\u00a0` : word;
}

/** Greek or Hebrew under each verse, one block per word. Hebrew runs right to left. In English order the English is on top, and runs as you'd read it. */
function InterlinearRow({ verse, verseId, translation, held }: { verse: OrigWord[] | Interlinear; verseId: number; translation: TranslationId; held?: string }) {
  const { c } = useTheme();
  const words = Array.isArray(verse) ? verse : verse.words;
  const english = useMemo(() => (Array.isArray(verse) ? null : inEnglishOrder(verse)), [verse]);
  const hebrew = words[0]?.lang !== 'G';
  const open = (w: OrigWord, y: number) => {
    haptic.pick();
    const already = heldWord.get();
    heldWord.set({ verseId, start: -1, end: -1, block: `${w.verse_id}:${w.word_num}`, y });
    const params = { v: String(verseId), t: translation, wv: String(w.verse_id), wn: String(w.word_num) };
    if (already) router.setParams({ ...params, off: undefined, s: undefined });
    else router.push({ pathname: '/word', params });
  };
  /** The word, its sound, and its English under it or over it. */
  const block = (w: OrigWord, key: string, says: string, over: boolean) => {
    const on = held === `${w.verse_id}:${w.word_num}`;
    const original = <Text style={{ fontFamily: hebrew ? fonts.hebrew : fonts.greek, fontSize: hebrew ? 24 : 20, lineHeight: hebrew ? 38 : 30, color: on ? c.held.ink : c.name === 'dark' ? c.gold : c.text }}>{centered(w.surface)}</Text>;
    const sound = <Text style={{ fontFamily: fonts.bodyItalic, fontSize: 12, lineHeight: 17, color: on ? c.held.soft : c.text2 }}>{w.translit}</Text>;
    return (
      <Text
        key={key}
        accessibilityRole="button"
        accessibilityLabel={over ? `${says}, from ${w.surface}, ${w.translit}` : `${w.surface}, ${w.translit}, ${says}`}
        onPress={(e) => open(w, e.nativeEvent.pageY)}
        style={[styles.ilBlock, { backgroundColor: on ? c.held.bg : c.card }]}
        suppressHighlighting
      >
        {over ? (
          <>
            <Text style={{ fontFamily: fonts.scripture, fontSize: 16.5, lineHeight: 23, color: on ? c.held.ink : c.text }}>{says}</Text>
            {'\n'}
            {original}
            {'\n'}
            {sound}
          </>
        ) : (
          <>
            {original}
            {'\n'}
            {sound}
            {'\n'}
            <Text style={{ fontFamily: fonts.body, fontSize: 13.5, lineHeight: 18, color: on ? c.held.soft : c.text }}>{says}</Text>
          </>
        )}
      </Text>
    );
  };
  const id = (w: OrigWord) => `${w.verse_id}:${w.word_num}`;
  if (!english) return <View style={[styles.ilRow, { flexDirection: hebrew ? 'row-reverse' : 'row' }]}>{words.map((w) => block(w, id(w), w.gloss, false))}</View>;
  return (
    <View style={[styles.ilRow, { flexDirection: 'row' }]}>
      {english.steps.map((s) =>
        s.word ? (
          block(s.word, s.key, s.text, true)
        ) : (
          <Text key={s.key} accessibilityLabel={`${s.text}, with no one word behind it`} style={[styles.ilPlain, { fontFamily: fonts.scriptureItalic, color: c.text2 }]}>
            {s.text}
          </Text>
        ),
      )}
      {/* the ones English has no word for come last, so none of the verse is missing */}
      {english.silent.map((w) => block(w, id(w), '–', true))}
    </View>
  );
}

/** What's under a paragraph's words. Says where it starts, and when it's gone. */
function Under({ onTop, children }: { onTop: (y: number | null) => void; children: React.ReactNode }) {
  const said = useRef(onTop);
  said.current = onTop;
  useEffect(() => () => said.current(null), []);
  return <View onLayout={(e) => said.current(e.nativeEvent.layout.y)}>{children}</View>;
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  // over a passage that some early manuscripts don't have, and as quiet as a footnote
  doubted: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, marginTop: 6, marginBottom: 4 },
  mark: { position: 'absolute', left: -13, width: 4, borderRadius: 1 },
  ilRow: { flexWrap: 'wrap', gap: 7, marginTop: 9 },
  ilPlain: { fontSize: 16.5, lineHeight: 23, paddingVertical: 8, paddingHorizontal: 3 },
  ilBlock: { textAlign: 'center', paddingVertical: 8, paddingHorizontal: 12, minWidth: 62, borderRadius: radius.m, overflow: Platform.OS === 'ios' ? 'hidden' : undefined },
});

export const ChapterPage = memo(ChapterPageImpl);
