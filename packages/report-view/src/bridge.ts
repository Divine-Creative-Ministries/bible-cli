/**
 * Talking to the chat app around this page, over postMessage (MCP Apps,
 * 2026-01-26). It hands over what to show, and the page asks it to call a tool,
 * go full screen, open a link, or pass something to the agent.
 */
import { FAMILY_KEY, MAP_KEY, PAGE_KEY } from '@bible-cli/api-schema';
import type { PlaceMap } from '@bible-cli/facts/map';
import type { Family } from './family.ts';

export type Json = Record<string, unknown>;
export interface HostContext {
  theme?: 'light' | 'dark';
  displayMode?: string;
  availableDisplayModes?: string[];
  safeAreaInsets?: { top: number; right: number; bottom: number; left: number };
  toolInfo?: { tool?: { name?: string } };
}

/** What the chat has said about itself. A chat that lacks something simply doesn't get the button for it. */
export const host: { context: HostContext; can: { serverTools?: unknown; message?: unknown; openLinks?: unknown; updateModelContext?: unknown } } = { context: {}, can: {} };

/** What marks something as done by hand here, and not by the agent. It comes with every page. */
let key: string | undefined;
const keep = (result: Json) => {
  const k = (result._meta as Json | undefined)?.[PAGE_KEY];
  if (typeof k === 'string') key = k;
};
/** The map that came beside a page, when it's of a place and the chat passes it on. */
export const mapIn = (result: Json): PlaceMap | null => ((result._meta as Json | undefined)?.[MAP_KEY] as PlaceMap | undefined) ?? null;
/** And a person's family, on theirs. */
export const familyIn = (result: Json): Family | null => ((result._meta as Json | undefined)?.[FAMILY_KEY] as Family | undefined) ?? null;
/** Whether what's written here will have the user's own name on it. The key starts with when it runs out, in seconds, and a chat can be opened again long after that. */
export const isTheirs = () => key !== undefined && Number(key.split('.')[0]) * 1000 > Date.now();
/** Whether the page came with a key that has run out. Any other page brings a new one. */
export const keyIsOld = () => key !== undefined && !isTheirs();

let nextId = 1;
const waiting = new Map<number, { ok: (r: Json) => void; no: (e: Error) => void }>();
const post = (m: Json) => window.parent.postMessage({ jsonrpc: '2.0', ...m }, '*');
export const notify = (method: string, params: Json = {}) => post({ method, params });
export const request = (method: string, params: Json) =>
  new Promise<Json>((ok, no) => {
    const id = nextId++;
    waiting.set(id, { ok, no });
    post({ id, method, params });
  });

/** Something the user did here themselves, by way of the agent's own tools. */
export const byHand = (name: string, args: Json) => request('tools/call', { name, arguments: isTheirs() ? { ...args, page_key: key } : args });

/** `heard` gets everything the chat says that isn't an answer. */
export function listen(heard: (method: string, params: Json) => void): void {
  window.addEventListener('message', (event: MessageEvent) => {
    // the frame around this page is the only one with anything to say
    if (event.source !== window.parent) return;
    const m = event.data as Json | null;
    if (!m || m.jsonrpc !== '2.0') return;
    if (typeof m.method !== 'string') {
      const w = waiting.get(m.id as number);
      waiting.delete(m.id as number);
      if (m.error) w?.no(new Error(String((m.error as Json).message ?? 'It didn’t work.')));
      else {
        keep((m.result ?? {}) as Json);
        w?.ok((m.result ?? {}) as Json);
      }
      return;
    }
    if (m.method === 'ui/resource-teardown' || m.method === 'ping') return post({ id: m.id, result: {} });
    if (m.id !== undefined) return post({ id: m.id, error: { code: -32601, message: 'Method not found' } });
    if (m.method === 'ui/notifications/tool-result') keep((m.params ?? {}) as Json);
    heard(m.method, (m.params ?? {}) as Json);
  });
}

const html = document.documentElement;
/** Takes in what the chat says about how it looks: light or dark, inline or the whole screen, and what's over the edges. */
export function dress(c: HostContext): void {
  host.context = { ...host.context, ...c };
  html.dataset.theme = host.context.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  html.dataset.mode = host.context.displayMode ?? 'inline';
  const s = host.context.safeAreaInsets;
  for (const side of ['top', 'right', 'bottom', 'left'] as const) html.style.setProperty(`--in-${side}`, `${Number(s?.[side]) || 0}px`);
}

export const full = () => host.context.displayMode === 'fullscreen';
export const canFill = () => !full() && !!host.context.availableDisplayModes?.includes('fullscreen');
/**
 * Asks for the whole screen, and says whether it got it. Chats only listen to
 * this straight after a tap, so call it before anything that takes time.
 */
export async function fill(): Promise<boolean> {
  if (full()) return true;
  if (!canFill()) return false;
  const r = await request('ui/request-display-mode', { mode: 'fullscreen' }).catch(() => ({}) as Json);
  if (r.mode !== 'fullscreen') return false;
  dress({ displayMode: 'fullscreen' });
  return true;
}

export const openLink = (url: string) => void request('ui/open-link', { url }).catch(() => undefined);
/** Puts something in the conversation as the person's own words. */
export const say = (text: string) => request('ui/message', { role: 'user', content: [{ type: 'text', text }] });
