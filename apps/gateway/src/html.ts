/**
 * Server-rendered pages for the authorize flow, in the Open Light brand (gold,
 * night and linen, the same look as the app; the only other logos are the ones
 * Apple and Google ask for on their own buttons). They open
 * in the app's in-app browser, so they follow the phone's light or dark mode.
 * Every client-supplied string is escaped: DCR/CIMD metadata is attacker-chosen.
 */
import type { Login, LoginWay } from '@bible-cli/api-schema';
import { APPLE, GOOGLE } from '@bible-cli/study/loginArt';
import type { ConsentDescription } from '@cloudflare/workers-oauth-provider';
import { MARK, WORDMARK } from './brand.ts';
import { escapeHtml as e } from './util.ts';

const STYLE = `
:root{color-scheme:light dark;--gold:#f4b13e;--night:#12131c;--linen:#f3ecdd;
--bg:var(--linen);--page:#fbf7ec;--panel:var(--linen);--ink:var(--night);--soft:rgba(18,19,28,.68);--line:rgba(18,19,28,.14);--edge:rgba(18,19,28,.5);--fill:rgba(18,19,28,.07);
--field:var(--gold);--pages:var(--night);--cursor:var(--linen);--btn:var(--night);--btn-ink:var(--linen);--chip:var(--night);--chip-ink:var(--gold);
--head:"Avenir Next",Avenir,"Century Gothic",Figtree,system-ui,sans-serif;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
@media (prefers-color-scheme:dark){:root{--bg:var(--night);--page:#1d1f2c;--panel:#272938;--ink:var(--linen);--soft:rgba(243,236,221,.7);--line:rgba(243,236,221,.16);--edge:rgba(243,236,221,.5);--fill:rgba(243,236,221,.1);
--field:#242635;--pages:var(--gold);--btn:var(--gold);--btn-ink:var(--night);--chip:#33364a}}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--ink)}
body{font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;padding:40px 16px;-webkit-text-size-adjust:100%}
main{max-width:560px;margin:0 auto;background:var(--page);border-radius:32px;overflow:hidden}
.brand{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;height:128px;margin:0;padding:0 32px;background:var(--field);color:var(--pages)}
.wordmark{flex:none;width:min(132px,38%);aspect-ratio:477/74;margin-bottom:26px;fill:currentColor}
.mark{flex:none;width:min(190px,54%);aspect-ratio:2/1;display:block}
.mark .pages{fill:currentColor}
.mark .cursor{fill:var(--cursor)}
.body{padding:28px 32px 32px}
h1,h2,legend{font-family:var(--head);font-weight:600;letter-spacing:-.01em}
h1{font-size:29px;line-height:1.16;margin:0 0 12px;overflow-wrap:anywhere}
h2{font-size:19px;line-height:1.3;margin:28px 0 10px;overflow-wrap:anywhere}
p{margin:0 0 12px}
a{color:inherit;text-decoration-thickness:1.5px;text-underline-offset:3px}
.muted{color:var(--soft);font-size:15px}
.note,.warn{border-radius:20px;padding:14px 18px;font-size:15px;margin:16px 0}
.note{background:var(--fill)}
.warn{position:relative;padding-left:54px;background:var(--gold);color:var(--night)}
.warn::before{content:"!";content:"!"/"";position:absolute;left:16px;top:14px;width:24px;height:24px;border-radius:50%;background:var(--night);color:var(--gold);font:700 15px/24px var(--head);text-align:center}
ul.items{list-style:none;padding:4px 20px;margin:0;background:var(--panel);border-radius:24px}
ul.items li{padding:14px 0;border-top:1px solid var(--line)}
ul.items li:first-child{border-top:0}
ul.items strong{display:block}
fieldset{border:0;border-radius:24px;padding:16px 8px 8px;margin:0;min-width:0;background:var(--panel)}
legend{float:left;width:100%;padding:0 12px 6px;font-size:16px}
legend+*{clear:both}
label.opt,label.consent{display:flex;gap:12px;align-items:flex-start;cursor:pointer;min-height:44px}
label.opt{padding:12px;border-radius:18px}
label.opt:has(input[type=radio]:checked){background:var(--fill)}
label.opt span small{display:block;color:var(--soft);font-size:14px}
label.consent{margin:20px 0 4px;font-size:15px;line-height:1.45}
input[type=checkbox],input[type=radio]{flex:none;width:22px;height:22px;margin:1px 0 0;accent-color:var(--btn)}
input[type=password],input[type=text],input[type=email]{width:100%;font:inherit;font-size:17px;min-height:54px;padding:12px 18px;border:1.5px solid var(--edge);border-radius:18px;background:transparent;color:var(--ink)}
input:focus-visible,button:focus-visible,a:focus-visible{outline:3px solid var(--ink);outline-offset:3px}
input.code{font-family:var(--mono);font-size:26px;letter-spacing:.16em;text-transform:uppercase;text-align:center}
.code-chip{display:inline-block;font-family:var(--mono);font-size:20px;letter-spacing:.14em;background:var(--chip);color:var(--chip-ink);padding:5px 8px 5px 14px;border-radius:10px;white-space:nowrap}
.actions{display:flex;gap:12px;margin-top:24px}
button{flex:1;min-height:54px;font:600 17px/1.2 var(--head);border-radius:999px;padding:12px 20px;cursor:pointer;border:1.5px solid var(--btn)}
button.primary{background:var(--btn);color:var(--btn-ink)}
button.secondary{background:transparent;color:var(--ink);border-color:var(--ink)}
button:hover{opacity:.88}
button:active{opacity:.7}
.ways{display:grid;gap:12px;margin:22px 0 0}
.ways button{display:flex;align-items:center;justify-content:center;gap:12px;width:100%}
.ways svg{flex:none;width:20px;height:20px}
button.apple{background:#000;color:#fff;border-color:#000}
button.google{background:#fff;color:#1f1f1f;border-color:#747775}
.or{display:flex;align-items:center;gap:14px;margin:22px 0 14px;color:var(--soft);font-size:15px}
.or::before,.or::after{content:"";flex:1;height:1px;background:var(--line)}
form.email label{display:block;margin:0 0 8px;font-weight:600}
form.email .actions{margin-top:14px}
@media (prefers-color-scheme:dark){button.apple{background:#fff;color:#000;border-color:#fff}button.google{background:#131314;color:#e3e3e3;border-color:#8e918f}}
footer{max-width:560px;margin:20px auto 0;padding:0 24px;text-align:center;color:var(--soft);font-size:14px}
code{font-family:var(--mono);font-size:14px;background:var(--chip);color:var(--chip-ink);padding:3px 8px;border-radius:8px;overflow-wrap:anywhere}
.who{display:flex;flex-direction:column;gap:2px;margin:0 0 20px}
.cta{display:flex;align-items:center;justify-content:center;min-height:58px;border-radius:999px;background:var(--btn);color:var(--btn-ink);font:600 18px/1.2 var(--head);text-decoration:none;margin:20px 0 14px}
.scan{display:none;gap:28px;align-items:center;margin:22px 0}
.scan svg{flex:none;width:188px;height:188px;border-radius:20px;display:block}
.scan ol{margin:0;padding-left:20px}.scan li{margin:0 0 10px}
.wait{display:flex;align-items:center;gap:16px;background:var(--panel);border-radius:24px;padding:16px 20px;margin-top:20px}
.wait b{font:600 34px/1 var(--mono);letter-spacing:.04em}
.wait p{margin:0;flex:1;font-size:15px}
.live{font-family:var(--head);font-weight:600;font-size:17px;display:block}
.live::after{content:"";display:inline-block;width:.42em;height:.95em;margin-left:.35em;vertical-align:-.12em;background:currentColor;animation:blink 1.15s steps(1) infinite}
.done .live::after{display:none}
@keyframes blink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){.live::after{animation:none}}
@media (hover:hover) and (pointer:fine) and (min-width:601px){.scan{display:flex}.phone{display:none}}
@media (max-width:600px){
:root{--page:var(--linen);--panel:#fbf7ec}
body{padding:0 0 32px}
main{border-radius:0}
.brand{height:112px;padding:0 24px}
.body{padding:26px 24px 8px}
}
@media (max-width:600px) and (prefers-color-scheme:dark){:root{--page:var(--night);--panel:#1d1f2c}}
`;

