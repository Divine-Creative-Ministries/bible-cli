/** The pictures, one card each. Numbers come from numbers.json, what the command prints from terminal.json, and pictures of the apps are in shots. */
import { readFileSync } from 'node:fs';
import { chart, frameFor, lockup, mark, n, numbers, pages, phone, shot, threadsPath, threadTo, windowed } from './look.mjs';

const APP = 'docs/readme/', CLI = 'apps/bible-cli/docs/readme/';
const { names, covenant, threads, inside, said, next, remembers } = numbers;
const card = (to, field, height, body) => ({ to, height, html: `<div class="card ${field}" style="height:${height}px">${body}</div>` });
const at = (x, y, w, body, more = '') => `<div class="at" style="left:${x}px;top:${y}px;${w ? `width:${w}px;` : ''}${more}">${body}</div>`;
const fan = (cx, base, r, ink, accent) => at(cx - r, base - r, 2 * r, mark(ink, accent));

/* ---------- the apps ---------- */

const hero = card(APP + 'hero', 'gold', 560, `
  ${fan(676, 560, 336, 'var(--night)', 'transparent')}
  ${at(44, 42, 0, lockup())}
  ${at(44, 122, 480, '<h1 style="font-size:66px">Open the Word.<br>Follow the light.</h1>')}
  ${at(44, 282, 330, '<p style="font-size:23px">Read the Bible, hear it, and study it from the text itself.</p>')}
  ${phone('hero', 548, 62, 256)}`);

const everywhere = card(APP + 'everywhere', 'linen', 660, `
  ${at(44, 40, 800, '<h2>One Bible. Every screen you have.</h2>')}
  ${windowed('Bible CLI', `<img src="${shot('browser-john')}">`, 'left:44px;top:128px;width:588px')}
  ${windowed('bible listen "John 1"', `<div class="term" style="font-size:12.5px;line-height:1.62;padding:14px 18px 12px"><u>  3  Through Him all things were made,
     and without Him nothing was made
     that has been made.</u>

<b>  4  In Him was life,
     and that life was</b> the light of men.

<u>  5  The Light shines in the darkness,
     and the darkness has not overcome it.</u>

<b>━━━━━━</b><u>────────────────────────────────────</u></div>`, 'left:96px;top:352px;width:366px')}
  ${phone('listen', 548, 176, 188)}
  <div class="at" style="left:712px;top:424px;width:130px;border-radius:32px;background:#0b0c12;box-shadow:0 0 0 7px #0b0c12, 0 0 0 8px rgb(243 236 221 / .25), 0 26px 40px -16px rgb(66 38 4 / .7)"><img src="${shot('watch')}" style="width:130px;border-radius:31px"><span class="at" style="left:0;right:0;top:11px;text-align:center;font:500 12px/1 Figtree;color:var(--linen)">9:41</span></div>`);

const captions = (list, x, width, gap, y) => list.map(([title, text], i) => at(x + i * (width + gap), y, width, `<h3>${title}</h3><p style="font-size:19px;line-height:1.36;margin-top:7px;opacity:.82">${text}</p>`)).join('');
const three = (to, field, height, names, words) => card(to, field, height, `
  ${names.map((name, i) => phone(name, 44 + i * 272, 178, 248)).join('')}
  ${captions(words, 44, 248, 24, 40)}`);

const word = three(APP + 'word', 'night', 640, ['word', 'links', 'search'], [
  ['Press a word', 'The Greek or Hebrew opens under it.'], ['Follow a verse', 'Every thread leads to a passage.'], ['See where it falls', 'A longer page has more of the word.']]);
const around = three(APP + 'around', 'gold', 640, ['journey', 'ruth', 'scroll'], [
  ['Follow a journey', 'Paul’s voyages, the Exodus and more, stop by stop.'], ['Meet the family', 'Each tie shows the verse that says it.'], ['See what was found', 'Scrolls, coins and carved stones, with photos.']]);

