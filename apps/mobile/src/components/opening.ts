/**
 * An agent asks to have something open in the app (open_in_app). On the Bible
 * tab, with nothing in your hands, the page goes there by itself and says who
 * took you. Anywhere else, or when that agent has to ask first, a card asks.
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useGlobalSearchParams, usePathname } from 'expo-router';
import type { OpenAsk } from '@bible-cli/api-schema';
import { useSettings } from '@/data/settings';
import { alreadyThere, goThere, thereOf, type There } from '@/lib/goTo';
import { haptic } from '@/lib/haptics';
import { useStore } from '@/lib/store';
import { close, listening, pause } from '@/listen/player';
import { answerOpening, asked } from '@/sync/agents';
import type { DropInProps } from './DropIn';
import { selection } from './reader/selection';
import { goBack } from './reader/travel';

/** Long enough to finish a sentence and look up. */
const ASKS_MS = 15_000;
const WENT_MS = 6_000;
/** a page of yours says itself what it is, and has buttons under the card */
const PAGE_MS = 3_000;
/** A link that was pressed is on its way somewhere, or the app is still being set up. */
const NOT_YET = /^\/(read|open|onboarding)\b/;

interface Shown {
  ask: OpenAsk;
  there: There;
  went: boolean;
  /** something was playing, or paused, before this */
  had: boolean;
}

export function useOpening(): DropInProps | null {
  const ask = useStore(asked);
  const path = usePathname();
  const { id } = useGlobalSearchParams<{ id?: string }>();
  const onboarded = useSettings((s) => s.onboarded);
  const [shown, setShown] = useState<Shown | null>(null);
  const seen = useRef('');

  useEffect(() => {
    // it's open on another device, or it's too late
    if (!ask) return setShown((s) => (s?.went ? s : null));
    if (seen.current === ask.id || !onboarded || NOT_YET.test(path)) return;
    // the link that came with it may have been what opened the app, and gets there first
    const t = setTimeout(async () => {
      seen.current = ask.id;
      const there = thereOf(ask.url);
      if (!there) return;
      if (alreadyThere(there, path, id)) return void answerOpening(ask.id, 'tapped').catch(() => undefined);
      if (ask.go && path === '/' && !selection.get().verses.length) {
        const r = await answerOpening(ask.id, 'itself').catch(() => null);
        if (r?.yours) return go({ ask, there, went: true, had: !!listening.get() });
        if (r && !r.still) return;
      }
      void answerOpening(ask.id, 'asked').catch(() => undefined);
      setShown({ ask, there, went: false, had: false });
    }, 250);
    return () => clearTimeout(t);
  }, [ask, path, id, onboarded]);

  const go = (s: Shown) => {
    setShown(s);
    void goThere(s.there);
  };

  const words = shown && saysOf(shown);
  useEffect(() => {
    if (!shown || !words) return;
    haptic.mark();
    AccessibilityInfo.announceForAccessibility(`${words} ${shown.ask.name}`);
    const t = setTimeout(() => setShown((s) => (s === shown ? null : s)), !shown.went ? ASKS_MS : 'passage' in shown.there ? WENT_MS : PAGE_MS);
    return () => clearTimeout(t);
  }, [shown, words]);

  if (!shown || !words) return null;
  const { there, went, had } = shown;
  const aloud = isAloud(there);
  const open = () => {
    void answerOpening(shown.ask.id, 'tapped').catch(() => undefined);
    setShown(null);
    void goThere(there);
  };
  const back = () => {
    setShown(null);
    if (aloud) (had ? pause : close)();
    goBack();
  };
  return {
    id: `${shown.ask.id}${went ? ' went' : ''}`,
    agent: shown.ask.agent,
    what: words,
    name: shown.ask.name,
    ...(went ? {} : { onPress: open }),
    onAway: () => setShown(null),
    // a page has its own way back
    act: went ? ('passage' in there ? { says: 'Back', label: 'Back to where you were', onPress: back } : null) : { says: aloud ? 'Play' : 'Open', label: `${aloud ? 'Play' : 'Open'} ${shown.ask.name}`, onPress: open },
  };
}

const isAloud = (there: There) => 'passage' in there && !!there.passage.listen;
const saysOf = ({ ask, there, went }: Shown) => `${ask.agent} ${isAloud(there) ? (went ? 'started the audio' : 'wants to play') : went ? 'opened' : 'wants to open'}`;
