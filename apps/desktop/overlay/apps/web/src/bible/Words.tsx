/**
 * The Greek or Hebrew behind the page, in any translation. A verse shows all of its words, in their
 * order or in the English's, and an Old Testament one in the Septuagint too. A word shows what it
 * does there, what it means, and everywhere else it's used. And an English word can be looked up,
 * for every Hebrew and Greek one it stands for.
 */
import { spoken } from '@bible-cli/scripture/say';
import { passageName } from '@bible-cli/scripture/names';
import { TRANSLATIONS, type TranslationId } from '@bible-cli/scripture/packs';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { type CSSProperties, Fragment, type ReactNode, type Ref, useEffect, useMemo, useRef, useState } from 'react';
import { Btn, Empty, Fan, Icon, IconBtn, many, Orig, Trouble } from './art';
import { CLICK } from '~/bible/place';
import { useAsk } from '~/bible/ask';
import { desk, says, useDesk, type LexPiece, type LookUp, type Place, type Sense, type VerseWords, type Way, type WordFound } from './desk';
import { late } from './late';
import { lay, openAt, openWords, setEnglishOrder, useRoom } from './state';

// most names aren't anyone it knows more about, so when it doesn't come, nothing is missing that was promised
const WhoCard = late(async () => (await import('./around/Who')).WhoCard, () => null);

export function Words() {
  const picked = useRoom((s) => s.picked);
  const word = useRoom((s) => s.word);
  const looking = useRoom((s) => s.lexicon !== null);
  if (word) return <Verse key={word.verse} verse={word.verse} />;
  if (looking || !picked.length) return <Lexicon />;
  return <Verse key={picked[0]} verse={picked[0]!} />;
}

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const bare = (gloss: string) => gloss.replace(/<[^>]*>/g, '').trim();
/** Prefixes and endings have numbers too, but no entry in the dictionaries. */
const listed = (strongs: string) => !!strongs && !/^H9\d{3}/.test(strongs);
const choose = (verse: number, key?: string, greek = false) => useRoom.setState({ word: { verse, ...(key ? { key } : null), ...(greek ? { greek } : null) } });
const sameWord = (a: string, b: string) => a.replace(/^([GH])0*(\d+).*$/, '$1$2') === b.replace(/^([GH])0*(\d+).*$/, '$1$2');
const isOld = (verse: number) => verse < 40e6;

