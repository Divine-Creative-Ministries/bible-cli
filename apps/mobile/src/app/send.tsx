/**
 * Ask an AI about what's in front of you, now or later.
 *
 * Now: chat apps can't be handed a message quietly, so this always ends with
 * you pressing send over there. What changes is what goes along:
 *
 * - An agent you've connected gets a short message with a tag in it. It looks
 *   the passage up through Bible CLI, so you can watch it work from here.
 * - Any other app gets the whole text, copied and ready to paste.
 *
 * Later: the question goes to your Questions board. A question you send goes
 * there too, so its answer has somewhere to land.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { kindOf, type Anchor, type ConnectedAgent } from '@bible-cli/api-schema';
import { Icon } from '@/components/Icon';
import { NavButtons } from '@/components/NavButtons';
import { AgentIcon } from '@/components/ProviderIcon';
import { clearSelection } from '@/components/reader/selection';
import { Txt } from '@/components/Txt';
import { Button, Chip, Group, LinkText, ModalHeader, pageWidth, Row, TextField, Toggle, useBottomPad } from '@/components/ui';
import { loadChapter, verseTexts } from '@/data/bible';
import type { TranslationId } from '@/data/packs';
import { createQuestion, getQuestion, updateQuestion } from '@/data/questions';
import { useSettings } from '@/data/settings';
import { colorLegend, getNote, highlightsInRange, kvGet, kvSet, unmarked } from '@/data/user';
import { startConnecting } from '@/lib/connecting';
import { handOver } from '@/lib/handOver';
import { haptic } from '@/lib/haptics';
import { chapterName, passageName } from '@/lib/names';
import { providerNamed, PROVIDERS, type Provider } from '@bible-cli/study/providers';
import { runs, selectionLabel } from '@/lib/share';
import { useStore } from '@/lib/store';
import { agentsStore } from '@/sync/agents';
import { trouble } from '@/sync/gateway';
import { createShare, shareTag } from '@/sync/shares';
import { pushStudy } from '@/sync/study';
import { useTheme } from '@/theme/ThemeProvider';
import { cap, radius } from '@/theme/tokens';

/** Ways to lay a note out, to tap instead of type. */
/** How much of a note goes along with its verses. The server takes 500 letters, with what you highlighted. */
const NOTE_SENT = 360;
const WAYS = ['Headings and bullets', 'An outline', 'Shorter paragraphs', 'Fix the spelling'];

/** Somewhere to send: an app to open, an agent that's connected, or both. */
interface Target {
  key: string;
  name: string;
  provider: Provider | null;
  agent: ConnectedAgent | null;
}

function targetsFrom(agents: ConnectedAgent[] | null): Target[] {
  // most recently used first, and one tile each when the same app is connected twice
  const mine = [...(agents ?? [])]
    .sort((a, b) => (b.last_used_at ?? b.created_at) - (a.last_used_at ?? a.created_at))
    .map((agent) => ({ key: providerNamed(agent.name)?.id ?? agent.id, name: agent.name, provider: providerNamed(agent.name), agent }))
    .filter((t, i, all) => all.findIndex((x) => x.key === t.key) === i);
  const rest = PROVIDERS.filter((p) => p.chat && !mine.some((t) => t.key === p.id)).map((provider) => ({ key: provider.id, name: provider.name, provider, agent: null }));
  return [...mine, ...rest];
}

