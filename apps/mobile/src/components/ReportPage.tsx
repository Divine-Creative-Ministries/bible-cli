import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Anchor, ReportBlock } from '@bible-cli/api-schema';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Field, fieldPalette, Paint, useTheme } from '@/theme/ThemeProvider';
import { MarkPage, MarkPanel } from './marking';
import { AgentIcon } from './ProviderIcon';
import { ReportCover, ReportParts } from './Report';
import { Txt } from './Txt';
import { pageWidth, PushedHeader } from './ui';

/** A report's page: the cover runs up behind the buttons, and once you've read past it they stand on the page. */
export function ReportPage({ title, summary, anchors, blocks, by, line, right, children }: { title: string; summary: string | null; anchors: Anchor[]; blocks: ReportBlock[]; by: string | null; line: string; right?: React.ReactNode; children?: React.ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const field = c.name === 'dark' ? 'night' : 'gold';
  const [cover, setCover] = useState(Infinity);
  const [past, setPast] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Paint palette={past ? c.name : fieldPalette(c.name, field).name}>
        <Bar>
          <PushedHeader right={right} />
        </Bar>
      </Paint>
      <MarkPage contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} onScroll={(e) => setPast(e.nativeEvent.contentOffset.y > cover - 8)}>
        <View onLayout={(e) => setCover(e.nativeEvent.layout.height)}>
          <Field field={field}>
            <ReportCover title={title} summary={summary} anchors={anchors}>
              <View style={styles.by}>
                {by ? <AgentIcon name={by} size={26} /> : null}
                <Txt v="small" style={{ flex: 1 }}>
                  {line}
                </Txt>
              </View>
            </ReportCover>
          </Field>
        </View>
        <View style={pageWidth}>
          <ReportParts blocks={blocks} />
          {children}
        </View>
      </MarkPage>
      <MarkPanel />
    </View>
  );
}
function Bar({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  return <View style={{ backgroundColor: c.bg, zIndex: 1 }}>{children}</View>;
}

const styles = StyleSheet.create({ by: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 } });
