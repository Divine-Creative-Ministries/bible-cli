"""Which verse of the Septuagint is which of ours. Its numbers differ in most psalms, and whole chapters of
Jeremiah and Exodus stand in another order, so this goes by what the verses say.

Two things say so: the Greek that MACULA records behind our Hebrew, and Brenton's English beside the KJV's.
"""
import csv, math, re
from collections import Counter, defaultdict

USFM = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL'.split()
FILES = {'NEH': 'EZR', 'EST': 'ESG', 'DAN': 'DAG'}                               # Nehemiah is Ezra 11 to 23 there
def number(ref): return ref[0], int(re.match(r'\d+', ref[1])[0]), ref[1]

def in_order(A, B, jump=1.0, near=1.0):
    """For each of A, the one of B it goes with: mostly the one after the last one's, unless another fits far better.
    A, B: [{word: weight}]"""
    has = defaultdict(list); size = [sum(b.values()) or 1 for b in B]; m = len(B)
    for j, b in enumerate(B):
        for w, n in b.items(): has[w].append((j, n))
    last, steps = [0.0] * m, []
    for a in A:
        total, fit = sum(a.values()) or 1, [0.0] * m
        for w, n in a.items():
            for j, k in has.get(w, ()): fit[j] += min(n, k)
        fit = [2 * x / (total + size[j]) for j, x in enumerate(fit)]
        top = max(range(m), key=last.__getitem__); now, back = [0.0] * m, [0] * m
        for j in range(m):
            best, by = last[top] - jump, top
            for d, cost in ((1, 0), (0, .08), (2, .08), (3, .15), (-1, .2)):
                if 0 <= j - d < m and last[j - d] - cost * near > best: best, by = last[j - d] - cost * near, j - d
            now[j], back[j] = best + fit[j], by
        steps.append(back); last = now
    j, out = max(range(m), key=last.__getitem__), []
    for back in reversed(steps): out.append(j); j = back[j]
    return out[::-1]

def rarity(docs):
    seen = Counter(w for d in docs for w in d)
    return {w: math.log(1 + len(docs) / c) for w, c in seen.items()}
def weighed(docs, worth): return [{w: n * worth[w] for w, n in d.items()} for d in docs]
def plus(*ds):
    out = Counter()
    for d in ds:
        for w, n in d.items(): out[w] += n
    return out
def fit(a, b): return 2 * sum(min(n, b[w]) for w, n in a.items() if w in b) / ((sum(a.values()) or 1) + (sum(b.values()) or 1))

# MACULA has every χ as ξ and every ξ as χ (ἀρξῇ, ἐχῆλθεν), and here and there our own v for ν
SWAPPED = str.maketrans('χξΧΞv', 'ξχΞΧν')
def macula(path):
    """{(book, chapter, verse in Hebrew numbering): [(word, strongs, Greek)]}, a row for each part of a word."""
    csv.field_size_limit(10 ** 9)
    out = defaultdict(list)
    for r in csv.DictReader(open(path, encoding='utf8'), delimiter='\t', quoting=csv.QUOTE_NONE):
        m = re.match(r'(\w+) (\d+):(\d+)!(\d+)', r['ref']); s = re.sub(r'\D', '', r['strongnumberx'] or '')
        out[USFM.index(m[1]) + 1, int(m[2]), int(m[3])].append((int(m[4]), f'H{int(s):04d}' if s else '', (r['greek'] or '').translate(SWAPPED)))
    return out
def english_numbers(theirs, words):
    """{Hebrew reference: our verse}. words: {our verse: [strongs]}"""
    out = {}
    for b in range(1, 40):
        refs, ours = sorted(k for k in theirs if k[0] == b), sorted(v for v in words if v // 10 ** 6 == b)
        A, B = [Counter(s for _, s, _ in theirs[k] if s) for k in refs], [Counter(words[v]) for v in ours]
        worth = rarity(A + B)
        out.update((k, ours[j]) for k, j in zip(refs, in_order(weighed(A, worth), weighed(B, worth))))
    return out

def matched(ours, A, theirs, B, wander=False):
    """[[place in theirs]] for each of ours. None when the Greek doesn't have it."""
    r = in_order(A, B)
    for i in range(len(ours)):                                                   # two that changed places
        best = max((fit(A[i], B[j]), -abs(j - r[i]), j) for j in range(max(0, r[i] - 4), min(len(theirs), r[i] + 5)))
        if best[0] > fit(A[i], B[r[i]]) + .12: r[i] = best[2]
    def settle():
        """One of theirs belongs to the one of ours it fits best. A neighbour shares it only when the two together fit better still."""
        by = defaultdict(list)
        for i, j in enumerate(r):
            if j is not None: by[j].append(i)
        for j, all in by.items():
            if len(all) < 2: continue
            own = max(all, key=lambda i: fit(A[i], B[j])); have = [own]
            for i in sorted(set(all) - {own}, key=lambda i: abs(i - own)):
                now = plus(*(A[x] for x in have))
                if min(abs(i - x) for x in have) == 1 and fit(plus(now, A[i]), B[j]) > fit(now, B[j]) + .02: have.append(i)
                else: r[i] = None
    settle()
    lost, free = [i for i, j in enumerate(r) if j is None], [j for j in range(len(theirs)) if j not in set(r)]
    if lost and free:                                                            # what's left on both sides, matched to each other
        for i, k in zip(lost, in_order([A[i] for i in lost], [B[j] for j in free])):
            if fit(A[i], B[free[k]]) > .3 and (wander or abs(theirs[free[k]][0] - ours[i] // 1000 % 1000) < 4): r[i] = free[k]
        settle()
    for i, j in enumerate(r):                                                    # a list of names spelt another way still stands in step with its neighbours
        if j is None or fit(A[i], B[j]) >= .2: continue
        step = i and r[i - 1] is not None and 0 < j - r[i - 1] < 3 or i + 1 < len(r) and r[i + 1] is not None and 0 < r[i + 1] - j < 3
        if not step or r.count(j) > 1: r[i] = None
    for i, j in enumerate(r):                                                    # the only one left between two that match
        if j is None and 0 < i < len(r) - 1 and None not in (r[i - 1], r[i + 1]) and r[i + 1] - r[i - 1] == 2 and r[i - 1] + 1 not in r: r[i] = r[i - 1] + 1
    out, used = [[] if j is None else [j] for j in r], {j for j in r if j is not None}
    for j in range(len(theirs)):                                                 # a psalm's title has a number of its own there
        if j in used: continue
        near = [i for i, s in enumerate(out) if s and min(abs(j - x) for x in s) == 1]
        better = lambda i: fit(A[i], plus(*(B[x] for x in out[i]), B[j])) - fit(A[i], plus(*(B[x] for x in out[i])))
        best = max(near, key=better, default=None)
        if best is not None and better(best) > .02: out[best] = sorted(out[best] + [j])
    return out
