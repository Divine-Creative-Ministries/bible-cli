/**
 * Small pure pieces of connecting an agent from a browser (unit-tested in Node):
 * who is asking, from where, and the number that ties the browser to the phone.
 */
import { APP_HOSTS, APP_LINKS, APPLE_APP, appPage, itemPage } from '@bible-cli/study/openLinks';

export const CONNECT_TTL_S = 600;
export const APP_SCHEME = 'biblecli';

/** "Chrome on Mac". Only the family names, which is all a person needs to recognize their own browser. */
export function describeBrowser(ua: string | null): string | null {
  if (!ua) return null;
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\/|FxiOS\//.test(ua) ? 'Firefox' : /Chrome\/|CriOS\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : null;
  const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : null;
  if (browser && device) return `${browser} on ${device}`;
  return browser ?? device;
}

/** "Chrome on Mac · Dallas, US" */
export function startedFrom(ua: string | null, cf: { city?: unknown; country?: unknown } | undefined): string | null {
  const place = [cf?.city, cf?.country].filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 60).join(', ');
  return [describeBrowser(ua), place || null].filter(Boolean).join(' · ') || null;
}

/** Three different two-digit numbers, and which of them the page shows. */
export function pickNumbers(random: (n: number) => Uint32Array = (n) => crypto.getRandomValues(new Uint32Array(n))): { numbers: number[]; number: number } {
  const numbers: number[] = [];
  while (numbers.length < 3) {
    const n = 10 + (random(1)[0]! % 90);
    if (!numbers.includes(n)) numbers.push(n);
  }
  return { numbers, number: numbers[random(1)[0]! % 3]! };
}

/** Where a gateway link goes in the app: /app/note/nte_… → biblecli://note?id=… */
export function appLink(kind: string, id: string): string | null {
  const page = itemPage(kind, id);
  return page && `${APP_SCHEME}://${page}`;
}

/**
 * What the button on one of our pages leads to. An iPhone asks "Open in Bible CLI?"
 * about a biblecli:// link, and opens the app straight away from a web address, as
 * long as it's on another site than the page: so there it's the website's copy of
 * the same address. Without the app, that's a page that says where to get it.
 */
export function buttonFor(url: URL, appHref: string, ua: string | null): string {
  const elsewhere = url.hostname === APP_HOSTS[0] && /iPhone|iPad|iPod/.test(ua ?? '') && appPage(url.href);
  return elsewhere ? `https://${APP_HOSTS[1]}${url.pathname}${url.search}` : appHref;
}

/** GET /.well-known/apple-app-site-association: which addresses here iPhones open in the app. The website has a file like it. */
export const appleAppLinks = () => ({ applinks: { details: [{ appIDs: [APPLE_APP], components: APP_LINKS }] } });
