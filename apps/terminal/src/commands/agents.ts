/** The agents connected to your account: what each may do, what they're asking for, and what they may read. */
import type { AccessKey, AgentMode, ConnectedAgent } from '@bible-cli/api-schema';
import { GatewayError } from '@bible-cli/account';
import { passagesFor } from '@bible-cli/scripture';
import { ACCESS, CONSENT_CHANGED, CONSENT_FOOT, CONSENT_LEAD, CONSENT_NO, CONSENT_TEXT_VERSION, CONSENT_YES, consentPoints, doesOf, KIND, leftStudy, modeOf, MODES } from '@bible-cli/study';
import { account } from '../home.ts';
import { head, json, paint, pair, para, rich, room, row, say } from '../look/print.ts';
import { reportLines } from '../look/report.ts';
import { markdown } from '../look/rich.ts';
import { since, tidyCode } from '../words.ts';
import { needAccount } from './account.ts';
import { pick, Problem, read } from './args.ts';
import { changes, undo } from './changes.ts';
import { sayAside } from './login.ts';
import { choose, type, yes } from './prompt.ts';

const MODE: Record<string, AgentMode> = { save: 'full', full: 'full', ask: 'approval', approval: 'approval', read: 'read_only', 'read-only': 'read_only' };
const modeFrom = (said: string | undefined): AgentMode | undefined => {
  if (said === undefined) return undefined;
  const m = MODE[said.toLowerCase()];
  if (!m) throw new Problem('--mode is save, ask or read.');
  return m;
};
/** What each is called after --hide and --show. */
const CALLED: Record<AccessKey, string> = { current_reading: 'reading', shares: 'sent', questions: 'questions', notes: 'notes', highlights: 'highlights', research: 'research', plans: 'plans', history: 'history', edits: 'changes', open: 'opening' };
const AREA: Record<string, AccessKey> = { ...Object.fromEntries(Object.entries(CALLED).map(([key, name]) => [name, key as AccessKey])), reports: 'research' };
const areas = (said: string[] | undefined, on: boolean): Partial<Record<AccessKey, boolean>> =>
  Object.fromEntries(
    (said ?? []).flatMap((s) => s.split(',')).map((s) => {
      const k = AREA[s.trim().toLowerCase()];
      if (!k) throw new Problem(`“${s}” isn’t one of these: ${Object.keys(AREA).filter((x) => x !== 'reports').join(', ')}.`);
      return [k, on];
    }),
  );

/** `before` is the earlier wording somebody agreed to: what it didn't say comes first. */
function wording(before: string | null): void {
  say();
  say(paint('Your study and AI agents', 'bold'));
  say();
  para(before ? CONSENT_CHANGED : CONSENT_LEAD);
  for (const p of consentPoints('“bible agents privacy”, or under Settings on your phone', before)) {
    say();
    say(`${paint(p.title, 'bold')}${p.fresh ? `  ${paint('new', 'mark')}` : ''}`);
    para(p.says);
  }
  say();
}

/** Asks whether agents may read what you've written. The words and the weight of the two answers are the same everywhere. */
export async function askConsent(before: string | null = null): Promise<boolean> {
  wording(before);
  const agreed = (await choose([CONSENT_YES, CONSENT_NO])) === 0;
  // a no to new wording leaves what they agreed to as it was
  const left = agreed && !!(await leftStudy());
  if (agreed || !before) await account.consent(agreed);
  if (left) await sayAside();
  say();
  say(paint(CONSENT_FOOT, 'dim'));
  return agreed;
}

