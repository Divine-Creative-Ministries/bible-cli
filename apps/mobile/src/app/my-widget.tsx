/**
 * Makes or changes one of your widgets, drawn as you go. Params: id (one you
 * have), or start (what a new one begins with), learn, and v (its verses).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type TextInputInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { buttonName, DOES_ICONS, DOES_NAMES, kindOf, kindsShown, LOOK_NAMES, partsAt, pressName, WIDGET_BOX, WIDGET_COLORS, WIDGET_DOES, WIDGET_LIMITS, WIDGET_LOOKS, widgetName, type ColorLegendEntry, type Widget, type WidgetFace, type WidgetLook, type WidgetSize } from '@bible-cli/api-schema';
import { ActionMenuHost, showMenu } from '@/components/ActionMenu';
import { Arriving } from '@/components/Arriving';
import { DateField } from '@/components/DateField';
import { Icon } from '@/components/Icon';
import { useLegend } from '@/components/HighlightColors';
import { HighlightDot } from '@/components/marks';
import { NavButtons } from '@/components/NavButtons';
import { AgentBadge } from '@/components/questions';
import { Txt } from '@/components/Txt';
import { AboveKeyboard, Button, Card, ModalHeader, pageWidth, Press, RoundButton, SectionLabel, Segmented, TextField, Toggle, useBottomPad } from '@/components/ui';
import { isNight, LockPreview, WidgetPreview } from '@/components/WidgetPreview';
import { isGreek, useLookUp } from '@/components/word/Behind';
import { listQuestions, type BoardQuestion } from '@/data/questions';
import { useSettings } from '@/data/settings';
import { allHighlights, deleteWidget, getWidget, listNotes, listPlans, listWidgets, noteName, planStands, saveWidget } from '@/data/user';
import type { Kin } from '@/data/words';
import { useFollowTyping } from '@/lib/followTyping';
import { hang } from '@/lib/greek';
import { haptic } from '@/lib/haptics';
import { runs } from '@/lib/share';
import { useRevision } from '@/lib/store';
import { useWidgetFaces } from '@/lib/useWidgetFaces';
import { addPlaces, blocksOf, editCard, goesSomewhere, newPart, PART, PART_KINDS, partOf, placeOf, placesFor, settle, type DraftButton, type Part, type PartKind } from '@/lib/widgetDraft';
import { plainFace, plainFits } from '@/widgets/plain';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, measure, radius } from '@/theme/tokens';

const IOS = Platform.OS === 'ios';
type Stage = WidgetSize | 'lock';
const STAGES: Array<{ value: Stage; label: string; wide?: number }> = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
  { value: 'lock', label: 'Lock screen', wide: 1.25 },
];
/** the drawing keeps one height, so nothing below it moves when the size changes */
const STAGE = 214;
const STAGE_TYPING = 134;

/** What this size leaves out, so it's no surprise on the home screen. */
function leftOut(face: WidgetFace, stage: Stage): string | null {
  const first = face.parts[0]!;
  if (!IOS) {
    if (face.parts.length > 1) return 'On this phone it shows the first part.';
    return plainFits(plainFace(face), stage === 'small' ? 'small' : 'medium') ? null : `Longer than ${stage === 'small' ? 'Small' : 'Medium'}, so you scroll to see the rest.`;
  }
  if (stage === 'lock') {
    if (first.kind === 'verse' && (first.cover || first.text).length > 95) return 'Too long for the lock screen, so it shows the reference.';
    if (first.kind === 'card') return 'The lock screen shows the front.';
    if (first.kind === 'buttons' && first.items.length > 1) return 'The lock screen shows the first button.';
    return face.parts.length > 1 ? 'The lock screen shows the first part.' : null;
  }
  const shown = face.parts.slice(0, partsAt(stage));
  const name = STAGES.find((s) => s.value === stage)!.label;
  const long = shown.find((p) => ('fit' in p && !p.fit[stage]) || (p.kind === 'card' && p.sides.some((s) => !s.fit[stage] || !s.backFit[stage])));
  if (long?.kind === 'verse' && long.text) return `Too long ${shown.length > 1 ? `to share ${name}` : `for ${name}`}, so it shows the reference.`;
  if (long && long.kind !== 'verse') return `Too long ${shown.length > 1 ? `to share ${name}` : `for ${name}`}, so the end is cut off.`;
  const buttons = shown.find((p) => p.kind === 'buttons');
  if (buttons && buttons.shown[stage] < buttons.items.length) return `${name} has room for ${buttons.shown[stage] > 1 ? `the first ${buttons.shown[stage]} buttons` : 'the first button'}.`;
  if (shown.length < face.parts.length) return shown.length === 1 ? `${name} shows the first part.` : `${name} shows the first two parts.`;
  return null;
}

