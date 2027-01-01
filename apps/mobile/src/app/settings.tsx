import React, { useCallback, useState } from 'react';
import { Alert, Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { askToLogOut } from '@/components/account';
import { useMe } from '@/components/Face';
import { Icon } from '@/components/Icon';
import { KeepSwitch } from '@/components/KeepSwitch';
import { WholeBibleRow } from '@/components/listen/WholeBibleRow';
import { PackStatus } from '@/components/PackStatus';
import { Person } from '@/components/Person';
import { PutAway } from '@/components/PutAway';
import { Txt } from '@/components/Txt';
import { UpdateRow, VersionRow } from '@/components/Update';
import { Group, pageWidth, PushedHeader, Row, SectionLabel, Toggle } from '@/components/ui';
import { trail } from '@/components/reader/travel';
import { BackupError, countsOf, describeCounts, restoreBackup, type Backup } from '@/data/backup';
import { forgetKept } from '@/data/keepAudio';
import { clearBackups, pickBackup, saveBackup, shareBackup } from '@/data/backupFile';
import { DEFAULT_SETTINGS, settings, updateSettings, useSettings } from '@/data/settings';
import { deleteAllLocalData } from '@/data/user';
import { close } from '@/listen/player';
import { clearSounds } from '@/listen/soundFile';
import { closeSpoken } from '@/listen/spoken';
import { otherDevices } from '@/lib/agentWords';
import { ALL } from '@/lib/prayerTimes';
import { keyIsKept, WAY, whoCanOpen } from '@/lib/loginWords';
import type { Seen } from '@/lib/seen';
import { useStore } from '@/lib/store';
import { clock, turnOffDaylight } from '@/sync/daylight';
import { stopReminding, useReminder } from '@/sync/praying';
import { forgetLeft, keyBackup, onlyWayIn, studySync, useAgreed, useLocked, useNewWording, usePrayersHidden } from '@/sync/devices';
import { sharesAny } from '@/sync/links';
import { hasLiveCards, setLiveCard } from '@/sync/live';
import { loadLogins, logins } from '@/sync/logins';
import { setSharing } from '@/sync/readingContext';
import { useSeen } from '@/sync/seen';
import { deleteAccount, isLinked, linkState, refreshStatus, setKeepReports, syncConsent, trouble, unlink, withdrawConsent, withdrawing } from '@/sync/gateway';
import { resendStudy } from '@/sync/study';
import { eraseWatch } from '@/sync/watch';
import { useTheme } from '@/theme/ThemeProvider';

/** What agents can see right now, said in full: this is the one place that shows it. */
const SEEN: Record<Seen, string> = {
  none: 'Nothing. No agent is connected.',
  ask: 'Only what you send them. Your page and your study wait until you agree.',
  off: 'The parts of your study you allow, but not the page you’re on',
  hidden: 'The parts of your study you allow, but not the page you’re on',
  live: 'Live: the page you’re on, and the parts of your study you allow',
  offline: 'Your page is paused while you’re offline. It starts again by itself.',
  error: 'Your page is paused. It couldn’t be shared just now.',
};

export default function SettingsScreen() {
  const { c } = useTheme();
  const s = useSettings();
  const consent = useAgreed();
  const newWording = useNewWording();
  const prayersHidden = usePrayersHidden();
  const late = useStore(withdrawing);
  const link = useStore(linkState);
  const synced = useStore(studySync, (x) => x.on);
  const { seen, yes } = useSeen();
  const live = seen === 'live';
  const cards = useStore(linkState, hasLiveCards);
  const insets = useSafeAreaInsets();
  const praying = useReminder(ALL);
  const [busy, setBusy] = useState(false);
  const locked = useLocked();
  const me = useMe();
  const ways = useStore(logins);
  const has = link.status === 'linked' ? link.logins : null;
  useFocusEffect(
    useCallback(() => {
      if (has) void loadLogins().catch(() => undefined);
    }, [has]),
  );

  const during = async (work: () => Promise<void>, title: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (e) {
      Alert.alert(title, e instanceof BackupError ? e.message : 'Nothing was changed. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  const share = () => void during(shareBackup, 'Couldn’t make the backup');
  const save = () =>
    void during(async () => {
      if (await saveBackup()) Alert.alert('Backup saved', 'It’s in the folder you chose.');
    }, 'Couldn’t save the backup');
  const backUp = () =>
    Platform.OS === 'android'
      ? Alert.alert('Back up my data', 'Save the file to a folder on this device, or send it to another app.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Send to an app', onPress: share },
          { text: 'Save to a folder', onPress: save },
        ])
      : share();
  const restore = async (b: Backup) => {
    const added = describeCounts(await restoreBackup(b));
    void resendStudy();
    Alert.alert('Backup restored', added ? `Added or updated ${added}.` : 'Everything in it was already here.');
  };
  const choose = async () => {
    const picked = await pickBackup();
    if (!picked) return;
    const { backup: b, done } = picked;
    const from = b.at ? `Made on ${new Date(b.at).toLocaleDateString(undefined, { dateStyle: 'long' })}. ` : '';
    Alert.alert('Restore this backup?', `${from}It has ${describeCounts(countsOf(b)) || 'only settings'}.\n\nWhat’s on this device stays, and anything missing is added, including things you deleted after the backup was made.`, [
      { text: 'Cancel', style: 'cancel', onPress: done },
      { text: 'Restore', onPress: () => void during(() => restore(b), 'Couldn’t restore the backup').finally(done) },
    ]);
  };

  /** The account goes first. If it can't, everything stays: this phone may hold the only key that could ever erase it. */
  const erase = async (account: () => Promise<void>) => {
    try {
      if (isLinked()) await account();
    } catch (e) {
      // signed out from another device in the meantime counts as gone
      if (isLinked()) return Alert.alert('Nothing was deleted', trouble(e));
    }
    await turnOffDaylight().catch(() => undefined);
    stopReminding();
    close();
    closeSpoken();
    forgetKept();
    await deleteAllLocalData();
    await forgetLeft();
    clearSounds();
    await eraseWatch();
    trail.set([]);
    settings.set({ ...DEFAULT_SETTINGS });
    try {
      clearBackups();
    } catch {
      // only the copy in the cache, which the phone clears by itself; the rest is already gone
    }
    router.replace('/onboarding');
  };
  const askToErase = async () => {
    if (isLinked()) {
      try {
        await refreshStatus(); // what happens to the account depends on who else is on it
      } catch (e) {
        if (isLinked()) return Alert.alert('Nothing was deleted', `Your private account has to be erased with everything else, and that needs a connection. ${trouble(e)}`);
      }
    }
    const link = linkState.get();
    const goes = 'Highlights, notes, recordings, research, plans, history and settings on this device are erased';
    const links = sharesAny() ? ' Links you’ve shared stop working if the account goes.' : '';
    const last = 'This cannot be undone. Make a backup first if you might want them again.';
    const cancel = { text: 'Cancel', style: 'cancel' as const };
    const all = { text: 'Delete', style: 'destructive' as const, onPress: () => void erase(deleteAccount) };
    if (link.status !== 'linked') return Alert.alert('Delete everything?', `${goes}. ${last}`, [cancel, all]);
    if (onlyWayIn(link)) return Alert.alert('Delete everything?', `${goes}, and so is your private account.${sharesAny() ? ' Links you’ve shared stop working.' : ''} ${last}`, [cancel, all]);
    const mine = { text: 'Delete from this phone', style: 'destructive' as const, onPress: () => void erase(unlink) };
    if (!link.owner) return Alert.alert('Delete everything?', `${goes}, and it leaves the account it shares. ${last}`, [cancel, mine]);
    if (!link.others) {
      // a login brings back the account. When it doesn't bring the key too, this may be the only phone that can open what's saved in it
      const back = !studySync.get().on ? 'Nothing is saved to it, so there’d be nothing to bring back.' : keyIsKept(link.keyCopy) || link.recoveryAt || keyBackup.get() === 'away' ? 'Log in again and your study comes back.' : 'Your study there couldn’t be opened again, because this phone has the only key to it. Make a recovery code first, in Logins.';
      return Alert.alert('Delete everything?', `${goes}. Your account can stay, since you have a login. ${back} Or delete that too, for good.${links}`, [cancel, mine, { ...all, text: 'Delete the account too' }]);
    }
    Alert.alert('Delete everything?', `${goes}. Your private account is on ${otherDevices(link.others)} too, so choose whether it stays there.${links} ${last}`, [cancel, mine, { ...all, text: 'Delete the account too' }]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader title="Settings" />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}>
        <Person me={me} />
        <Group>
          <UpdateRow />
          <Row title="All tools" subtitle="Everything Bible CLI can do, in one list" icon="list" onPress={() => router.push('/tools')} chevron last />
        </Group>

        <SectionLabel>Bible</SectionLabel>
        <Group>
          <WholeBibleRow />
          <Row title="Versions" subtitle="BSB, KJV, WEB, ASV" icon="bible" onPress={() => router.push('/versions')} chevron />
          <Row title="Greek & Hebrew" icon="original" right={<PackStatus id="originals" />} />
          <Row title="Request a translation" icon="message" onPress={() => router.push('/request')} chevron last />
        </Group>

        <SectionLabel>Reading</SectionLabel>
        <Group>
          <Row title="Text & display" subtitle="Size, typeface, theme, spacing" icon="pen" onPress={() => router.push('/display')} chevron />
          <Row title="Light for today" subtitle={s.daylight ? `A verse every day at ${clock(s.daylight)}` : 'A verse a day, as a notification'} icon="sun" onPress={() => router.push('/daylight')} chevron />
          <Row title="Reminder to pray" subtitle={praying ?? 'At the time and on the days you choose'} icon="bell" onPress={() => router.push('/remind')} chevron />
          <Row title="Home screen" subtitle={Platform.OS === 'ios' ? 'The app’s icon, and its widgets' : 'Its widget'} icon="phone" onPress={() => router.push('/home-screen')} chevron />
          <Row title="Pause reading history" icon="clock" right={<Toggle value={s.pauseHistory} onValueChange={(v) => updateSettings({ pauseHistory: v })} label="Pause reading history" />} last />
        </Group>

        <SectionLabel>Agents & privacy</SectionLabel>
        <Group>
          {newWording ? <Row title="What you agreed to has changed" subtitle="Read the new wording, then choose. Until you do, everything stays the way you agreed to." icon="shield" onPress={() => router.push('/consent')} chevron /> : null}
          <Row
            title={consent ? 'Agents may read my study data' : late ? 'Agents may still read my study data' : 'Agents can’t read my study data'}
            subtitle={late ? 'You’ve withdrawn consent, but Bible CLI can’t be reached to erase the copy it keeps for them. This phone keeps trying, and sends no more of it.' : s.consent?.granted ? `Agreed ${new Date(s.consent.at).toLocaleDateString()} · text ${s.consent.textVersion}` : consent ? 'Agreed on another of your devices' : 'Scripture tools and things you send still work'}
            icon={consent ? 'shieldCheck' : late ? 'clock' : 'shieldOff'}
          />
          {late ? <Row title="Try again now" icon="inStep" onPress={() => void syncConsent()} /> : null}
          <Row
            title={consent ? 'Withdraw consent' : 'Give consent'}
            icon={consent ? 'close' : 'check'}
            subtitle={consent ? 'Stops every agent reading the page you’re on, your notes, highlights, questions, research, plans and history immediately' : 'Review what’s shared, then choose'}
            danger={consent}
            onPress={() =>
              consent
                ? Alert.alert('Withdraw consent?', 'Agents will no longer be able to read your notes or study data, and the copy Bible CLI keeps for them is erased. They stay connected until you disconnect them.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Withdraw', style: 'destructive', onPress: () => void withdrawConsent() },
                  ])
                : router.push('/consent')
            }
          />
          <Row
            title="Share what I’m reading"
            icon="eye"
            subtitle={seen === 'none' ? 'Starts once an agent is connected and you’ve agreed' : yes ? 'Book, chapter, translation and selected verses, live' : 'Agents get it once you agree to let them read your study'}
            right={<Toggle value={s.shareReading} onValueChange={(v) => void setSharing(v)} label="Share what I’m reading" />}
          />
          <Row
            title="What agents can see right now"
            subtitle={seen === 'off' && !yes ? SEEN.ask : SEEN[seen]}
            left={
              // gold on night, the agents' own colors, only while they can see your page
              <View style={[styles.seen, live ? { backgroundColor: c.agent.bg, borderColor: c.agent.line } : { borderColor: c.line, borderStyle: seen === 'offline' || seen === 'error' ? 'dashed' : 'solid' }]}>
                <Icon name={live || seen === 'offline' || seen === 'error' ? 'live' : 'eyeOff'} size={19} color={live ? c.agent.ink : c.text2} />
              </View>
            }
            onPress={() => router.push('/sharing')}
            chevron
          />
          <Row
            title="Agents can see new notes"
            icon="note"
            subtitle={prayersHidden ? 'Prayers start hidden. You can change any note.' : 'Prayers too. You can hide any note.'}
            right={<Toggle value={s.notesVisibleDefault} onValueChange={(v) => updateSettings({ notesVisibleDefault: v })} label="Agents can see new notes" />}
          />
          {link.status === 'linked' && link.keepReports !== null ? (
            <Row
              title="Keep every report"
              icon="journal"
              subtitle="A report an agent makes in a chat goes into your Journal by itself. Off, it’s kept only when you ask."
              right={<Toggle value={link.keepReports} onValueChange={(v) => void setKeepReports(v).catch((e) => Alert.alert('Nothing was changed', trouble(e)))} label="Keep every report" />}
            />
          ) : null}
          {cards ? (
            <Row
              title="Agents on the lock screen"
              icon="live"
              subtitle="A card while one works. Its name, its latest step and how many go through Apple, never what you asked."
              right={<Toggle value={s.liveCard} onValueChange={setLiveCard} label="Agents on the lock screen" />}
            />
          ) : null}
          <Row title="What agents changed" subtitle="The last 30 days, and Undo for each" icon="pen" onPress={() => router.push('/changes')} chevron />
          <Row title="Connected agents" subtitle="What each one can read and save" icon="agents" onPress={() => router.dismissTo('/agents')} chevron last />
        </Group>

        <SectionLabel>Account & data</SectionLabel>
        <Group>
          <KeepSwitch />
          {me.known ? (
            <Row
              title="Logins"
              subtitle={locked ? 'You’re logged in, and your study is still locked' : ways?.length ? ways.map((l) => WAY[l.way]).filter((w, i, all) => all.indexOf(w) === i).join(', ') : has ? 'The ways back into your account' : 'None yet, so your devices are the only way in'}
              icon="key"
              onPress={() => router.push('/logins')}
              chevron
            />
          ) : null}
          <Row
            title="Your devices"
            subtitle={link.status !== 'linked' ? 'Use your study on another phone or a computer' : link.others ? `This one and ${otherDevices(link.others)}` : 'Only this one'}
            icon="computer"
            onPress={() => router.push('/devices')}
            chevron
          />
          {link.status === 'linked' ? <Row title="Links you’ve shared" subtitle="See them all, and stop any of them" icon="share" onPress={() => router.push('/links')} chevron /> : null}
          <Row title="Recently Deleted" subtitle="Notes, reports, questions and plans, for 30 days" icon="trash" onPress={() => router.push('/deleted')} chevron />
          <Row
            title="Back up my data"
            subtitle="One file with your notes, recordings, highlights, questions, plans and history. It isn’t locked, so keep it somewhere private."
            icon="download"
            onPress={backUp}
          />
          <Row title="Restore from a backup" subtitle="Adds what’s missing here and removes nothing" icon="restore" onPress={() => void during(choose, 'Couldn’t read that file')} />
          {has ? <Row title="Log out" subtitle="What you’ve written stays on this phone" icon="signOut" onPress={() => void askToLogOut()} /> : null}
          <Row
            title="Delete all my data on this device"
            icon="trash"
            danger
            last
            onPress={() => void askToErase()}
          />
        </Group>
        <PutAway />
        <SectionLabel>Bible CLI</SectionLabel>
        <Group>
          <Row title="Support Bible CLI" subtitle="Free and donation-supported" icon="heart" onPress={() => Linking.openURL('https://biblecli.org/give/')} chevron />
          <Row title="Help and contact" subtitle="hello@divinecreative.org" icon="questions" onPress={() => Linking.openURL('https://biblecli.org/support')} chevron />
          <VersionRow />
          <Row title="About & licenses" icon="info" onPress={() => router.push('/about')} chevron />
          <Row title="Privacy" icon="shield" onPress={() => Linking.openURL('https://biblecli.org/privacy')} chevron last />
        </Group>
        <Txt v="note" soft style={{ paddingHorizontal: 26, marginTop: 16 }}>
          {yes && s.shareReading ? 'While “Share what I’m reading” is on, Bible CLI’s server is told which page you’re on, for the agents you connect. It keeps only the latest.' : synced ? 'The page you’re on isn’t sent anywhere.' : 'Reading never calls a server.'} Listening only fetches the recording. {synced ? `Your highlights, notes and history are saved to your account. ${whoCanOpen(has && link.status === 'linked' ? link.keyCopy : null)} Agents read them only if you agree.` : 'Your highlights, notes and history stay on this device until you save them to your account or agree to let agents read them.'}
        </Txt>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  seen: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginHorizontal: -6 },
});
