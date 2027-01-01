/** What agents changed in your study, and taking it back. */
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { router } from 'expo-router';
import { editsHere, recentlyDeleted, undoEdit, type EditHere } from '@/data/user';
import { haptic } from '@/lib/haptics';
import { useRevision } from '@/lib/store';
import type { IconName } from './Icon';
import { LinkText } from './ui';

export const CHANGE_ICON: Record<EditHere['op']['do'], IconName> = { highlight: 'pen', mark: 'pen', name_color: 'pen', kind: 'pen', plan: 'plans', note: 'note', question: 'questions', folder: 'folder', delete: 'trash', restore: 'restore' };

/** The last 30 days of them, newest first: every agent's, or one's. Null until they've been read. */
export function useChanges(agentId?: string): EditHere[] | null {
  const rev = useRevision('edits');
  const [all, setAll] = useState<EditHere[] | null>(null);
  useEffect(() => {
    let live = true;
    void editsHere(agentId).then((e) => live && setAll(e));
    return () => {
      live = false;
    };
  }, [rev, agentId]);
  return all;
}

/** Takes one back, and says so to someone who can't see it happen. False when nothing was left of it. */
export async function takeBack(id: string): Promise<boolean> {
  const did = await undoEdit(id);
  (did ? haptic.done : haptic.pick)();
  if (did) AccessibilityInfo.announceForAccessibility('Undone');
  return did;
}

/** The way to what you've deleted, under a list it came from. Only when there's something there. */
export function DeletedLink() {
  const revs = [useRevision('notes'), useRevision('research')].join();
  const [some, setSome] = useState(false);
  useEffect(() => {
    void recentlyDeleted().then((all) => setSome(all.length > 0));
  }, [revs]);
  return some ? (
    <LinkText onPress={() => router.push('/deleted')} style={{ alignSelf: 'center', marginTop: 14, minHeight: 44 }}>
      Recently Deleted
    </LinkText>
  ) : null;
}
