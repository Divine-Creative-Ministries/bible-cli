/**
 * Hearing a Greek or Hebrew word, in a voice the phone already has: nothing is downloaded and
 * nothing is sent. A phone without a voice for it has no button.
 */
import { useEffect, useState } from 'react';
import * as Speech from 'expo-speech';
import { spoken } from '@bible-cli/scripture/say';
import { soundMode } from '@/listen/floor';
import { listening, pause, resume } from '@/listen/player';
import { createStore, useStore } from './store';

let voices: Promise<Speech.Voice[]> | null = null;
// Android has none to give until its speech engine has started, so an empty list isn't kept
const allVoices = () =>
  (voices ??= Speech.getAvailableVoicesAsync().then(
    (v) => (v.length ? v : ((voices = null), v)),
    () => ((voices = null), []),
  ));

async function voiceFor(languages: string[]): Promise<{ language: string; voice?: string } | null> {
  const all = await allVoices();
  for (const want of languages) {
    const mine = all.filter((v) => v.language.replace('_', '-').toLowerCase() === want.toLowerCase());
    // a better voice somebody downloaded for it; otherwise the phone's own choice for the language
    if (mine.length) return { language: want, voice: mine.find((v) => v.quality === Speech.VoiceQuality.Enhanced)?.identifier };
  }
  return null;
}

/** The word being said. */
const saying = createStore<string | null>(null);
/** a chapter was being read aloud, and is waiting for the word */
let interrupted = false;

export function stopSaying() {
  if (saying.get() !== null) void Speech.stop();
}

/** `say` is null when this phone has no voice for the word. */
export function useSay(lemma: string, strongs: string): { say: (() => void) | null; on: boolean } {
  const on = useStore(saying, (s) => s === strongs);
  const [can, setCan] = useState<{ text: string; language: string; voice?: string } | null>(null);
  useEffect(() => {
    let live = true;
    setCan(null);
    const { text, languages } = spoken(lemma, strongs);
    if (text) void voiceFor(languages).then((v) => live && setCan(v ? { ...v, text } : null));
    return () => {
      live = false;
    };
  }, [lemma, strongs]);
  if (!can) return { say: null, on };
  return {
    on,
    say: () => {
      if (on) return stopSaying();
      if (['playing', 'waiting'].includes(listening.get()?.status ?? '')) {
        interrupted = true;
        pause();
      }
      // heard with the ringer off, like the rest of the app's sound, and over whatever music is on
      if (listening.get()?.resting ?? true) void soundMode('word');
      void Speech.stop();
      saying.set(() => strongs);
      const over = () => {
        if (saying.get() !== strongs) return; // stopped by another word starting
        saying.set(null);
        if (interrupted) resume();
        interrupted = false;
      };
      Speech.speak(can.text, { language: can.language, voice: can.voice, rate: 0.8, useApplicationAudioSession: true, onDone: over, onStopped: over, onError: over });
    },
  };
}
