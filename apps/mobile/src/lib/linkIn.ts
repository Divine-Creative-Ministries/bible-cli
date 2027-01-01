/**
 * Which page a link from outside opens. Links to the website's passages and to
 * what somebody shared come here when the app is installed; without it, the
 * website shows them itself (the same links are read there with readLink). So do
 * the links agents give for what they save, and the codes on a computer's screen
 * (appPage).
 */
import type { CardLook } from '@bible-cli/api-schema';
import { readLink, SITE, type PassageLink, type SharedLink } from '@bible-cli/study';
import { appPage } from '@bible-cli/study/openLinks';

function pageFor(link: PassageLink | SharedLink): string {
  if (link.to === 'shared') return `/shared?kind=${link.kind}&id=${link.id}${link.key ? `&k=${link.key}` : ''}`;
  // "verse 0" is the chapter from its top, with nothing marked
  const first = link.verses[0] ?? link.book * 1e6 + link.chapter * 1000;
  return `/read/${first}?to=${link.verses.at(-1) ?? first}${link.look ? `&look=${link.look}` : ''}${link.word ? `&word=${link.word}` : ''}${link.listen ? '&listen=1' : ''}`;
}

/** What opens over the verses when a link asks for a closer look at them. Null when it asks for nothing, or for something this version doesn't have. */
export function closer(look: string | undefined, start: number, end: number, word?: string) {
  const v = Array.from({ length: Math.max(1, end - start + 1) }, (_, i) => start + i).join(',');
  const pages: Record<CardLook, { pathname: '/word' | '/refs' | '/compare'; params: { v: string; s?: string } }> = {
    interlinear: { pathname: '/word', params: { v: String(start), ...(word && /^[GH]\d{1,5}$/.test(word) ? { s: word } : {}) } },
    cross_references: { pathname: '/refs', params: { v } },
    compare: { pathname: '/compare', params: { v } },
  };
  return look && Object.hasOwn(pages, look) ? pages[look as CardLook] : null;
}

/** The page inside the app, or the path as it came when it's for the router to work out. */
export function linkIn(path: string): string {
  if (/^https:\/\//i.test(path)) {
    const page = appPage(path);
    if (page) return `/open?to=${encodeURIComponent(`/${page}`)}`;
    const link = readLink(path);
    // one of our addresses with a mistake in it: the app opens, and that's all
    return link ? pageFor(link) : '/';
  }
  // the button on the website. The widgets' links go by a verse's number, and are left alone
  const at = /^biblecli:\/\/+(read\/[a-z].*)$/i.exec(path);
  const link = at && readLink(`${SITE}/${at[1]}`);
  return link ? pageFor(link) : at ? '/' : path;
}
