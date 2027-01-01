/** Who's using this: what they go by, and their picture, the same as on their other devices. */
import React, { useEffect } from 'react';
import { Image, Text, View } from 'react-native';
import { NOBODY_YET, profile, type Profile } from '@/data/user';
import { calledBy, initialsOf } from '@/lib/loginWords';
import { createStore, useRevision, useStore } from '@/lib/store';
import { linkState } from '@/sync/gateway';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { Mark } from './brand';

export interface Me {
  /** there's a login on the account, or another of your devices, so it's more than what this phone made for itself */
  known: boolean;
  /** the name you gave, or the address you log in with */
  called: string | null;
  /** the address you log in with, when the account says */
  address: string | null;
  photo: string | null;
}
/** Read once and shared, so the picture doesn't come in again on every page. */
const mine = createStore<Profile>(NOBODY_YET);
let readAt = -1;

export function useMe(): Me {
  const rev = useRevision('profile');
  useEffect(() => {
    if (readAt === rev) return;
    readAt = rev;
    profile().then(mine.set, () => void (readAt = -1));
  }, [rev]);
  const { name, photo } = useStore(mine);
  const link = useStore(linkState);
  const goesBy = link.status === 'linked' ? link.userDisplay : null;
  // until the account has said, a login shows in what it goes by
  const known = link.status === 'linked' && (link.logins === null ? !!goesBy?.includes('@') : link.logins > 0 || !!link.others);
  return { known, called: calledBy(name, goesBy), address: calledBy(null, goesBy), photo };
}
export const NO_NAME = 'Your account';

export function Face({ called, photo, size }: { called: string | null; photo: string | null; size: number }) {
  const { c } = useTheme();
  const letters = initialsOf(called);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: c.gold }}>
      {photo ? (
        <Image source={{ uri: photo }} style={{ width: size, height: size }} />
      ) : letters ? (
        <Text allowFontScaling={false} style={{ fontFamily: fonts.display, fontSize: size * (letters.length > 1 ? 0.36 : 0.44), color: c.onGold }}>
          {letters}
        </Text>
      ) : (
        <Mark width={size * 0.62} ink={c.onGold} cursor={c.onGold} />
      )}
    </View>
  );
}
