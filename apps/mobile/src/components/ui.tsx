/** Small themed building blocks shared by every screen. */
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, useWindowDimensions, type PressableProps, type StyleProp, type TextInputInstance, type TextInputProps, type ViewStyle } from 'react-native';
import { router } from 'expo-router';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptic } from '@/lib/haptics';
import { useStore } from '@/lib/store';
import { useKeyboardCover } from '@/lib/useKeyboardUp';
import { listening } from '@/listen/player';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, measure, miniPlayer, motion, radius, space, tabBar, TOUCH, type, type Kind, type Palette } from '@/theme/tokens';
import { Face, NO_NAME, useMe } from './Face';
import { Icon, type IconName } from './Icon';
import { HighlightDot } from './marks';
import { Mark } from './brand';
import { Txt } from './Txt';

/** A press that answers right away: the control dips a little under the thumb. */
export function Press({ style, dip = 0.97, ...rest }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; dip?: number }) {
  return <Pressable accessibilityRole="button" {...rest} style={({ pressed }) => [style, pressed && { opacity: 0.72, transform: [{ scale: dip }] }]} />;
}

/** Round button, 40 pt to look at and 44 pt to touch. `solid` is the one main action on a screen. */
export function RoundButton({ icon, label, onPress, solid, on, children, hint, disabled, size, iconColor }: { icon?: IconName; label: string; onPress: () => void; solid?: boolean; /** for one that stays on until it's pressed again */ on?: boolean; children?: React.ReactNode; hint?: string; disabled?: boolean; /** across, when it stands beside full-size buttons */ size?: number; iconColor?: string }) {
  const { c } = useTheme();
  return (
    <Press accessibilityRole={on === undefined ? 'button' : 'switch'} accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ disabled: !!disabled, checked: on }} disabled={disabled} onPress={onPress} style={[styles.touch, size ? { width: size, height: size } : null]} dip={0.92}>
      <View style={[styles.round, size ? { width: size, height: size, borderRadius: size / 2 } : null, { backgroundColor: on ? c.gold : solid ? c.primary : c.fill, opacity: disabled ? 0.4 : 1 }]}>
        {children ?? (icon ? <Icon name={icon} size={21} color={iconColor ?? (on ? c.onGold : solid ? c.primaryIcon : c.text)} /> : null)}
      </View>
    </Press>
  );
}

export const CloseButton = ({ label = 'Close', onPress }: { label?: string; onPress?: () => void }) => <RoundButton icon="close" label={label} onPress={onPress ?? (() => router.back())} />;
export const BackButton = ({ onPress }: { onPress?: () => void }) => <RoundButton icon="left" label="Back" onPress={onPress ?? (() => router.back())} />;

/**
 * Header for modals and sheets. Titles sit left in Compass Sans. Editors pass
 * `left` (Cancel) and `right` (Save) and get a small centered name instead.
 */
export function ModalHeader({ title, right, left, sheet }: { title: string; right?: React.ReactNode; left?: React.ReactNode; sheet?: boolean }) {
  const insets = useSafeAreaInsets();
  // iOS page sheets start below the status bar; Android modals are full screen
  const top = sheet ? 20 : Platform.OS === 'android' ? insets.top + 8 : 16;
  if (left) {
    return (
      <View style={[styles.header, { paddingTop: top }]}>
        <View style={styles.side}>{left}</View>
        <Txt v="name" heading numberOfLines={1} maxFontSizeMultiplier={cap.chrome} style={{ flexShrink: 1, textAlign: 'center' }}>
          {title}
        </Txt>
        <View style={[styles.side, { alignItems: 'flex-end' }]}>{right}</View>
      </View>
    );
  }
  return (
    <View style={[styles.header, pageWidth, { paddingTop: top }]}>
      <Txt v="h1" heading numberOfLines={2} style={{ flex: 1 }}>
        {title}
      </Txt>
      {right ?? <CloseButton />}
    </View>
  );
}

/** The bar at the top of a night sheet, where iOS's own would be black on black. */
export function NightGrip() {
  const { c } = useTheme();
  return Platform.OS === 'ios' ? <View pointerEvents="none" style={[styles.grip, { backgroundColor: c.text2 }]} /> : null;
}

