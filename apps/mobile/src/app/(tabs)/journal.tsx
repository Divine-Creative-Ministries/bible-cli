import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { booksIn, folderWith, kindOf, kindsAmong, NOTE_TYPES, type Highlight, type HighlightKey, type Note, type NoteType } from '@bible-cli/api-schema';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { showMenu } from '@/components/ActionMenu';
import { FanStill } from '@/components/brand';
import { DeletedLink } from '@/components/changes';
import { chooseFolder, newFolder, useFolders } from '@/components/folders';
import { useLegend } from '@/components/HighlightColors';
import { Icon } from '@/components/Icon';
import { HighlightDot } from '@/components/marks';
import { NoteCard } from '@/components/NoteCard';
import { withScripts } from '@/components/Passage';
import { Bell, PrayerFoot, ReminderLink } from '@/components/prayers';
import { openAt } from '@/components/reader/travel';
import { AgentBadge } from '@/components/questions';
import { Txt } from '@/components/Txt';
import { Button, Card, Chip, Empty, LinkText, pageWidth, Press, Tabs, TabTitle, useTabBarSpace } from '@/components/ui';
import { verseTexts } from '@/data/bible';
import { allHighlights, listNotes, listResearch, NOTE_LABEL, putInFolder, spokenSeconds, unmarked, type FolderHere, type SavedResearch } from '@/data/user';
import { ago } from '@/lib/ago';
import { foldersInFront } from '@bible-cli/study/noteWords';
import { answeredLine, prayedLine, prayersIn } from '@bible-cli/study/prayerWords';
import { haptic } from '@/lib/haptics';
import { passageName } from '@/lib/names';
import { useRevision, useStore } from '@/lib/store';
import { useToday } from '@/lib/useToday';
import { agentsStore } from '@/sync/agents';
import { usePrayersHidden } from '@/sync/devices';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, inkOf, type as ramp } from '@/theme/tokens';

type Seg = 'highlights' | 'notes' | 'prayers' | 'research';

export default function Journal() {
  const { c } = useTheme();
  const [seg, setSeg] = useState<Seg>('highlights');
  const folders = useFolders();
  const [open, setOpen] = useState<string | null>(null);
  // one that has been deleted is no place to be
  const folder = folderWith(folders ?? [], open) ?? null;
  // a link to a folder, or what an agent did with one, opens it whatever was open here
  const { folder: asked, tab } = useLocalSearchParams<{ folder?: string; tab?: string }>();
  const navigation = useNavigation();
  useEffect(() => {
    if (!asked && tab !== 'prayers') return;
    setSeg(asked ? 'notes' : 'prayers');
    if (asked) setOpen(asked);
    // so asking again counts. The router's own setParams would clear it on the tab bar instead
    navigation.setParams({ folder: undefined, tab: undefined } as never);
  }, [asked, tab, navigation]);
  /** a note you start while a folder is open goes in it, and one you start among your prayers is a prayer */
  const into = seg === 'prayers' ? { type: 'prayer' } : seg === 'notes' && folder ? { folder: folder.id } : {};
  const what = seg === 'prayers' ? 'prayer' : 'note';
  const where = seg === 'notes' && folder ? ` in ${folder.name}` : '';
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TabTitle
        title="Journal"
        actions={[
          { icon: 'mic', label: `Record a ${what}${where}`, onPress: () => router.push({ pathname: '/note', params: { record: '1', ...into } }) },
          { icon: 'plus', label: `New ${what}${where}`, onPress: () => router.push({ pathname: '/note', params: into }), solid: true },
        ]}
      />
      <Tabs
        options={[
          { value: 'highlights', label: 'Highlights' },
          { value: 'notes', label: 'Notes' },
          { value: 'prayers', label: 'Prayers' },
          { value: 'research', label: 'Research' },
        ]}
        value={seg}
        onChange={setSeg}
        style={pageWidth}
      />
      {seg === 'highlights' ? <Highlights /> : seg === 'notes' ? <Notes folders={folders ?? []} folder={folder} onFolder={setOpen} /> : seg === 'prayers' ? <Prayers folders={folders ?? []} /> : <Research />}
    </View>
  );
}

