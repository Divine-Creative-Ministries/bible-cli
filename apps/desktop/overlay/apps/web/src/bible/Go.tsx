/** One place to type: a passage, words from the Bible, a note, a question, a talk, or somewhere to go. */
import { passageName } from '@bible-cli/scripture/names';
import { everyone, type Named } from '@bible-cli/facts';
import { calledWords, sought } from '@bible-cli/facts/browse';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { type ReactNode, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Icon, keys, many, Orig, Over, type IconName } from './art';
import { useAsk } from '~/bible/ask';
import { saysOf } from './around/says';
import { desk, onNews, useDesk, type LookUp, type Match } from './desk';
import { useOpenTalk, useTalks } from '~/bible/Nav';
import { openPlace, placeIn } from './Picker';
import { go, lay, lookUp, openAt, useRoom } from './state';

interface Hit {
  key: string;
  icon: IconName;
  /** set in the mono, for a passage */
  ref?: string;
  label: ReactNode;
  aside?: string | undefined;
  act: () => void;
}

/** The words that were looked for, in heavier type. */
function marked(text: string, words: readonly string[]): ReactNode {
  if (!words.length) return text;
  const parts = text.split(new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'giu'));
  return parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p));
}
/** The same, where the search says which words they were. */
const pointed = ({ text, said }: Match): ReactNode =>
  said.length ? said.flatMap(([a, b], i) => [text.slice(i ? said[i - 1]![1] : 0, a), <mark key={a}>{text.slice(a, b)}</mark>, ...(i === said.length - 1 ? [text.slice(b)] : [])]) : text;
