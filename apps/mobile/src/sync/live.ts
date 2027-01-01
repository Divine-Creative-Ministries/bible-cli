/**
 * The live card on an iPhone's lock screen while an agent works. The gateway
 * opens, updates and closes it, through Apple, so it works with the app closed.
 * All that happens here is saying whether to. The rest is in modules/live-card,
 * and the way it looks is in widgets/AgentAtWork.
 */
import LiveCard from '../../modules/live-card';
import { settings, updateSettings } from '@/data/settings';
import '@/widgets/AgentAtWork';
import { api, deviceToken, GATEWAY_URL, linkState, refreshStatus, whenLinked, whenUnlinked, type LinkState } from './gateway';

const card = LiveCard?.available ? LiveCard : null;

/** This phone can show live cards and the gateway can send them, so there's something to turn on or off. */
export const hasLiveCards = (link: LinkState): boolean => !!card && link.status === 'linked' && link.live === true;

/** The gateway has been told this phone wants none. */
let told = false;

function set() {
  const link = linkState.get();
  const token = deviceToken();
  // with no word from the gateway yet, the native part carries on as it was
  if (!card || !token || link.status !== 'linked' || link.live === null) return;
  if (link.live && settings.get().liveCard) {
    told = false;
    return void card.start(`${GATEWAY_URL}/app/v1/live`, token);
  }
  void card.stop();
  if (!link.live || told) return;
  told = true;
  // with no connection it's said again next time the app opens
  void api('DELETE', '/app/v1/live').catch(() => (told = false));
}

export function startLive(): void {
  if (!card) return;
  linkState.subscribe(set);
  whenLinked(() => void refreshStatus().catch(() => undefined));
  whenUnlinked(() => void card.stop());
  set();
}

export function setLiveCard(on: boolean): void {
  updateSettings({ liveCard: on });
  set();
}
