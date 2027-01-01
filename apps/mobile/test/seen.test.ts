import { describe, expect, it } from 'vitest';
import { saidYes, whatTheySee } from '../src/lib/seen';

const agent = (current_reading: boolean) => ({ data_access: { current_reading } }) as never;
const linked = (consent: boolean | null) => ({ status: 'linked', userDisplay: 'usr', owner: true, consent, others: 0, live: true, agreedTo: null, keepReports: null, logins: 0, studyKey: null, recoveryAt: null, keyCopy: null }) as const;

describe('what agents can see right now', () => {
  it('is nothing of your page until you agree, whatever the phone is sending', () => {
    for (const page of ['sending', 'synced', 'offline', 'error'] as const) expect(whatTheySee(page, false, [agent(true)])).toBe('ask');
    expect(whatTheySee('waiting', false, [agent(true)])).toBe('ask');
    // you've just agreed, and the page hasn't left yet
    expect(whatTheySee('waiting', true, [agent(true)])).toBe('ask');
  });
  it('is live only when you agreed, sharing is on, and an agent is let see it', () => {
    expect(whatTheySee('synced', true, [agent(false), agent(true)])).toBe('live');
    expect(whatTheySee('synced', true, [agent(false)])).toBe('hidden');
    expect(whatTheySee('off', true, [agent(true)])).toBe('off');
    expect(whatTheySee('synced', true, [])).toBe('none');
    expect(whatTheySee('unlinked', true, null)).toBe('none');
    expect(whatTheySee('offline', true, [agent(true)])).toBe('offline');
  });
  it('claims nothing about agents it hasn’t heard of yet', () => {
    expect(whatTheySee('synced', true, null)).toBe('live');
    expect(whatTheySee('synced', false, null)).toBe('ask');
  });
  it('goes by the gateway’s word on your yes, once it’s been heard', () => {
    expect(saidYes(linked(null), true)).toBe(true);
    expect(saidYes(linked(false), true)).toBe(false);
    // taken back here, and the gateway hasn't been told: agents can still see it
    expect(saidYes(linked(true), false)).toBe(true);
    expect(saidYes({ status: 'unlinked' }, true)).toBe(false);
  });
});
