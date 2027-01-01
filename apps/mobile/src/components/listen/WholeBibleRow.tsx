/** The one way to have the Bible with no connection: all of it, with its audio. */
import React from 'react';
import { router } from 'expo-router';
import { Row } from '@/components/ui';
import { allHere, CHAPTERS_IN_ALL, chaptersHere, whole } from '@/data/keepAudio';
import { voiceFor, type VoiceId } from '@/data/narration';
import { useSettings } from '@/data/settings';
import { useStore } from '@/lib/store';

export function WholeBibleRow({ voice, last }: { voice?: VoiceId; last?: boolean }) {
  const chosen = useSettings((s) => s.voice);
  const translation = useSettings((s) => s.translation);
  const w = useStore(whole)[voice ?? voiceFor(chosen, translation).id];
  const done = chaptersHere(w);
  return (
    <Row
      title={allHere(w) ? 'The whole Bible is on this phone' : w.coming ? 'The whole Bible is coming' : 'Download the whole Bible'}
      subtitle={allHere(w) ? 'With its audio. It needs no connection.' : done || w.coming ? `${done.toLocaleString()} of ${CHAPTERS_IN_ALL.toLocaleString()} chapters are here` : 'With its audio, to read and hear with no connection'}
      icon={allHere(w) ? 'check' : 'download'}
      onPress={() => router.push('/whole-bible')}
      chevron
      last={last}
    />
  );
}
