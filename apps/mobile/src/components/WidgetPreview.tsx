/**
 * A widget drawn in the app the way the phone will draw it, to scale. The real
 * ones are src/widgets/Mine.tsx and Mine.android.tsx: a widget runs apart from
 * the app and can't share these pieces, so a change to one belongs in the other.
 * Android's is plainer, and has a drawing of its own at the end.
 */
import React, { useState } from 'react';
import { ImageBackground, Platform, Pressable, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { DISC, DOES_ICONS, partsAt, PILL, WIDGET_BOX, WIDGET_MARGIN, type PerSize, type WidgetAct, type WidgetColors, type WidgetFace, type WidgetPart, type WidgetSize } from '@bible-cli/api-schema';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, type Palette } from '@/theme/tokens';
import { PLAIN_BUTTON, PLAIN_MARGIN, plainFace, plainFits } from '@/widgets/plain';
import { Icon, type IconName } from './Icon';

export const isNight = (c: Palette) => c.name === 'dark' || c.name === 'lifted';
const read = (size: number): TextStyle => ({ fontFamily: fonts.scripture, fontSize: size, lineHeight: size * 1.485 });
const speak = (size: number): TextStyle => ({ fontFamily: fonts.display, fontSize: size, lineHeight: size * 1.2 });
const say = (size: number): TextStyle => ({ fontFamily: fonts.body, fontSize: size, lineHeight: size * 1.25 });
const mono = (size: number): TextStyle => ({ fontFamily: fonts.plot, fontSize: size, lineHeight: size * 1.3 });

/** Greek and Hebrew are set in the faces we read them in. */
const lettered = (text: string, size: number): TextStyle =>
  /[\u0590-\u05ff]/.test(text) ? { fontFamily: fonts.hebrew, fontSize: size, lineHeight: size * 1.4 } : /[\u0370-\u03ff\u1f00-\u1fff]/.test(text) ? { fontFamily: fonts.scripture, fontSize: size, lineHeight: size * 1.35 } : speak(size);

function spokenPart(p: WidgetPart): string {
  const all = (...said: string[]) => said.filter(Boolean).join('. ');
  switch (p.kind) {
    case 'verse':
      return all(`${p.ref}${p.cover ? ', first letters only' : ''}`, p.text, p.mark && p.label);
    case 'list':
      return `${p.title ? `${p.title}: ` : ''}${p.items.join(', ')}`;
    case 'days':
      return `${p.big} ${p.line}`;
    case 'place':
      return all(p.top, p.big, p.line.replace('/', 'of'));
    case 'note':
      return all(p.title, p.text);
    case 'word':
      return all(p.say || p.word, p.means);
    case 'card':
      return all(p.label, p.sides[0]!.front);
    case 'buttons':
      return `Buttons: ${p.items.map((b) => all(b.name, b.line)).join(', ')}`;
    default:
      return p.text;
  }
}
/** The parts of a widget in words, for VoiceOver and TalkBack. */
export const spokenFace = (face: WidgetFace, most: number): string => face.parts.slice(0, most).map(spokenPart).join('. ');

/** A button on a widget: round with its picture, or with its name on it where there's room. */
function Control({ icon, name, c, k, quiet, across = DISC }: { icon: IconName; name?: string; c: WidgetColors; k: number; quiet?: boolean; across?: number }) {
  const [ground, glyph] = quiet ? [c.wash, c.ink] : [c.press, c.glyph];
  if (!name) {
    return (
      <View style={[styles.circle, { width: across * k, height: across * k, borderRadius: (across / 2) * k, backgroundColor: ground }]}>
        <Icon name={icon} size={across * 0.54 * k} color={glyph} solid={icon === 'play'} />
      </View>
    );
  }
  return (
    <View style={{ height: PILL * k, borderRadius: (PILL / 2) * k, paddingHorizontal: 13 * k, flexDirection: 'row', alignItems: 'center', gap: 6 * k, backgroundColor: ground }}>
      <Icon name={icon} size={16 * k} color={glyph} solid={icon === 'play'} />
      <Text allowFontScaling={false} style={[speak(15 * k), { color: quiet ? c.ink : c.onPress }]}>
        {name}
      </Text>
    </View>
  );
}