export function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${e(title)} · Bible CLI</title><style>${STYLE}</style></head>
<body><main><p class="brand">${WORDMARK}${MARK}</p><div class="body">${body}</div></main>
<footer>Divine Creative Ministries · You can change or revoke an agent's access anytime in the Bible CLI app, under Agents.</footer>
</body></html>`;
}

export function htmlResponse(markup: string, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  if (!headers.has('Content-Security-Policy')) {
    headers.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  }
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Cache-Control', 'no-store');
  return new Response(markup, { ...init, headers });
}

/**
 * M0 stub sign-in: one demo account, password from the DEMO_PASSWORD secret.
 * With `linkCode` it's the device-link variant and returns to /link afterwards.
 */
export function signInPage(opts: { clientName: string; continueQuery: string; error?: string; linkCode?: string }): string {
  const heading = opts.linkCode ? 'Sign in to link this device' : `Sign in to connect ${e(opts.clientName)}`;
  const sub = opts.linkCode
    ? 'Sign in to your Bible CLI account to approve the device that showed you this code.'
    : 'Sign in to your Bible CLI account to choose what this agent can do.';
  return page(
    'Sign in',
    `<h1>${heading}</h1>
<p class="muted">${sub}</p>
<div class="note"><strong>Test sign-in.</strong> This is the demo account for local testing. Real accounts are approved in the app.</div>
${opts.error ? `<div class="warn" role="alert">${e(opts.error)}</div>` : ''}
<form method="post" action="/authorize/sign-in">
  <input type="hidden" name="continue" value="${e(opts.continueQuery)}">
  ${opts.linkCode ? `<input type="hidden" name="link_code" value="${e(opts.linkCode)}">` : ''}
  <p><label for="password"><strong>Demo account password</strong></label></p>
  <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
  <div class="actions"><button class="primary" type="submit">Sign in</button></div>
