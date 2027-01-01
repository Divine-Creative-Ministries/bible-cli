/** A journey from stop to stop: the whole way on one map, and what the Bible says at each place. */
import { byId, everyPlace, journeyById, mapNear, mapOfWay, SOURCES, stopPlace, stopsLine, sureOfPlace, type Journey, type OnWay, type Person, type Place, type PlaceMap } from '@bible-cli/facts';
import { wayWords } from '@bible-cli/facts/time';
import { passageName, wayName } from '@bible-cli/scripture/names';
import { CREDIT } from '@bible-cli/study-notes';
import { useEffect, useRef, useState } from 'react';
import { IconBtn } from '../art';
import { desk, useDesk } from '../desk';
import { useRoom } from '../state';
import { BibleMap } from './Map';
import { Few, Known, Label, Names, Page, Row } from './parts';
import { bring, useGot, useWay } from './way';

/** The way in to a journey. `on` is how much of it a passage tells, and `stop` where on it a place is, from 0. */
export function JourneyRow({ journey, on, stop }: { journey: Journey; on?: OnWay; stop?: number | undefined }) {
  const { go } = useWay();
  // where a passage takes it up, which is the first place it says they went to
  const first = on ? (on.legs[0] ?? on.stops[0]) : stop;
  return <Row title={journey.name} says={on ? stopsLine(on) : stop === undefined ? wayWords(journey) : `Stop ${stop + 1} of ${journey.stops.length}`} act={() => go({ at: 'journey', id: journey.id, stop: first })} />;
}

interface Stops {
  it: Place;
  /** where it is on the map, when the verse only names the land */
  stands: Place;
  name: string;
}

export function JourneyPage({ id, first = 0 }: { id: string; first?: number | undefined }) {
  const { go } = useWay();
  const { got, trouble } = useGot(id, async () => {
    const journey = journeyById(id);
    if (!journey) throw new Error('There’s no journey by that name.');
    const start = Math.min(first, journey.stops.length - 1);
    const [places, map, who] = await Promise.all([everyPlace(), mapOfWay(journey, [start]), Promise.all(journey.who.map((p) => byId(p)))]);
    return { journey, start, map, stops: journey.stops.map((_, i): Stops => stopPlace(journey, i, places)), who: who.filter((p): p is Person => p?.what === 'person') };
  });
  const [turned, setTurned] = useState<number | null>(null);
  const stop = turned ?? got?.start ?? 0;
  // the whole way stays as it is, and from close by the map follows along
  const [near, setNear] = useState<PlaceMap | null>(null);
  const journey = got?.journey;
  const whole = got?.map;
  useEffect(() => {
    if (!journey || !whole) return;
    let live = true;
    void mapNear(journey, [stop]).then((close) => live && setNear({ ...whole, levels: [close, ...whole.levels.slice(1)] }), () => undefined);
    return () => {
      live = false;
    };
  }, [journey, whole, stop]);
  const drawn = useRef<HTMLDivElement>(null);
  // the pin of a place they came back to is for the next time they were there
  const pick = (n: number) => {
    const there = got!.stops.flatMap((s, i) => (s.stands === got!.stops[n - 1]!.stands ? [i] : []));
    setTurned(there.find((i) => i > stop) ?? there[0]!);
  };
  return (
    <Page
      title={journey?.name}
      trouble={trouble}
      ready={!!got}
      top={journey ? <p>{`${wayName(journey.start, journey.end)}${journey.years ? ` · ${wayWords(journey).replace(/^A/, 'a')}` : `. ${wayWords(journey)}`}`}</p> : null}
      credit={`${SOURCES.route} ${SOURCES.map} ${SOURCES.place} The years are read from the study notes. ${CREDIT}`}
    >
      {got && journey ? (
        <>
          <div ref={drawn}>
            <BibleMap map={near ?? got.map} of={journey.name} stop={stop + 1} pick={pick} />
          </div>
          <StopCard journey={journey} stops={got.stops} at={stop} turn={setTurned} />
          <Known rows={[['Who went', <Names key="who" all={got.who.map((x) => ({ x, from: journey.stops[0]!.verse }))} />], ['Good to know', journey.more]]} />
          {journey.doubt ? (
            <div className="b-rows">
              <Row title={journey.doubt.title} says="Every place that’s been suggested" act={() => go({ at: 'named', id: got.stops.find((s) => s.it.slug === journey.doubt!.place)!.it.id })} />
            </div>
          ) : null}
          <Label>All {got.stops.length} stops</Label>
          <Few
            all={journey.stops.map(({ verse }, i) => ({ i, verse, name: got.stops[i]!.name }))}
            few={6}
            row={({ i, verse, name }) => (
              <button
                key={i}
                type="button"
                className="b-row b-to"
                aria-current={i === stop ? 'step' : undefined}
                onClick={() => {
                  setTurned(i);
                  bring(drawn.current);
                }}
              >
                <span className="b-ref b-soft b-nth">{i + 1}</span>
                <span className="b-tells">
                  <b>{name}</b>
                </span>
                <span className="b-ref b-soft">{passageName(verse)}</span>
              </button>
            )}
          />
        </>
      ) : null}
    </Page>
  );
}

/** Where they are, and the verse that says so, with the way on and the way back. */
function StopCard({ journey, stops, at, turn }: { journey: Journey; stops: readonly Stops[]; at: number; turn: (to: number) => void }) {
  const { go, read } = useWay();
  const translation = useRoom((s) => s.translation);
  const { it, stands, name } = stops[at]!;
  const { verse } = journey.stops[at]!;
  // the last one stays until the next is read, so nothing jumps
  const { now: said } = useDesk(() => desk.quote(translation, verse, verse), [translation, verse]);
  const where = stands !== it ? `most likely ${stands.name}` : sureOfPlace(it) > 1 ? null : 'nobody is sure where';
  return (
    <div className="b-card b-stop">
      <div className="b-stop-top">
        <IconBtn icon="left" says="The stop before" disabled={!at} onClick={() => turn(at - 1)} />
        <div aria-live="polite">
          <h2>{name}</h2>
          <p className="b-note b-soft">{[`Stop ${at + 1} of ${stops.length}`, where].filter(Boolean).join(' · ')}</p>
        </div>
        <IconBtn icon="right" says="The next stop" disabled={at === stops.length - 1} onClick={() => turn(at + 1)} />
      </div>
      <button type="button" className="b-plain b-stop-says" onClick={() => read(verse)}>
        <span className="b-ref">{passageName(verse)}</span>
        <span className="b-quote">{said}</span>
      </button>
      <button type="button" className="b-link" onClick={() => go({ at: 'named', id: it.id, from: verse })}>
        About {name}
      </button>
    </div>
  );
}
