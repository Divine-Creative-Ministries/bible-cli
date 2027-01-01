/** Scripture on this phone. The queries are @bible-cli/scripture; this lends them the phone's packs. */
import { setPacks } from '@bible-cli/scripture/packs';
import { isInstalled, openPack } from './packs';

setPacks({ open: (id) => openPack(id), installed: (id) => isInstalled(id) });

export * from '@bible-cli/scripture/bible';
