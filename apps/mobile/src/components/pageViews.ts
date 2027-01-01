/** What the page is made of besides one Bible: the Greek or Hebrew under every verse, and a second version beside it. */
import { router } from 'expo-router';
import { packStates, TRANSLATIONS } from '@/data/packs';
import { updateSettings, useSettings } from '@/data/settings';
import { useStore } from '@/lib/store';

export function usePageViews() {
  const { interlinear, parallel, lastParallel, translation } = useSettings();
  const packs = useStore(packStates);
  const originals = packs.originals.status === 'installed';
  return {
    /** whether the Greek and Hebrew are on this phone */
    originals,
    interlinear: interlinear && originals,
    /** the second version, when there is one */
    split: parallel,
    toggleInterlinear: () => (originals ? updateSettings({ interlinear: !interlinear }) : router.push('/pack-prompt')),
    /** Opens with the version it had last, or the first other one that's here. */
    toggleSplit: () => {
      if (parallel) return updateSettings({ parallel: null });
      const other = [lastParallel, ...TRANSLATIONS].find((t) => t && t !== translation && packs[t].status === 'installed');
      if (other) updateSettings({ parallel: other, lastParallel: other });
      else router.push({ pathname: '/versions', params: { mode: 'parallel' } });
    },
  };
}
