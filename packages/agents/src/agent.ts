/** The agents on a computer, the way they're shown to somebody choosing one. */

export interface Level {
  id: string;
  label: string;
  usual: boolean;
}
export interface Model {
  slug: string;
  name: string;
  usual: boolean;
  /** how hard it thinks, when that can be chosen */
  levels: { id: string; list: Level[] } | null;
}
export interface Agent {
  id: string;
  name: string;
  models: Model[];
  /** it can be asked now */
  ready: boolean;
  /** still finding out */
  looking: boolean;
  installed: boolean;
  /** what's in the way, when it can't be asked */
  why: string | null;
  canSignIn: boolean;
  canInstall: boolean;
}

export interface Provider {
  instanceId: string;
  driver: string;
  displayName?: string;
  enabled: boolean;
  installed: boolean;
  status: 'ready' | 'warning' | 'error' | 'disabled';
  auth?: { status?: string };
  message?: string;
  setup?: { canAuthenticate?: boolean; canInstall?: boolean };
  models: Array<{ slug: string; name: string; isDefault?: boolean; isLegacy?: boolean; capabilities?: { optionDescriptors?: Array<{ id: string; type: string; options?: Array<{ id: string; label: string; isDefault?: boolean }> }> } | null }>;
}
/** Whom to ask, and which of their models. */
export interface Choice {
  instanceId: string;
  model: string;
  options?: Array<{ id: string; value: string | boolean }>;
}

/** The engine talks about itself by its own name; here it's only the engine. */
const plainly = (said: string | undefined): string | null => said?.replace(/ in T3 Code settings/g, '').replace(/this T3 Code release/g, 'this version').replace(/T3 Code/g, 'Bible CLI') ?? null;

export function readAgent(p: Provider): Agent {
  const levels = (m: Provider['models'][number]): Model['levels'] => {
    const d = m.capabilities?.optionDescriptors?.find((o) => o.type === 'select' && /effort/i.test(o.id));
    return d?.options?.length ? { id: d.id, list: d.options.map((o) => ({ id: o.id, label: o.label, usual: !!o.isDefault })) } : null;
  };
  const signedOut = p.auth?.status === 'unauthenticated';
  const looking = p.enabled && p.status === 'warning' && /check/i.test(p.message ?? '') && !signedOut && !/not checked yet/i.test(p.message ?? '');
  const ready = p.enabled && p.installed && p.models.length > 0 && !signedOut && (p.status === 'ready' || (p.status === 'warning' && !looking));
  return {
    id: p.instanceId,
    name: p.displayName ?? p.driver,
    models: p.models.map((m) => ({ slug: m.slug, name: m.name, usual: !!m.isDefault, levels: levels(m) })),
    ready,
    looking,
    installed: p.installed,
    why: ready ? null : signedOut ? 'Not signed in' : p.installed ? plainly(p.message) : 'Not on this computer',
    canSignIn: !!p.setup?.canAuthenticate,
    canInstall: !!p.setup?.canInstall,
  };
}

/** "Claude Opus 5.6", "GPT-6.3-Astra": a model's own name, with its agent's when that doesn't say whose it is. */
export const modelName = (agent: Agent, model: Model): string => (model.name.toLowerCase().includes(agent.name.toLowerCase().split(' ')[0]!) ? model.name : `${model.name}, ${agent.name}`);
