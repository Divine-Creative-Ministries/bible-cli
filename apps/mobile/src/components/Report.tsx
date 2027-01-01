/**
 * A study report, drawn the way the rest of the app is. The same parts are
 * drawn for a chat in packages/report-view; the words of the Bible come from
 * this phone.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import Svg, { Line } from 'react-native-svg';
import { booksIn, markParts, NEWER_PART, type Anchor, type Certainty, type Place, type ReportBlock, type ReportItem, type WordFacts } from '@bible-cli/api-schema';
import { byBookNum, splitVerseId } from '@divine-creative-ministries/bible-core';
import { compare, type VerseRow } from '@/data/bible';
import { packStates, TRANSLATIONS, type TranslationId } from '@/data/packs';
import { createQuestion, questionsAsked } from '@/data/questions';
import { useSettings } from '@/data/settings';
import { hang } from '@/lib/greek';
import { haptic } from '@/lib/haptics';
import { passageName } from '@/lib/names';
import { useRevision, useStore } from '@/lib/store';
import { threadTo } from '@/lib/threads';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { fonts, measure, radius, TOUCH, type } from '@/theme/tokens';
import { AnswerText } from './AnswerText';
import { FanChart } from './brand';
import { rowMarks, rowSays, Say, useMarks, type Marks } from './marking';
import { withScripts } from './Passage';
import { openAt } from './reader/travel';
import { Threads } from './Threads';
import { Txt } from './Txt';
import { UpdateToSee } from './Update';
import { Card, LinkText, Press } from './ui';

const nameOf = (at: Anchor) => passageName(at.start, at.end);
const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : more}`;
const read = (at: Anchor, from?: number) => openAt(at.start, { end: at.end, from });
/** Room for two columns: a tablet, with text that isn't large. */
function useRoomy() {
  const { width, fontScale } = useWindowDimensions();
  return width >= 600 && fontScale < 1.35;
}

// ------------------------------------------------------------------- the cover

/** What it's called, what it found, and the books it's about, lit. */
export function ReportCover({ title, summary, anchors, children }: { title: string; summary: string | null; anchors: Anchor[]; children?: React.ReactNode }) {
  const { c } = useTheme();
  const roomy = useRoomy();
  const books = useMemo(() => booksIn(anchors), [anchors]);
  const refs = anchors.slice(0, 4).map(nameOf);
  const names = books.flatMap((n, i) => (n ? [byBookNum.get(i + 1)?.name] : []));
  return (
    <View style={{ backgroundColor: c.bg }}>
      {/* pulled down, the cover goes on past the top of the screen */}
      <View style={[styles.above, { backgroundColor: c.bg }]} />
      <View style={[styles.cover, roomy ? { paddingRight: 260, minHeight: 170 } : null]}>
        <Txt v="ref" soft>
          {refs.join(' · ')}
          {anchors.length > refs.length ? ` · ${anchors.length - refs.length} more` : ''}
        </Txt>
        <Txt v="title" heading style={{ marginTop: 9 }}>
          {withScripts(title)}
        </Txt>
        {summary ? <Say style={{ marginTop: 10, lineHeight: 25 }}>{summary}</Say> : null}
        {children}
        <View style={roomy ? styles.fanBeside : styles.fanBelow}>
          <FanChart values={books} max={1} width={208} label={`About ${names.join(', ')}`} />
        </View>
      </View>
    </View>
  );
}

// ------------------------------------------------------------------- the parts

const SURE: Record<Certainty, { name: string; means: string; dash?: string }> = {
  observed: { name: 'Observed', means: 'it’s in the text' },
  pattern: { name: 'Pattern', means: 'it was counted', dash: '10 6' },
  inference: { name: 'Inference', means: 'it’s a reading of the text', dash: '0.1 7' },
};

/** How sure it is, as the line beside it: whole, broken, dotted. The words say so too. */
function Sure({ label, heading, children }: { label: Certainty; heading?: string; children: React.ReactNode }) {
  const { c } = useTheme();
  const { name, means, dash } = SURE[label];
  return (
    <View style={{ paddingLeft: 19 }}>
      <Svg pointerEvents="none" style={styles.side}>
        <Line x1={2} x2={2} y1={3} y2="99%" stroke={c.text} strokeWidth={3} strokeLinecap="round" strokeDasharray={dash} />
      </Svg>
      <Heading>{heading}</Heading>
      <Txt v="small" soft style={{ marginTop: heading ? -5 : 0, marginBottom: 8 }}>
        <Text style={[type.ref, { color: c.text }]}>{name}</Text>  {means}
      </Txt>
      {children}
    </View>
  );
}

