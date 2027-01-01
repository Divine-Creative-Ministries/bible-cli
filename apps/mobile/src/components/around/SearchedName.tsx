/** In search, a way to who or where it is when what's typed is a name. */
import React, { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { everyone, type Named } from '@bible-cli/facts';
import { calledWords, sought } from '@bible-cli/facts/browse';
import { haptic } from '@/lib/haptics';
import { Group, Row } from '../ui';
import { saysOf } from './parts';

/** What the row says, and what it opens. */
interface Found {
  of: string;
  title: string;
  says?: string;
  opens: { who: string } | { called: string };
}
const foundFor = (of: string, all: readonly Named[], people: Awaited<ReturnType<typeof everyone>>): Found | null => {
  const [first] = all;
  if (!first) return null;
  return all.length > 1 ? { of, title: calledWords(all, of), opens: { called: of } } : { of, title: first.name, says: saysOf(first, people), opens: { who: first.id } };
};

export function SearchedName({ q }: { q: string }) {
  const of = q.trim();
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => {
    if (of.length < 2) return setFound(null);
    let live = true;
    const t = setTimeout(
      () =>
        void Promise.all([sought(of), everyone()]).then(
          ([all, people]) => live && setFound(foundFor(of, all, people)),
          () => live && setFound(null),
        ),
      70,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [of]);
  if (!found || of.length < 2) return null;
  return (
    <Group style={{ marginBottom: 12 }}>
      <Row
        title={found.title}
        subtitle={found.says}
        onPress={() => {
          haptic.pick();
          router.push({ pathname: '/around', params: found.opens });
        }}
        chevron
        last
      />
    </Group>
  );
}
