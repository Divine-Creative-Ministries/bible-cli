import { requireOptionalNativeModule } from 'expo';

interface LiveCard {
  /** Tell `url` where to send live cards for this phone, now and whenever iOS changes its mind about it. */
  start(url: string, token: string): Promise<void>;
  /** Stop telling it, and take away any card that's showing. */
  stop(): Promise<void>;
}

/** Null where there are no live cards: Android, and iPhones before iOS 17.2. */
export default requireOptionalNativeModule<LiveCard & { available: boolean }>('LiveCard');