const Heading = ({ children }: { children?: string }) =>
  children ? (
    <Txt v="h2" heading style={{ marginBottom: 10 }}>
      {withScripts(children)}
    </Txt>
  ) : null;

const Note = ({ children }: { children?: string }) =>
  children ? (
    <View style={styles.note}>
      <AnswerText md={children} />
    </View>
  ) : null;

function Verses({ rows, mark }: { rows: VerseRow[]; mark?: string[] }) {
  const { c } = useTheme();
  const chapter = Math.floor((rows[0]?.verse_id ?? 0) / 1000);
  return (
    <Text style={[type.quote, { color: c.text }]}>
      {rows.map((r) => (
        <Text key={r.verse_id}>
          {rows.length > 1 && r.verse ? (
            <Text style={{ fontFamily: fonts.plot, color: c.verseNum, fontSize: 11.5 }}>
              {Math.floor(r.verse_id / 1000) === chapter ? r.verse : `${splitVerseId(r.verse_id).chapter}:${r.verse}`}{' '}
            </Text>
          ) : null}
          {markParts(r.text, mark).map((part, i) =>
            i % 2 ? (
              <Text key={i} style={c.link === c.gold ? { color: c.gold } : { backgroundColor: c.highlight.amber }}>
                {part}
              </Text>
            ) : (
              part
            ),
          )}{' '}
        </Text>
      ))}
    </Text>
  );
}

/** A passage in the versions asked for. One that isn't on this phone gives way to the version you read. */
function Versions({ at, wanted, mark }: { at: Place; wanted: string[]; mark?: string[] }) {
  const states = useStore(packStates);
  const reading = useSettings((s) => s.translation);
  const here = TRANSLATIONS.filter((t) => wanted.includes(t) && states[t].status === 'installed');
  const shown: TranslationId[] = here.length ? here : [reading];
  const missing = wanted.length > 1 ? wanted.filter((t) => !(here as string[]).includes(t)) : [];
  const key = shown.join();
  const [rows, setRows] = useState<Array<{ translation: TranslationId; verses: VerseRow[] }>>([]);
  useEffect(() => {
    let live = true;
    void compare(at.start, at.end, key.split(',') as TranslationId[]).then((r) => live && setRows(r));
    return () => {
      live = false;
    };
  }, [at.start, at.end, key]);
  const ref = nameOf(at);
  return (
    <>
      <Card onPress={() => read(at)} label={`${ref}. ${rows.map((r) => `${rows.length > 1 ? `${r.translation}: ` : ''}${r.verses.map((v) => v.text).join(' ')}`).join(' ')}`} hint="Opens it in the reader" style={styles.card}>
        <View style={styles.between}>
          <Txt v="ref">{ref}</Txt>
          {wanted.length === 1 ? (
            <Txt v="refSmall" soft>
              {shown[0]}
            </Txt>
          ) : null}
        </View>
        <View style={{ gap: 13, marginTop: 7 }}>
          {rows.map((r) => (
            <View key={r.translation}>
              {wanted.length > 1 ? (
                <Txt v="refSmall" soft style={{ marginBottom: 3 }}>
                  {r.translation}
                </Txt>
              ) : null}
              <Verses rows={r.verses} mark={mark} />
            </View>
          ))}
        </View>
      </Card>
      {missing.length ? (
        <LinkText onPress={() => router.push('/versions')} style={styles.under}>
          {`Download the ${missing.join(' and ')} to compare`}
        </LinkText>
      ) : null}
    </>
  );
}

