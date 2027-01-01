import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { OPENS, saidSlug } from '@bible-cli/study/openLinks';
import { appleAppLinks, appLink, buttonFor, describeBrowser, pickNumbers, startedFrom } from '../src/connect.ts';

const CHROME_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

describe('describeBrowser', () => {
  it.each([
    [CHROME_MAC, 'Chrome on Mac'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1', 'Safari on iPhone'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0', 'Edge on Windows'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0', 'Firefox on Linux'],
    ['Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', 'Chrome on Android'],
    ['curl/8.7.1', null],
    [null, null],
  ])('%s', (ua, name) => expect(describeBrowser(ua)).toBe(name));
});

describe('startedFrom', () => {
  it('names the browser and the place, or whichever it knows', () => {
    expect(startedFrom(CHROME_MAC, { city: 'Dallas', country: 'US' })).toBe('Chrome on Mac · Dallas, US');
    expect(startedFrom(CHROME_MAC, undefined)).toBe('Chrome on Mac');
    expect(startedFrom(null, { country: 'US' })).toBe('US');
    expect(startedFrom('curl/8.7.1', {})).toBeNull();
  });
});

describe('pickNumbers', () => {
  it('gives three different two-digit numbers, one of which is the answer', () => {
    for (let i = 0; i < 500; i++) {
      const { numbers, number } = pickNumbers();
      expect(new Set(numbers).size).toBe(3);
      expect(numbers.every((n) => n >= 10 && n <= 99)).toBe(true);
      expect(numbers).toContain(number);
    }
  });
  it('draws again when a number repeats', () => {
    const draws = [5, 5, 6, 7, 1];
    expect(pickNumbers(() => new Uint32Array([draws.shift()!]))).toEqual({ numbers: [15, 16, 17], number: 16 });
  });
});

describe('appLink', () => {
  it('opens the item in the app under the id the phone uses', () => {
    expect(appLink('note', 'nte_01ABC')).toBe('biblecli://note?id=01ABC');
    expect(appLink('research', 'rsc_01ABC')).toBe('biblecli://research/01ABC');
    expect(appLink('question', 'qst_01ABC')).toBe('biblecli://question/01ABC');
    expect(appLink('plan', 'pln_01ABC')).toBe('biblecli://plans?plan=01ABC');
    expect(appLink('widget', 'wgt_01ABC')).toBe('biblecli://my-widget?id=01ABC');
    expect(appLink('search', saidSlug('Don’t be afraid, Abram'))).toBe("biblecli://search?q=Don't%20be%20afraid%20Abram");
  });
  it('refuses anything that is not one of ours', () => {
    expect(appLink('settings', '01ABC')).toBeNull();
    expect(appLink('note', '01ABC&x=1')).toBeNull();
    expect(appLink('note', '../secret')).toBeNull();
    expect(appLink('search', 'a%22&b=1')).toBeNull();
  });
});

describe('links that open the app', () => {
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1';
  const at = (path: string) => new URL(`https://my.biblecli.org${path}`);
  const near = (file: string) => fileURLToPath(import.meta.resolve(file));

  it('sends an iPhone to the same address on the website, which opens the app without asking', () => {
    expect(buttonFor(at('/app/note/nte_01ABC'), 'biblecli://note?id=01ABC', IPHONE)).toBe('https://biblecli.org/app/note/nte_01ABC');
    expect(buttonFor(at('/connect?code=K7QF-2M9X'), 'biblecli://approve?code=K7QF-2M9X', IPHONE)).toBe('https://biblecli.org/connect?code=K7QF-2M9X');
  });
  it('gives everything else the app’s own link', () => {
    expect(buttonFor(at('/app/note/nte_01ABC'), 'biblecli://note?id=01ABC', CHROME_MAC)).toBe('biblecli://note?id=01ABC');
    expect(buttonFor(at('/app/note/nte_01ABC'), 'biblecli://note?id=01ABC', null)).toBe('biblecli://note?id=01ABC');
    // a server on this computer has no website beside it
    expect(buttonFor(new URL('http://localhost:8791/app/note/nte_01ABC'), 'biblecli://note?id=01ABC', IPHONE)).toBe('biblecli://note?id=01ABC');
  });
  // the website isn't in the public repo. It checks its own file there, with `pnpm apps`
  const sites = near('../../website/public/.well-known/apple-app-site-association');
  it.skipIf(!existsSync(sites))('is the same on both sites, so the button on one opens the app from the other', () => {
    const site = JSON.parse(readFileSync(sites, 'utf8')) as ReturnType<typeof appleAppLinks>;
    const [here, there] = [appleAppLinks().applinks.details[0]!, site.applinks.details[0]!];
    expect(there.appIDs).toEqual(here.appIDs);
    expect(there.components).toEqual(expect.arrayContaining([...here.components]));
  });
  it('is the same on Android, for every kind of thing', () => {
    const { expo } = JSON.parse(readFileSync(near('../../mobile/app.json'), 'utf8')) as { expo: { android: { intentFilters: { data: { host: string; path?: string; pathPrefix?: string }[] }[] }; ios: { associatedDomains: string[] } } };
    const paths = (host: string) => expo.android.intentFilters[0]!.data.filter((d) => d.host === host).map((d) => d.path ?? d.pathPrefix);
    for (const host of ['my.biblecli.org', 'biblecli.org']) {
      expect(paths(host), host).toEqual(expect.arrayContaining([...OPENS.map((kind) => `/app/${kind}/`), '/connect', '/link']));
      expect(expo.ios.associatedDomains).toContain(`applinks:${host}`);
    }
  });
});
