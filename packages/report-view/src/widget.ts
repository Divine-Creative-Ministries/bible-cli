/**
 * A home screen widget, drawn in the chat the way the phone will draw it.
 * Sizes are in points of the real one, and `--u` is one of those as a share of
 * the drawing's own width, so one drawing holds at any size. Pure, and
 * everything an agent wrote is escaped.
 */
import { DOES_ICONS, LOOK_NAMES, partsAt, sizeFor, WIDGET_BOX, WIDGET_COLORS, WIDGET_LOOKS, WIDGET_MARGIN, WIDGET_SIZES, type WidgetAct, type WidgetColors, type WidgetFace, type WidgetLook, type WidgetPart, type WidgetSize } from '@bible-cli/api-schema';
import { icons, LOGO_BOX } from '@bible-cli/open-light/icons';
import { e } from './html.ts';

const icon = (d: string) => `<svg ${d === icons.bible ? `viewBox="${LOGO_BOX}" style="fill:currentColor;stroke:none"` : 'viewBox="0 0 24 24"'} aria-hidden="true"><path d="${d}"/></svg>`;
const solid = (does: WidgetAct['does']) => (does === 'listen' ? ' solid' : '');
/** What pressing one would do, since here it's only a picture of your phone. */
const does = (a: Pick<WidgetAct, 'does' | 'name'>, where: string): string => {
  const to = where || 'where you stopped';
  const on: Record<WidgetAct['does'], string> = {
    read: `opens ${to}`, listen: `starts playing ${to}`, note: a.name === 'Open' ? 'opens the note' : 'starts a new note', record: 'starts recording a note', ask: a.name === 'Open' ? 'opens the question' : 'lets you write a question down', search: 'opens the search',
    lexicon: where ? `opens the word in ${where}` : 'opens the word', plans: 'opens your plans', journal: 'opens your journal', questions: 'opens your questions',
  };
  return `On your phone, this ${on[a.does]}.`;
};
const pressing = (a: Pick<WidgetAct, 'does' | 'name'>, where: string) => `data-says="${e(does(a, where))}"`;

const vars = (c: WidgetColors) => `--g:${e(c.ground)};--i:${e(c.ink)};--s:${e(c.soft)};--n:${e(c.strong)};--f:${e(c.fill)};--w:${e(c.wash)};--p:${e(c.press)};--o:${e(c.onPress)};--y:${e(c.glyph)}`;
const type = (points: number, more = '') => `style="font-size:calc(var(--u)*${+points.toFixed(2)})${more}"`;
const foot = (left: string, right = '') => (left || right ? `<div class="wf">${left}${right}</div>` : '');
const mono = (text: string) => `<span class="wr">${e(text)}</span>`;
const plain = (text: string) => `<span class="wl">${e(text)}</span>`;
/** Round where there's only room for its picture, and with its name on it where there's more. The first is the main one. */
const control = (picture: string, name: string, wide: boolean, first: boolean, more: string, solidly = '') =>
  `<button type="button" class="${wide ? 'wy' : 'wj'}${first ? '' : ' quiet'}" ${more}${wide ? '' : ` aria-label="${e(name)}"`}>${icon(picture).replace('<svg', `<svg class="${solidly.trim()}"`)}${wide ? `<span>${e(name)}</span>` : ''}</button>`;
/** What can be pressed on a part, as many as there's room for. */
const controls = (p: { acts: WidgetAct[]; acting: Record<WidgetSize, number> }, size: WidgetSize, alone: boolean, where: string) =>
  p.acts.slice(0, p.acting[size]).map((a, i) => control(icons[DOES_ICONS[a.does]], a.name, alone && size !== 'small', !i, pressing(a, where), solid(a.does))).join('');
/** Greek and Hebrew are set in the faces we read them in. */
const lettering = (text: string) => (/[\u0590-\u05ff]/.test(text) ? ' he' : /[\u0370-\u03ff\u1f00-\u1fff]/.test(text) ? ' grc' : '');
/** What turns something over, and what it says either way. Without room for a button it's a small eye. */
const turner = (n: number, key: string, room: number, wide: boolean, shut: [string, string], open: [string, string], pictures: [string, string]) =>
  room
    ? `<button type="button" class="${wide ? 'wy' : 'wj'}" data-cover="${n}" data-key="${key}" aria-expanded="false" aria-label="${e(shut[1])}" data-shut="${e(shut[1])}" data-open="${e(open[1])}"><span class="shut">${icon(pictures[0])}${wide ? e(shut[0]) : ''}</span><span class="open" hidden>${icon(pictures[1])}${wide ? e(open[0]) : ''}</span></button>`
    : `<button type="button" class="we" data-cover="${n}" data-key="${key}" aria-expanded="false" aria-label="${e(shut[1])}" data-shut="${e(shut[1])}" data-open="${e(open[1])}"><span class="shut">${icon(icons.eye)}</span><span class="open" hidden>${icon(icons.eyeOff)}</span></button>`;