/** `live` lets you tick and uncover, as you can on the home screen. */
interface Drawing {
  face: WidgetFace;
  size: WidgetSize;
  width: number;
  live?: boolean;
}
export const WidgetPreview = (p: Drawing) => (Platform.OS === 'android' ? <Plain {...p} /> : <Full {...p} />);

function Full({ face, size, width, live }: Drawing) {
  const { c: theme } = useTheme();
  const c = isNight(theme) ? face.night : face.day;
  const [w, h] = WIDGET_BOX[size];
  const k = width / w;
  const parts = face.parts.slice(0, partsAt(size));
  const row = size === 'medium';
  return (
    <View
      accessible={!live}
      accessibilityLabel={live ? undefined : spokenFace(face, parts.length)}
      style={[styles.box, { width, height: h * k, borderRadius: 26 * k, padding: WIDGET_MARGIN * k, backgroundColor: c.ground, boxShadow: `0px 0px 0px 1px ${theme.line}`, flexDirection: row ? 'row' : 'column', gap: 11.5 * k }]}
    >
      {parts.map((p, n) => (
        <React.Fragment key={n}>
          {n ? <View style={{ backgroundColor: c.ink, opacity: 0.18, ...(row ? { width: k } : { height: k }) }} /> : null}
          <View style={styles.part}>
            <Part p={p} c={c} size={size} alone={parts.length === 1} k={k} live={!!live} />
          </View>
        </React.Fragment>
      ))}
    </View>
  );
}