function WordPanel({ word, at }: { word: WordFacts; at?: Place }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const roomy = useRoomy();
  const [on, setOn] = useState<number | null>(null);
  const greek = word.strongs.startsWith('G');
  const books = word.books.filter(Boolean).length;
  const top = word.books.map((v, i) => ({ v, name: byBookNum.get(i + 1)?.name })).sort((a, b) => b.v - a.v).slice(0, 3).filter((b) => b.v);
  const all = `${many(word.total, 'time')} in ${many(books, 'book')}`;
  const lemma = hang(word.lemma, 54);
  return (
    <View style={[styles.panel, { backgroundColor: c.bg }, roomy ? styles.across : null]}>
      <View style={[{ paddingHorizontal: 24 }, roomy ? { flex: 1 } : { alignSelf: 'stretch', marginBottom: 20 }]}>
        <Text style={[greek ? lemma.room : null, { fontFamily: greek ? fonts.greek : fonts.hebrew, fontSize: 54, lineHeight: greek ? 68 : 84, color: c.gold }]} maxFontSizeMultiplier={1.3}>
          {greek ? lemma.word : word.lemma}
        </Text>
        <View style={styles.said}>
          {word.translit ? <Text style={{ fontFamily: fonts.scriptureItalic, fontSize: 18, lineHeight: 25, color: c.text }}>{word.translit}</Text> : null}
          <Txt v="ref" soft>
            {word.strongs}
          </Txt>
        </View>
        {word.gloss ? <Txt style={{ marginTop: 4 }}>{withScripts(word.gloss)}</Txt> : null}
        {at ? <LinkText onPress={() => router.push({ pathname: '/word', params: { v: String(at.start), s: word.strongs } })}>{`Study it in ${passageName(at.start)}`}</LinkText> : null}
      </View>
      <View style={{ alignItems: 'center' }}>
        <FanChart
          values={word.books}
          width={roomy ? 300 : Math.min(340, width - 72)}
          on={on}
          onBook={setOn}
          onEnd={() => setOn(null)}
          label={`${word.lemma} is used ${all}. Most in ${top.map((b) => `${b.name}, ${b.v}`).join('; ')}.`}
        />
        <Txt v="ref" style={{ marginTop: 12, textAlign: 'center' }} accessibilityElementsHidden importantForAccessibility="no">
          {on ? `${many(word.books[on - 1] ?? 0, 'time')} in ${byBookNum.get(on)?.name}` : all}
        </Txt>
      </View>
    </View>
  );
}

type Stop = ReportItem & { at: Place };

function ThreadPanel({ stops }: { stops: Stop[] }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const m = useMarks();
  const [on, setOn] = useState<number | null>(null);
  const from = stops[0]!.at.start;
  const threads = useMemo(() => stops.slice(1).map((s) => threadTo(from, { start: s.at.start, end: s.at.end, votes: 1 })), [stops, from]);
  const picked = on === null ? undefined : stops[on + 1];
  return (
    <View style={[styles.panel, { backgroundColor: c.bg, paddingBottom: 10 }]}>
      {threads.length ? (
        <Threads
          threads={threads}
          even
          book={Math.floor(from / 1e6)}
          width={Math.min(measure.page, width) - 28 - 16}
          on={on}
          onPick={setOn}
          label={`From ${nameOf(stops[0]!.at)} to ${many(threads.length, 'other passage')}`}
          value={picked && `${nameOf(picked.at)}, ${picked.text}`}
        />
      ) : null}
      <View style={{ alignSelf: 'stretch', paddingHorizontal: 10, marginTop: 8 }}>
        {stops.map((s, i) => (
          <Press
            key={i}
            onPress={() => read(s.at, i ? from : undefined)}
            {...rowMarks(m, [s.text])}
            accessibilityLabel={`${nameOf(s.at)}. ${rowSays(m, s.text)}`}
            accessibilityHint="Opens it in the reader"
            dip={0.985}
            style={[styles.stop, on !== null && on === i - 1 ? { backgroundColor: c.fill } : null]}
          >
            <Txt v="ref" color={i ? c.gold : c.text}>
              {nameOf(s.at)}
            </Txt>
            <Say still>{s.text}</Say>
          </Press>
        ))}
      </View>
    </View>
  );
}

