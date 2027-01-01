/**
 * A family as a tree, seen from one of them: those they came from over them, and
 * under them their children, each beside their mother. Press anybody and they
 * come to the middle, with their own family around them. Where everyone stands,
 * and the verse behind each line, come from packages/facts.
 */
import { lineOf, type Person } from '@bible-cli/facts';
import { familyPicture, FEW, lineIn, tiesOf, toldIn, treeOf } from '@bible-cli/facts/family';
import { passageName } from '@bible-cli/scripture/names';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CLICK } from '~/bible/place';
import { Btn, many } from '../art';
import { Names, Row } from './parts';
import { upper } from './says';
import { bring, useWay, useWide } from './way';

export function FamilyTree({ of, all, own }: { /** who it opens on */ of: Person; all: readonly Person[]; /** it's on their own page, which says who they are already */ own?: boolean }) {
  const { go, see } = useWay();
  const [me, setMe] = useState(of);
  const [whole, setWhole] = useState(false);
  const [sources, setSources] = useState(false);
  const { ref, wide } = useWide<HTMLDivElement>();
  const tree = useMemo(() => treeOf(me, all), [me, all]);
  const p = useMemo(() => (tree && wide ? familyPicture(tree, new Set(lineIn(tree, all)), wide, whole ? Infinity : FEW) : null), [tree, all, wide, whole]);
  const ties = useMemo(() => tiesOf(me, all), [me, all]);
  const says = lineOf(me, all);
  const pick = (next: Person | undefined) => {
    if (!next || next === me) return;
    setMe(next);
    setWhole(false);
    setSources(false);
  };
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) return void (first.current = false);
    // somebody far down the page went to the top of their own tree
    bring(ref.current);
  }, [me]);
  if (!tree) return null;
  return (
    <>
      <div ref={ref} className="b-family" style={{ height: p?.high ?? 240 }}>
        {p ? (
          <>
            <svg key={`${me.id}${whole}`} width={p.wide} height={p.high} aria-hidden="true">
              {p.lines.map((l, i) => (
                <path key={i} d={l.d} data-line={l.line ? '' : undefined} data-maybe={l.maybe ? '' : undefined} />
              ))}
            </svg>
            {p.nodes.map((n) => (
              <button
                key={n.id}
                type="button"
                className="kin"
                data-look={n.look}
                aria-current={n.look === 'me' ? 'true' : undefined}
                aria-label={[n.maybe ? `perhaps ${n.name}` : n.name, n.look === 'me' ? 'in the middle' : n.of ? `${n.kin} of ${n.of}` : n.kin].filter(Boolean).join(', ')}
                style={{ width: n.w, height: n.h, fontSize: n.size, transform: `translate(${n.x}px, ${n.y}px)` }}
                onClick={() => pick(all.find((x) => x.id === n.id))}
              >
                {n.name}
              </button>
            ))}
          </>
        ) : null}
      </div>
      <p className="b-hide" role="status">
        {me === of ? '' : `${me.name}’s family`}
      </p>
      {p?.more || me !== of ? (
        <div className="b-line b-middle">
          {me === of ? null : (
            <Btn small icon="back" onClick={() => pick(of)}>
              Back to {of.name}
            </Btn>
          )}
          {p?.more ? (
            <Btn small onClick={() => setWhole(true)}>
              Show {p.more} more
            </Btn>
          ) : null}
        </div>
      ) : null}
      <div className="b-rows">
        {own && me === of ? null : <Row title={me.name} says={says ? upper(says) : undefined} act={() => go({ at: 'named', id: me.id })} />}
        <Row title="The verses that say so" says={`${many(ties.length, 'tie')}, each with its verse`} turn={sources ? 'up' : 'down'} act={() => setSources(!sources)} />
        {sources
          ? ties.map((t) => {
              const at = toldIn(me, all[t.who]!, t.verse);
              return (
                <button key={`${t.who}${t.kin}`} type="button" className="b-row b-to" onClick={() => see(at)}>
                  <span className="b-tells">
                    <b>{all[t.who]!.name}</b>
                    <span className="b-note b-soft">{`${upper(t.kin)}${t.maybe ? ', though nobody is sure' : ''}`}</span>
                  </span>
                  <span className="b-ref b-soft">{passageName(at.start, at.end)}</span>
                </button>
              );
            })
          : null}
      </div>
      {tree.siblings.length ? (
        <div className="b-card">
          <p className="b-note b-soft">Brothers and sisters</p>
          <Names all={tree.siblings.map((s) => ({ x: s.p, from: s.verse, maybe: s.maybe }))} pick={(x) => pick(x as Person)} />
        </div>
      ) : null}
      <p className="b-note b-soft b-under-it">{[p?.lines.some((l) => l.line) ? 'The gold line leads to Jesus.' : '', `${CLICK} a name to see the family from there.`, p?.lines.some((l) => l.maybe) ? 'A dashed line is one nobody is sure of.' : ''].filter(Boolean).join(' ')}</p>
    </>
  );
}