function Part({ p, c, size, alone, k, live }: { p: WidgetPart; c: WidgetColors; size: WidgetSize; alone: boolean; k: number; live: boolean }) {
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState(0);
  const [ticked, setTicked] = useState<string[]>([]);
  const fixed = { allowFontScaling: false } as const;
  const named = alone && size !== 'small';
  const controls = ({ acts, acting }: { acts: WidgetAct[]; acting: PerSize }) => acts.slice(0, acting[size]).map((a, i) => <Control key={a.url} icon={DOES_ICONS[a.does]} name={named ? a.name : undefined} c={c} k={k} quiet={i > 0} />);
  if (p.kind === 'list') {
    const rows = p.rows[size];
    const room = rows * p.cols[size];
    const full = p.items.length > room;
    const order = full ? [...p.items.filter((i) => !ticked.includes(i)), ...p.items.filter((i) => ticked.includes(i))] : p.items;
    const shown = full ? order.slice(0, room - 1) : order;
    const line = (item: string) => {
      const done = ticked.includes(item);
      return (
        <Pressable
          key={item}
          disabled={!live}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: done }}
          accessibilityLabel={item}
          onPress={() => {
            haptic.pick();
            setTicked(done ? ticked.filter((t) => t !== item) : [...ticked, item]);
          }}
          style={{ height: 27 * k, flexDirection: 'row', alignItems: 'center', gap: 8 * k }}
        >
          <View style={[styles.circle, { width: 17 * k, height: 17 * k, borderRadius: 9 * k, borderWidth: 1.4 * k, borderColor: done ? c.strong : c.soft, backgroundColor: done ? c.strong : 'transparent' }]}>
            {done ? <Icon name="check" size={11 * k} color={c.ground} weight={3.4} /> : null}
          </View>
          <Text {...fixed} numberOfLines={1} style={[say(15 * k), { flex: 1, color: done ? c.soft : c.ink, textDecorationLine: done ? 'line-through' : 'none' }]}>
            {item}
          </Text>
        </Pressable>
      );
    };
    const more = full ? (
      <View style={{ height: 27 * k, justifyContent: 'center' }}>
        <Text {...fixed} style={[mono(12 * k), { color: c.soft }]}>{`+${p.items.length - shown.length} MORE`}</Text>
      </View>
    ) : null;
    return (
      <>
        {p.title ? (
          <Text {...fixed} numberOfLines={1} style={[speak(17 * k), { height: 24 * k, color: c.ink }]}>
            {p.title}
          </Text>
        ) : null}
        {p.cols[size] === 2 ? (
          <View style={{ flexDirection: 'row', gap: 16 * k }}>
            <View style={{ flex: 1 }}>{shown.slice(0, rows).map(line)}</View>
            <View style={{ flex: 1 }}>
              {shown.slice(rows).map(line)}
              {more}
            </View>
          </View>
        ) : (
          <>
            {shown.map(line)}
            {more}
          </>
        )}
      </>
    );
  }
  if (p.kind === 'days') {
    const large = (alone ? (size === 'large' ? 120 : 68) : 52) * (p.big === 'Today' ? 0.6 : 1);
    return (
      <>
        <Text {...fixed} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={[speak(large * k), { lineHeight: large * 1.05 * k, color: c.strong }]}>
          {p.big}
        </Text>
        <View style={styles.push} />
        <Text {...fixed} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} style={[speak((alone && size === 'large' ? 24 : 17) * k), { color: c.ink }]}>
          {p.line}
        </Text>
      </>
    );
  }
  if (p.kind === 'verse') {
    const at = p.fit[size];
    const hidden = !!p.cover && !open;
    const inside = (
      <>
        {at ? (
          <Text {...fixed} style={[read(at * k), { color: c.ink }]}>
            {hidden ? p.cover : p.text}
          </Text>
        ) : (
          <Text {...fixed} numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.6} style={[speak((alone && size !== 'small' ? 30 : 23) * k), { color: c.ink }]}>
            {p.ref}
          </Text>
        )}
        <View style={styles.push} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 * k }}>
          <Text {...fixed} numberOfLines={1} style={[mono(12 * k), { flex: 1, color: c.soft }]}>
            {at ? p.ref : p.label}
          </Text>
          {p.mark ? <View style={{ width: 10 * k, height: 10 * k, borderRadius: 5 * k, backgroundColor: p.mark }} /> : null}
          {at && p.label && size !== 'small' && alone ? (
            <Text {...fixed} numberOfLines={1} style={[say(13 * k), { color: c.soft }]}>
              {p.label}
            </Text>
          ) : null}
          {!at ? <Control icon={DOES_ICONS.read} name={named ? 'Read' : undefined} c={c} k={k} /> : !p.cover ? controls(p) : p.acting[size] ? <Control icon={hidden ? 'eye' : 'eyeOff'} name={named ? (hidden ? 'Show it' : 'Cover it') : undefined} c={c} k={k} /> : <Icon name={hidden ? 'eye' : 'eyeOff'} size={15 * k} color={c.soft} />}
        </View>
      </>
    );
    if (!live || !at || !p.cover) return inside;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={hidden ? `${p.ref}, covered. Show it` : `${p.ref}. ${p.text} Cover it`}
        onPress={() => {
          haptic.pick();
          setOpen(hidden);
        }}
        style={{ flex: 1 }}
      >
        {inside}
      </Pressable>
    );
  }
  if (p.kind === 'place') {
    return (
      <>
        <Text {...fixed} numberOfLines={1} style={[say(13 * k), { color: c.soft }]}>
          {p.top}
        </Text>
        <Text {...fixed} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6} style={[speak((!named ? 23 : size === 'large' ? 44 : 30) * k), { color: c.ink, marginTop: 2 * k }]}>
          {p.big}
        </Text>
        <View style={styles.push} />
        {p.share >= 0 ? (
          <View style={{ height: 4 * k, borderRadius: 2 * k, marginBottom: 7 * k, overflow: 'hidden', backgroundColor: `${c.ink}2e` }}>
            <View style={{ height: 4 * k, borderRadius: 2 * k, width: `${p.share * 100}%`, backgroundColor: c.fill }} />
          </View>
        ) : null}
        <View style={[styles.foot, { gap: 8 * k }]}>
          <Text {...fixed} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[mono(12 * k), { flex: 1, color: c.soft }]}>
            {p.line.toUpperCase()}
          </Text>
          {controls(p)}
        </View>
      </>
    );
  }
  if (p.kind === 'note') {
    return (
      <>
        {p.title ? (
          <Text {...fixed} numberOfLines={2} style={[speak(17 * k), { color: c.ink, marginBottom: 4 * k }]}>
            {p.title}
          </Text>
        ) : null}
        <Text {...fixed} numberOfLines={p.rows[size]} style={[say(p.fit[size] * k), { lineHeight: p.fit[size] * 1.36 * k, color: c.ink }]}>
          {p.text}
        </Text>
        <View style={styles.push} />
        {p.acting[size] ? <View style={[styles.foot, { justifyContent: 'flex-end' }]}>{controls(p)}</View> : null}
      </>
    );
  }
  if (p.kind === 'word') {
    return (
      <>
        <Text {...fixed} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={[lettered(p.word, p.fit[size] * k), { color: c.ink, writingDirection: 'ltr' }]}>
          {p.word}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 9 * k }}>
          {p.say ? (
            <Text {...fixed} numberOfLines={1} style={[say(13 * k), { color: c.soft }]}>
              {p.say}
            </Text>
          ) : null}
          {named ? (
            <Text {...fixed} numberOfLines={1} style={[mono(12 * k), { flexShrink: 1, color: c.soft }]}>
              {p.line.toUpperCase()}
            </Text>
          ) : null}
        </View>
        <View style={styles.push} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 * k }}>
          <Text {...fixed} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} style={[speak(17 * k), { flex: 1, color: c.ink }]}>
            {p.means}
          </Text>
          {controls(p)}
        </View>
      </>
    );
  }
  if (p.kind === 'card') {
    const { front, back, fit, backFit } = p.sides[card % p.sides.length]!;
    const side = open ? back : front;
    const many = p.sides.length > 1;
    const under = many && (named || !p.label) ? [p.label, `${(card % p.sides.length) + 1} of ${p.sides.length}`].filter(Boolean).join(' · ') : p.label;
    const turn = () => {
      haptic.pick();
      setOpen(!open);
    };
    const next = () => {
      haptic.pick();
      setOpen(false);
      setCard(card + 1);
    };
    return (
      <>
        <Pressable disabled={!live} accessibilityRole="button" accessibilityLabel={`${side}. ${open ? 'Turn it back' : 'Turn it over'}`} onPress={turn} style={{ flex: 1 }}>
          <Text {...fixed} numberOfLines={side.includes(' ') ? 12 : 1} adjustsFontSizeToFit minimumFontScale={0.7} style={[lettered(side, ((open ? backFit : fit)[size] || 14) * k), { color: c.ink }]}>
            {side}
          </Text>
        </Pressable>
        <View style={[styles.foot, { gap: 7 * k }]}>
          <Text {...fixed} numberOfLines={1} style={[say(13 * k), { flex: 1, color: c.soft }]}>
            {under}
          </Text>
          <Pressable disabled={!live} hitSlop={6} accessible={false} onPress={turn}>
            {p.acting[size] ? <Control icon="inStep" name={named ? (open ? 'Turn back' : 'Turn over') : undefined} c={c} k={k} /> : <Icon name={open ? 'eyeOff' : 'eye'} size={15 * k} color={c.soft} />}
          </Pressable>
          {many && p.acting[size] ? (
            <Pressable disabled={!live} hitSlop={6} accessibilityRole="button" accessibilityLabel="The next card" onPress={next}>
              <Control icon="right" c={c} k={k} quiet across={named ? PILL : DISC} />
            </Pressable>
          ) : null}
        </View>
      </>
    );
  }
  if (p.kind === 'buttons') {
    const tall = !!p.tall[size];
    const cols = p.cols[size];
    const shown = p.items.slice(0, p.shown[size]);
    const only = alone && shown.length === 1;
    const large = named && size === 'large';
    const at = only ? (size === 'small' ? 20 : large ? 34 : 25) : large ? 18 : 15;
    return (
      <View style={{ flex: 1, gap: 8 * k }}>
        {Array.from({ length: Math.ceil(shown.length / cols) }, (_, r) => (
          <View key={r} style={{ flex: 1, flexDirection: 'row', gap: 8 * k }}>
            {shown.slice(r * cols, (r + 1) * cols).map((b, i) => {
              const line = p.lined[size] ? b.line : '';
              return (
                <View
                  key={i}
                  style={[
                    styles.cell,
                    { borderRadius: 16 * k },
                    only ? null : { backgroundColor: c.wash },
                    only || tall ? { padding: only ? 0 : (large ? 15 : 11) * k, justifyContent: 'space-between' } : { paddingHorizontal: (large ? 15 : 9) * k, flexDirection: 'row', alignItems: 'center', gap: (large ? 13 : 8) * k },
                  ]}
                >
                  <Control icon={DOES_ICONS[b.does]} c={c} k={k} across={p.disc[size]} />
                  <View style={{ flexShrink: 1 }}>
                    <Text {...fixed} numberOfLines={line && !tall && !only ? 1 : 2} adjustsFontSizeToFit minimumFontScale={0.75} style={[speak(at * k), { color: c.ink }]}>
                      {b.name}
                    </Text>
                    {line ? (
                      <Text {...fixed} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[say((large ? 14 : 12.5) * k), { color: c.soft }]}>
                        {line}
                      </Text>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        ))}
      </View>
    );
  }
  const at = p.fit[size];
  const foot = p.kind === 'words' ? p.by : p.line;
  return (
    <>
      <Text {...fixed} numberOfLines={at || (size === 'large' && alone) ? 12 : 5} style={[speak((at || 14) * k), { color: c.ink }]}>
        {p.text}
      </Text>
      <View style={styles.push} />
      <View style={[styles.foot, { gap: 8 * k }]}>
        <Text {...fixed} numberOfLines={1} style={[say(13 * k), { flex: 1, color: c.soft }]}>
          {foot}
        </Text>
        {p.kind === 'question' ? controls(p) : null}
      </View>
    </>
  );
}

/** Under the clock on the lock screen, where the phone draws everything in one color over your wallpaper. */
export function LockPreview({ face, width }: { face: WidgetFace; width: number }) {
  const [w, h] = WIDGET_BOX.medium;
  const k = width / w;
  const p = face.parts[0]!;
  let [head, main, foot, long] = ['', '', '', ''];
  if (p.kind === 'verse') {
    const text = p.cover || p.text;
    if (text && text.length <= 95) [long, foot] = [text, p.ref];
    else [head, main] = [p.label || (p.cover ? 'Say it from memory' : face.name === p.ref ? '' : face.name), p.ref];
  } else if (p.kind === 'days') [main, foot] = [p.big, p.line];
  else if (p.kind === 'list') [head, main, foot] = [p.title || face.name, p.items[0]!, p.items.length > 1 ? `${p.items.length - 1} more` : ''];
  else if (p.kind === 'place') [head, main, foot] = [p.top, p.big, p.line];
  else if (p.kind === 'note') [head, long] = [p.title, p.text];
  else if (p.kind === 'word') [head, main, foot] = [p.say, p.word, p.means];
  else if (p.kind === 'card') [head, long] = [p.label, p.sides[0]!.front];
  else if (p.kind === 'buttons') [main, foot] = [p.items[0]!.name, p.items[0]!.line];
  else long = p.text;
  const ink = { color: '#fff' };
  const fixed = { allowFontScaling: false } as const;
  return (
    <ImageBackground source={require('../../assets/widget/night.jpg')} accessible accessibilityLabel={`On the lock screen: ${[head, main, long, foot].filter(Boolean).join('. ')}`} style={[styles.lock, { width, height: h * k }]} imageStyle={{ borderRadius: 26 * k }}>
      <View style={{ width: 172 * k, gap: k }}>
        {head ? <Text {...fixed} numberOfLines={1} style={[say(13 * k), ink]}>{head}</Text> : null}
        {long ? <Text {...fixed} numberOfLines={foot || head ? 3 : 4} adjustsFontSizeToFit minimumFontScale={0.75} style={[say(13 * k), ink]}>{long}</Text> : null}
        {main ? <Text {...fixed} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[p.kind === 'word' ? lettered(main, 26 * k) : speak((p.kind === 'days' ? 30 : 19) * k), ink]}>{main}</Text> : null}
        {foot ? <Text {...fixed} numberOfLines={1} style={[p.kind === 'days' ? say(13 * k) : speak(12 * k), ink]}>{foot}</Text> : null}
      </View>
    </ImageBackground>
  );
}

/** Android's: one part, in the phone's own typeface. What there's no room for is reached by scrolling, so here it runs off the end. */
function Plain({ face, size, width }: Drawing) {
  const { c: theme } = useTheme();
  const p = plainFace(face);
  const c = isNight(theme) ? p.night : p.day;
  const [w, h] = WIDGET_BOX[size];
  const k = width / w;
  const fixed = { allowFontScaling: false } as const;
  const type = (points: number, color: string, weight: '400' | '500'): TextStyle => ({ fontSize: points * k, lineHeight: points * 1.28 * k, color, fontWeight: weight });
  const more = !plainFits(p, size === 'small' ? 'small' : 'medium');
  return (
    <View
      accessible
      accessibilityLabel={spokenFace(face, 1)}
      style={[styles.box, { width, height: h * k, borderRadius: 24 * k, padding: PLAIN_MARGIN * k, paddingBottom: more ? 0 : PLAIN_MARGIN * k, backgroundColor: c.ground, boxShadow: `0px 0px 0px 1px ${theme.line}` }]}
    >
      {p.title ? <Text {...fixed} numberOfLines={1} style={type(17, c.ink, '500')}>{p.title}</Text> : null}
      {p.items.map((i, n) =>
        p.urls[n] ? (
          <View key={n} style={{ height: PLAIN_BUTTON * k, borderRadius: 14 * k, marginVertical: 3 * k, paddingHorizontal: 12 * k, justifyContent: 'center', backgroundColor: c.wash }}>
            <Text {...fixed} numberOfLines={1} style={type(15, c.ink, '500')}>{i}</Text>
          </View>
        ) : (
          <Text key={n} {...fixed} style={[type(15, c.ink, '400'), { marginVertical: 3 * k }]}>{i}</Text>
        ),
      )}
      {p.text ? <Text {...fixed} style={type(p.size, p.strong ? c.strong : c.ink, p.light ? '400' : '500')}>{p.text}</Text> : null}
      <View style={more ? { height: 10 * k } : styles.push} />
      {p.foot ? <Text {...fixed} numberOfLines={more ? undefined : 2} style={type(13, c.soft, '500')}>{p.foot}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderCurve: 'continuous', overflow: 'hidden' },
  part: { flex: 1, minWidth: 0, minHeight: 0 },
  push: { flex: 1 },
  foot: { flexDirection: 'row', alignItems: 'center' },
  cell: { flex: 1, minWidth: 0, borderCurve: 'continuous' },
  circle: { alignItems: 'center', justifyContent: 'center' },
  lock: { alignItems: 'center', justifyContent: 'center' },
});
