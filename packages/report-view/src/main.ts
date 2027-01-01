/**
 * What a chat loads to show something from Bible CLI: a study report, a home
 * screen widget, or a page of the app. bridge.ts does the talking with the chat,
 * and reader.ts takes over once it's a page of the app.
 */
import { drawShown, LOOK_NAMES, REPORT_BLOCK_TYPES, sizeFor, type Report, type ReportBlock, type ShownPage, type ShownReport, type ShownWidget, type WidgetLook, type WidgetSize } from '@bible-cli/api-schema';
import { dress, familyIn, fill, full, host, listen, mapIn, notify, openLink, request, say, type HostContext, type Json } from './bridge.ts';
import { reportHtml } from './html.ts';
import { saving as savingKind, sketchHtml, withWords } from './pages.ts';
import { isOpen, redraw, start } from './reader.ts';
import { drawOver, touchable } from './touch.ts';
import { tryHtml, widgetHtml } from './widget.ts';

const root = document.getElementById('report')!;
const html = document.documentElement;
/** taller than this and it starts folded */
const FOLD_OVER = 880;
/** a frame narrower than this is one the chat hasn't opened up yet */
const NARROWEST = 200;

let shown: ShownReport | null = null;
let widget: ShownWidget | null = null;
/** what they're trying it in. Nothing means the size it's best at, and the chat's own light */
const trying: { size?: WidgetSize; night?: boolean } = {};
let adding: 'no' | 'now' | 'failed' | 'full' | 'missing' = 'no';
/** what the agent sent, which has the words of what it saved */
let sent: Json = {};
let open = false;
let saving: 'no' | 'now' | 'failed' = 'no';

listen((method, params) => {
  switch (method) {
    case 'ui/notifications/tool-input-partial':
    case 'ui/notifications/tool-input':
      sent = (params.arguments ?? {}) as Json;
      if (!shown && !widget && !isOpen()) sketch(sent);
      break;
    case 'ui/notifications/tool-result':
      take(params);
      break;
    case 'ui/notifications/host-context-changed': {
      const was = full();
      dress(params as HostContext);
      if (isOpen()) redraw(was);
      else draw();
    }
  }
});

// ----------------------------------------------------------------------- drawing

/** While the agent is still writing: what it has so far, and a cursor where the rest will go. */
function sketch(args: Json) {
  const page = savingKind(host.context.toolInfo?.tool?.name, args);
  if (page && Object.keys(args).length) {
    document.body.classList.add('app');
    root.innerHTML = sketchHtml(page, args);
    return;
  }
  // only a widget has a look, a name or parts of these kinds; it's drawn once it's whole
  const making = 'look' in args || 'name' in args || host.context.toolInfo?.tool?.name === 'show_widget';
  if (making || !Object.keys(args).length) {
    root.innerHTML = `<div class="bar"><p role="status"><i class="cursor"></i> ${making ? 'Making your widget…' : 'One moment…'}</p></div>`;
    return;
  }
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const at = (v: unknown) => (str(v) ? { ref: str(v), start: 0, end: 0 } : undefined);
  const items = (v: unknown) => (Array.isArray(v) ? (v as Json[]).filter((i) => i && str(i.text)).map((i) => ({ text: str(i.text), at: at(i.ref) })) : []);
  const blocks = (Array.isArray(args.blocks) ? (args.blocks as Json[]) : []).flatMap((b): ReportBlock[] => {
    if (!b || !REPORT_BLOCK_TYPES.includes(b.type as never)) return [];
    const heading = str(b.heading) || undefined;
    switch (b.type) {
      case 'text':
        return str(b.text) ? [{ type: 'text', heading, label: ['observed', 'pattern', 'inference'].includes(str(b.label)) ? (b.label as never) : undefined, text: str(b.text) }] : [];
      case 'idea':
        return str(b.text) ? [{ type: 'idea', text: str(b.text), at: at(b.ref) }] : [];
      case 'scripture':
      case 'compare':
        return at(b.ref) ? [{ type: 'scripture', heading, at: at(b.ref)!, translation: str(b.translation) || 'BSB', note: str(b.note) || undefined }] : [];
      case 'outline':
      case 'questions':
        return items(b.items).length ? [{ type: b.type, heading, items: items(b.items) }] : [];
      default:
        // the word, the threads and the table wait until they're whole
        return heading ? [{ type: 'text', heading, text: '' }] : [];
    }
  });
  const report: Report = { title: str(args.title) || 'A report is on its way', summary: str(args.summary) || null, anchors: [], refs: [], tags: [], sources: [], blocks };
  root.innerHTML = `${reportHtml(report, {}, { waiting: true })}<div class="bar"><p role="status"><i class="cursor"></i> Laying it out…</p></div>`;
}