export default function SendScreen() {
  const paddingBottom = useBottomPad(44);
  const { c } = useTheme();
  // plan: the name of a reading plan you'd like more in. tidy: the id of a note to lay out, and its name
  const p = useLocalSearchParams<{ v?: string; t?: TranslationId; word?: string; question?: string; q?: string; to?: string; plan?: string; tidy?: string; name?: string; note?: string }>();
  /** work on something of yours, which takes an agent that's connected. What you type says how you'd like it. */
  const task = !!p.plan || !!p.tidy;
  const reading = useSettings((s) => s.position);
  const current = useSettings((s) => s.translation);
  const translation = p.t ?? current;
  const agents = useStore(agentsStore, (s) => s.agents);
  // only an agent that's connected can work on what's yours
  const targets = useMemo(() => {
    const all = targetsFrom(agents);
    const connected = all.filter((t) => t.agent);
    return task && connected.length ? connected : all;
  }, [agents, task]);
  const [picked, setPicked] = useState<string | null>(p.to ?? null);
  const chosen = targets.find((t) => t.key === picked) ?? targets[0]!;
  const [question, setQuestion] = useState(p.question ?? '');
  const [includeHl, setIncludeHl] = useState(true);
  const [passage, setPassage] = useState('');
  const [hlNote, setHlNote] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const verses = useMemo(() => (p.v ? p.v.split(',').filter(Boolean).map(Number).sort((a, b) => a - b) : []), [p.v]);
  const [asked, setAsked] = useState<Anchor[] | null>(null);
  const word = p.word?.split('|');
  // with nothing chosen it's about the chapter you're on
  const whole = !verses.length && !p.question && !p.q && !task && !word;
  useEffect(() => {
    if (p.q) void getQuestion(p.q).then((q) => setAsked(q?.anchors ?? []));
    else if (whole)
      void loadChapter(translation, reading.book, reading.chapter).then(({ verses: all }) => {
        const last = all[all.length - 1];
        if (last) setAsked([{ start: all[0]!.verse_id, end: last.bridge_end ?? last.verse_id }]);
      });
  }, [p.q, whole, translation, reading.book, reading.chapter]);
  const anchors = useMemo<Anchor[]>(() => {
    if (asked) return asked;
    if (verses.length) return runs(verses).map(([start, end]) => ({ start, end }));
    return [];
  }, [asked, verses]);
  const ref = whole ? chapterName(reading.book, reading.chapter) : asked ? asked.map((a) => passageName(a.start, a.end)).join(', ') : verses.length ? selectionLabel(verses) : '';

  useEffect(() => {
    if (!p.to) void kvGet<string>('lastSendTarget').then((t) => t && setPicked((now) => now ?? t));
  }, [p.to]);

  useEffect(() => {
    (async () => {
      const parts: string[] = [];
      for (const a of anchors) {
        const rows = await verseTexts(translation, a.start, a.end);
        parts.push(rows.map((r) => `${r.verse} ${r.text}`).join('\n'));
      }
      setPassage(parts.join('\n…\n'));
      if (!verses.length) return;
      const legend = await colorLegend();
      const hls = await highlightsInRange(verses[0]!, verses[verses.length - 1]!);
      const desc = hls
        .filter((h) => verses.some((v) => v >= h.verse_start && v <= h.verse_end))
        .map((h) => {
          const label = kindOf(legend, h.color_key).label;
          const vs = h.verse_start === h.verse_end ? `v.${h.verse_start % 1000}` : `vv.${h.verse_start % 1000}–${h.verse_end % 1000}`;
          return `${vs} as “${label.toLowerCase()}”`;
        });
      setHlNote(desc.length ? `I highlighted ${desc.join(' and ')}.` : null);
    })();
  }, [anchors, verses, translation]);

  // a note opened in the text goes along with its verses. An agent wrote some of them, and those aren't your words
  const [wrote, setWrote] = useState<string | null>(null);
  useEffect(() => {
    if (!p.note) return;
    void getNote(p.note).then((n) => {
      const words = n && unmarked(n.body_md).replace(/\s+/g, ' ').trim();
      if (words) setWrote(`${n.source.kind === 'agent' ? `The note ${n.source.display_name} left there` : 'My note there'}: “${words.length > NOTE_SENT ? `${words.slice(0, NOTE_SENT - 1).trimEnd()}…` : words}”`);
    });
  }, [p.note]);

  const from = !ref ? '' : word?.[2] ? ` in ${ref}, where the ${translation} has “${word[2]}”` : ` starting from ${ref} (${translation})`;
  const opening = word
    ? `Let’s do a word study on ${word[0]}${word[1] ? ` (${word[1]})` : ''}${from}.`
    : p.plan
      ? `Please add to my Bible CLI reading plan “${p.plan}”.`
      : p.tidy
        ? `Please lay out my Bible CLI note “${p.name}” so it’s easier to read. Keep my words.`
        : p.question
          ? `A question from my Bible CLI Questions board${ref ? ` (on ${ref}, ${translation})` : ''}. Please research it, and ask before saving your answer back to Bible CLI.`
          : `Let’s study ${ref} (${translation}).`;
  const note = [includeHl && hlNote ? hlNote : null, wrote].filter(Boolean).join('\n') || null;
  const mine = question.trim() ? `${task ? 'What I’d like' : 'My question'}: ${question.trim()}` : null;
  const full = [opening, note, mine, '', passage].filter((x) => x !== null).join('\n');
  const short = (tag: string) => [opening, mine, `Use Bible CLI to look up what I sent: ${tag}`].filter(Boolean).join('\n');
  const { agent, provider } = chosen;
  /** what you'd find on your board: about a word, it says which one */
  const asking = question.trim() && !task ? (word ? `${question.trim()} (${word.slice(0, 2).filter(Boolean).join(', ')})` : question.trim()) : null;
  const text = agent ? short('[bible-cli share …]') : full;

  const done = (msg: string) => {
    haptic.done();
    setStatus(msg);
    setTimeout(() => {
      clearSelection();
      router.back();
    }, 900);
  };

  /** The question on your board: the one this is, or one kept now. One, however many times you try to send it. */
  const kept = useRef<string | null>(p.q ?? null);
  const keep = async () => {
    if (p.q || !asking) return kept.current;
    if (kept.current) await updateQuestion(kept.current, { text: asking });
    else kept.current = await createQuestion({ text: asking, anchors, status: 'inbox' });
    return kept.current;
  };
  const later = async () => {
    if (busy || !asking) return;
    setBusy(true);
    await keep();
    done('Saved to your Questions');
  };

  const send = async () => {
    if (busy || (whole && !anchors.length)) return;
    setBusy(true);
    setProblem(null);
    void kvSet('lastSendTarget', chosen.key);
    try {
      const questionId = await keep();
      if (!agent) {
        await handOver(provider!, full);
        return done(`Copied, ready to paste into ${chosen.name}`);
      }
      // a question or a note written a moment ago has to be up there before anybody can work on it
      if (questionId || p.tidy) await pushStudy();
      const asks = [word || task ? opening : null, p.tidy ? `The note is ${p.tidy}: read it with get_note, then use format_note.` : null, question.trim() || null].filter(Boolean).join('\n') || null;
      const share = await createShare({ anchors, translation, question: asks, note, question_id: questionId, agent_id: agent.id }, { title: p.plan ?? p.name ?? (ref || (word?.[0] ?? question.trim())), agent: agent.name, provider: provider?.id ?? null });
      haptic.done();
      clearSelection();
      const message = short(shareTag(share.id));
      router.replace({ pathname: '/sent/[id]', params: { id: share.id, message } });
      if (provider?.chat) await handOver(provider, message);
    } catch (e) {
      setProblem(kept.current && !p.q ? `${trouble(e)} Your question is saved in Questions.` : trouble(e));
    } finally {
      setBusy(false);
    }
  };

  const hasChat = !!provider?.chat;
  const how = agent
    ? hasChat
      ? `${chosen.name} opens with a short message. Press send there, then come back to watch it work. If the message isn’t typed in for you, paste it.`
      : `It waits in ${chosen.name}’s inbox. Ask it to “check my Bible CLI inbox”.`
    : `${chosen.name} opens and the text is on your clipboard, ready to paste if it isn’t typed in for you.`;

  return (
    <View style={{ flex: 1, backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader title={p.plan ? `Add to ${p.plan}` : p.tidy ? 'Lay out this note' : p.question ? 'Ask an AI' : `Ask about ${word?.[0] ?? ref}`} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[pageWidth, styles.page, { paddingBottom }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="radiogroup" style={styles.bleed} contentContainerStyle={styles.tiles}>
          {targets.map((t) => {
            const on = t.key === chosen.key;
            return (
              <Pressable
                key={t.key}
                accessibilityRole="radio"
                accessibilityLabel={t.agent ? `${t.name}, connected` : t.name}
                accessibilityState={{ checked: on }}
                onPress={() => {
                  haptic.pick();
                  setPicked(t.key);
                }}
                style={[styles.tile, { backgroundColor: c.card, borderColor: on ? c.text : 'transparent' }]}
              >
                <AgentIcon name={t.name} provider={t.provider} size={48} />
                <Txt v="label" maxFontSizeMultiplier={cap.chrome} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {t.name}
                </Txt>
                {t.agent ? (
                  <View style={[styles.check, { backgroundColor: c.gold }]}>
                    <Icon name="link" size={13} color={c.onGold} weight={2.6} />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>

        <TextField
          value={question}
          onChangeText={setQuestion}
          placeholder={p.plan ? 'What you’d like: a note for each day, a question to answer, people to pray for…' : p.tidy ? 'How you’d like it, or leave it up to them' : 'What would you like to know?'}
          accessibilityLabel={p.plan ? 'What you’d like it to add' : p.tidy ? 'How you’d like it laid out, optional' : 'Your question'}
          multiline
          maxLength={1500}
          box={{ borderRadius: radius.l, alignItems: 'flex-start' }}
          style={{ paddingTop: 15, paddingBottom: 15 }}
        />

        {p.tidy ? (
          <View style={styles.ways}>
            {WAYS.map((way) => {
              const on = question.includes(way);
              return <Chip key={way} label={way} on={on} onPress={() => setQuestion(on ? question.replace(way, '').replace(/^[,\s]+|[,\s]+$/g, '').replace(/,\s*,/g, ',') : [question.trim(), way].filter(Boolean).join(', '))} />;
            })}
          </View>
        ) : null}

        <Button icon="send" title={agent && !hasChat ? `Leave it for ${chosen.name}` : `Send to ${chosen.name}`} onPress={() => void send()} disabled={busy} />
        {task || p.q ? null : <Button variant="outline" icon="questions" title="Save for later" label="Save the question for later" onPress={() => void later()} disabled={busy || !asking} />}
        {status ? (
          <Txt v="name" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
            {status}
          </Txt>
        ) : null}
        {problem ? (
          <Txt v="small" color={c.danger} accessibilityLiveRegion="assertive" style={{ textAlign: 'center' }}>
            {problem}
          </Txt>
        ) : null}
        <Txt v="note" soft style={{ paddingHorizontal: 6 }}>
          {how}
          {p.tidy ? ' Your words stay yours, and you can put the note back how it was.' : p.plan || p.q ? '' : asking ? ' Either way, the question is kept in Questions.' : ' Or save a question for later, and an agent can pick it up from Questions.'}
        </Txt>
        {!agent && provider ? (
          <LinkText onPress={() => startConnecting(provider.id)} style={{ marginLeft: 6, marginTop: -8 }}>
            {`Connect ${chosen.name} to see what it does with this`}
          </LinkText>
        ) : null}

        {hlNote ? (
          <Group style={{ marginHorizontal: 0 }}>
            <Row title="Include my highlight" right={<Toggle value={includeHl} onValueChange={setIncludeHl} label="Include my highlight" />} last />
          </Group>
        ) : null}

        <Txt v="h3" heading style={{ paddingHorizontal: 6, marginTop: 6 }}>
          Exactly what’s shared
        </Txt>
        <View style={[styles.preview, { backgroundColor: c.card }]}>
          <Txt v="code">{text}</Txt>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            variant="outline"
            icon="share"
            title="Other…"
            label="Share another way"
            onPress={async () => {
              await Share.share({ message: full });
              done('Shared');
            }}
            style={{ flex: 1 }}
          />
          <Button
            variant="outline"
            icon="copy"
            title="Copy"
            onPress={async () => {
              await Clipboard.setStringAsync(full);
              done('Copied');
            }}
            style={{ flex: 1 }}
          />
        </View>
        {agent ? (
          <Txt v="note" soft style={{ paddingHorizontal: 6 }}>
            {p.plan
              ? `Looking it up gives ${chosen.name} the plan’s name${mine ? ' and what you’d like' : ''}. It finds the plan with the tools you’ve allowed.`
              : p.tidy
                ? `Looking it up gives ${chosen.name} which note it is${mine ? ' and what you’d like' : ''}. It reads the note with the tools you’ve allowed.`
                : word
                  ? `Looking it up gives ${chosen.name} the word${ref ? ', the reference' : ''}${mine ? ', your question' : ''}${note ? ' and the line about your highlight' : ''}. It studies it with the Bible tools.`
                  : `Looking it up gives ${chosen.name} the reference${anchors.length > 1 ? 's' : ''}${mine ? ', your question' : ''}${note ? ' and the line about your highlight' : ''}. It reads the verses with the Bible tools.`}
          </Txt>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 18, paddingTop: 6, gap: 14 },
  bleed: { marginHorizontal: -18 },
  ways: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tiles: { gap: 8, paddingHorizontal: 18 },
  tile: { width: 104, alignItems: 'center', gap: 10, paddingVertical: 16, paddingHorizontal: 6, borderRadius: radius.l, borderWidth: 2 },
  check: { position: 'absolute', top: 8, right: 8, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  preview: { borderRadius: radius.l, padding: 18 },
});
