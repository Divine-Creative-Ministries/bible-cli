import { requireOptionalNativeModule } from 'expo';

interface AppIcon {
  /** the chosen icon's name, or null for the one the app came with */
  current(): Promise<string | null>;
  choose(name: string | null): Promise<void>;
}

/** Null where the icon can't be changed. */
export default requireOptionalNativeModule<AppIcon>('AppIcon');
