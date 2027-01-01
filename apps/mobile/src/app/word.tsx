/**
 * Word study. The verse in Greek or Hebrew runs along the top, with the English of the translation
 * you're reading under each word, and the word you held is open beneath it. Opened from a verse
 * instead of a word, it shows the whole verse to pick from. It can be read in English order too, and
 * an Old Testament verse in the Greek of the Septuagint.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View, type ScrollViewInstance, type ViewInstance } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { BackButton, Button, Chip, CloseButton, LinkText, useBottomPad } from '@/components/ui';
import { heldWord } from '@/components/reader/selection';
import { NavButtons } from '@/components/NavButtons';
import { Txt } from '@/components/Txt';
import { Echoes } from '@/components/word/Echoes';
import { Study, type Twin } from '@/components/word/Study';
import { WhoCard } from '@/components/word/Who';
import { VerseLine, WholeVerse } from '@/components/word/VerseWords';
import { numericStrongs } from '@/data/originals';
import { downloadPack, PACKS, packStates, TRANSLATIONS, type TranslationId } from '@/data/packs';
import { echoes, greekVerse, inOldTestament, twinsOf, type Echo, type GreekVerse } from '@/data/septuagint';
import { updateSettings, useSettings } from '@/data/settings';
import { whoAt, whoCredit, whoFor, type Said, type Who } from '@/data/who';
import { interlinear, verseRoles, wordAt, type Interlinear, type Roles, type Span, type VerseWord } from '@/data/words';
import { haptic } from '@/lib/haptics';
import { passageName } from '@/lib/names';
import { stopSaying } from '@/lib/sayWord';
import { useStore } from '@/lib/store';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { cap } from '@/theme/tokens';

/** `e` is the English a word was looked up by, and `x` is "lxx" to open the verse in the Septuagint. */
type Params = { v?: string; t?: string; off?: string; wv?: string; wn?: string; s?: string; e?: string; x?: string };
/** What's open: a word of the verse, the dictionary alone, English with nothing behind it, or the verse itself. */
type Open =
  | { kind: 'word'; key: string }
  | { kind: 'number'; strongs: string; phrase?: string }
  | { kind: 'added'; phrase: string }
  | { kind: 'unsure' }
  | { kind: 'verse' };
/** What the sheet is showing: a verse, or a word by itself. Each one opened from another goes on top of it. */
type Stop =
  | { at: 'verse'; v: number; greek: boolean; from: Params; open: Open | null; whole: boolean }
  | { at: 'word'; strongs: string; english?: string };

const start = (p: Params): Stop =>
  !p.v && p.s ? { at: 'word', strongs: p.s, english: p.e } : { at: 'verse', v: Number(p.v), greek: p.x === 'lxx', from: p, open: null, whole: false };

function locate(il: Interlinear, p: Params): { open: Open; spans?: Span[] } {
  const word = p.wn !== undefined ? il.words.find((w) => w.key === `${p.wv}:${p.wn}`) : p.s ? il.words.find((w) => numericStrongs(w.strongs) === numericStrongs(p.s!)) : undefined;
  if (word) return { open: { kind: 'word', key: word.key }, spans: word.spans };
  if (p.s) return { open: { kind: 'number', strongs: p.s }, spans: [] };
  if (p.off === undefined) return { open: { kind: 'verse' }, spans: [] };
  const hit = wordAt(il, Number(p.off));
  if (!hit) return { open: { kind: 'unsure' } }; // the word you held stays lit
  if ('word' in hit) return { open: { kind: 'word', key: hit.word.key }, spans: hit.word.spans };
  const span = 'strongs' in hit ? hit.span : hit.supplied;
  const phrase = il.text.slice(span.start, span.end);
  return { open: 'strongs' in hit ? { kind: 'number', strongs: hit.strongs, phrase } : { kind: 'added', phrase }, spans: [span] };
}

/** Lights the word on the page behind: its English, which can be in more than one place, and its block when the page shows those. */
const light = (verseId: number, spans?: Span[], key?: string) => heldWord.set((h) => (h && h.verseId === verseId ? { ...h, spans, block: key } : h));

