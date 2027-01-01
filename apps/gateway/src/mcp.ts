/**
 * MCP over streamable HTTP (JSON responses, stateless — no Mcp-Session-Id).
 * Scripture tools are forwarded to upstream under the same names/schemas;
 * user tools are answered from the user's Durable Object with consent, data
 * access, mode and the daily limit enforced here on every call (plan §5.2–5.4).
 */
import { parseRef, RefError } from '@divine-creative-ministries/bible-core';
import { CARD_INSTRUCTIONS, CARD_VIEW_URI, CARDS_VIEW_URI, CHANGE_VIEW_URI, dayNumber, FAMILY_KEY, folderCalled, guideLines, isPlain, kindOf, lookLink, MAP_KEY, mergeGuide, PAGE_VIEW_URI, PAGES, PICTURES_VIEW_URI, placesAround, PRACTICE_VIEW_URI, REPORT_VIEW_URI, reportMarkdown, SHOW_IT, SHOWING_INSTRUCTIONS, TURNS, USER_DATA_INSTRUCTIONS, USER_PROMPTS, USER_TOOLS, WIDGET_LIMITS, widgetLines, type AppPage, type CanEdit, type ColorLegendEntry, type CurrentReading, type Folder, type HighlightKey, type Place, type ShownPage, type ShownReport, type ShownWidget, type UserToolDef, type WidgetDesign } from '@bible-cli/api-schema';
import { colorOn } from '@bible-cli/open-light/hues';
import { besideAsk, buildBeside } from './beside.ts';
import { byHand, pageMeta } from './by-hand.ts';
import { describeNames, dictionaryAsk, dictionaryIn, readDictionary } from './dictionary.ts';
import { meaningsAsk, meaningsIn, readMeanings } from './meanings.ts';
import { withScholars } from './seen-before.ts';
import { notesIn, readStudyBible, studyBibleAsk } from './study-bible.ts';
import { ON_RECORD, readWhole } from './studied.ts';
import { origin, type Env } from './env.ts';
import { plainRef } from '@bible-cli/scripture/names';
import { passageLink, passagePath, SITE } from '@bible-cli/study/links';
import { saidSlug } from '@bible-cli/study/openLinks';
import { addTarget, guideMore, planShown, tooMuch } from './guide.ts';
import { wayFor } from './journey.ts';
import { familyFor, mapFor } from './named.ts';
import { buildCard, buildPage, buildPractice, cardAsk, chapterFinder, PAGE_ACCESS, pageAsk, pageWords, practiceAsk, questionPage, savedPage } from './pages.ts';
import { asResearch, fillReport, fromResearch, lookUpPassages, scriptureLookup, type Lookup } from './report.ts';
import { audioHome } from './sound.ts';
import { readView, VIEWS } from './view.ts';
import { getUpstreamInfo, upstreamRpc, UpstreamError, type McpTool } from './upstream.ts';
import { FIND_KINDS, type FindKind } from './find.ts';
import { openWhat } from './opening.ts';
import type { AgentContext, EditOutcome, OpenOutcome, QuestionView, QuestionWriteOutcome, UserStore, WriteOutcome } from './user-store.ts';
import { buildKept, keptAsk } from './their-words.ts';
import { checkWidget, lookIn, WIDGETS_FULL, widgetWords, widgetYours, withWords } from './widget.ts';
import {
  isEditTool,
  isQuestionWriteTool,
  validateEdit,
  validateLayout,
  validateListQuestions,
  validateQuestionWrite,
  validateWrite,
  ValidationError,
  type EditTool,
  type QuestionWriteTool,
} from './validate.ts';
import { json, readCapped } from './util.ts';

export const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;
const MAX_BODY_BYTES = 1_000_000;
/** Who this is, and the pictures a chat can put next to the name. They're in public/, with a favicon.ico for the ones that look there. */
export const serverInfo = (at: string) => ({
  name: 'bible-cli-gateway', title: 'Bible CLI', version: '0.1.0',
  websiteUrl: 'https://biblecli.org',
  icons: [{ src: `${at}/icon-192.png`, mimeType: 'image/png', sizes: ['192x192'] }, { src: `${at}/icon.svg`, mimeType: 'image/svg+xml', sizes: ['any'] }],
});

type Id = string | number | null;
interface JsonRpcRequest {
  jsonrpc?: string;
  id?: Id;
  method?: string;
  params?: Record<string, unknown>;
}

export interface McpCaller {
  userId: string;
  agent: AgentContext;
  store: DurableObjectStub<UserStore>;
}

const USER_TOOL_MAP = new Map<string, UserToolDef>(USER_TOOLS.map((t) => [t.name, t]));

const rpcResult = (id: Id, result: unknown) => ({ jsonrpc: '2.0' as const, id, result });
const rpcError = (id: Id, code: number, message: string, data?: unknown) => ({
  jsonrpc: '2.0' as const,
  id,
  error: data === undefined ? { code, message } : { code, message, data },
});

/** A tool result whose JSON is both readable text and structuredContent. */
function toolResult(body: Record<string, unknown>, isError = false) {
  return { content: [{ type: 'text', text: JSON.stringify(body, null, 2) }], structuredContent: body, isError };
}
function toolError(message: string, extra: Record<string, unknown> = {}) {
  return toolResult({ error: message, ...extra }, true);
}

export function negotiateProtocol(requested: unknown): string {
  return typeof requested === 'string' && (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
    ? requested
    : SUPPORTED_PROTOCOL_VERSIONS[0];
}

const VIEW_URI = { report: REPORT_VIEW_URI, page: PAGE_VIEW_URI, card: CARD_VIEW_URI, cards: CARDS_VIEW_URI, pictures: PICTURES_VIEW_URI, practice: PRACTICE_VIEW_URI, change: CHANGE_VIEW_URI } as const;

/** A Scripture tool as it is, and where to go from it when the user should see what it found. */
export const sayShow = (tool: McpTool): McpTool => (Object.hasOwn(SHOW_IT, tool.name) ? { ...tool, description: [tool.description, SHOW_IT[tool.name]].filter(Boolean).join(' ') } : tool);

/** User tools as MCP tool definitions, filtered by mode (write tools hidden for read_only). */
export function userToolDefinitions(mode: AgentContext['mode']): McpTool[] {
  return USER_TOOLS.filter((t) => !(mode === 'read_only' && t.kind === 'write')).map((t) => ({
    name: t.name,
    title: t.annotations.title,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: { ...t.annotations },
    // the flat key is the older spelling, which some apps still look for
    ...(t.view ? { _meta: { ui: { resourceUri: VIEW_URI[t.view] }, 'ui/resourceUri': VIEW_URI[t.view] } } : {}),
    // an app that knows this doesn't offer it to the agent. One that doesn't still gets the same checks
    ...(t.page ? { _meta: { ui: { visibility: ['app'] } } } : {}),
  }));
}

/** Cap batch size so one request can't fan out into unbounded upstream/DO calls. */
const MAX_BATCH = 20;

const appSettingsHint = (agent: AgentContext) =>
  `open the Bible CLI app → Agents → ${agent.displayName}`;
const readOnlyMessage = (agent: AgentContext) =>
  `This agent is set to Read only, so it can't save. To let it save, ${appSettingsHint(agent)} and change its mode.`;
const pendingMessage = (reason: 'mode' | 'daily_limit' | undefined) =>
  reason === 'daily_limit'
    ? `Not saved yet: this agent reached its daily save limit, so the item is waiting in the user's Pending approvals in the Bible CLI app.`
    : `Not saved yet: this agent is set to Approval required, so the item is waiting in the user's Pending approvals in the Bible CLI app.`;
/** What still works in an account with no room left: nothing here adds to it. */
const NEEDS_NO_ROOM = new Set(['open_in_app', 'delete_items', 'undo_change']);
const NO_ROOM = "The user's Bible CLI account has no room left. They can make some by deleting things they don't need in the app.";
const COLUMN_LABEL = { inbox: 'Inbox', researching: 'Researching', answered: 'Answered' } as const;
/** How a data-access flag reads in a sentence ("turned off … access"). */
const ACCESS_LABEL: Record<string, string> = { current_reading: 'current-reading' };

export async function handleMcpPost(request: Request, env: Env, ctx: ExecutionContext, caller: McpCaller): Promise<Response> {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY_BYTES) {
    return json(rpcError(null, -32600, 'Request too large'), { status: 413 });
  }
  // Content-Length can be absent (chunked): enforce the cap while reading.
  const raw = await readCapped(request, MAX_BODY_BYTES);
  if (raw === null) return json(rpcError(null, -32600, 'Request too large'), { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(rpcError(null, -32700, 'Parse error: body must be JSON-RPC 2.0'), { status: 400 });
  }
  const batch = Array.isArray(body);
  const messages = (batch ? body : [body]) as JsonRpcRequest[];
  if (messages.length === 0) return json(rpcError(null, -32600, 'Invalid Request: empty batch'), { status: 400 });
  if (messages.length > MAX_BATCH) return json(rpcError(null, -32600, `Invalid Request: at most ${MAX_BATCH} messages per batch`), { status: 400 });

  const responses: unknown[] = [];
  for (const msg of messages) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') {
      responses.push(rpcError(null, -32600, 'Invalid Request'));
      continue;
    }
    // Notifications and client responses get no reply.
    if (msg.method === undefined || msg.id === undefined) continue;
    responses.push(await dispatch(msg as JsonRpcRequest & { method: string; id: Id }, env, ctx, caller));
  }
  if (responses.length === 0) return new Response(null, { status: 202 });
  return json(batch ? responses : responses[0]);
}