/* John 1:4 and 5 as they're read aloud: every frame is one word, held as long as the reader takes to say it */
const LISTEN = 494;
const spoken = said.flatMap((v) => v.lines.flat()), first = spoken[0].at;
const hear = (upTo) => {
  let i = 0;
  const now = upTo < 0 ? 0 : upTo === spoken.length - 1 ? 1 : (spoken[upTo].at - first) / (next - first);
  const verse = (v) => `<div style="display:grid;grid-template-columns:62px 1fr;margin-bottom:14px"><span class="plot" style="padding-top:18px;font-size:18px">1:${v.verse}</span><p class="bible" style="font-size:38px;line-height:1.36">${v.lines
    .map((line) => line.map((w) => `<span style="opacity:${i++ <= upTo ? 1 : 0.34}">${w.word}</span>`).join(' ')).join('<br>')}</p></div>`;
  return `<div class="card gold" style="height:${LISTEN}px">${at(44, 30, 620, said.map(verse).join(''))}
    ${at(634, 56, 202, mark('var(--night)', 'var(--linen)'))}
    ${at(634, 180, 202, '<h3 style="text-align:center">John 1</h3><p class="plot" style="text-align:center;margin-top:5px">Barry Hays, BSB</p>')}
    ${at(44, LISTEN - 40, 792, `<div style="height:5px;border-radius:9px;background:rgb(18 19 28 / .2)"><div style="height:5px;border-radius:9px;width:${(100 * now).toFixed(2)}%;background:var(--night)"></div></div>`)}</div>`;
};
const listen = {
  to: APP + 'listen', height: LISTEN, still: spoken.length,
  frames: [{ html: hear(-1), ms: 900 }, ...spoken.map((w, i) => ({ html: hear(i), ms: 1000 * ((spoken[i + 1]?.at ?? next) - w.at) + (i === spoken.length - 1 ? 1600 : 0) }))],
};

/* the real command: typed a letter at a time, then what it printed. It starts on the last screen, which is the one to see if it doesn't move */
const TERMINAL = 668;
const screens = JSON.parse(readFileSync(new URL('terminal.json', import.meta.url), 'utf8'));
const INK = { '': '', bold: 'font-weight:700', dim: 'opacity:.6', gold: 'color:var(--gold)', linen: 'color:var(--linen)' };
const safe = (t) => t.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
const shown = (typed, lines = []) => `<div class="card linen" style="height:${TERMINAL}px">
  ${at(44, 36, 800, '<h2>One word, from Genesis to Revelation.</h2>')}
  ${windowed('bible', `<div class="term" style="height:508px;padding:14px 22px 0;font-size:14.8px;line-height:19px"><u>$</u> <b>${safe(typed)}</b>${lines.length ? '' : '<i style="display:inline-block;width:9px;height:18px;margin-bottom:-4px;background:var(--gold)"></i>'}

${lines.map((l) => l.map(([t, how]) => `<span style="${INK[how]}">${safe(t)}</span>`).join('')).join('\n')}</div>`, 'left:44px;top:100px;width:792px')}</div>`;
const typing = ({ type }, ms) => [{ html: shown(''), ms: 500 }, ...[...type].map((_, i) => ({ html: shown(type.slice(0, i + 1)), ms: i === type.length - 1 ? 380 : ms }))];
const [front, follow] = screens;
const terminal = {
  to: APP + 'terminal', height: TERMINAL, still: 0,
  frames: [{ html: shown(follow.type, follow.lines), ms: 6500 }, ...typing(front, 120), { html: shown(front.type, front.lines), ms: 4200 }, ...typing(follow, 65)],
};