export default function MyWidget() {
  const { c } = useTheme();
  const paddingBottom = useBottomPad(60);
  const { width } = useWindowDimensions();
  const p = useLocalSearchParams<{ id?: string; start?: PartKind; learn?: string; v?: string }>();
  const [saved, setSaved] = useState<Widget | null>(null);
  const [missing, setMissing] = useState(false);
  const [full, setFull] = useState(false);
  const rev = useRevision('widgets');
  const [parts, setParts] = useState<Part[]>(() => {
    if (p.id) return [];
    const verses = p.v ? runs(p.v.split(',').map(Number)).flatMap(([s, e]) => placesFor(s, e)) : [];
    return [newPart(p.start && PART_KINDS.includes(p.start) ? p.start : 'verses', { learn: !!p.learn, places: verses })];
  });
  const [look, setLook] = useState<WidgetLook>('paper');
  const [name, setName] = useState('');
  const [stage, setStage] = useState<Stage>('medium');
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    // once it's open, what you're changing isn't swapped under you
    if (!p.id || saved) return;
    void getWidget(p.id).then((w) => {
      setMissing(!w);
      if (!w) return;
      setSaved(w);
      setParts(w.blocks.map(partOf));
      setLook(w.look);
      // a name it gave itself keeps following what's in it
      setName(w.name === widgetName(w.blocks) ? '' : w.name);
    });
  }, [p.id, rev, saved]);
  // asked once: the one being made here mustn't count against itself as it's saved
  useEffect(() => {
    if (!p.id) void listWidgets().then((all) => setFull(all.length >= WIDGET_LIMITS.widgets));
  }, [p.id]);
  useEffect(() => {
    const subs = [Keyboard.addListener(IOS ? 'keyboardWillShow' : 'keyboardDidShow', () => setTyping(true)), Keyboard.addListener(IOS ? 'keyboardWillHide' : 'keyboardDidHide', () => setTyping(false))];
    return () => subs.forEach((s) => s.remove());
  }, []);

  const typed = useFollowTyping();

  const blocks = useMemo(() => blocksOf(parts), [parts]);
  const called = name.trim() || (blocks.length ? widgetName(blocks) : '');
  const faces = useWidgetFaces(blocks.length ? [{ name: called, look, blocks }] : null);
  const face = blocks.length ? (faces?.[0] ?? null) : null;

  const change = (key: string, next: Partial<Part>) => setParts((all) => all.map((x) => (x.key === key ? { ...x, ...next } : x)));
  const settled = (key: string) => setParts((all) => all.map((x) => (x.key === key ? settle(x) : x)));
  const canSave = !missing && !full && (blocks.length > 0 || parts.some((x) => x.typed.trim() && (x.kind === 'verses' || x.kind === 'list')));
  const save = async () => {
    // what's still in a field counts too
    const all = parts.map(settle);
    setParts(all);
    const made = blocksOf(all);
    // what's wrong is said under the field, and the keyboard may be over it
    if (all.some((x) => x.problem)) return Keyboard.dismiss();
    if (!made.length) return;
    const id = await saveWidget({ id: p.id, name: name.trim() || widgetName(made), look, blocks: made });
    haptic.done();
    if (p.id) router.back();
    else router.dismissTo({ pathname: '/my-widgets', params: { made: id } });
  };
  const remove = () =>
    Alert.alert('Delete this widget?', `${saved?.replaces ? 'The version before it comes back. ' : ''}Where it’s on your home screen, your newest one shows instead.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => (await deleteWidget(p.id!), router.back()) },
    ]);
  const grow = (kind: PartKind) => {
    setParts((all) => [...all, newPart(kind)]);
    // seen at a size that has room for it
    if (IOS && parts.length && (stage === 'lock' || partsAt(stage) <= parts.length)) setStage(parts.length > 1 ? 'large' : 'medium');
  };
  const add = () =>
    showMenu({
      title: 'Add a part',
      message: IOS ? 'Medium has room for two parts, and Large for three.' : 'iPhones and iPads show up to three. This phone shows the first.',
      items: PART_KINDS.map((kind) => ({ label: PART[kind].name, onPress: () => grow(kind) })),
    });
  const options = (x: Part, i: number) =>
    showMenu({
      title: PART[x.kind].name,
      items: [
        ...(i ? [{ label: 'Move up', onPress: () => setParts((all) => all.map((_, j) => all[j === i ? i - 1 : j === i - 1 ? i : j]!)) }] : []),
        ...(i < parts.length - 1 ? [{ label: 'Move down', onPress: () => setParts((all) => all.map((_, j) => all[j === i ? i + 1 : j === i + 1 ? i : j]!)) }] : []),
        { label: 'Take it out', destructive: true, onPress: () => setParts((all) => all.filter((y) => y.key !== x.key)) },
      ],
    });

  const height = typing ? STAGE_TYPING : STAGE;
  const room = Math.min(width, measure.page) - 36;
  const box = WIDGET_BOX[stage === 'lock' ? 'medium' : stage];
  const k = Math.min(1.1, room / box[0], height / box[1]);
  const note = face ? leftOut(face, stage) : null;
  return (
    <AboveKeyboard style={{ backgroundColor: c.raised }}>
      <NavButtons sheet />
      <ModalHeader
        title={p.id ? 'Your widget' : 'New widget'}
        left={<Button small variant="secondary" title="Cancel" onPress={() => router.back()} style={{ alignSelf: 'flex-start' }} />}
        right={<Button small title="Save" onPress={() => void save()} disabled={!canSave} />}
      />
      {missing ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <Arriving what="widget">
            <Button variant="secondary" title="See your widgets" onPress={() => router.replace('/my-widgets')} />
          </Arriving>
        </View>
      ) : full ? (
        <View style={styles.missing}>
          <Txt v="h2" heading>
            You have {WIDGET_LIMITS.widgets} widgets
          </Txt>
          <Txt soft style={{ textAlign: 'center' }}>
            That’s as many as the phone can keep ready. Delete one to make another.
          </Txt>
          <Button variant="secondary" title="See your widgets" onPress={() => router.replace('/my-widgets')} style={{ marginTop: 12 }} />
        </View>
      ) : (
        <>
          <View style={[pageWidth, { paddingHorizontal: 18, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
            <View style={{ height, alignItems: 'center', justifyContent: 'center' }}>
              {face ? (
                stage === 'lock' ? <LockPreview face={face} width={box[0] * k} /> : <WidgetPreview key={stage} face={face} size={stage} width={box[0] * k} live />
              ) : (
                <View style={[styles.blank, { width: box[0] * k, height: box[1] * k, borderRadius: 26 * k, borderColor: c.line }]}>
                  <Txt v="small" soft style={{ textAlign: 'center' }}>
                    {parts.length ? 'It’s drawn here as you fill it in' : 'Add something to show'}
                  </Txt>
                </View>
              )}
            </View>
            {typing ? null : (
              <>
                <Txt v="note" soft accessibilityLiveRegion="polite" style={{ textAlign: 'center', minHeight: 19, marginTop: 7, marginBottom: 7 }}>
                  {note ?? ' '}
                </Txt>
                <Segmented options={IOS ? STAGES : STAGES.slice(0, 2)} value={stage} onChange={setStage} />
              </>
            )}
          </View>
          <View {...typed.frame}>
            <ScrollView {...typed.page} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[pageWidth, styles.page, { paddingBottom }]}>
              {saved?.source.kind === 'agent' ? (
                <View style={styles.byline}>
                  <AgentBadge source={saved.source} size={24} named />
                  <Txt v="small" soft>
                    made this
                  </Txt>
                </View>
              ) : null}
              {parts.map((x, i) => (
                <Card key={x.key} style={{ gap: 12 }}>
                  <View style={styles.head}>
                    <Icon name={PART[x.kind].icon} size={21} />
                    <Txt v="h3" heading style={{ flex: 1 }}>
                      {PART[x.kind].name}
                    </Txt>
                    {i && IOS ? (
                      <Txt v="note" soft>
                        {i === 1 ? 'Medium and Large' : 'Large only'}
                      </Txt>
                    ) : null}
                    {parts.length > 1 ? <RoundButton icon="more" label={`${PART[x.kind].name} options`} onPress={() => options(x, i)} /> : null}
                  </View>
                  <Fields x={x} change={(next) => change(x.key, next)} settle={() => settled(x.key)} fresh={!p.id && !p.v && i === parts.length - 1} />
                </Card>
              ))}
              {parts.length < WIDGET_LIMITS.blocks ? <Button variant="outline" icon="plus" title={parts.length ? 'Add a part' : 'Add something'} onPress={add} /> : null}

              <View>
                <SectionLabel right={<Txt v="label">{LOOK_NAMES[look]}</Txt>}>Color</SectionLabel>
                <View accessibilityRole="radiogroup" style={styles.looks}>
                  {WIDGET_LOOKS.map((l) => {
                    const on = l === look;
                    const w = WIDGET_COLORS[l][isNight(c) ? 'night' : 'day'];
                    return (
                      <Pressable key={l} accessibilityRole="radio" accessibilityLabel={LOOK_NAMES[l]} accessibilityState={{ checked: on }} onPress={() => (haptic.pick(), setLook(l))} style={styles.look}>
                        <View style={[styles.ring, { borderColor: on ? c.text : 'transparent' }]}>
                          <View style={[styles.swatch, { backgroundColor: w.ground, borderColor: c.line }]}>{on ? <Icon name="check" size={16} color={w.ink} weight={3} /> : null}</View>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View>
                <SectionLabel>Name</SectionLabel>
                <TextField value={name} onChangeText={setName} placeholder={blocks.length ? widgetName(blocks) : 'My widget'} accessibilityLabel="Name, for picking it on the home screen" maxLength={WIDGET_LIMITS.name} returnKeyType="done" />
                <Txt v="note" soft style={{ marginTop: 7, paddingHorizontal: 8 }}>
                  {IOS ? 'What you’ll pick it by when you hold the widget and tap Edit Widget.' : 'So you can tell it from your others.'}
                </Txt>
              </View>

              {p.id ? (
                <Press onPress={remove} style={styles.delete}>
                  <Txt v="label" color={c.danger}>
                    Delete widget
                  </Txt>
                </Press>
              ) : null}
            </ScrollView>
          </View>
        </>
      )}
      <ActionMenuHost />
    </AboveKeyboard>
  );
}

interface FieldsProps {
  x: Part;
  change: (next: Partial<Part>) => void;
  settle: () => void;
  /** just added, and waiting for its first words */
  fresh: boolean;
}

function Fields(props: FieldsProps) {
  const { x, change, fresh } = props;
  switch (x.kind) {
    case 'verses':
      return <Verses {...props} />;
    case 'list':
      return <List {...props} />;
    case 'countdown':
      return <Countdown {...props} />;
    case 'question':
      return <Question {...props} />;
    case 'highlight':
      return <Marks {...props} />;
    case 'note':
      return <Note {...props} />;
    case 'plan':
      return <PlanPick {...props} />;
    case 'resume':
      return (
        <Txt v="small" soft style={{ paddingHorizontal: 6 }}>
          It follows you as you read, and a tap opens the Bible at that verse.
        </Txt>
      );
    case 'word':
      return <Word {...props} />;
    case 'cards':
      return <Cards {...props} />;
    case 'buttons':
      return <Buttons {...props} />;
    case 'words':
      return (
        <>
          <TextField value={x.text} onChangeText={(text) => change({ text })} autoFocus={fresh} multiline placeholder="What should it say?" accessibilityLabel="Your words" maxLength={WIDGET_LIMITS.words} style={{ minHeight: 84, textAlignVertical: 'top' }} />
          <TextField value={x.by} onChangeText={(by) => change({ by })} placeholder="Who said it (optional)" accessibilityLabel="Who said it, optional" maxLength={WIDGET_LIMITS.by} />
        </>
      );
  }
}

/** What's wrong with what was typed, read out as it appears. */
function Problem({ children }: { children: string | null }) {
  const { c } = useTheme();
  return children ? (
    <Txt v="small" color={c.danger} accessibilityLiveRegion="polite" style={{ paddingHorizontal: 6 }}>
      {children}
    </Txt>
  ) : null;
}

function Switch({ title, about, value, onChange }: { title: string; about: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.switch}>
      <View style={{ flex: 1 }}>
        <Txt v="name">{title}</Txt>
        <Txt v="note" soft>
          {about}
        </Txt>
      </View>
      <Toggle value={value} onValueChange={onChange} label={title} />
    </View>
  );
}

function Verses({ x, change, settle: done, fresh }: FieldsProps) {
  const { c } = useTheme();
  const [marked, setMarked] = useState<Part['places']>([]);
  useEffect(() => {
    void allHighlights().then((all) => {
      const newest = [...all].sort((a, b) => b.updated_at - a.updated_at).flatMap((h) => placesFor(h.verse_start, h.verse_end));
      setMarked(newest.filter((m, i) => newest.findIndex((n) => n.ref === m.ref) === i).slice(0, 24));
    });
  }, []);
  const offered = marked.filter((m) => !x.places.some((q) => q.start === m.start && q.end === m.end)).slice(0, 8);
  const many = x.places.length > 1;
  return (
    <>
      {x.places.length ? (
        <View style={styles.tags}>
          {x.places.map((at) => (
            <Press key={at.ref} accessibilityLabel={`Remove ${at.ref}`} hitSlop={4} onPress={() => change({ places: x.places.filter((q) => q !== at), problem: null })} style={[styles.tag, { backgroundColor: c.fill }]}>
              <Txt v="ref">{at.ref}</Txt>
              <Icon name="close" size={14} color={c.text2} />
            </Press>
          ))}
        </View>
      ) : null}
      <TextField
        value={x.typed}
        onChangeText={(typed) => change({ typed, problem: null })}
        // Return on an empty field says you're finished
        onSubmitEditing={() => (x.typed.trim() ? done() : Keyboard.dismiss())}
        onBlur={done}
        submitBehavior="submit"
        autoFocus={fresh}
        autoCorrect={false}
        placeholder={x.places.length ? 'Add another, for a verse a day' : 'A passage, like John 15:5'}
        accessibilityLabel={x.places.length ? 'Add another passage. They take turns, one a day' : 'A passage, like John 15:5'}
        returnKeyType="done"
      />
      <Problem>{x.problem}</Problem>
      {offered.length ? (
        <View style={{ gap: 8 }}>
          <Txt v="note" soft style={{ paddingHorizontal: 6 }}>
            From your highlights
          </Txt>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -19 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 19 }}>
            {offered.map((m) => (
              <Press key={m.ref} accessibilityLabel={`Add ${m.ref}`} hitSlop={4} onPress={() => (haptic.pick(), change(addPlaces(x, [m])))} style={[styles.tag, { borderWidth: 1.5, borderColor: c.line }]}>
                <Icon name="plus" size={14} />
                <Txt v="ref">{m.ref}</Txt>
              </Press>
            ))}
          </ScrollView>
        </View>
      ) : null}
      {many ? <TextField value={x.label} onChangeText={(label) => change({ label })} placeholder="What they’re about (optional)" accessibilityLabel="What they’re about, optional" maxLength={WIDGET_LIMITS.label} returnKeyType="done" /> : null}
      <Switch title="Hide the words" about={IOS ? 'First letters only until you tap, for learning it by heart' : 'First letters only, for learning it by heart'} value={x.learn} onChange={(learn) => change({ learn })} />
    </>
  );
}

function List({ x, change, settle: done, fresh }: FieldsProps) {
  const { c } = useTheme();
  return (
    <>
      <TextField value={x.title} onChangeText={(title) => change({ title })} placeholder="Title (optional), like Pray for" accessibilityLabel="Title, optional" maxLength={WIDGET_LIMITS.label} returnKeyType="done" />
      {x.items.length ? (
        <View>
          {x.items.map((item) => (
            <View key={item} style={[styles.item, { borderBottomColor: c.line }]}>
              <Txt style={{ flex: 1 }}>{item}</Txt>
              <RoundButton icon="close" label={`Remove ${item}`} onPress={() => change({ items: x.items.filter((i) => i !== item), problem: null })} />
            </View>
          ))}
        </View>
      ) : null}
      <TextField
        value={x.typed}
        onChangeText={(typed) => change({ typed, problem: null })}
        // Return on an empty field says you're finished
        onSubmitEditing={() => (x.typed.trim() ? done() : Keyboard.dismiss())}
        onBlur={done}
        // stays open, so a whole list can be typed without reaching up
        submitBehavior="submit"
        autoFocus={fresh}
        placeholder={x.items.length ? 'Add another' : 'A person, or anything to pray for'}
        accessibilityLabel={x.items.length ? 'Add another' : 'Add to the list'}
        maxLength={WIDGET_LIMITS.itemText}
        returnKeyType="next"
      />
      <Problem>{x.problem}</Problem>
      <Txt v="note" soft style={{ paddingHorizontal: 6 }}>
        {IOS ? 'Tick them off on the widget. The ticks clear each morning, and nothing counts them.' : 'Agents never see this list.'}
      </Txt>
    </>
  );
}

function Countdown({ x, change, fresh }: FieldsProps) {
  return (
    <>
      <TextField value={x.label} onChangeText={(label) => change({ label })} autoFocus={fresh} placeholder="Days until what?" accessibilityLabel="Days until what?" maxLength={WIDGET_LIMITS.label} returnKeyType="done" />
      <DateField label="Date" day={x.to} onChange={(to) => change({ to })} />
      <Switch title="Every year" about="Starts again after the day, like a birthday" value={x.yearly} onChange={(yearly) => change({ yearly })} />
    </>
  );
}

interface Choice {
  id: string;
  title: string;
  about?: string;
}

/** Whichever is newest, or one that stays. `all` has the newest first. */
function Pick({ value, first, all, onChange }: { value: string | null; first: Omit<Choice, 'id'>; all: Choice[]; onChange: (id: string | null) => void }) {
  const { c } = useTheme();
  const [more, setMore] = useState(false);
  // the one it's set to is always on the list
  const shown = more ? all : all.filter((x, i) => i < 5 || x.id === value);
  const row = (id: string | null, { title, about }: Omit<Choice, 'id'>) => {
    const on = value === id;
    return (
      <Pressable key={id ?? 'newest'} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={about ? `${title}. ${about}` : title} onPress={() => (haptic.pick(), onChange(id))} style={[styles.item, { borderBottomColor: c.line, paddingVertical: 10 }]}>
        <View style={{ flex: 1 }}>
          <Txt v={id ? 'body' : 'name'} numberOfLines={2}>
            {title}
          </Txt>
          {about ? (
            <Txt v="note" soft>
              {about}
            </Txt>
          ) : null}
        </View>
        <View style={[styles.radio, { borderColor: on ? c.gold : c.line, backgroundColor: on ? c.gold : 'transparent' }]}>{on ? <Icon name="check" size={14} color={c.onGold} weight={3} /> : null}</View>
      </Pressable>
    );
  };
  return (
    <View accessibilityRole="radiogroup">
      {row(null, first)}
      {shown.map((x) => row(x.id, x))}
      {!more && all.length > shown.length ? <Button small variant="secondary" title={`All ${all.length}`} onPress={() => setMore(true)} style={{ alignSelf: 'flex-start', marginTop: 12 }} /> : null}
    </View>
  );
}

/** What there is to pick from, asked for once. */
function useChoices(ask: () => Promise<Choice[]>): Choice[] {
  const [all, setAll] = useState<Choice[]>([]);
  useEffect(() => {
    void ask().then(setAll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return all;
}

function Question({ x, change }: FieldsProps) {
  const all = useChoices(async () => {
    const b = await listQuestions();
    return [...b.inbox, ...b.researching, ...b.answered].sort((p, q) => q.created_at - p.created_at).map((q) => ({ id: q.id, title: q.text }));
  });
  return <Pick value={x.question} first={{ title: 'Your newest open question', about: 'Changes as you ask and answer' }} all={all} onChange={(question) => change({ question })} />;
}

function Note({ x, change }: FieldsProps) {
  // a recording nobody has written anything about has no words to show
  const all = useChoices(async () => (await listNotes()).sort((p, q) => q.created_at - p.created_at).map((n) => ({ id: n.id, title: noteName(n) })).filter((n) => n.title));
  return <Pick value={x.note} first={{ title: 'Your newest note', about: 'Changes as you write' }} all={all} onChange={(note) => change({ note })} />;
}

function PlanPick({ x, change }: FieldsProps) {
  const all = useChoices(async () =>
    (await listPlans()).map((p) => {
      const { next, day, days } = planStands(p);
      return { id: p.id, title: p.name, about: next ? `Day ${day} of ${days}` : 'Finished' };
    }),
  );
  return <Pick value={x.plan} first={{ title: 'The one you’re reading', about: all.length ? 'And the next, when it’s finished' : 'It shows here once you start one' }} all={all} onChange={(plan) => change({ plan })} />;
}

function Marks({ x, change }: FieldsProps) {
  const { c } = useTheme();
  const legend = useLegend();
  const shown = kindsShown(legend);
  // one that has been put away since can still be what this is set to
  const kinds = x.color && !shown.some((l) => l.key === x.color) ? [...shown, kindOf(legend, x.color)] : shown;
  const choice = (kind: ColorLegendEntry | null, name: string) => {
    const color = kind?.key ?? null;
    const on = x.color === color;
    return (
      <Press key={color ?? name} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={name} hitSlop={4} onPress={() => (haptic.pick(), change({ color }))} style={[styles.tag, { backgroundColor: on ? c.gold : c.fill, paddingLeft: kind ? 9 : 13 }]}>
        {kind ? <HighlightDot kind={kind} size={19} edge={on ? c.onGold : undefined} /> : null}
        <Txt v="label" color={on ? c.onGold : c.text}>
          {name}
        </Txt>
      </Press>
    );
  };
  return (
    <View accessibilityRole="radiogroup" style={styles.tags}>
      {choice(null, 'Every color')}
      {kinds.map((k) => choice(k, k.label))}
    </View>
  );
}

/** A word in its own letters, how it's said, and what it means. */
function Lettered({ word, say, means }: { word: string; say?: string; means?: string }) {
  const { c } = useTheme();
  // what it's written in, not what it's numbered: an agent could have sent either
  const greek = /[\u0370-\u03ff\u1f00-\u1fff]/.test(word);
  const { word: lemma, room } = hang(word, 24);
  return (
    <View style={{ flex: 1, paddingVertical: 6 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10 }}>
        <Text style={[room, { fontFamily: greek ? fonts.greek : fonts.hebrew, fontSize: greek ? 24 : 27, lineHeight: greek ? 34 : 42, color: c.text }]}>{lemma}</Text>
        {say ? (
          <Txt soft style={{ fontFamily: fonts.bodyItalic, flexShrink: 1 }}>
            {say}
          </Txt>
        ) : null}
      </View>
      {means ? <Txt v="small">{means}</Txt> : null}
    </View>
  );
}

function Word({ x, change, fresh }: FieldsProps) {
  const { c } = useTheme();
  const [q, setQ] = useState('');
  const translation = useSettings((s) => s.translation);
  const found = useLookUp(q, translation);
  const offered: Kin[] = found ? [...found.written, ...found.behind.filter((b) => !found.written.some((w) => w.strongs === b.strongs))].slice(0, 6) : [];
  const word = x.word;
  if (word) {
    return (
      <View style={[styles.item, { borderBottomColor: 'transparent' }]}>
        <Lettered word={word.word} say={word.say} means={word.means} />
        <Button small variant="secondary" title="Change" onPress={() => (setQ(''), change({ word: null }))} />
      </View>
    );
  }
  return (
    <>
      <TextField icon="search" value={q} onChangeText={setQ} autoFocus={fresh} autoCorrect={false} autoCapitalize="none" placeholder="An English word, like love" accessibilityLabel="Look for the Hebrew or Greek behind an English word" returnKeyType="search" />
      {offered.length ? (
        <View>
          {offered.map((k) => (
            <Pressable
              key={k.strongs}
              accessibilityRole="button"
              accessibilityLabel={`${isGreek(k.strongs) ? 'Greek' : 'Hebrew'}, ${k.translit}, ${k.means}`}
              onPress={() => (haptic.pick(), Keyboard.dismiss(), change({ word: { type: 'word', strongs: k.strongs, word: k.lemma, say: k.translit, means: k.means.slice(0, WIDGET_LIMITS.means) } }))}
              style={({ pressed }) => [styles.item, { borderBottomColor: c.line, backgroundColor: pressed ? c.fill : 'transparent' }]}
            >
              <Lettered word={k.lemma} say={k.translit} means={k.means} />
            </Pressable>
          ))}
        </View>
      ) : (
        <Txt v="note" soft accessibilityLiveRegion="polite" style={{ paddingHorizontal: 6 }}>
          {found ? `Nothing for “${q.trim()}”. Try a plainer form of it.` : 'Or type the word itself, in its own letters or ours.'}
        </Txt>
      )}
    </>
  );
}

function Cards({ x, change, settle: done, fresh }: FieldsProps) {
  const { c } = useTheme();
  const back = useRef<TextInputInstance>(null);
  const front = useRef<TextInputInstance>(null);
  return (
    <>
      {x.cards.length ? (
        <View>
          {x.cards.map((k, i) => (
            <View key={`${i} ${k.front}`} style={[styles.item, { borderBottomColor: c.line }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${k.front}. ${k.back}`} accessibilityHint="Changes this card" onPress={() => change(editCard(x, k))} style={{ flex: 1, paddingVertical: 8 }}>
                <Txt v="name">{k.front}</Txt>
                <Txt v="small" soft>
                  {k.back}
                </Txt>
              </Pressable>
              <RoundButton icon="close" label={`Remove ${k.front}`} onPress={() => change({ cards: x.cards.filter((o) => o !== k), problem: null })} />
            </View>
          ))}
        </View>
      ) : null}
      <TextField ref={front} value={x.front} onChangeText={(v) => change({ front: v, problem: null })} autoFocus={fresh} placeholder={x.cards.length ? 'Another front, for a card a day' : 'The side that shows'} accessibilityLabel={x.cards.length ? 'Front of another card. They take turns, one a day' : 'The side that shows'} maxLength={WIDGET_LIMITS.side} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => back.current?.focus()} />
      <TextField
        ref={back}
        value={x.back}
        onChangeText={(v) => change({ back: v, problem: null })}
        placeholder="The other side"
        accessibilityLabel="The other side"
        maxLength={WIDGET_LIMITS.side}
        returnKeyType="done"
        submitBehavior="submit"
        // on to the next card, or finished when there's nothing written
        onSubmitEditing={() => {
          if (!x.front.trim() && !x.back.trim()) return Keyboard.dismiss();
          done();
          if (x.back.trim()) front.current?.focus();
        }}
      />
      <Problem>{x.problem}</Problem>
      {x.cards.length > 1 || x.label ? <TextField value={x.label} onChangeText={(label) => change({ label })} placeholder="What they’re about (optional)" accessibilityLabel="What they’re about, optional" maxLength={WIDGET_LIMITS.label} returnKeyType="done" /> : null}
    </>
  );
}

