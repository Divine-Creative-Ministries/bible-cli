/**
 * Checks the deployed gateway, the way a phone and an AI app use it. It makes
 * a throwaway account, connects an agent to it by the number, uses the tools,
 * and deletes the account again. It needs no secrets, and leaves behind only
 * the agent's public registration.
 *   npm run live-check                              my.biblecli.org
 *   GATEWAY_URL=http://localhost:8787 npm run live-check
 */
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const BASE = (process.env.GATEWAY_URL ?? 'https://my.biblecli.org').replace(/\/$/, '');
const BACK = 'http://127.0.0.1:8976/callback';
let failed = 0;
const check = (what, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${ok || !detail ? '' : `  -- ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 400)}`);
};
const ask = async (method, path, { token, body, headers } = {}) => {
  const res = await fetch(BASE + path, { method, headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && { 'content-type': 'application/json' }), ...headers }, body: body && JSON.stringify(body), redirect: 'manual' });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, headers: res.headers, text, json };
};

const health = await ask('GET', '/healthz');
check('it answers as itself', health.json?.ok && health.json.issuer === BASE, health.text);
check('the test routes and the test password are off', (await ask('POST', '/dev/tokens', { body: {} })).status === 404 && !(await ask('GET', '/link')).text.includes('type="password"'));
const shut = await ask('POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'ping' } });
check('no tools without signing in', shut.status === 401 && shut.headers.get('www-authenticate')?.includes('resource_metadata='), shut.text);

const links = await ask('GET', '/.well-known/apple-app-site-association');
check('iPhones are told which addresses here open the app', links.status === 200 && links.headers.get('content-type')?.includes('json') && links.json?.applinks?.details?.[0]?.components?.some((c) => c['/'] === '/app/*'), links.text);
if (BASE === 'https://my.biblecli.org') {
  const page = await ask('GET', '/app/note/nte_LIVECHECK', { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X)' } });
  const there = page.text.match(/class="cta" href="([^"]+)"/)?.[1] ?? '';
  const site = await fetch(there).catch(() => null);
  check('an iPhone’s button leads to the same page on the website, which is there', there === 'https://biblecli.org/app/note/nte_LIVECHECK' && !!site?.ok, `${there} ${site?.status}`);
}

const { ways } = (await ask('GET', '/app/v1/login')).json ?? {};
check(`it says which logins are on (${ways?.join(', ') || 'none yet'})`, Array.isArray(ways));
const door = await ask('GET', '/login');
check('the login page offers the same ones, and asks for no password', door.status === 200 && !door.text.includes('type="password"') && ['apple', 'google', 'email'].every((w) => door.text.includes(`name="way" value="${w}"`) === !!ways?.includes(w)), `HTTP ${door.status}`);

const device = `live-check-${randomBytes(4).toString('hex')}`;
const phone = (await ask('POST', '/app/v1/account', { body: { device_id: device, device_label: 'Live check' } })).json?.device_token;
check('a phone can make an account', !!phone);
if (!phone) process.exit(1);
try {
  // the apps say on their login page that we keep the key, so the secret for it has to be here
  const { key_copy } = (await ask('GET', '/app/v1/status', { token: phone })).json ?? {};
  check('it can keep the key for whoever logs in, and hasn’t got one for an account without a login', key_copy === 'ask' && (await ask('GET', '/app/v1/study-key', { token: phone })).status === 404, key_copy);
  const client = (await ask('POST', '/register', { body: { client_name: 'Live check', redirect_uris: [BACK], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] } })).json;
  check('an AI app can register', !!client?.client_id, client);
  const verifier = randomBytes(32).toString('base64url');
  const state = randomBytes(8).toString('hex');
  const page = await ask('GET', `/authorize?${new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: BACK, state, scope: 'mcp', resource: `${BASE}/mcp`, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' })}`);
  const field = (name) => page.text.match(new RegExp(`name="${name}" value="([^"]*)"`))?.[1];
  const [code, wait, handle, number] = [field('code'), field('wait'), field('handle'), Number(page.text.match(/<b id="number">(\d+)<\/b>/)?.[1])];
  check('it’s shown a QR code and a number', !!code && !!wait && number > 0 && page.text.includes('<svg'), `HTTP ${page.status}`);
  const asking = (await ask('GET', `/app/v1/connect?code=${code}`, { token: phone })).json;
  check('the phone sees who is asking, and three numbers', asking?.client_name === 'Live check' && asking.numbers?.length === 3 && asking.numbers.includes(number), asking);
  const yes = await ask('POST', '/app/v1/connect', { token: phone, body: { code, decision: 'approve', number, mode: 'full' } });
  check('tapping the number lets it in', yes.status === 200, yes.text);
  const cookie = page.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const done = await fetch(`${BASE}/authorize/finish`, { method: 'POST', headers: { accept: 'application/json', cookie, 'content-type': 'application/x-www-form-urlencoded', origin: BASE }, body: new URLSearchParams({ code, wait, handle }) }).then((r) => r.json());
  const back = done.redirect_to ? new URL(done.redirect_to) : null;
  check('the browser is sent back to it', back?.searchParams.get('state') === state, done);
  const tokens = await fetch(`${BASE}/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: back?.searchParams.get('code') ?? '', client_id: client.client_id, redirect_uri: BACK, code_verifier: verifier, resource: `${BASE}/mcp` }) }).then((r) => r.json());
  check('it gets its tokens', !!tokens.access_token && !!tokens.refresh_token, Object.keys(tokens));

  let id = 0;
  const mcp = async (method, params = {}) => (await ask('POST', '/mcp', { token: tokens.access_token, body: { jsonrpc: '2.0', id: ++id, method, params }, headers: { accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25' } })).json;
  const call = async (name, args) => (await mcp('tools/call', { name, arguments: args }))?.result;
  const said = (r) => JSON.stringify(r ?? null);
  const pictures = (await mcp('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'live-check', version: '1' } }))?.result?.serverInfo?.icons ?? [];
  const seen = await Promise.all([`${BASE}/favicon.ico`, ...pictures.map((i) => i.src)].map((src) => fetch(src).then((r) => r.ok && !!r.headers.get('content-type')?.startsWith('image/'), () => false)));
  check('a chat gets our logo to put next to the name', pictures.length > 0 && seen.every(Boolean), { pictures, seen });
  const names = (await mcp('tools/list'))?.result?.tools?.map((t) => t.name) ?? [];
  check('it has the Scripture tools and the study tools', names.length > 35 && names.includes('save_report') && names.includes('search_my_study') && names.includes('format_note'), names);
  const passage = names.find((n) => /passage/.test(n));
  const verse = await call(passage, { ref: 'John 3:16', refs: ['John 3:16'], reference: 'John 3:16' });
  check('it can read John 3:16', /loved the world/.test(said(verse)), said(verse));
  const shown = await call('show_report', { title: 'Live check', summary: 'A check.', blocks: [{ type: 'scripture', ref: 'John 15:4' }] });
  check('it can show a report, with the words from the Bible', !shown?.isError && /Remain in Me/i.test(said(shown)), said(shown));
  const chapter = (await call('open_page', { ref: 'John 15:4' }))?.structuredContent?.page;
  // its headings are only in the chapters the website lays out, so they show it was reached
  check('it can open a chapter of the app, laid out like the website’s', chapter?.kind === 'bible' && chapter.parts?.some((p) => typeof p === 'string') && /Remain in Me/i.test(said(chapter)), said(chapter));
  const card = (await call('show_verse', { refs: ['John 15:4'], open: 'cross_references' }))?.structuredContent;
  check('it can show a verse as a card, with where it leads', card?.page?.kind === 'card' && /Remain in Me/i.test(said(card.page.passages)) && card.page.close?.connections?.length > 0 && card.app_url === 'https://biblecli.org/read/bsb/john/15/4', said(card));
  const sound = card?.page?.passages?.[0]?.chapters?.[0]?.sound;
  const heard = sound && (await fetch(`${sound.url}?from=${sound.at[0][1].toFixed(1)}&to=${sound.end.toFixed(1)}`, { redirect: 'manual' }));
  // fifteen seconds of it, and not a whole chapter or a way to somewhere a chat can't go
  check('its verse can be listened to in a chat', heard?.status === 200 && heard.headers.get('content-type') === 'audio/mpeg' && (await heard.arrayBuffer()).byteLength < 600_000, `${sound?.url} ${heard?.status}`);
  const place = await call('show_person_or_place', { name: 'Bethlehem' });
  check('a place comes with its map beside it', place?.structuredContent?.page?.facts?.sure === 3 && place._meta?.['org.biblecli/map']?.levels?.length > 0, said(place));
  check('and with what the dictionary says of it, and whose words those are', place?.structuredContent?.page?.about?.from === 'Tyndale Open Bible Dictionary' && /Tyndale House Publishers/.test(place.structuredContent.page.source), said(place));
  const david = await call('show_person_or_place', { name: 'David' });
  check('a person comes with their family tree beside it', david?._meta?.['org.biblecli/family']?.tree?.up?.[0]?.main?.p?.name === 'Jesse', said(david));
  const when = await call('show_timeline', { name: 'Isaiah' });
  check('it can say who was king when somebody lived', when?.structuredContent?.page?.years?.chart === 'kings' && /Hezekiah/.test(said(when)), said(when));
  const went = await call('show_journey', { ref: 'Acts 16' });
  check('it can draw the way Paul went', went?.structuredContent?.page?.id === 'paul-2' && went._meta?.['org.biblecli/map']?.levels?.[0]?.routes?.length === 1 && /Philippi/.test(said(went)), said(went));
  const dug = await call('show_find', { name: 'Pilate Stone' });
  const photo = dug?.structuredContent?.page?.photo?.src ? await fetch(dug.structuredContent.page.photo.src) : null;
  check('it can show something that was dug up, with its photo', /Pilate/.test(said(dug)) && photo?.status === 200 && photo.headers.get('content-type') === 'image/webp', `${said(dug)} ${photo?.status}`);
  const heard22 = await call('show_echoes', { ref: 'Psalm 22' });
  check('and where else a psalm is heard', /Mark 15:34/.test(said(heard22)), said(heard22));
  const junia = JSON.parse((await call('name_lookup', { query: 'Junia' }))?.content?.[0]?.text ?? '{}').individuals?.[0];
  check('looking up a name gives the dictionary’s words, and none an AI wrote', junia?.article === 'Junia' && junia.description?.length > 40 && !('summary' in junia), junia);
  const feast = await call('bible_dictionary', { topic: 'Passover' });
  check('it can read the dictionary', !feast?.isError && /Exodus 12/.test(said(feast)) && /Tyndale House Publishers/.test(said(feast)), said(feast));
  const held = await call('study_bible', { passage: 'John 4:11' });
  check('the study notes wait until it has looked for itself', !held?.isError && /what_you_see/.test(said(held)) && !/Jacob’s/.test(said(held)), said(held));
  const notes = await call('study_bible', { passage: 'John 4:11', asked_for_notes: true });
  check('and the study notes', !notes?.isError && /Jacob’s .*well/.test(said(notes)) && /Tyndale House Publishers/.test(said(notes)), said(notes));
  const theirs = await call('study_bible', { passage: 'John 7:53', translation: 'KJV' });
  check('and the translators’ own', !theirs?.isError && /Some early manuscripts do not include John 7:53/.test(said(theirs)), said(theirs));
  const word = (await call('show_word', { strongs: 'G3306', ref: 'John 15:4' }))?.structuredContent;
  check('it can show a word, starting from its verse', word?.page?.uses?.verses?.[0]?.here === true && word.page.uses.verses.length > 20, said(word));
  check('and say what it means there', word?.page?.means?.says?.length > 0 && /United Bible Societies/.test(word.page.means.credit), word?.page?.means);
  const wind = await call('word_meanings', { strongs: 'G4151', ref: 'John 3:8' });
  check('it can tell the wind from the Spirit in one verse', !wind?.isError && /John 3:8: “wind.*John 3:8: “Spirit/.test(said(wind)), said(wind));
  const now = Date.now();
  const reading = { device_id: device, device_label: 'Live check', book: 43, chapter: 15, translation: 'KJV', selected: [], app_state: 'foreground', opened_at: now, seen_at: now, seq: 1 };
  const early = await ask('PUT', '/app/v1/reading-context', { token: phone, body: reading });
  check('the page you’re on isn’t kept until you say so', early.json?.ok && early.json.accepted === false && /consent/.test(said(await call('get_current_reading', {}))), early.text);
  const closed = await call('search_notes', { query: 'a' });
  check('it can’t see notes until you say so', /consent/.test(said(closed)), said(closed));
  const feed = (await ask('GET', '/app/v1/feed?after=0&changes_after=0&wait=0', { token: phone })).json;
  check('the report it showed is kept, and reaches the phone', shown?.structuredContent?.status === 'saved' && feed?.activity?.some((a) => a.tool === 'show_report') && feed.changes?.some((c) => c.type === 'research'), said(shown));
  const agree = (text_version) => ask('PUT', '/app/v1/consent', { token: phone, body: { granted: true, text_version, at: Date.now() } });
  await agree('v3-2026-12');
  await ask('POST', '/app/v1/study', { token: phone, body: { records: [{ type: 'note', id: 'live1', updated_at: Date.now(), data: { title: null, body_md: 'Pastor said to let it go even before he says sorry.', type: 'sermon', anchors: [], created_at: Date.now() } }] } });
  const about = { query: 'forgiving someone who hurt you' };
  const older = await call('search_my_study', about);
  check('the search model reads nothing under the older wording', older?.structuredContent?.count === 0 && /words only/.test(said(older)), said(older));
  await agree(/CONSENT_TEXT_VERSION = '(.+)'/.exec(readFileSync(new URL('../../../packages/study/src/consent.ts', import.meta.url), 'utf8'))[1]);
  const found = await call('search_my_study', about);
  check('it finds a note by what it means', found?.structuredContent?.results?.[0]?.id === 'live1' && found.structuredContent.results[0].matched !== 'words', said(found));

  const shared = (await ask('POST', '/app/v1/shared-links', { token: phone, body: { box: 'live-check' } })).json?.id;
  const opened = await ask('GET', `/shared-links/${shared}`);
  check('something can be shared by a link, and opened from the website', opened.json?.box === 'live-check' && opened.headers.get('access-control-allow-origin') === '*', opened.text);
  await ask('DELETE', `/app/v1/shared-links/${shared}`, { token: phone });
  check('stopping it takes it down', (await ask('GET', `/shared-links/${shared}`)).status === 404);

  const agents = (await ask('GET', '/app/v1/agents', { token: phone })).json?.agents ?? [];
  await ask('DELETE', `/app/v1/agents/${agents[0]?.id}`, { token: phone });
  check('disconnecting it shuts it out', (await ask('POST', '/mcp', { token: tokens.access_token, body: { jsonrpc: '2.0', id: 99, method: 'ping' } })).status === 401);
} finally {
  const gone = await ask('DELETE', '/app/v1/account', { token: phone });
  check('the account is deleted', gone.status === 200 && (await ask('GET', '/app/v1/status', { token: phone })).status === 401, gone.text);
}
console.log(failed ? `\n${failed} failed` : '\nAll good');
process.exit(failed ? 1 : 0);