/** Two sides, one of them hidden until it's turned over. */
const sides = (front: string, back: string) => `<div class="wc">${front}${back}</div>`;

function part(p: WidgetPart, n: number, size: WidgetSize, alone: boolean): string {
  switch (p.kind) {
    case 'verse': {
      const at = p.fit[size];
      const dot = p.mark ? `<i class="wo" style="background:${e(p.mark)}"></i>` : '';
      if (!at) return `<p class="wn" ${type(alone && size !== 'small' ? 30 : 23)}>${e(p.ref)}</p>${foot(mono(p.label), `${dot}${control(icons[DOES_ICONS.read], 'Read', alone && size !== 'small', true, pressing({ does: 'read', name: 'Read' }, p.ref))}`)}`;
      const wide = alone && size !== 'small';
      const label = p.label && wide ? plain(p.label) : '';
      if (!p.cover) return `<p class="wv" ${type(at)}>${e(p.text)}</p>${foot(mono(p.ref), `${dot}${label}${controls(p, size, alone, p.ref)}`)}`;
      return `${sides(`<p class="hid wv" aria-hidden="true" ${type(at)}>${e(p.cover)}</p>`, `<p class="all wv" ${type(at)} hidden>${e(p.text)}</p>`)}${foot(mono(p.ref), `${label}${turner(n, '', p.acting[size], wide, ['Show it', `${p.ref}, covered. Show the words`], ['Cover it', `${p.ref}. ${p.text} Cover it`], [icons.eye, icons.eyeOff])}`)}`;
    }
    case 'words':
      return `<p class="wn" ${type(p.fit[size] || 14)}>${e(p.text)}</p>${p.by ? foot(plain(p.by)) : ''}`;
    case 'question':
      return `<p class="wn" ${type(p.fit[size] || 14)}>${e(p.text)}</p>${foot(p.line ? plain(p.line) : '', controls(p, size, alone, ''))}`;
    case 'days': {
      const large = (alone ? (size === 'large' ? 120 : 68) : 52) * (p.big === 'Today' ? 0.6 : 1);
      return `<p class="wd" ${type(large)}>${e(p.big)}</p><p class="wf"><span class="wn" ${type(alone && size === 'large' ? 24 : 17)}>${e(p.line)}</span></p>`;
    }
    case 'list': {
      const room = p.rows[size] * p.cols[size];
      const full = p.items.length > room;
      const shown = full ? p.items.slice(0, room - 1) : p.items;
      const rows = [...shown.map((i) => `<li>${e(i)}</li>`), ...(full ? [`<li class="wm">+${p.items.length - shown.length} more</li>`] : [])];
      return `${p.title ? `<p class="wt">${e(p.title)}</p>` : ''}<ul class="wi" style="grid-template-rows:repeat(${p.rows[size]},calc(var(--u)*27));grid-template-columns:repeat(${p.cols[size]},minmax(0,1fr))">${rows.join('')}</ul>`;
    }
    case 'place': {
      const along = p.share < 0 ? '' : `<span class="wu" role="img" aria-label="${Math.round(p.share * 100)}% read"><i style="width:${+(p.share * 100).toFixed(1)}%"></i></span>`;
      return `<p class="wl wa">${e(p.top)}</p><p class="wn wk" ${type(!alone || size === 'small' ? 23 : size === 'large' ? 44 : 30)}>${e(p.big).replace(/\S+–\S+/g, '<span class="wh">$&</span>')}</p><div class="wf"></div>${along}<div class="wf on">${mono(p.line)}${controls(p, size, alone, p.big)}</div>`;
    }
    case 'note':
      return `${p.title ? `<p class="wn wk" ${type(17)}>${e(p.title)}</p>` : ''}<p class="wx" ${type(p.fit[size], `;-webkit-line-clamp:${p.rows[size]}`)}>${e(p.text)}</p>${p.acting[size] ? foot('<span class="wr"></span>', controls(p, size, alone, '')) : ''}`;
    case 'word': {
      const hebrew = lettering(p.word) === ' he';
      const wide = alone && size !== 'small';
      return `<p class="wz" lang="${hebrew ? 'he' : 'grc'}"${hebrew ? ' dir="rtl"' : ''} ${type(p.fit[size])}>${e(p.word)}</p>${p.say || wide ? `<p class="wl ws"><span>${e(p.say)}</span>${wide ? `<span class="wr">${e(p.line)}</span>` : ''}</p>` : ''}${foot(`<span class="wn wk wq" ${type(17)}>${e(p.means)}</span>`, controls(p, size, alone, p.url.includes('/read/') ? p.line : ''))}`;
    }
    case 'card': {
      const wide = alone && size !== 'small';
      const many = p.sides.length > 1;
      const card = (c: (typeof p.sides)[number], i: number) => {
        const under = many && (wide || !p.label) ? [p.label, `${i + 1} of ${p.sides.length}`].filter(Boolean).join(' · ') : p.label;
        const next = many && p.acting[size] ? `<button type="button" class="wj quiet" data-next="${n}" aria-label="The next card">${icon(icons.right)}</button>` : '';
        return `<div class="wcard" data-card="${n}"${i ? ' hidden' : ''}>${sides(`<p class="hid wn${lettering(c.front)}" dir="auto" ${type(c.fit[size] || 14)}>${e(c.front)}</p>`, `<p class="all wn${lettering(c.back)}" dir="auto" ${type(c.backFit[size] || 14)} hidden>${e(c.back)}</p>`)}${foot(plain(under), `${turner(n, String(i), p.acting[size], wide, ['Turn over', `${c.front}. Turn it over`], ['Turn back', `${c.back}. Turn it back`], [icons.inStep, icons.inStep])}${next}`)}</div>`;
      };
      return p.sides.map(card).join('');
    }
    case 'buttons':
      return `<ul class="wg${alone && p.shown[size] === 1 ? ' one' : p.tall[size] ? ' tall' : ''}" style="--d:${p.disc[size]};grid-template-columns:repeat(${p.cols[size]},minmax(0,1fr))">${p.items.slice(0, p.shown[size]).map((b) => `<li><button type="button" ${pressing(b, b.line)}><span class="wj">${icon(icons[DOES_ICONS[b.does]]).replace('<svg', `<svg class="${solid(b.does).trim()}"`)}</span><span class="wgn"><b${b.line && p.lined[size] && !p.tall[size] ? ' class="one"' : ''}>${e(b.name)}</b>${b.line && p.lined[size] ? `<span>${e(b.line)}</span>` : ''}</span></button></li>`).join('')}</ul>`;
  }
}

