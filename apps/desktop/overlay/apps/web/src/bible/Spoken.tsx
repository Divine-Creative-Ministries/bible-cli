/** What was said: a note's recordings, to play, keep as a file, or delete. */
import { runTime, runTimeSaid } from '@bible-cli/study/voices';
import { useEffect, useRef, useState } from 'react';
import { dayOf, Icon, IconBtn, Menu, Sure } from './art';
import { desk, says, useDesk, type Recording } from './desk';
import { finishRecording, taking, useTaking } from './mic';
import { tell } from './state';

/** The recordings of a note, kept up to date. */
export function useVoices(note: string | null | undefined): Recording[] {
  const { now } = useDesk(async () => (note ? desk.voices(note) : []), [note], ['notes']);
  return now ?? NONE;
}
const NONE: Recording[] = [];

/** "a recording, 1:32", for a note in a list. */
export function SpokenMark({ note }: { note: string }) {
  const voices = useVoices(note);
  if (!voices.length) return null;
  const seconds = voices.reduce((s, v) => s + v.seconds, 0);
  return (
    <span className="b-ref b-spoken" role="img" aria-label={`Recording, ${runTimeSaid(seconds)}`}>
      <Icon name="mic" size={14} />
      {runTime(seconds)}
    </span>
  );
}

interface Its {
  /** the note has no words, so there's nothing left of it without this */
  empty: boolean;
  /** keeps what's been written and not saved yet, so a note that has words by now doesn't go with its recording */
  before?: () => Promise<unknown>;
  /** deleting it left nothing of the note */
  gone?: () => void;
}
export function Recordings({ voices, ...its }: Its & { voices: readonly Recording[] }) {
  if (!voices.length) return null;
  return (
    <div className="b-stack">
      {voices.map((v, i) => (
        <One key={v.id} v={v} name={voices.length > 1 ? `Recording ${i + 1}` : 'Recording'} {...its} />
      ))}
    </div>
  );
}

/** the one that's playing: starting another stops it */
let loud: HTMLAudioElement | null = null;
// the microphone would hear it
useTaking.subscribe(({ now }) => now?.status === 'starting' && loud?.pause());

function One({ v, name, empty, before, gone }: Its & { v: Recording; name: string }) {
  const el = useRef<HTMLAudioElement>(null);
  const url = useRef<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const [length, setLength] = useState(v.seconds);
  const [failed, setFailed] = useState(false);
  const [removing, setRemoving] = useState(false);
  const here = v.here >= v.parts;
  // it stops when its page is put away, and the sound doesn't stay in memory
  useEffect(() => {
    const a = el.current;
    return () => {
      a?.pause();
      if (loud === a) loud = null;
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = null;
    };
  }, []);

  /** The sound, once it's been asked for. */
  const ready = async (): Promise<HTMLAudioElement | null> => {
    const a = el.current;
    if (!a) return null;
    if (!url.current) {
      const bytes = await desk.sound(v.id);
      if (!bytes) return null;
      url.current = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'audio/mp4' }));
      a.src = url.current;
    }
    return a;
  };
  const trying = (work: Promise<unknown>) => void work.catch(() => setFailed(true));
  const play = async () => {
    if (playing) return el.current?.pause();
    setFailed(false);
    const a = await ready();
    if (!a) return setFailed(true);
    if (taking()) void finishRecording();
    if (loud !== a) loud?.pause();
    loud = a;
    await a.play();
  };
  const seek = async (to: number) => {
    setAt(to);
    const a = await ready();
    if (a) a.currentTime = to;
  };
  const save = async () => {
    if (!(await ready()) || !url.current) return;
    const a = document.createElement('a');
    a.href = url.current;
    a.download = `Recording ${dayOf(v.created_at)}.m4a`;
    a.click();
  };

  const bars = [...(v.shape || '0')];
  const lit = at === null ? 0 : (at / Math.max(length, 0.1)) * bars.length;
  const line = !here
    ? 'Still on its way from your other device.'
    : failed
      ? 'This recording couldn’t be played.'
      : !v.heard
        ? 'Not in words yet. Open this note on your phone to turn it into words.'
        : empty
          ? 'No words were heard in it.'
          : null;
  return (
    <div className="b-voice">
      <audio
        ref={el}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setLength(e.currentTarget.duration)}
        onEnded={() => setAt(null)}
        onError={() => url.current && setFailed(true)}
      />
      <div className="b-line" style={{ flexWrap: 'nowrap' }}>
        <button type="button" className="b-playbtn" disabled={!here} aria-label={`${playing ? 'Pause' : 'Play'} ${name.toLowerCase()}, ${runTimeSaid(v.seconds)}`} onClick={() => trying(play())}>
          <Icon name={playing ? 'pause' : 'play'} size={17} />
        </button>
        <div className="b-wave" data-on={at === null ? undefined : ''}>
          {bars.map((b, i) => (
            <i key={i} data-lit={i < lit ? '' : undefined} style={{ height: `${Math.max(10, (Number(b) / 9) * 100)}%` }} />
          ))}
          <input type="range" min={0} max={length} step={0.1} value={at ?? 0} disabled={!here} aria-label={`Place in ${name.toLowerCase()}`} aria-valuetext={`${runTimeSaid(at ?? 0)} of ${runTimeSaid(length)}`} onChange={(e) => trying(seek(Number(e.target.value)))} />
        </div>
        <span className="b-ref" aria-hidden="true">
          {runTime(at ?? v.seconds)}
        </span>
        <Menu
          says={`More for ${name.toLowerCase()}`}
          items={[
            here ? { label: 'Save it as a file', icon: 'download', act: () => void save().catch((e) => tell(says(e))) } : null,
            { label: 'Delete the recording', icon: 'trash', danger: true, act: () => setRemoving(true) },
          ]}
        />
      </div>
      {line ? (
        <p className="b-note b-soft" role={failed ? 'alert' : undefined}>
          {line}
        </p>
      ) : null}
      {removing ? (
        <Sure
          title="Delete this recording?"
          yes="Delete"
          close={() => setRemoving(false)}
          act={async () => {
            el.current?.pause();
            // one that's being made for the same note is kept first, or that note could go before it's there
            if (taking()) await finishRecording();
            await before?.();
            const { noteGone } = await desk.deleteVoice(v.id);
            if (noteGone) gone?.();
          }}
        >
          {empty ? 'It has no words, so nothing is left of it. This can’t be undone.' : 'The words stay, and the sound is erased from all your devices. This can’t be undone.'}
        </Sure>
      ) : null}
    </div>
  );
}
