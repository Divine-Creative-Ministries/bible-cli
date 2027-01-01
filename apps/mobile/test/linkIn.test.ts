import { describe, expect, it } from 'vitest';
import { closer, linkIn } from '../src/lib/linkIn';

const id = 'AbCdEfGhIjKlMnOpQrStUv';
const key = 'k'.repeat(43);

describe('a link that opens the app', () => {
  it('goes to the verses in it', () => {
    expect(linkIn('https://biblecli.org/read/bsb/john/15/4-5')).toBe('/read/43015004?to=43015005');
    expect(linkIn('https://biblecli.org/read/kjv/psalms/23/1/')).toBe('/read/19023001?to=19023001');
    expect(linkIn('https://biblecli.org/read/bsb/john/15/4-5,7')).toBe('/read/43015004?to=43015007');
    // the button on the website says the same thing
    expect(linkIn('biblecli://read/bsb/john/15/4-5')).toBe('/read/43015004?to=43015005');
    expect(linkIn('biblecli:///read/web/1-corinthians/13/1')).toBe('/read/46013001?to=46013001');
  });

  it('takes along what a card in a chat had open', () => {
    expect(linkIn('https://biblecli.org/read/bsb/john/15/4?look=interlinear&word=G3306')).toBe('/read/43015004?to=43015004&look=interlinear&word=G3306');
    expect(linkIn('https://biblecli.org/read/bsb/john/15/4-5?look=cross_references')).toBe('/read/43015004?to=43015005&look=cross_references');
    expect(linkIn('biblecli://read/bsb/john/15/4-5?look=compare')).toBe('/read/43015004?to=43015005&look=compare');
    expect(linkIn('https://biblecli.org/read/bsb/john/15/4?look=mirror&word=G3306')).toBe('/read/43015004?to=43015004');
  });

  it('starts the audio when it asks for that', () => {
    expect(linkIn('https://biblecli.org/read/bsb/john/15/4?listen=1')).toBe('/read/43015004?to=43015004&listen=1');
    expect(linkIn('https://biblecli.org/read/bsb/john/15?listen=1')).toBe('/read/43015000?to=43015000&listen=1');
  });

  it('opens that over the verses, and nothing it doesn’t know', () => {
    expect(closer('interlinear', 43015004, 43015005, 'G3306')).toEqual({ pathname: '/word', params: { v: '43015004', s: 'G3306' } });
    expect(closer('interlinear', 43015004, 43015004, '../settings')).toEqual({ pathname: '/word', params: { v: '43015004' } });
    expect(closer('cross_references', 43015004, 43015005)).toEqual({ pathname: '/refs', params: { v: '43015004,43015005' } });
    expect(closer('compare', 43015004, 43015004)).toEqual({ pathname: '/compare', params: { v: '43015004' } });
    // the end before the start: a link from outside can say anything
    expect(closer('compare', 43015004, 1001001)).toEqual({ pathname: '/compare', params: { v: '43015004' } });
    for (const look of [undefined, '', 'mirror', 'constructor']) expect(closer(look, 43015004, 43015004)).toBeNull();
  });

  it('opens a whole chapter at its top', () => {
    expect(linkIn('https://biblecli.org/read/bsb/genesis/1')).toBe('/read/1001000?to=1001000');
    expect(linkIn('https://biblecli.org/read/bsb/revelation/22')).toBe('/read/66022000?to=66022000');
  });

  it('opens what somebody shared, with the key from the end of it', () => {
    expect(linkIn(`https://biblecli.org/shared/note/${id}#${key}`)).toBe(`/shared?kind=note&id=${id}&k=${key}`);
    // cut short on the way: the page says so
    expect(linkIn(`https://biblecli.org/shared/note/${id}`)).toBe(`/shared?kind=note&id=${id}`);
  });

  /** the page a link opens with nothing else over it */
  const opened = (url: string) => decodeURIComponent(/^\/open\?to=([^&]+)$/.exec(linkIn(url))?.[1] ?? '');

  it('goes to what an agent saved, from the link the agent gave', () => {
    expect(linkIn('https://my.biblecli.org/app/note/nte_01KDAY')).toBe('/open?to=%2Fnote%3Fid%3D01KDAY');
    expect(opened('https://my.biblecli.org/app/note/nte_01KDAY')).toBe('/note?id=01KDAY');
    expect(opened('https://my.biblecli.org/app/research/rsc_01KDAY')).toBe('/research/01KDAY');
    expect(opened('https://my.biblecli.org/app/question/qst_01KDAY')).toBe('/question/01KDAY');
    expect(opened('https://my.biblecli.org/app/plan/pln_01KDAY')).toBe('/plans?plan=01KDAY');
    expect(opened('https://my.biblecli.org/app/widget/wgt_01KDAY')).toBe('/my-widget?id=01KDAY');
    // what a card in a chat was looking for
    expect(opened('https://my.biblecli.org/app/search/living-water')).toBe('/search?q=living%20water');
    // the button on our own page leads to the same address on the website
    expect(opened('https://biblecli.org/app/note/nte_01KDAY/?utm_source=chat')).toBe('/note?id=01KDAY');
  });

  it('goes to who is asking, from a code scanned with the camera', () => {
    expect(opened('https://my.biblecli.org/connect?code=K7QF-2M9X')).toBe('/approve?code=K7QF-2M9X');
    expect(opened('https://my.biblecli.org/link?code=K7QF-2M9X')).toBe('/add-device?code=K7QF-2M9X');
    expect(opened('https://my.biblecli.org/link')).toBe('/devices');
  });

  it('only opens the app when an address of ours has a mistake in it', () => {
    for (const path of ['https://biblecli.org/read/bsb/john/99', 'https://biblecli.org/shared/diary/x', 'https://biblecli.org/', 'https://evil.com/read/bsb/john/3', 'https://my.biblecli.org/app/v1/status', 'https://my.biblecli.org/app/note/a/b', 'https://my.biblecli.org/app/note/%2e%2e', 'https://my.biblecli.org/connect?code=no', 'https://my.biblecli.org.evil.com/app/note/x', 'biblecli://read/bsb/hezekiah/3']) expect(linkIn(path), path).toBe('/');
  });

  it('leaves the app’s own links as they are', () => {
    for (const path of ['biblecli://read/43015004', 'biblecli://read/43015004?to=43015006', '/read/43015004', `biblecli://shared?kind=note&id=${id}&k=${key}`, 'biblecli://approve?code=ABCD-EFGH', 'biblecli://research/01J', '/', '']) expect(linkIn(path), path).toBe(path);
  });
});