function Buttons({ x, change, settle: done }: FieldsProps) {
  const { c } = useTheme();
  const [open, setOpen] = useState<number | null>(null);
  const edit = (i: number, next: Partial<DraftButton>) => change({ buttons: x.buttons.map((b, j) => (j === i ? { ...b, ...next } : b)), problem: null });
  const left = WIDGET_DOES.filter((d) => !x.buttons.some((b) => b.does === d));
  return (
    <>
      {x.buttons.length ? (
        <View>
          {x.buttons.map((b, i) => {
            const at = goesSomewhere(b) ? placeOf(b) : undefined;
            const name = buttonName({ does: b.does, name: b.name.trim() || undefined, at });
            return (
              <View key={i} style={{ borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: c.line }}>
                <View style={[styles.item, { borderBottomWidth: 0 }]}>
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === i }} accessibilityLabel={name} accessibilityHint={goesSomewhere(b) ? 'Changes its name and where it goes' : 'Changes its name'} onPress={() => setOpen(open === i ? null : i)} style={styles.does}>
                    <Icon name={DOES_ICONS[b.does]} size={20} />
                    <Txt style={{ flex: 1 }}>{name}</Txt>
                    <Icon name={open === i ? 'check' : 'pen'} size={16} color={c.text2} />
                  </Pressable>
                  <RoundButton icon="close" label={`Remove ${name}`} onPress={() => (setOpen(null), change({ buttons: x.buttons.filter((_, j) => j !== i), problem: null }))} />
                </View>
                {open === i ? (
                  <View style={{ gap: 8, paddingBottom: 12 }}>
                    {goesSomewhere(b) ? <TextField value={b.where} onChangeText={(where) => edit(i, { where })} onBlur={done} autoCorrect={false} placeholder="Where you stopped, or Psalm 23" accessibilityLabel="A passage. Without one, it’s where you stopped" returnKeyType="done" /> : null}
                    <TextField value={b.name} onChangeText={(called) => edit(i, { name: called })} placeholder={pressName({ does: b.does, at })} accessibilityLabel="What the button says" maxLength={WIDGET_LIMITS.buttonName} returnKeyType="done" />
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
      <Problem>{x.problem}</Problem>
      {x.buttons.length < WIDGET_LIMITS.buttons ? (
        <View style={styles.tags}>
          {left.map((d) => (
            <Press key={d} accessibilityLabel={`Add ${DOES_NAMES[d]}`} hitSlop={4} onPress={() => (haptic.pick(), change({ buttons: [...x.buttons, { does: d, name: '', where: '' }] }))} style={[styles.tag, { borderWidth: 1.5, borderColor: c.line }]}>
              <Icon name={DOES_ICONS[d]} size={16} />
              <Txt v="label">{DOES_NAMES[d]}</Txt>
            </Press>
          ))}
        </View>
      ) : (
        <Txt v="note" soft style={{ paddingHorizontal: 6 }}>
          Four is as many as fit.
        </Txt>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 14, paddingTop: 14, gap: 14 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 38 },
  blank: { borderWidth: 1.5, borderStyle: 'dashed', borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', padding: 16 },
  byline: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 30 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 36, borderRadius: 18, paddingHorizontal: 13 },
  switch: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6, minHeight: 44 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingLeft: 6, borderBottomWidth: StyleSheet.hairlineWidth * 2 },
  does: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 48, paddingVertical: 6 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  looks: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 },
  look: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  ring: { borderWidth: 2.5, borderRadius: radius.pill, padding: 3 },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  delete: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 16 },
});
