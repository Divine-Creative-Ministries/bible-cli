/**
 * A look, now and then, at what agents did while the app was closed, so their
 * widget isn't stuck at the last time you opened it. The phone decides when:
 * Android about every half hour, an iPhone much less often. It only happens
 * while an agent is connected. This file is loaded before any screen
 * (index.ts), because the phone can start the app for this without showing one.
 */
import { AppState, Platform } from 'react-native';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { loadSettings, settingsLoaded } from '@/data/settings';
import { agentsStore, catchUp, loadAgents } from './agents';
import { initLink, isLinked, linkState, syncConsent } from './gateway';
import { showAgents } from './widgets';

const LOOK = 'agents-at-work';
const EVERY_MIN = 30;

if (Platform.OS !== 'web')
  TaskManager.defineTask(LOOK, async () => {
    if (AppState.currentState === 'active') return BackgroundTask.BackgroundTaskResult.Success; // it's already up to date
    try {
      if (!settingsLoaded.get()) await loadSettings();
      if (!isLinked()) await initLink();
      await syncConsent(); // a no that couldn't be told yet
      await loadAgents();
      await catchUp();
      showAgents();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });

/** Looks while there's an agent to look for. */
export function startBackground(): void {
  let on: boolean | null = null;
  const set = async () => {
    const link = linkState.get().status;
    const { agents } = agentsStore.get();
    if (link === 'unknown' || (link === 'linked' && !agents)) return; // no word yet
    const want = !!agents?.length;
    if (want === on) return;
    on = want;
    try {
      if (want) await BackgroundTask.registerTaskAsync(LOOK, { minimumInterval: EVERY_MIN });
      else if (await TaskManager.isTaskRegisteredAsync(LOOK)) await BackgroundTask.unregisterTaskAsync(LOOK);
    } catch {
      on = null; // not on this phone, or not now
    }
  };
  agentsStore.subscribe(() => void set());
  linkState.subscribe(() => void set());
  void set();
}
