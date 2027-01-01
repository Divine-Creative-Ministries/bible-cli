/**
 * Every tap the app can make, in one place. Phones that turn touch feedback off
 * in system settings stay silent, and nothing here ever throws.
 */
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

const quiet = (p: Promise<unknown>) => void p.catch(() => undefined);
const android = Platform.OS === 'android';
// Segment ticks arrived in Android 14. Before that the clock tick is the closest click.
const tickType = android && Number(Platform.Version) >= 34 ? Haptics.AndroidHaptics.Segment_Tick : Haptics.AndroidHaptics.Clock_Tick;

export const haptic = {
  /** one click per book as a thumb crosses the fan */
  tick: () => quiet(android ? Haptics.performAndroidHapticsAsync(tickType) : Haptics.selectionAsync()),
  /** the firmer click between Malachi and Matthew */
  testament: () => quiet(android ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Context_Click) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** a small thing was chosen or switched */
  pick: () => quiet(android ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Context_Click) : Haptics.selectionAsync()),
  /** a held word opens */
  open: () => quiet(android ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Long_Press) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** a mark lands on the page */
  mark: () => quiet(android ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** something finished: a plan day, a saved note */
  done: () => quiet(android ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm) : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
};