export async function agents(args: string[]): Promise<void> {
  const { values, positionals } = read(args, { mode: { type: 'string' }, show: { type: 'string', multiple: true }, hide: { type: 'string', multiple: true }, yes: { type: 'boolean', short: 'y' } });
  const [what, which] = positionals;
  const patch = { mode: modeFrom(values.mode), data_access: { ...areas(values.show, true), ...areas(values.hide, false) } };

  if (what === 'allow') return allow(tidyCode(positionals.slice(1).join('')), patch);
  if (what === 'connect') {
    if (await (await import('./connect.ts')).connect(positionals.slice(1))) await (await import('../engine/install.ts')).askToShare();
    return;
  }
  // these are on this computer, account or not
  if (what === 'changes') return changes(values.json);
  if (what === 'undo') return undo(which, values.yes);
  needAccount();
  const status = await account.refresh();
  if (what === 'privacy') {
    if (!status.owner) throw new Problem('That’s decided on the device that opened this account.');
    if (status.consent) {
      if (status.consent_text !== CONSENT_TEXT_VERSION && process.stdin.isTTY && !values.yes) {
        say('You agreed that agents you connect can read your notes and study data. What it says has changed since.');
        if (await yes('Read it and choose again?')) return say((await askConsent(status.consent_text ?? 'an earlier one')) ? 'Thank you. You can take this back here at any time.' : 'OK. What you agreed to stays as it was.');
      }
      say('You’ve agreed that agents you connect can read your notes and study data.');
      if (!(await yes('Take that back? What’s been shared is erased from Bible CLI.', values.yes))) return say('Nothing was changed.');
      await account.consent(false);
      return say('Taken back. Agents can use the Scripture tools, and can’t read anything of yours.');
    }
    const agreed = await askConsent();
    if (agreed) await account.tellAgents();
    return say(agreed ? 'Thank you. You can take this back here at any time.' : 'OK. Agents can use the Scripture tools, and can’t read anything of yours.');
  }
  if (what === 'pending' || what === 'approve' || what === 'reject') {
    const items = await account.pending();
    if (what === 'pending') {
      if (values.json) return json(items);
      if (!items.length) return say('Nothing is waiting for you.');
      for (const [i, p] of items.entries()) {
        say();
        row(String(i + 1), p.title, 4);
        say(`    ${paint([KIND[p.kind], `from ${p.agent_name}`, ...(p.kind === 'edit' ? [] : p.refs.slice(0, 3)), since(p.created_at)].join(' · '), 'dim')}`);
        if (p.blocks) say(), rich(reportLines(p.blocks, await passagesFor(p.blocks), Math.min(room() - 4, 80)), 4);
        else if (p.body) say(), rich(markdown(p.body, Math.min(room() - 4, 80)), 4);
      }
      say();
      pair('Say yes to one', 'bible agents approve 1');
      return pair('Turn one away', 'bible agents reject 1');
    }
    const p = pick(items, which, 'item');
    // more may have arrived since the list was shown, so say which one this is
    if (!(await yes(`${what === 'reject' ? 'Turn away' : p.kind === 'edit' ? 'Let it do this:' : 'Keep'} “${p.title}”, from ${p.agent_name}?`, values.yes))) return say('Nothing was changed.');
    await account.act(p.id, what);
    if (what === 'approve') await account.step();
    return say(what === 'approve' ? `${p.kind === 'edit' ? 'Done' : 'Kept'}: ${p.title}` : `Turned away: ${p.title}`);
  }

  const all = await account.agents();
  if (what === 'remove') {
    const a = pick(all, which, 'agent');
    if (!(await yes(`Disconnect ${a.name}? What it saved stays.`, values.yes))) return say('Nothing was changed.');
    await account.disconnectAgent(a.id);
    return say(`${a.name} is disconnected.`);
  }
  if (what) {
    let a = pick(all, what, 'agent');
    if (patch.mode || Object.keys(patch.data_access).length) a = await account.patchAgent(a.id, patch);
    if (values.json) return json(a);
    return one(a, what, status.consent);
  }
  if (values.json) return json({ consent: status.consent, agents: all });
  if (!all.length) {
    say('No agents yet.');
    say();
    pair('Ask one from here', 'bible ask');
    return pair('Connect another app', 'bible agents connect');
  }
  say();
  all.forEach((a, i) => {
    row(String(i + 1), a.name, 4);
    say(`    ${paint([modeOf(a.mode).label, a.last_used_at ? `used ${since(a.last_used_at)}` : 'not used yet', a.pending ? `${a.pending} waiting for you` : ''].filter(Boolean).join(' · '), 'dim')}`);
  });
  say();
  if (!status.consent) say('None of them can read anything you’ve written.'), say();
  if (all.some((a) => a.pending)) pair('See what’s waiting', 'bible agents pending');
  pair('What they’ve changed', 'bible agents changes');
  pair('What one may do', 'bible agents 1');
  pair(status.consent ? 'Stop sharing your study' : 'Let them read your study', 'bible agents privacy');
}

