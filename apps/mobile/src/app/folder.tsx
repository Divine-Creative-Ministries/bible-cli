import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, FlatList, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { folderCalled, folderName, folderWith, MAX_FOLDER_NAME, type Note } from '@bible-cli/api-schema';
import { folderMade, useFolders } from '@/components/folders';
import { Icon } from '@/components/Icon';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Button, CloseButton, LinkText, pageWidth, Press, TextField, useBottomPad, useModalTop } from '@/components/ui';
import { addFolder, deleteFolder, listNotes, noteName, putInFolder, renameFolder, type FolderHere } from '@/data/user';
import { ago } from '@/lib/ago';
import { haptic } from '@/lib/haptics';
import { passageName } from '@/lib/names';
import { useRevision } from '@/lib/store';
import { useTheme } from '@/theme/ThemeProvider';
import { TOUCH } from '@/theme/tokens';

/** One folder: its name, and which notes are in it. Without an id it's a new one. */
export default function FolderPage() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const folders = useFolders();
  const navigation = useNavigation();
  const folder = folderWith(folders ?? [], id);
  /** as it was, so the page doesn't go blank on its way out */
  const last = useRef(folder);
  if (folder) last.current = folder;
  // Deleted by an agent or on another device while it's open. When you did it here, the page is closing already
  const gone = !!id && !!folders && !folder;
  useEffect(() => {
    if (!gone || !navigation.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace('/journal');
  }, [gone, navigation]);
  if (!folders) return null;
  if (!id) return <New folders={folders} />;
  return last.current ? <Edit folder={last.current} folders={folders} /> : null;
}

/** What it's called: not nothing, and not what another one is called. */
function useName(folders: readonly FolderHere[], was: string, but?: string) {
  const [name, setName] = useState(was);
  const taken = folderName(name) ? folderCalled(folders, name, but) : undefined;
  return { name, setName, problem: taken ? `You have one called ${taken.name}` : null, good: folderName(name) && !taken ? folderName(name) : null };
}
type Name = ReturnType<typeof useName>;

function NameField({ form, onDone, autoFocus, onBlur }: { form: Name; onDone?: () => void; autoFocus?: boolean; onBlur?: () => void }) {
  const { c } = useTheme();
  return (
    <View>
      <TextField
        icon="folder"
        accessibilityLabel="Folder name"
        placeholder="Sermons, Prayers, Romans…"
        value={form.name}
        onChangeText={form.setName}
        onSubmitEditing={onDone}
        onBlur={onBlur}
        autoFocus={autoFocus}
        maxLength={MAX_FOLDER_NAME}
        returnKeyType="done"
        autoCapitalize="sentences"
        box={{ borderWidth: 1.5, borderColor: form.problem ? c.danger : 'transparent' }}
      />
      {form.problem ? (
        <Txt v="note" color={c.danger} accessibilityLiveRegion="polite" style={{ paddingHorizontal: 16, paddingTop: 4 }}>
          {form.problem}
        </Txt>
      ) : null}
    </View>
  );
}

function Head({ title }: { title: string }) {
  return (
    <View style={styles.head}>
      <Txt v="h1" heading style={{ flex: 1 }}>
        {title}
      </Txt>
      <CloseButton />
    </View>
  );
}

function New({ folders }: { folders: readonly FolderHere[] }) {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(36);
  const paddingTop = useModalTop();
  const form = useName(folders, '');
  const making = useRef(false);
  const make = async () => {
    if (making.current) return;
    if (!form.good) return AccessibilityInfo.announceForAccessibility(form.problem ?? 'Give it a name first');
    making.current = true;
    // once it's made this page is on its way out, and a second press mustn't close the one behind it
    const id = await addFolder(form.good).catch((e: unknown) => {
      making.current = false;
      throw e;
    });
    haptic.done();
    folderMade(id);
    router.back();
  };
  return (
    <ScrollView contentInsetAdjustmentBehavior="never" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={{ backgroundColor: c.raised }} contentContainerStyle={[pageWidth, { paddingTop, paddingBottom }]}>
      <NavButtons sheet />
      <Head title="New folder" />
      <View style={styles.form}>
        <NameField form={form} autoFocus onDone={() => void make()} />
        <Button title="Add folder" disabled={!form.good} onPress={() => void make()} />
      </View>
    </ScrollView>
  );
}

