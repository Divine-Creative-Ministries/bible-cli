/**
 * Somebody's family as a tree, on their card: who they came from over them, and
 * under them their children, each beside their mother. Every name is a way to
 * its own card. The ties are packages/facts' own, each with its verse, and the
 * whole page lists those. Where each stands is worked out for the width there is.
 */
import { familyPicture, type Drawn, type Node, type Tree } from '@bible-cli/facts/family';
import { e } from './html.ts';
import { more, turnTo, type Look } from './parts.ts';

/** What comes beside a person's page (FAMILY_KEY). */
export interface Family {
  tree: Tree<Drawn>;
  /** who of them is in the line to Jesus, by their ids */
  line: string[];
}
/** Names under somebody on a card. The rest come with a press. */
const FEW = 6;

const n1 = (v: number) => String(+v.toFixed(1));
const says = (n: Node) => [`${n.maybe ? 'perhaps ' : ''}${n.name}`, n.of ? `${n.kin} of ${n.of}` : n.kin].filter(Boolean).join(', ');
function node(n: Node, o: Look): string {
  const style = `left:${n1(n.x)}px;top:${n1(n.y)}px;width:${n1(n.w)}px;height:${n1(n.h)}px;font-size:${n1(n.size)}px`;
  if (n.look === 'me' || !o.turn) return `<span class="kn ${n.look}" style="${style}">${e(n.name)}</span>`;
  return `<button type="button" class="kn ${n.look}" style="${style}" aria-label="${e(says(n))}"${turnTo({ page: 'named', which: n.id })}>${e(n.name)}</button>`;
}

/** The tree for a width in points, all of it or as much as a card has room for. `under` has the ones there was no room for, and what the lines mean when there are such lines. */
export function treeDrawing({ tree, line }: Family, wide: number, whole: boolean, o: Look): { html: string; high: number; under: string } {
  const p = familyPicture(tree, new Set(line), wide, whole ? Infinity : FEW);
  const key = [p.lines.some((l) => l.line) ? 'The gold line leads to Jesus.' : '', p.lines.some((l) => l.maybe) ? 'A dashed line is one nobody is sure of.' : ''].filter(Boolean).join(' ');
  return {
    html: `<svg width="${n1(wide)}" height="${n1(p.high)}" aria-hidden="true">${p.lines.map((l) => `<path class="${l.line ? 'to-jesus' : 'tie'}"${l.maybe ? ' stroke-dasharray="4 4"' : ''} d="${l.d}"/>`).join('')}</svg>${p.nodes.map((n) => node(n, o)).join('')}`,
    high: p.high,
    under: `${p.more ? more(`Show ${p.more} more`, 'kin') : ''}${key ? `<p class="whose">${key}</p>` : ''}`,
  };
}
/** Its place on the card, for the drawing to go in. */
export const treeBox = (name: string) => `<figure class="ft" role="group" aria-label="${e(`${name}’s family`)}"><div class="dw"></div><div class="un"></div></figure>`;