/* the three hang from the top edge, because what matters is at the foot of each */
const pickup = card(APP + 'pickup', 'linen', 590, `
  <svg class="at" style="left:0;top:0" width="880" height="590" viewBox="0 0 880 590" fill="none" stroke="var(--amber)" stroke-width="2.5"><path d="M170 372 C 196 474, 356 486, 402 432"/><path d="M490 432 C 540 486, 690 460, 716 330"/>
    <g fill="var(--amber)" stroke="none"><circle cx="170" cy="372" r="6"/><circle cx="402" cy="432" r="6"/><circle cx="490" cy="432" r="6"/><circle cx="716" cy="330" r="6"/></g></svg>
  <div class="window" style="left:44px;top:-20px;width:254px;height:378px"><img src="${shot('browser-romans')}" style="position:absolute;left:0;bottom:0;width:1440px"></div>
  ${phone('held', 316, -158, 260)}
  ${windowed('bible', `<div class="term" style="font-size:14px;line-height:1.75;padding:8px 17px 17px"><b>Pick up where you stopped</b>
Romans 8:12
<u>  bible open Romans</u>
John 1:4, listening
<u>  bible listen</u></div>`, 'left:594px;top:102px;width:244px')}
  ${at(44, 500, 800, '<h2>Stop on one. Go on from another.</h2>')}`);

const run = (command, rows, first) => `<p class="term" style="font-size:16px;color:var(--gold)${first ? '' : ';margin-top:13px'}"><u>&gt; </u>${command}</p>${rows.map(([a, b]) => `<p style="display:grid;grid-template-columns:auto 1fr;gap:16px;margin-top:6px;font-size:18px"><span class="plot" style="color:var(--gold);padding-top:3px;font-size:16px">${a}</span><span class="bible">${b}</span></p>`).join('')}`;
const agents = card(APP + 'agents', 'gold', 674, `
  ${at(44, 40, 790, '<h2>You ask. It looks it up.</h2>')}
  <div class="at" style="left:44px;top:118px;width:792px;display:grid;gap:13px;font-size:21px">
    <p style="justify-self:end;width:610px;padding:17px 22px;border-radius:22px 22px 6px 22px;background:var(--linen)">In John 1:5 the KJV says the darkness “comprehended it not.” The BSB says it “has not overcome it.” Which is right?</p>
    <div style="padding:17px 22px 19px;border-radius:15px;background:#17181f;color:var(--linen)">${run('bible compare "John 1:5" -t all', [['BSB', 'The Light shines in the darkness, and the darkness has not overcome it.'], ['KJV', 'And the light shineth in darkness; and the darkness comprehended it not.']], true)}
      ${run('bible lemma G2638', [['John 12:35', 'καταλάβῃ']])}${run('bible passage "John 12:35"', [['BSB', '…Walk while you have the Light, so that darkness will not overtake you.']])}</div>
    <div style="width:700px;padding:19px 23px 20px;border-radius:22px 22px 22px 6px;background:var(--night);color:var(--linen)"><p>Both have ground. The verb is <span class="bible" style="color:var(--gold)">κατέλαβεν</span>, to take hold of. John uses it of darkness once more, in 12:35, and there it means overtake. So “overcome” is the likelier sense.</p></div>
  </div>`);

const box = (x, y, w, h, title, text, more = '') => at(x, y, w, `<h3 style="font-size:23px">${title}</h3>${text ? `<p style="font-size:17px;line-height:1.36;margin-top:6px;opacity:.8">${text}</p>` : ''}`, `height:${h}px;padding:18px 20px;border-radius:18px;${more}`);
const lock = (x, y, ink) => `<svg class="at" style="left:${x}px;top:${y}px" width="46" height="52" viewBox="0 0 46 52" fill="none" stroke="${ink}" stroke-width="4"><rect x="4" y="22" width="38" height="27" rx="6" fill="${ink}"/><path d="M12 22v-7a11 11 0 0 1 22 0v7"/></svg>`;
const yours = card(APP + 'yours', 'night', 560, `
  ${at(44, 40, 790, '<h2>Two copies, two promises.</h2>')}
  ${box(44, 126, 384, 390, 'For your own devices', 'Everything you keep, hidden notes and prayers too.', 'background:#1e202b')}
  ${box(452, 126, 384, 390, 'For the AI you connect', 'Only if you say yes, and only what each one may see.', 'background:#1e202b')}
  <svg class="at" style="left:0;top:0" width="880" height="560" viewBox="0 0 880 560" fill="none" stroke="var(--gold)" stroke-width="2.5">
    <path d="M114 352 C 134 268, 338 268, 358 352"/><path d="M522 352 C 542 268, 746 268, 766 352" stroke-dasharray="3 9" stroke-linecap="round"/>
    <g fill="var(--gold)" stroke="none"><circle cx="114" cy="352" r="6"/><circle cx="358" cy="352" r="6"/><circle cx="522" cy="352" r="6"/><circle cx="766" cy="352" r="6"/></g></svg>
  <div class="at" style="left:203px;top:252px;width:66px;height:74px;background:#1e202b"></div>${lock(213, 262, 'var(--gold)')}
  <div class="at" style="left:584px;top:264px;width:120px;text-align:center"><span class="pill">You say yes</span></div>
  ${at(64, 372, 100, '<p style="text-align:center;font-size:17px">Phone</p>')}${at(308, 372, 100, '<p style="text-align:center;font-size:17px">Computer</p>')}
  ${at(472, 372, 100, '<p style="text-align:center;font-size:17px">You</p>')}${at(716, 372, 100, '<p style="text-align:center;font-size:17px">Agent</p>')}
  ${at(64, 424, 344, '<p style="font-size:19px;line-height:1.36;color:var(--gold)">It’s locked before it leaves. If you log in, we keep a key too, so logging in opens it. You can turn that off.</p>')}
  ${at(472, 424, 344, '<p style="font-size:19px;line-height:1.36;color:var(--gold)">You see what it did, you can undo it, and you can take the yes back.</p>')}`);