function useText(ids: Array<[number, number]>) {
  const [texts, setTexts] = useState<Map<string, string>>(new Map());
  const key = ids.map(([a, z]) => `${a}-${z}`).join(',');
  useEffect(() => {
    let live = true;
    (async () => {
      const m = new Map<string, string>();
      for (const [a, z] of ids.slice(0, 200)) {
        const rows = await verseTexts('BSB', a, z);
        m.set(`${a}-${z}`, rows.map((r) => r.text).join(' '));
      }
      if (live) setTexts(m);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return texts;
}

function Highlights() {
  const { c } = useTheme();
  const bottom = useTabBarSpace();
  const rev = useRevision('highlights');
  const [rows, setRows] = useState<Highlight[] | null>(null);
  const legend = useLegend();
  const [filter, setFilter] = useState<HighlightKey | null>(null);
  useEffect(() => {
    allHighlights().then(setRows);
  }, [rev]);
  const shown = (rows ?? []).filter((h) => !filter || h.color_key === filter);
  const texts = useText(shown.map((h) => [h.verse_start, h.verse_end]));
  const counts = useMemo(() => {
    const m = new Map<HighlightKey, number>();
    for (const h of rows ?? []) m.set(h.color_key, (m.get(h.color_key) ?? 0) + 1);
    return m;
  }, [rows]);

  if (!rows) return null;
  if (rows.length === 0)
    return (
      <Empty
        title="No highlights yet"
        body="Tap a verse in the Bible tab, then pick a color. Name your colors (promise, command…) and agents you connect will understand them."
        action={<LinkText onPress={() => router.push('/legend')} style={{ alignSelf: 'center' }}>Edit your colors</LinkText>}
      />
    );
  return (
    <FlatList
      data={shown}
      keyExtractor={(h) => h.id}
      ListHeaderComponent={
        <View>
          <View style={styles.chips}>
            <Chip label="All" count={rows.length} on={!filter} onPress={() => setFilter(null)} />
            {kindsAmong(legend, counts.keys()).map((l) => (
              <Chip key={l.key} label={l.label} count={counts.get(l.key)} highlight={l} on={filter === l.key} onPress={() => setFilter(filter === l.key ? null : l.key)} />
            ))}
          </View>
          <LinkText onPress={() => router.push('/legend')} style={{ marginLeft: 26, marginTop: 10 }}>
            Edit your colors
          </LinkText>
        </View>
      }
      contentContainerStyle={[pageWidth, { paddingBottom: bottom }]}
      renderItem={({ item, index }) => {
        const kind = kindOf(legend, item.color_key);
        const { label } = kind;
        const book = Math.floor(item.verse_start / 1e6);
        const prevBook = index > 0 ? Math.floor(shown[index - 1]!.verse_start / 1e6) : null;
        const ref = passageName(item.verse_start, item.verse_end);
        const text = texts.get(`${item.verse_start}-${item.verse_end}`) ?? '';
        return (
          <View>
            {book !== prevBook ? (
              <Txt v="name" soft heading style={styles.group}>
                {byBookNum.get(book)?.name}
              </Txt>
            ) : null}
            <Card bar={inkOf(c, kind)} onPress={() => openAt(item.verse_start, { end: item.verse_end })} label={`${ref}. ${label}. ${text}`} style={styles.card}>
              <View style={styles.cardHead}>
                <Txt v="ref" style={{ flex: 1 }}>
                  {ref}
                </Txt>
                <HighlightDot kind={kind} size={16} />
                <Txt v="note" soft>
                  {label} · {ago(item.updated_at)}
                </Txt>
              </View>
              <Text style={[ramp.quote, { color: c.text, marginTop: 8 }]} numberOfLines={5}>
                {text}
              </Text>
            </Card>
          </View>
        );
      }}
      ListFooterComponent={
        <Txt v="note" soft style={styles.footnote}>
          Agents you connect receive your color names with your highlights.
        </Txt>
      }
    />
  );
}

/** Your notes, and how long the recordings on each are. */
function useNotes() {
  const rev = useRevision('notes');
  const [all, setAll] = useState<Note[] | null>(null);
  const [spoken, setSpoken] = useState<ReadonlyMap<string, number>>(new Map());
  useEffect(() => {
    void Promise.all([listNotes(), spokenSeconds()]).then(([n, s]) => {
      setAll(n);
      setSpoken(s);
    });
  }, [rev]);
  return { all, spoken };
}
const fileNote = (n: Note, folders: readonly FolderHere[]) => chooseFolder({ folders, now: n.folder?.id ?? null, onPick: (id) => (haptic.done(), void putInFolder(n.id, id)) });

/** Prayers have a list of their own. They're only here in a folder you put them in. */
function Notes({ folders, folder, onFolder }: { folders: readonly FolderHere[]; folder: FolderHere | null; onFolder: (id: string | null) => void }) {
  const { c } = useTheme();
  const bottom = useTabBarSpace();
  const today = useToday();
  const { all, spoken } = useNotes();
  const [picked, setType] = useState<NoteType | null>(null);
  if (!all) return null;
  const here = all.filter((n) => (folder ? n.folder?.id === folder.id : n.type !== 'prayer'));
  const types = NOTE_TYPES.filter((t) => folder || t !== 'prayer');
  // what was picked in a folder may not be a kind there is out here
  const type = picked && types.includes(picked) ? picked : null;
  const notes = here.filter((n) => !type || n.type === type);
  const loose = all.filter((n) => n.type !== 'prayer').length;
  const front = foldersInFront(folders, folder?.id ?? null);
  const more = () =>
    showMenu({
      title: 'Your folders',
      items: [{ label: 'New folder', icon: 'plus', onPress: () => newFolder(onFolder) }, ...folders.map((f) => ({ label: f.name, selected: f.id === folder?.id, onPress: () => onFolder(f.id) }))],
    });
  const kinds = () =>
    showMenu({
      title: 'Show',
      items: [{ label: 'All kinds', selected: !type, onPress: () => setType(null) }, ...types.map((t) => ({ label: NOTE_LABEL[t], selected: type === t, onPress: () => setType(t) }))],
    });
  return (
    <FlatList
      data={notes}
      keyExtractor={(n) => n.id}
      ListHeaderComponent={
        loose || folders.length ? (
          <View>
            <View style={styles.chips}>
              <Chip label="All" count={loose} on={!folder} onPress={() => onFolder(null)} />
              {front.map((f) => (
                <Chip key={f.id} label={f.name} count={f.notes} on={f.id === folder?.id} a11y={`Folder ${f.name}, ${f.notes}`} onPress={() => onFolder(f.id === folder?.id ? null : f.id)} />
              ))}
              {front.length < folders.length ? <Chip label="More" a11y="All your folders" onPress={more} /> : <Chip label="New folder" icon="plus" onPress={() => newFolder(onFolder)} />}
            </View>
            <View style={styles.under}>
              <Press accessibilityLabel={type ? `Showing only ${NOTE_LABEL[type]}` : 'Showing all kinds'} accessibilityHint="Chooses which kind of notes to show" hitSlop={8} onPress={kinds} style={styles.kinds}>
                <Txt v="label" soft={!type} maxFontSizeMultiplier={cap.chrome}>
                  {type ? NOTE_LABEL[type] : 'All kinds'}
                </Txt>
                <Icon name="down" size={16} color={type ? c.text : c.text2} />
              </Press>
              {folder ? (
                <LinkText onPress={() => router.push({ pathname: '/folder', params: { id: folder.id } })} style={{ marginLeft: 'auto' }}>
                  Edit this folder
                </LinkText>
              ) : null}
            </View>
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        <Empty
          compact={!!type || !!folder}
          title={type ? `No ${NOTE_LABEL[type].toLowerCase()} notes${folder ? ` in ${folder.name}` : ''}` : folder ? `Nothing in ${folder.name} yet` : 'No notes yet'}
          body={type ? undefined : folder ? 'A note you start with + goes in here.' : 'Tap a verse and choose Note, or tap + to write one and the microphone to say one. Agents you connect can see your notes unless you hide them.'}
          action={folder && !type && all.length ? <Button small variant="secondary" title="Choose from your notes" onPress={() => router.push({ pathname: '/folder', params: { id: folder.id } })} style={{ alignSelf: 'center' }} /> : undefined}
        />
      }
      ListFooterComponent={<DeletedLink />}
      contentContainerStyle={[pageWidth, { paddingBottom: bottom }]}
      renderItem={({ item }) => (
        <NoteCard
          note={item}
          seconds={spoken.get(item.id) ?? 0}
          // the folder isn't named where the page says it already
          folder={!folder}
          also={item.type === 'prayer' ? (item.answered_on ? answeredLine(item.answered_on, today) : prayedLine(item.prayed, today)) : null}
          onFile={() => fileNote(item, folders)}
        />
      )}
    />
  );
}

/** What you're praying for, and what was answered. */
function Prayers({ folders }: { folders: readonly FolderHere[] }) {
  const bottom = useTabBarSpace();
  const today = useToday();
  const { all, spoken } = useNotes();
  const startHidden = usePrayersHidden();
  const [past, setPast] = useState(false);
  const { open, answered } = useMemo(() => prayersIn(all ?? []), [all]);
  if (!all) return null;
  if (!open.length && !answered.length)
    return (
      <Empty
        title="No prayers yet"
        body={`Tap + to add what you’re praying for. Mark the days you pray, and what happened when it’s answered. ${startHidden ? 'Prayers start hidden from agents.' : 'Agents you connect can see your prayers unless you hide them.'}`}
        action={<ReminderLink />}
      />
    );
  const shown = past ? answered : open;
  const yearOf = (n: Note | undefined) => n?.answered_on?.slice(0, 4);
  // one year needs no heading
  const years = past && yearOf(answered[0]) !== yearOf(answered.at(-1));
  return (
    <FlatList
      data={shown}
      keyExtractor={(n) => n.id}
      ListHeaderComponent={
        <View style={[styles.chips, !years && { paddingBottom: 14 }]}>
          <Chip label="Praying for" count={open.length} on={!past} onPress={() => setPast(false)} />
          <Chip label="Answered" count={answered.length} on={past} onPress={() => setPast(true)} />
          <View style={styles.bell}>
            <Bell />
          </View>
        </View>
      }
      ListEmptyComponent={past ? <Empty compact title="None answered yet" body="When one is, mark it here with the day and what happened." /> : <Empty compact title="Nothing on your list" body="Tap + to add what you’re praying for." />}
      ListFooterComponent={<DeletedLink />}
      contentContainerStyle={[pageWidth, { paddingBottom: bottom }]}
      renderItem={({ item, index }) => (
        <View>
          {years && yearOf(item) !== yearOf(shown[index - 1]) ? (
            <Txt v="name" soft heading style={styles.group}>
              {yearOf(item)}
            </Txt>
          ) : null}
          <NoteCard note={item} seconds={spoken.get(item.id) ?? 0} kind={false} onFile={() => fileNote(item, folders)} beside={item.answered_on ? null : <Bell note={item} />}>
            <View style={styles.foot}>
              <PrayerFoot note={item} today={today} />
            </View>
          </NoteCard>
        </View>
      )}
    />
  );
}

function Research() {
  const bottom = useTabBarSpace();
  const rev = useRevision('research');
  const agents = useStore(agentsStore, (s) => s.agents?.length ?? 0);
  const [rows, setRows] = useState<SavedResearch[] | null>(null);
  useEffect(() => {
    listResearch().then(setRows);
  }, [rev]);
  if (!rows) return null;
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.id}
      contentContainerStyle={[pageWidth, { paddingBottom: bottom }]}
      ListEmptyComponent={
        <Empty
          title="Research from your agents"
          body="Study a passage with Claude, ChatGPT, Gemini or any agent you connect. What it finds is saved here, beside the verses, with its name on it."
          action={<Button title={agents ? 'Send this chapter to one' : 'Connect yours'} icon={agents ? 'send' : 'plus'} onPress={() => router.push(agents ? '/send' : '/connect')} />}
        />
      }
      ListFooterComponent={<DeletedLink />}
      renderItem={({ item }) => {
        const by = item.source.kind === 'agent' ? item.source.display_name : null;
        const refs = item.anchors.slice(0, 3).map((a) => passageName(a.start, a.end)).join(' · ');
        return (
          <Card onPress={() => router.push({ pathname: '/research/[id]', params: { id: item.id } })} label={[item.blocks ? `Report: ${item.title}` : item.title, refs, by ? `Saved by ${by}` : '', item.agent_visible ? '' : 'Hidden from agents'].filter(Boolean).join('. ')} style={styles.card}>
            <View style={styles.reportHead}>
              <View style={{ flex: 1 }}>
                <Txt v="h3">{withScripts(item.title)}</Txt>
                {refs ? (
                  <Txt v="ref" soft style={{ marginTop: 4 }}>
                    {refs}
                  </Txt>
                ) : null}
              </View>
              {/* a report shows the books it's about */}
              {item.blocks ? <FanStill books={booksIn(item.anchors)} width={76} /> : null}
            </View>
            <Txt numberOfLines={3} style={{ marginTop: 8 }}>
              {withScripts(item.summary ?? unmarked(item.body_md))}
            </Txt>
            <View style={styles.by}>
              <AgentBadge source={item.source} size={24} />
              <Txt v="note" soft>
                {by ? `Saved by ${by} · ` : ''}
                {ago(item.created_at)}
                {item.agent_visible ? '' : ' · Hidden from agents'}
              </Txt>
            </View>
          </Card>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 18, paddingTop: 2 },
  under: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, paddingHorizontal: 26, paddingTop: 8, paddingBottom: 10 },
  kinds: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32 },
  group: { marginHorizontal: 26, marginTop: 20, marginBottom: 9 },
  card: { marginHorizontal: 14, marginBottom: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  reportHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  foot: { marginTop: 14 },
  bell: { marginLeft: 'auto', marginVertical: -4 },
  by: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 12 },
  footnote: { textAlign: 'center', marginTop: 10, paddingHorizontal: 34 },
});
