/** A study that was on this phone before somebody else logged in. It's nobody's to read here, and there's a way to have it if it was yours too. */
import React, { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { bringAlong, putAwayHere, type AsideStudy } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { useRevision } from '@/lib/store';
import { Txt } from './Txt';
import { Group, Row } from './ui';

const many = (n: number, what: string) => (n ? `${n.toLocaleString()} ${what}${n === 1 ? '' : 's'}` : '');

/** When it happened for something other than a login. */
export const sayPutAway = (away: boolean): void => void (away && Alert.alert('The study that was here is put away', 'It’s still on this phone, and comes back when its account logs in again. If it’s yours too, you can bring it along in Settings.'));

/** `flush`: on a page that has its own margins. */
export function PutAway({ flush }: { flush?: boolean }) {
  const [all, setAll] = useState<AsideStudy[]>([]);
  // one is put away or comes back with everything in it, notes too
  const rev = useRevision('notes');
  useEffect(() => {
    let open = true;
    void putAwayHere().then((a) => open && setAll(a));
    return () => void (open = false);
  }, [rev]);
  const bring = (a: AsideStudy) =>
    Alert.alert('Bring it along?', 'Only if it’s yours. Everything in it joins the study that’s open here, and goes to your account and your other devices.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Bring it along', onPress: () => void bringAlong(a.id).then(haptic.done) },
    ]);
  if (!all.length) return null;
  return (
    <Group style={flush ? { marginHorizontal: 0 } : { marginTop: 14 }}>
      {all.map((a, i) => (
        <Row
          key={a.id}
          title={a.name ? `The study of ${a.name}` : 'A study from before'}
          subtitle={[[many(a.notes, 'note'), many(a.highlights, 'highlight')].filter(Boolean).join(', '), `Put away on this phone until ${a.name ? 'that account' : 'its account'} logs in again.`].filter(Boolean).join('. ')}
          icon="journal"
          right={<Txt v="label">Bring along</Txt>}
          onPress={() => bring(a)}
          last={i === all.length - 1}
        />
      ))}
    </Group>
  );
}
