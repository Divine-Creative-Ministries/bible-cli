"""Where the New Testament says something the way the Greek Old Testament does: a quote, or a phrase that brings one to mind.

Two verses are laid side by side for the longest run of the same words, letting a word or two differ in between.
The rarer the words they share, the more it says. A run of "and it came to pass in those days" says nothing.
Verses that readers already cross-reference need less: "the righteous will live by faith" is four words long.
"""
import math
from collections import Counter, defaultdict

SAME, FORM, GAP, SWAP = 0.75, 1.0, -1.6, -2.2                                   # the same word in another form, the same form, a word left out, a word changed
# what a run has to be worth: by itself, beside one that was found, with a cross-reference, and with one that 15 or 40 readers voted for
ENOUGH, NEXT_TO, LINKED, WELL_LINKED, SURELY_LINKED = 15.0, 12.0, 7.0, 6.0, 5.0
KEEP, NEAR_BEST = 6, 0.6

def side_by_side(a, b, worth):
    """The best run two verses share: (score, [(place in a, place in b)])"""
    n, m = len(a), len(b)
    S, back, top = [[0.0] * (m + 1) for _ in range(n + 1)], {}, (0.0, 0, 0)
    for i in range(1, n + 1):
        _, s, f = a[i - 1]
        for j in range(1, m + 1):
            _, t, g = b[j - 1]
            x = worth[s] * (FORM if f == g else SAME) if s and s == t else SWAP
            best, by = max((S[i - 1][j - 1] + x, 1 if x > 0 else 2), (S[i - 1][j] + GAP, 3), (S[i][j - 1] + GAP, 4))
            if best > 0:
                S[i][j], back[i, j] = best, by
                if best > top[0]: top = best, i, j
    score, i, j = top; run = []
    while (i, j) in back:
        by = back[i, j]
        if by == 1: run.append((i - 1, j - 1))
        i, j = i - (by != 4), j - (by != 3)
    return score, run[::-1]

def find(nt, ot, linked, after):
    """{(NT verse, their verse): (score, [NT word numbers], [their word places])}

    linked: {(NT verse, their verse): how many readers agree}. after: the verse after each of theirs.
    """
    seen = Counter(s for d in (nt, ot) for ws in d.values() for s in {w[1] for w in ws})
    n = len(nt) + len(ot)
    worth = defaultdict(float, {s: min(6.0, max(0.15, math.log(n / c) - 1.2)) for s, c in seen.items()})
    def grams(ws):
        s = [w[1] for w in ws]
        yield from {(x, y, z) for x, y, z in zip(s, s[1:], s[2:]) if x and y and z}
        yield from {('two', *sorted((x, y))) for d in (1, 2) for x, y in zip(s, s[d:]) if x and y and worth[x] + worth[y] > 5}
    index, by = defaultdict(set), defaultdict(set)
    for u, ws in ot.items():
        for g in grams(ws): index[g].add(u)
    for v, u in linked:
        if u in ot: by[v].add(u)
    found = {}
    for v, ws in nt.items():
        near = Counter()
        for g in grams(ws):
            if len(index.get(g, ())) <= 80: near.update(index.get(g, ()))
        for u in sorted({u for u, _ in near.most_common(40)} | by[v], key=str):
            score, run = side_by_side(ws, ot[u], worth)
            if score >= SURELY_LINKED and len(run) >= 2: found[v, u] = score, run
    def need(k):
        votes = linked.get(k, 0)
        if votes >= 40 and len(found[k][1]) > 2: return SURELY_LINKED
        return WELL_LINKED if votes >= 15 else LINKED if votes else ENOUGH
    sure = {k for k, (score, _) in found.items() if score >= need(k)}
    before = {b: a for a, b in after.items()}
    for v, u in list(sure):
        for k in ((v + 1, after.get(u)), (v + 1, u), (v, after.get(u)), (v - 1, before.get(u)), (v - 1, u), (v, before.get(u))):
            if k in found and found[k][0] >= NEXT_TO: sure.add(k)
    out, per = {}, defaultdict(list)
    for v, u in sure: per[v].append(u)
    for v, us in per.items():
        us.sort(key=lambda u: (-found[v, u][0], str(u))); best = found[v, us[0]][0]
        for u in [u for u in us if (v, u) in linked or found[v, u][0] >= NEAR_BEST * best][:KEEP]:
            score, run = found[v, u]
            out[v, u] = round(score), [nt[v][i][0] for i, _ in run], [ot[u][j][0] for _, j in run]
    return out