const plain = (md: string) => md.replace(/[#*_>`]+/g, '').replace(/\s+/g, ' ').trim();

/** What it takes to find one may still be coming down, and the words that were found needn't wait for that. */
const inTime = <T,>(found: Promise<T>, none: T): Promise<T> => Promise.race([found.catch(() => none), new Promise<T>((ok) => setTimeout(ok, 900, none))]);

export function Go() {
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const translation = useRoom((s) => s.translation);
  const talks = useTalks();
  const openTalk = useOpenTalk();
  const ask = useAsk();
  const list = useRef<HTMLDivElement>(null);
  const { now: mine } = useDesk(async () => {
    const [notes, board, reports] = await Promise.all([desk.notes(), desk.questions(), desk.reports()]);
    return { notes, questions: Object.values(board).flat(), reports };
  }, []);
  const [found, setFound] = useState<{ q: string; hits: Array<{ verse_id: number; text: string }>; total: number; near: Match[]; look: LookUp | null } | null>(null);
  const t = q.trim();
  const place = placeIn(t);
  const words = useMemo(() => t.toLowerCase().split(/[^\p{L}\p{N}’']+/u).filter((w) => w.length > 1), [t]);
  // it's here now, so there may be more to find
  const [arrived, more] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onNews((n) => n.kind === 'pack' && n.done === null && more()), []);
  useEffect(() => {
    if (words.join('').length < 3 || (place && /\d/.test(t))) return setFound(null);
    let live = true;
    const wait = setTimeout(
      () =>
        void Promise.all([desk.search(translation, t), inTime<Match[]>(desk.find(translation, t), []), /\s/.test(t) ? null : inTime<LookUp | null>(desk.lookUp(translation, t), null)]).then(
          ([r, near, look]) => live && setFound({ q: t, hits: r.hits.slice(0, 24), total: r.total, near, look }),
          () => undefined,
        ),
      140,
    );
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [t, translation, arrived]);

  // a way to who or where it is, when what's typed is a name
  const [named, setNamed] = useState<{ q: string; all: readonly Named[]; says: string | undefined } | null>(null);
  useEffect(() => {
    if (t.length < 2) return;
    let live = true;
    const wait = setTimeout(
      () =>
        void Promise.all([sought(t), everyone()]).then(
          ([all, people]) => live && setNamed({ q: t, all, says: all.length === 1 ? saysOf(all[0]!, people) : undefined }),
          () => undefined,
        ),
      70,
    );
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [t]);

  const does = (text: string) => words.length > 0 && words.every((w) => text.toLowerCase().includes(w));
  const groups: Array<{ name: string; hits: Hit[] }> = [];
  const add = (name: string, hits: Hit[]) => hits.length && groups.push({ name, hits });
  const actions: Hit[] = [
    { key: 'ask', icon: 'message', label: 'Ask an agent', aside: keys('N'), act: () => void ask({ fresh: true }) },
    { key: 'note', icon: 'pen', label: 'New note', act: () => lay({ note: {} }) },
    { key: 'question', icon: 'questions', label: 'New question', act: () => lay({ question: {} }) },
    { key: 'browse', icon: 'people', label: 'Browse people, places, times and finds', act: () => go({ room: 'browse', stop: { at: 'browse' } }) },
    { key: 'look', icon: 'original', label: 'Look up a Hebrew or Greek word', act: () => lookUp('') },
    { key: 'device', icon: 'phone', label: 'Add a device', act: () => lay({ code: 'device' }) },
    { key: 'connect', icon: 'agents', label: 'Connect an app', act: () => go({ room: 'agents', connect: '' }) },
    { key: 'settings', icon: 'settings', label: 'Settings', act: () => go({ room: 'account' }) },
  ];
  // what's typed can be a book and somebody, like Ruth. They're one list, so each is told from the other
  const first: Hit[] = [];
  if (place)
    first.push({ key: 'place', icon: 'bible', label: place.wrong ? <>Open {passageName(place.start, place.end).replace(/:.*$/, '')} <span className="b-soft">{place.wrong}</span></> : `Open ${place.chapter && !/\d/.test(t.replace(/^[1-3]\s*/, '')) ? byBookNum.get(Math.floor(place.start / 1e6))!.name : place.chapter ? passageName(place.start, place.end).replace(/:.*$/, '') : passageName(place.start, place.end)}`, act: () => openPlace(place) });
  const [who] = named?.q === t ? named.all : [];
  if (who) {
    const several = named!.all.length > 1;
    first.push({ key: 'who', icon: who.what === 'place' ? 'around' : 'people', label: several ? calledWords(named!.all, t) : <>{who.name} {named!.says ? <span className="b-soft">{named!.says}</span> : null}</>, act: () => go({ room: 'browse', stop: several ? { at: 'called', name: t } : { at: 'named', id: who.id } }) });
  }
  add('', first);
  if (t) {
    add(
      'Your study',
      [
        ...(mine?.questions ?? []).filter((x) => does(x.text)).slice(0, 4).map((x): Hit => ({ key: x.id, icon: 'questions', label: marked(x.text, words), act: () => go({ room: 'questions', id: x.id }) })),
        ...(mine?.reports ?? []).filter((x) => does(x.title)).slice(0, 4).map((x): Hit => ({ key: x.id, icon: 'journal', label: marked(x.title, words), act: () => go({ room: 'report', id: x.id }) })),
        ...(mine?.notes ?? []).filter((x) => does(`${x.title ?? ''} ${x.body_md}`)).slice(0, 5).map((x): Hit => ({ key: x.id, icon: 'note', label: marked(x.title || plain(x.body_md).slice(0, 140), words), act: () => lay({ note: { id: x.id } }) })),
      ],
    );
    add('Talks', talks.filter((x) => does(x.title)).slice(0, 5).map((x) => ({ key: x.id, icon: 'message', label: marked(x.title, words), act: () => openTalk(x) })));
    add('Go to', actions.filter((a) => typeof a.label === 'string' && does(a.label)));
    if (found?.q === t) {
      // a few words are most often a verse half remembered. One word is a word to look up
      const near = words.length > 1 || !found.total ? found.near.filter((m, i) => m.likely || i < 3).slice(0, 5) : [];
      add(
        near.length === 1 ? 'Closest match' : 'Closest matches',
        near.map((m) => ({ key: String(m.verse_id), icon: 'bible', ref: passageName(m.verse_id), label: pointed(m), act: () => openAt(m.verse_id) })),
      );
      const { behind = [], written = [] } = found.look ?? {};
      const word = ({ strongs, lemma, translit, means }: LookUp['written'][number], count?: number): Hit => ({
        key: `${count ? 'behind' : 'word'} ${strongs}`,
        icon: 'original',
        label: (
          <>
            <Orig text={lemma} /> <i className="b-soft">{translit}</i> {means}
          </>
        ),
        aside: count?.toLocaleString(),
        act: () => lookUp(t, { strongs, ...(count ? { english: t } : null) }),
      });
      add(behind.length ? `Hebrew and Greek for “${t}”` : 'In Hebrew and Greek', [
        ...written.slice(0, 3).map((w) => word(w)),
        ...behind.slice(0, 4).map((b) => word(b, b.count)),
        ...(behind.length > 4 ? [{ key: 'behind', icon: 'original' as const, label: `All ${behind.length} words`, act: () => lookUp(t) }] : []),
      ]);
      add(
        found.total ? `${translation} · ${many(found.total, 'verse')}` : translation,
        found.hits.map((h) => ({ key: String(h.verse_id), icon: 'bible', ref: passageName(h.verse_id), label: marked(h.text, words), act: () => openAt(h.verse_id) })),
      );
    }
    if (words.length) add('Ask', [{ key: 'ask-this', icon: 'message', label: `Ask an agent: “${t}”`, act: () => void ask({ fresh: true, prompt: t }) }]);
  } else {
    add('', actions);
    add('Talks', talks.slice(0, 6).map((x) => ({ key: x.id, icon: 'message', label: x.title, act: () => openTalk(x) })));
  }
  const all = groups.flatMap((g) => g.hits);
  const on = Math.min(at, all.length - 1);
  useEffect(() => setAt(0), [t]);
  useEffect(() => {
    // in braces: scrolling hands back a promise now, and an effect may only hand back a way to undo it
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [on]);
  const run = (h: Hit | undefined) => {
    if (!h) return;
    // the place it opens may lay something of its own over the window
    lay(null);
    h.act();
  };
  let n = -1;
  return (
    <Over says="Go to" close={() => lay(null)}>
      <input
        className="b-go"
        data-first=""
        role="combobox"
        aria-expanded="true"
        aria-controls="b-hits"
        aria-activedescendant={all[on] ? `b-hit-${on}` : undefined}
        aria-label="A passage, words from the Bible, or something in your study"
        placeholder="John 15, a verse you half remember, a word…"
        spellCheck={false}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
          if (by && all.length) {
            e.preventDefault();
            setAt((on + by + all.length) % all.length);
          } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            run(all[on]);
          }
        }}
      />
      <div ref={list} id="b-hits" role="listbox" aria-label="What was found" className="b-hits b-scroll">
        {groups.map((g) => (
          <div key={g.name || 'first'} role="group" aria-label={g.name || undefined}>
            {g.name ? <div className="b-hits-name">{g.name}</div> : null}
            {g.hits.map((h) => {
              const i = ++n;
              return (
                <button key={h.key} id={`b-hit-${i}`} type="button" role="option" tabIndex={-1} className="b-hit" aria-selected={i === on} onMouseMove={() => i !== on && setAt(i)} onClick={() => run(h)}>
                  {h.ref ? <span className="b-ref">{h.ref}</span> : <Icon name={h.icon} size={17} />}
                  <span className={h.ref ? undefined : 'b-clamp'} style={{ flex: 1, minWidth: 0 }}>
                    {h.label}
                  </span>
                  {h.aside ? <span className="b-ref b-soft">{h.aside}</span> : null}
                </button>
              );
            })}
          </div>
        ))}
        {t && !all.length ? <p className="b-soft" style={{ padding: '6px 14px 12px' }}>Nothing by that name.</p> : null}
      </div>
    </Over>
  );
}