</form>`,
  );
}

/**
 * The page an agent opens to connect. It asks for nothing itself: the phone
 * decides, and this page notices and carries on. On a computer it shows a code
 * to scan; on a phone, a button that opens the app.
 */
export function connectPage(opts: {
  details: ConsentDescription;
  code: string;
  number: number;
  wait: string;
  handle: string;
  nonce: string;
  appHref: string;
  /** an SVG we made ourselves */
  qr: string;
  /** the page to log in on, for someone who has a login on their account */
  loginHref: string | null;
  passwordHref: string | null;
}): string {
  const { details } = opts;
  const name = e(details.clientName);
  const from = details.clientDomain ? `From <strong>${e(details.clientDomain)}</strong>.` : `It named itself, so check that you just started this.`;
  return page(
    `Connect ${details.clientName}`,
    `<h1>Connect ${name} to Bible CLI</h1>
<p class="muted">${from} Access goes to <strong>${details.redirectIsLoopback ? 'an app on this computer' : e(details.redirectHost)}</strong>.</p>
<div class="phone">
  <p>Approve it in the Bible CLI app. You choose what ${name} can read and save.</p>
  <a class="cta" href="${e(opts.appHref)}">Open Bible CLI and tap ${opts.number}</a>
  <p class="muted">App not on this phone? <a href="https://biblecli.org">Get Bible CLI</a>, or enter the code <span class="code-chip">${e(opts.code)}</span> on the phone that has it.</p>
</div>
<div class="scan">
  <div role="img" aria-label="QR code that opens Bible CLI on your phone">${opts.qr}</div>
  <ol>
    <li><strong>Point your phone’s camera</strong> at this code.</li>
    <li>Open Bible CLI and choose what ${name} can read.</li>
    <li class="muted">No camera? In the app, go to Agents, then Enter a code: <span class="code-chip">${e(opts.code)}</span></li>
  </ol>
</div>
<div class="wait" id="wait" role="status">
  <p><span class="live" id="live">Waiting for your phone</span><span class="muted" id="hint">To approve, tap this number in the app.</span></p>
  <b id="number">${opts.number}</b>
</div>
<form method="post" action="/authorize/finish" id="finish">
  <input type="hidden" name="handle" value="${e(opts.handle)}">
  <input type="hidden" name="code" value="${e(opts.code)}">
  <input type="hidden" name="wait" value="${e(opts.wait)}">
  <noscript><div class="actions"><button class="primary" type="submit">I approved it on my phone</button></div></noscript>
