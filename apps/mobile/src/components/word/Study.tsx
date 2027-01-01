/**
 * One Greek or Hebrew word: how it sounds, what it does in this verse, what it means, the word it
 * is in the other language, and everywhere it's used, by book and by how the translation puts it.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ViewInstance } from 'react-native';
import { router } from 'expo-router';
import { credit as meaningsCredit, inShort, type Sense, type Spot } from '@bible-cli/senses';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { numericStrongs } from '@/data/originals';
import type { TranslationId } from '@/data/packs';
import { findWord, numbered, placesAnywhere, SEPTUAGINT_CREDIT, type Counterpart, type WordFound } from '@/data/septuagint';
import { credits, formNotes, outline, partInSentence, type Interlinear, type Kin, type LexiconEntry, type Place, type Roles, type VerseWord, type Way, type WordStudy } from '@/data/words';
import { hang } from '@/lib/greek';
import { haptic } from '@/lib/haptics';
import { passageName } from '@/lib/names';
import { useSay } from '@/lib/sayWord';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, radius, TOUCH } from '@/theme/tokens';
import { FanPicker } from '../brand';
import { Icon } from '../Icon';
import { openAt } from '../reader/travel';
import { Txt } from '../Txt';
import { Button, Chip, LinkText, Press } from '../ui';
import { lit } from './Echoes';
import { Rich } from './Rich';

const times = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'time' : 'times'}`;
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** The dictionary's number for it can be a prefix or an ending, which has no entry. */
const listed = (strongs: string) => !!strongs && !/^H9\d{3}/.test(strongs);

/** The same place in the other text: what the Septuagint has for a Hebrew word, or the Hebrew a Greek one is for. */
export interface Twin {
  words: VerseWord[];
  /** they're the Septuagint's */
  greek: boolean;
  onOpen: (key: string) => void;
}

interface Props {
  strongs: string;
  translation: TranslationId;
  /** the verse it was opened from */
  verseId?: number;
  /** the word in that verse; nothing when it was reached from another word */
  here?: { word: VerseWord; il: Interlinear; roles: Roles };
  twin?: Twin | null;
  /** the English it was opened from, for sending */
  phrase?: string;
  /** the English it was looked up by, which its verses start out kept to */
  english?: string;
  /** opens a related word */
  onVisit: (strongs: string) => void;
  /** opens a verse in the Septuagint, at a word */
  onVerse: (v: number, greek: boolean, strongs?: string) => void;
  /** goes right after the word's place in the verse */
  under?: React.ReactNode;
  /** where what's over it comes from, said with where the rest does */
  credit?: string;
  /** brings a part of the page to the top */
  onJump?: (to: ViewInstance) => void;
}

