import { MAP, type MapLabel, type MapLevel } from '../src/index.ts';

/** Where a name is on a map this many pixels wide, measured a little small so that touching isn't overlapping. */
export function boxOf(l: MapLabel, px: number) {
  const [x, y] = [(l.x / MAP.wide) * px, (l.y / MAP.wide) * px];
  const two = l.side === 'c' && l.text.length > 12 && l.text.includes(' ');
  const wide = (l.text.length * (l.kind === 'here' ? 7.6 : l.kind === 'named' ? 7.2 : 6)) / (two ? 1.8 : 1);
  const high = two ? 26 : 12;
  const off = l.kind === 'here' ? 15 : l.kind === 'named' ? 12 : 5;
  const left = l.side === 'r' ? x + off : l.side === 'l' ? x - off - wide : x - wide / 2;
  const top = l.side === 't' ? y - off - high : l.side === 'b' ? y + off : y - high / 2;
  return { left, top, right: left + wide, bottom: top + high };
}

/** Where the corners of a path are. After the first of a line, each is said from the one before. */
export function pointsOf(d: string): Array<[number, number]> {
  return [...d.matchAll(/M([^M]+)/g)].flatMap(([, run]) => {
    const n = [...run!.matchAll(/-?\d+/g)].map(Number);
    let [x, y] = [0, 0];
    return Array.from({ length: n.length / 2 }, (_, i): [number, number] => [(x += n[i * 2]!), (y += n[i * 2 + 1]!)]);
  });
}

/** What's wrong with the names on a map: one over another, over a pin that isn't its own, or off the edge. */
export function muddle(l: MapLevel): string[] {
  const bad: string[] = [];
  for (const labels of [l.then, l.today]) {
    for (const px of [300, 560]) {
      const boxes = labels.filter((t) => px > 300 || t.narrow).map((t) => ({ t, b: boxOf(t, px) }));
      boxes.forEach(({ t, b }, n) => {
        if (b.left < 0 || b.top < 0 || b.right > px || b.bottom > (px * MAP.high) / MAP.wide) bad.push(`${t.text} runs off at ${px}`);
        for (const p of l.pins) {
          const [x, y] = [(p.x / MAP.wide) * px, (p.y / MAP.wide) * px];
          if (p.n !== t.n && x + 5 > b.left && x - 5 < b.right && y + 5 > b.top && y - 5 < b.bottom) bad.push(`${t.text} on pin ${p.n} at ${px}`);
        }
        for (const { t: u, b: c } of boxes.slice(n + 1)) if (b.left < c.right && c.left < b.right && b.top < c.bottom && c.top < b.bottom) bad.push(`${t.text} on ${u.text} at ${px}`);
      });
    }
  }
  return bad;
}