</form>
${opts.loginHref ? `<p class="muted" style="margin-top:20px">Phone not with you? <a href="${e(opts.loginHref)}">Log in here instead</a>.</p>` : ''}
${opts.passwordHref ? `<p class="muted" style="margin-top:20px"><a href="${e(opts.passwordHref)}">Use the test account instead</a></p>` : ''}
<script nonce="${e(opts.nonce)}">
(function(){
var f=document.getElementById('finish'),live=document.getElementById('live'),hint=document.getElementById('hint'),num=document.getElementById('number'),box=document.getElementById('wait');
var name=${scriptString(details.clientName)},busy=false,over=false;
function say(a,b){live.textContent=a;hint.textContent=b;num.hidden=true;box.classList.add('done')}
function data(){return new FormData(f)}
function finish(ok){over=true;say(ok?'Approved':'Not connected','Taking you back to '+name+'.');
fetch('/authorize/finish',{method:'POST',headers:{Accept:'application/json'},body:data()}).then(function(r){return r.json()}).then(function(j){
if(!j.redirect_to){say('That didn’t work',j.error||'Please start connecting again.');return}
var a=document.createElement('a');a.href=j.redirect_to;a.className='cta';a.textContent='Back to '+name;box.after(a);location.assign(j.redirect_to)
}).catch(function(){over=false;live.textContent='Can’t reach Bible CLI';hint.textContent='Trying again.'})}
function look(){if(busy||over)return;busy=true;var d=data();
fetch('/authorize/wait',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:d.get('code'),wait:d.get('wait')})}).then(function(r){return r.json()}).then(function(j){
busy=false;if(j.status==='approved')finish(true);else if(j.status==='denied')finish(false);else if(j.status==='expired'){over=true;say('This has expired','Start connecting again from '+name+'.')}
}).catch(function(){busy=false})}
setInterval(look,2000);document.addEventListener('visibilitychange',function(){if(!document.hidden)look()});
})();
</script>`,
  );
}

/** A string literal that's safe inside a script tag, whatever the agent called itself. */
const scriptString = (s: string) => JSON.stringify(s).replace(/[<>&\u2028\u2029]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** One button that opens the app. */
export function openInAppPage(opts: { title: string; body: string; href: string; code?: string }): string {
  return page(
    opts.title,
    `<h1>${e(opts.title)}</h1><p>${e(opts.body)}</p>
<a class="cta" href="${e(opts.href)}">Open Bible CLI</a>
${opts.code ? `<p class="muted">On another phone? In the app, go to Agents, then Enter a code: <span class="code-chip">${e(opts.code)}</span></p>` : ''}
<p class="muted">Don’t have it yet? <a href="https://biblecli.org">Get Bible CLI</a>.</p>`,
  );
}

export function consentPage(opts: {
  details: ConsentDescription;
  handle: string;
  userName: string;
  consentGiven: boolean;
  /** they agreed to the wording that says agents may change things (study/consent.ts) */
  mayChange: boolean;
  otherLoginHref: string | null;
}): string {
  const { details } = opts;
  const name = e(details.clientName);
  const origin = details.clientDomain
    ? `Published by <strong>${e(details.clientDomain)}</strong>.`
    : `This app registered itself, so its name isn't verified.`;
  const loopback = details.redirectIsLoopback
    ? `<div class="warn"><strong>This sends access to an app on your computer.</strong> Continue only if you just started connecting from it.</div>`
    : '';
  const consentBox = opts.consentGiven
    ? ''
    : `<h2>Your personal study data</h2>
<label class="opt"><input type="checkbox" name="allow_personal_data" value="1">
<span>Let connected agents read my highlights, notes, questions, research and reading history
<small>Everything you write is included unless you hide it, prayers too. Bible CLI keeps a copy it can read for them until you withdraw this. When you ask them to, they can also change or delete what's there; you can undo that for 30 days, and what was there before is kept that long. You haven't allowed any of this yet. Without it, agents can still use the Scripture tools, read passages you send them, and save to your journal (depending on the mode below).</small></span></label>`;

  return page(
    `Connect ${details.clientName}`,
    `<h1>Connect ${name} to Bible CLI?</h1>
<p>${origin} Access will be sent to <strong>${e(details.redirectHost)}</strong>.</p>
${loopback}
<p class="muted">Logged in as ${e(opts.userName)}.${opts.otherLoginHref ? ` <a href="${e(opts.otherLoginHref)}">Use another login</a>` : ''}</p>
<form method="post" action="/authorize">
<input type="hidden" name="handle" value="${e(opts.handle)}">
<h2>${name} will be able to</h2>
<ul class="items">
  <li><strong>Read Scripture with the Bible CLI tools</strong><span class="muted">Translations, Hebrew and Greek, lexicons, cross-references and quotations.</span></li>
  <li><strong>Read your reading history</strong><span class="muted">Your current position and chapters from the last year, and your active plans.</span></li>
  <li><strong>Read your highlights, notes, research and plans</strong><span class="muted">Only items you haven't hidden from agents${opts.consentGiven ? '' : ', and only once you allow it below or in the app'}.</span></li>
  <li><strong>Read passages you send it</strong><span class="muted">From Ask AI in the app.</span></li>
  <li><strong>Save research, notes and reading plans to your journal</strong><span class="muted">Labeled with the agent's name. It can lay a note out differently without changing your words, and you can put it back. Up to 100 saves a day; after that, saves wait for your approval.</span></li>
  <li><strong>Change or delete what's there when you ask it to</strong><span class="muted">Highlight verses, rewrite a note, mark a day of a plan read, delete things. You see what it did and can undo it for 30 days${opts.mayChange ? '' : opts.consentGiven ? '. Only once you agree to the new wording in the app' : '. Only once you allow it below or in the app'}.</span></li>
  <li><strong>Open things in the app when you ask it to</strong><span class="muted">Take you to a passage or start the audio on your phone. There's a button back to where you were.</span></li>
</ul>
${consentBox}
<h2>Mode</h2>
<fieldset><legend>How ${name} saves</legend>
<label class="opt"><input type="radio" name="mode" value="full" checked><span>Full access<small>Saves and changes are made right away. You can undo or delete any of them.</small></span></label>
<label class="opt"><input type="radio" name="mode" value="approval"><span>Approval required<small>Saves and changes wait in Pending approvals until you approve them.</small></span></label>
<label class="opt"><input type="radio" name="mode" value="read_only"><span>Read only<small>Can read, can't save, change or open anything. The tools for that are hidden from it.</small></span></label>
</fieldset>
<div class="actions">
  <button class="primary" type="submit" name="decision" value="allow">Allow</button>
  <button class="secondary" type="submit" name="decision" value="cancel">Cancel</button>
</div>
</form>`,
  );
}

