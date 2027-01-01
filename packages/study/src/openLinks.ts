/**
 * Addresses that open a page of the app: what agents give people for the things
 * they save, and the codes on a computer's screen that a phone scans.
 *
 *   https://my.biblecli.org/app/note/nte_…       a note, report, question, plan or widget in your study
 *   https://my.biblecli.org/app/waiting/edt_…    what's waiting for your OK. Also deleted/… and colors/…, for where a
 *                                                change shows that has no page of its own
 *   https://my.biblecli.org/app/folder/01K…      your notes, with that folder chosen
 *   https://my.biblecli.org/app/search/living-water   everywhere the Bible says that
 *   https://my.biblecli.org/connect?code=…       an agent asking to be let in
 *   https://my.biblecli.org/link?code=…          a device of yours asking to be let in
 *
 * With the app on a phone these never load: the phone opens the app instead. The
 * website answers to the same addresses, because an iPhone only does that for a
 * button when it leads to another site. So where one of our pages does come up,
 * its button is the same address on the other one.
 *
 * Nothing is imported here: the server, the website and the apps all read it.
 */
export const APP_HOSTS = ['my.biblecli.org', 'biblecli.org'] as const;

const ITEM: Record<string, (id: string) => string> = {
  note: (id) => `note?id=${id}`,
  research: (id) => `research/${id}`,
  question: (id) => `question/${id}`,
  // the tab, which goes on to the plan: an app from before a plan had a page of its own stops at the tab
  plan: (id) => `plans?plan=${id}`,
  widget: (id) => `my-widget?id=${id}`,
  folder: (id) => `journal?folder=${id}`,
  waiting: () => 'approvals',
  deleted: () => 'deleted',
  colors: () => 'legend',
};
/** What there is to look for, in an address: "living-water". */
const SAID = /^[A-Za-z0-9'-]{1,80}$/;
export const saidSlug = (words: string): string => words.replace(/[’ʼ]/g, "'").replace(/[^A-Za-z0-9']+/g, '-').replace(/^-+|-+$/g, '');
export const OPENS: readonly string[] = [...Object.keys(ITEM), 'search'];
/** What each of them is called on a page that opens it. */
export const OPENS_WHAT: Record<string, string> = { note: 'this note', research: 'this report', question: 'this question', plan: 'this plan', widget: 'this widget', folder: 'this folder', waiting: 'what’s waiting for your OK', deleted: 'Recently Deleted', colors: 'your color list', search: 'this search' };

/** Where one of your things is in the app. The server's ids start with what kind they are ("nte_"), and the app's don't. */
export function itemPage(kind: string, id: string): string | null {
  if (kind === 'search') return SAID.test(id) ? `search?q=${encodeURIComponent(id.replace(/-/g, ' '))}` : null;
  if (!Object.hasOwn(ITEM, kind) || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  return ITEM[kind]!(id.replace(/^[a-z]{3}_/, ''));
}

const CODE = /^[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}$/;
/** The page of the app that an address is for, without its "biblecli://". Null when it isn't one of these. */
export function appPage(url: string): string | null {
  const m = /^https:\/\/(?:my\.|www\.)?biblecli\.org\/([^?#]*)(?:\?([^#]*))?(?:#.*)?$/i.exec(url.trim());
  if (!m) return null;
  const [at, kind, id, more] = m[1]!.replace(/\/+$/, '').split('/');
  if (at === 'app') return kind && id && more === undefined ? itemPage(kind, id) : null;
  if (kind !== undefined) return null;
  const code = /(?:^|&)code=([^&]*)/.exec(m[2] ?? '')?.[1] ?? '';
  if (at === 'connect') return CODE.test(code) ? `approve?code=${code}` : null;
  // with no code it's the page about adding one
  if (at === 'link') return CODE.test(code) ? `add-device?code=${code}` : 'devices';
  return null;
}

/** What iPhones are told about them, on both sites. What the app asks the server for is under /app/v1, and isn't a page. */
export const APP_LINKS = [
  { '/': '/app/v1/*', exclude: true, comment: 'what the app asks the server for' },
  { '/': '/app/*', comment: 'something in your study, from an agent' },
  { '/': '/connect', '?': { code: '*' }, comment: 'an agent asking to be let in' },
  { '/': '/link', '?': { code: '*' }, comment: 'a device asking to be let in' },
] as const;
/** The app, by the name Apple knows it by. */
export const APPLE_APP = 'AG96733X49.org.biblecli.app';