function Verse({ verse }: { verse: number }) {
  const word = useRoom((s) => s.word);
  const translation = useRoom((s) => s.translation);
  const off = word?.verse === verse ? word.off : undefined;
  const mine = word?.verse === verse ? word : null;
  const key = mine?.key;
  const greek = !!mine?.greek;
  const want = `${translation} ${off} ${greek}`;
  const { now, trouble } = useDesk(async () => ({ of: want, il: await desk.verseWords(translation, verse, off, greek) }), [verse, want]);
  const il = now?.il;
  const fresh = now?.of === want;
  const hit = fresh && off !== undefined ? il?.hit : undefined;
  const open = il?.words.find((w) => (key ? w.key === key : hit && 'word' in hit ? w.key === hit.word.key : !!mine?.strongs && sameWord(w.strongs, mine.strongs)));
  const phrase = hit && !('word' in hit) ? ('supplied' in hit ? hit.supplied : hit.span) : null;
  // its English is turned inside out on the page
  useEffect(() => {
    if (!fresh) return;
    // the page isn't the Septuagint's
    if (greek) return useRoom.setState({ held: null });
    const spans = open ? open.spans : phrase ? [phrase] : [];
    useRoom.setState({ held: spans.length ? { verse, spans } : null });
  }, [verse, fresh, open?.key, translation, phrase?.start]);
  /** words opened from other words, the last one showing */
  const [trail, setTrail] = useState<string[]>([]);
  useEffect(() => setTrail([]), [off, key, greek]);
  if (trouble) return <Trouble says={trouble} />;
  if (!il) return null;
  const visit = (strongs: string) => setTrail([...trail, strongs]);
  const english = phrase ? il.text.slice(phrase.start, phrase.end) : '';
  const original = isOld(verse) && !greek ? 'Hebrew' : 'Greek';
  const turn = (to: boolean) => choose(verse, open?.twins[0]?.key, to);
  // nearly every word is nobody, and those aren't asked about. The title of a psalm is its verse 0, and shown with its verse 1
  const said = !fresh ? null : open ? { verses: [open.verse_id, verse], strongs: open.strongs, form: open.morph, eng: open.eng, text: il.text, spans: open.spans } : phrase ? { verses: [verse], strongs: hit && 'strongs' in hit ? hit.strongs : '', form: '', eng: english, text: english, spans: [{ start: 0, end: english.length }] } : null;
  const who =
    said && (/\p{Lu}/u.test(said.eng) || /^Np[mf]|-P$/.test(said.form)) ? (
      <WhoCard said={said} of={`${want} ${verse} ${open?.key}`} verse={verse} />
    ) : null;
  const top = <Top il={il} greek={greek} turn={turn} />;

  const visiting = trail.at(-1);
  if (visiting)
    return (
      <>
        <Btn small icon="return" style={{ marginBottom: 6 }} onClick={() => setTrail(trail.slice(0, -1))}>
          Back
        </Btn>
        <Study key={visiting} strongs={visiting} translation={translation} verse={verse} visit={visit} />
      </>
    );
  if (open || off !== undefined)
    return (
      <>
        {top}
        <Btn small icon="return" style={{ marginBottom: 10 }} onClick={() => choose(verse, undefined, greek)}>
          All of {passageName(verse)}
        </Btn>
        <Tiles il={il} on={open?.key ?? null} pick={(k) => choose(verse, k, greek)} />
        {who}
        {open ? (
          <Study
            key={open.key}
            strongs={open.strongs}
            translation={translation}
            verse={verse}
            here={{ word: open, by: il.translation, turn: (k) => choose(verse, k, !greek) }}
            under={<Echoes of={il.echoes.filter((e) => e.mine.includes(open.key))} verse={verse} />}
            visit={visit}
          />
        ) : hit && 'strongs' in hit ? (
          <>
            <p className="b-soft" style={{ marginTop: 10 }}>
              “{english}” comes from a word that isn’t in the {original} above. The {translation} was made from a slightly different text, and this is the word it had.
            </p>
            <Study key={hit.strongs} strongs={hit.strongs} translation={translation} verse={verse} visit={visit} />
          </>
        ) : !fresh ? null : (
          <>
            <h2 style={{ marginTop: 14 }}>{hit ? `“${english}” was added` : 'No one word is behind that'}</h2>
            <p style={{ margin: '4px 0' }}>{hit ? `The ${translation}’s translators put it in so the sentence reads well in English. It isn’t in the ${original}.` : `The ${translation} puts this part another way, or added it so the sentence reads well. Rather than guess, here’s the ${original}.`}</p>
            <p className="b-soft">{CLICK} any word above to study it.</p>
          </>
        )}
      </>
    );
  const { septuagint: lxx } = il;
  return (
    <>
      {top}
      <p className="b-ref b-soft">
        {passageName(verse)} · {greek ? 'Septuagint' : translation}
      </p>
      {greek && !lxx.gone ? (
        <p className="b-note b-soft" style={{ marginTop: 4 }}>
          The Old Testament in Greek, made before Jesus was born. It’s the one the New Testament quotes most.{lxx.ref ? ` There, this is ${passageName(verse).replace(/\d+(?::\d+)?$/, lxx.ref)}.` : ''}
        </p>
      ) : null}
      {lxx.gone ? (
        <>
          <h2 style={{ marginTop: 10 }}>Not in the Septuagint</h2>
          <p style={{ marginTop: 4 }}>Its Greek was made from Hebrew scrolls that were a little different from the ones our Bibles go by, and this verse wasn’t in them.</p>
        </>
      ) : (
        <p className="b-quote" style={{ margin: '8px 0 4px' }}>
          <Marked text={il.text} spans={il.supplied} as={(s) => <i className="b-soft">{s}</i>} />
        </p>
      )}
      {il.words.length ? (
        <p className="b-note b-soft" style={{ marginBottom: 12 }}>
          {il.supplied.length ? `${greek ? 'The translator' : 'The translators'} added the words in italics so it reads well. ` : ''}
          {CLICK} a word to study it{greek ? '' : `, or double-${CLICK.toLowerCase()} one on the page`}.
        </p>
      ) : lxx.gone ? null : (
        <p>This verse isn’t in the Greek text used here, so there’s nothing to line up with the {translation}.</p>
      )}
      <Rows il={il} pick={(k) => choose(verse, k, greek)} />
      {isOld(verse) && !greek ? (
        il.echoes[0] ? (
          <button type="button" className="b-link" style={{ marginTop: 16, textAlign: 'left' }} onClick={() => choose(verse, undefined, true)}>
            Its Greek is echoed in {passageName(il.echoes[0].verseId)}
            {il.echoes.length > 1 ? ` and ${il.echoes.length - 1} more` : ''}
          </button>
        ) : null
      ) : (
        <Echoes of={il.echoes} verse={verse} />
      )}
    </>
  );
}

/** How the verse is read: in its own order or the English's, and in the Hebrew or the Septuagint. */
function Top({ il, greek, turn }: { il: VerseWords; greek: boolean; turn: (greek: boolean) => void }) {
  const english = useRoom((s) => s.englishOrder);
  const from = useRoom((s) => s.lexicon?.q);
  return (
    <div className="b-line" style={{ marginBottom: 12 }}>
      {from !== undefined ? (
        <Btn small icon="return" onClick={() => useRoom.setState({ word: null, held: null })}>
          {from ? `“${from}”` : 'Look up'}
        </Btn>
      ) : null}
      <button type="button" className="b-chip" data-on={english ? '' : undefined} aria-pressed={english} onClick={() => setEnglishOrder(!english)}>
        English order
      </button>
      {il.septuagint.can ? (
        <button type="button" className="b-chip" data-on={greek ? '' : undefined} aria-pressed={greek} title="The Old Testament in Greek" onClick={() => turn(!greek)}>
          Septuagint
        </button>
      ) : null}
      {from === undefined ? (
        <button type="button" className="b-chip" title="Look up a Hebrew or Greek word" onClick={() => useRoom.setState({ lexicon: { q: '' }, word: null, held: null })}>
          Look up
        </button>
      ) : null}
    </div>
  );
}