export default function WordSheet() {
  return (
    <Field field="night">
      <NavButtons sheet />
      <Word />
    </Field>
  );
}

const NO_ROLES: Roles = new Map();

function Word() {
  const paddingBottom = useBottomPad(48);
  const { c } = useTheme();
  const { v, t: wanted, off, wv, wn, s, e, x } = useLocalSearchParams<Params>();
  const reading = useSettings((st) => st.translation);
  const packs = useStore(packStates);
  const ready = packs.originals.status === 'installed' && packs.words.status === 'installed';
  const t: TranslationId = TRANSLATIONS.find((id) => id === wanted && packs[id].status === 'installed') ?? reading;
  const scroller = useRef<ScrollViewInstance>(null);
  const page = useRef<ViewInstance>(null);
  const still = useReducedMotion();

  const [stops, setStops] = useState<Stop[]>(() => [start({ v, off, wv, wn, s, e, x })]);
  // a word touched on the page while the sheet is open starts it over
  const asked = [v, off, wv, wn, s, e, x].join(' ');
  const [had, setHad] = useState(asked);
  if (had !== asked) {
    setHad(asked);
    setStops([start({ v, off, wv, wn, s, e, x })]);
  }
  useEffect(() => scroller.current?.scrollTo({ y: 0, animated: false }), [asked]);
  // the page lets the word go when the sheet closes
  useEffect(
    () => () => {
      heldWord.set(null);
      stopSaying();
    },
    [],
  );

  const toTop = () => scroller.current?.scrollTo({ y: 0, animated: false });
  const jump = (to: ViewInstance) => page.current && to.measureLayout(page.current, (_, y) => scroller.current?.scrollTo({ y, animated: !still }));
  const top = stops.at(-1)!;
  const verse = stops.findLast((x) => x.at === 'verse');
  const real = !verse || byBookNum.has(Math.floor(verse.v / 1e6)); // a link from outside the app can say anything
  const go = (stop: Stop) => {
    setStops((all) => [...all, stop]);
    toTop();
  };
  const visit = (strongs: string) => go({ at: 'word', strongs });
  const openVerse = (id: number, greek: boolean, strongs?: string) => go({ at: 'verse', v: id, greek, from: strongs ? { s: strongs } : {}, open: null, whole: false });
  const change = (patch: Partial<Extract<Stop, { at: 'verse' }>>, up = true) => {
    setStops((all) => all.map((x, i) => (i === all.length - 1 && x.at === 'verse' ? { ...x, ...patch } : x)));
    if (up) toTop();
  };

  return (
    <>
      {/* A sheet's bar over its page, which iOS only sizes right when they're the screen's own two views:
          so no view around them, and the bar never folded away. */}
      <View collapsable={false} style={[styles.top, { backgroundColor: c.raised }]}>
        {stops.length > 1 ? (
          <BackButton
            onPress={() => {
              setStops((all) => all.slice(0, -1));
              toTop();
            }}
          />
        ) : null}
        <Txt v="ref" soft heading numberOfLines={1} maxFontSizeMultiplier={cap.chrome} style={{ flex: 1 }}>
          {!real ? '' : verse ? `${passageName(verse.v)} · ${verse.greek && top === verse ? 'Septuagint' : t}` : 'Word study'}
        </Txt>
        <CloseButton />
      </View>
      <ScrollView ref={scroller} contentInsetAdjustmentBehavior="never" style={{ flex: 1, backgroundColor: c.raised }} contentContainerStyle={{ paddingBottom }}>
        <View ref={page} collapsable={false}>
          {!ready ? (
            <Missing v={real ? verse?.v : undefined} t={t} at={off} />
          ) : !real ? (
            <Broken />
          ) : top.at === 'word' ? (
            <View style={styles.pad}>
              <Study key={top.strongs} strongs={top.strongs} translation={t} verseId={verse?.v} english={top.english} onVisit={visit} onVerse={openVerse} onJump={jump} />
            </View>
          ) : (
            <Verse key={`${stops.length} ${top.v}`} stop={top} t={t} base={stops.length === 1} onChange={change} onVisit={visit} onVerse={openVerse} onJump={jump} />
          )}
        </View>
      </ScrollView>
    </>
  );
}