export function errorPage(title: string, message: string, next = 'Close this window and start connecting again from your agent.'): string {
  return page(title, `<h1>${e(title)}</h1><p>${e(message)}</p><p class="muted">${e(next)}</p>`);
}

// ------------------------------------------------------------- logging in

/** Where someone was going when they were asked to log in: back to connecting an agent, or to their account. */
export interface LoginTo {
  to: 'authorize' | 'account';
  /** the agent's request, as it came */
  q: string;
}
const APPLE_LOGO = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${APPLE}"/></svg>`;
const GOOGLE_LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true">${GOOGLE.map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join('')}</svg>`;

const hiddenTo = (to: LoginTo) => `<input type="hidden" name="to" value="${to.to}"><input type="hidden" name="q" value="${e(to.q)}">`;
const wrong = (error?: string) => (error ? `<div class="warn" role="alert">${e(error)}</div>` : '');

/** The ways in, for an account that has a login on it. */
export function loginPage(opts: { to: LoginTo; ways: LoginWay[]; error?: string; email?: string }): string {
  const { to, ways } = opts;
  const button = (way: 'apple' | 'google', logo: string, name: string) =>
    ways.includes(way) ? `<form method="post" action="/login/start">${hiddenTo(to)}<button class="${way}" type="submit" name="way" value="${way}">${logo}<span>Continue with ${name}</span></button></form>` : '';
  const buttons = button('apple', APPLE_LOGO, 'Apple') + button('google', GOOGLE_LOGO, 'Google');
  const email = ways.includes('email')
    ? `<form class="email" method="post" action="/login/start">${hiddenTo(to)}
  <label for="email">Email</label>
  <input id="email" name="email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254" value="${e(opts.email ?? '')}" required>
  <div class="actions"><button class="primary" type="submit" name="way" value="email">Email me a code</button></div>
</form>`
    : '';
  return page(
    'Log in',
    `<h1>Log in to Bible CLI</h1>
<p class="muted">Use a login you’ve added to your account in the app. ${to.to === 'authorize' ? 'Next, you choose what this agent can read and save.' : 'Here you can see what’s on your account, and delete it.'}</p>
${wrong(opts.error)}
${buttons || email ? `${buttons ? `<div class="ways">${buttons}</div>` : ''}${buttons && email ? '<div class="or">or</div>' : ''}${email}` : '<div class="note">Logging in here isn’t ready yet. Use the Bible CLI app on your phone.</div>'}`,
  );
}

