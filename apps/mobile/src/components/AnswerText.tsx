/**
 * What an agent wrote. It labels each part by how sure it is: OBSERVED is in
 * the text, PATTERN is counted, INFERENCE is a reading of it.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LABELLED } from '@/data/user';
import { fonts } from '@/theme/tokens';
import { Say } from './marking';
import { withScripts } from './Passage';
import { Txt } from './Txt';

/** **bold** (with *italic* in it) and *italic* inside a line; everything else is shown as written. */
export function inline(text: string): React.ReactNode[] {
  return text.split(/(\*\*(?:[^*\n]|\*[^*\n]+\*)+?\*\*|(?<![\w*])[*_][^*_\n]+[*_](?![\w*]))/).map((part, i) => {
    if (i % 2 === 0) return <React.Fragment key={i}>{withScripts(part)}</React.Fragment>;
    const bold = part.startsWith('**');
    return (
      <Text key={i} style={{ fontFamily: bold ? fonts.bodyBold : fonts.bodyItalic }}>
        {bold ? inline(part.slice(2, -2)) : withScripts(part.slice(1, -1))}
      </Text>
    );
  });
}

export function AnswerText({ md }: { md: string }) {
  const blocks = md.split(/\n{2,}|\s+(?=(?:OBSERVED|PATTERN|INFERENCE):)/).filter((b) => b.trim());
  return (
    <View style={{ gap: 14 }}>
      {blocks.map((block, i) => {
        const heading = block.match(/^#{1,6}\s+(.+?)(?:\n([\s\S]*))?$/);
        const body = heading ? (heading[2] ?? '') : block;
        const m = body.match(LABELLED);
        return (
          <View key={i} style={{ gap: 5 }}>
            {heading ? (
              <Txt v="h3" heading>
                {withScripts(heading[1]!.replace(/[*_]{1,2}/g, ''))}
              </Txt>
            ) : null}
            {m ? <Txt v="ref">{m[1]}</Txt> : null}
            {(m ? m[2]! : body)
              .split('\n')
              .filter((l) => l.trim())
              .map((line, j) => {
                const item = line.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/);
                if (!item)
                  return (
                    <Say key={j} as={inline} style={{ lineHeight: 26 }}>
                      {line.replace(/^>\s?/, '')}
                    </Say>
                  );
                return (
                  <View key={j} style={styles.item}>
                    <Txt v="ref" style={{ lineHeight: 26, minWidth: 14 }}>
                      {item[1] ?? '–'}
                    </Txt>
                    <Say as={inline} style={{ flex: 1, lineHeight: 26 }}>
                      {item[2]!}
                    </Say>
                  </View>
                );
              })}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({ item: { flexDirection: 'row', gap: 9 } });
