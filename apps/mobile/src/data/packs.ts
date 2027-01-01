/**
 * Offline data packs (built by bible-cli `pipeline/build-mobile.ts`).
 * BSB, the search index, the word studies, the Septuagint, and the study notes, dictionary and meanings ship inside the app; the rest
 * download on demand into the SQLite dir.
 * Reading never calls a server once a pack is installed.
 */
import { Platform } from 'react-native';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { PACKS, type PackId } from '@bible-cli/scripture/packs';
import { createStore } from '@/lib/store';

export { PACKS, TRANSLATIONS, type PackId, type PackInfo, type TranslationId } from '@bible-cli/scripture/packs';

/**
 * Where downloadable packs live: our own address (apps/files), which sends them
 * gzipped. Dev: `npm run packs:serve` on this Mac (the Android emulator reaches
 * it at 10.0.2.2).
 */
export const PACKS_BASE_URL =
  process.env.EXPO_PUBLIC_PACKS_BASE_URL ?? (!__DEV__ ? 'https://packs.biblecli.org/1' : Platform.OS === 'android' ? 'http://10.0.2.2:8790' : 'http://localhost:8790');

/**
 * Where packs live. The bundled BSB is imported by expo-sqlite into its own
 * database directory. Downloaded packs live in <documents>/packs (the only
 * place expo-file-system may write in Expo Go on Android) and are opened from
 * there via openDatabaseAsync's `directory` argument.
 */
