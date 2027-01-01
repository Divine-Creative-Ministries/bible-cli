/**
 * The widgets you've made, or asked your AI to make. There's one kind, and
 * holding it chooses which design it shows. What each part says, and how large,
 * is worked out ahead of time (drawWidget), so this only puts it down. A tick, an
 * uncovered verse or a card you've turned over lasts until midnight, when the next day's entry begins
 * without it. Everything it needs is inside the function or comes in as props,
 * because a widget runs apart from the app.
 */
import { Button, HStack, Image, Link, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { accessibilityElement, accessibilityHidden, accessibilityLabel, background, buttonStyle, containerBackground, contentShape, fixedSize, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, padding, progressViewStyle, shapes, strikethrough, tint, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { ComponentProps } from 'react';
import type { WidgetAct, WidgetPart } from '@bible-cli/api-schema';
import type { MineChoice, MineProps } from './types';

/** Apple's name for one. */
type Picture = NonNullable<ComponentProps<typeof Image>['systemName']>;

const Mine = (props: MineProps, env: WidgetEnvironment<MineChoice>) => {
  'widget';
  const family = env.widgetFamily;
  const lock = family === 'accessoryRectangular';
  const size = family === 'systemLarge' ? 'large' : family === 'systemMedium' ? 'medium' : 'small';
  const night = env.colorScheme === 'dark';
  // a tinted home screen keeps shapes and drops colors, so there a filled button would hide its own words
  const tinted = env.widgetRenderingMode === 'accented' || env.widgetRenderingMode === 'vibrant';
  const asked = env.configuration?.show ?? '';
  // one you've since deleted makes way for the newest
  const chosen = props.standIns[asked] ?? asked;
  const id = props.faces[chosen] ? chosen : props.newest;
  const face = props.faces[id];
  const speak = (at: number) => font({ family: 'CompassSansMedium', size: at });
  const say = (at: number) => font({ family: 'Figtree-Regular', size: at });
  const mono = (at: number) => font({ family: 'PlotMonoRegular', size: at });

  if (!face) {
    const paint = (color: string) => (lock ? [] : [foregroundStyle(color)]);
    const ink = night ? '#f3ecdd' : '#12131c';
    return (
      <VStack
        alignment="leading"
        spacing={4}
        modifiers={[containerBackground(lock ? '#00000000' : night ? '#12131c' : '#f3ecdd', 'widget'), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: lock ? 'leading' : 'bottomLeading' }), accessibilityElement('combine'), widgetURL('biblecli://my-widgets')]}
      >
        <Text modifiers={[speak(lock ? 17 : 21), ...paint(ink), lineLimit(1), minimumScaleFactor(0.7)]}>My widget</Text>
        <Text modifiers={[say(13), ...paint(`${ink}a6`), lineLimit(3), minimumScaleFactor(0.8)]}>Make one in the app and it shows here</Text>
      </VStack>
    );
  }

  const c = night ? face.night : face.day;
  const edit = `biblecli://my-widget?id=${id}`;
  const urlOf = (p: WidgetPart) => (p.kind === 'buttons' ? p.items[0]!.url : 'url' in p ? p.url : edit);
  /** Greek and Hebrew are set in the faces we read them in. */
  const lettered = (text: string, at: number) => (/[\u0590-\u05ff]/.test(text) ? font({ family: 'NotoSerifHebrew-Regular', size: at }) : /[\u0370-\u03ff\u1f00-\u1fff]/.test(text) ? font({ family: 'Literata-Regular', size: at }) : speak(at));
  // what can be pressed is a solid shape with its picture on it
  const press = { main: tinted ? '#ffffff33' : c.press, words: tinted ? c.ink : c.onPress, glyph: tinted ? c.ink : c.glyph, quiet: tinted ? '#ffffff1f' : c.wash };
  const symbol = { read: 'book.fill', listen: 'play.fill', note: 'square.and.pencil', record: 'mic.fill', ask: 'questionmark.bubble', search: 'magnifyingglass', lexicon: 'character.book.closed', plans: 'checkmark.circle', journal: 'book.closed', questions: 'list.bullet' } as const;
  const disc = (picture: Picture, main: boolean, across = 28) => (
    <Image systemName={picture} size={across * 0.46} color={main ? press.glyph : c.ink} modifiers={[frame({ width: across, height: across }), background(main ? press.main : press.quiet, shapes.circle())]} />
  );
  const pill = (picture: Picture, name: string, main: boolean) => (
    <HStack spacing={6} modifiers={[padding({ horizontal: 13 }), frame({ height: 32 }), background(main ? press.main : press.quiet, shapes.capsule())]}>
      <Image systemName={picture} size={13} color={main ? press.glyph : c.ink} />
      <Text modifiers={[speak(15), foregroundStyle(main ? press.words : c.ink), lineLimit(1), fixedSize({ horizontal: true, vertical: false })]}>{name}</Text>
    </HStack>
  );
  const ticked = props.ticked[id] ?? [];
  const open = props.open[id] ?? [];
  const tick = (item: string) => () => ({ ticked: { ...props.ticked, [id]: ticked.includes(item) ? ticked.filter((t) => t !== item) : [...ticked, item] } });
  const uncover = (n: number) => () => ({ open: { ...props.open, [id]: open.includes(n) ? open.filter((o) => o !== n) : [...open, n] } });
  /** Which of its cards a part is on. */
  const moved = props.moved?.[id] ?? [];
  const cardOf = (p: Extract<WidgetPart, { kind: 'card' }>, n: number) => (moved[n] ?? 0) % p.sides.length;
  const next = (n: number) => () => ({ moved: { ...props.moved, [id]: Array.from({ length: Math.max(moved.length, n + 1) }, (_, i) => (moved[i] ?? 0) + (i === n ? 1 : 0)) }, open: { ...props.open, [id]: open.filter((o) => o !== n) } });

  if (lock) {
    const root = [containerBackground('#00000000', 'widget'), frame({ maxWidth: Infinity, alignment: 'leading' as const }), widgetURL(urlOf(face.parts[0]!))];
    const p = face.parts[0]!;
    let head = '';
    let main = '';
    let foot = '';
    let long = '';
    if (p.kind === 'verse') {
      const text = p.cover && !open.includes(0) ? p.cover : p.text;
      if (text && text.length <= 95) {
        long = text;
        foot = p.ref;
      } else {
        head = p.label || (p.cover ? 'Say it from memory' : face.name === p.ref ? '' : face.name);
        main = p.ref;
      }
    } else if (p.kind === 'words') long = p.text;
    else if (p.kind === 'question') long = p.text;
    else if (p.kind === 'days') {
      main = p.big;
      foot = p.line;
    } else if (p.kind === 'place') {
      head = p.top;
      main = p.big;
      foot = p.line;
    } else if (p.kind === 'note') {
      head = p.title;
      long = p.text;
    } else if (p.kind === 'word') {
      head = p.say;
      main = p.word;
      foot = p.means;
    } else if (p.kind === 'card') {
      head = p.label;
      const card = p.sides[cardOf(p, 0)]!;
      long = open.includes(0) ? card.back : card.front;
    } else if (p.kind === 'buttons') {
      main = p.items[0]!.name;
      foot = p.items[0]!.line;
    } else {
      const left = p.items.filter((i) => !ticked.includes(i));
      head = p.title || face.name;
      main = left[0] ?? 'All done';
      foot = left.length > 1 ? `${left.length - 1} more` : '';
    }
    return (
      <VStack alignment="leading" spacing={1} modifiers={[...root, accessibilityElement('combine')]}>
        {head ? <Text modifiers={[say(13), lineLimit(1), minimumScaleFactor(0.8)]}>{head}</Text> : null}
        {long ? <Text modifiers={[say(13), lineLimit(foot || head ? 3 : 4), minimumScaleFactor(0.75)]}>{long}</Text> : null}
        {main ? <Text modifiers={[p.kind === 'word' ? lettered(main, 26) : speak(p.kind === 'days' ? 30 : 19), lineLimit(1), minimumScaleFactor(0.6)]}>{main}</Text> : null}
        {foot ? <Text modifiers={[p.kind === 'days' ? say(13) : speak(12), lineLimit(1), minimumScaleFactor(0.7)]}>{foot}</Text> : null}
      </VStack>
    );
  }

  const parts = face.parts.slice(0, size === 'large' ? 3 : size === 'medium' ? 2 : 1);
  const alone = parts.length === 1;
  /** By itself on a wider one, a button has room for its name. */
  const named = alone && size !== 'small';
  const control = (picture: Picture, name: string, main: boolean) => (named ? pill(picture, name, main) : disc(picture, main));
  /** What can be pressed on a part. A round one stands for the whole part, which goes to the same place; ones with names each go to their own. */
  const controls = (p: { acts?: WidgetAct[]; acting?: Record<string, number> }) =>
    (p.acts ?? []).slice(0, p.acting?.[size] ?? 0).map((a, i) =>
      named ? (
        <Link key={a.url} destination={a.url} modifiers={[accessibilityLabel(a.name)]}>
          {control(symbol[a.does], a.name, !i)}
        </Link>
      ) : (
        <HStack key={a.url} modifiers={[accessibilityHidden(true)]}>{control(symbol[a.does], a.name, true)}</HStack>
      ),
    );
  /** It's read out as one thing, unless there are buttons in it to find. */
  const together = (p: { acting?: Record<string, number> }) => (named && p.acting?.[size] ? [] : [accessibilityElement('combine' as const)]);
  const fill = frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'topLeading' });

  const draw = (p: WidgetPart, n: number) => {
    if (p.kind === 'list') {
      const rows = p.rows[size];
      const cols = p.cols[size];
      const room = rows * cols;
      const full = p.items.length > room;
      // when there isn't room for everyone, whoever's left comes up as you go
      const order = full ? [...p.items.filter((i) => !ticked.includes(i)), ...p.items.filter((i) => ticked.includes(i))] : p.items;
      const shown = full ? order.slice(0, room - 1) : order;
      const row = (item: string) => {
        const done = ticked.includes(item);
        return (
          <Button key={item} target={`tick-${n}-${item}`} onPress={tick(item)} modifiers={[buttonStyle('plain'), accessibilityLabel(done ? `${item}, done` : item)]}>
            <HStack spacing={8} modifiers={[frame({ minHeight: 27, maxHeight: 27, maxWidth: Infinity, alignment: 'leading' }), contentShape(shapes.rectangle())]}>
              <Image systemName={done ? 'checkmark.circle.fill' : 'circle'} size={17} color={done ? c.strong : c.soft} />
              <Text modifiers={[say(15), foregroundStyle(done ? c.soft : c.ink), strikethrough({ isActive: done, pattern: 'solid' }), lineLimit(1), minimumScaleFactor(0.75)]}>{item}</Text>
              <Spacer minLength={0} />
            </HStack>
          </Button>
        );
      };
      const more = <Text modifiers={[mono(12), foregroundStyle(c.soft), frame({ height: 27, alignment: 'leading' })]}>{`+${p.items.length - shown.length} MORE`}</Text>;
      return (
        <VStack alignment="leading" spacing={0} modifiers={[fill]}>
          {p.title ? <Text modifiers={[speak(17), foregroundStyle(c.ink), frame({ height: 24, alignment: 'topLeading' }), lineLimit(1), minimumScaleFactor(0.7)]}>{p.title}</Text> : null}
          {cols === 2 ? (
            <HStack alignment="top" spacing={16}>
              <VStack alignment="leading" spacing={0} modifiers={[frame({ maxWidth: Infinity, alignment: 'topLeading' })]}>
                {shown.slice(0, rows).map(row)}
              </VStack>
              <VStack alignment="leading" spacing={0} modifiers={[frame({ maxWidth: Infinity, alignment: 'topLeading' })]}>
                {shown.slice(rows).map(row)}
                {full ? more : null}
              </VStack>
            </HStack>
          ) : (
            <>
              {shown.map(row)}
              {full ? more : null}
            </>
          )}
          <Spacer minLength={0} />
        </VStack>
      );
    }
    if (p.kind === 'days') {
      const word = p.big === 'Today';
      const large = alone ? (size === 'large' ? 120 : 68) : 52;
      return (
        <VStack alignment="leading" spacing={0} modifiers={[fill, accessibilityElement('combine')]}>
          <Text modifiers={[speak(word ? large * 0.6 : large), foregroundStyle(c.strong), lineLimit(1), minimumScaleFactor(0.5)]}>{p.big}</Text>
          <Spacer minLength={0} />
          <Text modifiers={[speak(alone && size === 'large' ? 24 : 17), foregroundStyle(c.ink), lineLimit(2), minimumScaleFactor(0.7)]}>{p.line}</Text>
        </VStack>
      );
    }
    if (p.kind === 'verse') {
      const at = p.fit[size];
      const hidden = !!p.cover && !open.includes(n);
      const words = at ? (
        <Text modifiers={[font({ family: 'Literata-Regular', size: at }), foregroundStyle(c.ink), lineLimit(18), minimumScaleFactor(0.8)]}>{hidden ? p.cover : p.text}</Text>
      ) : (
        <Text modifiers={[speak(alone && size !== 'small' ? 30 : 23), foregroundStyle(c.ink), lineLimit(3), minimumScaleFactor(0.6)]}>{p.ref}</Text>
      );
      const under = (
        <>
          <Text modifiers={[mono(12), foregroundStyle(c.soft), lineLimit(1), minimumScaleFactor(0.6)]}>{at ? p.ref.toUpperCase() : p.label.toUpperCase()}</Text>
          <Spacer minLength={0} />
          {p.mark ? <Image systemName="circle.fill" size={10} color={p.mark} /> : null}
          {at && p.label && named ? <Text modifiers={[say(13), foregroundStyle(c.soft), lineLimit(1)]}>{p.label}</Text> : null}
        </>
      );
      if (!at || !p.cover) {
        return (
          <VStack alignment="leading" spacing={4} modifiers={[fill, ...together(p)]}>
            {words}
            <Spacer minLength={0} />
            <HStack spacing={8}>
              {under}
              {/* with no room for the words, reading them is what's left to do */}
              {at ? controls(p) : controls({ acts: [{ does: 'read', name: 'Read', url: p.url }], acting: { [size]: 1 } })}
            </HStack>
          </VStack>
        );
      }
      return (
        <Button target={`open-${n}`} onPress={uncover(n)} modifiers={[buttonStyle('plain'), accessibilityLabel(hidden ? `${p.ref}, covered. Say it from memory, then press to check.` : `${p.ref}. ${p.text} Press to cover it.`)]}>
          <VStack alignment="leading" spacing={4} modifiers={[fill, contentShape(shapes.rectangle())]}>
            {words}
            <Spacer minLength={0} />
            <HStack spacing={8}>
              {under}
              {p.acting?.[size] ? control(hidden ? 'eye' : 'eye.slash', hidden ? 'Show it' : 'Cover it', true) : <Image systemName={hidden ? 'eye' : 'eye.slash'} size={13} color={c.soft} />}
            </HStack>
          </VStack>
        </Button>
      );
    }
    if (p.kind === 'place') {
      return (
        <VStack alignment="leading" spacing={0} modifiers={[fill, ...together(p)]}>
          <Text modifiers={[say(13), foregroundStyle(c.soft), lineLimit(1), minimumScaleFactor(0.8)]}>{p.top}</Text>
          <Text modifiers={[speak(!named ? 23 : size === 'large' ? 44 : 30), foregroundStyle(c.ink), lineLimit(2), minimumScaleFactor(0.6), padding({ top: 2 })]}>{p.big}</Text>
          <Spacer minLength={0} />
          {p.share >= 0 ? <ProgressView value={p.share} modifiers={[progressViewStyle('linear'), tint(c.fill), padding({ bottom: 7 }), accessibilityLabel('How far along you are')]} /> : null}
          <HStack spacing={8}>
            <Text modifiers={[mono(12), foregroundStyle(c.soft), lineLimit(1), minimumScaleFactor(0.7)]}>{p.line.toUpperCase()}</Text>
            <Spacer minLength={0} />
            {controls(p)}
          </HStack>
        </VStack>
      );
    }
    if (p.kind === 'note') {
      return (
        <VStack alignment="leading" spacing={4} modifiers={[fill, ...together(p)]}>
          {p.title ? <Text modifiers={[speak(17), foregroundStyle(c.ink), lineLimit(2)]}>{p.title}</Text> : null}
          <Text modifiers={[say(p.fit[size]), foregroundStyle(c.ink), lineLimit(p.rows[size])]}>{p.text}</Text>
          <Spacer minLength={0} />
          {p.acting[size] ? (
            <HStack>
              <Spacer minLength={0} />
              {controls(p)}
            </HStack>
          ) : null}
        </VStack>
      );
    }
    if (p.kind === 'word') {
      return (
        <VStack alignment="leading" spacing={0} modifiers={[fill, ...together(p)]}>
          <Text modifiers={[lettered(p.word, p.fit[size]), foregroundStyle(c.ink), lineLimit(1), minimumScaleFactor(0.5)]}>{p.word}</Text>
          <HStack alignment="firstTextBaseline" spacing={9}>
            {p.say ? <Text modifiers={[say(13), foregroundStyle(c.soft), lineLimit(1)]}>{p.say}</Text> : null}
            {named ? <Text modifiers={[mono(12), foregroundStyle(c.soft), lineLimit(1), minimumScaleFactor(0.7)]}>{p.line.toUpperCase()}</Text> : null}
          </HStack>
          <Spacer minLength={0} />
          <HStack alignment="bottom" spacing={10}>
            <Text modifiers={[speak(17), foregroundStyle(c.ink), lineLimit(2), minimumScaleFactor(0.7)]}>{p.means}</Text>
            <Spacer minLength={0} />
            {controls(p)}
          </HStack>
        </VStack>
      );
    }
    if (p.kind === 'card') {
      const turned = open.includes(n);
      const on = cardOf(p, n);
      const card = p.sides[on]!;
      const side = turned ? card.back : card.front;
      const many = p.sides.length > 1;
      const under = many && (named || !p.label) ? [p.label, `${on + 1} of ${p.sides.length}`].filter(Boolean).join(' · ') : p.label;
      const spoken = accessibilityLabel(turned ? `${side}. Press to turn it back.` : `${side}. Press to turn it over.`);
      const face = (
        <Text modifiers={[lettered(side, (turned ? card.backFit : card.fit)[size] || 14), foregroundStyle(c.ink), lineLimit(side.includes(' ') ? 12 : 1), minimumScaleFactor(0.7), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'topLeading' }), contentShape(shapes.rectangle())]}>{side}</Text>
      );
      return (
        <VStack alignment="leading" spacing={4} modifiers={[fill]}>
          <Button target={`open-${n}`} onPress={uncover(n)} modifiers={[buttonStyle('plain'), spoken]}>{face}</Button>
          <HStack spacing={7}>
            <Text modifiers={[say(13), foregroundStyle(c.soft), lineLimit(1), minimumScaleFactor(0.7)]}>{under}</Text>
            <Spacer minLength={0} />
            <Button target={`turn-${n}`} onPress={uncover(n)} modifiers={[buttonStyle('plain'), accessibilityHidden(true)]}>
              {p.acting[size] ? control('arrow.left.arrow.right', turned ? 'Turn back' : 'Turn over', true) : <Image systemName={turned ? 'eye.slash' : 'eye'} size={13} color={c.soft} />}
            </Button>
            {many && p.acting[size] ? (
              <Button target={`next-${n}`} onPress={next(n)} modifiers={[buttonStyle('plain'), accessibilityLabel('The next card')]}>{disc('chevron.right', false, named ? 32 : 28)}</Button>
            ) : null}
          </HStack>
        </VStack>
      );
    }
    if (p.kind === 'buttons') {
      const tall = !!p.tall[size];
      const cols = p.cols[size];
      const shown = p.items.slice(0, p.shown[size]);
      // one by itself is the whole widget, wherever it's pressed
      const only = alone && shown.length === 1;
      const large = named && size === 'large';
      const at = only ? (size === 'small' ? 20 : large ? 34 : 25) : large ? 18 : 15;
      const cell = (b: (typeof shown)[number], i: number) => {
        const line = p.lined[size] ? b.line : '';
        const words = (
          <VStack alignment="leading" spacing={0}>
            <Text modifiers={[speak(at), foregroundStyle(c.ink), lineLimit(line && !tall ? 1 : 2), minimumScaleFactor(0.75)]}>{b.name}</Text>
            {line ? <Text modifiers={[say(large ? 14 : 12.5), foregroundStyle(c.soft), lineLimit(1), minimumScaleFactor(0.8)]}>{line}</Text> : null}
          </VStack>
        );
        const look = [frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: only || tall ? ('topLeading' as const) : ('leading' as const) }), ...(only ? [] : [background(press.quiet, shapes.roundedRectangle({ cornerRadius: 16 }))]), accessibilityElement('combine' as const)];
        const own = only || tall ? (
          <VStack key={`${i}`} alignment="leading" spacing={0} modifiers={[padding({ all: only ? 0 : large ? 15 : 11 }), ...look]}>
            {disc(symbol[b.does], true, p.disc[size])}
            <Spacer minLength={0} />
            {words}
          </VStack>
        ) : (
          <HStack key={`${i}`} spacing={large ? 13 : 8} modifiers={[padding({ horizontal: large ? 15 : 9 }), ...look]}>
            {disc(symbol[b.does], true, p.disc[size])}
            {words}
            <Spacer minLength={0} />
          </HStack>
        );
        return only ? own : <Link key={`${i}`} destination={b.url}>{own}</Link>;
      };
      if (only) return cell(shown[0]!, 0);
      const rows: Array<typeof shown> = [];
      for (let i = 0; i < shown.length; i += cols) rows.push(shown.slice(i, i + cols));
      return (
        <VStack spacing={8} modifiers={[fill]}>
          {rows.map((row, r) => (
            <HStack key={`${r}`} spacing={8}>
              {row.map((b, i) => cell(b, r * cols + i))}
            </HStack>
          ))}
        </VStack>
      );
    }
    const at = p.fit[size];
    const foot = p.kind === 'words' ? p.by : p.line;
    return (
      <VStack alignment="leading" spacing={4} modifiers={[fill, ...together(p.kind === 'question' ? p : {})]}>
        <Text modifiers={[speak(at || 14), foregroundStyle(c.ink), lineLimit(at ? 12 : size === 'large' && alone ? 12 : 5), minimumScaleFactor(0.8)]}>{p.text}</Text>
        <Spacer minLength={0} />
        <HStack spacing={8}>
          {foot ? <Text modifiers={[say(13), foregroundStyle(c.soft), lineLimit(1), minimumScaleFactor(0.8)]}>{foot}</Text> : null}
          <Spacer minLength={0} />
          {p.kind === 'question' ? controls(p) : null}
        </HStack>
      </VStack>
    );
  };
  // a press anywhere goes to the first part's place, or to the part it lands on where there's more than one
  const piece = (p: WidgetPart, n: number) => {
    const own = draw(p, n);
    const pressed = p.kind === 'list' || p.kind === 'card' || p.kind === 'buttons' || (p.kind === 'verse' && !!p.cover && !!p.fit[size]);
    return alone || pressed ? own : <Link key={n} destination={urlOf(p)}>{own}</Link>;
  };
  const rule = (key: string) => <VStack key={key} modifiers={[size === 'medium' ? frame({ minWidth: 1, maxWidth: 1, maxHeight: Infinity }) : frame({ minHeight: 1, maxHeight: 1, maxWidth: Infinity }), background(`${c.ink}2e`)]}>{[]}</VStack>;
  const [first, second, third] = parts;
  const root = [containerBackground(c.ground, 'widget'), fill, widgetURL(urlOf(first!))];
  if (alone) return <VStack alignment="leading" spacing={0} modifiers={root}>{piece(first!, 0)}</VStack>;
  const inside = (
    <>
      {piece(first!, 0)}
      {rule('a')}
      {piece(second!, 1)}
      {third ? rule('b') : null}
      {third ? piece(third, 2) : null}
    </>
  );
  return size === 'medium' ? (
    <HStack alignment="top" spacing={11.5} modifiers={root}>{inside}</HStack>
  ) : (
    <VStack alignment="leading" spacing={11.5} modifiers={root}>{inside}</VStack>
  );
};

export default createWidget<MineProps, MineChoice>('Mine', Mine, { faces: {}, newest: '', standIns: {}, day: '', ticked: {}, open: {}, moved: {} });