function Edit({ folder, folders }: { folder: FolderHere; folders: readonly FolderHere[] }) {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(36);
  const paddingTop = useModalTop();
  const form = useName(folders, folder.name, folder.id);
  // with large text there's no room for the two beside each other
  const big = useWindowDimensions().fontScale >= 1.4;

  // It's renamed as you leave the field or the page, so there's nothing to save, and it never has a name that's half typed.
  /** the name you started from. An agent can rename it while it's open, and only what you've typed goes over that */
  const was = useRef(folder.name);
  const rename = () => {
    if (!form.good || form.good === was.current) return;
    was.current = form.good;
    void renameFolder(folder.id, form.good);
  };
  const { name: typed, setName } = form;
  useEffect(() => {
    if (folder.name !== was.current && typed === was.current) setName(folder.name);
    was.current = folder.name;
    // only when it has another name
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder.name]);
  const latest = useRef(rename);
  latest.current = rename;
  const gone = useRef(false);
  useEffect(() => () => (gone.current ? undefined : latest.current()), []);

  const rev = useRevision('notes');
  const [notes, setNotes] = useState<ReadonlyMap<string, Note> | null>(null);
  /** the ones in it first, as it was when the page opened, so a note doesn't jump away as you check it */
  const [order, setOrder] = useState<string[]>([]);
  const load = useCallback(
    () =>
      void listNotes().then((all) => {
        setNotes(new Map(all.map((n) => [n.id, n])));
        setOrder((had) => (had.length ? had : [...all.filter((n) => n.folder?.id === folder.id), ...all.filter((n) => n.folder?.id !== folder.id)].map((n) => n.id)));
      }),
    [folder.id],
  );
  useEffect(load, [load, rev]);
  const shown = useMemo(() => order.flatMap((id) => notes?.get(id) ?? []), [order, notes]);

  const n = folder.notes;
  const remove = () =>
    Alert.alert(`Delete “${folder.name}”?`, n ? `Only the folder goes. ${n === 1 ? 'The note in it stays' : `The ${n} notes in it stay`} in your journal.` : 'There are no notes in it.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete folder',
        style: 'destructive',
        onPress: () => {
          gone.current = true;
          haptic.done();
          router.back();
          void deleteFolder(folder.id);
        },
      },
    ]);

  return (
    <FlatList
      data={shown}
      keyExtractor={(x) => x.id}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: c.raised }}
      contentContainerStyle={[pageWidth, { paddingTop, paddingBottom }]}
      ListHeaderComponent={
        <View>
          <NavButtons sheet />
          <Head title="Edit folder" />
          <View style={styles.form}>
            <NameField form={form} onBlur={rename} />
            <View style={styles.about}>
              <Txt v="note" soft style={{ flex: 1, minWidth: big ? '100%' : 180 }}>
                Agents you connect see its name, unless every note in it is hidden.
              </Txt>
              <LinkText onPress={remove}>Delete folder</LinkText>
            </View>
          </View>
          {shown.length ? (
            <Txt v="name" soft heading style={styles.label}>
              {n ? (n === 1 ? '1 note in it' : `${n} notes in it`) : 'Choose the notes that go in it'}
            </Txt>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <Txt soft style={{ paddingHorizontal: 24, paddingTop: 18 }}>
          {notes ? 'You haven’t written any notes yet.' : ''}
        </Txt>
      }
      renderItem={({ item }) => <Line note={item} folder={folder.id} />}
    />
  );
}

/** A note you can check, to put it in, or uncheck, to take it out. */
function Line({ note, folder }: { note: Note; folder: string }) {
  const { c } = useTheme();
  const on = note.folder?.id === folder;
  const anchor = note.anchors[0];
  const ref = anchor ? passageName(anchor.start, anchor.end) : null;
  const name = noteName(note) || 'A recording';
  const other = note.folder && !on ? note.folder.name : null;
  return (
    <Press
      dip={0.99}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={[name, ref, other ? `in ${other}` : ''].filter(Boolean).join('. ')}
      onPress={() => {
        haptic.pick();
        void putInFolder(note.id, on ? null : folder);
      }}
      style={styles.line}
    >
      <View style={{ flex: 1 }}>
        <Txt v="name" numberOfLines={2}>
          {name}
        </Txt>
        <Txt v="note" soft numberOfLines={2} style={{ marginTop: 1 }}>
          {[ref, ago(note.written_at ?? note.updated_at), other ? `in ${other}` : null].filter(Boolean).join(' · ')}
        </Txt>
      </View>
      <View style={[styles.check, on ? { backgroundColor: c.gold, borderColor: c.gold } : { borderColor: c.text2 }]}>{on ? <Icon name="check" size={16} color={c.onGold} weight={2.8} /> : null}</View>
    </Press>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 24, paddingRight: 14 },
  form: { paddingHorizontal: 24, paddingTop: 18, gap: 14 },
  about: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 6 },
  label: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: TOUCH + 16, paddingHorizontal: 24, paddingVertical: 9 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
