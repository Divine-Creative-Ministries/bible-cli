/** A passage the way the app always shows one: reference in Plot Mono, words in the Scripture serif. */
import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { verseTexts, type VerseRow } from '@/data/bible';
import { useSettings } from '@/data/settings';
import { passageName } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, type } from '@/theme/tokens';
import { openAt } from './reader/travel';
import { Txt } from './Txt';
import { Card } from './ui';

/** `from` is the verse this passage was looked up from, so the reader can lead back to it. */
export function PassageCard({ start, end, bar, from }: { start: number; end: number; bar?: string; from?: number }) {
  const { c } = useTheme();
  const translation = useSettings((s) => s.translation);
  const [rows, setRows] = useState<VerseRow[]>([]);
  useEffect(() => {
    let live = true;
    verseTexts(translation, start, Math.min(end, start + 5)).then((r) => live && setRows(r));
    return () => {
      live = false;
    };
  }, [start, end, translation]);
  const ref = passageName(start, end);
  return (
    <Card bar={bar} onPress={() => openAt(start, { end, from })} label={`${ref}. ${rows.map((r) => r.text).join(' ')}`} hint="Opens it in the reader">
      <Txt v="ref">{ref}</Txt>
      {rows.length ? (
        <Text style={[type.quote, { color: c.text, marginTop: 7 }]} numberOfLines={6}>
          {rows.map((r) => (
            <Text key={r.verse_id}>
              {rows.length > 1 ? <Text style={{ fontFamily: fonts.plot, color: c.verseNum, fontSize: 11.5 }}>{r.verse} </Text> : null}
              {r.text}{' '}
            </Text>
          ))}
        </Text>
      ) : null}
    </Card>
  );
}

const SCRIPTS = /([Ͱ-Ͽἀ-῿][Ͱ-Ͽἀ-῿̀-ͯ’'\s]*|[֐-׿יִ-ﭏ][֐-׿יִ-ﭏ\s]*)/;

/** Greek and Hebrew inside a sentence, each in its own face. */
export function withScripts(text: string): React.ReactNode[] {
  return text.split(SCRIPTS).map((part, i) =>
    i % 2 ? (
      <Text key={i} style={{ fontFamily: /[֐-׿יִ-ﭏ]/.test(part) ? fonts.hebrew : fonts.greek }}>
        {part}
      </Text>
    ) : (
      part
    ),
  );
}
