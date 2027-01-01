/** Something dug up that a passage has to do with: its photo, what it is, and what it has to do with the Bible. */
import { byId, everyPlace, type Named } from '@bible-cli/facts';
import { NAME as DICTIONARY } from '@bible-cli/dictionary';
import { findById, FINDS_CREDIT, photoLine, type Find } from '@bible-cli/finds';
import { desk } from '../desk';
import { Few, Known, Label, Names, Page, Row, Verses } from './parts';
import { PHOTOS } from './photos';
import { useGot, useWay } from './way';

/** A find, and the verse it was met in. */
export interface Met {
  find: Find;
  from?: number | undefined;
}
/** Under their own label, where there are any. */
export function Finds({ all }: { all: readonly Met[] }) {
  const { go } = useWay();
  if (!all.length) return null;
  return (
    <>
      <Label>Finds</Label>
      <Few all={all} few={3} row={({ find, from }) => <Row key={find.id} title={find.name} says={find.what} left={<img className="b-art" src={PHOTOS[find.id]!.small} alt="" width={48} height={48} loading="lazy" />} act={() => go({ at: 'find', id: find.id, from })} />} />
    </>
  );
}

export function FindPage({ id }: { id: string }) {
  const { go } = useWay();
  const { got, trouble } = useGot(id, async () => {
    const find = findById(id);
    if (!find) throw new Error('There’s no find by that name.');
    const [places, who] = await Promise.all([everyPlace(), Promise.all(find.people.map((p) => byId(p)))]);
    return { find, named: [...who, ...find.places.map((slug) => places.find((p) => p.slug === slug))].filter((x): x is Named => !!x) };
  });
  // the page stands without it
  const { got: article } = useGot(`read ${id}`, async () => {
    const more = findById(id)?.read.article;
    return more ? desk.article(more) : null;
  });
  const find = got?.find;
  return (
    <Page title={find?.name} trouble={trouble} ready={!!got} top={<p>{find?.what}</p>} credit={FINDS_CREDIT}>
      {find ? (
        <>
          <figure className="b-photo">
            <img src={PHOTOS[find.id]!.photo} alt={find.photo.shows} width={find.photo.size[0]} height={find.photo.size[1]} style={{ backgroundImage: `url(${PHOTOS[find.id]!.small})` }} />
            <figcaption className="b-note b-soft">
              <span aria-hidden="true">{find.photo.shows}</span>{' '}
              <a className="b-link" href={find.photo.page} target="_blank" rel="noopener noreferrer">
                {photoLine(find)}
              </a>
            </figcaption>
          </figure>
          <p>{find.about}</p>
          <p>{find.means}</p>
          <Known
            rows={[
              ['When it’s from', find.when],
              ['Where it was found', find.found],
              ['Where it is now', find.now],
              ['How sure we are', find.doubt],
              ['Who and where', got.named.length ? <Names key="named" all={got.named.map((x) => ({ x, from: find.verses[0]![0] }))} /> : null],
            ]}
          />
          <Label>In the Bible</Label>
          <Verses of={find.verses.map(([start, end]) => ({ start, end }))} />
          {article || find.read.wiki ? (
            <>
              <Label>Read more</Label>
              <div className="b-rows">
                {article ? <Row title={article.title} says={`In the ${DICTIONARY}`} act={() => go({ at: 'article', id: article.id })} /> : null}
                {find.read.wiki ? <Row title="On Wikipedia" says="Opens in a new tab" href={find.read.wiki} /> : null}
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}