function take(result: Json) {
  const body = result.structuredContent as ShownReport | ShownWidget | (ShownPage & { status?: string }) | undefined;
  if (body && 'page' in body) {
    // the card about a change says for itself how it stands
    start({ ...body, page: withWords(body.page, sent) }, body.page.kind === 'change' ? '' : body.status === 'saved' ? 'Saved in your Bible CLI app.' : body.status === 'pending_approval' ? 'Waiting for your OK in the Bible CLI app, under Agents.' : '', { map: mapIn(result), family: familyIn(result) }, typeof sent.ref === 'string' ? sent.ref : undefined);
    return;
  }
  if (body && ('report' in body || 'widget' in body)) {
    if ('widget' in body) [widget, adding] = [body, 'no'];
    else shown = body;
    draw();
    return;
  }
  const said = (result.content as Array<{ text?: string }> | undefined)?.find((c) => c.text)?.text ?? '';
  let why = said;
  try {
    const j = JSON.parse(said) as { message?: string; error?: string };
    // what went wrong with the agent's own input is for the agent, which sees it too
    why = j.message ?? 'This didn’t come together. The agent can see why and try again.';
  } catch {
    /* already words */
  }
  root.innerHTML = '<div class="bar"><p role="status"></p></div>';
  root.querySelector('p')!.textContent = why || 'There’s nothing to show.';
}

function drawWidget(made: ShownWidget) {
  const { status, app_url, draft_id, widget: design } = made;
  const face = drawShown(made);
  const { size = sizeFor(face), night = html.dataset.theme === 'dark' } = trying;
  const draft = status === 'draft';
  const page = `${widgetHtml(face, night, size)}${tryHtml(size, night, draft ? design.look : null)}<div class="bar"><p role="status">${widgetSays(made)}</p></div>`;
  drawOver(root, page, {
    size: (to) => ((trying.size = to), draw()),
    look: (to) => (wear(to), draw()),
    night: () => ((trying.night = !night), draw()),
  });
  const button = (says: string, act: () => void, off = false) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = says;
    b.disabled = off;
    b.addEventListener('click', act);
    root.querySelector('.bar')!.prepend(b);
  };
  if (!draft) {
    if (host.can.openLinks) button('Open in Bible CLI', () => openLink(app_url));
  } else if (draft_id && host.can.serverTools) button(adding === 'now' ? 'Adding…' : 'Add to Bible CLI', () => void add(draft_id), adding === 'now');
  // a chat that can't do it from here can still be asked to
  else if (draft_id && host.can.message) button('Add to Bible CLI', () => void say(`Add that widget to Bible CLI, in ${LOOK_NAMES[design.look]}.`).catch(() => undefined));
}

function widgetSays({ status, draft_id }: ShownWidget): string {
  if (status === 'saved') return 'In your Bible CLI app, under My widgets. Hold an empty spot on your home screen to add it.';
  if (status === 'pending_approval') return 'Waiting for your OK in the Bible CLI app, under Agents.';
  if (!draft_id) return 'Only a look: this agent can read and nothing more, so it can’t add it. You can change that in the Bible CLI app, under Agents.';
  if (adding === 'failed') return 'That didn’t get added. Try again, or ask in the chat.';
  if (adding === 'full') return 'You have as many widgets from agents as the phone can keep. Delete one in the Bible CLI app, then try again.';
  if (adding === 'missing') return 'This one is more than a week old. Ask for it again in the chat.';
  return 'Try other sizes and colors. It isn’t in your app until you add it.';
}

/** Tries it in a color, and lets the agent know, so that "add it" means the one they're looking at. */
function wear(look: WidgetLook) {
  const { widget: design, draft_id } = widget!;
  widget = { ...widget!, widget: { ...design, look } };
  tellAgent(`The user is trying the widget "${design.name}" in ${LOOK_NAMES[look]}. If they ask you to add it, call save_widget with draft_id "${draft_id}" and look "${look}".`);
}
function tellAgent(text: string) {
  if (host.can.updateModelContext) void request('ui/update-model-context', { content: [{ type: 'text', text }] }).catch(() => undefined);
}