/** Header for screens pushed from Settings: back, then the title below it. */
export function PushedHeader({ title, right }: { title?: string; right?: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[pageWidth, { paddingTop: insets.top + 6 }]}>
      <View style={[styles.header, { paddingTop: 0 }]}>
        <BackButton />
        <View style={{ flex: 1 }} />
        {right}
      </View>
      {title ? (
        <Txt v="title" heading style={{ paddingHorizontal: space.xl, paddingTop: 10, paddingBottom: 6 }}>
          {title}
        </Txt>
      ) : null}
    </View>
  );
}

export interface HeaderAction {
  icon: IconName;
  label: string;
  onPress: () => void;
  solid?: boolean;
}

/** Large title for tab roots, with round actions. Settings always comes first, with your face on it once you're logged in, and the main action last, by the thumb. `wide` is for a page that fills a tablet. */
export function TabTitle({ title, actions = [], right, wide }: { title: string; actions?: HeaderAction[]; right?: React.ReactNode; wide?: boolean }) {
  const insets = useSafeAreaInsets();
  const me = useMe();
  return (
    <View style={[styles.tabTitle, wide ? null : pageWidth, { paddingTop: insets.top + 8 }]}>
      <Txt v="title" heading style={{ flex: 1 }} numberOfLines={1} adjustsFontSizeToFit>
        {title}
      </Txt>
      {right}
      <RoundButton icon="settings" label={me.known ? `Settings. ${me.called ?? NO_NAME}` : 'Settings'} onPress={() => router.push('/settings')}>
        {me.known ? <Face {...me} size={36} /> : undefined}
      </RoundButton>
      {actions.map((a) => (
        <RoundButton key={a.label} icon={a.icon} label={a.label} onPress={a.onPress} solid={a.solid} />
      ))}
    </View>
  );
}

/** Bottom padding for sheets and modals. Android draws behind its navigation bar, so it needs that much more. */
export function useBottomPad(pad: number): number {
  const insets = useSafeAreaInsets();
  return Platform.OS === 'android' ? pad + insets.bottom : pad;
}

/** Room over the title of a page that slides up. iOS starts it below the status bar, and Android fills the whole screen with it. */
export function useModalTop(): number {
  const insets = useSafeAreaInsets();
  return Platform.OS === 'android' ? insets.top + 12 : 22;
}

/** How far the floating tab bar sits above the bottom of the screen. */
export function useTabBarBottom(): number {
  const insets = useSafeAreaInsets();
  return Platform.OS === 'android' ? insets.bottom + 10 : Math.max(insets.bottom - 8, 14);
}

/** Space to leave under scrolling content so the floating tab bar never covers it. */
export function useTabBarSpace(): number {
  const listeningTo = useStore(listening, (l) => !!l);
  return tabBar.height + useTabBarBottom() + 28 + (listeningTo ? miniPlayer.height + miniPlayer.gap : 0);
}

