/** One of your notes in a list: where it's on, who wrote it, how it starts, and whether agents see it. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import type { Note } from '@bible-cli/api-schema';
import { NOTE_LABEL, runTimeSaid, setNoteVisible, unmarked } from '@/data/user';
import { ago } from '@/lib/ago';
import { haptic } from '@/lib/haptics';
import { passageName } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, TOUCH } from '@/theme/tokens';
import { VisibleMark } from './marks';
import { NotePreview } from './NotePreview';
import { withScripts } from './Passage';
import { AgentBadge } from './questions';
import { openAt } from './reader/travel';
import { SpokenMark } from './spoken/Recordings';
import { Txt } from './Txt';
import { Press } from './ui';

/** To tell one note's buttons from the next by ear. */
export const noteCalled = (n: Note): string => n.title || unmarked(n.body_md).split(/\s+/).slice(0, 6).join(' ') || (n.anchors[0] ? passageName(n.anchors[0].start, n.anchors[0].end) : '') || NOTE_LABEL[n.type];

export function NoteCard({ note, seconds, kind = true, folder = true, also = null, onFile, beside, children }: {
  note: Note;
  /** how long its recordings are */
  seconds: number;
  /** false on a page of one kind, where it goes without saying */
  kind?: boolean;
  /** false on the folder's own page */
  folder?: boolean;
  /** something more to say about it, with who wrote it */
  also?: string | null;
  onFile: () => void;
  /** a button of its own, next to who can see it */
  beside?: React.ReactNode;
  /** what goes under it, with buttons of its own */
  children?: React.ReactNode;
}) {
  const { c } = useTheme();
  const agent = note.source.kind === 'agent' ? note.source.display_name : null;
  const anchor = note.anchors[0];
  const ref = anchor ? passageName(anchor.start, anchor.end) : null;
  // the part of a report it's about
  const about = note.quote?.replace(/\n/g, ' ');
  const hidden = note.agent_visible ? '' : 'Hidden from agents';
  const last = [agent || !kind ? '' : 'You', also ?? '', note.folder && folder ? note.folder.name : '', hidden].filter(Boolean);
  return (
    <View style={[styles.note, { backgroundColor: c.card }]}>
      <View style={styles.head}>
        <View style={styles.where}>
          {ref ? (
            <Press accessibilityRole="link" accessibilityLabel={`Open ${ref}`} hitSlop={10} onPress={() => openAt(anchor!.start, { end: anchor!.end })}>
              <Txt v="ref" color={c.link} style={{ textDecorationLine: 'underline' }}>
                {ref}
              </Txt>
            </Press>
          ) : null}
          <Txt v="note" soft style={{ flexShrink: 1 }}>
            {[kind ? NOTE_LABEL[note.type] : '', note.research_id ? 'About a report' : '', ago(note.written_at ?? note.updated_at)].filter(Boolean).join(' · ')}
          </Txt>
        </View>
        {beside ? <View style={styles.beside}>{beside}</View> : null}
        <Press
          accessibilityRole="switch"
          accessibilityLabel={`Agents can see “${noteCalled(note)}”`}
          accessibilityHint={note.agent_visible ? 'Hide from agents' : 'Show to agents'}
          accessibilityState={{ checked: note.agent_visible }}
          onPress={() => {
            haptic.pick();
            void setNoteVisible(note.id, !note.agent_visible);
          }}
          style={styles.eye}
        >
          <VisibleMark visible={note.agent_visible} size={36} />
        </Press>
      </View>
      <Press
        dip={0.99}
        // one line of words is a thin thing to press
        hitSlop={{ top: 8, bottom: 14 }}
        accessibilityLabel={[about ? `About: ${about}` : '', note.title, unmarked(note.body_md), seconds ? `Recording, ${runTimeSaid(seconds)}` : '', agent ? `Saved by ${agent}` : kind ? 'You' : '', also, note.folder ? `In ${note.folder.name}` : '', hidden].filter(Boolean).join('. ')}
        accessibilityActions={[{ name: 'folder', label: 'Put it in a folder' }]}
        onAccessibilityAction={onFile}
        onLongPress={() => (haptic.open(), onFile())}
        onPress={() => router.push({ pathname: '/note', params: { id: note.id } })}
      >
        {about ? (
          <Txt v="small" soft numberOfLines={2} style={{ marginBottom: 6 }}>
            “{withScripts(about)}”
          </Txt>
        ) : null}
        {note.title ? (
          <Txt v="h3" style={{ marginBottom: 3 }}>
            {note.title}
          </Txt>
        ) : null}
        {note.body_md ? <NotePreview md={note.body_md} /> : null}
        {seconds || agent || last.length ? (
          <View style={styles.by}>
            {seconds ? <SpokenMark seconds={seconds} soft={!!note.body_md} /> : null}
            {agent ? (
              <>
                <AgentBadge source={note.source} size={24} />
                <Txt v="label">Saved by {agent}</Txt>
              </>
            ) : null}
            {last.length ? (
              <Txt v="note" soft>
                {last.join(' · ')}
              </Txt>
            ) : null}
          </View>
        ) : null}
      </Press>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  note: { marginHorizontal: 14, marginBottom: 10, borderRadius: radius.l, paddingHorizontal: 20, paddingBottom: 17, paddingTop: 7 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH },
  // with large text the date goes under the passage, whole
  where: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 },
  eye: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center', marginRight: -7 },
  beside: { marginRight: -8 },
  by: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 7, rowGap: 2, marginTop: 12 },
});