function one(a: ConnectedAgent, n: string, consent: boolean): void {
  say();
  say(`${paint(a.name, 'bold')}${a.domain ? ` ${paint(a.domain, 'dim')}` : ''}`);
  para(modeOf(a.mode).says);
  const list = (of: typeof ACCESS) => {
    for (const x of of) {
      const on = a.data_access[x.key] && (consent || !x.study);
      say(`${paint(on ? '■' : '□', on ? 'mark' : 'dim')} ${x.label.padEnd(28)}${paint(CALLED[x.key], 'dim')}`);
    }
  };
  head('What it can read');
  list(ACCESS.filter((x) => !x.does));
  const does = doesOf(a.mode, consent);
  if (does.length) head('What else it can do'), list(does);
  if (!consent) say(), para('You haven’t agreed to share your study, so it gets only what you send it.', { how: 'dim' });
  say();
  pair('Change what it reads', `bible agents ${n} --hide notes`);
  pair('Change what it does', `bible agents ${n} --mode ${a.mode === 'full' ? 'ask' : 'save'}`);
  pair('Disconnect it', `bible agents remove ${n}`);
}

/** Letting an agent in. Typing the number its page shows is the yes: a request somebody else started shows its number on their screen, not yours. */
async function allow(code: string, patch: { mode?: AgentMode; data_access: Partial<Record<AccessKey, boolean>> }): Promise<void> {
  if (code.length !== 9) throw new Problem('Which code? It’s on the page your app opened: bible agents allow K7QF-2M9X');
  if (!(await account.trying(() => decide(code, patch)))) return;
  if (!account.status?.consent) say(), say('It can’t read anything you’ve written until you agree to that: bible agents privacy');
}
/** Null when it wasn't let in. */
async function decide(code: string, patch: { mode?: AgentMode; data_access: Partial<Record<AccessKey, boolean>> }): Promise<true | null> {
  const r = await account.request(code).catch((e: unknown) => {
    if (e instanceof GatewayError && e.status === 404) throw new Problem('That code isn’t waiting for anything. Codes last ten minutes, so it may have run out.');
    throw e;
  });
  const AGAIN = 'Go back to the app you’re connecting and start again.';
  if (r.status !== 'pending') throw new Problem(r.status === 'denied' ? `This request was turned down. ${AGAIN}` : 'That one’s already approved. Go back to your browser to finish.');
  say();
  say(paint(`Let ${r.client_name} in?`, 'bold'));
  if (r.started_from) say(`Asked from ${r.started_from}`);
  say(r.loopback ? 'Access goes to a program on that computer' : `Access goes to ${r.redirect_host}`);
  say(r.client_domain ? `It proved it’s ${r.client_domain}` : 'It chose this name itself, so only go on if you started this');
  say();
  para(MODES.find((m) => m.value === (patch.mode ?? 'full'))!.says);
  say();
  say(`The page shows one of these: ${r.numbers.map((n) => paint(String(n), 'ref')).join('  ')}`);
  const said = await type('Type the number you see there, or “no”: ');
  const number = Number(said);
  if (!Number.isInteger(number)) {
    await account.decide({ code, decision: 'deny' });
    say(`${r.client_name} wasn’t given anything.`);
    return null;
  }
  try {
    await account.decide({ code, decision: 'approve', number, ...patch });
  } catch (e) {
    if (e instanceof GatewayError && e.code === 'wrong_number') throw new Problem(`That wasn’t the number. To be safe, the request was closed and ${r.client_name} wasn’t given anything. ${AGAIN}`);
    throw e;
  }
  await account.refresh();
  await account.tellAgents({ first: true }).catch(() => undefined);
  say(`${r.client_name} is in. Go back to your browser to finish.`);
  return true;
}