const row = (y, name, list) => `${at(44, y, 792, `<p style="font:500 22px/1 Compass">${name}</p>`)}<div class="at" style="left:44px;top:${y + 34}px;width:792px;display:grid;grid-template-columns:repeat(${list.length}, 1fr);gap:12px">${list
  .map(([a, b, fill]) => `<div style="min-height:84px;padding:17px 18px;border-radius:15px;background:${fill === 'night' ? 'var(--night);color:var(--linen)' : fill === 'gold' ? 'var(--gold)' : '#fbf7ec'}"><h3 style="font-size:21px">${a}</h3><p style="font-size:16px;line-height:1.34;margin-top:5px;opacity:.82">${b}</p></div>`).join('')}</div>`;
const parts = card(APP + 'parts', 'linen', 634, `
  ${at(44, 40, 800, '<h2>How the parts fit.</h2>')}
  ${row(124, 'The apps', [['Phone', 'and the watch', 'night'], ['Desktop', 'Mac, Windows, Linux', 'night'], ['Browser', 'nothing to install', 'night'], ['Terminal', 'the bible command', 'night']])}
  ${row(276, 'What all four share', [['The Bible', 'Texts, Greek and Hebrew, search. Works offline.', 'gold'], ['Your study', 'Whole on each device, and locked in between.', 'gold'], ['Your account', 'Devices, logins, and what agents may do.', 'gold']])}
  ${row(450, 'On the internet', [['my.biblecli.org', 'Accounts, the locked copy, your agents.'], ['mcp.biblecli.org', 'The public CLI’s Bible tools, for any AI.'], ['packs and audio', 'Bibles and recordings to download.']])}`);

/* ---------- the public CLI ---------- */

const cliHero = card(CLI + 'hero', 'gold', 610, `
  ${fan(668, 610, 388, 'var(--night)', 'var(--linen)')}
  ${at(44, 42, 0, lockup())}
  ${at(44, 118, 560, '<h1 style="font-size:64px">Study the Bible<br>from the text<br>itself.</h1>')}
  ${windowed('', `<div class="term" style="padding:15px 22px 21px;font-size:18px;line-height:1.55"><u>$</u> <b>bible passage "John 1:5"</b>
The Light shines in the darkness,
and the darkness has not overcome it.</div>`, 'left:44px;top:424px;width:474px')}`);