function Outline({ items }: { items: ReportItem[] }) {
  const { c } = useTheme();
  const roomy = useRoomy();
  const m = useMarks();
  return (
    <View style={[styles.rows, { borderColor: c.line }]}>
      {items.map((it, i) => {
        const hold = rowMarks(m, [it.text]);
        return (
          <Press
            key={i}
            disabled={!it.at && !m}
            {...hold}
            // one that opens nothing is marked with a tap, like any other line
            onPress={it.at ? () => read(it.at!) : hold.onLongPress}
            accessibilityLabel={[it.at && nameOf(it.at), rowSays(m, it.text)].filter(Boolean).join('. ')}
            accessibilityHint={it.at ? 'Opens it in the reader' : undefined}
            dip={0.985}
            style={[styles.row, { borderColor: c.line }, roomy ? { flexDirection: 'row', gap: 18 } : null]}
          >
            {it.at ? (
              <Txt v="ref" style={roomy ? { width: 170, paddingTop: 3 } : undefined}>
                {nameOf(it.at)}
              </Txt>
            ) : null}
            <Say still style={roomy ? { flex: 1 } : undefined}>
              {it.text}
            </Say>
          </Press>
        );
      })}
    </View>
  );
}

/** A row of a table is heard as one thing; its cells are touched one by one. */
const rowActions = (m: Marks | null, cells: string[]) => {
  const { accessibilityActions, onAccessibilityAction } = rowMarks(m, cells);
  return { accessibilityActions, onAccessibilityAction };
};

/** Side by side where there's room; otherwise each row stands on its own, with its columns named. */
function Table({ columns, rows }: { columns: string[]; rows: string[][] }) {
  const { c } = useTheme();
  const roomy = useRoomy();
  const m = useMarks();
  if (!roomy)
    return (
      <View style={[styles.rows, { borderColor: c.line }]}>
        {rows.map((r, i) => (
          <View
            key={i}
            accessible
            accessibilityLabel={r.map((cell, j) => [j ? columns[j] : '', cell ? rowSays(m, cell) : '–'].filter(Boolean).join(': ')).join('. ')}
            {...rowActions(m, r)}
            style={[styles.row, { borderColor: c.line, gap: 8 }]}
          >
            <Say style={{ fontFamily: fonts.bodyBold }}>{r[0]!}</Say>
            {r.slice(1).map((cell, j) => (
              <View key={j}>
                <Txt v="note" soft>
                  {columns[j + 1]}
                </Txt>
                {cell ? <Say>{cell}</Say> : <Txt>–</Txt>}
              </View>
            ))}
          </View>
        ))}
      </View>
    );
  return (
    <View style={{ paddingHorizontal: 24 }}>
      <View style={[styles.cells, { borderBottomWidth: 2, borderColor: c.text }]}>
        {columns.map((h, i) => (
          <Txt key={i} v="name" style={{ flex: i ? 2 : 1 }}>
            {withScripts(h)}
          </Txt>
        ))}
      </View>
      {rows.map((r, i) => (
        <View key={i} accessible accessibilityLabel={r.map((cell, j) => [columns[j], rowSays(m, cell)].filter(Boolean).join(': ')).join('. ')} {...rowActions(m, r)} style={[styles.cells, i ? { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line } : null]}>
          {r.map((cell, j) => (
            <Say key={j} style={{ flex: j ? 2 : 1, ...(j ? null : { fontFamily: fonts.bodyBold }) }}>
              {cell}
            </Say>
          ))}
        </View>
      ))}
    </View>
  );
}

