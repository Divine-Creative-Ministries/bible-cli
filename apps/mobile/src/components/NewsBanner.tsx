/** An agent just saved or changed something, or asks to have something open: a night card says so for a few seconds. */
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { router, useGlobalSearchParams } from 'expo-router';
import { saidBy, STANDS, WAS_LEFT } from '@bible-cli/study';
import type { Arrival } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { openArrival } from '@/lib/openArrival';
import { useStore } from '@/lib/store';
import { wasLeft } from '@/lib/writing';
import { news } from '@/sync/agents';
import { takeBack } from './changes';
import { DropIn, DropInOver } from './DropIn';
import { useOpening } from './opening';

const SHOWN_MS = 5500;
/** Long enough to read what it did and think about it. After that it's in What agents changed. */
const CHANGED_MS = 9000;
const SAID: Record<Exclude<Arrival['kind'], 'edit'>, string> = { note: 'saved a note', research: 'saved research', plan: 'made you a plan', answer: 'answered your question', question: 'added a question', widget: 'made you a widget', guide: 'added to your plan' };
/** Two lines: who did what, and what it's called. A change says both in one. */
const said = (n: Arrival): [string, string | null] => (n.kind === 'edit' ? [saidBy(n.agent, n.title), null] : [`${n.agent} ${n.report ? 'saved a report' : n.laid ? 'laid out your note' : SAID[n.kind]}`, n.title]);

/** What it asks to open comes first: it's what you're waiting for. That goes over a page that slid up, and news waits under it. */
export function NewsBanner() {
  const opening = useOpening();
  return (
    <>
      {opening ? null : <News />}
      {opening ? null : <WasLeft />}
      <DropInOver card={opening} />
    </>
  );
}

function News() {
  const n = useStore(news);
  /** what came of pressing Undo on this one */
  const [undone, setUndone] = useState<{ of: Arrival; did: boolean } | null>(null);
  // Somebody who came by its link is looking at it, so that it was made isn't news. What an agent does to something you already had still is.
  const here = useGlobalSearchParams<{ id?: string }>().id;
  const seen = !!n && n.id === here && !n.laid && n.kind !== 'answer' && n.kind !== 'guide';
  const after = undone?.of === n ? undone : null;
  useEffect(() => {
    if (!n) return;
    if (seen) return news.set(null);
    haptic.mark();
    AccessibilityInfo.announceForAccessibility(said(n).filter(Boolean).join('. '));
  }, [n, seen]);
  useEffect(() => {
    if (!n || seen) return;
    const t = setTimeout(() => news.set((now) => (now === n ? null : now)), after ? (after.did ? 1600 : 4500) : n.kind === 'edit' ? CHANGED_MS : SHOWN_MS);
    return () => clearTimeout(t);
  }, [n, seen, after]);
  if (!n || seen) return null;
  const [what, name] = said(n);
  const canUndo = n.kind === 'edit' && !n.undid && !after;
  return (
    <DropIn
      key={n.id}
      id={n.id}
      agent={n.agent}
      what={after ? (after.did ? 'Undone' : STANDS) : what}
      name={after ? null : name}
      onPress={() => {
        news.set(null);
        openArrival(n);
      }}
      onAway={() => news.set(null)}
      opens={canUndo || after ? null : 'Open'}
      act={canUndo ? { says: 'Undo', label: `Undo: ${n.title}`, onPress: () => void takeBack(n.id).then((did) => setUndone({ of: n, did })) } : null}
    />
  );
}

/** You were writing something when the app was closed, and it's been saved. It waits until whatever an agent did has been said. */
function WasLeft() {
  const left = useStore(wasLeft);
  const waits = useStore(news, (n) => !!n);
  useEffect(() => {
    if (!left || waits) return;
    AccessibilityInfo.announceForAccessibility(WAS_LEFT[left.kind]);
    const t = setTimeout(() => wasLeft.set(null), CHANGED_MS);
    return () => clearTimeout(t);
  }, [left, waits]);
  if (!left || waits) return null;
  return (
    <DropIn
      id={left.id}
      icon={left.kind === 'note' || left.kind === 'answered' ? 'journal' : 'questions'}
      what={WAS_LEFT[left.kind]}
      name={null}
      opens="Open"
      onPress={() => {
        wasLeft.set(null);
        if (left.kind === 'note' || left.kind === 'answered') router.push({ pathname: '/note', params: { id: left.id } });
        else if (left.kind === 'answer') router.push({ pathname: '/ask', params: { answer: left.id } });
        else router.push({ pathname: '/question/[id]', params: { id: left.id } });
      }}
      onAway={() => wasLeft.set(null)}
    />
  );
}
