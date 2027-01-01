/** The study notes' and the dictionary's own words. What they point to opens from where you're reading. */
import type { Block as ArticleBlock } from '@bible-cli/dictionary';
import { pieces, type Block as NoteBlock, type Piece } from '@bible-cli/study-notes';
import { Fragment, type ReactNode } from 'react';
import { Orig } from '../art';
import { useWay, type Way } from './way';

const SCRIPTS = /([\u0590-\u05ff\ufb1d-\ufb4f][\u0590-\u05ff\ufb1d-\ufb4f\s]*|[\u0370-\u03ff\u1f00-\u1fff][\u0370-\u03ff\u1f00-\u1fff\u0300-\u036f’'\s]*)/;
/** Greek and Hebrew in the middle of English, each in its own face. */
export const withScripts = (words: string): ReactNode => (SCRIPTS.test(words) ? words.split(SCRIPTS).map((s, i) => (i % 2 ? <Orig key={i} text={s} className="" /> : s)) : words);

const opens = (p: Piece, { go, see }: Way): (() => void) | null => {
  switch (p.t) {
    case 'verse':
      return () => see(p);
    case 'note':
      return () => go({ at: 'verses', verses: { start: p.start, end: p.end } });
    case 'essay':
      return () => go({ at: 'essay', id: p.id });
    case 'book':
      return () => go({ at: 'book', book: p.book });
    default:
      return null;
  }
};
/** Words of the study notes. What they're about stands out, and the rest of their marks lead somewhere. */
export function Marked({ words }: { words: string }) {
  const way = useWay();
  return pieces(words).map((p, i) => {
    const open = opens(p, way);
    if (open)
      return (
        <button key={i} type="button" className="b-link" onClick={open}>
          {p.s}
        </button>
      );
    return p.t === 'text' ? <Fragment key={i}>{withScripts(p.s)}</Fragment> : p.t === 'said' ? <strong key={i}>{withScripts(p.s)}</strong> : <em key={i}>{withScripts(p.s)}</em>;
  });
}

/** An essay, an introduction or an article. Only the study notes have marks in their words. */
export function Paragraphs({ blocks, marks }: { blocks: ReadonlyArray<NoteBlock | ArticleBlock>; marks?: boolean }) {
  const said = (words: string) => (marks ? <Marked words={words} /> : withScripts(words));
  const out: ReactNode[] = [];
  let list: ReactNode[] = [];
  const close = () => {
    if (list.length) out.push(<ul key={`l${out.length}`}>{list}</ul>);
    list = [];
  };
  blocks.forEach(([how, words], i) => {
    // some come with a number of their own
    if (how === 'l' && !/^\d+\./.test(words)) return void list.push(<li key={i}>{said(words)}</li>);
    close();
    if (typeof how === 'number') out.push(how === 1 ? <h2 key={i}>{said(words)}</h2> : <h3 key={i} data-how={how}>{said(words)}</h3>);
    else if (how === 'q') out.push(<blockquote key={i}>{said(words)}</blockquote>);
    else if (how === 'r') {
      // a row of a table has no room for its columns, so the first of them is its name and the rest go under it
      const [first, ...rest] = words.split(' | ');
      out.push(
        <p key={i} className="b-cells">
          <b>{first}</b>
          {rest.some(Boolean) ? <span className="b-note b-soft">{rest.filter(Boolean).join(' · ')}</span> : null}
        </p>,
      );
    } else out.push(<p key={i}>{said(words)}</p>);
  });
  close();
  return <div className="b-reads">{out}</div>;
}
