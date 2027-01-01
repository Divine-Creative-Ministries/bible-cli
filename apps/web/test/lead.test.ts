import { afterEach, describe, expect, it } from 'vitest';
import type { Heard } from '@bible-cli/asks';
import { Lead, type Answer } from '../src/behind/lead.ts';

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** One study that only one can have open, the way the browser has it. */
class Files {
  by: string | null = null;
  written: string[] = [];
}
const all: Lead[] = [];
let n = 0;
function tab(files: Files, name: string, site: string, { stopped = (): boolean => false, busy = (): boolean => false, slow = 0 } = {}) {
  const heard: Heard[] = [];
  const lead: Lead = new Lead(
    {
      open: async () => {
        if (files.by && files.by !== name) throw new DOMException('held', 'NoModificationAllowedError');
        files.by = name;
      },
      close: async () => {
        if (stopped()) return new Promise(() => undefined);
        await wait(5);
        if (files.by === name) files.by = null;
      },
      run: async (ask, args): Promise<Answer> => {
        if (stopped()) return new Promise(() => undefined);
        await wait(slow);
        if (files.by !== name) return { no: 'not open here', code: null };
        files.written.push(`${name}: ${ask} ${args.join()}`);
        if (ask === 'write') lead.news({ kind: 'changed', topics: ['notes'] });
        return { ok: name };
      },
      busy,
    },
    (h) => heard.push(h),
    site,
    { idle: 30, silence: 200, late: 10, again: 20 },
  );
  all.push(lead);
  return { lead, heard };
}
const site = () => `test ${++n}`;
afterEach(() => all.splice(0).forEach((l) => l.look(false)));

describe('which tab has the study', () => {
  it('answers from the one that has it, for every tab', async () => {
    const files = new Files();
    const at = site();
    const a = tab(files, 'a', at);
    expect(await a.lead.ask('read', [1])).toEqual({ ok: 'a' });
    const b = tab(files, 'b', at);
    expect(await b.lead.ask('read', [2])).toEqual({ ok: 'a' });
    expect(files.written).toEqual(['a: read 1', 'a: read 2']);
    expect(b.lead.leads).toBe(false);
  });
  it('tells every tab what changed', async () => {
    const files = new Files();
    const at = site();
    const a = tab(files, 'a', at);
    await a.lead.ask('read', []);
    const b = tab(files, 'b', at);
    await b.lead.ask('write', []);
    await wait(20);
    expect(a.heard).toContainEqual({ kind: 'changed', topics: ['notes'] });
    expect(b.heard).toContainEqual({ kind: 'changed', topics: ['notes'] });
  });
  it('hands over when it is put away, and nothing asked meanwhile is lost or done twice', async () => {
    const files = new Files();
    const at = site();
    const a = tab(files, 'a', at, { slow: 15 });
    await a.lead.ask('read', []);
    const b = tab(files, 'b', at, { slow: 15 });
    await b.lead.ask('read', []);
    files.written.length = 0;
    a.lead.look(false);
    const got: Answer[] = [];
    for (let i = 0; i < 25; i++) {
      void b.lead.ask('write', [i]).then((x) => got.push(x));
      await wait(6);
    }
    await wait(300);
    expect(got).toHaveLength(25);
    expect(got.every((x) => 'ok' in x)).toBe(true);
    expect(files.written.map((w) => Number(w.split(' ')[2])).sort((x, y) => x - y)).toEqual([...Array(25).keys()]);
    expect(b.lead.leads).toBe(true);
    expect(files.by).toBe('b');
  });
  it('lets go when nobody is looking, and comes back for something that is asked', async () => {
    const files = new Files();
    const a = tab(files, 'a', site());
    await a.lead.ask('read', []);
    a.lead.look(false);
    await wait(80);
    expect(files.by).toBeNull();
    expect(await a.lead.ask('write', ['time'])).toEqual({ ok: 'a' });
    await wait(80);
    expect(files.by).toBeNull();
    a.lead.look(true);
    expect(await a.lead.ask('read', [])).toEqual({ ok: 'a' });
    expect(files.by).toBe('a');
  });
  it('keeps it while something would be lost', async () => {
    const files = new Files();
    let login = true;
    const a = tab(files, 'a', site(), { busy: () => login });
    await a.lead.ask('read', []);
    a.lead.look(false);
    await wait(120);
    expect(files.by).toBe('a');
    login = false;
    await wait(120);
    expect(files.by).toBeNull();
  });
  it('takes over from a tab that has been stopped, once its files are free', async () => {
    const files = new Files();
    const at = site();
    let stopped = false;
    const a = tab(files, 'a', at, { stopped: () => stopped });
    await a.lead.ask('read', []);
    // stopped: it holds the lock, and says nothing at all
    stopped = true;
    (a.lead as unknown as { channel: BroadcastChannel }).channel.onmessage = null;
    const b = tab(files, 'b', at);
    const asked = b.lead.ask('read', []);
    await wait(230);
    files.by = null;
    expect(await asked).toEqual({ ok: 'b' });
  });
  it('says so when the files stay shut', async () => {
    const files = new Files();
    files.by = 'somebody else';
    const a = tab(files, 'a', site());
    const said = await a.lead.ask('read', []);
    expect(said).toMatchObject({ code: 'study_shut' });
    files.by = null;
    await wait(220);
    expect(await a.lead.ask('read', [])).toEqual({ ok: 'a' });
  });
});
