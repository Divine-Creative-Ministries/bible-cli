/** The consent wording (@bible-cli/study, consent.ts) as the phone shows it, and the two answers, which always carry the same weight. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { CONSENT_FOOT, CONSENT_NO, CONSENT_YES, consentPoints, type ConsentPoint } from '@bible-cli/study';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon, type IconName } from './Icon';
import { Txt } from './Txt';
import { Button, pageWidth } from './ui';

const ICONS: Record<ConsentPoint['key'], IconName> = { shared: 'people', defaults: 'check', changes: 'pen', copy: 'computer', sensitive: 'shield', others: 'agents', control: 'lock' };

/** `before` is the wording someone agreed to earlier: what it didn't say comes first, and is marked. */
export function ConsentText({ before }: { before?: string | null }) {
  const points = consentPoints('Settings → Agents & privacy', before);
  return (
    <>
      {points.map((p, i) => (
        <Point key={p.key} icon={ICONS[p.key]} title={p.title} fresh={p.fresh} last={i === points.length - 1}>
          {p.says}
        </Point>
      ))}
      <Txt v="note" soft style={{ marginTop: 14 }}>
        {CONSENT_FOOT}
      </Txt>
    </>
  );
}

function Point({ icon, title, children, fresh, last }: { icon: IconName; title: string; children: React.ReactNode; fresh?: boolean; last?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[styles.point, { borderTopColor: c.line }, last && { borderBottomColor: c.line, borderBottomWidth: 1 }]}>
      <Icon name={icon} size={22} />
      <View style={{ flex: 1 }}>
        <View style={styles.title}>
          <Txt v="name">{title}</Txt>
          {fresh ? (
            <View style={[styles.fresh, { backgroundColor: c.gold }]}>
              <Txt v="label" color={c.onGold} style={{ fontSize: 13, lineHeight: 17 }}>
                New
              </Txt>
            </View>
          ) : null}
        </View>
        <Txt v="body" soft style={{ marginTop: 3, fontSize: 16, lineHeight: 23 }}>
          {children}
        </Txt>
      </View>
    </View>
  );
}

export function ConsentButtons({ onChoose }: { onChoose: (yes: boolean) => void }) {
  const { c } = useTheme();
  return (
    <View style={[styles.actions, pageWidth]}>
      <Button variant="outline" title={CONSENT_YES} onPress={() => onChoose(true)} style={[styles.choice, { borderColor: c.text }]} />
      <Button variant="outline" title={CONSENT_NO} onPress={() => onChoose(false)} style={[styles.choice, { borderColor: c.text }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  point: { flexDirection: 'row', gap: 14, paddingVertical: 15, borderTopWidth: 1 },
  title: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  fresh: { paddingHorizontal: 8, paddingVertical: 1, borderRadius: 10 },
  actions: { paddingHorizontal: 18, paddingTop: 10, gap: 10 },
  choice: { minHeight: 58, borderRadius: 29 },
});