/** The widget on its shelf, with its name under it. */
export function widgetHtml(face: WidgetFace, night: boolean, size: WidgetSize = sizeFor(face)): string {
  const [w, h] = WIDGET_BOX[size];
  const parts = face.parts.slice(0, partsAt(size));
  return `<div class="shelf"><div class="wb" style="width:min(100%,${w}px)"><div class="widget ${size}" role="group" aria-label="${e(face.name)}" style="--u:calc(100cqi/${w});${vars(night ? face.night : face.day)};aspect-ratio:${w}/${h};padding:calc(var(--u)*${WIDGET_MARGIN})">${parts.map((p, n) => `<div class="wp">${part(p, n, size, parts.length === 1)}</div>`).join('')}</div></div><h1>${e(face.name)}</h1></div>`;
}

const SIZE_NAMES: Record<WidgetSize, string> = { small: 'Small', medium: 'Medium', large: 'Large' };
/** What there is to try: each size, how it looks after dark and, for one that isn't in the app yet, each color. */
export const tryHtml = (size: WidgetSize, night: boolean, look: WidgetLook | null): string =>
  `<div class="try"><div class="sizes" role="group" aria-label="Size">${WIDGET_SIZES.map((s) => `<button type="button" data-size="${s}" aria-pressed="${s === size}">${SIZE_NAMES[s]}</button>`).join('')}</div>` +
  `<button type="button" class="after-dark" data-night aria-pressed="${night}" aria-label="At night">${icon(icons.moon)}</button>` +
  `${look ? `<div class="colors" role="group" aria-label="Color">${WIDGET_LOOKS.map((l) => `<button type="button" data-look="${l}" aria-pressed="${l === look}" aria-label="${LOOK_NAMES[l]}"><i style="background:${WIDGET_COLORS[l][night ? 'night' : 'day'].ground}"></i></button>`).join('')}</div>` : ''}</div>`;