async function add(draft_id: string) {
  adding = 'now';
  draw();
  try {
    const { look, name } = widget!.widget;
    const r = await request('tools/call', { name: 'save_widget', arguments: { draft_id, look } });
    const out = r.structuredContent as (Partial<Omit<ShownWidget, 'status'>> & { status?: ShownWidget['status'] | 'full' | 'missing' }) | undefined;
    if (out?.status === 'full' || out?.status === 'missing') adding = out.status;
    else if (r.isError || !out?.id || !out.status || !out.widget) adding = 'failed';
    else {
      adding = 'no';
      widget = { ...widget!, widget: out.widget, id: out.id, status: out.status, app_url: out.app_url ?? '', draft_id: null };
      tellAgent(`The user added the widget "${name}" to Bible CLI from the chat${out.status === 'saved' ? '' : ', and it waits for their OK in the app'}. Its id is "${out.id}".`);
    }
  } catch {
    adding = 'failed';
  }
  draw();
}

function draw() {
  if (widget) return drawWidget(widget);
  if (!shown) return;
  root.innerHTML = reportHtml(shown.report, shown.passages, { canAsk: !!host.can.message });
  root.classList.remove('folded');
  const long = !full() && !open && root.scrollHeight > FOLD_OVER;
  root.classList.toggle('folded', long);
  const bar = document.createElement('div');
  bar.className = 'bar';
  const button = (says: string, plain: boolean, act: () => void, off = false) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = says;
    if (plain) b.className = 'plain';
    b.disabled = off;
    b.addEventListener('click', act);
    bar.append(b);
  };
  if (long) button('Read it all', false, readAll);
  const { status, draft_id, app_url } = shown;
  if (status === 'draft' && draft_id && host.can.serverTools) button(saving === 'now' ? 'Saving…' : 'Save to Bible CLI', long, () => void save(draft_id), saving === 'now');
  if (status !== 'draft' && app_url && host.can.openLinks) button('Open in Bible CLI', long, () => openLink(app_url));
  const says =
    saving === 'failed' ? 'That didn’t save. Try again, or ask in the chat.'
    : status === 'pending_approval' ? 'Waiting for your OK in the Bible CLI app, under Agents.'
    : status === 'saved' ? (shown.by ? `Saved by ${shown.by}, in your journal.` : 'Saved in your journal, under Research.')
    : '';
  if (says) {
    const p = document.createElement('p');
    p.setAttribute('role', 'status');
    p.textContent = says;
    bar.append(p);
  }
  root.append(bar);
  touch();
}

function readAll() {
  void fill().then((got) => {
    if (!got) open = true;
    draw();
  });
}

async function save(draft_id: string) {
  saving = 'now';
  draw();
  try {
    const r = await request('tools/call', { name: 'save_report', arguments: { draft_id } });
    const out = r.structuredContent as { status?: ShownReport['status']; id?: string; app_url?: string } | undefined;
    if (r.isError || !out?.id || !out.status) throw new Error();
    shown = { ...shown!, status: out.status, id: out.id, app_url: out.app_url ?? null, draft_id: null };
    saving = 'no';
  } catch {
    saving = 'failed';
  }
  draw();
}

// ------------------------------------------------------------------- under a finger

function touch() {
  touchable(root);
  root.querySelectorAll<HTMLButtonElement>('[data-ask]').forEach((b) =>
    b.addEventListener('click', () => {
      b.disabled = true;
      say(`Let’s talk about this question from the report: ${b.dataset.ask}`)
        .catch(() => undefined)
        .finally(() => (b.disabled = false));
    }),
  );
}

// --------------------------------------------------------------------------- start

let tall = 0;
new ResizeObserver(() => {
  const height = Math.ceil(document.body.getBoundingClientRect().height);
  if (height === tall || full()) return;
  tall = height;
  notify('ui/notifications/size-changed', { width: Math.ceil(html.getBoundingClientRect().width), height });
}).observe(document.body);

let wide = innerWidth;
addEventListener('resize', () => {
  const unseen = wide < NARROWEST && innerWidth >= NARROWEST;
  wide = innerWidth;
  // ChatGPT draws the frame with no width at first, where everything looks too long to show whole
  if (unseen && isOpen()) redraw(full());
  else if (unseen) draw();
  // Safari leaves the rows of a grid as tall as they were at the old width, until something about the grid changes
  html.classList.add('anew');
  void html.offsetHeight;
  html.classList.remove('anew');
});

dress({});
request('ui/initialize', {
  appInfo: { name: 'bible-cli', version: '1.0.0' },
  appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
  protocolVersion: '2026-01-26',
})
  .then((r) => {
    host.can = (r.hostCapabilities ?? {}) as typeof host.can;
    dress((r.hostContext ?? {}) as HostContext);
    notify('ui/notifications/initialized');
    draw();
  })
  .catch(() => undefined);
