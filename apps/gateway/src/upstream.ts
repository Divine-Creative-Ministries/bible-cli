/**
 * Client for the public Scripture MCP server (mcp.biblecli.org). It is
 * stateless streamable HTTP and rejects requests whose Accept header lacks
 * either application/json or text/event-stream. Tool definitions and the
 * server instructions are cached for 10 minutes (isolate memory + Cache API).
 */
import type { Env } from './env.ts';

export interface McpTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface UpstreamInfo {
  tools: McpTool[];
  instructions: string;
  fetchedAt: number;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: Record<string, unknown>;
  error?: { code: number; message: string; data?: unknown };
}

export class UpstreamError extends Error {}

const TTL_MS = 10 * 60 * 1000;
const UPSTREAM_PROTOCOL = '2025-11-25';
const CACHE_KEY = 'https://bible-cli-gateway.internal/upstream-info/v1';

/** Annotations the directories require; upstream already sends them, this only fills gaps. */
const READ_ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

let memo: UpstreamInfo | null = null;
let inflight: Promise<UpstreamInfo> | null = null;

export async function upstreamRpc(
  env: Env,
  method: string,
  params?: Record<string, unknown>,
  id: string | number = 1,
): Promise<JsonRpcResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': UPSTREAM_PROTOCOL,
    'User-Agent': 'bible-cli-gateway/0.0.0',
  };
  if (env.GATEWAY_UPSTREAM_SECRET) headers['X-Bible-Gateway'] = env.GATEWAY_UPSTREAM_SECRET;
  let res: Response;
  try {
    res = await fetch(env.UPSTREAM_MCP_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) }),
      signal: AbortSignal.timeout(25_000),
    });
  } catch (err) {
    throw new UpstreamError(`Scripture server unreachable: ${(err as Error).message}`);
  }
  if (!res.ok) throw new UpstreamError(`Scripture server returned HTTP ${res.status}`);
  const type = res.headers.get('Content-Type') ?? '';
  const text = await res.text();
  if (type.includes('text/event-stream')) {
    // Take the JSON-RPC response carried in the SSE stream (last data: event with our id).
    const messages = text
      .split(/\r?\n\r?\n/)
      .map((evt) => evt.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n'))
      .filter(Boolean)
      .flatMap((data) => {
        try {
          return [JSON.parse(data) as JsonRpcResponse];
        } catch {
          return []; // keep-alives / non-JSON events
        }
      });
    const match = messages.reverse().find((m) => m.id === id);
    if (!match) throw new UpstreamError('Scripture server sent no response');
    return match;
  }
  try {
    return JSON.parse(text) as JsonRpcResponse;
  } catch {
    throw new UpstreamError('Scripture server sent invalid JSON');
  }
}

function normalizeTool(tool: McpTool): McpTool {
  const annotations: Record<string, unknown> = { ...READ_ANNOTATIONS, ...(tool.annotations ?? {}) };
  if (tool.title && annotations.title === undefined) annotations.title = tool.title;
  return { ...tool, annotations };
}

async function fetchInfo(env: Env): Promise<UpstreamInfo> {
  const [init, list] = await Promise.all([
    upstreamRpc(env, 'initialize', {
      protocolVersion: UPSTREAM_PROTOCOL,
      capabilities: {},
      clientInfo: { name: 'bible-cli-gateway', version: '0.0.0' },
    }),
    upstreamRpc(env, 'tools/list', {}, 2),
  ]);
  const tools = (list.result?.tools as McpTool[] | undefined) ?? [];
  if (!tools.length) throw new UpstreamError('Scripture server listed no tools');
  return {
    tools: tools.map(normalizeTool),
    instructions: typeof init.result?.instructions === 'string' ? init.result.instructions : '',
    fetchedAt: Date.now(),
  };
}

/** Cached upstream tools + instructions; serves stale data if a refresh fails. */
export async function getUpstreamInfo(env: Env): Promise<UpstreamInfo> {
  if (memo && Date.now() - memo.fetchedAt < TTL_MS) return memo;

  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (cache) {
    const hit = await cache.match(CACHE_KEY).catch(() => undefined);
    if (hit) {
      const info = (await hit.json()) as UpstreamInfo;
      if (Date.now() - info.fetchedAt < TTL_MS) return (memo = info);
    }
  }

  inflight ??= fetchInfo(env)
    .then(async (info) => {
      memo = info;
      if (cache) {
        await cache
          .put(CACHE_KEY, new Response(JSON.stringify(info), { headers: { 'Cache-Control': `max-age=${TTL_MS / 1000}` } }))
          .catch(() => undefined);
      }
      return info;
    })
    .finally(() => {
      inflight = null;
    });
  try {
    return await inflight;
  } catch (err) {
    if (memo) return memo; // stale-if-error
    throw err;
  }
}