const remember = card(CLI + 'remembers', 'night', 544, `
  ${at(44, 40, 790, '<h2>Where does God remember?</h2>')}
  ${at(44, 106, 700, '<p style="opacity:.82">Ask who does what. Each clause comes back with its verse, even when it only says “I” or “He.”</p>')}
  ${windowed('bible syntax --subject H430 --verb H2142', `<div class="term" style="padding:15px 20px 18px;font-size:15.5px;line-height:1.62"><b>Genesis 8:1</b>
<u>  subject</u> <span style="font-size:19px;line-height:1">אֱלֹהִים֙</span>  <u>(H0430)</u>
<u>  verb   </u> <span style="font-size:19px;line-height:1">יִּזְכֹּ֤ר</span>  <u>(H2142)</u>
  But God remembered Noah and all…

<b>Exodus 6:5</b>
<u>  subject</u> <b>→ God, named in Exodus 6:2</b>
<u>  verb   </u> <span style="font-size:19px;line-height:1">אֶזְכֹּ֖ר</span>  <u>(H2142)</u>
  …I have remembered My covenant.</div>`, 'left:44px;top:192px;width:452px')}
  ${at(540, 186, 296, `<div style="display:flex;gap:18px;align-items:center"><p style="font:500 92px/.9 Compass;color:var(--gold)">${remembers.total}</p><p style="font-size:18px;line-height:1.32">times. Only ${remembers.written} of them write the word “God.”</p></div>
    <div style="display:grid;grid-template-columns:auto 1fr;gap:11px 14px;margin-top:27px;align-items:center;font-size:18px;line-height:1">${remembers.books.map(({ book, n: v }) => `<span>${book}</span><span style="display:flex;align-items:center;gap:10px"><i style="width:${(150 * v) / Math.max(...remembers.books.map((b) => b.n))}px;height:15px;background:var(--gold);border-radius:0 4px 4px 0"></i><span class="plot">${v}</span></span>`).join('')}</div>`)}`);

/* names around the rim, far enough apart to read, each with a line to its page */
const rim = (list) => {
  let last = Infinity;
  return list.map(([book, text]) => {
    const page = pages.full[book - 1].angle, a = Math.min(page, last - 0.075);
    last = a;
    const p = (angle, out) => [150 + Math.cos(angle) * out, 150 - Math.sin(angle) * out].map((v) => v.toFixed(2));
    const [x, y] = p(a, 163), left = a > Math.PI / 2, turn = 180 - (a * 180) / Math.PI - (left ? 0 : 180);
    return `<path d="M${p(page, 152)}L${p(page, 155)}L${p(a, 160.5)}" stroke="var(--night)" stroke-width=".7" fill="none"/><text x="${x}" y="${y}" transform="rotate(${turn} ${x} ${y})" text-anchor="${left ? 'end' : 'start'}" dominant-baseline="central" style="font:400 10px Plot">${text}</text>`;
  }).join('');
};
const covenantCard = card(CLI + 'covenant', 'linen', 584, `
  ${at(44, 40, 800, '<h2>Where “covenant” falls.</h2>')}
  ${at(44, 104, 640, `<p>${n(covenant.hebrew)} times in Hebrew, <span class="bible" style="font-size:25px;line-height:1">בְּרִית</span>, and ${covenant.greek} in Greek, <span class="bible">διαθήκη</span></p>`)}
  <svg class="at" style="left:217px;top:290px" width="520" height="260" viewBox="0 0 300 150">${chart(covenant.books, { ink: 'var(--amber)', dim: 'rgb(18 19 28 / .13)', accent: 'var(--night)' })}
    ${rim(covenant.books.flatMap((v, i) => (v >= 17 ? [[i + 1, `${names[i]} ${v}`]] : [])))}</svg>`);

const drawn = threads.map(([nt, ot, words]) => threadTo(nt, { start: ot, end: ot, votes: words }));
const frame = frameFor(drawn);
const threadCard = card(CLI + 'threads', 'night', 780, `
  <svg class="at" style="left:40px;top:172px" width="800" height="588" viewBox="${frame.x} ${frame.y} ${frame.width} ${frame.height}">
    <path d="${mark().match(/d="([^"]+)"/)[1]}" fill="rgb(244 177 62 / .3)"/>
    <g fill="none" stroke="var(--gold)" stroke-width=".5" opacity=".95">${drawn.map((t) => `<path d="${threadsPath([t], 1)}" opacity=".17"/>`).join('')}</g></svg>
  ${at(44, 40, 800, '<h2>Hear the Old Testament in the New.</h2>')}
  ${at(44, 104, 640, `<p style="opacity:.82">${n(threads.length)} threads. Each one joins two verses that share five Greek words or more in a row.</p>`)}`);

