/**
 * Cross-platform bottom action menu (Android Alert dialogs cap at three
 * buttons). Imperative: showMenu({ title, items }) from anywhere. Mount
 * <ActionMenuHost root /> once, and again in any screen presented over the
 * app that shows menus: iOS can only present one from whatever is on top.
 */
import React, { useEffect, useId } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptic } from '@/lib/haptics';
import { createStore, useStore } from '@/lib/store';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { Txt } from './Txt';
import { Button } from './ui';

export interface MenuItem {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  /** the current choice: a gold check */
  selected?: boolean;
  /** before the words, for one that isn't a choice like the others */
  icon?: IconName;
}

interface MenuState {
  title?: string;
  message?: string;
  items: MenuItem[];
}

const menu = createStore<MenuState | null>(null);
/** the last one mounted is on top, and it's the one that answers */
const hosts = createStore<string[]>([]);

export function showMenu(state: MenuState) {
  menu.set(state);
}

export function ActionMenuHost({ root }: { root?: boolean }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const id = useId();
  useEffect(() => {
    hosts.set((h) => (root ? [id, ...h] : [...h, id]));
    return () => hosts.set((h) => h.filter((x) => x !== id));
  }, [id, root]);
  const onTop = useStore(hosts, (h) => h.at(-1) === id);
  const asked = useStore(menu);
  const state = onTop ? asked : null;
  const close = () => menu.set(null);
  return (
    <Modal visible={!!state} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.host}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={close} accessibilityRole="button" accessibilityLabel="Close menu" />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: c.raised, marginBottom: insets.bottom + 8 }]}>
          <ScrollView bounces={false} contentContainerStyle={{ paddingTop: 20, paddingBottom: 14 }}>
            {state?.title ? (
              <Txt v="h2" heading style={styles.title}>
                {state.title}
              </Txt>
            ) : null}
            {state?.message ? (
              <Txt v="small" soft style={styles.message}>
                {state.message}
              </Txt>
            ) : null}
            <View style={{ height: 8 }} />
            {state?.items.map((it, i) => (
              <Pressable
                // people name some of these themselves, so two can say the same
                key={`${i} ${it.label}`}
                accessibilityRole="button"
                accessibilityLabel={it.label}
                accessibilityState={{ selected: !!it.selected }}
                onPress={() => {
                  haptic.pick();
                  close();
                  setTimeout(it.onPress, 0);
                }}
                style={({ pressed }) => [styles.item, pressed && { backgroundColor: c.fill }]}
              >
                {it.icon ? <Icon name={it.icon} size={22} /> : null}
                <Txt v="h3" color={it.destructive ? c.danger : c.text} style={{ flex: 1 }}>
                  {it.label}
                </Txt>
                {it.selected ? (
                  <View style={[styles.check, { backgroundColor: c.gold }]}>
                    <Icon name="check" size={15} color={c.onGold} weight={2.8} />
                  </View>
                ) : null}
              </Pressable>
            ))}
            <Button title="Cancel" variant="secondary" onPress={close} style={{ marginHorizontal: 16, marginTop: 10 }} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  host: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 8 },
  sheet: { borderRadius: radius.sheet, overflow: 'hidden', width: '100%', maxWidth: 520, maxHeight: '82%' },
  title: { paddingHorizontal: 24 },
  message: { paddingHorizontal: 24, paddingTop: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingHorizontal: 24, paddingVertical: 10 },
  check: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
});
