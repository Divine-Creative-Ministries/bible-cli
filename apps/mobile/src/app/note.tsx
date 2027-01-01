import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { NOTE_TYPES, type Anchor, type EarlierNote, type Note, type NoteType, type Plan, type Source } from '@bible-cli/api-schema';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionMenuHost } from '@/components/ActionMenu';
import { Arriving } from '@/components/Arriving';
import { chooseFolder, useFolders } from '@/components/folders';
import { FormatBar } from '@/components/FormatBar';
import { Icon } from '@/components/Icon';
import { NavButtons } from '@/components/NavButtons';
import { NoteEditor, type Formats, type NoteEditorHandle } from '@/components/NoteEditor';
import { AgentIcon } from '@/components/ProviderIcon';
import { AgentBadge } from '@/components/questions';
import { clearSelection } from '@/components/reader/selection';
import { cleared } from '@/components/reader/travel';
import { Live, RecordButton, useRecorder } from '@/components/spoken/Recorder';
import { Recordings, useVoices } from '@/components/spoken/Recordings';
import { withScripts } from '@/components/Passage';
import { PrayerFoot } from '@/components/prayers';
import { Txt } from '@/components/Txt';
import { AboveKeyboard, Button, Card, Chip, keyboard, LinkText, ModalHeader, pageWidth, Press, Toggle, useBottomPad } from '@/components/ui';
import { VisibleMark } from '@/components/marks';
import { verseTexts } from '@/data/bible';
import { useSettings } from '@/data/settings';
import { TOO_LONG, tooLongToSend } from '@bible-cli/study/tooLong';
import { CAN_COME_BACK, dayReading, deleteNote, didToNote, getNote, getPlan, getResearch, inWords, keepNote, listPlans, NOTE_LABEL, noteName, putBackNote, unmarked, wouldLose, type NoteFrom, type NoteInput } from '@/data/user';
import { useFollowTyping } from '@/lib/followTyping';
import { haptic } from '@/lib/haptics';
import { passageName } from '@/lib/names';
import { askForPages } from '@/lib/scan';
import { selectionLabel } from '@/lib/share';
import { useRevision, useStore } from '@/lib/store';
import { useKeyboardUp } from '@/lib/useKeyboardUp';
import { useToday } from '@/lib/useToday';
import { useWriting } from '@/lib/writing';
import { keepRecorded } from '@/listen/keepRecorded';
import type { Recorded } from '@/listen/recorder';
import { forgetSound } from '@/listen/soundFile';
import { closeSpoken } from '@/listen/spoken';
import { editing } from '@/listen/writeDown';
import { agentsStore } from '@/sync/agents';
import { studySync, useAgreed, usePrayersHidden } from '@/sync/devices';
import { offerLogin } from '@/sync/logins';
import { linkGoesToo } from '@/sync/links';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, radius, type as ramp } from '@/theme/tokens';

/**
 * Write a note, or say one. Params: a or s/e (the verses it's on), id (edit), body (prefill), type,
 * folder (the one it starts in), q (a question on the Questions board), report and quote (a report, and a sentence of it), plan and
 * day (a day of a reading plan), and record or scan to start with the microphone or the camera.
 *
 * Nothing written is kept until you save. A recording is kept the moment it ends,
 * so from then on the page has nothing to cancel, only a note to finish or delete.
 */
export default function NoteScreen() {
  // A link can open another note while one is open. It gets a page of its own, or Save would write over the first one.
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <NotePage key={id ?? 'new'} />;
}

