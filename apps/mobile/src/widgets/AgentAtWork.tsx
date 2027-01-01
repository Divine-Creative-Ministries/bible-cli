/**
 * The live card: on the lock screen and in the Dynamic Island while an agent
 * works. The fan opens by one ray with every step it takes. The gateway fills
 * it in (AgentCard in @bible-cli/api-schema), and it's always on night, like
 * anything an agent makes. Everything it needs is inside the function or comes
 * in as props, because it runs apart from the app.
 */
import { Capsule, HStack, Image, RoundedRectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { accessibilityElement, accessibilityLabel, activityBackgroundTint, clipped, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, offset, padding, resizable, rotationEffect } from '@expo/ui/swift-ui/modifiers';
import { AGENT_CARD, type AgentCard } from '@bible-cli/api-schema';
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets';

const AgentAtWork = (props: AgentCard, env: LiveActivityEnvironment) => {
  'widget';
  const ink = '#f3ecdd';
  const soft = '#f3ecdda6';
  const gold = '#f4b13e';
  // when the gateway's last word never came, it has been quiet long enough to call it done
  const working = props.state === 'working' && !env.isStale;
  const art = props.app === 'vscode' ? 'copilot' : props.app;
  const steps = props.steps === 1 ? '1 step' : `${props.steps} steps`;

  const icon = (size: number) =>
    art ? (
      <Image assetName={`ai_${art}`} modifiers={[resizable(), frame({ width: size, height: size })]} />
    ) : (
      <ZStack modifiers={[frame({ width: size, height: size })]}>
        <RoundedRectangle cornerRadius={size * 0.26} modifiers={[foregroundStyle('#2a2c3b')]} />
        <Text modifiers={[font({ family: 'PlotMonoRegular', size: size * 0.38 }), foregroundStyle(gold)]}>{props.initials}</Text>
      </ZStack>
    );
  /** One ray for each step, spreading from the middle until the fan is open. */
  const fan = (r: number) => {
    const most = 15;
    const rays = Math.max(1, Math.min(most, props.steps));
    const apart = 178 / most;
    // only as wide as it has opened, so the words get the rest
    const wide = 2 * r * Math.sin((((rays - 1) / 2) * apart * Math.PI) / 180) + r * 0.1;
    return (
      <ZStack modifiers={[frame({ width: r * 2, height: r * 2 }), frame({ width: wide, height: r * 1.03, alignment: 'top' }), clipped()]}>
        {Array.from({ length: rays }, (_, i) => (
          <Capsule key={String(i)} modifiers={[foregroundStyle(gold), frame({ width: r * 0.066, height: r * 0.58 }), offset({ y: -r * 0.71 }), rotationEffect((i - (rays - 1) / 2) * apart)]} />
        ))}
      </ZStack>
    );
  };
  const mono = (text: string, color: string, size: number) => <Text modifiers={[font({ family: 'PlotMonoRegular', size }), foregroundStyle(color), lineLimit(1), minimumScaleFactor(0.7)]}>{text.toUpperCase()}</Text>;
  const title = (size: number, lines: number) => <Text modifiers={[font({ family: 'CompassSansMedium', size }), foregroundStyle(ink), lineLimit(lines), minimumScaleFactor(0.75)]}>{props.says}</Text>;
  const line = props.state === 'waiting' ? `${props.name} · Tap to look` : working ? `${props.name} · ${steps}` : `${props.name} · Done in ${steps}`;
  const spoken = [accessibilityElement('ignore'), accessibilityLabel(`${props.name}: ${props.says}. ${working ? steps : props.state === 'waiting' ? '' : `Done in ${steps}`}`)];

  return {
    banner: (
      <HStack spacing={13} modifiers={[padding({ horizontal: 18, vertical: 16 }), activityBackgroundTint('#12131c'), ...spoken]}>
        {icon(44)}
        <VStack alignment="leading" spacing={3}>
          {title(19, 2)}
          {mono(line, props.state === 'waiting' ? gold : soft, 12)}
        </VStack>
        <Spacer minLength={6} />
        {fan(38)}
      </HStack>
    ),
    bannerSmall: (
      <HStack spacing={9} modifiers={[padding({ all: 12 }), activityBackgroundTint('#12131c'), ...spoken]}>
        {icon(30)}
        <VStack alignment="leading" spacing={1}>
          {title(15, 2)}
          {mono(steps, soft, 10)}
        </VStack>
        <Spacer minLength={0} />
      </HStack>
    ),
    compactLeading: <HStack modifiers={[padding({ leading: 2 }), ...spoken]}>{icon(22)}</HStack>,
    compactTrailing: <HStack modifiers={[padding({ trailing: 3 }), accessibilityElement('ignore'), accessibilityLabel(steps)]}>{mono(String(props.steps), gold, 14)}</HStack>,
    minimal: <HStack modifiers={spoken}>{icon(20)}</HStack>,
    expandedLeading: <HStack modifiers={[padding({ leading: 10, top: 4 })]}>{icon(44)}</HStack>,
    expandedTrailing: <HStack modifiers={[padding({ trailing: 10, top: 6 }), accessibilityElement('ignore'), accessibilityLabel(steps)]}>{fan(36)}</HStack>,
    expandedBottom: (
      <HStack modifiers={[padding({ leading: 10, trailing: 10, top: 6, bottom: 6 })]}>
        <VStack alignment="leading" spacing={3}>
          {title(20, 2)}
          {mono(line, props.state === 'waiting' ? gold : soft, 12)}
        </VStack>
        <Spacer minLength={0} />
      </HStack>
    ),
  };
};

export default createLiveActivity<AgentCard>(AGENT_CARD, AgentAtWork);