type Word = VerseWords['words'][number];
/** A verse's words a row each. In English order it's the English that leads, and words with none come after. */
function Rows({ il, pick }: { il: VerseWords; pick: (key: string) => void }) {
  const english = useRoom((s) => s.englishOrder);
  const by = new Map(il.words.map((w) => [w.key, w]));
  const row = (w: Word) => (
    <button key={w.key} type="button" className="b-row b-word-row" onClick={() => pick(w.key)}>
      <Orig text={w.surface} />
      <span className={w.eng ? undefined : 'b-soft'}>{w.eng || '–'}</span>
      <span className="b-note b-soft" style={{ fontStyle: 'italic' }}>
        {w.translit}
      </span>
      <span className="b-note b-soft">{w.parsing || (il.translation === 'LXX' ? bare(w.gloss) : '')}</span>
    </button>
  );
  if (!il.words.length) return null;
  if (!english) return <div className="b-rows">{il.words.map(row)}</div>;
  return (
    <>
      <div className="b-rows">
        {il.steps.map((s) => {
          const w = s.word ? by.get(s.word) : undefined;
          return w ? (
            <button key={s.key} type="button" className="b-row b-word-row" onClick={() => pick(w.key)}>
              <span>{s.text}</span>
              <Orig text={w.surface} />
              <span className="b-note b-soft">{w.parsing || (il.translation === 'LXX' ? bare(w.gloss) : '')}</span>
              <span className="b-note b-soft" style={{ fontStyle: 'italic' }}>
                {w.translit}
              </span>
            </button>
          ) : (
            <div key={s.key} className="b-row b-word-row b-soft">
              <i>{s.text}</i>
              <span>–</span>
            </div>
          );
        })}
      </div>
      {il.silent.length ? (
        <>
          <p className="b-note b-soft" style={{ margin: '16px 4px 8px' }}>
            In the {il.words[0]!.lang === 'G' ? 'Greek' : 'Hebrew'}, with no English of its own
          </p>
          <div className="b-rows">{il.silent.flatMap((k) => by.get(k) ?? []).map(row)}</div>
        </>
      ) : null}
    </>
  );
}