/** Text fades out behind the tab bar instead of running under it. `solid` is the share at the bottom that hides it completely. */
export function BottomFade({ height, color, solid = 0.38 }: { height: number; color: string; solid?: number }) {
  return <View pointerEvents="none" style={[styles.fade, { height, backgroundImage: `linear-gradient(to top, ${color} ${solid * 100}%, ${clear(color)} 100%)` }]} />;
}
/** For words that scroll up under something. */
export function TopFade({ height, color }: { height: number; color: string }) {
  return <View pointerEvents="none" style={[styles.fade, { bottom: undefined, top: 0, height, backgroundImage: `linear-gradient(to bottom, ${color} 12%, ${clear(color)} 100%)` }]} />;
}
/** The same color at zero alpha, so a gradient never passes through gray. */
function clear(hex: string): string {
  const v = parseInt(hex.slice(1), 16);
  return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},0)`;
}

export function SectionLabel({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionLabel}>
      <Txt v="name" soft heading style={{ flex: 1 }}>
        {children}
      </Txt>
      {right}
    </View>
  );
}

export function Card({ children, style, onPress, label, hint, bar }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string; hint?: string; bar?: string }) {
  const { c } = useTheme();
  const inner = (
    <>
      {bar ? <View style={[styles.bar, { backgroundColor: bar }]} /> : null}
      {children}
    </>
  );
  const box = [styles.card, { backgroundColor: c.card }, bar ? { paddingLeft: 27 } : null, style];
  return onPress ? (
    <Press onPress={onPress} accessibilityLabel={label} accessibilityHint={hint} dip={0.985} style={box}>
      {inner}
    </Press>
  ) : (
    <View style={box}>{inner}</View>
  );
}

export function Group({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return <View style={[styles.group, { backgroundColor: c.card }, style]}>{children}</View>;
}

export function Row({
  title,
  subtitle,
  icon,
  left,
  right,
  onPress,
  chevron,
  last,
  danger,
  label,
}: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  left?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  last?: boolean;
  danger?: boolean;
  label?: string;
}) {
  const { c } = useTheme();
  // with very large text a long value drops below the title instead of squeezing it
  const big = useWindowDimensions().fontScale >= 1.6;
  const ink = danger ? c.danger : c.text;
  const lead = left ?? (icon ? <Icon name={icon} size={22} color={ink} /> : null);
  const says = label ?? (subtitle ? `${title}. ${subtitle}` : title);
  const flip = React.isValidElement<ToggleProps>(right) && right.type === Toggle ? right.props : null;
  const inside = (
    <>
      {lead ? <View style={styles.rowIcon}>{lead}</View> : null}
      <View style={[styles.rowBody, big && { flexWrap: 'wrap' }, !last && { borderBottomColor: c.line, borderBottomWidth: StyleSheet.hairlineWidth * 2 }]}>
        <View style={big ? { flexGrow: 1, flexBasis: '62%' } : { flex: 1 }}>
          <Txt v="name" color={ink}>
            {title}
          </Txt>
          {subtitle ? (
            <Txt v="note" soft style={{ marginTop: 1 }}>
              {subtitle}
            </Txt>
          ) : null}
        </View>
        {flip && !onPress ? <View importantForAccessibility="no-hide-descendants">{right}</View> : right}
        {chevron ? <Icon name="right" size={18} color={c.text2} /> : null}
      </View>
    </>
  );
  // the whole row turns its switch, so it's one thing to hear and one easy thing to hit
  if (flip && !onPress) {
    return (
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={says}
        accessibilityState={{ checked: flip.value, disabled: !!flip.disabled }}
        disabled={flip.disabled}
        onPress={() => {
          haptic.pick();
          flip.onValueChange(!flip.value);
        }}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.fill }]}
      >
        {inside}
      </Pressable>
    );
  }
  // a row with nothing to press is plain text, not a dimmed button
  if (!onPress) {
    return right ? (
      <View style={styles.row}>{inside}</View>
    ) : (
      <View accessible accessibilityLabel={says} style={styles.row}>
        {inside}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={says}
      // a screen reader can't get to a switch inside a button, so the button offers it
      accessibilityActions={flip && !flip.disabled ? [{ name: 'flip', label: `Turn ${flip.value ? 'off' : 'on'}` }] : undefined}
      onAccessibilityAction={flip ? (e) => e.nativeEvent.actionName === 'flip' && flip.onValueChange(!flip.value) : undefined}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.fill }]}
    >
      {inside}
    </Pressable>
  );
}

interface ToggleProps {
  value: boolean;
  onValueChange: (v: boolean) => void;
  label?: string;
  disabled?: boolean;
}

/** Gold when it's on. The thumb moves too, so the state never rests on color. In a Row, all of the row turns it. */
export function Toggle({ value, onValueChange, label, disabled }: ToggleProps) {
  const { c } = useTheme();
  const at = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    at.value = withTiming(value ? 1 : 0, { duration: motion.quick });
  }, [value, at]);
  const off = c.fillStrong;
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(at.value, [0, 1], [off, c.gold]) }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: at.value * 20 }], backgroundColor: interpolateColor(at.value, [0, 1], [c.name === 'dark' || c.name === 'lifted' ? '#f3ecdd' : '#fffdf8', c.onGold]) }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => {
        haptic.pick();
        onValueChange(!value);
      }}
      style={{ opacity: disabled ? 0.45 : 1 }}
    >
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.thumb, thumb]} />
      </Animated.View>
    </Pressable>
  );
}

/**
 * Android can round a label's box a hair too narrow, wrap the last word and
 * then hide it, so a label loses its end. A trailing space is measured
 * but never drawn, which leaves enough room.
 */
const snug = (label: string) => (Platform.OS === 'android' ? `${label} ` : label);

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  small,
  label,
  style,
  iconColor,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'plain' | 'gold';
  icon?: IconName;
  disabled?: boolean;
  small?: boolean;
  label?: string;
  style?: StyleProp<ViewStyle>;
  iconColor?: string;
}) {
  const { c } = useTheme();
  const bg = { primary: c.primary, secondary: c.fill, outline: 'transparent', plain: 'transparent', gold: c.gold }[variant];
  const fg = { primary: c.onPrimary, secondary: c.text, outline: c.text, plain: c.link, gold: c.onGold }[variant];
  return (
    <Press
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      hitSlop={small ? 6 : 0}
      style={[styles.button, small && styles.buttonSmall, { backgroundColor: bg, opacity: disabled ? 0.4 : 1 }, variant === 'outline' && { borderWidth: 1.5, borderColor: c.line }, style]}
    >
      {icon ? <Icon name={icon} size={small ? 17 : 20} color={iconColor ?? (variant === 'primary' ? c.primaryIcon : fg)} /> : null}
      <Txt v={small ? 'label' : 'button'} color={fg} maxFontSizeMultiplier={cap.chrome} style={[{ textAlign: 'center', flexShrink: 1 }, variant === 'plain' && { textDecorationLine: 'underline' }]}>
        {variant === 'plain' ? title : snug(title)}
      </Txt>
    </Press>
  );
}

/** A text link. Underlined, because on linen the ink can't be gold. */
export function LinkText({ children, onPress, style, label }: { children: string; onPress: () => void; style?: StyleProp<ViewStyle>; label?: string }) {
  const { c } = useTheme();
  return (
    <Press accessibilityRole="link" accessibilityLabel={label ?? children} hitSlop={10} onPress={onPress} style={[{ alignSelf: 'flex-start', minHeight: 28, justifyContent: 'center' }, style]}>
      <Txt v="label" color={c.link} maxFontSizeMultiplier={cap.chrome} style={{ textDecorationLine: 'underline' }}>
        {children}
      </Txt>
    </Press>
  );
}

/** Views of one screen, underlined in gold: Highlights, Notes, Research. */
export function Tabs<T extends string>({ options, value, onChange, style }: { options: Array<{ value: T; label: string; count?: number }>; value: T; onChange: (v: T) => void; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="tablist" style={[styles.tabs, style]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.count === undefined ? o.label : `${o.label}, ${o.count}`}
            onPress={() => {
              if (!on) haptic.pick();
              onChange(o.value);
            }}
            style={styles.tab}
          >
            <Txt v="h3" soft={!on} maxFontSizeMultiplier={cap.chrome} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
              {snug(o.count === undefined ? o.label : `${o.label} ${o.count}`)}
            </Txt>
            <View style={[styles.underline, { backgroundColor: on ? c.gold : 'transparent' }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** Pick one of a few settings. */
export function Segmented<T extends string>({ options, value, onChange, style }: { options: Array<{ value: T; label: string; wide?: number }>; value: T; onChange: (v: T) => void; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={[styles.seg, { backgroundColor: c.fill }, style]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            onPress={() => {
              if (!on) haptic.pick();
              onChange(o.value);
            }}
            style={[styles.segItem, !!o.wide && { flex: o.wide }, on && { backgroundColor: c.primary }]}
          >
            <Txt v="label" color={on ? c.onPrimary : c.text} maxFontSizeMultiplier={cap.chrome} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {snug(o.label)}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, on, onPress, highlight, icon, count, a11y }: { label: string; on?: boolean; onPress?: () => void; highlight?: Kind; icon?: IconName; count?: number; a11y?: string }) {
  const { c } = useTheme();
  return (
    <Press accessibilityLabel={a11y ?? (count === undefined ? label : `${label}, ${count}`)} accessibilityState={{ selected: !!on }} hitSlop={{ top: 4, bottom: 4 }} onPress={onPress} disabled={!onPress} style={[styles.chip, { backgroundColor: on ? c.gold : c.card, paddingLeft: highlight ? 9 : icon ? 11 : 15 }]}>
      {icon ? <Icon name={icon} size={17} color={on ? c.onGold : c.text2} weight={2.2} /> : null}
      {highlight ? <HighlightDot kind={highlight} size={19} edge={on ? c.onGold : undefined} /> : null}
      <Txt v="label" color={on ? c.onGold : c.text} maxFontSizeMultiplier={cap.chrome} style={{ fontFamily: type.name.fontFamily }}>
        {snug(label)}
      </Txt>
      {count === undefined ? null : (
        <Txt v="refSmall" color={on ? c.onGold : c.text2} maxFontSizeMultiplier={cap.chrome}>
          {count}
        </Txt>
      )}
    </Press>
  );
}

/** The keyboard follows the app's theme, not the phone's. */
export const keyboard = (c: Palette) => (c.name === 'dark' || c.name === 'lifted' ? 'dark' : 'light');

/** A rounded text field. */
export const TextField = React.forwardRef<TextInputInstance, TextInputProps & { icon?: IconName; right?: React.ReactNode; box?: StyleProp<ViewStyle> }>(function TextField({ icon, right, box, style, ...rest }, ref) {
  const { c } = useTheme();
  return (
    <View style={[styles.field, { backgroundColor: c.fill }, box]}>
      {icon ? <Icon name={icon} size={20} color={c.text2} /> : null}
      <TextInput ref={ref} placeholderTextColor={c.text2} selectionColor={c.name === 'light' || c.name === 'sepia' ? c.cursor : c.gold} cursorColor={c.cursor} keyboardAppearance={keyboard(c)} maxFontSizeMultiplier={1.6} {...rest} style={[type.body, { lineHeight: undefined, color: c.text, flex: 1, paddingVertical: 12, minHeight: 50 }, style]} />
      {right}
    </View>
  );
});

/**
 * The room a sheet has left above the keyboard. A sheet starts partway down the
 * screen but always reaches the bottom of it, so it's measured from there: where
 * its top is isn't settled yet when the keyboard comes up along with it.
 */
export function AboveKeyboard({ style, children }: { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return <View style={[{ flex: 1 }, style, { paddingBottom: useKeyboardCover() }]}>{children}</View>;
}

/** What a screen says before there's anything on it: the fan at rest, waiting to be lit. */
export function Empty({ title, body, action, compact }: { title: string; body?: string; action?: React.ReactNode; compact?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[styles.empty, compact && { paddingVertical: 28 }]}>
      <Mark width={compact ? 120 : 168} cut="full" ink={c.fan.dim} cursor={c.fan.cursor} />
      <Txt v="h2" heading style={{ marginTop: 22, textAlign: 'center' }}>
        {title}
      </Txt>
      {body ? (
        <Txt v="small" soft style={{ marginTop: 8, textAlign: 'center' }}>
          {body}
        </Txt>
      ) : null}
      {action ? <View style={{ marginTop: 20, alignSelf: 'stretch' }}>{action}</View> : null}
    </View>
  );
}

/** Keeps pages to a comfortable width on tablets. */
export const pageWidth: ViewStyle = { width: '100%', maxWidth: measure.page, alignSelf: 'center' };

const styles = StyleSheet.create({
  touch: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, paddingBottom: 8, minHeight: 52 },
  side: { flex: 1, minWidth: 74 },
  tabTitle: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 24, paddingRight: 16, paddingBottom: 6 },
  grip: { position: 'absolute', top: 5, alignSelf: 'center', width: 36, height: 5, borderRadius: 3, opacity: 0.5 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  sectionLabel: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 26, marginTop: 26, marginBottom: 9, gap: 10 },
  card: { borderRadius: radius.l, paddingVertical: 17, paddingHorizontal: 19, overflow: 'hidden' },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 9 },
  group: { marginHorizontal: 14, borderRadius: radius.l + 2, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, minHeight: 56 },
  rowIcon: { minWidth: 26, marginRight: 13, alignItems: 'center' },
  rowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingVertical: 13, paddingRight: 16, gap: 10, minHeight: 56 },
  track: { width: 52, height: 32, borderRadius: 16, padding: 3 },
  thumb: { width: 26, height: 26, borderRadius: 13 },
  button: { minHeight: 54, borderRadius: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 22, paddingVertical: 12 },
  buttonSmall: { minHeight: 38, borderRadius: 19, paddingHorizontal: 16, paddingVertical: 7, gap: 6 },
  tabs: { flexDirection: 'row', columnGap: 22, paddingHorizontal: 24, marginBottom: 12 },
  tab: { minHeight: TOUCH, justifyContent: 'flex-end', flexShrink: 1 },
  underline: { height: 3.5, borderRadius: 2, marginTop: 7 },
  seg: { flexDirection: 'row', borderRadius: 24, padding: 4 },
  segItem: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 40, borderRadius: 20, paddingHorizontal: 3 },
  chip: { minHeight: 38, borderRadius: 19, paddingRight: 14, flexDirection: 'row', alignItems: 'center', gap: 7 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, borderRadius: 25, paddingHorizontal: 18 },
  empty: { alignItems: 'center', paddingHorizontal: 38, paddingVertical: 54, maxWidth: 440, alignSelf: 'center' },
});
