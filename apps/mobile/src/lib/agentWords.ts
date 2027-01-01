/** Plain words for what agents may do and what they did. */
import type { ConnectedAgent, DeviceKind } from '@bible-cli/api-schema';
import { deviceWords, modeOf, since } from '@bible-cli/study';

export { didWhat, saves } from '@bible-cli/api-schema';
export { ACCESS, doesOf, KIND, modeOf, MODES, otherDevices, readsOf, since } from '@bible-cli/study';

export function agentLine(a: ConnectedAgent): string {
  return `${modeOf(a.mode).label} · ${a.last_used_at ? `used ${since(a.last_used_at)}` : 'not used yet'}`;
}

const ICON = { phone: 'phone', terminal: 'agents', desktop: 'computer' } as const satisfies Record<DeviceKind, string>;
/** What a device is, in words, and the icon for it. */
export function deviceIs(kind: DeviceKind, label: string) {
  const { looks, ...words } = deviceWords(kind, label);
  return { ...words, icon: ICON[looks] };
}