const packDir = () => new Directory(Paths.document, 'packs');
// iOS file URIs are percent-encoded ("@" → %40); on Android the URI is the raw
// path, and Expo Go's experience directory name literally contains "%40…%2F".
const packDirPath = () => {
  const raw = packDir().uri.replace(/^file:\/\//, '').replace(/\/$/, '');
  return Platform.OS === 'ios' ? decodeURIComponent(raw) : raw;
};
const packFile = (id: PackId) => new File(packDir(), PACKS[id].file);

export type PackState =
  | { status: 'missing' }
  | { status: 'downloading'; progress: number }
  | { status: 'installed' }
  | { status: 'error'; message: string };

export const packStates = createStore<Record<PackId, PackState>>({
  BSB: { status: 'missing' },
  KJV: { status: 'missing' },
  WEB: { status: 'missing' },
  ASV: { status: 'missing' },
  xref: { status: 'missing' },
  originals: { status: 'missing' },
  search: { status: 'missing' },
  words: { status: 'missing' },
  lxx: { status: 'missing' },
  helps: { status: 'missing' },
});

const setState = (id: PackId, s: PackState) => packStates.set((all) => ({ ...all, [id]: s }));

const opened = new Map<PackId, Promise<SQLite.SQLiteDatabase>>();

/**
 * What ships inside the app. A new version is imported over the old one. All of them go by
 * what's in them but the BSB: bump that one by hand when its schema or content changes.
 */
const BUNDLED = {
  BSB: { asset: () => require('../../assets/packs/bible-mobile-BSB.db') as number, version: '2026-11-04.2', marker: 'bsb-pack.version' },
  search: { asset: () => require('../../assets/packs/bible-mobile-search.db') as number, version: PACKS.search.sha256, marker: 'search-pack.version' },
  words: { asset: () => require('../../assets/packs/bible-mobile-words.db') as number, version: PACKS.words.sha256, marker: 'words-pack.version' },
  lxx: { asset: () => require('../../assets/packs/bible-mobile-lxx.db') as number, version: PACKS.lxx.sha256, marker: 'lxx-pack.version' },
  helps: { asset: () => require('../../assets/packs/bible-mobile-helps.db') as number, version: PACKS.helps.sha256, marker: 'helps-pack.version' },
};

async function installBundled(id: keyof typeof BUNDLED): Promise<void> {
  const { asset, version, marker } = BUNDLED[id];
  const file = new File(Paths.document, marker);
  const current = file.exists ? file.textSync() : null;
  await SQLite.importDatabaseFromAssetAsync(PACKS[id].file, { assetId: asset(), forceOverwrite: current !== version });
  if (current !== version) await file.write(version);
}

/** Check what's on disk; install what ships inside the app. Call once at startup. */
export async function initPacks(): Promise<void> {
  // the Bible opens without these, so trouble with one never keeps it shut
  const extra = (id: Exclude<keyof typeof BUNDLED, 'BSB'>) => installBundled(id).then(() => null, () => id);
  const [, ...without] = await Promise.all([installBundled('BSB'), extra('search'), extra('words'), extra('lxx'), extra('helps')]);
  packDir().create({ intermediates: true, idempotent: true });
  for (const p of Object.values(PACKS)) {
    if (p.bundled) {
      setState(p.id, { status: without.some((id) => id === p.id) ? 'missing' : 'installed' });
      continue;
    }
    const f = packFile(p.id);
    setState(p.id, f.exists && f.size > 0 ? { status: 'installed' } : { status: 'missing' });
  }
}

export function isInstalled(id: PackId): boolean {
  return packStates.get()[id].status === 'installed';
}

export function openPack(id: PackId): Promise<SQLite.SQLiteDatabase> {
  let p = opened.get(id);
  if (!p) {
    // never let SQLite create an empty file in place of a missing pack
    if (!PACKS[id].bundled && !packFile(id).exists) {
      setState(id, { status: 'missing' });
      return Promise.reject(new Error(`${PACKS[id].title} is not downloaded`));
    }
    p = PACKS[id].bundled
      ? SQLite.openDatabaseAsync(PACKS[id].file, { useNewConnection: true })
      : SQLite.openDatabaseAsync(PACKS[id].file, { useNewConnection: true }, packDirPath());
    opened.set(id, p);
    p.catch(() => opened.delete(id));
  }
  return p;
}

export async function downloadPack(id: PackId): Promise<void> {
  const info = PACKS[id];
  if (info.bundled) return;
  const cur = packStates.get()[id];
  if (cur.status === 'downloading' || cur.status === 'installed') return;
  setState(id, { status: 'downloading', progress: 0 });
  const tmp = new File(packDir(), `${info.file}.part`);
  try {
    packDir().create({ intermediates: true, idempotent: true });
    if (tmp.exists) tmp.delete();
    const task = File.createDownloadTask(`${PACKS_BASE_URL}/${info.file}`, tmp, {
      // Don't ask for gzip here. Both systems do it themselves, and Android only
      // unpacks what it asked for itself.
      onProgress: ({ bytesWritten }) => {
        // The size is known here, and not to the downloader once a file comes
        // gzipped. iOS reports BigInt, despite the `number` typing.
        setState(id, { status: 'downloading', progress: Math.min(1, Number(bytesWritten) / info.bytes) });
      },
    });
    await task.downloadAsync();
    if (tmp.size !== info.bytes) throw new Error(`${info.title} didn’t arrive in one piece. Try again.`);
    // sanity: must be an SQLite file
    const handle = tmp.open(FileMode.ReadOnly);
    const head = handle.readBytesSync(15);
    handle.close();
    if (String.fromCharCode(...head) !== 'SQLite format 3') throw new Error('Downloaded file is not a database');
    const target = packFile(id);
    if (target.exists) target.delete();
    await tmp.move(target);
    setState(id, { status: 'installed' });
  } catch (e) {
    if (tmp.exists) tmp.delete();
    setState(id, { status: 'error', message: e instanceof Error ? e.message : String(e) });
  }
}

export async function removePack(id: PackId): Promise<void> {
  if (PACKS[id].bundled) return;
  const db = opened.get(id);
  opened.delete(id);
  if (db) await (await db).closeAsync().catch(() => undefined);
  const f = packFile(id);
  if (f.exists) f.delete();
  setState(id, { status: 'missing' });
}
