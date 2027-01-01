import { beforeAll, describe, expect, it } from 'vitest';
import { everyone, type Person } from '../src/index.ts';
import { familyPicture, FEW, lineIn, lineToJesus, membersOf, slim, tiesOf, toldIn, treeOf, type FamilyPicture } from '../src/family.ts';
import { nameWide } from '../src/letters.ts';

let all: Person[] = [];
beforeAll(async () => {
  all = await everyone();
});
const who = (id: string) => all.find((p) => p.id === id)!;
const tree = (id: string) => treeOf(who(id), all)!;
const names = (ps: Person[]) => ps.map((p) => p.name);

describe('a family', () => {
  it('has the parents over them and the children under them, each beside their mother', () => {
    const t = tree('David@Rut.4.17');
    expect(t.up.map((u) => [u.main.p.name, u.beside?.p.name])).toEqual([['Jesse', undefined], ['Obed', undefined], ['Boaz', 'Ruth']]);
    const of = (mother: string) => t.homes.find((h) => h.partner?.p.name === mother)!.kids.map((k) => k.p.name);
    expect(of('Maacah')).toContain('Absalom');
    expect(of('Bathsheba')).toEqual(expect.arrayContaining(['Solomon', 'Nathan']));
    expect(t.siblings.map((s) => s.p.name)).toEqual(expect.arrayContaining(['Eliab', 'Abinadab', 'Zeruiah']));
  });
  it('has the verse for every tie', () => {
    for (const p of all) {
      const t = treeOf(p, all);
      if (!t) continue;
      for (const m of [...t.up.flatMap((u) => [u.main, ...(u.beside ? [u.beside] : [])]), ...t.homes.flatMap((h) => [...(h.partner ? [h.partner] : []), ...h.kids]), ...t.siblings])
        expect(m.verse >= 1001001 && m.verse <= 66022021, `${p.id} ${m.p.id}`).toBe(true);
    }
  });
  it('can be read where it says it is, with both their names', () => {
    const told = (a: string, b: string) => {
      const [x, y] = [who(a), who(b)];
      return toldIn(x, y, tiesOf(x, all).find((t) => all[t.who] === y)!.verse);
    };
    // not 1 Samuel 25:14, where she's Nabal's wife and David is somebody else in the verse
    expect(told('David@Rut.4.17', 'Abigail@1Sa.25.3')).toEqual({ start: 9025042, end: 9025042 });
    expect(told('Boaz@Rut.2.1', 'Ruth@Rut.1.4')).toEqual({ start: 8004013, end: 8004013 });
    expect(told('Jesus@Isa.7.14', 'James@Mat.13.55').start).toBeLessThanOrEqual(40013055);
    // "more sons and daughters were born to him", and two verses on, their names
    expect(told('David@Rut.4.17', 'Nepheg@2Sa.5.15').end).toBe(10005015);
    let [whole, every] = [0, 0];
    for (const p of all)
      for (const t of p.family) {
        const { start, end } = toldIn(p, all[t.who]!, t.verse);
        expect(end - start, `${p.id} ${all[t.who]!.id}`).toBeLessThanOrEqual(8);
        if (t.kin === 'brother' || t.kin === 'sister') continue;
        every++;
        if ([p, all[t.who]!].every((x) => x.verses.some((v) => v >= start && v <= end))) whole++;
      }
    expect(whole / every).toBeGreaterThan(0.995);
  });
  it('says whose father each one over them is', () => {
    const t = treeOf(who('Jesse@Rut.4.17'), all)!;
    const says = Object.fromEntries(familyPicture(t, new Set(lineIn(t, all)), 365, FEW).nodes.map((n) => [n.name, `${n.kin}${n.of ? ` of ${n.of}` : ''}`]));
    expect(says).toMatchObject({ Obed: 'father', Boaz: 'father of Obed', Ruth: 'mother of Obed', Salmon: 'father of Boaz', David: 'son', Nahash: 'mother of Abigail' });
  });
  it('never has somebody twice, or over themselves', () => {
    for (const p of all) {
      const t = treeOf(p, all);
      if (!t) continue;
      const under = t.homes.flatMap((h) => h.kids.map((k) => k.p));
      expect(new Set(under).size, p.id).toBe(under.length);
      expect(t.up.map((u) => u.main.p), p.id).not.toContain(p);
      expect(membersOf({ ...t, siblings: [] }).filter((m) => m === p), p.id).toHaveLength(1);
    }
  });
  it('is nobody’s when no verse ties them to anyone', () => {
    const alone = all.find((p) => !p.family.length && p.sex !== 'people')!;
    expect(treeOf(alone, all)).toBeNull();
  });
});

