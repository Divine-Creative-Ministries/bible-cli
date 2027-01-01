/** Where a link leads in the window: one that was pressed somewhere, or that an agent asks to have open. */
import type { Heard } from './desk';
import { go, idOf, lay, openAt, openChapter, openWords, pickAll, showSide, tell } from './state';

type Link = Extract<Heard, { kind: 'link' }>['link'];

/** A code from another device or an agent's page, a passage, or something to open. */
export function follow(link: Link): void {
  if (link.to === 'passage') toPassage(link);
  else if (link.to === 'approve') lay({ code: 'agent', given: link.code });
  else if (link.to === 'add-device') lay({ code: 'device', given: link.code });
  else if (link.to === 'note') lay({ note: { id: link.id } });
  else if (link.to === 'folder') go({ room: 'journal', tab: 'notes', folder: link.id });
  else if (link.to === 'report') go({ room: 'report', id: link.id });
  else if (link.to === 'question') go({ room: 'questions', id: link.id });
  else if (link.to === 'plans') go({ room: 'plans', ...(link.id ? { id: link.id } : null) });
  else if (link.to === 'my-widget') {
    // they're made and kept on the phone, where the home screen is
    go({ room: 'agents' });
    tell('Your widgets are on your phone, under My widgets.');
  } else go({ room: 'account' });
}

function toPassage({ book, chapter, verses, look, word }: Extract<Link, { to: 'passage' }>): void {
  const [first, last] = [verses[0], verses.at(-1)];
  if (first === undefined) return openChapter(book, chapter);
  if (look === 'interlinear') return openWords({ verse: first, ...(word ? { strongs: word } : null) });
  openAt(first, last);
  // what's beside the page is about the verses that are picked
  if (look) pickAll(verses.filter((v) => v > idOf(book, chapter, 0))), showSide(look === 'compare' ? 'compare' : 'links');
}