/** Where the six digits go. One address, the app reviewers', has a password instead. */
export function codePage(opts: { to: LoginTo; try: string; email: string; ask: 'code' | 'password'; error?: string }): string {
  const again = `/login?${new URLSearchParams({ to: opts.to.to, q: opts.to.q })}`;
  const code = opts.ask === 'code';
  return page(
    code ? 'Enter your code' : 'Enter the password',
    `<h1>${code ? 'Check your email' : 'Enter the password'}</h1>
<p class="muted">${code ? `We sent six digits to <strong>${e(opts.email)}</strong>. They work for ten minutes.` : `For <strong>${e(opts.email)}</strong>.`}</p>
${wrong(opts.error)}
<form class="email" method="post" action="/login/code">
  <input type="hidden" name="try" value="${e(opts.try)}">
  <label for="secret">${code ? 'Code' : 'Password'}</label>
  ${code
    ? '<input id="secret" name="secret" type="text" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required autofocus>'
    : '<input id="secret" name="secret" type="password" autocomplete="current-password" maxlength="200" required autofocus>'}
  <div class="actions"><button class="primary" type="submit">Log in</button></div>
</form>
<p class="muted" style="margin-top:20px">${code ? 'Nothing there? Look in your junk mail, or ' : 'Not you? '}<a href="${e(again)}">${code ? 'try again' : 'Use another login'}</a>.</p>`,
  );
}

/** It really is them, but no account has this login. Most likely their study is on a phone and the login was never added there. */
export function noSuchLoginPage(opts: { to: LoginTo; try: string; ticket: string; name: string | null }): string {
  const again = `/login?${new URLSearchParams({ to: opts.to.to, q: opts.to.q })}`;
  return page(
    'No account yet',
    `<h1>No account has this login yet</h1>
<p>${opts.name ? `<strong>${e(opts.name)}</strong> isn’t` : 'It isn’t'} on a Bible CLI account.</p>
<p>If Bible CLI is on your phone, add this login there first: open Settings, then Logins. Your study is on that account, and a new one would be empty.</p>
<div class="actions">
  <a class="cta" style="flex:1;margin:0" href="${e(again)}">Use another login</a>
</div>
${opts.to.to === 'authorize'
  ? `<form method="post" action="/login/make">
  <input type="hidden" name="try" value="${e(opts.try)}"><input type="hidden" name="ticket" value="${e(opts.ticket)}">
  <div class="actions" style="margin-top:12px"><button class="secondary" type="submit">Start a new, empty account</button></div>
</form>`
  : ''}`,
  );
}

const WAY_NAMES: Record<LoginWay, string> = { apple: 'Apple', google: 'Google', email: 'Email', passkey: 'Passkey' };

/** What's on the account, and the way to delete it without the app. */
export function accountPage(opts: { name: string; logins: Login[]; devices: number; agents: number; csrf: string; error?: string }): string {
  const count = (n: number, one: string, many: string) => (n === 0 ? `No ${many}` : `${n} ${n === 1 ? one : many}`);
  const csrf = `<input type="hidden" name="csrf" value="${e(opts.csrf)}">`;
  return page(
    'Your account',
    `<h1>Your account</h1>
<p class="muted">Logged in as ${e(opts.name)}.</p>
${wrong(opts.error)}
<ul class="items">
  ${opts.logins.map((l) => `<li><strong>${WAY_NAMES[l.way]}</strong>${l.name ? `<span class="muted">${e(l.name)}</span>` : ''}</li>`).join('\n  ')}
  <li><strong>${count(opts.devices, 'device', 'devices')}</strong><span class="muted">Phones and computers with your study on them.</span></li>
  <li><strong>${count(opts.agents, 'agent', 'agents')} connected</strong></li>
</ul>
<p class="muted" style="margin-top:14px">To add or remove any of these, use the app.</p>
<form method="post" action="/account">${csrf}<div class="actions"><button class="secondary" type="submit" name="do" value="sign-out">Log out</button></div></form>
<h2>Delete your account</h2>
<p>This erases everything we keep for you: the locked copy of your study, what your agents can read, what they made for you, and your logins. If you logged in with Apple, that’s ended at Apple too. What’s saved on a phone or computer stays there, but it won’t be kept in step any more.</p>
<form method="post" action="/account">${csrf}
  <label class="consent"><input type="checkbox" name="sure" value="1" required><span>Delete my account. I know this can’t be undone.</span></label>
  <div class="actions"><button class="secondary" type="submit" name="do" value="delete">Delete my account</button></div>
</form>`,
  );
}

