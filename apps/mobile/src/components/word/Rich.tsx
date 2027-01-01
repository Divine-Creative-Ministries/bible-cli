/** Dictionary text: meanings stand out, verses open in the reader, and other words open here. */
import React from 'react';
import { Text } from 'react-native';
import { pieces, type LexPiece } from '@/data/words';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { withScripts } from '../Passage';
import { openAt } from '../reader/travel';
import { Txt, type TxtProps } from '../Txt';

export function Rich({ text, from, onVisit, ...rest }: { text: string | LexPiece[]; /** the verse being studied, to come back to */ from?: number; onVisit: (strongs: string) => void } & TxtProps) {
  const { c } = useTheme();
  const link = { color: c.link, textDecorationLine: 'underline' as const };
  return (
    <Txt {...rest}>
      {(typeof text === 'string' ? pieces(text) : text).map((p, i) => {
        if (p.t === 'verse')
          return (
            <Text key={i} accessibilityRole="link" onPress={() => openAt(p.v, { from })} style={link} suppressHighlighting>
              {p.s}
            </Text>
          );
        if (p.t === 'word')
          return (
            <Text key={i} accessibilityRole="link" onPress={() => onVisit(p.strongs)} style={[link, { fontFamily: p.strongs.startsWith('G') ? fonts.greek : fonts.hebrew }]} suppressHighlighting>
              {p.s}
            </Text>
          );
        return p.t === 'bold' ? (
          <Text key={i} style={{ fontFamily: fonts.bodyBold }}>
            {withScripts(p.s)}
          </Text>
        ) : (
          <React.Fragment key={i}>{withScripts(p.s)}</React.Fragment>
        );
      })}
    </Txt>
  );
}
