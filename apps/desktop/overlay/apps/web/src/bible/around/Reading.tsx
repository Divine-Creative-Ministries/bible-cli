/** The longer things to read: an essay, an article of the dictionary, and the introduction to a book. */
import { CREDIT as ARTICLE_CREDIT } from '@bible-cli/dictionary';
import { passageName } from '@bible-cli/scripture/names';
import { CREDIT, WORDING, type Intro } from '@bible-cli/study-notes';
import { desk } from '../desk';
import { Known, Label, Page, Row } from './parts';
import { Marked, Paragraphs } from './Words';
import { useGot, useWay } from './way';

const NOT_HERE = 'The study notes aren’t on this device yet. They’re fetched the first time, so try again in a moment.';
const there = <T,>(x: T | null | undefined): T => {
  if (x) return x;
  throw new Error(NOT_HERE);
};

/** What to know before you read a book, and then all there is about it. */
export function Intros({ intro }: { intro: Intro }) {
  return (
    <>
      <Known
        rows={[
          ['Why it was written', <Marked key="why" words={intro.purpose} />],
          ['Who wrote it', <Marked key="who" words={intro.author} />],
          ['When', <Marked key="when" words={intro.date} />],
          ['Where things stood', <Marked key="where" words={intro.setting} />],
        ]}
      />
      <Paragraphs blocks={intro.blocks} marks />
    </>
  );
}

export function BookPage({ book }: { book: number }) {
  const { got, trouble } = useGot(String(book), async () => there(await desk.intro(book)));
  return (
    <Page title={got?.title} trouble={trouble} ready={!!got} credit={`${CREDIT} ${WORDING}`}>
      {got ? <Intros intro={got} /> : null}
    </Page>
  );
}

export function EssayPage({ id }: { id: string }) {
  const { see } = useWay();
  const { got, trouble } = useGot(id, async () => there(await desk.essay(id)));
  return (
    <Page
      title={got?.title}
      trouble={trouble}
      ready={!!got}
      credit={`${CREDIT} ${WORDING}`}
      top={
        got ? (
          <p>
            <button type="button" className="b-link" onClick={() => see(got)}>
              {passageName(got.start, got.end)}
            </button>
          </p>
        ) : null
      }
    >
      {got ? (
        <>
          <Paragraphs blocks={got.blocks} marks />
          {got.more.length ? (
            <>
              <Label>Read more about it</Label>
              <div className="b-choose">
                {got.more.map((p, i) => (
                  <button key={i} type="button" className="b-chip" onClick={() => see(p)}>
                    {passageName(p.start, p.end)}
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}

export function ArticlePage({ id }: { id: string }) {
  const { go } = useWay();
  const { got, trouble } = useGot(id, async () => there(await desk.article(id)));
  return (
    <Page title={got?.title} trouble={trouble} ready={!!got} credit={ARTICLE_CREDIT}>
      {got ? (
        <>
          <Paragraphs blocks={got.blocks} />
          {got.on.length ? (
            <div className="b-rows">
              {got.on.map((s) => (
                <Row key={s.topic.id} title={s.topic.title} act={() => go({ at: 'article', id: s.topic.id })} />
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}
