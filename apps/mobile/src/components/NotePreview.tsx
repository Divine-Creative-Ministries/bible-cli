/** A few lines of a note in a list. Bold, italics and bullets show; a heading is a bold line. */
import React, { useMemo } from 'react';
import { starred } from '@/data/user';
import { inline } from './AnswerText';
import { Txt } from './Txt';

const short = (md: string) =>
  starred(md)
    .replace(/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/gm, '')
    .replace(/^\s*#{1,6}\s+(.+?)\s*$/gm, (_, words: string) => `**${words.replace(/\*+/g, '')}**`)
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+(?:\[[ xX]\]\s+)?/gm, '• ')
    .replace(/!?\[([^\]\n]+)\]\([^)\n]*\)/g, '$1')
    .replace(/~~(?=\S)([^~\n]+?)~~/g, '$1')
    // the gaps are for reading it whole, and there are only so many lines here
    .replace(/\n\s*\n/g, '\n')
    .trim();

export function NotePreview({ md, lines = 4 }: { md: string; lines?: number }) {
  const text = useMemo(() => short(md), [md]);
  return text ? <Txt numberOfLines={lines}>{inline(text)}</Txt> : null;
}
