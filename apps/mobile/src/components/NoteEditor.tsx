/**
 * Where a note is written, with its formatting showing instead of the marks for
 * it. The note itself is Markdown, so every app and every agent can read it.
 *
 * What's kept is only ever changed by you: opening a note and closing it again
 * leaves it exactly as it was. And when a note has something in it that this
 * can't show without losing words, it opens as plain text instead.
 */
import React, { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Platform, StyleSheet, TextInput, useWindowDimensions, type TextInputSelectionChangeEvent } from 'react-native';
import { EnrichedMarkdownTextInput, type EnrichedMarkdownTextInputInstance, type StyleState } from 'react-native-enriched-markdown';
import { saysTheSame, starred, withWords } from '@/data/user';
import type { FollowTyping } from '@/lib/followTyping';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, type as ramp } from '@/theme/tokens';
import { keyboard } from './ui';

export type Format = 'bold' | 'italic' | 'strike' | 'heading' | 'bullets' | 'numbers' | 'indent' | 'outdent';
/** What the words at the cursor are already. Null when the note is open as plain text, which has no formatting to change. */
export type Formats = Pick<StyleState, 'bold' | 'italic' | 'strikethrough' | 'heading' | 'unorderedList' | 'orderedList'> | null;

export interface NoteEditorHandle {
  format: (what: Format) => void;
  /** puts words under what's there, like those of a recording */
  add: (words: string) => void;
}

interface Props {
  ref?: Ref<NoteEditorHandle>;
  /** What it opens with. To open it with something else, give it another key. */
  start: string;
  onChange: (md: string) => void;
  onFormats: (now: Formats) => void;
  onWriting: (writing: boolean) => void;
  placeholder: string;
  autoFocus?: boolean;
  typed: FollowTyping;
}

export function NoteEditor({ ref, start, onChange, onFormats, onWriting, placeholder, autoFocus, typed }: Props) {
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();
  /** On iOS this editor leaves the text size set on the phone to whoever uses it. On Android it sees to that itself. */
  const sized = Platform.OS === 'ios' ? fontScale : 1;
  const heading = (x: Heading) => ({ ...x, fontSize: x.fontSize * sized, color: c.text });
  const rich = useRef<EnrichedMarkdownTextInputInstance>(null);
  const [plain, setPlain] = useState(false);
  const [plainText, setPlainText] = useState(start);
  /** the note as it is now, and as the editor writes what it was opened with */
  const now = useRef(start);
  const opened = useRef<string | null>(null);
  const formats = useRef<Formats>(null);
  /** what's on the page, which is shorter than the note by its marks */
  const shown = useRef(start);

  const change = (md: string) => {
    now.current = opened.current !== null && md === opened.current ? start : md;
    onChange(now.current);
  };
  useEffect(() => {
    let live = true;
    rich.current?.getMarkdown().then(
      (md) => {
        if (!live) return;
        if (saysTheSame(md, start)) {
          opened.current = md;
          if (now.current === md) now.current = start;
          return;
        }
        now.current = start;
        onChange(start);
        onFormats(null);
        setPlain(true);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
    // what it opened with, once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => ({
    format: (what) => {
      const it = rich.current;
      if (!it) return;
      const level = formats.current?.heading.level;
      if (what === 'bold') it.toggleBold();
      else if (what === 'italic') it.toggleItalic();
      else if (what === 'strike') it.toggleStrikethrough();
      else if (what === 'bullets') it.toggleUnorderedList();
      else if (what === 'numbers') it.toggleOrderedList();
      else if (what === 'indent') it.indentList();
      else if (what === 'outdent') it.outdentList();
      // a heading, then a smaller one, then none: turning one on again takes it off
      else it.toggleHeading(!formats.current?.heading.isActive ? 2 : level === 2 ? 3 : (level as 1 | 2 | 3 | 4 | 5 | 6));
    },
    add: (words) => {
      const next = withWords(now.current, words);
      if (rich.current) rich.current.setValue(starred(next));
      else setPlainText(next);
      now.current = next;
      onChange(next);
    },
  }));

  const { onSelectionChange, ...cursor } = typed.cursor(plain ? plainText : shown.current);
  if (plain)
    return (
      <TextInput
        {...cursor}
        onSelectionChange={onSelectionChange}
        value={plainText}
        onChangeText={(text) => {
          setPlainText(text);
          now.current = text;
          onChange(text);
        }}
        onFocus={() => onWriting(true)}
        onBlur={() => onWriting(false)}
        placeholder={placeholder}
        accessibilityLabel="Note"
        placeholderTextColor={c.text2}
        selectionColor={c.cursor}
        keyboardAppearance={keyboard(c)}
        multiline
        textAlignVertical="top"
        style={[ramp.body, styles.field, { color: c.text }]}
      />
    );
  return (
    <EnrichedMarkdownTextInput
      {...cursor}
      ref={rich}
      defaultValue={starred(start)}
      onChangeText={(text) => {
        shown.current = text;
      }}
      onChangeSelection={(selection) => typed.cursor(shown.current).onSelectionChange({ nativeEvent: { selection } } as TextInputSelectionChangeEvent)}
      onChangeMarkdown={change}
      onChangeState={(s) => {
        formats.current = s;
        onFormats(s);
      }}
      onFocus={() => onWriting(true)}
      onBlur={() => onWriting(false)}
      placeholder={placeholder}
      accessibilityLabel="Note"
      placeholderTextColor={c.text2}
      selectionColor={c.cursor}
      cursorColor={c.cursor}
      autoFocus={autoFocus}
      scrollEnabled={false}
      markdownShortcuts
      // only what a note can keep: Markdown has no underline
      formatMenuConfig={{ underline: { enabled: false }, spoiler: { enabled: false } }}
      markdownStyle={{ strong: { color: c.text }, em: { color: c.text }, h1: heading(HEADINGS[0]), h2: heading(HEADINGS[1]), h3: heading(HEADINGS[2]), h4: heading(HEADINGS[2]), h5: heading(HEADINGS[2]), h6: heading(HEADINGS[2]), link: { color: c.link }, list: { itemSpacing: 4 } }}
      style={StyleSheet.flatten([styles.field, { fontFamily: FACE, fontSize: 18 * sized, lineHeight: 27 * sized, color: c.text }])}
    />
  );
}

/** This editor looks a font up by the name inside it, not by ours for it. Its bold and italic are found from there. */
const FACE = Platform.OS === 'ios' ? 'Figtree-Regular' : fonts.body;

interface Heading {
  fontSize: number;
  fontWeight: '700';
}
const HEADINGS = [26, 23, 20].map((fontSize) => ({ fontSize, fontWeight: '700' })) as [Heading, Heading, Heading];

const styles = StyleSheet.create({
  field: { fontSize: 18, lineHeight: 27, minHeight: 150, paddingTop: 14 },
});
