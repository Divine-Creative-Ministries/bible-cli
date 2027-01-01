import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, LayoutAnimation, Platform, type KeyboardMetrics } from 'react-native';

/** Whether the keyboard is on the screen, as it starts to move. */
export function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setUp(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setUp(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return up;
}

/** One that fades away instead of sliding says it went to the very top. */
const covered = (k: KeyboardMetrics | null | undefined) => (k && k.screenY > 0 ? Math.max(0, Dimensions.get('window').height - k.screenY) : 0);

/** How much of the bottom of the screen the keyboard has, moving along with it. Always 0 on Android, where the whole app makes room by itself. */
export function useKeyboardCover(): number {
  const ios = Platform.OS === 'ios';
  const [cover, setCover] = useState(() => (ios ? covered(Keyboard.metrics()) : 0));
  useEffect(() => {
    if (!ios) return;
    const moves = Keyboard.addListener('keyboardWillChangeFrame', (e) => {
      if (e.duration > 10) LayoutAnimation.configureNext({ duration: e.duration, update: { duration: e.duration, type: 'keyboard' } });
      setCover(covered(e.endCoordinates));
    });
    return () => moves.remove();
  }, [ios]);
  return cover;
}
