/** A note to read, laid out the way the editor shows it. */
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { noteDoc } from '@/data/user';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { withScripts } from './Passage';
import { Txt } from './Txt';

type Node = ReturnType<typeof noteDoc>;

function words(nodes: Node[] = []): React.ReactNode[] {
  return nodes.map((n, i) => {
    if (n.type === 'hardBreak') return '\n';
    const on = new Set(n.marks?.map((m) => m.type));
    if (!on.size) return <React.Fragment key={i}>{withScripts(n.text ?? '')}</React.Fragment>;
    const face = on.has('bold') ? (on.has('italic') ? fonts.bodyBoldItalic : fonts.bodyBold) : on.has('italic') ? fonts.bodyItalic : undefined;
    return (
      <Text key={i} style={{ ...(face ? { fontFamily: face } : null), ...(on.has('strike') ? { textDecorationLine: 'line-through' } : null) }}>
        {withScripts(n.text ?? '')}
      </Text>
    );
  });
}

/** A quote's own words, or nothing if the lines aren't one. The editor keeps the `>` an agent typed, and here it's a bar down the side. */
function quote(nodes: Node[] = []): Node[] | null {
  const opens = (n: Node | undefined) => /^\s*>/.test(n?.text ?? '');
  if (!opens(nodes[0])) return null;
  return nodes.map((n, i) => (opens(n) && (!i || nodes[i - 1]!.type === 'hardBreak') ? { ...n, text: n.text!.replace(/^\s*>\s?/, '') } : n));
}

function Part({ node }: { node: Node }) {
  const { c } = useTheme();
  const said = node.type === 'paragraph' ? quote(node.content) : null;
  if (said)
    return (
      <View style={[styles.quote, { borderLeftColor: c.gold }]}>
        <Txt style={styles.words}>{words(said)}</Txt>
      </View>
    );
  switch (node.type) {
    case 'heading':
      return (
        <Txt v={(node.attrs?.level ?? 2) > 2 ? 'h3' : 'h2'} accessibilityRole="header" style={styles.heading}>
          {words(node.content)}
        </Txt>
      );
    case 'bulletList':
    case 'orderedList':
      return (
        <View style={{ gap: 5 }}>
          {node.content?.map((item, i) => (
            <View key={i} style={styles.item}>
              <Txt v="ref" style={styles.point}>
                {node.type === 'bulletList' ? '–' : (node.attrs?.start ?? 1) + i}
              </Txt>
              <View style={{ flex: 1, gap: 5 }}>
                <Parts nodes={item.content} />
              </View>
            </View>
          ))}
        </View>
      );
    default:
      return node.content?.length ? <Txt style={styles.words}>{words(node.content)}</Txt> : null;
  }
}
const Parts = ({ nodes = [] }: { nodes?: Node[] }) => nodes.map((n, i) => <Part key={i} node={n} />);

export function NoteText({ md }: { md: string }) {
  const doc = useMemo(() => noteDoc(md), [md]);
  return (
    <View style={{ gap: 12 }}>
      <Parts nodes={doc.content} />
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { marginTop: 6 },
  words: { lineHeight: 26 },
  quote: { borderLeftWidth: 3, paddingLeft: 12 },
  item: { flexDirection: 'row', gap: 9 },
  point: { lineHeight: 26, minWidth: 14 },
});
