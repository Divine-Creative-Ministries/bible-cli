/**
 * In place of something that isn't on this phone. A link from an agent works the
 * moment the thing is saved, which can be before this phone has heard of it: so
 * it's asked for first, and only then does the page say it isn't here. The page
 * shows the thing itself as soon as it comes, whatever this says.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';
import { Txt } from '@/components/Txt';
import { Button, Empty } from '@/components/ui';
import { useStore } from '@/lib/store';
import { agentsStore, takeSaves } from '@/sync/agents';
import { linkState } from '@/sync/gateway';
import { useTheme } from '@/theme/ThemeProvider';

/** long enough for the page to find what just came down */
const SETTLES_MS = 600;
/** sooner than this, a wait isn't worth mentioning */
const QUIET_MS = 400;

export function Arriving({ what, children }: { what: 'note' | 'report' | 'question' | 'plan' | 'widget'; children?: React.ReactNode }) {
  const { c } = useTheme();
  const [at, setAt] = useState<'quiet' | 'looking' | 'missing' | 'away' | 'apart'>('quiet');
  const [tries, setTries] = useState(0);
  const waiting = useStore(agentsStore, (s) => s.pending);
  const account = useStore(linkState, (s) => s.status);
  useEffect(() => {
    // the app has only just opened, and is still finding out
    if (account === 'unknown') return;
    if (account !== 'linked') return setAt('apart');
    let on = true;
    const slow = setTimeout(() => setAt('looking'), QUIET_MS);
    const end = (how: 'missing' | 'away') => {
      clearTimeout(slow);
      if (on) setAt(how);
    };
    takeSaves().then(() => setTimeout(() => end('missing'), SETTLES_MS), () => end('away'));
    return () => {
      on = false;
      clearTimeout(slow);
    };
  }, [tries, account]);

  if (at === 'quiet') return null;
  if (at === 'looking')
    return (
      <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 14, padding: 48 }}>
        <ActivityIndicator color={c.text} />
        <Txt soft>Getting this {what}</Txt>
      </View>
    );
  if (at === 'away') return <Empty title="Can’t get it right now" body={`This ${what} isn’t on this phone yet. Check your connection, then try again.`} action={<Button title="Try again" onPress={() => (setAt('looking'), setTries((n) => n + 1))} />} />;
  if (at === 'apart') return <Empty title={`This ${what} isn’t here`} body="It’s in an account this phone isn’t logged in to, or it was deleted." action={<Button title="Log in" onPress={() => router.replace({ pathname: '/sign-in', params: { why: 'back' } })} />} />;
  return (
    <Empty
      title="Not here yet"
      body={waiting ? 'It may be waiting for your OK, still on its way to this phone, or deleted.' : 'It may still be on its way to this phone, or it was deleted.'}
      action={
        waiting || children ? (
          <View style={{ gap: 12 }}>
            {waiting ? <Button title="See what’s waiting" onPress={() => router.replace('/approvals')} /> : null}
            {children}
          </View>
        ) : undefined
      }
    />
  );
}