function Questions({ items }: { items: ReportItem[] }) {
  const { c } = useTheme();
  const rev = useRevision('questions');
  const [asked, setAsked] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    let live = true;
    void questionsAsked(items.map((i) => i.text)).then((m) => live && setAsked(m));
    return () => {
      live = false;
    };
  }, [items, rev]);
  const add = async (it: ReportItem) => {
    haptic.done();
    await createQuestion({ text: it.text, anchors: it.at ? [{ start: it.at.start, end: it.at.end }] : [] });
  };
  return (
    <View style={[styles.rows, { borderColor: c.line }]}>
      {items.map((it, i) => {
        const id = asked.get(it.text.trim());
        return (
          <View key={i} style={[styles.row, styles.question, { borderColor: c.line }]}>
            <Text style={{ fontFamily: fonts.plot, fontSize: 21, lineHeight: 26, color: c.text, width: 34 }}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <Say>{it.text}</Say>
              {it.at ? (
                <Txt v="ref" soft style={{ marginTop: 5 }}>
                  {nameOf(it.at)}
                </Txt>
              ) : null}
              {id ? (
                <LinkText onPress={() => router.push({ pathname: '/question/[id]', params: { id } })}>On your Questions board</LinkText>
              ) : (
                <LinkText label={`Add to my questions: ${it.text}`} onPress={() => void add(it)}>
                  Add to my questions
                </LinkText>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Part({ b }: { b: ReportBlock }) {
  const { c } = useTheme();
  switch (b.type) {
    case 'text':
      return (
        <View style={styles.text}>
          {b.label ? (
            <Sure label={b.label} heading={b.heading}>
              <AnswerText md={b.text} />
            </Sure>
          ) : (
            <>
              <Heading>{b.heading}</Heading>
              <AnswerText md={b.text} />
              {b.text === NEWER_PART ? <UpdateToSee /> : null}
            </>
          )}
        </View>
      );
    case 'idea':
      return (
        <View style={[styles.text, { paddingTop: 4 }]}>
          <View style={{ paddingLeft: 23 }}>
            <View style={[styles.cursor, { backgroundColor: c.gold }]} />
            <Say v="h1">{b.text}</Say>
          </View>
          {b.at ? (
            <LinkText onPress={() => read(b.at!)} style={{ marginLeft: 23 }}>
              {nameOf(b.at)}
            </LinkText>
          ) : null}
        </View>
      );
    case 'scripture':
    case 'compare':
      return (
        <View>
          <View style={styles.text}>
            <Heading>{b.heading}</Heading>
          </View>
          <Versions at={b.at} wanted={b.type === 'compare' ? b.translations : [b.translation]} mark={b.type === 'scripture' ? b.mark : undefined} />
          <Note>{b.note}</Note>
        </View>
      );
    case 'word':
      return (
        <View>
          <View style={styles.text}>
            <Heading>{b.heading}</Heading>
          </View>
          <Field field="night">
            <WordPanel word={b.word} at={b.at} />
          </Field>
          <Note>{b.note}</Note>
        </View>
      );
    case 'thread': {
      const stops = b.items.filter((i): i is Stop => !!i.at);
      return stops.length ? (
        <View>
          <View style={styles.text}>
            <Heading>{b.heading}</Heading>
          </View>
          <Field field="night">
            <ThreadPanel stops={stops} />
          </Field>
        </View>
      ) : null;
    }
    case 'outline':
    case 'table':
    case 'questions':
      return (
        <View>
          <View style={styles.text}>
            <Heading>{b.heading}</Heading>
          </View>
          {b.type === 'outline' ? <Outline items={b.items} /> : b.type === 'table' ? <Table columns={b.columns} rows={b.rows} /> : <Questions items={b.items} />}
        </View>
      );
  }
}

export function ReportParts({ blocks }: { blocks: ReportBlock[] }) {
  return (
    <View style={{ gap: 32, paddingTop: 28 }}>
      {blocks.map((b, i) => (
        <Part key={i} b={b} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  above: { position: 'absolute', left: 0, right: 0, top: -900, height: 901 },
  cover: { width: '100%', maxWidth: measure.page, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 6 },
  fanBelow: { alignSelf: 'flex-end', marginTop: 20, marginRight: -4 },
  fanBeside: { position: 'absolute', right: 24, bottom: 0 },
  text: { paddingHorizontal: 24 },
  note: { paddingHorizontal: 24, marginTop: 12 },
  side: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  cursor: { position: 'absolute', left: 0, top: 4, bottom: 4, width: 7 },
  card: { marginHorizontal: 14 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  under: { marginLeft: 24, marginTop: 4 },
  panel: { marginHorizontal: 14, borderRadius: radius.sheet, paddingTop: 22, paddingBottom: 20, alignItems: 'center', overflow: 'hidden' },
  across: { flexDirection: 'row', alignItems: 'flex-end', paddingRight: 24 },
  said: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 },
  stop: { minHeight: TOUCH, borderRadius: radius.m, paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  rows: { marginHorizontal: 24, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { minHeight: TOUCH, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 13, gap: 3 },
  question: { flexDirection: 'row', gap: 0, paddingBottom: 4 },
  cells: { flexDirection: 'row', gap: 16, paddingVertical: 11 },
});