function NotePage() {
  const paddingBottom = useBottomPad(30);
  const insets = useSafeAreaInsets();
  const typing = useKeyboardUp();
  const { c } = useTheme();
  // a: "start-end,start-end" anchor runs; s/e: a single range
  const p = useLocalSearchParams<{ a?: string; s?: string; e?: string; id?: string; body?: string; q?: string; type?: NoteType; folder?: string; report?: string; quote?: string; record?: string; scan?: string; plan?: string; day?: string }>();
  const translation = useSettings((s) => s.translation);
  const visibleDefault = useSettings((s) => s.notesVisibleDefault);
  const consent = useAgreed();
  const inStep = useStore(studySync, (s) => s.on);
  const [anchors, setAnchors] = useState<Anchor[]>(
    p.a
      ? p.a.split(',').filter(Boolean).map((r) => {
          const [s, e] = r.split('-').map(Number);
          return { start: s!, end: e ?? s! };
        })
      : p.s
        ? [{ start: Number(p.s), end: Number(p.e ?? p.s) }]
        : [],
  );
  const [id, setId] = useState(p.id ?? null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState(p.body ?? '');
  /** what the editor opens with: nothing until a saved note is here, and again when it's put back how it was */
  const [opens, setOpens] = useState(p.id ? null : { md: p.body ?? '', times: 0 });
  const editor = useRef<NoteEditorHandle>(null);
  const [formats, setFormats] = useState<Formats>(null);
  const [writing, setWriting] = useState(false);
  const [type, setType] = useState<NoteType>(p.type && NOTE_TYPES.includes(p.type) ? p.type : 'journal');
  // New notes follow the default in Settings, except prayers for someone who was told those start
  // hidden. Once you've used the switch, changing the type leaves it alone.
  const [saved, setSaved] = useState<{ type: NoteType; folder: string | null; visible: boolean; source: Source; title: string; body: string; earlier: EarlierNote | null } | null>(null);
  const prayersHidden = usePrayersHidden();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const prayer = prayersHidden && chosen === null && type === 'prayer' && saved?.type !== 'prayer';
  const visible = chosen ?? (prayer ? false : (saved?.visible ?? visibleDefault));
  const folders = useFolders();
  const [folder, setFolder] = useState<string | null>(p.folder ?? null);
  // one that has been deleted since isn't there to be in
  const inFolder = folders?.find((f) => f.id === folder) ?? null;
  const [quote, setQuote] = useState('');
  /** the plan day it goes with: found for a new one, or the one it was made on */
  const [day, setDay] = useState<{ plan: Plan; day: number } | null>(null);
  const [withPlan, setWithPlan] = useState(true);
  const [about, setAbout] = useState<{ id: string; quote: string | null; title: string } | null>(null);
  const typed = useFollowTyping();
  const voices = useVoices(id);

  const showReport = (reportId: string, sentence: string | null) => void getResearch(reportId).then((r) => setAbout(r && { id: r.id, quote: sentence, title: r.title }), () => undefined);
  useEffect(() => {
    if (p.report) showReport(p.report, p.quote?.trim() || null);
    if (p.plan && p.day) return void getPlan(p.plan).then((plan) => plan && setDay({ plan, day: Number(p.day) }), () => undefined);
    if (p.id || p.report || p.q || !anchors.length) return;
    void listPlans().then((plans) => setDay(dayReading(plans, anchors)), () => undefined);
    // what it opened with, once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** a note that a link opened before it was on this phone */
  const [missing, setMissing] = useState(false);
  /** changed after you'd started writing in it: by this agent, or with no name, by you on another device */
  const [meanwhile, setMeanwhile] = useState<{ by: string | null } | null>(null);
  /** how it was when you opened it, or last saved it: what you leave alone stays however it is by then */
  const from = useRef<NoteFrom | null>(null);
  const store = async (said: NoteInput): Promise<string> => {
    const d = inWords(said, said.spoken || voices.length);
    const kept = await keepNote({ ...d, ...(d.id && from.current ? { from: from.current } : null) });
    from.current = { title: d.title ?? null, body_md: d.body_md, type: d.type, anchors: d.anchors, agent_visible: d.agent_visible, folder: d.folder };
    if (kept.other) Alert.alert('Both versions are kept', `This was changed somewhere else while you were writing. That’s in your journal as “${kept.other}”.`);
    return kept.id;
  };
  const load = (noteId: string) =>
    getNote(noteId).then((n) => {
      setMissing(!n);
      setMeanwhile(null);
      if (!n) return;
      setAnchors(n.anchors);
      setTitle(n.title ?? '');
      setBody(n.body_md);
      setOpens((o) => ({ md: n.body_md, times: (o?.times ?? 0) + 1 }));
      setType(n.type);
      setFolder(n.folder?.id ?? null);
      from.current = { title: n.title?.trim() || null, body_md: n.body_md.trim(), type: n.type, anchors: n.anchors, agent_visible: n.agent_visible };
      setSaved({ type: n.type, folder: n.folder?.id ?? null, visible: n.agent_visible, source: n.source, title: n.title ?? '', body: n.body_md, earlier: n.earlier ?? null });
      if (n.research_id) showReport(n.research_id, n.quote ?? null);
      if (n.plan_id && n.plan_day) void getPlan(n.plan_id).then((plan) => plan && setDay({ plan, day: n.plan_day! }), () => undefined);
    });
  useEffect(() => {
    if (p.id) void load(p.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id]);
  const rev = useRevision('notes');
  useEffect(() => {
    if (!p.id) return;
    if (missing) return void load(p.id);
    // Once it's open, what you're writing isn't swapped under you. If you've only been reading, what an agent did to it shows, or undoing that
    void getNote(p.id).then((n) => {
      if (!n || !saved || (n.body_md === saved.body && (n.title ?? '') === saved.title && (n.folder?.id ?? null) === saved.folder)) return;
      if (now.current.same) void load(n.id);
      else if (n.earlier && n.earlier.at !== saved.earlier?.at) setMeanwhile({ by: n.earlier.by });
      else if (from.current && wouldLose(n.body_md, now.current.draft.body_md, from.current.body_md)) setMeanwhile({ by: null });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev]);

  useEffect(() => {
    if (!anchors.length) return setQuote('');
    Promise.all(anchors.map((a) => verseTexts(translation, a.start, a.end))).then((parts) =>
      setQuote(parts.map((rows) => rows.map((r) => r.text).join(' ')).join(' … ')),
    );
  }, [anchors, translation]);

  // what's on the page, for a save that happens as it closes
  const draft = {
    title: title.trim() || null,
    body_md: body.trim(),
    type,
    anchors,
    agent_visible: visible,
    // left out unless you've moved it, so one that was put somewhere else meanwhile stays there
    folder: saved && folder === saved.folder ? undefined : folder,
    question_id: p.q ?? null,
    plan: day && withPlan ? { id: day.plan.id, day: day.day, ask: null } : null,
    report: about ? { id: about.id, quote: about.quote } : p.report ? { id: p.report, quote: p.quote?.trim() || null } : null,
  };
  /** nothing has changed since it was saved */
  const same = !!saved && title === saved.title && body === saved.body && type === saved.type && folder === saved.folder && visible === saved.visible;
  const now = useRef({ draft, id, same });
  now.current = { draft, id, same };
  /** it's been kept already, by a recording or by sharing it, so there's no going back to before */
  const [recorded, setRecorded] = useState(false);
  const leaving = useRef<'open' | 'recorded' | 'done'>('open');
  const some = !!draft.body_md || !!draft.title;
  useWriting(some && !same && (!p.id || saved) ? { kind: 'note', note: { ...draft, ...(id ? { id } : null), ...(id && from.current ? { from: from.current } : null) }, naming: null } : null);

  const keep = async (r: Recorded) => {
    const { draft: d, id: had } = now.current;
    const noteId = had ?? (await store({ ...d, spoken: true }));
    try {
      await keepRecorded(r, noteId);
    } catch (e) {
      // no empty note left behind for a recording that isn't there
      if (!had) await deleteNote(noteId).catch(() => undefined);
      throw e;
    }
    now.current.id = noteId;
    if (leaving.current === 'done') return;
    leaving.current = 'recorded';
    setId(noteId);
    setRecorded(true);
  };
  const { on: recording, start } = useRecorder('note', keep);
  useEffect(() => {
    if (p.record !== '1') return;
    // once the page is up: the phone may have something to ask
    const t = setTimeout(start, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // the words of a recording go under whatever you've written meanwhile; they're put in the saved note as well
  useEffect(() => {
    if (!id) return;
    return editing(id, (words) => {
      editor.current?.add(words);
      return false;
    });
  }, [id]);
  // swiped away after recording: what you wrote around it stays too. So does a note that something else closed,
  // like a link to a passage opened from another app. Closing it yourself still lets go of what isn't saved.
  useEffect(
    () => () => {
      const { draft: d, id: kept, same: unchanged } = now.current;
      const swept = leaving.current === 'open' && Date.now() - cleared.at < 3000 && (!!d.body_md || !!d.title) && !unchanged;
      if ((leaving.current === 'recorded' && kept) || swept) cleared.kept = store({ ...d, id: kept ?? undefined }).catch(() => undefined);
    },
    [],
  );

  const [reading, setReading] = useState(false);
  /** Pages from the camera or your photos, read here on the phone, under what's written. Only the words are kept. */
  const scan = () =>
    askForPages({
      onReading: setReading,
      onWords: (md) => editor.current?.add(md),
    });
  useEffect(() => {
    if (p.scan !== '1') return;
    const t = setTimeout(scan, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canSave = some || voices.length > 0;
  const save = async () => {
    if (!canSave) return;
    leaving.current = 'done';
    await store({ ...draft, id: id ?? undefined });
    haptic.done();
    clearSelection();
    router.back();
    void offerLogin();
  };

  const connected = useStore(agentsStore, (s) => !!s.agents?.length);
  /** Saves it first, so the agent finds what's on the page. */
  const layOut = async () => {
    leaving.current = 'done';
    const noteId = await store({ ...draft, id: id ?? undefined });
    clearSelection();
    router.replace({ pathname: '/send', params: { tidy: noteId, name: noteName({ title, body_md: body }) } });
  };
  /** What's on the page is what goes, so it's saved first, and from then on there's nothing here to cancel. */
  const share = async () => {
    const noteId = id && same ? id : await store({ ...draft, id: id ?? undefined });
    if (!same) {
      now.current.id = noteId;
      leaving.current = 'recorded';
      setId(noteId);
      setRecorded(true);
    }
    router.push({ pathname: '/share-link', params: { kind: 'note', id: noteId } });
  };
  const putBack = async () => {
    await putBackNote(id!);
    await load(id!);
    haptic.done();
  };

  const seeTheirs = () =>
    Alert.alert(`Open ${meanwhile?.by ? `${meanwhile.by}’s` : 'the other'} version?`, 'What you’ve written since you opened this note goes.', [
      { text: 'Keep writing', style: 'cancel' },
      { text: 'Open it', style: 'destructive', onPress: () => void load(id!) },
    ]);

  const remove = () =>
    Alert.alert('Delete this note?', (voices.length ? `${voices.length === 1 ? 'Its recording goes' : 'Its recordings go'} with it.` : `“${title.trim() || unmarked(body).slice(0, 120)}”`) + ` ${CAN_COME_BACK}` + linkGoesToo('note', id!), [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          leaving.current = 'done';
          closeSpoken();
          await deleteNote(id!);
          for (const v of voices) forgetSound(v.id);
          router.back();
        },
      },
    ]);
  /** the last recording is gone, and the note with it: what's written here isn't saved any more */
  const gone = () => {
    leaving.current = 'open';
    setRecorded(false);
    setId(null);
    if (p.id && !body.trim()) router.back();
  };

  if (missing)
    return (
      <View style={{ flex: 1, backgroundColor: c.raised }}>
        <NavButtons sheet />
        <ModalHeader title="Note" left={<Button small variant="secondary" title="Close" onPress={() => router.back()} style={{ alignSelf: 'flex-start' }} />} />
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <Arriving what="note" />
        </View>
      </View>
    );

  return (
    <AboveKeyboard style={{ backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader
        title={p.id ? (type === 'prayer' ? 'Edit prayer' : 'Edit note') : type === 'prayer' ? 'New prayer' : type === 'sermon' ? 'Sermon notes' : 'New note'}
        left={recorded || recording ? <View /> : <Button small variant="secondary" title="Cancel" onPress={() => router.back()} style={{ alignSelf: 'flex-start' }} />}
        right={<Button small title={recorded ? 'Done' : 'Save'} onPress={save} disabled={!canSave || recording || reading} />}
      />
      <View {...typed.frame}>
        <ScrollView {...typed.page} keyboardShouldPersistTaps="handled" contentContainerStyle={[pageWidth, styles.page, { paddingBottom }]}>
          {anchors.length ? (
            <Card bar={c.gold}>
              <Txt v="ref">{anchors.length === 1 ? passageName(anchors[0]!.start, anchors[0]!.end) : selectionLabel(anchors.flatMap((a) => Array.from({ length: a.end - a.start + 1 }, (_, i) => a.start + i)))}</Txt>
              {quote ? (
                <Text style={[ramp.quote, { fontSize: 17, lineHeight: 26, color: c.text, marginTop: 6 }]} numberOfLines={4}>
                  {quote}
                </Text>
              ) : null}
            </Card>
          ) : about ? null : (
            <Txt v="small" soft style={{ paddingHorizontal: 6 }}>
              Not tied to a passage. Select verses in the reader and tap Note to anchor one.
            </Txt>
          )}

          {about ? (
            <Card bar={c.gold}>
              <Txt v="note" soft>
                {about.quote ? 'About a part of' : 'About the report'}
              </Txt>
              <Txt v="name" numberOfLines={2}>
                {about.title}
              </Txt>
              {about.quote ? (
                <Txt numberOfLines={5} style={{ marginTop: 6 }}>
                  “{withScripts(about.quote.replace(/\n/g, ' '))}”
                </Txt>
              ) : null}
              {p.id ? (
                <LinkText
                  onPress={() => {
                    router.back();
                    router.push({ pathname: '/research/[id]', params: { id: about.id } });
                  }}
                  style={{ marginTop: 4 }}
                >
                  Open the report
                </LinkText>
              ) : null}
            </Card>
          ) : null}

          {day && (!id || withPlan) ? (
            <View style={styles.day}>
              <Icon name="plans" size={20} />
              <Txt v="small" style={{ flex: 1 }}>
                {id ? 'With' : 'Keep it with'} day {day.day} of {day.plan.name}
              </Txt>
              {id ? null : <Toggle value={withPlan} onValueChange={setWithPlan} label={`Keep it with day ${day.day} of ${day.plan.name}`} />}
            </View>
          ) : null}

          {saved?.source.kind === 'agent' ? (
            <View style={styles.byline}>
              <AgentBadge source={saved.source} size={24} named />
              <Txt v="small" soft>
                wrote this
              </Txt>
            </View>
          ) : null}

          {saved?.earlier && !meanwhile && body === saved.body ? (
            <View style={styles.byline}>
              <AgentIcon name={saved.earlier.by} size={24} />
              <Txt v="small" soft style={{ flex: 1 }}>
                {saved.earlier.by} {didToNote(saved.earlier, { body_md: saved.body })}
              </Txt>
              <LinkText onPress={() => void putBack()}>Put it back how it was</LinkText>
            </View>
          ) : null}

          {meanwhile ? (
            <View accessibilityLiveRegion="polite" style={styles.byline}>
              {meanwhile.by ? <AgentIcon name={meanwhile.by} size={24} /> : null}
              <Txt v="small" soft style={{ flex: 1 }}>
                {meanwhile.by ? `${meanwhile.by} changed this while you were writing.` : 'This was changed somewhere else while you were writing.'} Save keeps both, each as its own note.
              </Txt>
              <LinkText onPress={seeTheirs}>{meanwhile.by ? 'See theirs' : 'See that one'}</LinkText>
            </View>
          ) : null}

          {type === 'prayer' && id ? <Prayer id={id} /> : null}

          <View style={styles.types}>
            {NOTE_TYPES.map((t) => (
              <Chip key={t} label={NOTE_LABEL[t]} on={type === t} onPress={() => setType(t)} />
            ))}
          </View>

          <Press
            accessibilityLabel={inFolder ? `In the folder ${inFolder.name}` : 'Add to a folder'}
            accessibilityHint={inFolder ? 'Puts it in another one, or takes it out' : undefined}
            onPress={() => folders && chooseFolder({ folders, now: inFolder?.id ?? null, onPick: setFolder })}
            style={styles.folder}
          >
            <Icon name="folder" size={20} color={inFolder ? c.text : c.text2} />
            <Txt v="label" color={inFolder ? c.text : c.text2} numberOfLines={1} maxFontSizeMultiplier={cap.chrome} style={{ flexShrink: 1 }}>
              {inFolder ? inFolder.name : 'Add to a folder'}
            </Txt>
            <Icon name="down" size={16} color={c.text2} />
          </Press>

          <Recordings voices={voices} empty={!body.trim()} onGone={gone} />

          <View style={{ paddingHorizontal: 6 }}>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Title (optional)"
              accessibilityLabel="Title, optional"
              placeholderTextColor={c.text2}
              selectionColor={c.cursor}
              keyboardAppearance={keyboard(c)}
              style={[ramp.h2, { lineHeight: undefined, color: c.text, paddingVertical: 10, borderBottomColor: c.line, borderBottomWidth: 1 }]}
            />
            {opens ? (
              <NoteEditor
                key={opens.times}
                ref={editor}
                start={opens.md}
                onChange={setBody}
                onFormats={setFormats}
                onWriting={setWriting}
                placeholder={voices.length ? 'Add to it, if you like…' : type === 'sermon' ? 'What was said, and what stood out…' : 'Write what you notice, ask, or pray…'}
                autoFocus={!p.id && p.record !== '1' && p.scan !== '1'}
                typed={typed}
              />
            ) : null}
          </View>

          {inStep && tooLongToSend({ title, body_md: body }) ? (
            <Txt v="note" soft accessibilityLiveRegion="polite" style={{ paddingHorizontal: 6 }}>
              {TOO_LONG}
            </Txt>
          ) : null}

          <Press
            accessibilityRole="switch"
            accessibilityLabel="Visible to your agents"
            accessibilityState={{ checked: visible }}
            onPress={() => {
              haptic.pick();
              setChosen(!visible);
            }}
            dip={0.985}
            style={[styles.visibility, { backgroundColor: c.card }]}
          >
            <VisibleMark visible={visible} />
            <View style={{ flex: 1 }}>
              <Txt v="name">{visible ? 'Visible to your agents' : 'Hidden from agents'}</Txt>
              <Txt v="note" soft style={{ marginTop: 1 }}>
                {visible ? `Agents ${consent ? 'you connect can read this note' : 'can read this once you let them read your study'}. Tap to hide it.` : `${prayer ? 'Prayers start hidden.' : 'No agent will ever receive this note.'} Tap to make it visible.`}
                {visible && voices.length ? ' They get the words, never the recording.' : ''}
              </Txt>
            </View>
          </Press>

          {connected && consent && visible && body.trim() ? (
            <Button variant="outline" icon="agents" title="Have an agent lay it out" onPress={() => void layOut()} disabled={recording || reading} />
          ) : null}
          {canSave && (body.trim() || title.trim()) ? <Button variant="outline" icon="share" title={type === 'prayer' ? 'Share this prayer' : 'Share this note'} onPress={() => void share()} disabled={recording || reading} /> : null}

          {id ? (
            <Press onPress={remove} style={styles.delete}>
              <Txt v="label" color={c.danger}>
                Delete note
              </Txt>
            </Press>
          ) : null}
        </ScrollView>
      </View>
      {/* by the thumb, and above the keyboard while you write */}
      <View style={[pageWidth, styles.bar, { borderTopColor: c.line, paddingBottom: 10 + (typing ? 0 : insets.bottom) }]}>
        {recording ? (
          <Live />
        ) : reading ? (
          <View accessible accessibilityLiveRegion="polite" style={styles.tools}>
            <ActivityIndicator color={c.text} />
            <Txt v="label">Reading the page…</Txt>
          </View>
        ) : writing && formats ? (
          <FormatBar now={formats} onFormat={(what) => editor.current?.format(what)} onRecord={start} onScan={scan} />
        ) : (
          <View style={styles.tools}>
            <RecordButton title={voices.length ? 'Record more' : type === 'prayer' ? 'Record a prayer' : 'Record'} label={type === 'prayer' ? 'Record a prayer' : 'Record a note'} onPress={start} />
            <Button small variant="secondary" icon="scan" title="Scan a page" onPress={scan} />
          </View>
        )}
      </View>
      <ActionMenuHost />
    </AboveKeyboard>
  );
}

/** When you've prayed for it, and whether it's been answered. These are kept as you mark them, whatever becomes of what you're writing. */
function Prayer({ id }: { id: string }) {
  const { c } = useTheme();
  const today = useToday();
  const rev = useRevision('notes');
  const [note, setNote] = useState<Note | null>(null);
  useEffect(() => {
    void getNote(id).then(setNote);
  }, [id, rev]);
  // one that's only now being made a prayer is one once it's saved
  if (note?.type !== 'prayer') return null;
  return (
    <View style={[styles.prayer, { backgroundColor: c.card }]}>
      <PrayerFoot note={note} today={today} whole />
    </View>
  );
}

const styles = StyleSheet.create({
  prayer: { borderRadius: radius.l, padding: 16 },
  page: { paddingHorizontal: 18, paddingTop: 8, gap: 16 },
  byline: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6 },
  day: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, minHeight: 44 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, minHeight: 44 },
  bar: { paddingHorizontal: 14, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  types: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  folder: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', gap: 9, minHeight: 44, paddingHorizontal: 6, marginVertical: -8 },
  visibility: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: radius.l, padding: 16 },
  delete: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 16 },
});