/** Verses in the other Testament that say something with the same Greek words. */
function Echoes({ of, verse }: { of: VerseWords['echoes']; verse: number }) {
  const [all, setAll] = useState(false);
  if (!of.length) return null;
  const shown = all || of.length <= 4 ? of : of.slice(0, 3);
  const lit = (s: string) => <mark className="b-lit-word">{s}</mark>;
  return (
    <>
      <h3 className="b-section">Shares its words with the {isOld(verse) ? 'New' : 'Old'} Testament</h3>
      <div className="b-stack">
        {shown.map((e) => (
          <button key={e.verseId} type="button" className="b-card b-pass" onClick={() => openWords({ verse: e.verseId, greek: isOld(e.verseId) })}>
            <span className="b-ref">
              {passageName(e.verseId)}
              {e.ref ? <span className="b-soft"> · {e.ref} in the Septuagint</span> : null}
            </span>
            <span className="b-orig" lang="grc">
              <Marked text={e.greek} spans={e.lit} as={lit} />
            </span>
            {e.english ? (
              <span className="b-quote">
                <Marked text={e.english} spans={e.spans} as={lit} />
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {shown.length < of.length ? (
        <button type="button" className="b-link" style={{ marginTop: 8 }} onClick={() => setAll(true)}>
          Show all {of.length}
        </button>
      ) : null}
    </>
  );
}

/** Text with some of it set apart. */
function Marked({ text, spans, as }: { text: string; spans: ReadonlyArray<{ start: number; end: number }>; as: (s: string) => ReactNode }) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    if (s.start < at) continue;
    out.push(text.slice(at, s.start), <Fragment key={s.start}>{as(text.slice(s.start, s.end))}</Fragment>);
    at = s.end;
  }
  return [...out, text.slice(at)];
}

/** The verse in a line, with the open word in the middle. Hebrew starts at the right, unless it's in English order. */
function Tiles({ il, on, pick }: { il: VerseWords; on: string | null; pick: (key: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const english = useRoom((s) => s.englishOrder);
  useEffect(() => {
    const tile = row.current?.querySelector<HTMLElement>('[aria-current]');
    if (row.current && tile) row.current.scrollLeft += tile.getBoundingClientRect().left + tile.offsetWidth / 2 - row.current.getBoundingClientRect().left - row.current.clientWidth / 2;
  }, [on, english]);
  const by = new Map(il.words.map((w) => [w.key, w]));
  const tile = (w: Word) => (
    <button key={w.key} type="button" className="b-tile" aria-current={w.key === on ? 'true' : undefined} onClick={() => pick(w.key)}>
      <Orig text={w.surface} />
      <i dir="ltr">{w.translit}</i>
      <span dir="ltr" className="b-clamp">
        {w.eng || '–'}
      </span>
    </button>
  );
  return (
    <div ref={row} className="b-tiles" dir={il.words[0]?.lang === 'G' || english ? 'ltr' : 'rtl'}>
      {english
        ? [
            ...il.steps.map((s) => {
              const w = s.word ? by.get(s.word) : undefined;
              return w ? (
                <button key={s.key} type="button" className="b-tile" aria-current={w.key === on ? 'true' : undefined} onClick={() => pick(w.key)}>
                  <span style={{ fontFamily: 'var(--b-serif)', fontSize: 16 }}>{s.text}</span>
                  <Orig text={w.surface} />
                  <i>{w.translit}</i>
                </button>
              ) : (
                <span key={s.key} className="b-tile b-soft" style={{ background: 'none', minWidth: 0, padding: '6px 4px', fontFamily: 'var(--b-serif)', fontSize: 16, fontStyle: 'italic' }}>
                  {s.text}
                </span>
              );
            }),
            ...il.silent.flatMap((k) => by.get(k) ?? []).map(tile),
          ]
        : il.words.map(tile)}
    </div>
  );
}

// ----------------------------------------------------------------- one word

/** One of this computer's own voices for the word. Null when it has none. */
function useVoice(lemma: string, strongs: string): (() => void) | null {
  const [voices, setVoices] = useState(() => window.speechSynthesis?.getVoices() ?? []);
  useEffect(() => {
    const hear = () => setVoices(speechSynthesis.getVoices());
    window.speechSynthesis?.addEventListener('voiceschanged', hear);
    return () => {
      window.speechSynthesis?.removeEventListener('voiceschanged', hear);
      window.speechSynthesis?.cancel();
    };
  }, []);
  return useMemo(() => {
    const { text, languages } = spoken(lemma, strongs);
    // only voices that are on the computer: the others send the word away to be read
    const voice = languages.flatMap((l) => voices.filter((v) => v.localService && v.lang.replace('_', '-') === l)).find(Boolean);
    if (!text || !voice) return null;
    return () => {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = 0.8;
      speechSynthesis.speak(u);
    };
  }, [voices, lemma, strongs]);
}

interface Opened {
  word: Word;
  /** whose English it is */
  by: string;
  /** to the same word in the other text */
  turn: (key: string) => void;
}
interface StudyProps {
  strongs: string;
  translation: TranslationId;
  /** where it was opened from; nothing when it was looked up */
  verse?: number;
  here?: Opened;
  /** the English it was looked up by, which its verses start out kept to */
  english?: string;
  /** goes right after its place in the verse */
  under?: ReactNode;
  visit: (strongs: string) => void;
}
function Study({ strongs, translation, verse, here: opened, english: by, under, visit }: StudyProps) {
  const here = opened?.word;
  const known = listed(strongs);
  // the Septuagint's verses have our numbers too, but its words are another text's
  const at = here && opened!.by !== 'LXX' ? { verse: here.verse_id, word: here.word_num } : undefined;
  const { now, trouble } = useDesk(async () => (known ? desk.word(translation, strongs, by, at) : null), [strongs, translation, by, at?.verse, at?.word]);
  const [meant, setMeant] = useState<Sense | null>(null);
  const list = useRef<HTMLHeadingElement>(null);
  const ask = useAsk();
  const study = now?.study;
  const lemma = study?.lemma || here?.lemma || here?.surface || '';
  const voice = useVoice(lemma, strongs);
  if (trouble) return <Trouble says={trouble} />;
  if (known && !now) return null;
  const number = now?.number ?? strongs;
  const english = here?.eng ? `, ${opened!.by === 'LXX' ? 'Septuagint' : opened!.by} “${here.eng}”` : '';
  const named = `${lemma}${number ? ` (${number})` : ''}`;
  return (
    <div>
      <p className="b-line" style={{ gap: 12, justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <Orig text={lemma} className="b-big" />
        {voice ? <IconBtn icon="say" says={`Hear ${study?.translit || lemma}`} onClick={voice} /> : null}
      </p>
      <p className="b-line" style={{ gap: 12 }}>
        <i>{study?.translit || here?.translit}</i>
        {study?.say ? <span className="b-soft">{study.say}</span> : null}
        {known && number ? <span className="b-ref b-soft">{number}</span> : null}
      </p>
      {study?.main || (!study && here) ? <h2 style={{ marginTop: 4 }}>{upper(study?.main || bare(here!.gloss))}</h2> : null}
      {opened ? <Here {...opened} means={now?.senses.filter((s) => now.here.includes(s.id)) ?? []} /> : null}
      {under}
      {known ? (
        <div className="b-line" style={{ marginTop: 14 }}>
          <Btn kind="gold" small icon="message" onClick={() => void ask({ fresh: true, prompt: verse ? `What does ${named} mean in ${passageName(verse)}, and how is it used elsewhere?` : `What does ${named} mean, and how is it used through the Bible?` })}>
            Ask about this word
          </Btn>
          <Btn small icon="pen" onClick={() => lay({ note: { ...(verse ? { start: verse, end: verse } : null), body: `${named}${here ? `: ${here.parsing}${english}` : study?.main ? `: ${study.main}` : ''}\n\n` } })}>
            Add to a note
          </Btn>
        </div>
      ) : null}
      {now?.senses.length ? (
        <Means
          all={now.senses}
          here={now.here}
          on={meant}
          pick={(s) => {
            setMeant(s);
            // by hand: scrollIntoView moves the whole window up too
            const page = list.current?.closest('.b-scroll');
            if (s && page) page.scrollBy({ top: list.current!.getBoundingClientRect().top - page.getBoundingClientRect().top - 12, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
          }}
        />
      ) : null}
      {study?.lexicon ? <Meanings lexicon={study.lexicon} brief={!now!.senses.length} visit={visit} /> : null}
      {study ? <Strongs study={study} visit={visit} /> : null}
      {now?.across.length ? (
        <>
          <h3 className="b-section">{strongs.startsWith('G') ? 'The Hebrew behind it' : 'In the Greek Old Testament'}</h3>
          <Family title={strongs.startsWith('G') ? 'Words the Septuagint uses it for' : 'Words the Septuagint puts it as'} kin={now.across} visit={visit} />
        </>
      ) : null}
      {now && now.all.total > 0 ? <Used strongs={strongs} translation={translation} lemma={lemma} verse={verse} found={now} meant={meant} setMeant={setMeant} list={list} /> : null}
      {study ? (
        <p className="b-note b-soft" style={{ marginTop: 26 }}>
          {now!.credits}
        </p>
      ) : null}
    </div>
  );
}

/** What the word is doing in the verse it was opened from. */
function Here({ word, by, turn, means }: Opened & { means: Sense[] }) {
  const literal = bare(word.gloss);
  const letters = (s: string) => s.toLowerCase().replace(/^to |[^a-z]/g, '');
  // "sound" for “sound” says nothing the English didn't
  const plain = means.length === 1 && !means[0]!.unsure && means[0]!.short.every((s) => letters(s) === letters(word.eng));
  return (
    <div className="b-card" style={{ marginTop: 14, display: 'grid', gap: 3 }}>
      <h3 className="b-note b-soft">In this verse</h3>
      <p className="b-line" style={{ alignItems: 'baseline' }}>
        <Orig text={word.surface} />
        <i className="b-soft">{word.translit}</i>
      </p>
      <p>{word.eng ? <span style={{ fontFamily: 'var(--b-serif)' }}>“{word.eng}”</span> : `The ${by === 'LXX' ? 'English' : by} has no word of its own for it here.`}</p>
      {literal && letters(literal) !== letters(word.eng) ? <p className="b-note b-soft">Word for word, “{literal}”</p> : null}
      {means.length && !plain ? (
        <p style={{ marginTop: 6 }}>
          Here it means{' '}
          {means.map((m, i) => (
            <Fragment key={m.id}>
              {i ? (i === means.length - 1 ? ', or ' : '; ') : ''}
              <b>{m.brief}</b>
            </Fragment>
          ))}
          {means.some((m) => m.unsure) ? ', though nobody is sure' : ''}
        </p>
      ) : null}
      {word.part ? <p style={{ marginTop: 6 }}>{word.part}</p> : null}
      {word.parsing ? <p style={{ marginTop: 6 }}>{word.parsing}</p> : null}
      {word.notes.map((n) => (
        <p key={n.name} className="b-note">
          {upper(n.name)}: <span className="b-soft">{n.means}</span>
        </p>
      ))}
      {word.twins.map((w) => (
        <button key={w.key} type="button" className="b-twin" onClick={() => turn(w.key)}>
          <span className="b-note b-soft">{w.lang === 'G' ? 'The Septuagint has' : 'It stands for the Hebrew'}</span>
          <span className="b-line" style={{ alignItems: 'baseline', gap: 10 }}>
            <Orig text={w.surface} />
            <span className="b-soft">{bare(w.gloss) || w.eng}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** Dictionary text: meanings stand out, verses open on the page, and other words open here. */
function Rich({ of, visit }: { of: LexPiece[]; visit: (strongs: string) => void }) {
  return of.map((p, i) =>
    p.t === 'verse' ? (
      <button key={i} type="button" className="b-link" onClick={() => openAt(p.v)}>
        {p.s}
      </button>
    ) : p.t === 'word' ? (
      <button key={i} type="button" className="b-link" onClick={() => visit(p.strongs)}>
        <Orig text={p.s} />
      </button>
    ) : p.t === 'bold' ? (
      <b key={i}>{p.s}</b>
    ) : (
      <Fragment key={i}>{p.s}</Fragment>
    ),
  );
}

/** how many of a word's meanings show before you ask for the rest */
const SENSES = 4;
/** Everything it can mean, the one it has in this verse first and then the most common. Choosing one keeps the verses below to it. */
function Means({ all, here, on, pick }: { all: Sense[]; here: number[]; on: Sense | null; pick: (s: Sense | null) => void }) {
  const [whole, setWhole] = useState(false);
  const lines = [...all.filter((s) => here.includes(s.id)), ...all.filter((s) => !here.includes(s.id))];
  const shown = whole || lines.length <= SENSES + 1 ? lines : lines.slice(0, Math.max(SENSES, here.length));
  const row = (s: Sense) => {
    const more = [s.short.length ? s.says : '', s.literally ? `word for word, “${s.literally}”` : '', s.unsure ? 'nobody is sure' : ''].filter(Boolean).map((x) => `${upper(x)}.`).join(' ');
    return (
      <>
        {here.includes(s.id) && all.length > 1 ? <span className="b-note b-sense">In this verse</span> : null}
        <span className="b-line" style={{ justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'nowrap', gap: 12 }}>
          <b>{upper(s.name)}</b>
          {all.length > 1 ? <span className="b-ref b-soft">{s.times.toLocaleString()}</span> : null}
        </span>
        {more ? <span className="b-note b-soft">{more}</span> : null}
      </>
    );
  };
  return (
    <>
      <h3 className="b-section">What it means</h3>
      {all.length > 1 ? (
        shown.map((s) => (
          <button key={s.id} type="button" className="b-means" aria-pressed={on?.id === s.id} title="Shows the verses where it means this" onClick={() => pick(on?.id === s.id ? null : s)}>
            {row(s)}
          </button>
        ))
      ) : (
        <div style={{ display: 'grid', gap: 2 }}>{row(all[0]!)}</div>
      )}
      {shown.length < lines.length ? (
        <button type="button" className="b-link" style={{ marginTop: 8 }} onClick={() => setWhole(true)}>
          Show all {lines.length}
        </button>
      ) : null}
    </>
  );
}

type Lexicon = NonNullable<NonNullable<WordFound['study']>['lexicon']>;
const FEW = 10;
const indent = (depth: number, by: number): CSSProperties => ({ paddingLeft: Math.min(depth, 3) * by });

/** The old lexicon: its outline, unless a list by verse has said what the word means already, and the entry itself, folded. */
function Meanings({ lexicon, brief, visit }: { lexicon: Lexicon; brief: boolean; visit: (strongs: string) => void }) {
  const [all, setAll] = useState(false);
  const { outline, entries } = lexicon;
  const shown = all || outline.length <= FEW + 1 ? outline : outline.slice(0, FEW);
  return (
    <>
      {brief && outline.length > 1 ? (
        <>
          <h3 className="b-section">What it means</h3>
          <Senses of={shown} by={22} />
          {shown.length < outline.length ? (
            <button type="button" className="b-link" style={{ marginTop: 8 }} onClick={() => setAll(true)}>
              Show all {outline.length}
            </button>
          ) : null}
        </>
      ) : null}
      <details className="b-fold">
        <summary>
          <span>
            <b>{lexicon.title}</b>
            <span className="b-note b-soft" style={{ display: 'block' }}>
              {lexicon.about}
            </span>
          </span>
          <Icon name="down" size={17} />
        </summary>
        <div>
          {entries.map((e, i) => (
            <Fragment key={i}>
              {entries.length > 1 && e.main ? <b style={{ marginTop: i ? 8 : 0 }}>{upper(e.main)}</b> : null}
              <Senses of={e.lines.map((l) => ({ depth: l.depth, label: l.label, says: <Rich of={l.text} visit={visit} /> }))} by={12} />
              {e.head.length ? (
                <div className="b-soft">
                  <p className="b-note">{e.lines.length ? 'Its forms, and words like it in other languages' : e.pos || 'The entry'}</p>
                  <Rich of={e.head} visit={visit} />
                </div>
              ) : null}
            </Fragment>
          ))}
        </div>
      </details>
    </>
  );
}
function Senses({ of, by }: { of: ReadonlyArray<{ depth: number; label: string; over?: string; says: ReactNode }>; by: number }) {
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {of.map((l, i) => (
        <div key={i} style={{ display: 'flex', gap: 9, alignItems: 'baseline', ...indent(l.depth, by) }}>
          {l.over ? (
            <span className="b-ref b-sense" style={{ minWidth: 0, width: by - 9, marginLeft: -by }}>
              {l.over}
            </span>
          ) : null}
          {l.label ? l.label.length > 3 && !/^\d/.test(l.label) ? <b>{l.label}</b> : <span className="b-ref b-sense">{l.label}</span> : null}
          <span style={{ flex: 1 }}>{l.says}</span>
        </div>
      ))}
    </div>
  );
}

type Dictionary = NonNullable<WordFound['study']>;
function Strongs({ study, visit }: { study: Dictionary; visit: (strongs: string) => void }) {
  if (!study.means.length && !study.origin.length && !study.built.length) return null;
  const first = (ps: LexPiece[]) => ps.map((p, i) => (i === 0 && p.t === 'text' ? { ...p, s: upper(p.s) } : p));
  return (
    <>
      <h3 className="b-section">Strong’s definition</h3>
      {study.means.length ? (
        <p>
          <Rich of={first(study.means)} visit={visit} />
        </p>
      ) : null}
      {study.origin.length ? (
        <p className="b-soft" style={{ marginTop: 5, fontSize: 14 }}>
          <Rich of={first(study.origin)} visit={visit} />
        </p>
      ) : null}
      <Family title="Comes from" kin={study.from} visit={visit} />
      <Family title="Words made from it" kin={study.built} visit={visit} />
    </>
  );
}
function Family({ title, kin, visit }: { title: string; kin: ReadonlyArray<Dictionary['built'][number] & { count?: number }>; visit: (strongs: string) => void }) {
  const [all, setAll] = useState(false);
  if (!kin.length) return null;
  const shown = all || kin.length <= 7 ? kin : kin.slice(0, 6);
  return (
    <>
      <p className="b-note b-soft" style={{ margin: '14px 0 6px' }}>
        {title}
      </p>
      <div className="b-line" style={{ alignItems: 'stretch' }}>
        {shown.map((k) => (
          <button key={k.strongs} type="button" className="b-card b-near" style={{ maxWidth: 190 }} onClick={() => visit(k.strongs)}>
            <Orig text={k.lemma} />
            <span className="b-note b-soft b-clamp">{k.means}</span>
            {k.count ? <span className="b-ref b-soft">{many(k.count, 'time')}</span> : null}
          </button>
        ))}
      </div>
      {shown.length < kin.length ? (
        <button type="button" className="b-link" style={{ marginTop: 8 }} onClick={() => setAll(true)}>
          Show all {kin.length}
        </button>
      ) : null}
    </>
  );
}

/** How the translation puts it, which books it's in, and the verses. Choosing a way or a book keeps the verses to it. */
function Used({ strongs, translation, lemma, verse, found: { all, put, way: by }, meant, setMeant, list }: { strongs: string; translation: TranslationId; lemma: string; verse: number | undefined; found: WordFound; meant: Sense | null; setMeant: (s: Sense | null) => void; list: Ref<HTMLHeadingElement> }) {
  const [way, setWay] = useState<Way | null>(by);
  const [kept, setKept] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => setWay(by), [translation, by?.word]);
  // one meaning is looked at through the whole Bible, however it's put
  useEffect(() => {
    if (!meant) return;
    setWay(null);
    setKept(null);
  }, [meant]);
  const values = useMemo(() => {
    const out = new Array<number>(66).fill(0);
    for (const b of all.byBook) out[b.book - 1] = b.n;
    return out;
  }, [all]);
  const top = useMemo(() => {
    const most = [...all.byBook].sort((a, b) => b.n - a.n).slice(0, 6);
    const far = kept && !most.some((b) => b.book === kept) ? all.byBook.find((b) => b.book === kept) : undefined;
    return far ? [far, ...most] : most;
  }, [all, kept]);
  const book = over ?? kept;
  const n = book ? values[book - 1]! : all.total;
  const most = Math.max(1, ...put.ways.map((w) => w.count));
  return (
    <>
      {put.ways.length ? (
        <>
          <h3 className="b-section" style={{ justifyContent: 'flex-start', gap: '0.35em' }}>
            {put.by === 'LXX' ? 'How Brenton’s English puts' : `How the ${put.by} puts`} <Orig text={lemma} />
          </h3>
          {put.ways.map((w) => (
            <button key={w.word} type="button" className="b-render" aria-pressed={way?.word === w.word} onClick={() => (setMeant(null), setWay(way?.word === w.word ? null : w))}>
              <i style={{ width: `${(100 * w.count) / most}%`, minWidth: 4 }} />
              <span>{w.word}</span>
              <span className="b-ref">{w.count.toLocaleString()}</span>
            </button>
          ))}
        </>
      ) : null}
      <h3 className="b-section">Where it’s used</h3>
      {all.septuagint ? (
        <p className="b-note b-soft" style={{ margin: '-4px 4px 10px' }}>
          {all.total > all.septuagint
            ? `${many(all.septuagint, 'time')} in the Septuagint, the Old Testament in Greek, and ${(all.total - all.septuagint).toLocaleString()} in the New Testament.`
            : 'Only in the Septuagint, the Old Testament in Greek.'}
        </p>
      ) : null}
      <div className="b-night b-threads" style={{ margin: 0, padding: 16, display: 'flex', alignItems: 'flex-end', gap: 16 }}>
        <Fan values={values} width={170} says={`Used ${many(all.total, 'time')} in ${many(all.byBook.length, 'book')}`} onBook={setOver} kept={kept} keep={(b) => setKept(kept === b ? null : b)} />
        <div>
          <p style={{ font: '500 30px/1.1 var(--b-head)' }}>{n.toLocaleString()}</p>
          <p className="b-note b-soft" style={{ minHeight: 38 }}>
            {n === 1 ? 'time' : 'times'} in {book ? byBookNum.get(book)!.name : many(all.byBook.length, 'book')}
          </p>
        </div>
      </div>
      <div className="b-line" style={{ gap: 6, marginTop: 12 }}>
        {top.map((b) => (
          <button key={b.book} type="button" className="b-chip" data-on={kept === b.book ? '' : undefined} aria-pressed={kept === b.book} onClick={() => setKept(kept === b.book ? null : b.book)}>
            {b.name} {b.n.toLocaleString()}
          </button>
        ))}
      </div>
      {/* a short list keeps the room of a long one, so the page doesn't slide out from under the pointer */}
      <div style={{ minHeight: '62vh' }}>
        <Places
          strongs={strongs}
          translation={translation}
          verse={verse}
          book={kept}
          way={way}
          meant={meant}
          title={list}
          clear={() => {
            setKept(null);
            setWay(null);
            setMeant(null);
          }}
        />
      </div>
    </>
  );
}

function Places({ strongs, translation, verse, book, way, meant, title: heading, clear }: { strongs: string; translation: TranslationId; verse: number | undefined; book: number | null; way: Way | null; meant: Sense | null; title: Ref<HTMLHeadingElement>; clear: () => void }) {
  const want = `${translation} ${book} ${way?.word} ${meant?.id}`;
  const [got, setGot] = useState<{ want: string; places: Place[]; next: number | null } | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const latest = useRef(want);
  latest.current = want;
  const load = (after?: number) =>
    desk.places(translation, strongs, { book, way, ...(meant ? { sense: meant.id } : null), ...(after === undefined ? null : { after }) }).then(
      (r) => {
        // a book chosen in the meantime has its own list
        if (latest.current !== want) return;
        setTrouble(null);
        setGot((had) => ({ want, places: after !== undefined && had?.want === want ? [...had.places, ...r.places] : r.places, next: r.next }));
      },
      (e) => latest.current === want && setTrouble(says(e)),
    );
  useEffect(() => void load(), [want, strongs]);
  const name = book ? byBookNum.get(book)!.name : '';
  const title = [meant && `where it means “${meant.short[0] ?? meant.says}”`, book && `in ${name}`, way && `as “${way.word}”`].filter(Boolean).join(', ');
  return (
    <>
      <h3 ref={heading} className="b-section" aria-live="polite">
        {title ? upper(title) : 'Every verse'}
        {title ? (
          <button type="button" className="b-link" style={{ fontSize: 13 }} onClick={clear}>
            Show all
          </button>
        ) : null}
      </h3>
      <Trouble says={trouble} />
      <div className="b-stack" style={{ opacity: got && got.want !== want ? 0.5 : 1 }}>
        {got?.places.map((p) => (
          <button key={p.verseId} type="button" className="b-card b-pass" onClick={() => (p.greek ? openWords({ verse: p.verseId, greek: true, strongs }) : openAt(p.verseId))}>
            <span className="b-ref">
              {passageName(p.verseId)}
              {p.greek ? <span className="b-soft"> · {p.ref ? `${p.ref} in the ` : ''}Septuagint</span> : null}
              {p.verseId === verse ? ' · here' : ''}
            </span>
            <span className="b-quote">
              <Marked text={p.text} spans={p.spans} as={(s) => <mark className="b-lit-word">{s}</mark>} />
            </span>
          </button>
        ))}
        {got?.want === want && !got.places.length ? <p className="b-soft">{way ? `The ${translation} doesn’t put it as “${way.word}”${book ? ` in ${name}` : ''}.` : `It isn’t in ${name || `the ${translation}`}.`}</p> : null}
      </div>
      {got?.want === want && got.next !== null ? (
        <Btn style={{ margin: '12px auto 0', display: 'flex' }} onClick={() => void load(got.next!)}>
          Show more
        </Btn>
      ) : null}
    </>
  );
}

// ------------------------------------------------------- from the English side

const EXAMPLES = ['fear', 'imagination', 'hesed', 'G26'];
/** Every Hebrew and Greek word an English one stands for. A Hebrew or Greek word can be typed too. */
function Lexicon() {
  const at = useRoom((s) => s.lexicon);
  const reading = useRoom((s) => s.translation);
  const t = at?.t ?? reading;
  const q = at?.q ?? '';
  const word = q.trim();
  const [found, setFound] = useState<(LookUp & { of: string }) | null>(null);
  const [trail, setTrail] = useState<string[]>([]);
  const open = at?.word;
  useEffect(() => setTrail([]), [open?.strongs]);
  useEffect(() => {
    if (word.length < 2 || /\s/.test(word)) return setFound(null);
    let live = true;
    const wait = setTimeout(() => void desk.lookUp(t, word).then((r) => live && setFound({ of: `${t} ${word}`, ...r }), () => live && setFound(null)), 80);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [t, word]);
  const look = (p: Partial<NonNullable<typeof at>>) => useRoom.setState({ lexicon: { q, ...(at?.t ? { t: at.t } : null), ...p } });

  if (open) {
    const visiting = trail.at(-1);
    return (
      <>
        <Btn small icon="return" style={{ marginBottom: 6 }} onClick={() => (visiting ? setTrail(trail.slice(0, -1)) : look({}))}>
          {visiting ? 'Back' : `“${word}”`}
        </Btn>
        <Study key={visiting ?? open.strongs} strongs={visiting ?? open.strongs} translation={t} {...(!visiting && open.english ? { english: open.english } : null)} visit={(s) => setTrail([...trail, s])} />
      </>
    );
  }
  const some = !!found && TRANSLATIONS.some((x) => found.counts[x] > 0);
  const behind = found?.behind ?? [];
  const most = Math.max(1, ...behind.map((b) => b.count));
  const pick = (strongs: string) => look({ word: { strongs, english: word } });
  return (
    <>
      <input className="b-field" style={{ fontSize: 17 }} aria-label="Look up the Hebrew and Greek behind an English word" placeholder="Look up an English word" spellCheck={false} value={q} onChange={(e) => look({ q: e.target.value })} />
      {some ? (
        <div className="b-line" style={{ gap: 6, marginTop: 12 }}>
          {TRANSLATIONS.map((x) => (
            <button key={x} type="button" className="b-chip" data-on={x === t ? '' : undefined} aria-pressed={x === t} aria-label={`${x}, ${many(found.counts[x], 'word')}`} onClick={() => look({ t: x })}>
              {x} {found.counts[x]}
            </button>
          ))}
        </div>
      ) : null}
      {found?.written.length ? (
        <>
          <h3 className="b-section">{found.written.length === 1 ? 'The word itself' : 'Words written that way'}</h3>
          <div className="b-stack">
            {found.written.map((k) => (
              <Line key={k.strongs} k={k} act={() => look({ word: { strongs: k.strongs } })} />
            ))}
          </div>
        </>
      ) : null}
      {found && behind.length ? (
        <>
          <p className="b-soft" style={{ margin: '14px 4px 0' }} aria-live="polite">
            The {t} puts {behind.length === 1 ? 'one word' : `${behind.length} different words`} as “{word.toLowerCase()}” or a form of it.
          </p>
          <Behind key={`H ${found.of}`} title="Hebrew" of={behind.filter((b) => b.strongs.startsWith('H'))} most={most} open={pick} />
          <Behind key={`G ${found.of}`} title="Greek" of={behind.filter((b) => b.strongs.startsWith('G'))} most={most} open={pick} />
          <p className="b-note b-soft" style={{ marginTop: 22 }}>
            Counted from every verse, by which Hebrew or Greek word the translators had in front of them.
          </p>
        </>
      ) : some ? (
        <p style={{ margin: '14px 4px 0' }}>
          The {t} doesn’t use “{word}”. The others do.
        </p>
      ) : null}
      {found && !some && !found.written.length ? (
        <Empty title={`Nothing for “${word}”`}>Try a plainer form of it, or another word for the same thing.</Empty>
      ) : /\s/.test(word) ? (
        <Empty title="One word at a time">Each word of a phrase has its own Hebrew or Greek behind it.</Empty>
      ) : word.length < 2 ? (
        <>
          <p className="b-soft" style={{ margin: '14px 4px 12px' }}>
            Type a word to see every Hebrew and Greek word it stands for. You can also write the word itself, in its own letters or ours, or its Strong’s number.
          </p>
          <div className="b-line" style={{ gap: 6 }}>
            {EXAMPLES.map((e) => (
              <button key={e} type="button" className="b-chip" onClick={() => look({ q: e })}>
                {e}
              </button>
            ))}
          </div>
          <h3 className="b-section">Or start from the page</h3>
          <p className="b-soft" style={{ margin: '0 4px' }}>
            Double-{CLICK.toLowerCase()} a word on the page to see what stands behind it, or pick a verse to see all of its words.
          </p>
        </>
      ) : null}
    </>
  );
}

function Behind({ title, of, most, open }: { title: string; of: LookUp['behind']; most: number; open: (strongs: string) => void }) {
  const [all, setAll] = useState(false);
  if (!of.length) return null;
  const shown = all || of.length <= 9 ? of : of.slice(0, 8);
  return (
    <>
      <h3 className="b-section">
        {title} · {of.length}
      </h3>
      <div className="b-stack">
        {shown.map((b) => (
          <Line key={b.strongs} k={b} said={b.said.map((s) => `${s.word} ${s.count.toLocaleString()}`).join(', ')} count={b.count} share={b.count / most} act={() => open(b.strongs)} />
        ))}
      </div>
      {shown.length < of.length ? (
        <button type="button" className="b-link" style={{ marginTop: 8 }} onClick={() => setAll(true)}>
          Show all {of.length}
        </button>
      ) : null}
    </>
  );
}
/** One word: how it's written and what it means, then each form of the English it's put as. The bar is how often. */
function Line({ k, said, count, share, act }: { k: LookUp['written'][number]; said?: string; count?: number; share?: number; act: () => void }) {
  return (
    <button type="button" className="b-card b-behind" onClick={act}>
      <span className="b-line" style={{ alignItems: 'baseline', gap: 10, flexWrap: 'nowrap' }}>
        <Orig text={k.lemma} />
        <i className="b-soft">{k.translit}</i>
        {count ? (
          <span className="b-ref" style={{ marginLeft: 'auto' }}>
            {count.toLocaleString()}
          </span>
        ) : null}
      </span>
      <span>{k.means}</span>
      {said ? <span className="b-note b-soft">{said}</span> : null}
      {share ? <span className="b-share" style={{ width: `${Math.max(1.5, 100 * share)}%` }} /> : null}
    </button>
  );
}