async function dispatch(msg: JsonRpcRequest & { method: string; id: Id }, env: Env, ctx: ExecutionContext, caller: McpCaller) {
  const { id, method } = msg;
  const params = msg.params ?? {};
  try {
    switch (method) {
      case 'initialize': {
        let upstreamInstructions = '';
        try {
          upstreamInstructions = (await getUpstreamInfo(env)).instructions;
        } catch (err) {
          console.error('upstream initialize failed', err);
        }
        return rpcResult(id, {
          protocolVersion: negotiateProtocol(params.protocolVersion),
          capabilities: { tools: { listChanged: false }, prompts: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: serverInfo(origin(env)),
          instructions: instructionsFor(upstreamInstructions),
        });
      }
      case 'ping':
        return rpcResult(id, {});
      case 'tools/list': {
        let upstream: McpTool[] = [];
        try {
          upstream = (await getUpstreamInfo(env)).tools;
        } catch (err) {
          console.error('upstream tools/list failed; serving user tools only', err);
        }
        return rpcResult(id, { tools: [...upstream.map(sayShow), ...userToolDefinitions(caller.agent.mode)] });
      }
      case 'tools/call':
        return rpcResult(id, await callTool(params, env, ctx, caller));
      case 'resources/list':
        return rpcResult(id, { resources: VIEWS });
      case 'resources/templates/list':
        return rpcResult(id, { resourceTemplates: [] });
      case 'resources/read': {
        const contents = readView(params.uri, env);
        return contents ? rpcResult(id, { contents }) : rpcError(id, -32002, `Resource not found: ${String(params.uri)}`);
      }
      case 'prompts/list':
        return rpcResult(id, { prompts: USER_PROMPTS.map(({ name, title, description, arguments: args }) => ({ name, title, description, arguments: args })) });
      case 'prompts/get': {
        const prompt = USER_PROMPTS.find((p) => p.name === params.name);
        if (!prompt) return rpcError(id, -32602, `Unknown prompt: ${String(params.name)}`);
        const given = (params.arguments ?? {}) as Record<string, unknown>;
        const missing = prompt.arguments.find((a) => a.required && (typeof given[a.name] !== 'string' || !String(given[a.name]).trim()));
        if (missing) return rpcError(id, -32602, `The prompt "${prompt.name}" needs '${missing.name}'.`);
        // an argument is one line of the user's words, so it can't pose as more instructions
        const text = prompt.text((key) => (typeof given[key] === 'string' ? (given[key] as string).replace(/\s+/g, ' ').trim().slice(0, 300) : ''));
        return rpcResult(id, { description: prompt.description, messages: [{ role: 'user', content: { type: 'text', text } }] });
      }
      default:
        return rpcError(id, -32601, `Method not found: ${method}`);
    }
  } catch (err) {
    if (err instanceof UnknownToolError) return rpcError(id, -32602, err.message);
    console.error('mcp dispatch error', err);
    return rpcError(id, -32603, 'Internal error');
  }
}

/**
 * What an agent is told, with what matters most first, because some apps cut it
 * off: how to study, then that verses are shown and not typed, then which tool
 * is for what. How to study is the Scripture server's own text, up to its first
 * heading.
 */
export function instructionsFor(upstream: string): string {
  const heading = upstream.search(/\n\n## /);
  const [how, tools] = heading < 0 ? [upstream, ''] : [upstream.slice(0, heading), upstream.slice(heading)];
  return [how, SHOWING_INSTRUCTIONS, tools, CARD_INSTRUCTIONS, USER_DATA_INSTRUCTIONS]
    .map((part) => part.trim())
    .filter(Boolean)
    .join('\n\n');
}

class UnknownToolError extends Error {}

async function callTool(params: Record<string, unknown>, env: Env, ctx: ExecutionContext, caller: McpCaller) {
  const name = params.name;
  if (typeof name !== 'string' || !name) throw new UnknownToolError('Invalid params: tools/call needs a tool name');
  const args = (params.arguments ?? {}) as Record<string, unknown>;
  const { agent, store } = caller;

  const userTool = USER_TOOL_MAP.get(name);
  if (!userTool) return forwardScriptureTool(name, params, env, ctx, caller);

  if (name === 'show_report') return showReport(args, env, ctx, caller);
  if (name === 'show_widget') return widget(name, args, env, ctx, caller);
  if (name === 'open_page' || name === 'turn_page' || userTool.view === 'card' || userTool.view === 'cards' || userTool.view === 'pictures' || userTool.view === 'practice') return openPage(userTool, args, env, ctx, caller);

  // ---- write tools ----
  if (userTool.kind === 'write') {
    if (agent.mode === 'read_only') {
      ctx.waitUntil(store.logActivity(agent.agentId, name, 'denied'));
      return toolError(readOnlyMessage(agent), { status: 'read_only' });
    }
    if (agent.full && !NEEDS_NO_ROOM.has(name)) {
      ctx.waitUntil(store.logActivity(agent.agentId, name, 'denied'));
      return toolError(`Nothing was saved. ${NO_ROOM}`, { status: 'full' });
    }
    if (isQuestionWriteTool(name)) return questionWrite(name, args, env, ctx, caller);
    if (name === 'save_report') return saveReport(args, env, caller);
    if (name === 'save_widget') return widget(name, args, env, ctx, caller);
    if (name === 'add_to_plan') return addToPlan(args, env, ctx, caller);
    if (name === 'format_note') return stopped(userTool, ctx, caller) ?? formatNote(args, env, ctx, caller);
    if (name === 'open_in_app') return stopped(userTool, ctx, caller) ?? openInApp(args, env, ctx, caller);
    if (isEditTool(name)) return stopped(userTool, ctx, caller) ?? editStudy(name, args, env, ctx, caller);
    let valid;
    try {
      valid = validateWrite(name, args);
    } catch (err) {
      if (err instanceof ValidationError) {
        ctx.waitUntil(store.logActivity(agent.agentId, name, 'invalid'));
        return toolError(err.message);
      }
      throw err;
    }
    // a note they wrote on a page here is theirs, whichever chat it's in
    if (valid.kind === 'note' && (await byHand(args, env, caller))) valid.payload = { ...valid.payload, yours: true };
    if (valid.kind === 'research') {
      const { says } = await store.studied(agent.agentId, valid.anchors);
      const own = typeof valid.payload.method === 'string' ? valid.payload.method.split('\n') : [];
      valid.payload = { ...valid.payload, method: onRecord(says, own).join('\n').slice(0, 5_000) || null };
    }
    const outcome = await store.write(agent.agentId, {
      kind: valid.kind, tool: name, title: valid.title, anchors: valid.anchors, refs: valid.refs, payload: valid.payload,
    });
    if (outcome.status === 'denied') {
      return toolError(outcome.message === 'read_only' ? readOnlyMessage(agent) : outcome.message);
    }
    const app_url = `${origin(env)}/app/${outcome.kind}/${outcome.id}`;
    const message =
      outcome.status !== 'saved' ? pendingMessage(outcome.reason)
      : outcome.kind === 'plan' ? `Saved to the user's Bible CLI app, under Plans${about(valid.refs)}. They can open it to see every day. To put more with it later, call add_to_plan with this id.`
      : `Saved to the user's Bible CLI journal${valid.payload.folder_name ? `, in the folder “${String(valid.payload.folder_name)}”` : ''}${about(valid.refs)}.`;
    const page = savedPage(outcome.kind, outcome.id, valid, agent.displayName, (p) => planShown(p, (p.guide ?? null) as never, true));
    return drawn({ ...outcome, app_url, refs: valid.refs, message }, env, caller, page);
  }

  // ---- read tools ----
  const no = stopped(userTool, ctx, caller);
  if (no) return no;
  if (name === 'open_report') return openReport(args, env, ctx, caller);
  if (name === 'bible_dictionary') return fromABook(name, 'The dictionary', () => readDictionary(dictionaryAsk(args), env), ctx, caller);
  if (name === 'study_bible') return fromABook(name, 'The study notes', () => readStudyBible(studyBibleAsk(args), env), ctx, caller);
  if (name === 'word_meanings') return fromABook(name, 'The meanings', () => readMeanings(meaningsAsk(args), env), ctx, caller);
  const body = await readUserTool(userTool, args, caller);
  if ('error' in body) {
    ctx.waitUntil(store.logActivity(agent.agentId, name, 'invalid'));
    return toolError(String(body.error));
  }
  const count = typeof body.count === 'number' ? body.count : null;
  ctx.waitUntil(store.logActivity(agent.agentId, name, 'ok', count));
  return toolResult(body);
}

/** bible_dictionary, study_bible and word_meanings: words to read, and no page. */
async function fromABook(tool: string, what: string, read: () => Promise<string>, ctx: ExecutionContext, { agent, store }: McpCaller) {
  try {
    const text = await read();
    ctx.waitUntil(store.logScripture(agent.agentId, tool, []));
    return { content: [{ type: 'text', text }], isError: false };
  } catch (err) {
    const wrong = err instanceof ValidationError;
    if (!wrong) console.error(`${tool} couldn’t be read`, err);
    ctx.waitUntil(store.logActivity(agent.agentId, tool, wrong ? 'invalid' : 'error'));
    return toolError(wrong ? err.message : `${what} can’t be read right now. Try again in a minute.`);
  }
}

const SEEN = "An app that draws Bible CLI's pages shows it to them, so don't repeat it.";
/** What a save says, with what the page in the chat needs to draw it. That part is only for drawing, so it isn't in the words. */
async function drawn(said: Record<string, unknown>, env: Env, caller: McpCaller, page?: AppPage, more: Pick<ShownPage, 'can_edit'> = {}) {
  const { agent } = caller;
  const body = page ? { ...said, message: `${said.message} ${SEEN}` } : said;
  const { content } = toolResult(body);
  return { content, structuredContent: { ...body, agent: agent.displayName, can_save: agent.mode !== 'read_only', ...(page ? { page, ...more } : {}) }, ...(page ? await pageMeta(env, caller) : {}), isError: false };
}

/** What to say instead when the user hasn't agreed, or turned this off for this agent. */
function stopped(tool: UserToolDef, ctx: ExecutionContext, { agent, store }: McpCaller) {
  if (tool.needsConsent && !agent.consent) {
    ctx.waitUntil(store.logActivity(agent.agentId, tool.name, 'consent_needed'));
    return toolResult({
      status: 'consent_needed',
      message:
        "The user hasn't allowed agents to read their personal Bible CLI data yet. Ask them to open the Bible CLI app → Agents if they want to allow it. That covers the page they're on, their notes, highlights, questions, plans, research and reading history. Scripture tools and passages they send you still work.",
    });
  }
  if (tool.changes && !agent.mayChange) {
    ctx.waitUntil(store.logActivity(agent.agentId, tool.name, 'consent_needed'));
    return toolResult({
      status: 'consent_needed',
      message:
        "The user agreed to agents reading their study before agents could change what's in it, so nothing was changed. Ask them to open the Bible CLI app, where they can read the new wording and agree to it. Reading, and saving new things, still work.",
    });
  }
  if (tool.changes && !agent.dataAccess.edits) {
    ctx.waitUntil(store.logActivity(agent.agentId, tool.name, 'access_off'));
    return toolResult({ status: 'access_off', message: `The user doesn't let this agent change what's there already. It can still save new things. They can turn it on if they want: ${appSettingsHint(agent)}.` });
  }
  if (tool.access === 'open' && !agent.dataAccess.open) {
    ctx.waitUntil(store.logActivity(agent.agentId, tool.name, 'access_off'));
    return toolResult({ status: 'access_off', message: `The user doesn't let this agent open things in their app. Give them the reference or a link instead. They can turn it on if they want: ${appSettingsHint(agent)}.` });
  }
  // a search of everything looks at the parts that are on, so it's stopped only when none are
  const off = tool.name === 'search_my_study' ? (findable(agent).length ? null : 'notes, research and questions') : tool.access && !agent.dataAccess[tool.access] ? (ACCESS_LABEL[tool.access] ?? tool.access) : null;
  if (off) {
    ctx.waitUntil(store.logActivity(agent.agentId, tool.name, 'access_off'));
    return toolResult({
      status: 'access_off',
      message: `The user turned off ${off} access for this agent. They can turn it on if they want: ${appSettingsHint(agent)}.`,
    });
  }
  return null;
}

/** The kinds of thing this agent may search. */
const FIND_ACCESS = { note: 'notes', research: 'research', question: 'questions' } as const;
const findable = (agent: AgentContext): FindKind[] => FIND_KINDS.filter((k) => agent.dataAccess[FIND_ACCESS[k]]);
/** " (John 15:1–11)", or nothing when it isn't about a passage */
const about = (refs: string[]) => (refs.length ? ` (${refs.join('; ')})` : '');

// --------------------------------------------------------------- reports

const NO_SCRIPTURE = 'The Scripture tools are temporarily unavailable. Try again in a minute.';
const savedMessage = (refs: string[]) => `Saved to the user's Bible CLI journal, under Research${about(refs)}.`;

/** The report itself for an app that can draw it, and the same in words for one that can't. */
function shown(body: ShownReport, lead: string) {
  const { title, summary, blocks, sources } = body.report;
  const text = [`# ${title}`, summary, reportMarkdown(blocks, body.passages), sources.length ? `Made from: ${sources.join('; ')}` : null].filter(Boolean).join('\n\n');
  return { content: [{ type: 'text', text: `${lead}\n\n---\n\n${text}` }], structuredContent: body as unknown as Record<string, unknown>, isError: false };
}

/** What a study was made from: what we saw first, and then its own list, which can't say it's from us. */
const onRecord = (says: string | null, own: readonly string[]): string[] => [...(says ? [says] : []), ...own.filter((line) => !line.trimStart().startsWith(ON_RECORD))];

async function showReport(args: Record<string, unknown>, env: Env, ctx: ExecutionContext, { agent, store }: McpCaller) {
  let filled;
  try {
    filled = await fillReport(scriptureLookup(env, ctx), args);
  } catch (err) {
    const unavailable = err instanceof UpstreamError;
    if (!unavailable && !(err instanceof ValidationError)) throw err;
    ctx.waitUntil(store.logActivity(agent.agentId, 'show_report', unavailable ? 'error' : 'invalid'));
    return toolError(unavailable ? NO_SCRIPTURE : err.message);
  }
  const { report, passages } = filled;
  const { says, unread } = await store.studied(agent.agentId, report.anchors);
  report.sources = onRecord(says, report.sources);
  const lead = `The user can see this report in the chat, so don't repeat it. If this app only shows text, show them what follows instead.${unread ? ` It tells them that you haven't read all of ${unread} here. If what you say rests on ${unread.includes(',') ? 'those' : 'that'}, read ${unread.includes(',') ? 'them' : 'it'} with read and show the report again.` : ''}`;
  // an agent that can only read has nothing to keep it with, and a full account nowhere to
  const out = agent.mode === 'read_only' || agent.full ? null : ((await store.keepReport(agent.agentId, { title: report.title, payload: asResearch(filled), anchors: report.anchors, refs: report.refs })) as { draft_id: string } | WriteOutcome | { status: 'denied'; message: string });
  if (out && 'id' in out) {
    const next = `To change it, show the whole new version with replaces "${out.id}".`;
    return shown(
      { report, passages, draft_id: null, id: out.id, status: out.status, by: agent.displayName, app_url: `${origin(env)}/app/research/${out.id}` },
      `${lead} ${out.status === 'saved' ? `It's kept in their Bible CLI journal, under Research. ${next}` : pendingMessage(out.reason)}`,
    );
  }
  ctx.waitUntil(store.logActivity(agent.agentId, 'show_report', 'ok', report.blocks.length));
  const draft_id = out && 'draft_id' in out ? out.draft_id : null;
  const next = draft_id ? `To keep it when they ask, call save_report with draft_id "${draft_id}".` : agent.mode === 'read_only' ? 'You have read-only access, so you can’t save it for them.' : NO_ROOM;
  return shown({ report, passages, draft_id, id: null, status: 'draft', by: null, app_url: null }, `${lead} It isn't saved. ${next}`);
}

async function saveReport(args: Record<string, unknown>, env: Env, { agent, store }: McpCaller) {
  if (typeof args.draft_id !== 'string' || !args.draft_id) return toolError(`'draft_id' is required. show_report gives you one.`);
  const out = await store.saveDraft(agent.agentId, args.draft_id);
  if ('message' in out) return toolError(out.message === 'read_only' ? readOnlyMessage(agent) : out.message);
  const app_url = `${origin(env)}/app/research/${out.id}`;
  return toolResult({ ...out, app_url, message: out.status === 'saved' ? savedMessage(out.refs) : pendingMessage(out.reason) });
}

async function openReport(args: Record<string, unknown>, env: Env, ctx: ExecutionContext, { agent, store }: McpCaller) {
  if (typeof args.id !== 'string' || !args.id) return toolError(`'id' is required. Find it with search_research.`);
  const [item] = (await store.readItems('get_research', { id: args.id })) as unknown as Item[];
  ctx.waitUntil(store.logActivity(agent.agentId, 'open_report', 'ok', item ? 1 : 0));
  if (!item) return toolResult({ status: 'not_found', id: args.id, count: 0 });
  const report = fromResearch(item);
  // without the words, each passage still shows where it is
  const passages = await lookUpPassages(scriptureLookup(env, ctx), report.blocks).catch((err: unknown) => {
    if (err instanceof UpstreamError) return {};
    throw err;
  });
  return shown(
    { report, passages, draft_id: null, id: String(item.id), status: 'saved', by: (item.source as { display_name?: string }).display_name ?? null, app_url: `${origin(env)}/app/research/${String(item.id)}` },
    `The user can see this saved report in the chat, so don't repeat it. If this app only shows text, show them what follows instead.`,
  );
}

// ----------------------------------------------------------------- pages

/** Where a page opens in the app: a link the website answers for the Bible, and one of the user's own things by its id. */
function pageLink(page: AppPage, env: Env): string | null {
  switch (page.kind) {
    case 'bible':
      return page.verses.length ? passageLink(page.translation, page.verses.map((v) => page.book * 1e6 + page.chapter * 1e3 + v)) : SITE + passagePath(page.translation, page.book, page.chapter);
    case 'verse':
      return passageLink(page.translation, Array.from({ length: page.end - page.start + 1 }, (_, i) => page.start + i));
    case 'card':
      return page.passages[0]!.url;
    case 'learn':
      return page.passage.url;
    case 'kept': {
      // each of several opens by itself
      const [one, more] = page.things;
      return more || !one ? null : one.of === 'note' ? `${origin(env)}/app/note/${one.id}` : one.passage.url;
    }
    case 'word':
      // a word opens over a verse that has it
      return page.uses ? lookLink(passageLink('BSB', [page.uses.verses[0]!.start]), 'interlinear', page.word.strongs.toUpperCase().replace(/[A-Z]$/, '')) : null;
    case 'everywhere':
      return `${origin(env)}/app/search/${saidSlug(page.words)}`;
    case 'named':
      return `${origin(env)}/app/search/${saidSlug(page.name)}`;
    case 'time':
      return page.about ? `${origin(env)}/app/search/${saidSlug(page.of)}` : page.chapter ? SITE + passagePath('BSB', Math.floor(page.chapter / 1000), page.chapter % 1000) : null;
    case 'journey':
      return passageLink(page.translation, [page.stops[page.at]!.start]);
    case 'find':
      return passageLink(page.translation, [page.verses[0]!.verses[0]?.id ?? 0]);
    case 'echoes':
      // a whole chapter opens at its top, and a verse at the verse
      return page.ref.includes(':') ? passageLink(page.translation, [page.verses[0]!.start]) : SITE + passagePath(page.translation, page.book, page.chapter);
    case 'note':
      return `${origin(env)}/app/note/${page.note.id}`;
    case 'question':
      return `${origin(env)}/app/question/${page.question.id}`;
    case 'plan':
      return `${origin(env)}/app/plan/${page.plan.id}`;
    case 'today':
      // each of several opens as a page here first
      return page.plans.length === 1 && !page.more ? `${origin(env)}/app/plan/${page.plans[0]!.id}` : null;
    case 'report':
      return `${origin(env)}/app/research/${page.id}`;
    case 'change': {
      const { opens } = page.change;
      return opens && (opens.startsWith('https:') ? opens : `${origin(env)}/app/${opens}`);
    }
    default:
      return null;
  }
}

/** What agents may still ask open_page for: it had these before they had tools of their own, and an app can hold on to an older list of tools. */
const OPENS = [...PAGES, 'verse', 'word'] as const;
const CARD_SEEN = "The user can see this as a card in the chat, so don't type its words out as well. If this app only shows text, quote from what follows instead.";
const PAGE_SEEN = "The user can see this page of Bible CLI in the chat and move around in it, so don't repeat it. If this app only shows text, show them what follows instead.";
const TODAY_SEEN = "The user can see this on a card in the chat. They read it, listen to it and mark it read there, so don't list it again, and don't mark it for them unless they ask. If this app only shows text, tell them what follows instead.";
const QUIZ_SEEN = "The user can see the quiz on a card in the chat, one question at a time, and answers it there. Don't write the questions out, and don't give an answer away, not even in passing. The card tells them what's right and why. When they've finished they can bring how it went back to you: go over what they missed, and what they wrote in their own words. If this app only shows text, ask these yourself instead, one at a time, and wait for each answer before you say what's right.";
const LEARN_SEEN = "The user can see the verse on a card in the chat, where they cover more and more of it as they learn it, so don't type it out. If this app only shows text, give them the verse that follows, then again with some words left out for them to fill in, a few more each time.";

/** What the user can change from a page by hand. It goes through the agent's own tools, so it's only what this agent may change. */
async function canEdit(page: AppPage, { agent, store }: McpCaller): Promise<Pick<ShownPage, 'can_edit'>> {
  if (!['bible', 'card', 'kept', 'plan', 'today', 'change'].includes(page.kind) || agent.mode === 'read_only' || !agent.consent || !agent.mayChange || !agent.dataAccess.edits) return {};
  return { can_edit: { colors: agent.dataAccess.highlights && page.kind !== 'plan' && page.kind !== 'today' ? ((await store.colors()) as CanEdit['colors']) : [], plans: agent.dataAccess.plans } };
}

/** What a chat hands to the page and not to the model: the key to it, and the map of a place or a journey, or somebody's family. */
async function besideIt(page: AppPage, near: Place | null, env: Env, caller: McpCaller): Promise<{ _meta?: Record<string, unknown> }> {
  const [map, family] = page.kind === 'named' ? await Promise.all([mapFor(page, near), familyFor(page)]) : [page.kind === 'journey' ? await wayFor(page) : null, null];
  const meta = { ...(await pageMeta(env, caller))._meta, ...(map ? { [MAP_KEY]: map } : {}), ...(family ? { [FAMILY_KEY]: family } : {}) };
  return Object.keys(meta).length ? { _meta: meta } : {};
}

/** open_page and the cards for the agent, and turn_page for the user moving around in one. Every page is checked on its own. */
async function openPage(tool: UserToolDef, args: Record<string, unknown>, env: Env, ctx: ExecutionContext, caller: McpCaller) {
  const { agent, store } = caller;
  const turned = tool.name === 'turn_page';
  /** the passage it was asked about */
  let near: Place | null = null;
  const show = async (page: AppPage, words: string) => ({
    content: [{ type: 'text', text: words }],
    structuredContent: { page, app_url: pageLink(page, env), agent: agent.displayName, can_save: agent.mode !== 'read_only', ...(await canEdit(page, caller)) } satisfies ShownPage as unknown as Record<string, unknown>,
    ...(await besideIt(page, near, env, caller)),
    isError: false,
  });
  let page;
  let kind;
  try {
    const look = scriptureLookup(env, ctx);
    const from = { look, chapters: chapterFinder(look), store, agent, audio: audioHome(env), home: origin(env), book: dictionaryIn(env), notes: notesIn(env), means: meaningsIn(env), turned };
    if (tool.name === 'show_verse' || tool.name === 'show_connections') {
      kind = 'card' as const;
      page = await buildCard(cardAsk(tool.name, args), from);
    } else if (tool.name === 'practice') {
      const ask = practiceAsk(args);
      kind = 'card' as const;
      page = await buildPractice(ask, from);
    } else if (tool.name === 'show_side_by_side') {
      kind = 'card' as const;
      page = await buildBeside(besideAsk(args), from);
    } else if (tool.name === 'show_kept') {
      const ask = keptAsk(args);
      for (const of of ['notes', 'highlights'] as const) {
        if (!ask.some((x) => 'id' in x === (of === 'notes'))) continue;
        const no = stopped({ ...tool, access: of }, ctx, caller);
        if (no) return show({ kind: 'closed', of }, no.content[0]!.text);
      }
      kind = 'card' as const;
      page = await buildKept(ask, from);
    } else {
      const shows = ({ show_word: 'word', show_everywhere: 'everywhere', show_person_or_place: 'named', show_timeline: 'time', show_journey: 'journey', show_find: 'find', show_echoes: 'echoes', show_today: 'today' } as const)[tool.name];
      const ask = shows ? pageAsk({ ...args, page: shows }, [shows]) : pageAsk(args, turned ? TURNS : OPENS);
      kind = ask.kind;
      near = ask.at;
      const access = PAGE_ACCESS[kind];
      const no = access && stopped({ ...tool, access, needsConsent: true }, ctx, caller);
      if (no) return show({ kind: 'closed', of: kind }, no.content[0]!.text);
      page = await buildPage(ask, from);
    }
  } catch (err) {
    const unavailable = err instanceof UpstreamError;
    if (!unavailable && !(err instanceof ValidationError)) throw err;
    if (!turned) ctx.waitUntil(store.logActivity(agent.agentId, tool.name, unavailable ? 'error' : 'invalid'));
    return toolError(unavailable ? NO_SCRIPTURE : err.message);
  }
  // the log is of what an agent looked at. Someone turning to another chapter by hand isn't that, but opening something of theirs in the chat still belongs in it
  if (!turned || PAGE_ACCESS[kind]) ctx.waitUntil(store.logActivity(agent.agentId, tool.name, 'ok', page ? 1 : 0));
  if (!page) return show({ kind: 'missing', of: kind }, `There's no ${kind} with that id. It may be deleted, or hidden from agents.`);
  const seen = page.kind === 'today' ? TODAY_SEEN : page.kind === 'quiz' ? QUIZ_SEEN : page.kind === 'learn' ? LEARN_SEEN : tool.view === 'card' || tool.view === 'cards' || tool.view === 'pictures' ? CARD_SEEN : PAGE_SEEN;
  return show(page, turned ? 'The user turned to this page. It’s on their screen.' : `${seen}\n\n---\n\n${pageWords(page)}`);
}

// --------------------------------------------------------------- widgets

const PLACE_IT = 'To put it on the home screen, they hold an empty spot, choose to add a widget, find Bible CLI and pick "My widget", which shows their newest one.';

/**
 * show_widget draws a design to look at, and save_widget keeps one. Only the
 * user can put it on their home screen, and only their phone knows every one
 * they have.
 */
async function widget(tool: 'show_widget' | 'save_widget', args: Record<string, unknown>, env: Env, ctx: ExecutionContext, caller: McpCaller) {
  const { agent, store } = caller;
  const refuse = (why: string, extra?: Record<string, unknown>) => {
    ctx.waitUntil(store.logActivity(agent.agentId, tool, 'invalid'));
    return toolError(why, extra);
  };
  const lookup = scriptureLookup(env, ctx);
  try {
    if (tool === 'save_widget' && args.draft_id !== undefined && args.draft_id !== null) {
      if (typeof args.draft_id !== 'string' || args.blocks !== undefined) return refuse(`Give either 'draft_id', from show_widget, or a whole design.`);
      const out = (await store.addWidget(agent.agentId, args.draft_id, lookIn(args.look))) as unknown as (WriteOutcome & { design: WidgetDesign }) | { status: 'denied' | 'missing' | 'full'; message: string };
      if ('message' in out) return out.status === 'denied' ? toolError(out.message === 'read_only' ? readOnlyMessage(agent) : out.message) : refuse(out.message, { status: out.status });
      return drawnWidget(out.design, out, null, lookup, env, caller);
    }
    const { replaces, places, ...sketch } = checkWidget(args);
    if (replaces && !(await store.hasWidget(replaces))) return refuse(`'replaces' "${replaces}" isn't a widget that's been added. Leave it out to make a new one.`);
    if (tool === 'save_widget' && !replaces && (await store.widgetCount()) >= WIDGET_LIMITS.widgets) return refuse(WIDGETS_FULL, { status: 'full' });
    for (const b of sketch.blocks) {
      if (b.type === 'question' && b.question_id && !(await store.getQuestion(b.question_id))) return refuse(`No question with id "${b.question_id}" on the user's board. Use list_questions, or leave question_id out for the newest open one.`);
      if (b.type === 'note' && b.note_id && !(await store.knows(agent.agentId, 'note', b.note_id))) return refuse(`No note with id "${b.note_id}" that you may read. Use search_notes, or leave note_id out for their newest one.`);
      if (b.type === 'plan' && b.plan_id && !(await store.knows(agent.agentId, 'plan', b.plan_id))) return refuse(`No plan with id "${b.plan_id}" that you may read. Use list_plans, or leave plan_id out for the one they're reading.`);
    }
    const design = await withWords(lookup, sketch);
    const kept = { title: design.name, anchors: places.map(({ start, end }) => ({ start, end })), refs: places.map((p) => p.ref), payload: { ...design, replaces } };
    if (tool === 'show_widget') {
      ctx.waitUntil(store.logActivity(agent.agentId, tool, 'ok', design.blocks.length));
      // an agent that can only read has nothing to add it with
      const draft = agent.mode === 'read_only' ? null : await store.keepWidget(agent.agentId, kept);
      return drawnWidget(design, null, draft?.draft_id ?? null, lookup, env, caller);
    }
    const out = await store.write(agent.agentId, { kind: 'widget', tool, ...kept });
    if (out.status === 'denied') return toolError(out.message === 'read_only' ? readOnlyMessage(agent) : out.message);
    return drawnWidget(design, out, null, lookup, env, caller);
  } catch (err) {
    if (err instanceof UpstreamError) return refuse(NO_SCRIPTURE);
    if (err instanceof ValidationError) return refuse(err.message);
    throw err;
  }
}

/** Enough to draw it where it's seen, with nothing in it this agent may not read. */
async function drawnWidget({ name, look, blocks }: WidgetDesign, saved: Pick<WriteOutcome, 'id' | 'status' | 'reason'> | null, draft_id: string | null, lookup: Lookup, env: Env, { agent, store }: McpCaller) {
  const mayRead = (what: 'questions' | 'current_reading') => agent.consent && agent.dataAccess[what];
  const day = dayNumber(await store.today());
  const [reading, yours] = await Promise.all([mayRead('current_reading') ? (store.currentReading() as unknown as Promise<CurrentReading>) : null, widgetYours(blocks, day, { store, agent })]);
  const marked = Object.values(yours.highlights ?? {}).flatMap((days) => Object.values(days).flatMap((h) => h?.at ?? []));
  const words = await widgetWords(lookup, [...placesAround(blocks, day), ...marked], reading?.translation);
  const questions: ShownWidget['questions'] = {};
  for (const b of blocks) {
    if (b.type !== 'question') continue;
    const id = b.question_id ?? '';
    if (!mayRead('questions')) questions[id] = { id, text: id ? 'The question they chose' : 'Their newest open question', answered: false };
    else {
      const q = id
        ? ((await store.getQuestion(id)) as unknown as QuestionView | null)
        : ((await store.listQuestions({ statuses: ['inbox', 'researching'], anchor: null, limit: 1000 })) as unknown as QuestionView[]).sort((a, z) => z.created_at.localeCompare(a.created_at))[0];
      questions[id] = q ? { id: q.id, text: q.text, answered: q.answered } : null;
    }
  }
  const body: ShownWidget = { widget: { name, look, blocks }, words, questions, yours, id: saved?.id ?? '', status: saved?.status ?? 'draft', draft_id, app_url: saved ? `${origin(env)}/app/widget/${saved.id}` : '' };
  const lead = !saved
    ? `The user can see how it will look, at each size, and try other colors. It isn't in their app yet. ${draft_id ? `They can add it from there. When they ask you to, call save_widget with draft_id "${draft_id}". To change it, show the whole new design with show_widget.` : 'You have read-only access, so you can’t add it for them.'}`
    : saved.status === 'saved' ? `Saved to the user's Bible CLI app, under My widgets. ${PLACE_IT}` : pendingMessage(saved.reason);
  const seen = saved ? "The user can see it drawn in the chat, so don't describe all of it." : "Don't describe all of it.";
  const next = saved ? `\n\nIts id is "${saved.id}". To change it, show the whole new design with replaces set to that id.` : '';
  return {
    content: [{ type: 'text', text: `${lead}\n\n${seen} If this app only shows text, tell them what it shows:\n${name}\n${widgetLines(blocks).map((l) => `- ${l}`).join('\n')}${next}` }],
    structuredContent: body as unknown as Record<string, unknown>,
    isError: false,
  };
}

// ----------------------------------------------------------------- plans

/** More for a plan that's there already. It can't touch the readings, how far they are, or anything they wrote. */
async function addToPlan(raw: Record<string, unknown>, env: Env, ctx: ExecutionContext, { agent, store }: McpCaller) {
  const refuse = (why: string) => {
    ctx.waitUntil(store.logActivity(agent.agentId, 'add_to_plan', 'invalid'));
    return toolError(why);
  };
  let id;
  let more;
  let plan;
  try {
    const { args, id: wanted } = addTarget(raw);
    id = wanted;
    plan = await store.planFor(agent.agentId, id, agent.consent && agent.dataAccess.plans);
    if (!plan) return refuse(`There's no plan with id "${id}" that you can add to. list_plans has the ones you may see.`);
    id = plan.id;
    if (plan.waiting) return refuse("That plan is still waiting for the user's OK in the Bible CLI app. Add to it once they've said yes.");
    more = guideMore(args, plan.days);
    tooMuch(mergeGuide(plan.guide as never, more));
  } catch (err) {
    if (err instanceof ValidationError) return refuse(err.message);
    throw err;
  }
  const out = await store.write(agent.agentId, { kind: 'plan_add', tool: 'add_to_plan', title: `More for “${plan.name}”`, anchors: [], refs: [], payload: { plan_id: id, guide: more } });
  if (out.status === 'denied') return toolError(out.message === 'read_only' ? readOnlyMessage(agent) : out.message);
  const { id: _, kind: __, ...outcome } = out;
  return toolResult({
    ...outcome, plan_id: id, app_url: `${origin(env)}/app/plan/${id}`, added: guideLines(more).length,
    message: out.status === 'saved' ? `Added to “${plan.name}” in the user's Bible CLI app. They see it when they open the plan.` : pendingMessage(out.reason),
  });
}

/** Takes the app they have open to a page. Nothing is saved, so there's nothing to wait for an OK: when this agent has to ask first, the app asks them there. */
async function openInApp(args: Record<string, unknown>, env: Env, ctx: ExecutionContext, { agent, store }: McpCaller) {
  let what;
  try {
    what = openWhat(args);
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    ctx.waitUntil(store.logActivity(agent.agentId, 'open_in_app', 'invalid'));
    return toolError(err.message);
  }
  const out = (await store.openInApp(agent.agentId, what, origin(env))) as unknown as OpenOutcome;
  if ('message' in out) return toolError(out.message === 'read_only' ? readOnlyMessage(agent) : out.message);
  const { status, url, name } = out;
  const aloud = 'aloud' in what.to && what.to.aloud;
  const message =
    out.status === 'opened' ? `${name} is ${aloud ? 'playing' : 'open'} in Bible CLI on their ${out.on} now, with a button back to where they were.`
    : out.status === 'asked' ? `Bible CLI on their ${out.on} is asking them whether to ${aloud ? 'play' : 'open'} ${name}. They only have to tap ${aloud ? 'Play' : 'Open'}.`
    : `Bible CLI isn't open in front of them${what.on === 'desktop' ? ' on the computer' : what.on ? ' on that phone' : ''}, so ${name} ${aloud ? "isn't playing" : "didn't open"} yet. It will when they open the app in the next ten minutes. Or give them this link, which opens it on the device they press it on: ${url}`;
  return toolResult({ status, name, ...('on' in out ? { on: out.on } : {}), app_url: url, message });
}

/** The user's own note, laid out better. Their words stay, and so does the note as it was. */
async function formatNote(args: Record<string, unknown>, env: Env, ctx: ExecutionContext, caller: McpCaller) {
  const { agent, store } = caller;
  let ask;
  try {
    ask = validateLayout(args);
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    ctx.waitUntil(store.logActivity(agent.agentId, 'format_note', 'invalid'));
    return toolError(err.message);
  }
  const out = await store.layOutNote(agent.agentId, ask);
  if ('message' in out) return toolError(out.message === 'read_only' ? readOnlyMessage(agent) : out.message);
  const { id: _, kind: __, note_id, title, ...outcome } = out;
  // where it is and what it's about. The new words are what the agent just sent
  const look = scriptureLookup(env, ctx);
  const page = await buildPage(pageAsk({ page: 'note', id: note_id }, ['note']), { look, chapters: chapterFinder(look), store, agent, audio: audioHome(env), home: origin(env), book: dictionaryIn(env), notes: notesIn(env), means: meaningsIn(env), turned: false });
  if (page?.kind === 'note') page.note.body_md = '';
  return drawn({
    ...outcome, id: note_id, title, app_url: `${origin(env)}/app/note/${note_id}`,
    message: out.status === 'saved' ? `“${title}” has its new layout in the user's Bible CLI app. If they don't like it, they can open the note and put it back how it was.` : pendingMessage(out.reason),
  }, env, caller, page ?? undefined);
}

// ------------------------------------------------- changing what's there

const PUT_BACK = 'It stays in Recently Deleted in the app for 30 days.';

/** A change to what's in the study already, when the user asks for it. What was there before is kept, so it can be undone. */
async function editStudy(name: EditTool, args: Record<string, unknown>, env: Env, ctx: ExecutionContext, caller: McpCaller) {
  const { agent, store } = caller;
  let ask;
  try {
    ask = validateEdit(name, args);
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    ctx.waitUntil(store.logActivity(agent.agentId, name, 'invalid'));
    return toolError(err.message);
  }
  // RPC stub typing can't narrow this union; it is plain JSON.
  const out = (await store.edit(agent.agentId, name, ask, await byHand(args, env, caller))) as unknown as EditOutcome;
  if (out.status === 'unchanged') return toolResult({ status: 'unchanged', message: out.message });
  if (!('id' in out)) return toolError(out.message === 'read_only' ? readOnlyMessage(agent) : out.message);
  const { id, kind: _, title, lines, touches, reason, status } = out;
  const saved = status === 'saved';
  const body = {
    status, ...(reason ? { reason } : {}), change_id: id, ...(saved ? { changed: title } : { waiting: title }), details: lines.map((l) => (l.length > 300 ? `${l.slice(0, 299)}…` : l)),
    message: !saved ? pendingMessage(reason) : `Done in the user's Bible CLI app.${ask.do === 'delete' ? ` ${PUT_BACK}` : ''}${ask.do === 'undo' ? '' : ` To take it back, call undo_change with change_id "${id}".`}`,
  };
  const look = scriptureLookup(env, ctx);
  const page = await buildPage(pageAsk({ page: 'change', id }, ['change']), { look, chapters: chapterFinder(look), store, agent, audio: audioHome(env), home: origin(env), book: dictionaryIn(env), notes: notesIn(env), means: meaningsIn(env), turned: false });
  if (!page) return toolResult(body);
  return drawn({ ...body, ...(ask.do === 'note' ? { id: touches[0] } : {}), ...(page.kind === 'change' && page.change.color ? { color: page.change.color.key } : {}), app_url: pageLink(page, env) }, env, caller, page, await canEdit(page, caller));
}

/** create_question / move_question / answer_question: validated here, gated + applied atomically in the DO. */
async function questionWrite(
  name: QuestionWriteTool,
  args: Record<string, unknown>,
  env: Env,
  ctx: ExecutionContext,
  caller: McpCaller,
) {
  const { agent, store } = caller;
  let op;
  try {
    op = validateQuestionWrite(name, args);
  } catch (err) {
    if (err instanceof ValidationError) {
      ctx.waitUntil(store.logActivity(agent.agentId, name, 'invalid'));
      return toolError(err.message);
    }
    throw err;
  }
  if (op.tool === 'answer_question') op.sources = onRecord((await store.studied(agent.agentId, op.anchors)).says, op.sources);
  // RPC stub typing can't narrow this union; it is plain JSON.
  const outcome = (await store.questionWrite(agent.agentId, op)) as unknown as QuestionWriteOutcome;
  if ('message' in outcome) {
    return toolError(outcome.message === 'read_only' ? readOnlyMessage(agent) : outcome.message);
  }
  const app_url = `${origin(env)}/app/question/${outcome.question_id}`;
  let message: string;
  if (outcome.status === 'pending_approval') {
    message = pendingMessage(outcome.reason);
  } else if (op.tool === 'create_question') {
    message = `Added to the user's Questions board (Inbox).`;
  } else if (op.tool === 'move_question') {
    message = 'unchanged' in outcome && outcome.unchanged
      ? `Already in ${COLUMN_LABEL[op.status]}; nothing changed.`
      : op.status === 'researching'
        ? `Moved to Researching, so the user can see you're working on it.`
        : `Moved back to Inbox.`;
  } else {
    const research = 'research_id' in outcome && outcome.research_id;
    message =
      `Saved as the answer and moved the question to Answered${op.refs.length ? ` (${op.refs.join('; ')})` : ''}.` +
      (research ? ` Also saved the answer to the user's Journal → Research (${research}).` : '');
  }
  if (op.tool !== 'answer_question') return toolResult({ ...outcome, app_url, message });
  // the page has the question on it, so only an agent that may read it gets one
  const asked = agent.consent && agent.dataAccess.questions ? ((await store.getQuestion(op.id)) as unknown as QuestionView | null) : null;
  const page = asked ? await questionPage(asked, scriptureLookup(env, ctx)) : undefined;
  // one that's waiting for the user isn't on the question yet, so it's put there for them to see
  if (page?.kind === 'question') page.question.answer = { body_md: '', refs: op.refs.map(plainRef), sources: op.sources, by: agent.displayName };
  return drawn({ ...outcome, app_url, message }, env, caller, page);
}

type Item = Record<string, unknown>;
/** characters of a note given at once */
const AT_ONCE = 60_000;
/** how many a list gives at once */
const PAGE = 50;
const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const SHARE_HOW =
  "Read each passage with the Scripture tools before you answer. The user can watch your progress in the app. When you have an answer worth keeping, offer to save it: answer_question if question_id is set, otherwise save_research.";

async function readUserTool(tool: UserToolDef, args: Record<string, unknown>, caller: McpCaller): Promise<Record<string, unknown>> {
  const { agent } = caller;
  // RPC typing can't express Record<string, unknown>; items are plain JSON objects.
  const readItems = async (name: string, filter: Record<string, unknown>) =>
    (await caller.store.readItems(name, filter as never)) as unknown as Item[];
  if (tool.name === 'list_questions') {
    let filter;
    try {
      filter = validateListQuestions(args);
    } catch (err) {
      if (err instanceof ValidationError) return { error: err.message };
      throw err;
    }
    const questions = (await caller.store.listQuestions(filter)) as unknown as QuestionView[];
    return { questions, count: questions.length, statuses: filter.statuses };
  }
  let refRange: { start: number; end: number } | undefined;
  const passage = text(args.ref) ?? (tool.name === 'list_highlights' ? text(args.scope) : undefined);
  if (passage) {
    try {
      const p = parseRef(passage);
      refRange = { start: p.start, end: p.end };
    } catch (err) {
      if (err instanceof RefError) return { error: `'ref' "${passage}" is not a Bible reference: ${err.message}` };
      throw err;
    }
  }
  const since = text(args.since) ? Date.parse(args.since as string) : undefined;
  if (since !== undefined && Number.isNaN(since)) return { error: `'since' "${String(args.since)}" is not a date. Use a date like 2026-12-01.` };
  const before = text(args.before) ? Date.parse(args.before as string) : undefined;
  if (before !== undefined && Number.isNaN(before)) return { error: `'before' "${String(args.before)}" is not a date. Use the created_at of the last one you were given.` };
  const limit = (most: number, usual: number) => (Number.isInteger(args.limit) && (args.limit as number) > 0 ? Math.min(args.limit as number, most) : usual);
  /** notes the user wrote and notes agents saved, newest first */
  const notesOf = async (filter: { id?: string; query?: string; noteType?: string; folder?: string | null; answered?: boolean }) => {
    const [own, saved] = await Promise.all([
      caller.store.ownNotes({ ...filter, range: refRange, since, before, limit: PAGE + 1 }) as unknown as Promise<Item[]>,
      readItems(filter.id ? 'get_note' : 'search_notes', { ...args, folder: filter.folder, refRange, most: PAGE + 1 }),
    ]);
    return [...own, ...saved].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  };
  /** one page of a list, and how to ask for the next when there is one */
  const page = (all: Item[]) => ({ count: Math.min(all.length, PAGE), ...(all.length > PAGE ? { more: `There are more. For the next ones, call this again with before "${String(all[PAGE - 1]!.created_at)}".` } : {}) });
  const needId = ['get_note', 'get_research', 'get_share', 'get_question'].includes(tool.name);
  if (needId && (typeof args.id !== 'string' || !args.id)) return { error: `'id' is required.` };

  switch (tool.name) {
    case 'get_current_reading':
      // Plain JSON from the DO; never verse text, notes, highlights or device ids.
      return { ...((await caller.store.currentReading()) as CurrentReading) };
    case 'get_reading_context': {
      const days = agent.dataAccess.history_window_days;
      const recent = (await caller.store.recentChapters(days)) as unknown as Item[];
      return {
        // where they last read; `current` is what's open right now
        position: recent[0] ?? null,
        recent_chapters: recent,
        history_window_days: days,
        active_plans: agent.dataAccess.plans ? ((await caller.store.plans()) as unknown as Item[]) : [],
        // The live page, same object as get_current_reading (gated by its own data-access flag).
        current: agent.dataAccess.current_reading ? ((await caller.store.currentReading()) as CurrentReading) : null,
        count: recent.length,
        ...(agent.dataAccess.current_reading ? {} : { note: "The user turned off current-reading access for this agent, so 'current' is null." }),
      };
    }
    case 'list_highlights': {
      const found = (await caller.store.highlights({
        range: refRange, since, color: text(args.color), tag: text(args.tag), limit: limit(500, 200),
      })) as unknown as { highlights: Item[]; color_legend: ColorLegendEntry[] };
      return {
        // where a color is on the fan is for drawing. For the five they know what color that is
        highlights: found.highlights.map(({ hue: _, ...h }) => h),
        color_legend: found.color_legend.map((l) => ({ key: l.key, label: l.label, ...(isPlain(l) ? {} : { hex: colorOn('swatch', l) }), ...(l.hidden ? { put_away: true } : {}) })),
        count: found.highlights.length,
      };
    }
    case 'get_inbox': {
      const shares = (await caller.store.pickUp(agent.agentId, { limit: args.latest === true ? 1 : limit(50, 10) })) as unknown as Item[];
      return {
        shares, count: shares.length,
        ...(shares.length ? { how: SHARE_HOW } : { note: 'Nothing sent yet. The user sends passages and questions from the Bible CLI app with Ask AI.' }),
      };
    }
    case 'get_share': {
      const [share] = (await caller.store.pickUp(agent.agentId, { id: args.id as string })) as unknown as Item[];
      return share
        ? { share, count: 1, how: SHARE_HOW }
        : { status: 'not_found', id: args.id, message: 'No share with that id for this agent. It may be more than 30 days old, or sent to a different agent.' };
    }
    case 'get_note': {
      const [item] = await notesOf({ id: args.id as string });
      if (!item) return { status: 'not_found', id: args.id, count: 0 };
      const whole = String(item.body_md ?? '');
      const from = Number.isInteger(args.from) && (args.from as number) > 0 ? Math.min(args.from as number, whole.length) : 0;
      if (!from && whole.length <= AT_ONCE) return { item, count: 1 };
      const to = from + AT_ONCE;
      return {
        item: { ...item, body_md: whole.slice(from, to) }, count: 1, characters: whole.length,
        ...(to < whole.length ? { more: `This is a part of it. To read on, call get_note with from: ${to}.` } : {}),
      };
    }
    case 'get_research': {
      const [found] = await readItems(tool.name, { id: args.id });
      // a report's parts are for drawing; its text says the same thing
      const { blocks, marks, ...item } = found ?? {};
      if (!found) return { status: 'not_found', id: args.id, count: 0 };
      // what they did with it is theirs: each part goes by its own switch
      const { dataAccess } = agent;
      const marked = dataAccess.highlights && Array.isArray(marks) ? (marks as Array<{ quote: string; color_key: HighlightKey }>) : [];
      const legend = marked.length ? ((await caller.store.legend()) as ColorLegendEntry[]) : [];
      const highlights = marked.map((m) => ({ quote: m.quote, color: m.color_key, meaning: kindOf(legend, m.color_key).label }));
      const comments = dataAccess.notes ? ((await caller.store.comments(args.id as string)) as unknown as Item[]) : [];
      return { item: { ...item, ...(blocks ? { report: true } : {}) }, count: 1, ...(highlights.length ? { highlights } : {}), ...(comments.length ? { comments } : {}) };
    }
    case 'get_question': {
      const question = (await caller.store.getQuestion(args.id as string)) as unknown as QuestionView | null;
      return question
        ? { question, count: 1 }
        : { status: 'not_found', id: args.id, count: 0, message: 'No question with that id. Use list_questions to find question ids.' };
    }
    case 'search_my_study': {
      const query = text(args.query);
      if (!query) return { error: `'query' is required: what to look for, in a sentence.` };
      const may = findable(agent);
      const asked = Array.isArray(args.kinds) ? args.kinds : [];
      const wrong = asked.find((k) => !FIND_KINDS.includes(k as FindKind));
      if (wrong !== undefined) return { error: `'kinds' can hold ${FIND_KINDS.join(', ')}.` };
      const kinds = asked.length ? may.filter((k) => asked.includes(k)) : may;
      const off = (asked.length ? (asked as FindKind[]) : FIND_KINDS).filter((k) => !may.includes(k)).map((k) => FIND_ACCESS[k]);
      const { results, byMeaning } = kinds.length
        ? ((await caller.store.searchStudy({ query: query.slice(0, 500), kinds, range: refRange, since, limit: limit(50, 15) })) as unknown as { results: Item[]; byMeaning: boolean })
        : { results: [], byMeaning: true };
      return {
        results, count: results.length,
        ...(off.length ? { not_searched: `The user turned off ${off.join(' and ')} access for this agent.` } : {}),
        ...(byMeaning ? {} : { note: 'This looked for words only, not for what things mean. Try other words for the same thing.' }),
      };
    }
    case 'search_notes': {
      const folders = (await caller.store.folders()) as Array<Folder & { notes: number }>;
      const said = text(args.folder);
      const one = said && folderCalled(folders, said);
      const list = { folders: folders.map(({ name, notes }) => ({ name, notes })) };
      if (said && !one && said.trim().toLowerCase() !== 'none') return { notes: [], count: 0, message: `The user has no folder called “${said}”.`, ...list };
      const notes = await notesOf({ query: text(args.query)?.toLowerCase(), noteType: text(args.type), folder: said ? (one ? one.id : null) : undefined, answered: typeof args.answered === 'boolean' ? args.answered : undefined });
      return { notes: notes.slice(0, PAGE), ...page(notes), ...(folders.length ? list : {}) };
    }
    case 'list_plans': {
      const id = text(args.id);
      const plans = (await caller.store.plans(id)) as unknown as Item[];
      if (!id) return { plans, count: plans.length };
      return plans[0] ? { plan: plans[0], count: 1 } : { status: 'not_found', id, count: 0, message: 'No plan with that id. Call list_plans without one to see them all.' };
    }
    case 'search_research': {
      const research = await readItems(tool.name, { ...args, refRange, most: PAGE + 1 });
      return { research: research.slice(0, PAGE), ...page(research) };
    }
    default:
      return { error: `Tool ${tool.name} is not implemented yet.` };
  }
}

async function forwardScriptureTool(
  name: string,
  params: Record<string, unknown>,
  env: Env,
  ctx: ExecutionContext,
  caller: McpCaller,
) {
  let known: McpTool[];
  try {
    known = (await getUpstreamInfo(env)).tools;
  } catch {
    return toolError('The Scripture tools are temporarily unavailable. Try again in a minute.');
  }
  if (!known.some((t) => t.name === name)) throw new UnknownToolError(`Unknown tool: ${name}`);
  try {
    // Forward verbatim (same name, same arguments, plus any _meta the client sent).
    const res = await upstreamRpc(env, 'tools/call', params, 1);
    if (res.error) {
      ctx.waitUntil(caller.store.logActivity(caller.agent.agentId, name, 'error'));
      return toolError(res.error.message);
    }
    const said = res.result ?? {};
    const result = name === 'name_lookup' ? await describeNames(said, env) : name === 'check_study' ? await withScholars(said, env) : said;
    const { agent, store } = caller;
    const text = (said.content as Array<{ type: string; text?: string }> | undefined)?.find((c) => c.type === 'text')?.text ?? '';
    // being told how many links there are isn't following them
    const held = name === 'cross_references' && text.includes('"links_waiting"');
    ctx.waitUntil(result.isError || held ? store.logActivity(agent.agentId, name, result.isError ? 'error' : 'ok') : store.logScripture(agent.agentId, name, readWhole(name, text)));
    return result;
  } catch (err) {
    if (err instanceof UpstreamError) {
      ctx.waitUntil(caller.store.logActivity(caller.agent.agentId, name, 'error'));
      return toolError('The Scripture tools are temporarily unavailable. Try again in a minute.');
    }
    throw err;
  }
}
