/** The user's own data, on this phone. The records and what can be done with them are @bible-cli/study; this lends it the phone's database. */
import * as SQLite from 'expo-sqlite';
import { getRandomBytes } from 'expo-crypto';
import { setHost } from '@bible-cli/study';
import { clock } from '@/lib/clock';
import { bump } from '@/lib/store';
import { settings } from './settings';

setHost({
  open: () => SQLite.openDatabaseAsync('user.db'),
  randomBytes: getRandomBytes,
  changed: bump,
  dropTime: clock.drop,
  notesVisible: () => settings.get().notesVisibleDefault,
});

export * from '@bible-cli/study';