/** Who the word means, or null until that's known. Nearly every word is nobody, and those aren't waited for. */
function useWho(key: string, said: Said | null): readonly Who[] | null {
  const [got, setGot] = useState<{ key: string; who: Who[] } | null>(null);
  const name = !!said && (/\p{Lu}/u.test(said.eng) || /^Np[mf]|-P$/.test(said.form));
  useEffect(() => {
    if (!name) return;
    let live = true;
    void whoFor(said).then((who) => live && setGot({ key, who }));
    return () => {
      live = false;
    };
    // `said` is made anew each time, and the key says which it is
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, name]);
  return !name ? NOBODY : got?.key === key ? got.who : null;
}
const NOBODY: readonly Who[] = [];

interface Loaded {
  il: Interlinear;
  roles: Roles;
  /** the same verse in the Septuagint; null for the New Testament, and where the Greek doesn't have it */
  greek: GreekVerse | null;
  echoes: Echo[];
}
interface VerseProps {
  stop: Extract<Stop, { at: 'verse' }>;
  t: TranslationId;
  /** the one the page behind is on */
  base: boolean;
  onChange: (patch: Partial<Extract<Stop, { at: 'verse' }>>, up?: boolean) => void;
  onVisit: (strongs: string) => void;
  onVerse: (v: number, greek: boolean, strongs?: string) => void;
  onJump: (to: ViewInstance) => void;
}

