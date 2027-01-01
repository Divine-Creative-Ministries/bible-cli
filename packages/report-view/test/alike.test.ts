import { describe, expect, it } from 'vitest';
import { alike } from '@bible-cli/api-schema';

const inScene = (text: string, ...scenes: number[]) => ({ text, scenes: scenes.length ? scenes : [0] });
/** What each says, with [what they share] in brackets, and {what only some of them do} in others. */
const drawn = (...passages: Array<string | Array<ReturnType<typeof inScene>>>) =>
  alike(passages.map((p) => (typeof p === 'string' ? [inScene(p)] : p))).cuts.map((lines) => lines.map((cuts) => cuts.map((c) => (!c.run ? c.text : c.of === passages.length ? `[${c.text}]` : `{${c.text}}`)).join('')).join(' / '));

describe('the words passages share', () => {
  it('are the same words in the same order, whatever stands between them', () => {
    expect(drawn('This is My beloved Son, in whom I am well pleased!', 'You are My beloved Son; in You I am well pleased.')).toEqual(['This is [My beloved Son], in whom [I am well pleased]!', 'You are [My beloved Son]; in You [I am well pleased].']);
  });

  it('are told apart by how many of the passages have them', () => {
    expect(drawn('He took the loaves', 'He broke the loaves', 'Then he broke the bread')).toEqual(['He took {the loaves}', '{He broke} {the loaves}', 'Then {he broke} the bread']);
  });

  it('aren’t the small ones by themselves, or a loose one at the end', () => {
    expect(drawn('And he was in the house', 'And he was on the road')).toEqual(['And he was in the house', 'And he was on the road']);
    expect(drawn('He saw the heavens', 'He saw the Spirit')).toEqual(['[He saw] the heavens', '[He saw] the Spirit']);
  });

  it('are each matched once, the longest stretch first', () => {
    expect(drawn('the LORD spoke, and the LORD blessed the sabbath day', 'the LORD blessed the sabbath day')).toEqual(['the LORD spoke, and [the LORD blessed the sabbath day]', '[the LORD blessed the sabbath day]']);
    const { shared, cuts } = alike([[inScene('like sheep astray like sheep')], [inScene('like sheep')]]);
    expect(shared).toEqual([{ words: 'like sheep', in: [0, 1] }]);
    expect(cuts[0]![0]!.filter((c) => c.run)).toHaveLength(1);
  });

  it('go on from one line to the next, and are cut where each ends', () => {
    expect(drawn([inScene('All have turned away,'), inScene('they have become corrupt;')], 'All have turned away, they have become worthless')).toEqual(['[All have turned away], / [they have become] corrupt;', '[All have turned away, they have become] worthless']);
  });

  it('are found in another scene only when there are enough of them', () => {
    const luke = [inScene('And a voice came from heaven, and Jesus', 0)];
    expect(drawn(luke, [inScene('Jesus wept', 1), inScene('a voice came from heaven', 1)])).toEqual(['And [a voice came from heaven], and Jesus', 'Jesus wept / [a voice came from heaven]']);
  });

  it('are put back together as they were', () => {
    const verses = ['“Let it be so now,” Jesus replied. John’s  own — words…', 'Jesus’ words; let it be SO now'];
    expect(alike(verses.map((v) => [inScene(v)])).cuts.map((lines) => lines[0]!.map((c) => c.text).join(''))).toEqual(verses);
    expect(alike([[], [inScene('')]])).toEqual({ cuts: [[], [[]]], shared: [] });
  });
});
