/** Who or where the word that's open is, over the Greek or Hebrew of it. One thing to press, which leads to their page. */
import { CREDIT } from '@bible-cli/dictionary';
import { SOURCES } from '@bible-cli/facts';
import { whoIs, type Said, type Who } from '@bible-cli/scripture/who';
import { type CSSProperties, useEffect, useState } from 'react';
import { Icon } from '../art';
import { desk } from '../desk';
import { goAround } from '../state';
import './around.css';

/** What the people and places come from is here in the window, and the dictionary is asked for by name. */
const book = { article: (id: string) => desk.article(id), about: async (id: string) => (await desk.tells(id)).article };

const open = (w: Who, verse: number) => goAround(w.to.at === 'named' ? { at: 'named', id: w.to.id, from: verse } : { at: 'article', id: w.to.id });
/** Where what it says about them comes from. */
function creditOf(who: readonly Who[]): string {
  const named = who.filter((w) => w.to.at === 'named');
  // "James@Mat.4.21" is somebody
  const place = (w: Who) => !w.to.id.includes('@');
  return [named.some((w) => !place(w)) && SOURCES.person, named.some(place) && SOURCES.place, who.some((w) => w.short) && CREDIT].filter(Boolean).join(' ');
}

/** `of` says which word it is. */
export function WhoCard({ said, of, verse }: { said: Said; of: string; verse: number }) {
  const [got, setGot] = useState<{ of: string; who: readonly Who[] } | null>(null);
  useEffect(() => {
    let live = true;
    const tell = (who: Who[]) => live && who.length && setGot({ of, who });
    // the article can be on its way for a while the first time
    const quick = whoIs(said, null).then(tell, () => undefined);
    void quick.then(() => whoIs(said, book)).then(tell, () => undefined);
    return () => {
      live = false;
    };
  }, [of]);
  if (got?.of !== of) return null;
  const { who } = got;
  return (
    <div className="b-who">
      <div className="b-rows">
        {/* two the verse can't tell apart, or a tribe and the man it came from */}
        {who.map((w) => (
          <button key={w.to.id} type="button" className="b-row" onClick={() => open(w, verse)}>
            <span>
              <h3>{w.name}</h3>
              {w.line ? <span className="b-note b-soft">{w.line}</span> : null}
              {w.short && who.length === 1 ? (
                <span className="b-clamp" style={{ '--lines': 3 } as CSSProperties}>
                  {w.short}
                </span>
              ) : null}
            </span>
            <Icon name="right" size={16} />
          </button>
        ))}
      </div>
      <p className="b-credit">{creditOf(who)}</p>
    </div>
  );
}