function Verse({ stop, t, base, onChange, onVisit, onVerse, onJump }: VerseProps) {
  const { c } = useTheme();
  const order = useSettings((x) => x.wordOrder);
  const septuagint = useStore(packStates, (x) => x.lxx.status === 'installed') && inOldTestament(stop.v);
  const [got, setGot] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const { v, greek, open, whole, from } = stop;

  useEffect(() => {
    let live = true;
    Promise.all([interlinear(t, v), verseRoles(v), septuagint ? greekVerse(v) : null, echoes(v, t).catch(() => [])])
      .then(([il, roles, lxx, shared]) => live && setGot({ il, roles, greek: lxx, echoes: shared }))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [t, v, septuagint]);

  const il = greek ? got?.greek?.il : got?.il;
  // where to open it is known once the words are here
  useEffect(() => {
    if (!got || open) return;
    const found = il ? locate(il, from) : { open: { kind: 'verse' as const }, spans: [] };
    onChange({ open: found.open }, false);
    if (base && !greek) light(v, found.spans, found.open.kind === 'word' ? found.open.key : undefined);
  }, [got, il, open, from, v, base, greek, onChange]);

  const held = open?.kind === 'word' ? il?.words.find((w) => w.key === open.key) : undefined;
  const phrase = open?.kind === 'number' || open?.kind === 'added' ? open.phrase : undefined;
  // the title of a psalm is its verse 0, and shown with its verse 1
  const said: Said | null = !il || !open ? null : held ? { verses: [held.verse_id, v], strongs: held.strongs, form: held.morph, eng: held.eng, text: il.text, spans: held.spans } : phrase ? { verses: [v], strongs: open.kind === 'number' ? open.strongs : '', form: '', eng: phrase, text: phrase, spans: [{ start: 0, end: phrase.length }] } : null;
  const who = useWho([v, t, greek, held?.key ?? phrase].join(' '), said);

  if (failed) return <Broken />;
  if (!got || !open) return <ActivityIndicator style={{ marginTop: 30 }} color={c.gold} />;

  const hebrew = got.il.words[0]?.lang !== 'G';
  const word = held;
  const pick = (w: VerseWord) => {
    onChange({ open: { kind: 'word', key: w.key }, whole: false });
    if (base && !greek) light(v, w.spans, w.key);
  };
  const number = (strongs: string, phrase: string) => onChange({ open: { kind: 'number', strongs, phrase }, whole: false });
  const twins = (key: string) => twinsOf(key, got.il, got.greek);
  const turn = (to: boolean, key?: string) => {
    haptic.pick();
    const same = key ?? (word ? twins(word.key)[0]?.key : undefined);
    onChange({ greek: to, open: same ? { kind: 'word', key: same } : { kind: 'verse' }, whole: false }, !!key);
  };
  const all = whole || open.kind === 'verse';
  const twin: Twin | null = word && twins(word.key).length ? { words: twins(word.key), greek: !greek, onOpen: (key) => turn(!greek, key) } : null;
  const shared = word ? got.echoes.filter((e) => e.mine.has(word.key)) : [];
  const lead = got.echoes[0];

  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {open.kind === 'verse' ? null : <Chip label="Whole verse" on={whole} onPress={() => (haptic.pick(), onChange({ whole: !whole }))} />}
        <Chip label="English order" a11y="Read it in English order" on={order === 'english'} onPress={() => (haptic.pick(), updateSettings({ wordOrder: order === 'english' ? 'original' : 'english' }))} />
        {septuagint ? <Chip label="Septuagint" a11y="The Septuagint, the Old Testament in Greek" on={greek} onPress={() => turn(!greek)} /> : null}
      </ScrollView>
      {!il ? (
        <View style={styles.pad}>
          <Txt v="h3" heading style={{ marginTop: 10 }}>
            Not in the Septuagint
          </Txt>
          <Txt soft style={{ marginTop: 6 }}>
            Its Greek was made from Hebrew scrolls that were a little different from the ones our Bibles go by, and this verse wasn’t in them.
          </Txt>
        </View>
      ) : all ? (
        <View style={styles.pad}>
          {greek ? (
            <Txt v="small" soft style={{ marginBottom: 12 }}>
              {`The Old Testament in Greek, made before Jesus was born. It’s the one the New Testament quotes most.${got.greek?.ref ? ` There, this is ${numberedAs(v, got.greek.ref)}.` : ''}`}
            </Txt>
          ) : null}
          {il.words.length ? (
            <WholeVerse il={il} on={word?.key ?? null} order={order} onWord={pick} onNumber={number} />
          ) : (
            <Txt>{`This verse isn’t in the Greek text used here, so there’s nothing to line up with the ${t}.`}</Txt>
          )}
          <Echoes list={hebrew && !greek ? [] : got.echoes} from={v} onOpen={(e) => onVerse(e.verseId, inOldTestament(e.verseId))} />
          {hebrew && !greek && lead ? (
            <LinkText onPress={() => turn(true)} style={{ marginTop: 20 }}>
              {`Its Greek is echoed in ${passageName(lead.verseId)}${got.echoes.length > 1 ? ` and ${got.echoes.length - 1} more` : ''}`}
            </LinkText>
          ) : null}
        </View>
      ) : (
        <>
          <VerseLine il={il} on={word?.key ?? null} order={order} onWord={pick} onNumber={number} />
          <View style={styles.pad}>
            <WhoCard who={who ?? []} verse={v} />
            {!who ? (
              <ActivityIndicator style={{ marginTop: 40 }} color={c.gold} />
            ) : word ? (
              <Study
                key={word.key}
                strongs={word.strongs}
                translation={t}
                verseId={v}
                here={{ word, il, roles: greek ? NO_ROLES : got.roles }}
                twin={twin}
                phrase={word.eng}
                onVisit={onVisit}
                onVerse={onVerse}
                onJump={onJump}
                credit={whoCredit(who)}
                under={
                  shared.length ? (
                    <Echoes list={shared} from={v} onOpen={(e) => onVerse(e.verseId, inOldTestament(e.verseId))} />
                  ) : lead && (!hebrew || greek) ? (
                    <LinkText onPress={() => onChange({ whole: true })} style={{ marginTop: 14 }}>
                      {`This verse shares words with ${passageName(lead.verseId)}`}
                    </LinkText>
                  ) : null
                }
              />
            ) : open.kind === 'number' ? (
              <>
                <Txt soft style={{ marginTop: 14 }}>
                  {open.phrase ? `“${open.phrase}” comes from a word that isn’t in the ${hebrew ? 'Hebrew' : 'Greek'} above. The ${t} was made from a slightly different text, and this is the word it had.` : null}
                </Txt>
                <Study key={open.strongs} strongs={open.strongs} translation={t} verseId={v} phrase={open.phrase} onVisit={onVisit} onVerse={onVerse} onJump={onJump} credit={whoCredit(who)} />
              </>
            ) : (
              <Nothing open={open} t={t} greek={!hebrew} />
            )}
          </View>
        </>
      )}
    </>
  );
}

