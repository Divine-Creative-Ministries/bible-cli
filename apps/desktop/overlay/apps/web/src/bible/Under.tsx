/** The Greek or Hebrew under a verse, a tile for each word. One opens its study beside the page. */
import { Orig } from './art';
import { useDesk, desk, type WordsUnder } from './desk';
import { useRoom } from './state';
import { bare } from './Words';

export type Under = WordsUnder[number]['steps'];

/** What goes under each verse of a chapter. Null while it isn't asked for or isn't here yet. */
export function useUnder(book: number, chapter: number): { under: ReadonlyMap<number, Under> | null; english: boolean; trouble: string | null } {
  const on = useRoom((s) => s.look.words);
  const english = useRoom((s) => s.englishOrder);
  const translation = useRoom((s) => s.translation);
  const want = `${on} ${book} ${chapter} ${english} ${translation}`;
  const { now, trouble } = useDesk(async () => ({ want, all: on ? new Map((await desk.wordsUnder(translation, book, chapter, english)).map((v) => [v.verse, v.steps])) : null }), [want]);
  return { under: now?.want === want ? now.all : null, english, trouble: on ? trouble : null };
}

export function WordsHere({ verse, of, english }: { verse: number; of: Under; english: boolean }) {
  const open = useRoom((s) => (s.side === 'words' && s.word?.verse === verse && !s.word.greek ? s.word.key : undefined));
  const greek = of.some((s) => s.word?.greek);
  return (
    <div className="b b-beneath" dir={greek || english ? 'ltr' : 'rtl'}>
      {of.map(({ key, text, word, strongs }) => {
        if (!word)
          return (
            <span key={key} className="b-tile b-aside" data-theirs={strongs ? undefined : ''}>
              {text}
            </span>
          );
        const original = <Orig text={word.surface} />;
        const sound = <i dir="ltr">{word.translit}</i>;
        return (
          <button
            key={key}
            type="button"
            className="b-tile"
            aria-current={word.key === open ? 'true' : undefined}
            onClick={(e) => {
              // the page would let go of what's picked, and this does so itself
              e.stopPropagation();
              useRoom.setState({ side: 'words', word: { verse, key: word.key }, lexicon: null, held: null, picked: [] });
            }}
          >
            {english ? (
              <>
                <span className="b-piece">{text}</span>
                {original}
                {sound}
              </>
            ) : (
              <>
                {original}
                {sound}
                <span dir="ltr">{bare(text) || '–'}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