describe('the line to Jesus', () => {
  it('goes from him to Adam, a step at a time', () => {
    const line = lineToJesus(all);
    let at = who('Jesus@Isa.7.14');
    const walked = [at];
    for (let i = 0; i < 100; i++) {
      const up = treeOf(at, all)?.up[0];
      if (!up || !line.has(up.main.p)) break;
      at = up.main.p;
      walked.push(at);
    }
    expect(names(walked)).toEqual(expect.arrayContaining(['Joseph', 'Zerubbabel', 'Solomon', 'David', 'Boaz', 'Judah', 'Abraham', 'Noah']));
    expect(at.name).toBe('Adam');
  });
  it('leaves out who only stands beside it', () => {
    const line = lineToJesus(all);
    for (const id of ['Zerah@Gen.38.30', 'Uriah@2Sa.11.3', 'Absalom@2Sa.3.3', 'Esau@Gen.25.25', 'Ishmael@Gen.16.11']) expect(line.has(who(id)), id).toBe(false);
  });
});

describe('the picture of a family', () => {
  it.each([292, 365, 620])('has every name whole, on it, and on nobody else, %i points wide', (wide) => {
    for (const p of all) {
      const t = treeOf(p, all);
      if (!t) continue;
      for (const whole of [false, true]) {
        const pic = familyPicture(t, new Set(lineIn(t, all)), wide, whole ? Infinity : FEW);
        for (const n of pic.nodes) {
          expect(n.x >= -0.5 && n.x + n.w <= wide + 0.5 && n.y >= 0 && n.y + n.h <= pic.high + 0.5, `${p.id}: ${n.id} at ${n.x} ${n.y} ${n.w}`).toBe(true);
          expect(nameWide(n.name, n.size), `${p.id}: ${n.id}`).toBeLessThanOrEqual(n.w);
          // small enough to fit is still large enough to read
          expect(n.size, `${p.id}: ${n.id}`).toBeGreaterThanOrEqual(8.5);
        }
        pic.nodes.forEach((a, i) => {
          for (const b of pic.nodes.slice(i + 1)) expect(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5, `${p.id}: ${a.id} and ${b.id}`).toBe(false);
        });
        if (whole) expect(pic.more, p.id).toBe(0);
      }
    }
  });
  it('is kept short until it’s asked for whole', () => {
    const t = tree('David@Rut.4.17');
    const [few, every] = [FEW, Infinity].map((most) => familyPicture(t, new Set(lineIn(t, all)), 365, most)) as [FamilyPicture, FamilyPicture];
    expect(few.more).toBeGreaterThan(0);
    expect(few.nodes.length + few.more).toBe(every.nodes.length);
  });
  it('never folds away the one the gold line goes on through', () => {
    for (const p of all) {
      const t = treeOf(p, all);
      const line = new Set(t ? lineIn(t, all) : []);
      if (!t || !line.has(p.id)) continue;
      const next = t.homes.flatMap((h) => h.kids).filter((k) => line.has(k.p.id));
      const names = familyPicture(t, line, 300, 6).nodes.map((n) => n.id);
      for (const k of next) expect(names, p.id).toContain(k.p.id);
    }
  });
  it('is the same when it’s drawn from what a chat is sent', () => {
    for (const id of ['David@Rut.4.17', 'Jesus@Isa.7.14', 'Israel@Gen.25.26', 'Mary@Luk.10.39']) {
      const [t, line] = [tree(id), new Set(lineIn(tree(id), all))];
      const sent = JSON.parse(JSON.stringify(slim(t)));
      expect(familyPicture(sent, line, 300, 6)).toEqual(familyPicture(t, line, 300, 6));
    }
  });
});