/** "Psalm 39:7", from Psalm 40:6 and "39:7". */
const numberedAs = (v: number, ref: string) => passageName(v).replace(/\d+(?::\d+)?$/, ref);

const Broken = () => <Txt style={styles.pad}>This verse couldn’t be opened. Close the app and open it again, and it should be here.</Txt>;

/** English that no one word stands behind. */
function Nothing({ open, t, greek }: { open: Open; t: TranslationId; greek: boolean }) {
  const original = greek ? 'Greek' : 'Hebrew';
  return (
    <View style={{ marginTop: 20, gap: 6 }}>
      <Txt v="h2" heading>
        {open.kind === 'added' ? `“${open.phrase}” was added` : 'No one word is behind that'}
      </Txt>
      <Txt>
        {open.kind === 'added'
          ? `The ${t}’s translators put it in so the sentence reads well in English. It isn’t in the ${original}.`
          : `The ${t} puts this part another way, or added it so the sentence reads well. Rather than guess, here’s the ${original}.`}
      </Txt>
      <Txt soft>Tap any word above to study it.</Txt>
    </View>
  );
}

/** The Greek and Hebrew is a download. The dictionaries come with the app, and so does who somebody was. */
function Missing({ v, t, at }: { v?: number; t: TranslationId; at?: string }) {
  const { c } = useTheme();
  const pack = useStore(packStates, (x) => x.originals);
  const [who, setWho] = useState<Who[]>([]);
  useEffect(() => {
    let live = true;
    if (v && at !== undefined) void whoAt(t, v, Number(at)).then((all) => live && setWho(all), () => undefined);
    return () => {
      live = false;
    };
  }, [v, t, at]);
  if (pack.status === 'installed') return <Txt style={styles.pad}>The dictionaries didn’t install. Close the app and open it again to finish.</Txt>;
  return (
    <View style={styles.pad}>
      {v ? <WhoCard who={who} verse={v} /> : null}
      <Txt v="h3" heading style={who.length ? { marginTop: 24 } : null}>
        Greek & Hebrew isn’t downloaded yet
      </Txt>
      <Txt soft style={{ marginTop: 6 }}>
        One download (about {PACKS.originals.sizeMB.toFixed(0)} MB) lets you hold any word for the Greek or Hebrew behind it, and works offline from then on.
      </Txt>
      {pack.status === 'downloading' ? (
        <Txt v="ref" color={c.gold} style={{ marginTop: 18 }} accessibilityLiveRegion="polite">
          Downloading… {Math.round(pack.progress * 100)}%
        </Txt>
      ) : (
        <Button icon="download" title={pack.status === 'error' ? 'Retry download' : 'Download Greek & Hebrew'} onPress={() => downloadPack('originals')} style={{ marginTop: 18 }} />
      )}
      {who.length ? (
        <Txt v="note" soft style={{ marginTop: 26 }}>
          {whoCredit(who)}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // iOS draws its own bar at the top of the sheet, which this stays clear of
  top: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 24, paddingRight: 14, paddingTop: Platform.OS === 'ios' ? 18 : 14, paddingBottom: 6 },
  chips: { gap: 8, paddingHorizontal: 24, paddingTop: 4, paddingBottom: 12 },
  pad: { paddingHorizontal: 24, width: '100%', maxWidth: 640, alignSelf: 'center' },
});