const steps = [['Read', 'The whole passage first, and what’s around it.'], ['Notice', 'Write down what it says before asking anybody.'], ['Follow', 'Every other place its words come up, earlier ones first.'], ['Test', 'Look for the verse that would prove you wrong.'], ['Tell', 'Say what the text says, and what’s only your view.']];
const method = card(CLI + 'method', 'gold', 560, `
  ${at(44, 40, 790, '<h2>It teaches an agent to read first.</h2>')}
  ${steps.map(([a, b], i) => at(44, 134 + i * 80, 792, `<span class="plot" style="font-size:22px">${i + 1}</span><b style="font:500 34px/1 Compass">${a}</b><span style="font-size:21px;line-height:1.3">${b}</span>`, 'display:grid;grid-template-columns:44px 164px 1fr;align-items:center;height:80px;border-top:1.5px solid rgb(18 19 28 / .28)')).join('')}`);

const { A, G, H } = inside.words, total = A + G + H;
const insideCard = card(CLI + 'inside', 'linen', 560, `
  ${at(44, 40, 790, `<h2>${n(total)} words, each one taken apart.</h2>`)}
  ${at(44, 124, 792, `<div style="display:flex;gap:3px;height:62px">${[[H, 'Hebrew', 'var(--night)', 'var(--linen)'], [A, '', 'var(--amber)', ''], [G, 'Greek', 'var(--gold)', 'var(--night)']].map(([v, t, c, ink]) => `<div style="flex:${v};background:${c};color:${ink};border-radius:5px;padding:0 18px;display:flex;align-items:center;justify-content:space-between;font-size:21px;${t ? '' : 'padding:0;'}">${t ? `<b style="font:500 23px Compass">${t}</b><span class="plot" style="font-size:18px">${n(v)}</span>` : ''}</div>`).join('')}</div>
    <p class="plot" style="margin:9px 0 0 ${(792 * H) / total - 62}px;font-size:16px;color:var(--night)">Aramaic ${n(A)}</p>`)}
  <div class="at" style="left:44px;top:262px;width:792px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:26px 24px">${[[inside.cross_references, 'cross-references, ranked by readers'], [inside.clauses, 'clauses: who does what to whom'], [inside.parallels, 'places with the same wording'], [inside.names, 'people and places, told apart'], [inside.entries, 'dictionary entries'], [4, 'open English translations, and your own']].map(([v, t]) => `<div style="border-top:1.5px solid rgb(18 19 28 / .25);padding-top:13px"><p style="font:500 38px/1 Compass">${n(v)}</p><p style="font-size:18px;line-height:1.32;margin-top:7px;opacity:.82">${t}</p></div>`).join('')}</div>`);

const doors = card(CLI + 'doors', 'night', 500, `
  ${at(44, 40, 790, '<h2>One tool, three doors.</h2>')}
  ${[['Your terminal', 'Type it yourself, or pipe it.', 'bible passage "John 1:5"'], ['Agents on your computer', 'Claude Code, Codex, Cursor and the rest.', 'bible mcp'], ['Any AI app', 'Nothing to install, and no account.', 'https://mcp.biblecli.org/mcp']]
    .map(([a, b, c], i) => at(44, 128 + i * 116, 792, `<div><h3>${a}</h3><p style="font-size:19px;opacity:.8;margin-top:4px">${b}</p></div><p class="term" style="font-size:17px;color:var(--gold);background:#1e202b;padding:13px 18px;border-radius:12px;justify-self:end">${c}</p>`, 'height:116px;display:grid;grid-template-columns:1fr auto;align-items:center;border-top:1.5px solid rgb(243 236 221 / .2)')).join('')}`);

export const cards = [hero, terminal, everywhere, word, listen, pickup, around, agents, yours, parts, cliHero, remember, covenantCard, threadCard, method, insideCard, doors];
