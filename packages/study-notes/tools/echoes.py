"""
Picks the echoes: for each chapter, the verses elsewhere in the Bible that its
words are heard in.

    python3 -I packages/study-notes/tools/echoes.py <bible-core.db> <bible-mobile-lxx.db>

Two sources have to agree on each one. Tyndale's scholars point to it in a study
note, and it's among OpenBible.info's cross-references with enough votes, or the
two verses share a run of the same Greek words. So nothing here was thought up,
by us or by an AI. The databases are only read. What's written is data/echoes.json:

    { "<book and chapter>": [[verse here, verse there, first, last], ...] }

with the strongest first, and first and last the whole passage the note names.
"""
import collections
import json
import os
import re
import sqlite3
import sys

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
REF = re.compile(r'\{(\d+)(?:-(\d+))?\|')
# a vote is a reader who said the two belong together, less the ones who said they don't
VOTES = 8
# how much two verses share of the same Greek words, from the "quotes" of the lxx pack
SHARED = 8
MOST = 8
# and from one verse, so the rest of its chapter is heard too
OF_ONE = 5
# a note on a longer stretch than this is about the story, not the words
HERE = 12
THERE = 25

GOSPELS = {40, 41, 42, 43}
KINGS = {9, 10, 11, 12, 13, 14}


def same_story(a, b):
    """The same thing told twice isn't an echo of it."""
    x, y = sorted((a // 10**6, b // 10**6))
    if {x, y} <= GOSPELS or {x, y} <= KINGS:
        return True
    pair = {a // 1000, b // 1000}
    # Hezekiah in Isaiah, the fall of Jerusalem in Jeremiah, David's song, and the lists of who came back
    return (x == 12 and y == 23 and any(23036 <= c <= 23039 for c in pair)) or (x == 12 and y == 24 and bool({24039, 24040, 24041, 24052} & pair)) or pair == {10022, 19018} or pair == {15002, 16007} or (x == 14 and y in (23, 24, 15) and bool({14036, 14032} & pair))


def main(core, greek):
    core = sqlite3.connect(f'file:{core}?mode=ro', uri=True)
    greek = sqlite3.connect(f'file:{greek}?mode=ro', uri=True)
    order = [v for v, in core.execute('SELECT verse_id FROM verses ORDER BY 1')]
    place = {v: i for i, v in enumerate(order)}

    def verses(first, last):
        return order[place[first]:place[last] + 1] if first in place and last in place else []

    votes = collections.defaultdict(dict)
    for here, first, last, n in core.execute('SELECT from_verse_id, to_verse_start, to_verse_end, votes FROM cross_refs WHERE votes >= ?', (VOTES,)):
        for there in verses(first, last or first)[:12]:
            votes[here][there] = max(n, votes[here].get(there, 0))
            votes[there][here] = max(n, votes[there].get(here, 0))
    shared = collections.defaultdict(dict)
    for new, old, n in greek.execute('SELECT nt, ot, score FROM quotes WHERE score >= ?', (SHARED,)):
        shared[new][old] = shared[old][new] = n

    def weigh(here, there):
        """How strongly the two belong together, or 0 when only the note says so."""
        v, s = votes[here].get(there, 0), shared[here].get(there, 0)
        if not v and not s:
            return 0
        # words the New Testament hears in the Old are what a reader is most glad to be shown
        across = (here < 40 * 10**6) != (there < 40 * 10**6)
        return min(v, 200) / 20 + s / 3 + (5 if across else 0)

    found = collections.defaultdict(dict)
    for book in range(1, 67):
        with open(os.path.join(DATA, f'book-{book:02d}.json'), encoding='utf-8') as f:
            notes = json.load(f)['notes']
        for first, last, _, points in notes:
            here = verses(first, last)
            if not here or len(here) > HERE:
                continue
            for a, b in {(int(m[1]), int(m[2] or m[1])) for p in points for m in REF.finditer(p)}:
                there = verses(a, b)
                if a // 10**6 == book or not there or len(there) > THERE or same_story(first, a):
                    continue
                w, x, y = max((weigh(x, y), -x, -y) for x in here for y in there)
                if not w:
                    continue
                x, y = -x, -y
                # what one verse points to, points back
                for one, other, span in ((x, y, (a, b)), (y, x, (first, last))):
                    had = found[one // 1000].get((one, other))
                    # named from both sides counts for more, and the closer passage is the one to open
                    near = min((span, had[1]), key=lambda s: s[1] - s[0]) if had else span
                    found[one // 1000][one, other] = (max(w, had[0]) + 1 if had else w, near)

    out = {}
    for chapter in sorted(found):
        kept = []
        for (here, there), (w, span) in sorted(found[chapter].items(), key=lambda e: (-e[1][0], e[0])):
            # one verse there is enough of a chapter, unless another verse here hears another
            if any(k[1] // 1000 == there // 1000 and (abs(k[1] - there) < 4 or k[0] == here) for k in kept) or sum(k[1] // 1000 == there // 1000 for k in kept) > 1 or sum(k[0] == here for k in kept) >= OF_ONE:
                continue
            kept.append([here, there, *span])
        out[chapter] = kept[:MOST]
    with open(os.path.join(DATA, 'echoes.json'), 'w', encoding='utf-8') as f:
        f.write('{\n' + ',\n'.join(f'"{c}":{json.dumps(rows, separators=(",", ":"))}' for c, rows in out.items()) + '\n}\n')
    print(f'{len(out)} chapters, {sum(map(len, out.values()))} echoes, {sum(len(r) >= 3 for r in out.values())} chapters with three or more')


if __name__ == '__main__':
    main(*sys.argv[1:])
