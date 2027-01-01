/** Calls to the gateway from a computer or a browser (contract: @bible-cli/api-schema). */
export const GATEWAY_URL = (typeof process === 'undefined' ? undefined : process.env?.BIBLE_CLI_GATEWAY_URL) ?? 'https://my.biblecli.org';

export class GatewayError extends Error {
  constructor(
    message: string,
    /** null when it couldn't be reached at all */
    readonly status: number | null,
    /** the gateway's own word for it, e.g. "sync_off", and "offline" when there was no getting to it */
    readonly code: string | null = null,
  ) {
    super(message);
  }
}

export const OFFLINE = 'Can’t reach Bible CLI right now. Check your connection.';
/** What to tell someone when a call fails. */
export const trouble = (e: unknown): string => (e instanceof GatewayError ? (e.status === null ? OFFLINE : e.message) : e instanceof Error ? e.message : String(e));

export async function call<T>(url: string, method: string, path: string, { body, token, signal }: { body?: unknown; token?: string; signal?: AbortSignal } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${url}${path}`, {
      method,
      signal,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (e) {
    throw new GatewayError(e instanceof Error ? e.message : 'Network error', null, 'offline');
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
  if (!res.ok) throw new GatewayError(data?.message ?? data?.error ?? `HTTP ${res.status}`, res.status, data?.error ?? null);
  if (data === null) throw new GatewayError('Bible CLI sent something that couldn’t be read. Try again.', res.status);
  return data;
}
