/**
 * The button that starts a recording, and what takes its place while there is
 * one. Nothing is lost by leaving: a recording stops and is kept.
 */
import { atRest, cursorBox, cuts, fanPath, pagesIn, R, voiceReach } from '@bible-cli/open-light/fan';
import { runTime, runTimeSaid } from '@bible-cli/study/voices';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Cursor, Icon, IconBtn, Over, Sure } from './art';
import { says } from './desk';
import { dropRecording, finishRecording, leaveRecording, MOST_SECONDS, pauseRecording, putOff, type Recorded, resumeRecording, startRecording, TICK_MS, useTaking } from './mic';
import { tell } from './state';

let places = 0;
/** `keep` puts it in the study. It's the newest one that's asked, so it knows what's on the page when it's over, not when it began. */
export function useRecorder(keep: (r: Recorded) => Promise<unknown>): { on: boolean; start: () => void } {
  // its own each time it's put on the page, so nothing recorded before ever shows up in it
  const [key] = useState(() => ++places);
  const on = useTaking((t) => t.now?.key === key);
  const latest = useRef(keep);
  latest.current = keep;
  useEffect(() => () => leaveRecording(key), [key]);
  return { on, start: () => void startRecording(key, (r) => latest.current(r)).catch((e) => tell(says(e))) };
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const part = (was: readonly number[], now: readonly number[], t: number) => now.map((v, i) => was[i]! + (v - was[i]!) * t);
const drawn = (reach: readonly number[]) => pagesIn(atRest, reach.map((v) => (v > 0 ? cuts.full.hole + v * (R - cuts.full.hole) : 0)));

/**
 * The fan while you speak. Its pages reach out with your voice: what was just
 * heard is in the middle, and goes out through the Testaments on both sides, so
 * you can see that you're heard. The phone and the watch draw the same one.
 */
function VoiceFan({ levels, quiet }: { levels: readonly number[]; /** when it isn't listening just now */ quiet: boolean }) {
  const lit = useRef<SVGPathElement>(null);
  const reach = useMemo(() => voiceReach(levels, still()), [levels]);
  const at = useRef(reach);
  useEffect(() => {
    const was = at.current;
    const began = performance.now();
    // a little longer than the time to the next one, so it never stands still in between
    const takes = TICK_MS * (still() ? 4 : 1.3);
    let frame = 0;
    const step = () => {
      const t = Math.min(1, (performance.now() - began) / takes);
      at.current = part(was, reach, t);
      lit.current?.setAttribute('d', drawn(at.current));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
  }, [reach]);
  return (
    <svg className="b-fan" viewBox="0 0 300 150" aria-hidden="true">
      <path className="dim" d={fanPath.full} />
      <path ref={lit} className="lit" opacity={quiet ? 0.45 : 1} />
      <rect className="cur" {...cursorBox('full')} />
    </svg>
  );
}

/** A recording under way: the fan, with the button that ends it where its light comes from. */
export function Live() {
  const t = useTaking((s) => s.now);
  const [dropping, setDropping] = useState(false);
  // the whole of it in sight, in a window that's too short for everything
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => void panel.current?.scrollIntoView({ block: 'nearest' }), []);
  if (!t) return null;
  const { status, seconds } = t;
  const going = status === 'on' || status === 'paused';
  const left = MOST_SECONDS - seconds;
  const soon = left < 120 && going;
  const words = soon ? 'Stops by itself in two minutes' : { starting: 'Waiting for the microphone…', on: 'Recording', paused: 'Paused', ending: 'Keeping it…', stuck: 'It couldn’t be kept. This browser may be out of room.' }[status];
  return (
    <div ref={panel} className="b b-night b-live" role="group" aria-label="Recording">
      <VoiceFan levels={t.tail} quiet={status !== 'on'} />
      <button type="button" className="b-live-side" aria-label="Throw the recording away" title="Throw it away" disabled={status === 'ending'} onClick={() => (seconds < 4 ? void dropRecording() : setDropping(true))}>
        <Icon name="trash" size={20} />
      </button>
      <button type="button" className="b-live-done" aria-label={status === 'stuck' ? 'Try to keep it again' : 'Done. Keep the recording'} title={status === 'stuck' ? 'Try again' : 'Done'} disabled={!going && status !== 'stuck'} onClick={() => void finishRecording()}>
        {status === 'ending' || status === 'starting' ? <Cursor blink /> : status === 'stuck' ? <Icon name="restore" size={22} /> : <i />}
      </button>
      {going ? (
        <button type="button" className="b-live-side" aria-label={status === 'on' ? 'Pause' : 'Go on recording'} title={status === 'on' ? 'Pause' : 'Go on'} onClick={status === 'on' ? pauseRecording : resumeRecording}>
          <Icon name={status === 'on' ? 'pause' : 'mic'} size={20} />
        </button>
      ) : (
        <span className="b-live-side" />
      )}
      <p>
        <span className="b-ref" role="timer" aria-label={runTimeSaid(seconds)}>
          {runTime(seconds)}
        </span>
        {/* the time that's left is read out once, not every second into the microphone */}
        {soon ? <span className="b-note b-soft" aria-hidden="true">{`Stops by itself in ${runTime(left)}`}</span> : null}
        <span className={soon ? 'b-hide' : 'b-note b-soft'} role="status">
          {words}
        </span>
      </p>
      {dropping ? (
        <Sure title="Throw this recording away?" yes="Throw it away" close={() => setDropping(false)} act={dropRecording}>
          It’s {runTimeSaid(seconds)} long, and can’t be brought back.
        </Sure>
      ) : null}
    </div>
  );
}

/** A recording that couldn't be kept, when the place it's for is gone or another one is asked for. It's never dropped without a word. */
export function Unkept() {
  const over = useTaking((t) => !!t.now?.over);
  if (!over) return null;
  const says = 'A recording is still waiting';
  return (
    <Over says={says} close={putOff} width={460}>
      <div className="b-write">
        <div className="b-line" style={{ flexWrap: 'nowrap' }}>
          <h2 style={{ flex: 1 }}>{says}</h2>
          <IconBtn icon="close" says="Later" onClick={putOff} />
        </div>
        <p className="b-soft">For now it’s only in this tab. Try again, or throw it away.</p>
        <Live />
      </div>
    </Over>
  );
}