export function landingPage(mcpUrl: string): string {
  return page(
    'Agent gateway',
    `<h1>Bible CLI for your agents</h1>
<p>Connect ChatGPT, Claude, Gemini, Grok Bot, Hermes or any MCP client to your Bible CLI study data and the Scripture tools.</p>
<p>MCP server URL: <code>${e(mcpUrl)}</code></p>
<p class="muted">Add it in your agent, then approve it in the Bible CLI app or log in on the page that opens.</p>`,
  );
}

// ------------------------------------------------------------ device linking

/** /link without a code: ask for the one the app shows. */
export function linkCodeEntryPage(opts: { error?: string; value?: string } = {}): string {
  return page(
    'Link a device',
    `<h1>Link the Bible CLI app</h1>
<p>Enter the code shown in the Bible CLI app on your phone or tablet.</p>
${opts.error ? `<div class="warn" role="alert">${e(opts.error)}</div>` : ''}
<form method="get" action="/link">
  <p><label for="code"><strong>Code</strong></label></p>
  <input id="code" name="code" type="text" class="code" inputmode="text" autocomplete="one-time-code" autocapitalize="characters"
    spellcheck="false" maxlength="9" placeholder="XXXX-XXXX" value="${e(opts.value ?? '')}" required autofocus>
  <div class="actions"><button class="primary" type="submit">Continue</button></div>
</form>`,
  );
}

/** Signed in, pending link: name the device, say exactly what it will share, Approve / Cancel. */
export function linkApprovalPage(opts: { code: string; deviceLabel: string; userName: string; csrf: string; minutesLeft: number }): string {
  const label = e(opts.deviceLabel);
  return page(
    'Link this device',
    `<h1>Link this device to Bible CLI: ${label}</h1>
<p>Check that the app shows the same code: <span class="code-chip">${e(opts.code)}</span></p>
<p class="muted">Signed in as ${e(opts.userName)}. This code expires in about ${opts.minutesLeft} minute${opts.minutesLeft === 1 ? '' : 's'}.</p>
<h2>${label} will share</h2>
<ul class="items">
  <li><strong>What you're reading</strong><span class="muted">The book, chapter and translation open in the app, any verses you select, and when you were last there.</span></li>
  <li><strong>With your connected agents</strong><span class="muted">So ChatGPT, Claude or Grok Bot know which passage "this verse" means. Agents see the device name, never its id.</span></li>
</ul>
<div class="note"><strong>Never shared:</strong> your notes, highlights or the verse text itself. You can turn sharing off in the app at any time, or unlink the device.</div>
<div class="warn">Only approve if you just started linking on your own device. If someone sent you this code, cancel.</div>
<form method="post" action="/link">
  <input type="hidden" name="code" value="${e(opts.code)}">
  <input type="hidden" name="csrf" value="${e(opts.csrf)}">
  <label class="consent"><input type="checkbox" name="allow_personal_data" value="1">
    <span><strong>Also let agents I connect read my notes and study data.</strong> Notes (prayers too, unless you hide them), questions, research, highlights, plans and reading history can reveal your religious beliefs (sensitive data). Bible CLI keeps a copy it can read for them until you withdraw this; once an agent reads them, that platform's policies apply. When you ask one to, it can also change or delete what's there. You can undo that for 30 days, and what was there before is kept that long. Leave unticked to decide later in the app.</span></label>
  <div class="actions">
    <button class="primary" type="submit" name="decision" value="approve">Approve</button>
    <button class="secondary" type="submit" name="decision" value="cancel">Cancel</button>
  </div>
</form>`,
  );
}

/** Terminal states of the link flow (approved, cancelled, expired, already used). */
export function linkResultPage(title: string, message: string, opts: { retry?: boolean } = {}): string {
  return page(
    title,
    `<h1>${e(title)}</h1><p>${e(message)}</p>${
      opts.retry ? '<p class="muted">Start linking again from the Bible CLI app to get a new code, then enter it at <a href="/link">/link</a>.</p>' : ''
    }`,
  );
}