export function Study({ strongs, translation, verseId, here, twin, phrase, english, onVisit, onVerse, under, credit, onJump }: Props) {
  const { c } = useTheme();
  const [found, setFound] = useState<WordFound | null>(null);
  const [failed, setFailed] = useState(false);
  const [meant, setMeant] = useState<Sense | null>(null);
  const list = useRef<ViewInstance>(null);
  const known = listed(strongs);
  useEffect(() => {
    if (!known) return;
    let live = true;
    findWord(strongs, translation, english)
      .then((f) => live && setFound(f))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [strongs, translation, english, known]);

  if (failed) return <Txt style={styles.section}>This word couldn’t be opened. Close the app and open it again, and it should be here.</Txt>;
  if (known && !found) return <ActivityIndicator style={{ marginTop: 40 }} color={c.gold} />;
  const study = found?.study;
  const number = numbered(strongs) ? numericStrongs(strongs) : '';
  const lemma = study?.lemma || here?.word.lemma || here?.word.surface || '';
  // the Septuagint's verses have our numbers too, but its words are another text's
  const means = here && here.il.translation !== 'LXX' ? (found?.meanings?.at(here.word.verse_id, here.word.word_num) ?? []) : [];
  return (
    <View>
      <Head lemma={lemma} translit={study?.translit || here?.word.translit || ''} say={study?.say ?? ''} number={known ? number : ''} main={study?.main || (study ? '' : (here?.word.gloss ?? ''))} strongs={strongs} />
      {here ? <Here {...here} twin={twin} means={means} /> : null}
      {under}
      {known ? (
        <View style={styles.actions}>
          {number ? (
            <Button
              small
              variant="secondary"
              icon="questions"
              title="Ask AI"
              label="Ask an AI about this word"
              onPress={() => router.push({ pathname: '/send', params: { ...(verseId ? { v: String(verseId) } : {}), t: translation, word: `${lemma}|${number}|${phrase ?? ''}` } })}
            />
          ) : null}
          <Button
            small
            variant="secondary"
            icon="note"
            title="Add to note"
            onPress={() => {
              const says = [here?.word.parsing, phrase && `${here?.il.translation === 'LXX' ? 'Septuagint' : translation} “${phrase}”`].filter(Boolean).join(', ');
              router.push({ pathname: '/note', params: { ...(verseId ? { s: String(verseId), e: String(verseId) } : {}), body: `${lemma}${number ? ` (${number})` : ''}${says ? `: ${says}` : study?.main ? `: ${study.main}` : ''}\n\n` } });
            }}
          />
        </View>
      ) : null}
      {found?.meanings ? (
        <Senses
          all={found.meanings.senses}
          here={means}
          on={meant}
          onPick={(s) => {
            setMeant(s);
            if (s && list.current) onJump?.(list.current);
          }}
        />
      ) : null}
      {study?.lexicon ? <Meanings lexicon={study.lexicon} brief={!found?.meanings} from={verseId} onVisit={onVisit} /> : null}
      {study ? <Strongs study={study} from={verseId} onVisit={onVisit} /> : null}
      {found?.across.length ? <Across strongs={strongs} kin={found.across} onVisit={onVisit} /> : null}
      {found && found.all.total > 0 ? <Used strongs={strongs} lemma={lemma} translation={translation} from={verseId} found={found} meant={meant} onMeant={setMeant} list={list} onVerse={onVerse} /> : null}
      {study ? (
        <Txt v="note" soft style={{ marginTop: 30 }}>
          {[found?.meanings ? meaningsCredit(strongs) : '', credits(strongs), found?.all.septuagint || found?.across.length ? SEPTUAGINT_CREDIT : '', credit].filter(Boolean).join(' ')}
        </Txt>
      ) : null}
    </View>
  );
}

const face = (greek: boolean) => (greek ? fonts.greek : fonts.hebrew);

function Head({ lemma, translit, say, number, main, strongs }: { lemma: string; translit: string; say: string; number: string; main: string; strongs: string }) {
  const { c } = useTheme();
  const greek = strongs.startsWith('G');
  const { word, room } = hang(lemma, 46);
  const voice = useSay(lemma, strongs);
  return (
    <View style={{ marginTop: 18 }}>
      <View style={styles.head}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={[room, { flexShrink: 1, fontFamily: face(greek), fontSize: 46, lineHeight: greek ? 60 : 74, color: c.gold }]}>
          {word}
        </Text>
        {voice.say ? (
          <Press
            accessibilityLabel={voice.on ? 'Stop' : `Hear ${translit || lemma}`}
            accessibilityHint="Said by one of your phone’s own voices"
            onPress={() => {
              haptic.pick();
              voice.say?.();
            }}
            dip={0.92}
            style={[styles.say, { backgroundColor: voice.on ? c.gold : c.fill }]}
          >
            <Icon name="say" size={24} color={voice.on ? c.onGold : c.gold} />
          </Press>
        ) : null}
      </View>
      <View style={styles.meta}>
        {translit ? <Txt style={{ fontFamily: fonts.scriptureItalic }}>{translit}</Txt> : null}
        {say ? (
          <Txt soft accessibilityLabel={`Pronounced ${say}`}>
            {say}
          </Txt>
        ) : null}
        {number ? (
          <Txt v="ref" soft accessibilityLabel={`Strong’s number ${number}`}>
            {number}
          </Txt>
        ) : null}
      </View>
      {main ? (
        <Txt v="h2" style={{ marginTop: 8 }}>
          {upper(main)}
        </Txt>
      ) : null}
    </View>
  );
}

/** What the word is doing in the verse it was opened from. */
function Here({ word, il, roles, twin, means }: { word: VerseWord; il: Interlinear; roles: Roles; twin?: Twin | null; means: readonly Sense[] }) {
  const { c } = useTheme();
  const part = partInSentence(il, roles, word.key);
  const notes = formNotes(word).filter((n) => n.means);
  const greek = word.lang === 'G';
  const { word: surface, room } = hang(word.surface, 24);
  const literal = word.gloss.replace(/<[^>]*>/g, '').trim();
  const letters = (s: string) => s.toLowerCase().replace(/^to |[^a-z]/g, '');
  const same = (a: string, b: string) => letters(a) === letters(b);
  // "sound" for “sound” says nothing the English didn't
  const plain = means.length === 1 && !means[0]!.unsure && means[0]!.short.every((s) => same(s, word.eng));
  return (
    <View style={[styles.card, { backgroundColor: c.card }]}>
      <Txt v="note" soft heading>
        In this verse
      </Txt>
      <View style={styles.meta}>
        <Text style={[room, { fontFamily: face(greek), fontSize: 24, lineHeight: greek ? 34 : 42, color: c.text }]}>{surface}</Text>
        <Txt soft style={{ fontFamily: fonts.bodyItalic }}>
          {word.translit}
        </Txt>
      </View>
      <Txt>{word.eng ? <Text style={{ fontFamily: fonts.scripture }}>“{word.eng}”</Text> : il.translation === 'LXX' ? 'The English has no word of its own for it here.' : `The ${il.translation} has no word of its own for it here.`}</Txt>
      {literal && !same(literal, word.eng) ? (
        <Txt v="small" soft>
          Word for word, “{literal}”
        </Txt>
      ) : null}
      {means.length && !plain ? (
        <Txt style={{ marginTop: 8 }}>
          Here it means{' '}
          {means.map((m, i) => (
            <Text key={m.id}>
              {i ? (i === means.length - 1 ? ', or ' : '; ') : ''}
              <Text style={{ fontFamily: fonts.bodyBold }}>{inShort(m)}</Text>
            </Text>
          ))}
          {means.some((m) => m.unsure) ? ', though nobody is sure' : ''}
        </Txt>
      ) : null}
      {part ? <Txt style={{ marginTop: 8 }}>{part}</Txt> : null}
      {word.parsing ? (
        <Txt v="small" style={{ marginTop: 8 }}>
          {word.parsing}
        </Txt>
      ) : null}
      {notes.map((n) => (
        <Txt key={n.name} v="small" soft>
          <Text style={{ color: c.text }}>{upper(n.name)}</Text>: {n.means}
        </Txt>
      ))}
      {twin?.words.map((w) => {
        const { word: other, room: space } = hang(w.surface, 21);
        return (
          <Pressable
            key={w.key}
            accessibilityRole="button"
            accessibilityLabel={`${twin.greek ? 'The Septuagint has' : 'It stands for the Hebrew'} ${w.translit}, ${w.eng || w.gloss}`}
            accessibilityHint={twin.greek ? 'Opens the word in the Septuagint' : 'Opens the Hebrew word'}
            onPress={() => twin.onOpen(w.key)}
            style={[styles.twin, { borderTopColor: c.line }]}
          >
            <View style={{ flex: 1 }}>
              <Txt v="note" soft>
                {twin.greek ? 'The Septuagint has' : 'It stands for the Hebrew'}
              </Txt>
              <View style={styles.meta}>
                <Text style={[space, { fontFamily: face(twin.greek), fontSize: twin.greek ? 21 : 24, lineHeight: twin.greek ? 32 : 40, color: c.gold }]}>{other}</Text>
                <Txt soft style={{ flexShrink: 1 }}>
                  {w.gloss.replace(/<[^>]*>/g, '').trim() || w.eng}
                </Txt>
              </View>
            </View>
            <Icon name="right" size={20} color={c.text2} />
          </Pressable>
        );
      })}
    </View>
  );
}

const FEW = 8;
/** how far in each level of meanings starts */
const STEP = 22;

/** Everything it can mean, the one it has in this verse first and then the most common. Choosing one keeps the verses below to it. */
function Senses({ all, here, on, onPick }: { all: readonly Sense[]; here: readonly Sense[]; on: Sense | null; onPick: (s: Sense | null) => void }) {
  const { c } = useTheme();
  const [whole, setWhole] = useState(false);
  const several = all.length > 1;
  const lines = [...here, ...all.filter((s) => !here.includes(s))];
  const shown = whole || lines.length <= SENSES + 1 ? lines : lines.slice(0, Math.max(SENSES, here.length));
  return (
    <>
      <Txt v="h3" heading style={styles.label}>
        What it means
      </Txt>
      <View style={{ gap: 4 }}>
        {shown.map((s) => {
          const more = [s.short.length ? s.says : '', s.literally ? `word for word, “${s.literally}”` : '', s.unsure ? 'nobody is sure' : ''].filter(Boolean).map((x) => `${upper(x)}.`).join(' ');
          const body = (
            <>
              {here.includes(s) && several ? (
                <Txt v="note" color={c.gold}>
                  In this verse
                </Txt>
              ) : null}
              <View style={styles.meant}>
                <Txt style={{ flex: 1, fontFamily: fonts.bodyBold }}>{upper(inShort(s, 5))}</Txt>
                {several ? (
                  <Txt v="ref" soft>
                    {s.times.toLocaleString()}
                  </Txt>
                ) : null}
              </View>
              {more ? (
                <Txt v="small" soft>
                  {more}
                </Txt>
              ) : null}
            </>
          );
          return several ? (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              accessibilityLabel={`${here.includes(s) ? 'In this verse: ' : ''}${inShort(s, 5)}. ${more} ${upper(times(s.times))}`}
              accessibilityHint="Shows the verses where it means this"
              accessibilityState={{ selected: on?.id === s.id }}
              onPress={() => {
                haptic.pick();
                onPick(on?.id === s.id ? null : s);
              }}
              style={[styles.meaning, on?.id === s.id ? { backgroundColor: c.card } : null]}
            >
              {body}
            </Pressable>
          ) : (
            <View key={s.id} style={styles.meaning}>
              {body}
            </View>
          );
        })}
      </View>
      {shown.length < lines.length ? <LinkText onPress={() => setWhole(true)} style={{ marginTop: 10 }}>{`Show all ${lines.length}`}</LinkText> : null}
    </>
  );
}
/** how many of a word's meanings show before you ask for the rest */
const SENSES = 4;

/** The old lexicon: its outline, unless a list by verse has said what the word means already, and the entry itself, folded. */
function Meanings({ lexicon, brief, from, onVisit }: { lexicon: NonNullable<WordStudy['lexicon']>; brief: boolean; from?: number; onVisit: (strongs: string) => void }) {
  const { c } = useTheme();
  const lines = useMemo(() => outline(lexicon.entries), [lexicon]);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(false);
  // one more line than fits isn't worth a button
  const shown = all || lines.length <= FEW + 1 ? lines : lines.slice(0, FEW);
  return (
    <>
      {brief && lines.length > 1 ? (
        <>
          <Txt v="h3" heading style={styles.label}>
            What it means
          </Txt>
          <View style={{ gap: 7 }}>
            {shown.map((l, i) => (
              <View key={i} style={[styles.sense, { paddingLeft: Math.min(l.depth, 3) * STEP }]}>
                {l.over ? (
                  <Txt v="ref" color={c.gold} style={{ width: STEP - styles.sense.gap, marginLeft: -STEP }}>
                    {l.over}
                  </Txt>
                ) : null}
                {l.label.length > 3 && !/^\d/.test(l.label) ? (
                  <Txt style={{ flex: 1 }}>
                    <Text style={{ fontFamily: fonts.bodyBold }}>{l.label}</Text>
                    <Text style={{ color: c.text2 }}> {l.says}</Text>
                  </Txt>
                ) : (
                  <>
                    {l.label ? (
                      <Txt v="ref" color={c.gold} style={styles.number}>
                        {l.label}
                      </Txt>
                    ) : null}
                    <Txt style={{ flex: 1 }}>{l.says}</Txt>
                  </>
                )}
              </View>
            ))}
          </View>
          {shown.length < lines.length ? <LinkText onPress={() => setAll(true)} style={{ marginTop: 10 }}>{`Show all ${lines.length}`}</LinkText> : null}
        </>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${lexicon.title}, the full entry`}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          haptic.pick();
          setOpen(!open);
        }}
        style={[styles.fold, { backgroundColor: c.card }, open ? { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 } : null]}
      >
        <View style={{ flex: 1 }}>
          <Txt v="name">{lexicon.title}</Txt>
          <Txt v="note" soft>
            {lexicon.about}
          </Txt>
        </View>
        <View style={open ? { transform: [{ rotate: '180deg' }] } : null}>
          <Icon name="down" size={22} color={c.text2} />
        </View>
      </Pressable>
      {open ? (
        <View style={[styles.entry, { backgroundColor: c.card }]}>
          {lexicon.entries.map((e, i) => (
            <Entry key={i} e={e} several={lexicon.entries.length > 1} from={from} onVisit={onVisit} />
          ))}
        </View>
      ) : null}
    </>
  );
}

function Entry({ e, several, from, onVisit }: { e: LexiconEntry; several: boolean; from?: number; onVisit: (strongs: string) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 9 }}>
      {several && e.main ? <Txt v="name">{upper(e.main)}</Txt> : null}
      {e.lines.map((l, i) => (
        <View key={i} style={[styles.sense, { paddingLeft: Math.min(l.depth, 3) * 14 }]}>
          {l.label ? (
            <Txt v="ref" color={c.gold} style={l.label.length > 3 ? null : styles.number}>
              {l.label}
            </Txt>
          ) : null}
          {l.text ? <Rich v="small" text={l.text} from={from} onVisit={onVisit} style={{ flex: 1 }} /> : null}
        </View>
      ))}
      {e.head ? (
        <View>
          <Txt v="note" soft>
            {e.lines.length ? 'Its forms, and words like it in other languages' : (e.pos || 'The entry')}
          </Txt>
          <Rich v="small" soft text={e.head} from={from} onVisit={onVisit} />
        </View>
      ) : null}
    </View>
  );
}

function Strongs({ study, from, onVisit }: { study: WordStudy; from?: number; onVisit: (strongs: string) => void }) {
  if (!study.means.length && !study.origin.length && !study.built.length) return null;
  return (
    <>
      <Txt v="h3" heading style={styles.label}>
        Strong’s definition
      </Txt>
      {study.means.length ? <Rich text={first(study.means)} from={from} onVisit={onVisit} /> : null}
      {study.origin.length ? <Rich v="small" soft text={first(study.origin)} from={from} onVisit={onVisit} style={{ marginTop: 6 }} /> : null}
      <Family title="Comes from" kin={study.from} onVisit={onVisit} />
      <Family title="Words made from it" kin={study.built} onVisit={onVisit} />
    </>
  );
}
/** A definition, starting with a capital. */
const first = (ps: WordStudy['means']) => ps.map((p, i) => (i === 0 && p.t === 'text' ? { ...p, s: upper(p.s) } : p));

function Family({ title, kin, onVisit }: { title: string; kin: Array<Kin & { count?: number }>; onVisit: (strongs: string) => void }) {
  const { c } = useTheme();
  const [all, setAll] = useState(false);
  if (!kin.length) return null;
  const shown = all || kin.length <= 7 ? kin : kin.slice(0, 6);
  return (
    <>
      <Txt v="note" soft style={{ marginTop: 16, marginBottom: 7 }}>
        {title}
      </Txt>
      <View style={styles.family}>
        {shown.map((k) => {
          const greek = k.strongs.startsWith('G');
          const { word, room } = hang(k.lemma, 20);
          return (
            <Press key={k.strongs} accessibilityLabel={`${k.translit}, ${k.means}${k.count ? `, ${times(k.count)}` : ''}`} accessibilityHint="Opens this word" onPress={() => onVisit(k.strongs)} style={[styles.kin, { backgroundColor: c.card }]}>
              <Text style={[room, { fontFamily: face(greek), fontSize: 20, lineHeight: greek ? 28 : 34, color: c.gold }]}>{word}</Text>
              <Txt v="note" numberOfLines={2}>
                {k.means}
              </Txt>
              {k.count ? (
                <Txt v="refSmall" soft>
                  {times(k.count)}
                </Txt>
              ) : null}
            </Press>
          );
        })}
      </View>
      {shown.length < kin.length ? <LinkText onPress={() => setAll(true)} style={{ marginTop: 10 }}>{`Show all ${kin.length}`}</LinkText> : null}
    </>
  );
}

/** The word on the other side of the Septuagint: the Greek a Hebrew one became, or the Hebrew a Greek one was used for. */
function Across({ strongs, kin, onVisit }: { strongs: string; kin: Counterpart[]; onVisit: (strongs: string) => void }) {
  const greek = strongs.startsWith('G');
  return (
    <>
      <Txt v="h3" heading style={[styles.label, { marginBottom: 0 }]}>
        {greek ? 'The Hebrew behind it' : 'In the Greek Old Testament'}
      </Txt>
      <Family title={greek ? 'Words the Septuagint uses it for' : 'Words the Septuagint puts it as'} kin={kin} onVisit={onVisit} />
    </>
  );
}

/** How the translation puts it, which books it's in, and the verses. Choosing a way or a book keeps the verses to it. */
function Used({ strongs, lemma, translation, from, found, meant, onMeant, list, onVerse }: { strongs: string; lemma: string; translation: TranslationId; from?: number; found: WordFound; meant: Sense | null; onMeant: (s: Sense | null) => void; list: React.Ref<ViewInstance>; onVerse: Props['onVerse'] }) {
  const { all: dist, put } = found;
  const { c } = useTheme();
  const { width, height } = useWindowDimensions();
  const [way, setWay] = useState<Way | null>(found.way);
  const [book, setBook] = useState<number | null>(null);
  const values = useMemo(() => {
    const out = new Array<number>(66).fill(0);
    for (const b of dist.byBook) out[b.book - 1] = b.n;
    return out;
  }, [dist]);
  const top = useMemo(() => {
    const most = [...dist.byBook].sort((a, b) => b.n - a.n).slice(0, 8);
    const far = book && !most.some((b) => b.book === book) ? dist.byBook.find((b) => b.book === book) : undefined;
    return far ? [far, ...most] : most;
  }, [dist, book]);
  const choose = useCallback((b: number | null) => setBook(b), []);
  // one meaning is looked at through the whole Bible, however it's put
  const [had, setHad] = useState(meant);
  if (had !== meant) {
    setHad(meant);
    if (meant) {
      setWay(null);
      setBook(null);
    }
  }
  const only = useMemo(() => (meant ? (found.meanings?.spots(meant.id) ?? null) : null), [meant, found]);
  const name = book ? (byBookNum.get(book)?.name ?? '') : '';
  const n = book ? (values[book - 1] ?? 0) : dist.total;
  const most = Math.max(1, ...put.ways.map((w) => w.count));
  const inNew = dist.total - dist.septuagint;
  const books = dist.byBook.length;
  const greek = strongs.startsWith('G');
  return (
    <>
      {put.ways.length ? (
        <>
          <Txt v="h3" heading style={styles.label}>
            {put.by === 'LXX' ? 'How Brenton’s English puts ' : `How the ${put.by} puts `}
            <Text style={{ fontFamily: face(greek) }}>{lemma}</Text>
          </Txt>
          {put.ways.map((w) => {
            const on = way?.word === w.word;
            return (
              <Pressable
                key={w.word}
                accessibilityRole="button"
                accessibilityLabel={`${w.word}, ${times(w.count)}`}
                accessibilityHint="Shows the verses that put it this way"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  haptic.pick();
                  onMeant(null);
                  setWay(on ? null : w);
                }}
                style={styles.barRow}
              >
                <View style={[styles.bar, { width: `${(100 * w.count) / most}%`, backgroundColor: on ? c.gold : c.fill }]} />
                {/* on gold when the bar is long enough to be under it */}
                <Txt style={styles.way} color={on && w.count / most > 0.35 ? c.onGold : c.text} numberOfLines={1}>
                  {w.word}
                </Txt>
                <Txt v="ref" soft={!on} color={on && w.count / most > 0.9 ? c.onGold : undefined} style={{ marginRight: 12 }}>
                  {w.count.toLocaleString()}
                </Txt>
              </Pressable>
            );
          })}
        </>
      ) : null}

      <Txt v="h3" heading style={styles.label}>
        Where it’s used
      </Txt>
      {dist.septuagint ? (
        <Txt v="small" soft style={{ marginTop: -4, marginBottom: 12 }}>
          {inNew ? `${upper(times(dist.septuagint))} in the Septuagint, the Old Testament in Greek, and ${inNew.toLocaleString()} in the New Testament.` : 'Only in the Septuagint, the Old Testament in Greek.'}
        </Txt>
      ) : null}
      <View style={styles.where}>
        <FanPicker
          values={values}
          width={Math.min(260, (width - 48) * 0.56)}
          book={book}
          onBook={choose}
          dim="rgba(243,236,221,0.13)"
          label={`Used ${times(dist.total)} in ${books} ${books === 1 ? 'book' : 'books'}. Most in ${top.slice(0, 3).map((b) => `${b.name}, ${b.n}`).join('; ')}.`}
          said={book ? `${name}, ${times(n)}` : 'Every book'}
        />
        <View style={{ flex: 1, minWidth: 110 }}>
          <Txt v="display" numberOfLines={1} adjustsFontSizeToFit accessibilityElementsHidden importantForAccessibility="no">
            {n.toLocaleString()}
          </Txt>
          <Txt v="small" soft accessibilityElementsHidden importantForAccessibility="no">
            {book ? `${n === 1 ? 'time' : 'times'} in ${name}` : `${n === 1 ? 'time' : 'times'} in ${books} ${books === 1 ? 'book' : 'books'}`}
          </Txt>
          {/* the same height either way, so the fan doesn't move under your thumb */}
          <View style={{ minHeight: 34, justifyContent: 'center' }}>
            {book ? (
              <LinkText onPress={() => setBook(null)}>Every book</LinkText>
            ) : (
              <Txt v="note" soft accessibilityElementsHidden importantForAccessibility="no">
                Slide to a book
              </Txt>
            )}
          </View>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.booksRow} contentContainerStyle={styles.books}>
        {top.map((b) => (
          <Chip
            key={b.book}
            label={b.name}
            count={b.n}
            a11y={`${b.name}, ${times(b.n)}`}
            on={book === b.book}
            onPress={() => {
              haptic.pick();
              setBook(book === b.book ? null : b.book);
            }}
          />
        ))}
      </ScrollView>
      {/* a short list keeps the room of a long one, so the page doesn't slide out from under your thumb */}
      <View ref={list} collapsable={false} style={{ minHeight: height * 0.66 }}>
        <Places strongs={strongs} translation={translation} from={from} book={book} name={name} way={way} meant={meant} only={only} onVerse={onVerse} onClear={() => (setBook(null), setWay(null), onMeant(null))} />
      </View>
    </>
  );
}

const PAGE = 20;

function Places({ strongs, translation, from, book, name, way, meant, only, onVerse, onClear }: { strongs: string; translation: TranslationId; from?: number; book: number | null; name: string; way: Way | null; meant: Sense | null; only: Spot[] | null; onVerse: Props['onVerse']; onClear: () => void }) {
  const { c } = useTheme();
  const want = `${strongs} ${translation} ${book} ${way?.word} ${meant?.id}`;
  const [got, setGot] = useState<{ want: string; places: Place[]; next: number | null } | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    let live = true;
    placesAnywhere(strongs, translation, { book, way, only, limit: PAGE })
      .then((r) => live && setGot({ want, ...r }))
      .catch(() => live && setGot({ want, places: [], next: null }));
    return () => {
      live = false;
    };
  }, [strongs, translation, book, way, only, want]);
  const next = got?.want === want ? got.next : null;
  const load = () => {
    if (next === null || more) return;
    setMore(true);
    placesAnywhere(strongs, translation, { book, way, only, limit: PAGE, after: next })
      // a book chosen in the meantime has its own list
      .then((r) => setGot((g) => (g?.want === want ? { want, places: [...g.places, ...r.places], next: r.next } : g)))
      .catch(() => undefined)
      .finally(() => setMore(false));
  };
  const title = [meant && `where it means “${inShort(meant, 1)}”`, book && `in ${name}`, way && `as “${way.word}”`].filter(Boolean).join(', ');
  return (
    <>
      <View style={styles.placesTop}>
        <Txt v="h3" heading accessibilityLiveRegion="polite" style={{ flex: 1 }}>
          {title ? upper(title) : 'Every verse'}
        </Txt>
        {title ? <LinkText onPress={onClear}>Show all</LinkText> : null}
      </View>
      {/* the last list stays until the next one is ready, so the page doesn't jump */}
      <View style={{ opacity: got && got.want !== want ? 0.45 : 1 }}>
        {got?.places.map((p) => (
          <Press key={p.verseId} dip={1} accessibilityLabel={`${passageName(p.verseId)}. ${p.text}`} onPress={() => (p.greek ? onVerse(p.verseId, true, strongs) : openAt(p.verseId, { from }))} style={[styles.place, { borderBottomColor: c.line }]}>
            <Txt v="ref" color={c.gold}>
              {passageName(p.verseId)}
              {p.greek ? <Text style={{ color: c.text2 }}>{`  ${p.ref ? `${p.ref} in the ` : ''}Septuagint`}</Text> : null}
              {p.verseId === from ? ' · here' : ''}
            </Txt>
            <Txt style={{ fontFamily: fonts.scripture, marginTop: 5, lineHeight: 26 }}>{lit(p.text, p.spans, c.gold)}</Txt>
          </Press>
        ))}
        {got?.want === want && !got.places.length ? (
          <Txt soft style={{ marginTop: 4 }}>
            {meant ? `It doesn’t mean “${inShort(meant, 1)}”${book ? ` in ${name}` : ''}.` : way ? `The ${translation} doesn’t put it as “${way.word}”${book ? ` in ${name}` : ''}.` : `It isn’t in ${name || `the ${translation}`}.`}
          </Txt>
        ) : null}
      </View>
      {next !== null ? <Button variant="outline" title={more ? 'Loading…' : 'Show more'} disabled={more} onPress={load} style={{ marginTop: 18 }} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 24 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 },
  say: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  meta: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 12, rowGap: 2 },
  twin: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH, marginTop: 12, paddingTop: 11, borderTopWidth: StyleSheet.hairlineWidth * 2 },
  card: { borderRadius: radius.l, paddingVertical: 15, paddingHorizontal: 18, marginTop: 18, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  label: { marginTop: 30, marginBottom: 10 },
  sense: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  number: { minWidth: 26 },
  meant: { flexDirection: 'row', alignItems: 'baseline', gap: 14 },
  // pressed, it's a card as wide as the others, and its words stay in line with the page's
  meaning: { gap: 2, minHeight: TOUCH, paddingVertical: 9, paddingHorizontal: 14, marginHorizontal: -14, borderRadius: radius.m },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH, borderRadius: radius.l, paddingVertical: 14, paddingHorizontal: 18, marginTop: 16 },
  entry: { borderBottomLeftRadius: radius.l, borderBottomRightRadius: radius.l, paddingHorizontal: 18, paddingBottom: 18, gap: 22 },
  family: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  kin: { borderRadius: radius.m, minHeight: TOUCH, paddingVertical: 8, paddingHorizontal: 14, maxWidth: 220 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH, marginBottom: 4 },
  way: { flex: 1, marginLeft: 12 },
  bar: { position: 'absolute', left: 0, minWidth: 4, top: 0, bottom: 0, borderRadius: radius.s },
  where: { flexDirection: 'row', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16 },
  booksRow: { marginHorizontal: -24, marginTop: 14 },
  books: { gap: 7, paddingHorizontal: 24, paddingVertical: 4 },
  placesTop: { flexDirection: 'row', alignItems: 'baseline', gap: 12, marginTop: 22, marginBottom: 2 },
  place: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth * 2 },
});
