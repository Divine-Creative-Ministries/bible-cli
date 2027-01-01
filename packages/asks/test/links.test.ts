import { describe, expect, it } from 'vitest';
import { linkIn } from '../src/links.ts';

describe('biblecli:// links', () => {
  it('knows the ones the phone knows', () => {
    expect(linkIn('biblecli://approve?code=K7QF-2M9X')).toEqual({ to: 'approve', code: 'K7QF-2M9X' });
    expect(linkIn('biblecli://add-device?code=K7QF2M9X')).toEqual({ to: 'add-device', code: 'K7QF2M9X' });
    expect(linkIn('biblecli://research/01JH8ZK3')).toEqual({ to: 'report', id: '01JH8ZK3' });
    expect(linkIn('biblecli://question/01JH8ZK3')).toEqual({ to: 'question', id: '01JH8ZK3' });
    expect(linkIn('biblecli://note?id=01JH8ZK3')).toEqual({ to: 'note', id: '01JH8ZK3' });
    expect(linkIn('biblecli://plans')).toEqual({ to: 'plans' });
    expect(linkIn('biblecli://plans?plan=pln_01JH8ZK3')).toEqual({ to: 'plans', id: 'pln_01JH8ZK3' });
    expect(linkIn('biblecli://plans?plan=../../etc')).toEqual({ to: 'plans' });
    expect(linkIn('biblecli://journal?folder=01JH8ZK3')).toEqual({ to: 'folder', id: '01JH8ZK3' });
    expect(linkIn('biblecli-dev://devices')).toEqual({ to: 'devices' });
    expect(linkIn('biblecli://my-widget?id=01JH8ZK3')).toEqual({ to: 'my-widget' });
  });
  it('leaves anything else alone', () => {
    for (const url of ['', 'biblecli', 'https://biblecli.org/approve?code=K7QF-2M9X', 'biblecli-other://plans', 'biblecli://app/index.html', 'biblecli://toString', 'biblecli://approve', 'biblecli://approve?code=../../etc', 'biblecli://approve?code=K7QF-2M9X-MORE', 'biblecli://research/', 'biblecli://research/a%2Fb', `biblecli://research/${'a'.repeat(65)}`, 'biblecli://note?id=<img>', 'biblecli://journal', 'biblecli://journal?folder=../x'])
      expect(linkIn(url), url).toBeNull();
  });
});
